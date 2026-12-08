package net.maiterial.app;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.widget.Toast;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.Collections;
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
}
