package com.yogesh.mediationspace.update;

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import androidx.lifecycle.Lifecycle;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;

@CapacitorPlugin(name = "AppUpdate")
public class AppUpdatePlugin extends Plugin {
    private boolean externalScreenOpened; // main thread only

    private UpdateStore store() { return UpdateStore.get(getContext()); }

    @PluginMethod public void getState(PluginCall call) { call.resolve(store().state()); }
    @PluginMethod public void startDownload(PluginCall call) { call.resolve(store().start(call.getString("tag"))); }
    @PluginMethod public void cancel(PluginCall call) { call.resolve(store().cancel()); }

    private boolean canInstall() {
        return Build.VERSION.SDK_INT < 26 || getContext().getPackageManager().canRequestPackageInstalls();
    }

    @PluginMethod public void install(PluginCall call) {
        UpdateStore store = store();
        File verified = store.verifiedForInstall();
        if (verified == null) { call.resolve(store.state()); return; }
        getActivity().runOnUiThread(() -> {
            synchronized (store) {
                if (!externalScreenOpened && store.canOpen(verified)
                        && getActivity().getLifecycle().getCurrentState().isAtLeast(Lifecycle.State.RESUMED)) {
                    try {
                        boolean allowed = canInstall();
                        Intent intent;
                        if (!allowed) {
                            intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                    Uri.parse("package:" + getContext().getPackageName()));
                        } else {
                            Uri apk = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", verified);
                            intent = new Intent(Intent.ACTION_INSTALL_PACKAGE, apk);
                            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        }
                        getActivity().startActivity(intent);
                        externalScreenOpened = true;
                        store.opened(allowed);
                    } catch (RuntimeException unavailable) { store.launchFailed(); }
                }
                call.resolve(store.state());
            }
        });
    }

    @Override protected void handleOnResume() {
        externalScreenOpened = false;
        UpdateStore store = UpdateStore.existing();
        // No automatic launch on resume. The user can explicitly retry after denial or cancellation.
        if (store != null) store.returned(canInstall());
    }
}
