package net.maiterial.app;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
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
import java.net.URI;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {

    private static final String GITHUB_OWNER_REPO_PREFIX = "/betaindo45/maiterial-net/releases/download/";
    private static final Set<String> ALLOWED_REDIRECT_CDN_HOSTS = new HashSet<>(Arrays.asList(
        "objects.githubusercontent.com",
        "release-assets.githubusercontent.com",
        "github-releases.githubusercontent.com"
    ));

    private static final String APK_MIME = "application/vnd.android.package-archive";
    private static final long MAX_APK_BYTES = 150L * 1024L * 1024L; // 150 MB hard cap
    private static final int MAX_REDIRECTS = 6;

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean downloadBusy = new AtomicBoolean(false);
    private final Object fileLock = new Object();

    @Override
    protected void handleOnDestroy() {
        super.handleOnDestroy();
        executor.shutdownNow();
    }

    private File getUpdateApkFile() {
        File dir = new File(getContext().getCacheDir(), "updates");
        if (!dir.exists()) {
            dir.mkdirs();
        }
        return new File(dir, "Maiterial-Net-update.apk");
    }

    private boolean hasUnsafeRawPath(String rawPath) {
        if (rawPath == null || rawPath.isEmpty()) return true;
        String lower = rawPath.toLowerCase(Locale.ROOT);
        return lower.contains("..")
            || lower.contains("%2e")
            || lower.contains("\\")
            || lower.contains("%5c")
            || lower.contains("%00")
            || lower.indexOf('\r') >= 0
            || lower.indexOf('\n') >= 0;
    }

    /**
     * Initial download URLs MUST point strictly to this repository's GitHub Releases download path.
     * Direct *.githubusercontent.com URLs are never accepted as initial URLs.
     */
    private boolean isAllowedInitialUrl(String rawUrl) {
        try {
            if (rawUrl == null || rawUrl.isEmpty()) return false;
            URI uri = new URI(rawUrl);
            if (!"https".equalsIgnoreCase(uri.getScheme())) return false;
            if (uri.getRawUserInfo() != null) return false;
            int port = uri.getPort();
            if (port != -1 && port != 443) return false;
            String host = uri.getHost();
            if (host == null || !"github.com".equals(host.toLowerCase(Locale.ROOT))) return false;
            String rawPath = uri.getRawPath();
            if (hasUnsafeRawPath(rawPath)) return false;
            String normalizedPath = uri.normalize().getPath();
            if (normalizedPath == null) return false;
            String lowerPath = normalizedPath.toLowerCase(Locale.ROOT);
            return lowerPath.startsWith(GITHUB_OWNER_REPO_PREFIX) && lowerPath.endsWith(".apk");
        } catch (Exception e) {
            return false;
        }
    }

    /**
     * Redirect hops originating from a validated github.com release URL may target either
     * the same repository's release URL or GitHub's official release asset CDN hosts.
     */
    private boolean isAllowedRedirectUrl(String rawUrl) {
        if (isAllowedInitialUrl(rawUrl)) return true;
        try {
            if (rawUrl == null || rawUrl.isEmpty()) return false;
            URI uri = new URI(rawUrl);
            if (!"https".equalsIgnoreCase(uri.getScheme())) return false;
            if (uri.getRawUserInfo() != null) return false;
            int port = uri.getPort();
            if (port != -1 && port != 443) return false;
            String host = uri.getHost();
            if (host == null) return false;
            if (!ALLOWED_REDIRECT_CDN_HOSTS.contains(host.toLowerCase(Locale.ROOT))) return false;
            return !hasUnsafeRawPath(uri.getRawPath());
        } catch (Exception e) {
            return false;
        }
    }

    private Set<String> extractCertDigests(PackageInfo info) throws Exception {
        Set<String> digests = new HashSet<>();
        Signature[] sigs = null;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            SigningInfo signingInfo = info.signingInfo;
            if (signingInfo != null) {
                sigs = signingInfo.hasMultipleSigners()
                    ? signingInfo.getApkContentsSigners()
                    : signingInfo.getSigningCertificateHistory();
            }
        }
        if ((sigs == null || sigs.length == 0) && info.signatures != null) {
            sigs = info.signatures;
        }
        if (sigs == null || sigs.length == 0) {
            return digests;
        }
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        for (Signature sig : sigs) {
            if (sig == null) continue;
            byte[] hash = md.digest(sig.toByteArray());
            StringBuilder sb = new StringBuilder(hash.length * 2);
            for (byte b : hash) {
                sb.append(String.format(Locale.ROOT, "%02x", b));
            }
            digests.add(sb.toString());
        }
        return digests;
    }

    private long getVersionCodeCompat(PackageInfo info) {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
            ? info.getLongVersionCode()
            : info.versionCode;
    }

    /**
     * Verifies the downloaded APK before invoking Android's system Package Installer:
     * 1. Valid APK archive parseable by PackageManager
     * 2. Exact applicationId match (prevents lookalike app installation)
     * 3. Exact signing certificate SHA-256 match with the currently installed app
     * 4. Strictly higher versionCode (prevents rollback / downgrade attacks)
     */
    private String verifyDownloadedApk(File apkFile) {
        try {
            if (!apkFile.exists() || apkFile.length() <= 0 || apkFile.length() > MAX_APK_BYTES) {
                return "Downloaded APK is empty or exceeds size limit.";
            }
            Context ctx = getContext();
            PackageManager pm = ctx.getPackageManager();
            int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? PackageManager.GET_SIGNING_CERTIFICATES
                : PackageManager.GET_SIGNATURES;

            PackageInfo installedInfo = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                ? pm.getPackageInfo(ctx.getPackageName(), PackageManager.PackageInfoFlags.of(flags))
                : pm.getPackageInfo(ctx.getPackageName(), flags);

            PackageInfo archiveInfo = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                ? pm.getPackageArchiveInfo(apkFile.getAbsolutePath(), PackageManager.PackageInfoFlags.of(flags))
                : pm.getPackageArchiveInfo(apkFile.getAbsolutePath(), flags);

            if (archiveInfo == null) {
                return "Downloaded file is not a valid Android APK archive.";
            }
            if (!ctx.getPackageName().equals(archiveInfo.packageName)) {
                return "Blocked update: APK package ID does not match Maiterial Net.";
            }
            Set<String> installedCerts = extractCertDigests(installedInfo);
            Set<String> archiveCerts = extractCertDigests(archiveInfo);
            if (installedCerts.isEmpty() || archiveCerts.isEmpty() || !installedCerts.equals(archiveCerts)) {
                return "Blocked update: APK signing certificate does not match the installed app.";
            }
            long installedCode = getVersionCodeCompat(installedInfo);
            long archiveCode = getVersionCodeCompat(archiveInfo);
            if (archiveCode <= installedCode) {
                return "Blocked update: APK version (" + archiveCode + ") is not newer than installed (" + installedCode + ").";
            }
            return null;
        } catch (Exception e) {
            return "Failed to verify downloaded APK integrity.";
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

            JSObject res = new JSObject();
            res.put("versionName", info.versionName != null ? info.versionName : "1.0.0");
            res.put("versionCode", getVersionCodeCompat(info));
            res.put("allowSelfUpdate", BuildConfig.ALLOW_SELF_UPDATE);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Unable to read app version.");
        }
    }

    @PluginMethod
    public void canRequestPackageInstalls(PluginCall call) {
        JSObject res = new JSObject();
        res.put("allowed", BuildConfig.ALLOW_SELF_UPDATE && hasInstallPermission());
        call.resolve(res);
    }

    @PluginMethod
    public void openInstallPermissionSettings(PluginCall call) {
        if (!BuildConfig.ALLOW_SELF_UPDATE) {
            call.reject("In-app APK updates are disabled in store builds.");
            return;
        }
        try {
            openUnknownSourcesSettings();
            JSObject res = new JSObject();
            res.put("ok", true);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Unable to open install permission settings.");
        }
    }

    @PluginMethod
    public void installDownloadedApk(PluginCall call) {
        if (!BuildConfig.ALLOW_SELF_UPDATE) {
            call.reject("In-app APK updates are disabled in store builds.");
            return;
        }
        if (downloadBusy.get()) {
            call.reject("An update download is currently in progress.");
            return;
        }
        synchronized (fileLock) {
            try {
                File apkFile = getUpdateApkFile();
                if (!apkFile.exists() || apkFile.length() == 0) {
                    call.reject("No downloaded update APK found. Please download again.");
                    return;
                }
                String verifyError = verifyDownloadedApk(apkFile);
                if (verifyError != null) {
                    apkFile.delete();
                    call.reject(verifyError);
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
                call.reject("Unable to start APK installer.");
            }
        }
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        if (!BuildConfig.ALLOW_SELF_UPDATE) {
            call.reject("In-app APK updates are disabled in store builds.");
            return;
        }
        String initialUrl = call.getString("url", "");
        if (!isAllowedInitialUrl(initialUrl)) {
            call.reject("Blocked untrusted APK download URL.");
            return;
        }
        if (!downloadBusy.compareAndSet(false, true)) {
            call.reject("An update download is already in progress.");
            return;
        }

        executor.execute(() -> {
            HttpURLConnection conn = null;
            File tmpFile = null;
            try {
                String currentUrl = initialUrl;
                int redirects = 0;
                boolean got2xx = false;

                while (redirects <= MAX_REDIRECTS) {
                    boolean allowed = (redirects == 0)
                        ? isAllowedInitialUrl(currentUrl)
                        : isAllowedRedirectUrl(currentUrl);
                    if (!allowed) {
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
                        conn = null;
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
                    got2xx = true;
                    break;
                }

                if (!got2xx || conn == null) {
                    call.reject("Too many redirects while downloading update.");
                    return;
                }

                long totalBytes = conn.getContentLengthLong();
                if (totalBytes > MAX_APK_BYTES) {
                    call.reject("Update APK exceeds maximum permitted size.");
                    return;
                }

                File apkFile = getUpdateApkFile();
                tmpFile = File.createTempFile("maiterial-update-", ".apk.part", apkFile.getParentFile());

                long received = 0;
                long lastEmit = 0;
                try (InputStream in = conn.getInputStream();
                     FileOutputStream out = new FileOutputStream(tmpFile)) {
                    byte[] buffer = new byte[16384];
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        received += read;
                        if (received > MAX_APK_BYTES) {
                            call.reject("Update APK exceeded maximum permitted download size.");
                            return;
                        }
                        out.write(buffer, 0, read);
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

                if (received <= 0 || (totalBytes > 0 && received != totalBytes)) {
                    call.reject("Downloaded update APK appears incomplete or truncated.");
                    return;
                }

                // Verify APK package ID, signing certificate, and versionCode BEFORE promoting to apkFile
                String verifyError = verifyDownloadedApk(tmpFile);
                if (verifyError != null) {
                    call.reject(verifyError);
                    return;
                }

                synchronized (fileLock) {
                    if (apkFile.exists()) {
                        apkFile.delete();
                    }
                    if (!tmpFile.renameTo(apkFile)) {
                        call.reject("Failed to finalize downloaded APK.");
                        return;
                    }
                    tmpFile = null; // renamed cleanly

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
                }
            } catch (Exception e) {
                call.reject("Update download failed: " + e.getMessage());
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
                if (tmpFile != null && tmpFile.exists()) {
                    tmpFile.delete();
                }
                downloadBusy.set(false);
            }
        });
    }
}
