package com.sakina.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

/**
 * خدمة التشغيل في الخلفية:
 * - تدير MediaSession وإشعار الوسائط (MediaStyle) بأزرار التشغيل/الإيقاف المؤقت/التالي/الإيقاف.
 * - تدير AudioFocus لإيقاف/خفض التلاوة تلقائياً عند المكالمات أو مقاطع الصوت الأخرى.
 * - تبقي المعالج والواي فاي نشطين أثناء التشغيل عند إغلاق الشاشة.
 */
public class MediaPlaybackService extends Service {

    public static volatile boolean isRunning = false;
    public static volatile boolean isPlaying = false;

    private static final String CHANNEL_ID = "sakina_playback";
    private static final int NOTIF_ID = 30907;

    public static final String ACTION_START = "com.sakina.app.PLAYBACK_START";
    public static final String ACTION_UPDATE = "com.sakina.app.PLAYBACK_UPDATE";
    public static final String ACTION_STOP = "com.sakina.app.PLAYBACK_STOP";
    public static final String ACTION_TOGGLE = "com.sakina.app.PLAYBACK_TOGGLE";
    public static final String ACTION_NEXT = "com.sakina.app.PLAYBACK_NEXT";
    public static final String ACTION_PREV = "com.sakina.app.PLAYBACK_PREV";

    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_SUBTITLE = "subtitle";
    public static final String EXTRA_PLAYING = "playing";

    private PowerManager.WakeLock wakeLock;
    private WifiManager.WifiLock wifiLock;
    private MediaSession mediaSession;
    private AudioManager audioManager;
    private AudioFocusRequest audioFocusRequest;
    private boolean hasAudioFocus = false;
    private boolean pausedByFocusLoss = false;

    private String currentTitle = "سكينة";
    private String currentSubtitle = "جارٍ تشغيل التلاوة";

