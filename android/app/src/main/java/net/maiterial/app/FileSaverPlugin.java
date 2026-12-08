package net.maiterial.app;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

@CapacitorPlugin(name = "FileSaver")
public class FileSaverPlugin extends Plugin {

    private static final int MAX_DECODED_BYTES = 25 * 1024 * 1024; // 25 MB cap
    private static final int MAX_BASE64_CHARS = (MAX_DECODED_BYTES / 3) * 4 + 16;
    private static final int MAX_FILENAME_LEN = 120;

    private static final Map<String, String> ALLOWED_EXT_TO_MIME;
    static {
        Map<String, String> m = new HashMap<>();
        m.put(".png", "image/png");
        m.put(".jpg", "image/jpeg");
        m.put(".jpeg", "image/jpeg");
        m.put(".webp", "image/webp");
        m.put(".gif", "image/gif");
        m.put(".json", "application/json");
        m.put(".csv", "text/csv");
        m.put(".zip", "application/zip");
        ALLOWED_EXT_TO_MIME = Collections.unmodifiableMap(m);
    }

    private String sanitizeFilename(String rawName, String requestedMime) {
        String name = rawName == null ? "" : rawName;
        // Take basename only (strip any path separators before further cleanup)
        int lastSlash = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\'));
        if (lastSlash >= 0) {
            name = name.substring(lastSlash + 1);
        }
        // Strip ASCII control chars, Unicode BiDi formatting overrides, and illegal FS chars
        name = name.replaceAll("[\\u0000-\\u001F\\u007F\\u202A-\\u202E\\u2066-\\u2069]", "");
        name = name.replaceAll("[\\\\/:*?\"<>|]", "_").trim();
        // Remove leading dots and traversal patterns
        while (name.startsWith(".")) {
            name = name.substring(1).trim();
        }
        name = name.replace("..", "_");

        String lower = name.toLowerCase(Locale.ROOT);
        String matchedExt = null;
        for (String ext : ALLOWED_EXT_TO_MIME.keySet()) {
            if (lower.endsWith(ext)) {
                matchedExt = ext;
                break;
            }
        }
        if (matchedExt == null) {
            // Infer safe extension from requestedMime if allowlisted, otherwise reject
            String reqMime = requestedMime == null ? "" : requestedMime.toLowerCase(Locale.ROOT).trim();
            if (reqMime.startsWith("image/png")) matchedExt = ".png";
            else if (reqMime.startsWith("image/jpeg")) matchedExt = ".jpg";
            else if (reqMime.startsWith("image/webp")) matchedExt = ".webp";
            else if (reqMime.startsWith("image/gif")) matchedExt = ".gif";
            else if (reqMime.startsWith("application/json")) matchedExt = ".json";
            else if (reqMime.startsWith("text/csv")) matchedExt = ".csv";
            else if (reqMime.startsWith("application/zip")) matchedExt = ".zip";
            else return null;

            String stem = name.isEmpty() ? "maiterial-export" : name.replace('.', '_');
            name = stem + matchedExt;
        }

        if (name.length() > MAX_FILENAME_LEN) {
            String stem = name.substring(0, Math.max(1, MAX_FILENAME_LEN - matchedExt.length()));
            name = stem + matchedExt;
        }
        if (name.equals(".") || name.equals("..") || name.isEmpty()) {
            return null;
        }
        return name;
    }

