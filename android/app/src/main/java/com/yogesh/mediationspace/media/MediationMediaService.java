package com.yogesh.mediationspace.media;

import android.app.PendingIntent;
import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Binder;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.ForwardingPlayer;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.datasource.HttpDataSource;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.exoplayer.source.MediaSource;
import androidx.media3.session.CommandButton;
import androidx.media3.session.DefaultMediaNotificationProvider;
import androidx.media3.session.MediaSession;
import androidx.media3.session.MediaSessionService;
import androidx.media3.session.SessionCommand;
import androidx.media3.session.SessionResult;
import com.google.common.util.concurrent.ListenableFuture;
import com.yogesh.mediationspace.MainActivity;
import com.yogesh.mediationspace.R;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.Executor;
import java.util.concurrent.TimeUnit;

@SuppressWarnings("UnsafeOptInUsageError")
public class MediationMediaService extends MediaSessionService {

    public static final String ACTION_LOCAL_BIND = "com.yogesh.mediationspace.LOCAL_MEDIA_BIND";
    private static final String ACTION_CLOSE_PLAYER = "com.yogesh.mediationspace.ACTION_CLOSE_PLAYER";
    private static final String NOTIFICATION_CHANNEL_ID = "mediation_playback";
    private static final int NOTIFICATION_ID = 4102;
    private static final float DUCK_VOLUME = 0.25f;
    private static final float SLEEP_FADE_WINDOW_MS = 10_000.0f;
    private static final long POSITION_UPDATE_INTERVAL_MS = 500L;

    public interface ServiceListener {
        void onStateChanged(boolean isPlaying, @Nullable String trackId, @Nullable String pauseReason);
        void onTimeUpdate(double positionSeconds, double durationSeconds, @Nullable String trackId);
        void onEnded(@Nullable String trackId);
        void onError(String message, @Nullable String code, @Nullable String trackId);
        void onSleepTimerTick(int remainingSeconds, long stopAtEpochMs);
        void onSleepTimerEnded();
    }

    public static final class AmbientLayerSpec {
        public final String id;
        public final String url;
        public final float volume;

        public AmbientLayerSpec(@NonNull String id, @NonNull String url, float volume) {
            this.id = id;
            this.url = url;
            this.volume = Math.max(0.0f, Math.min(1.0f, volume));
        }
    }

    public static final class PlaybackSnapshot {
        public final boolean isPlaying;
        public final double positionSeconds;
        public final double durationSeconds;
        @Nullable public final String trackId;
        @Nullable public final Long stopAtEpochMs;
        @Nullable public final String pauseReason;

        PlaybackSnapshot(
            boolean isPlaying,
            double positionSeconds,
            double durationSeconds,
            @Nullable String trackId,
            @Nullable Long stopAtEpochMs,
            @Nullable String pauseReason
        ) {
            this.isPlaying = isPlaying;
            this.positionSeconds = positionSeconds;
            this.durationSeconds = durationSeconds;
            this.trackId = trackId;
            this.stopAtEpochMs = stopAtEpochMs;
            this.pauseReason = pauseReason;
        }
    }

    public class LocalBinder extends Binder {
        public MediationMediaService getService() {
            return MediationMediaService.this;
        }
    }

    private final IBinder localBinder = new LocalBinder();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private ExoPlayer exoPlayer;
    private MediaSession mediaSession;
    private AudioManager audioManager;
    @Nullable private AudioFocusRequest audioFocusRequest;
    private boolean hasAudioFocus = false;
    private boolean isDucked = false;
    private boolean isNoisyReceiverRegistered = false;

    @Nullable private ServiceListener serviceListener;
    @Nullable private String currentTrackId;
    @Nullable private String currentPauseReason;
    @Nullable private String currentUrl;
    @Nullable private Map<String, String> currentHeaders;
    @Nullable private String currentFallbackUrl;
    @Nullable private MediaMetadata lastMetadata;
    private boolean usedFallback = false;
    private int transientRetryCount = 0;
    private long lastKnownPositionMs = 0L;
    private boolean isClosingOrSwitching = false;

    private boolean hasEmittedState = false;
    private boolean lastEmittedIsPlaying = false;
    @Nullable private String lastEmittedTrackId;
    @Nullable private String lastEmittedPauseReason;

    // Sleep timer state (monotonic elapsedRealtime + wall-clock epoch ms)
    private long sleepTimerDurationMs = 0L;
    private long sleepTimerStopAtElapsedMs = 0L;
    private long sleepTimerStopAtEpochMs = 0L;
    private float playbackVolume = 1.0f;
    private float playbackSpeed = 1.0f;
    private float currentTimerVolumeFactor = 1.0f;
    private int lastEmittedTimerRemainingSec = -1;

    // Multi-channel gapless ambient loop pool (used during Vethathiri playback or standalone Ambient tab)
    private final Map<String, ExoPlayer> ambientPlayers = new HashMap<>();
    private final Map<String, String> ambientLayerUrls = new HashMap<>();
    private final Map<String, Float> ambientLayerVolumes = new HashMap<>();
    private float ambientFadeFactor = 1.0f;
    private boolean ambientSyncWithMain = false;
    private boolean ambientStandalonePlaying = false;

