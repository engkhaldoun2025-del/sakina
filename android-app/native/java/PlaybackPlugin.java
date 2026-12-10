package com.sakina.app;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import androidx.core.content.ContextCompat;

import com.getcapacitor.Bridge;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.lang.ref.WeakReference;

/**
 * جسر بين مشغل الصوت في الويب وخدمة الخلفية (MediaPlaybackService)
 * وحالة إعادة جدولة الأذان بعد إعادة التشغيل أو تغيير الوقت/المنطقة الزمنية.
 */
@CapacitorPlugin(name = "SakinaPlayback")
public class PlaybackPlugin extends Plugin {

    private static WeakReference<PlaybackPlugin> activeInstance = new WeakReference<>(null);

    @Override
    public void load() {
        super.load();
        activeInstance = new WeakReference<>(this);
    }

    @Override
    protected void handleOnDestroy() {
        PlaybackPlugin cur = activeInstance.get();
        if (cur == this) activeInstance = new WeakReference<>(null);
        super.handleOnDestroy();
    }

    public static void dispatchAction(final String action) {
        PlaybackPlugin inst = activeInstance.get();
        if (inst == null || action == null) return;
        Bridge b = inst.getBridge();
        if (b == null) return;
        b.executeOnMainThread(() -> {
            if (b.getWebView() != null) {
                String safe = action.replace("'", "");
                b.getWebView().evaluateJavascript(
                    "window.__sakinaMediaAction && window.__sakinaMediaAction('" + safe + "');",
                    null
                );
            }
        });
    }

    @PluginMethod
    public void start(PluginCall call) {
        String title = call.getString("title", "سكينة");
        String subtitle = call.getString("subtitle", "جارٍ التشغيل في الخلفية");
        boolean playing = Boolean.TRUE.equals(call.getBoolean("playing", true));
        Context ctx = getContext();
        Intent i = new Intent(ctx, MediaPlaybackService.class);
        i.putExtra(MediaPlaybackService.EXTRA_TITLE, title);
        i.putExtra(MediaPlaybackService.EXTRA_SUBTITLE, subtitle);
        i.putExtra(MediaPlaybackService.EXTRA_PLAYING, playing);
        try {
            if (MediaPlaybackService.isRunning) {
                i.setAction(MediaPlaybackService.ACTION_UPDATE);
                ctx.startService(i);
            } else {
                i.setAction(MediaPlaybackService.ACTION_START);
                ContextCompat.startForegroundService(ctx, i);
            }
        } catch (Throwable ignored) {}
        call.resolve();
    }

    @PluginMethod
    public void update(PluginCall call) {
        if (!MediaPlaybackService.isRunning) {
            call.resolve();
            return;
        }
        String title = call.getString("title", "سكينة");
        String subtitle = call.getString("subtitle", "جارٍ التشغيل في الخلفية");
        boolean playing = Boolean.TRUE.equals(call.getBoolean("playing", true));
        Context ctx = getContext();
        Intent i = new Intent(ctx, MediaPlaybackService.class);
        i.setAction(MediaPlaybackService.ACTION_UPDATE);
        i.putExtra(MediaPlaybackService.EXTRA_TITLE, title);
        i.putExtra(MediaPlaybackService.EXTRA_SUBTITLE, subtitle);
        i.putExtra(MediaPlaybackService.EXTRA_PLAYING, playing);
        try {
            ctx.startService(i);
        } catch (Throwable ignored) {}
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        Context ctx = getContext();
        Intent i = new Intent(ctx, MediaPlaybackService.class);
        try {
            ctx.stopService(i);
        } catch (Throwable ignored) {}
        MediaPlaybackService.isRunning = false;
        MediaPlaybackService.isPlaying = false;
        call.resolve();
    }

    @PluginMethod
    public void consumeRescheduleFlag(PluginCall call) {
        boolean needed = false;
        try {
            SharedPreferences prefs = getContext().getSharedPreferences(
                BootAndTimeReceiver.PREFS_NAME, Context.MODE_PRIVATE
            );
            needed = prefs.getBoolean(BootAndTimeReceiver.KEY_NEEDS_RESCHEDULE, false);
            if (needed) {
                prefs.edit().putBoolean(BootAndTimeReceiver.KEY_NEEDS_RESCHEDULE, false).apply();
            }
        } catch (Throwable ignored) {}
        JSObject ret = new JSObject();
        ret.put("needed", needed);
        call.resolve(ret);
    }
}
