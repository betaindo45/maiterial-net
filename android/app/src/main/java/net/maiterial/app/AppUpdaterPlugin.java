package net.maiterial.app;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {

    private static final Set<String> ALLOWED_APK_HOSTS = new HashSet<>(Arrays.asList(
        "github.com",
        "objects.githubusercontent.com",
        "release-assets.githubusercontent.com",
        "github-releases.githubusercontent.com"
    ));

    private static final String APK_MIME = "application/vnd.android.package-archive";
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    private File getUpdateApkFile() {
        File dir = new File(getContext().getCacheDir(), "updates");
        if (!dir.exists()) {
            dir.mkdirs();
        }
        return new File(dir, "Maiterial-Net-update.apk");
    }

    private boolean isAllowedDownloadUrl(String rawUrl) {
        try {
            URL u = new URL(rawUrl);
            if (!"https".equalsIgnoreCase(u.getProtocol())) return false;
            String host = u.getHost().toLowerCase();
            if (!ALLOWED_APK_HOSTS.contains(host)) return false;
            if ("github.com".equals(host)) {
                return u.getPath().toLowerCase().startsWith("/betaindo45/maiterial-net/releases/");
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private boolean hasInstallPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return getContext().getPackageManager().canRequestPackageInstalls();
        }
        return true;
    }

    private void openUnknownSourcesSettings() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Intent intent = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + getContext().getPackageName())
            );
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        }
    }

    private void launchApkInstaller(File apkFile) {
        Context ctx = getContext();
        Uri contentUri = FileProvider.getUriForFile(
            ctx,
            ctx.getPackageName() + ".fileprovider",
            apkFile
        );
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(contentUri, APK_MIME);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        ctx.startActivity(intent);
    }

    @PluginMethod
    public void getAppVersion(PluginCall call) {
        try {
            Context ctx = getContext();
            PackageManager pm = ctx.getPackageManager();
            PackageInfo info = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                ? pm.getPackageInfo(ctx.getPackageName(), PackageManager.PackageInfoFlags.of(0))
                : pm.getPackageInfo(ctx.getPackageName(), 0);

            long versionCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? info.getLongVersionCode()
                : info.versionCode;

            JSObject res = new JSObject();
            res.put("versionName", info.versionName != null ? info.versionName : "1.0.0");
            res.put("versionCode", versionCode);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Unable to read app version: " + e.getMessage());
        }
    }

    @PluginMethod
    public void canRequestPackageInstalls(PluginCall call) {
        JSObject res = new JSObject();
        res.put("allowed", hasInstallPermission());
        call.resolve(res);
    }

    @PluginMethod
    public void openInstallPermissionSettings(PluginCall call) {
        try {
            openUnknownSourcesSettings();
            JSObject res = new JSObject();
            res.put("ok", true);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Unable to open install permission settings: " + e.getMessage());
        }
    }

    @PluginMethod
    public void installDownloadedApk(PluginCall call) {
        try {
            File apkFile = getUpdateApkFile();
            if (!apkFile.exists() || apkFile.length() == 0) {
                call.reject("No downloaded update APK found. Please download again.");
                return;
            }
            if (!hasInstallPermission()) {
                openUnknownSourcesSettings();
                JSObject res = new JSObject();
                res.put("status", "needs_permission");
                call.resolve(res);
                return;
            }
            launchApkInstaller(apkFile);
            JSObject res = new JSObject();
            res.put("status", "installing");
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Unable to start APK installer: " + e.getMessage());
        }
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String initialUrl = call.getString("url", "");
        if (!isAllowedDownloadUrl(initialUrl)) {
            call.reject("Blocked untrusted APK download URL.");
            return;
        }

        executor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                String currentUrl = initialUrl;
                int redirects = 0;
                while (redirects < 6) {
                    if (!isAllowedDownloadUrl(currentUrl)) {
                        call.reject("Blocked untrusted redirect during update download.");
                        return;
                    }
                    URL url = new URL(currentUrl);
                    conn = (HttpURLConnection) url.openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(30000);
                    conn.setRequestProperty("Accept", "application/octet-stream");
                    conn.setRequestProperty("User-Agent", "MaiterialNet-AndroidUpdater");

                    int code = conn.getResponseCode();
                    if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                        String location = conn.getHeaderField("Location");
                        conn.disconnect();
                        if (location == null || location.isEmpty()) {
                            call.reject("Invalid redirect from GitHub Releases.");
                            return;
                        }
                        currentUrl = new URL(url, location).toString();
                        redirects++;
                        continue;
                    }
                    if (code < 200 || code >= 300) {
                        call.reject("Update download failed (HTTP " + code + ").");
                        return;
                    }
                    break;
                }

                if (conn == null) {
                    call.reject("Too many redirects while downloading update.");
                    return;
                }

                long totalBytes = conn.getContentLengthLong();
                File apkFile = getUpdateApkFile();
                File tmpFile = new File(apkFile.getParentFile(), "Maiterial-Net-update.apk.part");

                long received = 0;
                long lastEmit = 0;
                try (InputStream in = conn.getInputStream();
                     FileOutputStream out = new FileOutputStream(tmpFile)) {
                    byte[] buffer = new byte[16384];
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        out.write(buffer, 0, read);
                        received += read;
                        long now = System.currentTimeMillis();
                        if (now - lastEmit >= 120) {
                            lastEmit = now;
                            JSObject progress = new JSObject();
                            progress.put("receivedBytes", received);
                            progress.put("totalBytes", totalBytes);
                            progress.put("percent", totalBytes > 0 ? Math.min(99, (int) ((received * 100L) / totalBytes)) : -1);
                            notifyListeners("downloadProgress", progress);
                        }
                    }
                    out.flush();
                }

                if (apkFile.exists()) {
                    apkFile.delete();
                }
                if (!tmpFile.renameTo(apkFile)) {
                    call.reject("Failed to finalize downloaded APK.");
                    return;
                }

                JSObject doneProgress = new JSObject();
                doneProgress.put("receivedBytes", received);
                doneProgress.put("totalBytes", totalBytes > 0 ? totalBytes : received);
                doneProgress.put("percent", 100);
                notifyListeners("downloadProgress", doneProgress);

                if (!hasInstallPermission()) {
                    openUnknownSourcesSettings();
                    JSObject res = new JSObject();
                    res.put("status", "needs_permission");
                    res.put("sizeBytes", received);
                    call.resolve(res);
                    return;
                }

                launchApkInstaller(apkFile);
                JSObject res = new JSObject();
                res.put("status", "installing");
                res.put("sizeBytes", received);
                call.resolve(res);
            } catch (Exception e) {
                call.reject("Update download failed: " + e.getMessage());
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
        });
    }
}
