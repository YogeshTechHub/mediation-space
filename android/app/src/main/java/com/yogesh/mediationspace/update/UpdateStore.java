package com.yogesh.mediationspace.update;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.os.Build;
import com.getcapacitor.JSObject;
import org.json.JSONObject;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import javax.net.ssl.HttpsURLConnection;

/** Process-owned; never retains an Activity. All state transitions are serialized under this monitor. */
final class UpdateStore {
    private static final long MAX_BYTES = 256L * 1024 * 1024;
    private static volatile UpdateStore instance;
    static UpdateStore existing() { return instance; }
    static synchronized UpdateStore get(Context context) {
        if (instance == null) instance = new UpdateStore(context.getApplicationContext());
        return instance;
    }

    private final Context app;
    private final File directory;
    private final ExecutorService transfers;
    private String status = "idle", tag, error;
    private File file, partial;
    private long bytes, total = -1, generation;
    private Future<?> transfer;

    private UpdateStore(Context app) {
        this(app, new File(app.getCacheDir(), "app-updates"), Executors.newSingleThreadExecutor());
    }

    UpdateStore(Context app, File directory, ExecutorService transfers) {
        this.app = app;
        this.directory = directory;
        this.transfers = transfers;
        // An atomic rename is the only commit marker. Neither a killed transfer nor an
        // unverified archive can be restored as ready. No network request on startup.
        File[] entries = directory.listFiles();
        if (entries == null) return;
        for (File entry : entries) {
            String name = entry.getName();
            if (file == null && name.endsWith(".apk") && !name.endsWith(".part.apk") && name.contains("_")) {
                try {
                    ReleasePolicy release = ReleasePolicy.parse(name.substring(0, name.indexOf('_')));
                    verify(entry, release);
                    file = entry;
                    tag = release.tag;
                    bytes = total = entry.length();
                    status = "ready";
                    continue;
                } catch (Exception invalidOrAlreadyInstalled) { /* discard below */ }
            }
            entry.delete();
        }
    }

    synchronized JSObject state() {
        if (file != null && !file.isFile()) fail("The staged update is missing. Download it again.");
        return new JSObject().put("status", status).put("tag", tag == null ? JSONObject.NULL : tag)
                .put("downloadedBytes", bytes).put("totalBytes", total < 0 ? JSONObject.NULL : total)
                .put("error", error == null ? JSONObject.NULL : error);
    }

    synchronized JSObject start(String requested) {
        ReleasePolicy release;
        try { release = ReleasePolicy.parse(requested); }
        catch (IllegalArgumentException invalid) {
            // Invalid input never interrupts a legitimate transfer or removes a verified update.
            if (file == null && !"downloading".equals(status)) { tag = null; fail("Invalid update tag."); }
            return state();
        }
        state(); // Reconcile cache eviction before deduplication.
        if (release.tag.equals(tag) && !"failed".equals(status)) return state();
        cancel();
        long id = generation;
        tag = release.tag;
        status = "downloading";
        // A new name per transfer means a previous installer's URI never points to a replacement APK.
        String basename = tag + "_" + UUID.randomUUID();
        File temp = new File(directory, basename + ".part.apk");
        File apk = new File(directory, basename + ".apk");
        partial = temp;
        transfer = transfers.submit(() -> download(release, id, temp, apk));
        return state();
    }

    synchronized JSObject cancel() {
        generation++;
        if (transfer != null) transfer.cancel(true);
        transfer = null;
        if (partial != null) partial.delete();
        if (file != null) file.delete();
        partial = file = null;
        status = "idle";
        error = tag = null;
        bytes = 0;
        total = -1;
        return state();
    }

    private void fail(String message) {
        if (file != null) file.delete();
        file = null;
        error = message;
        status = "failed";
        bytes = 0;
        total = -1;
    }

    private synchronized void checkCurrent(long id) throws IOException {
        if (id != generation || Thread.currentThread().isInterrupted()) throw new IOException();
    }