    @PluginMethod
    public void saveToDownloads(PluginCall call) {
        String rawName = call.getString("filename", "maiterial-export.png");
        String requestedMime = call.getString("mimeType", "image/png");
        String base64Data = call.getString("base64Data");

        if (base64Data == null || base64Data.isEmpty()) {
            call.reject("Missing file data");
            return;
        }
        if (base64Data.length() > MAX_BASE64_CHARS) {
            call.reject("File exceeds maximum allowed export size (25 MB).");
            return;
        }

        String safeName = sanitizeFilename(rawName, requestedMime);
        if (safeName == null) {
            call.reject("Unsupported export file type or invalid filename.");
            return;
        }

        String lowerName = safeName.toLowerCase(Locale.ROOT);
        String enforcedMime = "application/octet-stream";
        for (Map.Entry<String, String> entry : ALLOWED_EXT_TO_MIME.entrySet()) {
            if (lowerName.endsWith(entry.getKey())) {
                enforcedMime = entry.getValue();
                break;
            }
        }

        try {
            byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);
            if (bytes == null || bytes.length == 0 || bytes.length > MAX_DECODED_BYTES) {
                call.reject("Decoded file exceeds maximum allowed export size.");
                return;
            }
            String savedPath;

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver resolver = getContext().getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                values.put(MediaStore.Downloads.MIME_TYPE, enforcedMime);
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/MaiterialNet");
                values.put(MediaStore.Downloads.IS_PENDING, 1);

                Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) {
                    call.reject("Unable to create file in Downloads");
                    return;
                }
                boolean writeOk = false;
                try (OutputStream out = resolver.openOutputStream(uri)) {
                    if (out == null) {
                        call.reject("Unable to open Downloads output stream");
                        return;
                    }
                    out.write(bytes);
                    out.flush();
                    writeOk = true;
                } finally {
                    if (!writeOk) {
                        try {
                            resolver.delete(uri, null, null);
                        } catch (Exception ignored) {
                            // ignore
                        }
                    }
                }
                values.clear();
                values.put(MediaStore.Downloads.IS_PENDING, 0);
                resolver.update(uri, values, null, null);
                savedPath = "Downloads/MaiterialNet/" + safeName;
            } else {
                File dir = new File(getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "MaiterialNet");
                if (!dir.exists()) dir.mkdirs();
                File outFile = new File(dir, safeName);
                String canonicalDir = dir.getCanonicalPath() + File.separator;
                if (!outFile.getCanonicalPath().startsWith(canonicalDir)) {
                    call.reject("Blocked unsafe output path.");
                    return;
                }
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write(bytes);
                    fos.flush();
                }
                savedPath = outFile.getAbsolutePath();
            }

            final String toastMsg = "Saved to " + savedPath;
            getActivity().runOnUiThread(() ->
                Toast.makeText(getContext(), toastMsg, Toast.LENGTH_SHORT).show()
            );

            JSObject ret = new JSObject();
            ret.put("savedPath", savedPath);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to save file.");
        }
    }

    private File writeTempClipboardImage(String rawName, String requestedMime, String base64Data) throws Exception {
        if (base64Data == null || base64Data.isEmpty()) {
            throw new IllegalArgumentException("Missing image data");
        }
        if (base64Data.length() > MAX_BASE64_CHARS) {
            throw new IllegalArgumentException("Image exceeds maximum allowed size (25 MB).");
        }
        String safeName = sanitizeFilename(rawName, requestedMime);
        if (safeName == null) {
            throw new IllegalArgumentException("Unsupported image format or invalid filename.");
        }
        String lower = safeName.toLowerCase(Locale.ROOT);
        if (!lower.endsWith(".png") && !lower.endsWith(".jpg") && !lower.endsWith(".jpeg") && !lower.endsWith(".webp") && !lower.endsWith(".gif")) {
            throw new IllegalArgumentException("Only raster images can be copied or shared.");
        }

        byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);
        if (bytes == null || bytes.length == 0 || bytes.length > MAX_DECODED_BYTES) {
            throw new IllegalArgumentException("Decoded image exceeds size limit.");
        }

        File dir = new File(getContext().getCacheDir(), "clipboard");
        if (!dir.exists() && !dir.mkdirs()) {
            throw new IllegalStateException("Unable to prepare image cache directory.");
        }

        // Keep at most the 5 newest temporary clipboard/share images so cache stays small
        File[] existing = dir.listFiles();
        if (existing != null && existing.length >= 6) {
            Arrays.sort(existing, Comparator.comparingLong(File::lastModified));
            for (int i = 0; i < existing.length - 4; i++) {
                try {
                    existing[i].delete();
                } catch (Exception ignored) {
                    // ignore
                }
            }
        }

        String uniqueName = System.currentTimeMillis() + "_" + safeName;
        if (uniqueName.length() > MAX_FILENAME_LEN) {
            int dot = safeName.lastIndexOf('.');
            String ext = dot >= 0 ? safeName.substring(dot) : ".png";
            uniqueName = System.currentTimeMillis() + ext;
        }
        File outFile = new File(dir, uniqueName);
        String canonicalDir = dir.getCanonicalPath() + File.separator;
        if (!outFile.getCanonicalPath().startsWith(canonicalDir)) {
            throw new SecurityException("Blocked unsafe cache output path.");
        }
        try (FileOutputStream fos = new FileOutputStream(outFile)) {
            fos.write(bytes);
            fos.flush();
        }
        return outFile;
    }

    private String resolveImageMime(File file) {
        String lower = file.getName().toLowerCase(Locale.ROOT);
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".gif")) return "image/gif";
        return "image/png";
    }

    @PluginMethod
    public void copyImageToClipboard(PluginCall call) {
        String rawName = call.getString("filename", "maiterial-image.png");
        String requestedMime = call.getString("mimeType", "image/png");
        String base64Data = call.getString("base64Data");
        try {
            File outFile = writeTempClipboardImage(rawName, requestedMime, base64Data);
            Context ctx = getContext();
            Uri contentUri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", outFile);
            getActivity().runOnUiThread(() -> {
                try {
                    ClipboardManager cm = (ClipboardManager) ctx.getSystemService(Context.CLIPBOARD_SERVICE);
                    if (cm == null) {
                        call.reject("Clipboard service unavailable.");
                        return;
                    }
                    ClipData clip = ClipData.newUri(ctx.getContentResolver(), "Maiterial Net Image", contentUri);
                    cm.setPrimaryClip(clip);
                    JSObject ret = new JSObject();
                    ret.put("ok", true);
                    call.resolve(ret);
                } catch (Exception e) {
                    call.reject("Failed to copy image to clipboard.");
                }
            });
        } catch (Exception e) {
            call.reject(e.getMessage() != null ? e.getMessage() : "Failed to prepare image for clipboard.");
        }
    }

    @PluginMethod
    public void shareImage(PluginCall call) {
        String rawName = call.getString("filename", "maiterial-image.png");
        String requestedMime = call.getString("mimeType", "image/png");
        String base64Data = call.getString("base64Data");
        String title = call.getString("title", "Share Image");
        try {
            File outFile = writeTempClipboardImage(rawName, requestedMime, base64Data);
            String mime = resolveImageMime(outFile);
            Context ctx = getContext();
            Uri contentUri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", outFile);
            getActivity().runOnUiThread(() -> {
                try {
                    Intent send = new Intent(Intent.ACTION_SEND);
                    send.setType(mime);
                    send.putExtra(Intent.EXTRA_STREAM, contentUri);
                    send.setClipData(ClipData.newRawUri("Maiterial Net Image", contentUri));
                    send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    Intent chooser = Intent.createChooser(send, title);
                    chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    getActivity().startActivity(chooser);
                    JSObject ret = new JSObject();
                    ret.put("ok", true);
                    call.resolve(ret);
                } catch (Exception e) {
                    call.reject("Unable to open Android share sheet.");
                }
            });
        } catch (Exception e) {
            call.reject(e.getMessage() != null ? e.getMessage() : "Failed to prepare image for sharing.");
        }
    }
}
