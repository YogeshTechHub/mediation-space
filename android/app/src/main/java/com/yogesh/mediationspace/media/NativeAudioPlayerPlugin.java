package com.yogesh.mediationspace.media;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(
    name = "NativeAudioPlayer",
    permissions = {
        @Permission(
            strings = { Manifest.permission.POST_NOTIFICATIONS },
            alias = NativeAudioPlayerPlugin.NOTIFICATION_ALIAS
        )
    }
)
public class NativeAudioPlayerPlugin extends Plugin implements MediationMediaService.ServiceListener {

    static final String NOTIFICATION_ALIAS = "notifications";

    private interface ServiceAction {
        void run(MediationMediaService service);
    }

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final List<ServiceAction> pendingActions = new ArrayList<>();

    @Nullable private MediationMediaService mediaService;
    private boolean isBound = false;
    private boolean isBinding = false;

    private final ServiceConnection serviceConnection = new ServiceConnection() {
        @Override
        public void onServiceConnected(ComponentName name, IBinder service) {
            isBinding = false;
            if (!(service instanceof MediationMediaService.LocalBinder)) {
                return;
            }
            mediaService = ((MediationMediaService.LocalBinder) service).getService();
            isBound = true;
            mediaService.setServiceListener(NativeAudioPlayerPlugin.this);

            List<ServiceAction> actionsToRun = new ArrayList<>(pendingActions);
            pendingActions.clear();
            for (ServiceAction action : actionsToRun) {
                action.run(mediaService);
            }
        }

        @Override
        public void onServiceDisconnected(ComponentName name) {
            isBound = false;
            isBinding = false;
            mediaService = null;
        }
    };

    @Override
    public void load() {
        super.load();
        mainHandler.post(this::ensureServiceBound);
    }

    @Override
    protected void handleOnDestroy() {
        mainHandler.post(() -> {
            pendingActions.clear();
            if (mediaService != null) {
                mediaService.setServiceListener(null);
            }
            if (isBound || isBinding) {
                Context context = getContext();
                if (context != null) {
                    try {
                        context.unbindService(serviceConnection);
                    } catch (IllegalArgumentException ignored) {
                        // Already unbound
                    }
                }
            }
            isBound = false;
            isBinding = false;
            mediaService = null;
        });
        super.handleOnDestroy();
    }

    private void ensureServiceBound() {
        if (isBound || isBinding) {
            return;
        }
        Context context = getContext();
        if (context == null) {
            return;
        }
        Intent intent = new Intent(context, MediationMediaService.class);
        intent.setAction(MediationMediaService.ACTION_LOCAL_BIND);
        isBinding = context.bindService(intent, serviceConnection, Context.BIND_AUTO_CREATE);
    }

    private void runWithService(ServiceAction action) {
        mainHandler.post(() -> {
            if (isBound && mediaService != null) {
                action.run(mediaService);
                return;
            }
            pendingActions.add(action);
            ensureServiceBound();
        });
    }

    @PluginMethod
    public void playTrack(PluginCall call) {
        String url = call.getString("url");
        if (url == null || url.trim().isEmpty()) {
            call.reject("Missing required url");
            return;
        }

        String title = call.getString("title", "");
        String artist = call.getString("artist", "");
        String album = call.getString("album", "");
        String trackId = call.getString("trackId");
        String fallbackUrl = call.getString("fallbackUrl");
        Double startPosObj = call.getDouble("startPositionSeconds", 0.0);
        double startPositionSeconds = startPosObj != null ? startPosObj : 0.0;

        Map<String, String> headers = extractHeaders(call.getObject("headers"));
        Double volume = call.getDouble("volume", 1.0);
        if (!isValidVolume(volume)) {
            call.reject("Volume must be between 0 and 1");
            return;
        }

        runWithService(service -> {
            service.playTrack(url.trim(), headers, fallbackUrl, title, artist, album, trackId, startPositionSeconds, volume.floatValue());
            call.resolve(okResult());
        });
    }

    private static boolean isValidVolume(@Nullable Double volume) {
        return volume != null && volume >= 0.0 && volume <= 1.0;
    }

    @PluginMethod
    public void setVolume(PluginCall call) {
        Double volume = call.getDouble("volume");
        if (!isValidVolume(volume)) {
            call.reject("Volume must be between 0 and 1");
            return;
        }
        runWithService(service -> {
            service.setPlaybackVolume(volume.floatValue());
            call.resolve(okResult());
        });
    }