    private final AudioManager.OnAudioFocusChangeListener focusListener = focusChange -> {
        switch (focusChange) {
            case AudioManager.AUDIOFOCUS_LOSS:
                pausedByFocusLoss = false;
                PlaybackPlugin.dispatchAction("pause");
                break;
            case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT:
                if (isPlaying) {
                    pausedByFocusLoss = true;
                    PlaybackPlugin.dispatchAction("pause");
                }
                break;
            case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK:
                PlaybackPlugin.dispatchAction("duck");
                break;
            case AudioManager.AUDIOFOCUS_GAIN:
                PlaybackPlugin.dispatchAction("unduck");
                if (pausedByFocusLoss) {
                    pausedByFocusLoss = false;
                    PlaybackPlugin.dispatchAction("play");
                }
                break;
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        ensureChannel();
        ensureMediaSession();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || intent.getAction() == null) {
            stopPlayback();
            return START_NOT_STICKY;
        }
        String action = intent.getAction();
        if (ACTION_STOP.equals(action)) {
            PlaybackPlugin.dispatchAction("stop");
            stopPlayback();
            return START_NOT_STICKY;
        }
        if (ACTION_TOGGLE.equals(action)) {
            PlaybackPlugin.dispatchAction("toggle");
            return START_NOT_STICKY;
        }
        if (ACTION_NEXT.equals(action)) {
            PlaybackPlugin.dispatchAction("next");
            return START_NOT_STICKY;
        }
        if (ACTION_PREV.equals(action)) {
            PlaybackPlugin.dispatchAction("prev");
            return START_NOT_STICKY;
        }

        String title = intent.getStringExtra(EXTRA_TITLE);
        String subtitle = intent.getStringExtra(EXTRA_SUBTITLE);
        if (title != null && !title.isEmpty()) currentTitle = title;
        if (subtitle != null && !subtitle.isEmpty()) currentSubtitle = subtitle;
        boolean playing = intent.getBooleanExtra(EXTRA_PLAYING, true);
        isPlaying = playing;

        ensureMediaSession();
        updateMediaSessionState();

        if (playing) {
            requestAudioFocus();
            acquireLocks();
        } else {
            releaseLocks();
        }

        Notification notif = buildNotification(currentTitle, currentSubtitle, playing);
        if (ACTION_UPDATE.equals(action) && isRunning) {
            try {
                NotificationManager nm = getSystemService(NotificationManager.class);
                if (nm != null) nm.notify(NOTIF_ID, notif);
            } catch (Throwable ignored) {}
            return START_NOT_STICKY;
        }

        try {
            if (Build.VERSION.SDK_INT >= 34) {
                startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            } else {
                startForeground(NOTIF_ID, notif);
            }
            isRunning = true;
        } catch (Throwable t) {
            isRunning = false;
            isPlaying = false;
            releaseLocks();
            abandonAudioFocus();
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    private void ensureChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null && nm.getNotificationChannel(CHANNEL_ID) == null) {
                NotificationChannel ch = new NotificationChannel(
                    CHANNEL_ID,
                    "تشغيل التلاوات والإذاعة",
                    NotificationManager.IMPORTANCE_LOW
                );
                ch.setDescription("إشعار مستمر للتحكم بالتلاوة وإبقائها تعمل عند إغلاق الشاشة");
                ch.setShowBadge(false);
                nm.createNotificationChannel(ch);
            }
        }
    }

    private void ensureMediaSession() {
        if (mediaSession != null) return;
        mediaSession = new MediaSession(this, "SakinaMediaSession");
        mediaSession.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { PlaybackPlugin.dispatchAction("play"); }
            @Override public void onPause() { PlaybackPlugin.dispatchAction("pause"); }
            @Override public void onSkipToNext() { PlaybackPlugin.dispatchAction("next"); }
            @Override public void onSkipToPrevious() { PlaybackPlugin.dispatchAction("prev"); }
            @Override public void onStop() {
                PlaybackPlugin.dispatchAction("stop");
                stopPlayback();
            }
        });
        mediaSession.setActive(true);
    }

    private void updateMediaSessionState() {
        if (mediaSession == null) return;
        long actions = PlaybackState.ACTION_PLAY
            | PlaybackState.ACTION_PAUSE
            | PlaybackState.ACTION_PLAY_PAUSE
            | PlaybackState.ACTION_SKIP_TO_NEXT
            | PlaybackState.ACTION_SKIP_TO_PREVIOUS
            | PlaybackState.ACTION_STOP;
        int state = isPlaying ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED;
        mediaSession.setPlaybackState(new PlaybackState.Builder()
            .setActions(actions)
            .setState(state, PlaybackState.PLAYBACK_POSITION_UNKNOWN, isPlaying ? 1.0f : 0.0f)
            .build());
        mediaSession.setMetadata(new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, currentSubtitle)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, currentTitle)
            .putString(MediaMetadata.METADATA_KEY_ALBUM, "سكينة")
            .build());
        mediaSession.setActive(isPlaying);
    }

    private PendingIntent serviceActionPi(String action, int reqCode) {
        Intent i = new Intent(this, MediaPlaybackService.class);
        i.setAction(action);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getService(this, reqCode, i, flags);
    }

    @SuppressWarnings("deprecation")
    private Notification buildNotification(String title, String subtitle, boolean playing) {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentPi = PendingIntent.getActivity(
            this, 0, openIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(this, CHANNEL_ID)
            : new Notification.Builder(this);

        b.setSmallIcon(R.drawable.ic_stat_sakina)
            .setContentTitle(title)
            .setContentText(subtitle)
            .setOngoing(playing)
            .setOnlyAlertOnce(true)
            .setCategory(Notification.CATEGORY_TRANSPORT)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setContentIntent(contentPi)
            .addAction(
                playing ? R.drawable.ic_notif_pause : R.drawable.ic_notif_play,
                playing ? "إيقاف مؤقت" : "تشغيل",
                serviceActionPi(ACTION_TOGGLE, 1)
            )
            .addAction(R.drawable.ic_notif_next, "التالي", serviceActionPi(ACTION_NEXT, 2))
            .addAction(R.drawable.ic_notif_stop, "إيقاف", serviceActionPi(ACTION_STOP, 3));

        if (mediaSession != null) {
            b.setStyle(new Notification.MediaStyle()
                .setMediaSession(mediaSession.getSessionToken())
                .setShowActionsInCompactView(0, 1, 2));
        }
        return b.build();
    }

    @SuppressWarnings("deprecation")
    private void requestAudioFocus() {
        if (audioManager == null || hasAudioFocus) return;
        int res;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            AudioAttributes attrs = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                .build();
            audioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(attrs)
                .setOnAudioFocusChangeListener(focusListener)
                .build();
            res = audioManager.requestAudioFocus(audioFocusRequest);
        } else {
            res = audioManager.requestAudioFocus(focusListener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN);
        }
        hasAudioFocus = (res == AudioManager.AUDIOFOCUS_REQUEST_GRANTED);
    }

    @SuppressWarnings("deprecation")
    private void abandonAudioFocus() {
        if (audioManager == null || !hasAudioFocus) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && audioFocusRequest != null) {
                audioManager.abandonAudioFocusRequest(audioFocusRequest);
            } else {
                audioManager.abandonAudioFocus(focusListener);
            }
        } catch (Throwable ignored) {}
        hasAudioFocus = false;
        pausedByFocusLoss = false;
    }

    private void acquireLocks() {
        try {
            if (wakeLock == null) {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Sakina::PlaybackWakeLock");
                    wakeLock.setReferenceCounted(false);
                }
            }
            if (wakeLock != null && !wakeLock.isHeld()) wakeLock.acquire();
        } catch (Throwable ignored) {}
        try {
            if (wifiLock == null) {
                WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                if (wm != null) {
                    int mode = Build.VERSION.SDK_INT >= 29 ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY : WifiManager.WIFI_MODE_FULL_HIGH_PERF;
                    wifiLock = wm.createWifiLock(mode, "Sakina::PlaybackWifiLock");
                    wifiLock.setReferenceCounted(false);
                }
            }
            if (wifiLock != null && !wifiLock.isHeld()) wifiLock.acquire();
        } catch (Throwable ignored) {}
    }

    private void releaseLocks() {
        try { if (wakeLock != null && wakeLock.isHeld()) wakeLock.release(); } catch (Throwable ignored) {}
        try { if (wifiLock != null && wifiLock.isHeld()) wifiLock.release(); } catch (Throwable ignored) {}
    }

    private void stopPlayback() {
        isRunning = false;
        isPlaying = false;
        releaseLocks();
        abandonAudioFocus();
        if (mediaSession != null) {
            try { mediaSession.setActive(false); } catch (Throwable ignored) {}
        }
        try { stopForeground(STOP_FOREGROUND_REMOVE); } catch (Throwable ignored) {}
        stopSelf();
    }

    @Override
    public void onDestroy() {
        isRunning = false;
        isPlaying = false;
        releaseLocks();
        abandonAudioFocus();
        if (mediaSession != null) {
            try { mediaSession.setActive(false); mediaSession.release(); } catch (Throwable ignored) {}
            mediaSession = null;
        }
        super.onDestroy();
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        stopPlayback();
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