    private void download(ReleasePolicy release, long id, File temp, File apk) {
        HttpsURLConnection connection = null;
        String message = "Download failed. Check your connection and free storage, then retry.";
        try {
            checkCurrent(id);
            if (!directory.isDirectory() && !directory.mkdirs()) throw new IOException();
            URL url = new URL(release.url());
            for (int redirects = 0; ; redirects++) {
                checkCurrent(id);
                if (redirects > 5 || !ReleasePolicy.allowed(url)) throw new IOException();
                connection = (HttpsURLConnection) url.openConnection();
                connection.setConnectTimeout(15000);
                connection.setReadTimeout(20000);
                connection.setInstanceFollowRedirects(false);
                connection.setUseCaches(false);
                connection.setRequestProperty("Accept-Encoding", "identity");
                int code = connection.getResponseCode();
                if (code == 200) break;
                String next = connection.getHeaderField("Location");
                if (code < 300 || code > 399 || next == null) throw new IOException();
                url = new URL(url, next);
                connection.disconnect();
                connection = null;
            }
            String header = connection.getHeaderField("Content-Length");
            long expected = header == null ? -1 : Long.parseLong(header);
            if (expected == 0 || expected < -1 || expected > MAX_BYTES) throw new IOException();
            long count = 0;
            synchronized (this) { checkCurrent(id); total = expected; }
            try (InputStream in = connection.getInputStream(); FileOutputStream out = new FileOutputStream(temp)) {
                byte[] buffer = new byte[65536];
                for (int n; (n = in.read(buffer)) != -1;) {
                    checkCurrent(id);
                    count += n;
                    if (count > MAX_BYTES || (expected >= 0 && count > expected)) throw new IOException();
                    out.write(buffer, 0, n);
                    synchronized (this) { checkCurrent(id); bytes = count; }
                }
                if (count == 0 || (expected >= 0 && expected != count)) throw new IOException();
            }
            checkCurrent(id);
            message = "Update verification failed. The APK must be a newer release signed by the installed app's signer.";
            verify(temp, release);
            synchronized (this) {
                checkCurrent(id);
                if (!temp.renameTo(apk)) throw new IOException();
                file = apk;
                partial = null;
                status = "ready";
                total = count;
            }
        } catch (Exception failure) {
            synchronized (this) { if (generation == id) fail(message); }
        } finally {
            if (connection != null) connection.disconnect();
            temp.delete();
            synchronized (this) { if (generation == id) { partial = null; transfer = null; } }
        }
    }

    @SuppressWarnings("deprecation")
    private void verify(File archive, ReleasePolicy release) throws Exception {
        if (!archive.isFile() || archive.length() == 0 || archive.length() > MAX_BYTES) throw new IOException();
        PackageManager pm = app.getPackageManager();
        int flags = Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo installed = pm.getPackageInfo(app.getPackageName(), flags);
        PackageInfo update = pm.getPackageArchiveInfo(archive.getAbsolutePath(), flags);
        if (update == null || !release.accepts(app.getPackageName(), update.packageName, code(installed), code(update),
                update.versionName, signers(installed), signers(update))) throw new IOException();
    }

    @SuppressWarnings("deprecation")
    private static long code(PackageInfo info) {
        return Build.VERSION.SDK_INT >= 28 ? info.getLongVersionCode() : info.versionCode;
    }

    @SuppressWarnings("deprecation")
    private static String[] signers(PackageInfo info) throws IOException {
        // Require the exact current signer set, not merely an entry in signing history.
        Signature[] signatures = Build.VERSION.SDK_INT >= 28
                ? (info.signingInfo == null ? null : info.signingInfo.getApkContentsSigners()) : info.signatures;
        if (signatures == null || signatures.length == 0) throw new IOException();
        String[] result = new String[signatures.length];
        for (int i = 0; i < signatures.length; i++) result[i] = signatures[i].toCharsString();
        return result;
    }

    // Called on the Capacitor plugin thread; expensive archive parsing must never run on the UI thread.
    File verifiedForInstall() {
        File candidate;
        String requested;
        synchronized (this) {
            if (file == null || "installerOpened".equals(status)) return null;
            candidate = file;
            requested = tag;
        }
        try { verify(candidate, ReleasePolicy.parse(requested)); }
        catch (Exception invalid) {
            synchronized (this) { if (file == candidate) fail("Update verification failed. Download the APK again."); }
            return null;
        }
        return candidate;
    }

    synchronized boolean canOpen(File candidate) {
        return candidate != null && file == candidate && ("ready".equals(status) || "permissionRequired".equals(status));
    }
    synchronized void opened(boolean permissionGranted) { status = permissionGranted ? "installerOpened" : "permissionRequired"; }
    synchronized void launchFailed() { fail("Android could not open the installer or its settings. Please retry."); }
    synchronized void returned(boolean permissionGranted) {
        if ("installerOpened".equals(status) || ("permissionRequired".equals(status) && permissionGranted)) status = "ready";
    }
}