    private final Runnable positionUpdateRunnable = new Runnable() {
        @Override
        public void run() {
            if (exoPlayer == null) {
                return;
            }
            emitTimeUpdate();
            if (exoPlayer.isPlaying()) {
                mainHandler.postDelayed(this, POSITION_UPDATE_INTERVAL_MS);
            }
        }
    };

    private final Runnable sleepTimerRunnable = new Runnable() {
        @Override
        public void run() {
            tickSleepTimer();
        }
    };

    private final BroadcastReceiver noisyReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (intent != null && AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent.getAction())) {
                mainHandler.post(() -> pauseInternal("noisy"));
            }
        }
    };

    private final AudioManager.OnAudioFocusChangeListener audioFocusChangeListener = focusChange -> {
        mainHandler.post(() -> handleAudioFocusChange(focusChange));
    };

    @Override
    public void onCreate() {
        super.onCreate();
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);

        exoPlayer = new ExoPlayer.Builder(this).build();
        AudioAttributes mediaAudioAttributes = new AudioAttributes.Builder()
            .setUsage(C.USAGE_MEDIA)
            .setContentType(C.AUDIO_CONTENT_TYPE_SPEECH)
            .build();
        // Manage AudioFocus & BECOMING_NOISY explicitly so pauseReason ('focus' vs 'noisy') is exact
        // and interruptions wait for explicit user Play.
        exoPlayer.setAudioAttributes(mediaAudioAttributes, false);
        exoPlayer.setHandleAudioBecomingNoisy(false);
        exoPlayer.setWakeMode(C.WAKE_MODE_NETWORK);
        exoPlayer.addListener(playerListener);

        ForwardingPlayer sessionPlayer = new ForwardingPlayer(exoPlayer) {
            @Override
            public void play() {
                resumeFromUser();
            }

            @Override
            public void pause() {
                pauseInternal("user");
            }

            @Override
            public void setPlayWhenReady(boolean playWhenReady) {
                if (playWhenReady) {
                    resumeFromUser();
                } else {
                    pauseInternal("user");
                }
            }

            @Override
            public void stop() {
                stopAndClosePlayback("user");
            }

            @Override
            public void seekTo(long positionMs) {
                super.seekTo(positionMs);
                emitTimeUpdate();
            }

            @Override
            public void seekTo(int mediaItemIndex, long positionMs) {
                super.seekTo(mediaItemIndex, positionMs);
                emitTimeUpdate();
            }
        };

        Intent openAppIntent = new Intent(this, MainActivity.class);
        openAppIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            pendingFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent sessionActivity = PendingIntent.getActivity(this, 0, openAppIntent, pendingFlags);

        CommandButton closeButton = new CommandButton.Builder()
            .setDisplayName("Stop")
            .setIconResId(R.drawable.ic_notification_close)
            .setSessionCommand(new SessionCommand(ACTION_CLOSE_PLAYER, Bundle.EMPTY))
            .build();

        mediaSession = new MediaSession.Builder(this, sessionPlayer)
            .setSessionActivity(sessionActivity)
            .setCallback(new MediaSessionCallback())
            .build();
        mediaSession.setCustomLayout(Collections.singletonList(closeButton));
        addSession(mediaSession);

        DefaultMediaNotificationProvider notificationProvider =
            new DefaultMediaNotificationProvider.Builder(this)
                .setChannelId(NOTIFICATION_CHANNEL_ID)
                .setChannelName(R.string.media_notification_channel_name)
                .setNotificationId(NOTIFICATION_ID)
                .build();
        notificationProvider.setSmallIcon(R.drawable.ic_stat_mediation);
        setMediaNotificationProvider(notificationProvider);
    }

    @Nullable
    @Override
    public MediaSession onGetSession(@NonNull MediaSession.ControllerInfo controllerInfo) {
        return mediaSession;
    }

    @Nullable
    @Override
    public IBinder onBind(@Nullable Intent intent) {
        if (intent != null && ACTION_LOCAL_BIND.equals(intent.getAction())) {
            return localBinder;
        }
        return super.onBind(intent);
    }

    @Override
    public void onUpdateNotification(@NonNull MediaSession session, boolean startInForegroundRequired) {
        if (currentTrackId == null) {
            ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.cancel(NOTIFICATION_ID);
            }
            return;
        }
        super.onUpdateNotification(session, startInForegroundRequired);
    }

    @Override
    public void onTaskRemoved(@Nullable Intent rootIntent) {
        boolean mainActive = exoPlayer != null && exoPlayer.getPlayWhenReady() && exoPlayer.getPlaybackState() != Player.STATE_IDLE;
        if (!mainActive && !ambientStandalonePlaying) {
            stopAndClosePlayback("user");
        }
    }

    @Override
    public void onDestroy() {
        mainHandler.removeCallbacks(positionUpdateRunnable);
        mainHandler.removeCallbacks(sleepTimerRunnable);
        unregisterNoisyReceiver();
        abandonAudioFocus();
        if (mediaSession != null) {
            removeSession(mediaSession);
            mediaSession.release();
            mediaSession = null;
        }
        if (exoPlayer != null) {
            exoPlayer.removeListener(playerListener);
            exoPlayer.release();
            exoPlayer = null;
        }
        releaseAllAmbientPlayers();
        super.onDestroy();
    }

    public void setServiceListener(@Nullable ServiceListener listener) {
        this.serviceListener = listener;
    }

    public void playTrack(
        @NonNull String url,
        @Nullable Map<String, String> headers,
        @Nullable String fallbackUrl,
        @Nullable String title,
        @Nullable String artist,
        @Nullable String album,
        @Nullable String trackId,
        double startPositionSeconds,
        float volume
    ) {
        if (exoPlayer == null) {
            return;
        }

        String trimmedFallback = fallbackUrl != null ? fallbackUrl.trim() : null;
        if (trimmedFallback != null && (trimmedFallback.isEmpty() || trimmedFallback.equals(url))) {
            trimmedFallback = null;
        }

        MediaMetadata metadata = new MediaMetadata.Builder()
            .setTitle(title != null ? title : "")
            .setArtist(artist != null ? artist : "")
            .setAlbumTitle(album != null ? album : "")
            .build();
        long startPositionMs = startPositionSeconds > 0.0 ? Math.round(startPositionSeconds * 1000.0) : 0L;

        currentTrackId = trackId;
        currentPauseReason = null;
        currentUrl = url;
        currentHeaders = (headers != null && !headers.isEmpty()) ? new HashMap<>(headers) : null;
        currentFallbackUrl = trimmedFallback;
        lastMetadata = metadata;
        usedFallback = false;
        transientRetryCount = 0;
        lastKnownPositionMs = startPositionMs;
        isDucked = false;
        playbackVolume = volume;

        MediaSource mediaSource = buildMediaSource(url, currentHeaders, trackId, metadata);

        isClosingOrSwitching = true;
        exoPlayer.setMediaSource(mediaSource, startPositionMs);
        exoPlayer.prepare();
        isClosingOrSwitching = false;

        // Check if an active sleep timer already expired while paused
        if (sleepTimerStopAtElapsedMs > 0L && sleepTimerStopAtElapsedMs <= SystemClock.elapsedRealtime()) {
            expireSleepTimer(false);
        }
        applyEffectiveVolume();
        exoPlayer.setPlaybackSpeed(playbackSpeed);

        if (!requestAudioFocus()) {
            currentPauseReason = "focus";
            exoPlayer.setPlayWhenReady(false);
            emitStateChangeIfChanged(false, currentTrackId, "focus");
            return;
        }

        registerNoisyReceiver();
        ContextCompat.startForegroundService(this, new Intent(this, MediationMediaService.class));
        exoPlayer.setPlayWhenReady(true);
        startPositionUpdates();
        emitStateChangeIfChanged(true, currentTrackId, null);
    }

    private MediaSource buildMediaSource(
        @NonNull String url,
        @Nullable Map<String, String> headers,
        @Nullable String trackId,
        @Nullable MediaMetadata metadata
    ) {
        DefaultHttpDataSource.Factory httpFactory = new DefaultHttpDataSource.Factory()
            .setAllowCrossProtocolRedirects(true)
            .setConnectTimeoutMs(15_000)
            .setReadTimeoutMs(30_000);
        if (headers != null && !headers.isEmpty()) {
            httpFactory.setDefaultRequestProperties(headers);
        }

        DefaultDataSource.Factory dataSourceFactory = new DefaultDataSource.Factory(this, httpFactory);
        MediaItem.Builder itemBuilder = new MediaItem.Builder()
            .setMediaId(trackId != null ? trackId : url)
            .setUri(Uri.parse(url));
        if (metadata != null) {
            itemBuilder.setMediaMetadata(metadata);
        }
        return new DefaultMediaSourceFactory(dataSourceFactory).createMediaSource(itemBuilder.build());
    }

    public void pauseFromUser() {
        pauseInternal("user");
    }

    public void resumeFromUser() {
        if (exoPlayer == null || currentTrackId == null) {
            return;
        }
        if (sleepTimerStopAtElapsedMs > 0L && sleepTimerStopAtElapsedMs <= SystemClock.elapsedRealtime()) {
            expireSleepTimer(false);
        }
        if (exoPlayer.getPlaybackState() == Player.STATE_ENDED) {
            lastKnownPositionMs = 0L;
            exoPlayer.seekTo(0L);
        }
        isDucked = false;
        applyEffectiveVolume();

        if (!requestAudioFocus()) {
            currentPauseReason = "focus";
            exoPlayer.setPlayWhenReady(false);
            emitStateChangeIfChanged(false, currentTrackId, "focus");
            return;
        }

        currentPauseReason = null;
        registerNoisyReceiver();
        ContextCompat.startForegroundService(this, new Intent(this, MediationMediaService.class));
        if (exoPlayer.getPlaybackState() == Player.STATE_IDLE && currentUrl != null && !currentUrl.isEmpty()) {
            MediaSource rebuiltSource = buildMediaSource(currentUrl, currentHeaders, currentTrackId, lastMetadata);
            isClosingOrSwitching = true;
            exoPlayer.setMediaSource(rebuiltSource, Math.max(0L, lastKnownPositionMs));
            exoPlayer.prepare();
            isClosingOrSwitching = false;
        }
        exoPlayer.setPlaybackSpeed(playbackSpeed);
        exoPlayer.play();
        startPositionUpdates();
        emitStateChangeIfChanged(true, currentTrackId, null);
    }

    public void stopAndClosePlayback(@NonNull String reason) {
        isClosingOrSwitching = true;
        currentTrackId = null;
        currentPauseReason = reason;
        currentUrl = null;
        currentHeaders = null;
        currentFallbackUrl = null;
        lastMetadata = null;
        usedFallback = false;
        transientRetryCount = 0;
        lastKnownPositionMs = 0L;

        clearSleepTimerInternal(false);
        stopPositionUpdates();
        unregisterNoisyReceiver();
        abandonAudioFocus();
        isDucked = false;

        if (exoPlayer != null) {
            exoPlayer.stop();
            exoPlayer.clearMediaItems();
            applyEffectiveVolume();
        }
        if (ambientSyncWithMain) {
            syncAmbientPlaybackState(false);
        }
        isClosingOrSwitching = false;

        emitStateChangeIfChanged(false, null, reason);

        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.cancel(NOTIFICATION_ID);
        }
        stopSelf();
    }

    public void seekToSeconds(double positionSeconds) {
        if (exoPlayer == null) {
            return;
        }
        long targetMs = Math.max(0L, Math.round(positionSeconds * 1000.0));
        long rawDurationMs = exoPlayer.getDuration();
        if (rawDurationMs != C.TIME_UNSET && rawDurationMs > 0L) {
            targetMs = Math.min(targetMs, rawDurationMs);
        }
        lastKnownPositionMs = targetMs;
        exoPlayer.seekTo(targetMs);
        emitTimeUpdate();
    }

    public long setSleepTimerMinutes(double durationMinutes) {
        long durationMs = Math.max(1000L, Math.round(durationMinutes * 60_000.0));
        mainHandler.removeCallbacks(sleepTimerRunnable);

        sleepTimerDurationMs = durationMs;
        sleepTimerStopAtElapsedMs = SystemClock.elapsedRealtime() + durationMs;
        sleepTimerStopAtEpochMs = System.currentTimeMillis() + durationMs;
        currentTimerVolumeFactor = 1.0f;
        lastEmittedTimerRemainingSec = -1;

        tickSleepTimer();
        return sleepTimerStopAtEpochMs;
    }

    public void clearSleepTimer() {
        clearSleepTimerInternal(true);
    }

    @NonNull
    public PlaybackSnapshot getSnapshot() {
        if (exoPlayer == null || currentTrackId == null) {
            return new PlaybackSnapshot(false, 0.0, 0.0, null, getActiveStopAtEpochMs(), currentPauseReason);
        }
        boolean isPlaying = exoPlayer.isPlaying() || (exoPlayer.getPlayWhenReady() && exoPlayer.getPlaybackState() == Player.STATE_BUFFERING);
        double positionSeconds = Math.max(0.0, exoPlayer.getCurrentPosition() / 1000.0);
        long rawDurationMs = exoPlayer.getDuration();
        double durationSeconds = (rawDurationMs != C.TIME_UNSET && rawDurationMs > 0L) ? (rawDurationMs / 1000.0) : 0.0;
        return new PlaybackSnapshot(
            isPlaying,
            positionSeconds,
            durationSeconds,
            currentTrackId,
            getActiveStopAtEpochMs(),
            currentPauseReason
        );
    }

    @Nullable
    private Long getActiveStopAtEpochMs() {
        return sleepTimerStopAtElapsedMs > 0L ? sleepTimerStopAtEpochMs : null;
    }

    private void pauseInternal(@NonNull String reason) {
        stopPositionUpdates();
        unregisterNoisyReceiver();
        abandonAudioFocus();
        isDucked = false;
        currentPauseReason = reason;

        if (exoPlayer != null) {
            if (exoPlayer.getPlaybackState() != Player.STATE_IDLE) {
                long pos = exoPlayer.getCurrentPosition();
                if (pos > 0L) {
                    lastKnownPositionMs = pos;
                }
                exoPlayer.pause();
            } else {
                exoPlayer.setPlayWhenReady(false);
            }
            applyEffectiveVolume();
        }
        if (ambientSyncWithMain || ambientStandalonePlaying) {
            ambientStandalonePlaying = false;
            syncAmbientPlaybackState(false);
        }
        emitStateChangeIfChanged(false, currentTrackId, reason);
        emitTimeUpdate();
    }

    private void handleAudioFocusChange(int focusChange) {
        switch (focusChange) {
            case AudioManager.AUDIOFOCUS_LOSS:
            case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT:
                hasAudioFocus = false;
                if ((exoPlayer != null && (exoPlayer.isPlaying() || exoPlayer.getPlayWhenReady())) || ambientStandalonePlaying) {
                    pauseInternal("focus");
                }
                break;
            case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK:
                // Pause guided playback cleanly or duck? Contract specifies pause on interruption
                // and wait for explicit user Play; however, for CAN_DUCK we pause with 'focus'
                // if speech is playing, or duck if desired. Let's pause with 'focus' so short
                // interruptions never swallow guided instructions, and wait for user Play.
                hasAudioFocus = false;
                if ((exoPlayer != null && (exoPlayer.isPlaying() || exoPlayer.getPlayWhenReady())) || ambientStandalonePlaying) {
                    pauseInternal("focus");
                }
                break;
            case AudioManager.AUDIOFOCUS_GAIN:
                hasAudioFocus = true;
                if (isDucked) {
                    isDucked = false;
                    applyEffectiveVolume();
                }
                // Deliberately wait for explicit user Play after focus interruption.
                break;
            default:
                break;
        }
    }

    private boolean requestAudioFocus() {
        if (audioManager == null) {
            return true;
        }
        int result;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (audioFocusRequest == null) {
                android.media.AudioAttributes platformAttrs = new android.media.AudioAttributes.Builder()
                    .setUsage(android.media.AudioAttributes.USAGE_MEDIA)
                    .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build();
                audioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                    .setAudioAttributes(platformAttrs)
                    .setAcceptsDelayedFocusGain(false)
                    .setWillPauseWhenDucked(true)
                    .setOnAudioFocusChangeListener(audioFocusChangeListener, mainHandler)
                    .build();
            }
            result = audioManager.requestAudioFocus(audioFocusRequest);
        } else {
            result = audioManager.requestAudioFocus(
                audioFocusChangeListener,
                AudioManager.STREAM_MUSIC,
                AudioManager.AUDIOFOCUS_GAIN
            );
        }
        hasAudioFocus = (result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED);
        return hasAudioFocus;
    }

    private void abandonAudioFocus() {
        if (audioManager == null || !hasAudioFocus) {
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (audioFocusRequest != null) {
                audioManager.abandonAudioFocusRequest(audioFocusRequest);
            }
        } else {
            audioManager.abandonAudioFocus(audioFocusChangeListener);
        }
        hasAudioFocus = false;
    }

    private void registerNoisyReceiver() {
        if (isNoisyReceiverRegistered) {
            return;
        }
        IntentFilter filter = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        ContextCompat.registerReceiver(this, noisyReceiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED);
        isNoisyReceiverRegistered = true;
    }

    private void unregisterNoisyReceiver() {
        if (!isNoisyReceiverRegistered) {
            return;
        }
        try {
            unregisterReceiver(noisyReceiver);
        } catch (IllegalArgumentException ignored) {
            // Receiver already unregistered
        }
        isNoisyReceiverRegistered = false;
    }

    private void tickSleepTimer() {
        if (sleepTimerStopAtElapsedMs <= 0L) {
            return;
        }
        long remainingMs = sleepTimerStopAtElapsedMs - SystemClock.elapsedRealtime();
        if (remainingMs <= 0L) {
            expireSleepTimer(true);
            return;
        }

        float fadeWindowMs = Math.min(SLEEP_FADE_WINDOW_MS, Math.max(1.0f, (float) sleepTimerDurationMs));
        if (remainingMs <= fadeWindowMs) {
            currentTimerVolumeFactor = Math.max(0.0f, Math.min(1.0f, remainingMs / fadeWindowMs));
        } else {
            currentTimerVolumeFactor = 1.0f;
        }
        applyEffectiveVolume();

        int remainingSeconds = (int) Math.ceil(remainingMs / 1000.0);
        if (remainingSeconds != lastEmittedTimerRemainingSec) {
            lastEmittedTimerRemainingSec = remainingSeconds;
            if (serviceListener != null) {
                serviceListener.onSleepTimerTick(remainingSeconds, sleepTimerStopAtEpochMs);
            }
        }

        long delayMs;
        if (remainingMs <= fadeWindowMs) {
            delayMs = Math.min(100L, remainingMs);
        } else {
            long msUntilFade = remainingMs - (long) fadeWindowMs;
            delayMs = Math.min(1000L, Math.max(50L, msUntilFade));
        }
        mainHandler.postDelayed(sleepTimerRunnable, delayMs);
    }

    private void expireSleepTimer(boolean pauseActivePlayback) {
        mainHandler.removeCallbacks(sleepTimerRunnable);
        sleepTimerDurationMs = 0L;
        sleepTimerStopAtElapsedMs = 0L;
        sleepTimerStopAtEpochMs = 0L;
        currentTimerVolumeFactor = 1.0f;
        lastEmittedTimerRemainingSec = -1;
        isDucked = false;

        if (exoPlayer != null) {
            if (pauseActivePlayback && (exoPlayer.isPlaying() || exoPlayer.getPlayWhenReady())) {
                stopPositionUpdates();
                unregisterNoisyReceiver();
                abandonAudioFocus();
                currentPauseReason = "timer";
                exoPlayer.pause();
                syncAmbientPlaybackState(false);
                emitStateChangeIfChanged(false, currentTrackId, "timer");
                emitTimeUpdate();
            }
            applyEffectiveVolume();
        }
        if (ambientStandalonePlaying) {
            ambientStandalonePlaying = false;
            syncAmbientPlaybackState(false);
        }

        if (serviceListener != null) {
            serviceListener.onSleepTimerEnded();
        }
    }

    private void clearSleepTimerInternal(boolean restoreVolume) {
        mainHandler.removeCallbacks(sleepTimerRunnable);
        sleepTimerDurationMs = 0L;
        sleepTimerStopAtElapsedMs = 0L;
        sleepTimerStopAtEpochMs = 0L;
        currentTimerVolumeFactor = 1.0f;
        lastEmittedTimerRemainingSec = -1;
        if (restoreVolume) {
            applyEffectiveVolume();
        }
    }

    public void setPlaybackVolume(float volume) {
        playbackVolume = volume;
        applyEffectiveVolume();
    }

    public void setPlaybackSpeed(float rate) {
        float clamped = Math.max(1.0f, Math.min(3.0f, rate));
        playbackSpeed = clamped;
        if (exoPlayer == null) {
            return;
        }
        exoPlayer.setPlaybackSpeed(clamped);
    }

    public void setAmbientVolumes(@NonNull Map<String, Float> volumes, float fadeFactor) {
        ambientFadeFactor = Math.max(0.0f, Math.min(1.0f, fadeFactor));
        for (Map.Entry<String, Float> entry : volumes.entrySet()) {
            float clamped = Math.max(0.0f, Math.min(1.0f, entry.getValue()));
            ambientLayerVolumes.put(entry.getKey(), clamped);
        }
        applyEffectiveVolume();
    }

    private void applyEffectiveVolume() {
        float duckFactor = isDucked ? DUCK_VOLUME : 1.0f;
        if (exoPlayer != null) {
            exoPlayer.setVolume(Math.max(0.0f, Math.min(1.0f, playbackVolume * currentTimerVolumeFactor * duckFactor)));
        }
        for (Map.Entry<String, ExoPlayer> entry : ambientPlayers.entrySet()) {
            Float baseVol = ambientLayerVolumes.get(entry.getKey());
            float v = baseVol != null ? baseVol : 0.4f;
            entry.getValue().setVolume(Math.max(0.0f, Math.min(1.0f, v * ambientFadeFactor * currentTimerVolumeFactor * duckFactor)));
        }
    }

    public void setAmbientLayers(
        @NonNull java.util.List<AmbientLayerSpec> layers,
        boolean shouldPlay,
        boolean syncWithMain
    ) {
        ambientSyncWithMain = syncWithMain;
        ambientStandalonePlaying = !syncWithMain && shouldPlay && !layers.isEmpty();

        java.util.Set<String> desiredIds = new java.util.HashSet<>();
        for (AmbientLayerSpec spec : layers) {
            desiredIds.add(spec.id);
        }

        // Release any ambient players no longer in the active set
        java.util.Iterator<Map.Entry<String, ExoPlayer>> it = ambientPlayers.entrySet().iterator();
        while (it.hasNext()) {
            Map.Entry<String, ExoPlayer> entry = it.next();
            if (!desiredIds.contains(entry.getKey())) {
                entry.getValue().stop();
                entry.getValue().release();
                ambientLayerUrls.remove(entry.getKey());
                ambientLayerVolumes.remove(entry.getKey());
                it.remove();
            }
        }

        if (shouldPlay && !layers.isEmpty() && !syncWithMain) {
            if (!requestAudioFocus()) {
                ambientStandalonePlaying = false;
                syncAmbientPlaybackState(false);
                return;
            }
            registerNoisyReceiver();
            ContextCompat.startForegroundService(this, new Intent(this, MediationMediaService.class));
        } else if (!syncWithMain && (layers.isEmpty() || !shouldPlay)) {
            ambientFadeFactor = 1.0f;
            boolean mainActive = exoPlayer != null && (exoPlayer.isPlaying() || exoPlayer.getPlayWhenReady());
            if (!mainActive) {
                unregisterNoisyReceiver();
                abandonAudioFocus();
            }
        }

        float duckFactor = isDucked ? DUCK_VOLUME : 1.0f;
        for (AmbientLayerSpec spec : layers) {
            ambientLayerVolumes.put(spec.id, spec.volume);
            ExoPlayer player = ambientPlayers.get(spec.id);
            String existingUrl = ambientLayerUrls.get(spec.id);

            if (player == null) {
                AudioAttributes attrs = new AudioAttributes.Builder()
                    .setUsage(C.USAGE_MEDIA)
                    .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
                    .build();
                player = new ExoPlayer.Builder(this)
                    .setAudioAttributes(attrs, false)
                    .build();
                player.setRepeatMode(Player.REPEAT_MODE_ONE);
                ambientPlayers.put(spec.id, player);
            }

            if (!spec.url.equals(existingUrl)) {
                ambientLayerUrls.put(spec.id, spec.url);
                player.setMediaSource(buildMediaSource(spec.url, null, spec.id, null));
                player.prepare();
            }

            player.setVolume(Math.max(0.0f, Math.min(1.0f, spec.volume * ambientFadeFactor * currentTimerVolumeFactor * duckFactor)));
        }

        boolean effectivePlay = shouldPlay && (!syncWithMain || (exoPlayer != null && exoPlayer.isPlaying()));
        syncAmbientPlaybackState(effectivePlay);
    }

    private void syncAmbientPlaybackState(boolean play) {
        for (ExoPlayer player : ambientPlayers.values()) {
            if (play) {
                if (!player.isPlaying()) {
                    player.play();
                }
            } else {
                if (player.isPlaying() || player.getPlayWhenReady()) {
                    player.pause();
                }
            }
        }
    }

    private void releaseAllAmbientPlayers() {
        for (ExoPlayer player : ambientPlayers.values()) {
            player.stop();
            player.release();
        }
        ambientPlayers.clear();
        ambientLayerUrls.clear();
        ambientLayerVolumes.clear();
    }

    private void startPositionUpdates() {
        mainHandler.removeCallbacks(positionUpdateRunnable);
        mainHandler.post(positionUpdateRunnable);
    }

    private void stopPositionUpdates() {
        mainHandler.removeCallbacks(positionUpdateRunnable);
    }

    private void emitTimeUpdate() {
        if (serviceListener == null || exoPlayer == null || currentTrackId == null) {
            return;
        }
        long currentPositionMs = exoPlayer.getCurrentPosition();
        if (exoPlayer.getPlaybackState() != Player.STATE_IDLE && currentPositionMs >= 0L) {
            lastKnownPositionMs = currentPositionMs;
        }
        double positionSeconds = Math.max(0.0, currentPositionMs / 1000.0);
        long rawDurationMs = exoPlayer.getDuration();
        double durationSeconds = (rawDurationMs != C.TIME_UNSET && rawDurationMs > 0L) ? (rawDurationMs / 1000.0) : 0.0;
        serviceListener.onTimeUpdate(positionSeconds, durationSeconds, currentTrackId);
    }

    private void emitStateChangeIfChanged(boolean isPlaying, @Nullable String trackId, @Nullable String pauseReason) {
        boolean same = hasEmittedState
            && lastEmittedIsPlaying == isPlaying
            && equalsNullable(lastEmittedTrackId, trackId)
            && equalsNullable(lastEmittedPauseReason, pauseReason);
        if (same) {
            return;
        }
        hasEmittedState = true;
        lastEmittedIsPlaying = isPlaying;
        lastEmittedTrackId = trackId;
        lastEmittedPauseReason = pauseReason;
        if (serviceListener != null) {
            serviceListener.onStateChanged(isPlaying, trackId, pauseReason);
        }
    }

    private static boolean equalsNullable(@Nullable String a, @Nullable String b) {
        return a == null ? b == null : a.equals(b);
    }

    private final Player.Listener playerListener = new Player.Listener() {
        @Override
        public void onIsPlayingChanged(boolean isPlaying) {
            if (exoPlayer == null || currentTrackId == null) {
                return;
            }
            if (isPlaying) {
                currentPauseReason = null;
                registerNoisyReceiver();
                startPositionUpdates();
                if (ambientSyncWithMain) {
                    syncAmbientPlaybackState(true);
                }
                emitStateChangeIfChanged(true, currentTrackId, null);
                emitTimeUpdate();
            } else {
                if (isClosingOrSwitching || exoPlayer.getPlayerError() != null) {
                    return;
                }
                int state = exoPlayer.getPlaybackState();
                if (exoPlayer.getPlayWhenReady() && state == Player.STATE_BUFFERING) {
                    return;
                }
                stopPositionUpdates();
                unregisterNoisyReceiver();
                if (state == Player.STATE_ENDED) {
                    currentPauseReason = "ended";
                } else if (currentPauseReason == null) {
                    currentPauseReason = "user";
                }
                emitStateChangeIfChanged(false, currentTrackId, currentPauseReason);
            }
        }

        @Override
        public void onPlaybackStateChanged(int playbackState) {
            if (exoPlayer == null || currentTrackId == null) {
                return;
            }
            if (playbackState == Player.STATE_READY) {
                emitTimeUpdate();
            } else if (playbackState == Player.STATE_ENDED) {
                stopPositionUpdates();
                unregisterNoisyReceiver();
                abandonAudioFocus();
                currentPauseReason = "ended";
                if (ambientSyncWithMain) {
                    syncAmbientPlaybackState(false);
                }
                emitTimeUpdate();
                emitStateChangeIfChanged(false, currentTrackId, "ended");
                if (serviceListener != null) {
                    serviceListener.onEnded(currentTrackId);
                }
            }
        }

        @Override
        public void onPlayerError(@NonNull PlaybackException error) {
            if (isClosingOrSwitching || currentTrackId == null || exoPlayer == null) {
                return;
            }
            long livePos = exoPlayer.getCurrentPosition();
            long resumePos = Math.max(0L, livePos > 0L ? livePos : lastKnownPositionMs);
            lastKnownPositionMs = resumePos;
            boolean shouldResume = exoPlayer.getPlayWhenReady();

            // Recover automatically via fallbackUrl (e.g. expired OAuth 401/403) without emitting onError
            if (!usedFallback && currentFallbackUrl != null && !currentFallbackUrl.isEmpty()) {
                usedFallback = true;
                currentUrl = currentFallbackUrl;
                currentHeaders = null;
                recoverWithSource(currentFallbackUrl, null, resumePos, shouldResume);
                return;
            }

            // Recover once from transient network / idle keep-alive socket drop
            if (transientRetryCount < 1 && currentUrl != null && !currentUrl.isEmpty()) {
                transientRetryCount++;
                recoverWithSource(currentUrl, currentHeaders, resumePos, shouldResume);
                return;
            }

            stopPositionUpdates();
            unregisterNoisyReceiver();
            abandonAudioFocus();
            String failedTrackId = currentTrackId;
            currentPauseReason = "user";
            emitStateChangeIfChanged(false, failedTrackId, "user");
            if (serviceListener != null) {
                serviceListener.onError(formatActionableError(error), error.getErrorCodeName(), failedTrackId);
            }
        }
    };

    private void recoverWithSource(
        @NonNull String url,
        @Nullable Map<String, String> headers,
        long resumePos,
        boolean shouldResume
    ) {
        MediaSource source = buildMediaSource(url, headers, currentTrackId, lastMetadata);
        isClosingOrSwitching = true;
        exoPlayer.setMediaSource(source, resumePos);
        exoPlayer.prepare();
        isClosingOrSwitching = false;
        if (!shouldResume) {
            exoPlayer.setPlayWhenReady(false);
            return;
        }
        if (requestAudioFocus()) {
            currentPauseReason = null;
            registerNoisyReceiver();
            ContextCompat.startForegroundService(this, new Intent(this, MediationMediaService.class));
            exoPlayer.setPlayWhenReady(true);
            startPositionUpdates();
        } else {
            currentPauseReason = "focus";
            exoPlayer.setPlayWhenReady(false);
            emitStateChangeIfChanged(false, currentTrackId, "focus");
        }
    }

    private static String formatActionableError(@NonNull PlaybackException error) {
        Throwable cause = error.getCause();
        if (cause instanceof HttpDataSource.InvalidResponseCodeException) {
            int code = ((HttpDataSource.InvalidResponseCodeException) cause).responseCode;
            if (code == 401 || code == 403) {
                return "Google Drive authorization expired or denied (HTTP " + code + "). Please sign in again or retry.";
            }
            if (code == 404) {
                return "Audio track could not be found (HTTP 404).";
            }
            return "Audio stream returned HTTP " + code + ". Please retry.";
        }
        int errorCode = error.errorCode;
        if (
            errorCode == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED ||
            errorCode == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT
        ) {
            return "Network connection lost while streaming audio. Check your connection and retry.";
        }
        return error.getMessage() != null ? error.getMessage() : "Playback error";
    }

    private final class MediaSessionCallback implements MediaSession.Callback {
        @NonNull
        @Override
        public MediaSession.ConnectionResult onConnect(
            @NonNull MediaSession session,
            @NonNull MediaSession.ControllerInfo controller
        ) {
            SessionCommand closeCmd = new SessionCommand(ACTION_CLOSE_PLAYER, Bundle.EMPTY);
            MediaSession.ConnectionResult base = MediaSession.Callback.super.onConnect(session, controller);
            return new MediaSession.ConnectionResult.AcceptedResultBuilder(session)
                .setAvailableSessionCommands(
                    base.availableSessionCommands.buildUpon().add(closeCmd).build()
                )
                .setAvailablePlayerCommands(
                    base.availablePlayerCommands
                        .buildUpon()
                        .remove(Player.COMMAND_SEEK_TO_PREVIOUS)
                        .remove(Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM)
                        .remove(Player.COMMAND_SEEK_TO_NEXT)
                        .remove(Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM)
                        .build()
                )
                .build();
        }

        @NonNull
        @Override
        public ListenableFuture<SessionResult> onCustomCommand(
            @NonNull MediaSession session,
            @NonNull MediaSession.ControllerInfo controller,
            @NonNull SessionCommand customCommand,
            @NonNull Bundle args
        ) {
            if (ACTION_CLOSE_PLAYER.equals(customCommand.customAction)) {
                stopAndClosePlayback("user");
                return immediateFuture(new SessionResult(SessionResult.RESULT_SUCCESS));
            }
            return MediaSession.Callback.super.onCustomCommand(session, controller, customCommand, args);
        }
    }

    private static <V> ListenableFuture<V> immediateFuture(@NonNull final V value) {
        return new ListenableFuture<V>() {
            @Override
            public void addListener(@NonNull Runnable listener, @NonNull Executor executor) {
                executor.execute(listener);
            }

            @Override
            public boolean cancel(boolean mayInterruptIfRunning) {
                return false;
            }

            @Override
            public boolean isCancelled() {
                return false;
            }

            @Override
            public boolean isDone() {
                return true;
            }

            @Override
            public V get() {
                return value;
            }

            @Override
            public V get(long timeout, @NonNull TimeUnit unit) {
                return value;
            }
        };
    }
}