    @PluginMethod
    public void setPlaybackSpeed(PluginCall call) {
        Double rate = call.getDouble("rate");
        if (rate == null || rate < 1.0 || rate > 3.0) {
            call.reject("Playback speed rate must be between 1.0 and 3.0");
            return;
        }
        runWithService(service -> {
            service.setPlaybackSpeed(rate.floatValue());
            call.resolve(okResult());
        });
    }

    @PluginMethod
    public void pause(PluginCall call) {
        runWithService(service -> {
            service.pauseFromUser();
            call.resolve(okResult());
        });
    }

    @PluginMethod
    public void resume(PluginCall call) {
        runWithService(service -> {
            service.resumeFromUser();
            call.resolve(okResult());
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        mainHandler.post(() -> {
            if (isBound && mediaService != null) {
                mediaService.stopAndClosePlayback("user");
                call.resolve(okResult());
            } else if (isBinding) {
                pendingActions.add(service -> {
                    service.stopAndClosePlayback("user");
                    call.resolve(okResult());
                });
            } else {
                call.resolve(okResult());
            }
        });
    }

    @PluginMethod
    public void seekTo(PluginCall call) {
        Double positionObj = call.getDouble("positionSeconds");
        if (positionObj == null) {
            call.reject("Missing required positionSeconds");
            return;
        }
        double positionSeconds = positionObj;
        runWithService(service -> {
            service.seekToSeconds(positionSeconds);
            call.resolve(okResult());
        });
    }

    @PluginMethod
    public void setSleepTimer(PluginCall call) {
        Double durationObj = call.getDouble("durationMinutes");
        if (durationObj == null || durationObj <= 0.0) {
            call.reject("durationMinutes must be greater than 0");
            return;
        }
        double durationMinutes = durationObj;
        runWithService(service -> {
            long stopAtEpochMs = service.setSleepTimerMinutes(durationMinutes);
            JSObject ret = new JSObject();
            ret.put("stopAtEpochMs", stopAtEpochMs);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void clearSleepTimer(PluginCall call) {
        runWithService(service -> {
            service.clearSleepTimer();
            call.resolve(okResult());
        });
    }

    @PluginMethod
    public void getState(PluginCall call) {
        runWithService(service -> {
            MediationMediaService.PlaybackSnapshot snapshot = service.getSnapshot();
            JSObject ret = new JSObject();
            ret.put("isPlaying", snapshot.isPlaying);
            ret.put("positionSeconds", snapshot.positionSeconds);
            ret.put("durationSeconds", snapshot.durationSeconds);
            ret.put("trackId", snapshot.trackId != null ? snapshot.trackId : JSONObject.NULL);
            ret.put("stopAtEpochMs", snapshot.stopAtEpochMs != null ? snapshot.stopAtEpochMs : JSONObject.NULL);
            ret.put("pauseReason", snapshot.pauseReason != null ? snapshot.pauseReason : JSONObject.NULL);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void openExternalUrl(PluginCall call) {
        String url = call.getString("url");
        if (url == null || url.trim().isEmpty()) {
            call.reject("Missing required url");
            return;
        }
        Uri uri;
        try {
            uri = Uri.parse(url.trim());
        } catch (Exception ex) {
            call.reject("Invalid url", ex);
            return;
        }
        if (uri.getScheme() == null) {
            call.reject("URL must include a scheme");
            return;
        }

        mainHandler.post(() -> {
            try {
                Intent intent = new Intent(Intent.ACTION_VIEW, uri);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                Activity activity = getActivity();
                if (activity != null) {
                    activity.startActivity(intent);
                } else {
                    getContext().startActivity(intent);
                }
                call.resolve(okResult());
            } catch (ActivityNotFoundException | SecurityException ex) {
                call.reject("Unable to open external URL", ex);
            }
        });
    }

    @PluginMethod
    public void moveToBackground(PluginCall call) {
        mainHandler.post(() -> {
            Activity activity = getActivity();
            if (activity != null) {
                activity.moveTaskToBack(true);
            }
            call.resolve(okResult());
        });
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            JSObject ret = new JSObject();
            ret.put("granted", NotificationManagerCompat.from(getContext()).areNotificationsEnabled());
            call.resolve(ret);
            return;
        }
        if (getPermissionState(NOTIFICATION_ALIAS) == PermissionState.GRANTED) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        requestPermissionForAlias(NOTIFICATION_ALIAS, call, "notificationPermissionCallback");
    }

    @PluginMethod
    public void setAmbientLayers(PluginCall call) {
        com.getcapacitor.JSArray layersArray = call.getArray("layers");
        boolean playing = Boolean.TRUE.equals(call.getBoolean("playing", false));
        boolean syncWithMain = Boolean.TRUE.equals(call.getBoolean("syncWithMain", false));

        List<MediationMediaService.AmbientLayerSpec> specs = new ArrayList<>();
        if (layersArray != null) {
            for (int i = 0; i < layersArray.length(); i++) {
                JSONObject item = layersArray.optJSONObject(i);
                if (item == null) continue;
                String id = item.optString("id", "").trim();
                String url = item.optString("url", "").trim();
                double vol = item.optDouble("volume", 0.4);
                if (!id.isEmpty() && !url.isEmpty()) {
                    specs.add(new MediationMediaService.AmbientLayerSpec(id, url, (float) vol));
                }
            }
        }

        runWithService(service -> {
            service.setAmbientLayers(specs, playing, syncWithMain);
            call.resolve(okResult());
        });
    }

    @PluginMethod
    public void setAmbientVolumes(PluginCall call) {
        JSObject volumesObj = call.getObject("volumes");
        Double fadeObj = call.getDouble("fadeFactor", 1.0);
        float fadeFactor = fadeObj != null ? fadeObj.floatValue() : 1.0f;

        Map<String, Float> volumes = new HashMap<>();
        if (volumesObj != null) {
            Iterator<String> keys = volumesObj.keys();
            while (keys.hasNext()) {
                String key = keys.next();
                double v = volumesObj.optDouble(key, Double.NaN);
                if (!Double.isNaN(v)) {
                    volumes.put(key, (float) v);
                }
            }
        }

        runWithService(service -> {
            service.setAmbientVolumes(volumes, fadeFactor);
            call.resolve(okResult());
        });
    }

    @PermissionCallback
    private void notificationPermissionCallback(PluginCall call) {
        boolean granted = getPermissionState(NOTIFICATION_ALIAS) == PermissionState.GRANTED;
        JSObject ret = new JSObject();
        ret.put("granted", granted);
        call.resolve(ret);
    }

    @Override
    public void onStateChanged(boolean isPlaying, @Nullable String trackId, @Nullable String pauseReason) {
        JSObject data = new JSObject();
        data.put("isPlaying", isPlaying);
        data.put("trackId", trackId != null ? trackId : JSONObject.NULL);
        data.put("pauseReason", pauseReason != null ? pauseReason : JSONObject.NULL);
        notifyListeners("stateChange", data);
    }

    @Override
    public void onTimeUpdate(double positionSeconds, double durationSeconds, @Nullable String trackId) {
        JSObject data = new JSObject();
        data.put("positionSeconds", positionSeconds);
        data.put("durationSeconds", durationSeconds);
        data.put("trackId", trackId != null ? trackId : JSONObject.NULL);
        notifyListeners("timeUpdate", data);
    }

    @Override
    public void onEnded(@Nullable String trackId) {
        JSObject data = new JSObject();
        data.put("trackId", trackId != null ? trackId : JSONObject.NULL);
        notifyListeners("ended", data);
    }

    @Override
    public void onError(String message, @Nullable String code, @Nullable String trackId) {
        JSObject data = new JSObject();
        data.put("message", message != null ? message : "Playback error");
        if (code != null) {
            data.put("code", code);
        }
        data.put("trackId", trackId != null ? trackId : JSONObject.NULL);
        notifyListeners("error", data);
    }

    @Override
    public void onSleepTimerTick(int remainingSeconds, long stopAtEpochMs) {
        JSObject data = new JSObject();
        data.put("remainingSeconds", remainingSeconds);
        data.put("stopAtEpochMs", stopAtEpochMs);
        notifyListeners("sleepTimerTick", data);
    }

    @Override
    public void onSleepTimerEnded() {
        notifyListeners("sleepTimerEnded", new JSObject());
    }

    private static JSObject okResult() {
        JSObject ret = new JSObject();
        ret.put("ok", true);
        return ret;
    }

    @Nullable
    private static Map<String, String> extractHeaders(@Nullable JSObject headersObj) {
        if (headersObj == null) {
            return null;
        }
        Map<String, String> headers = new HashMap<>();
        Iterator<String> keys = headersObj.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            String value = headersObj.getString(key);
            if (value != null) {
                headers.put(key, value);
            }
        }
        return headers.isEmpty() ? null : headers;
    }
}
