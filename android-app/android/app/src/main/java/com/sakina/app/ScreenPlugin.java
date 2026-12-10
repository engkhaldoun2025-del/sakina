package com.sakina.app;

import android.app.Activity;
import android.graphics.drawable.ColorDrawable;
import android.os.Build;
import android.view.Window;
import android.view.WindowManager;

import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * إبقاء الشاشة مضاءة ما دام التطبيق ظاهراً (ساعة صلاة على الشاشة)،
 * ومزامنة خلفية النافذة وشريطي النظام مع المظهر (مضيء/مظلم) والوضع الغامر.
 */
@CapacitorPlugin(name = "SakinaScreen")
public class ScreenPlugin extends Plugin {

    @PluginMethod
    public void keepOn(PluginCall call) {
        final boolean on = Boolean.TRUE.equals(call.getBoolean("on", true));
        final Activity activity = getActivity();
        if (activity == null) {
            call.resolve();
            return;
        }
        activity.runOnUiThread(() -> {
            if (activity.isFinishing() || activity.isDestroyed()) {
                call.resolve();
                return;
            }
            Window w = activity.getWindow();
            if (w != null) {
                if (on) w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else w.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            }
            JSObject ret = new JSObject();
            ret.put("on", on);
            call.resolve(ret);
        });
    }

    /**
     * لون خلفية النافذة وشريطي النظام يتبع مظهر التطبيق (مضيء/مظلم).
     * على أندرويد 15+ (targetSdk 36) يُفرض العرض من الحافة إلى الحافة وتُهمل setStatusBarColor،
     * لذلك نحدّث خلفية DecorView وWebView مع الحفاظ على توافق الإصدارات الأقدم.
     */
    @PluginMethod
    @SuppressWarnings("deprecation")
    public void theme(PluginCall call) {
        final boolean dark = Boolean.TRUE.equals(call.getBoolean("dark", true));
        final Activity activity = getActivity();
        if (activity == null) {
            call.resolve();
            return;
        }
        activity.runOnUiThread(() -> {
            if (activity.isFinishing() || activity.isDestroyed()) {
                call.resolve();
                return;
            }
            int bg = dark ? 0xFF0B1124 : 0xFFE5E9F0;
            Window w = activity.getWindow();
            if (w != null) {
                w.setBackgroundDrawable(new ColorDrawable(bg));
                if (w.getDecorView() != null) {
                    w.getDecorView().setBackgroundColor(bg);
                }
                if (Build.VERSION.SDK_INT < 35) {
                    w.setStatusBarColor(bg);
                    w.setNavigationBarColor(bg);
                }
                WindowInsetsControllerCompat c = WindowCompat.getInsetsController(w, w.getDecorView());
                if (c != null) {
                    c.setAppearanceLightStatusBars(!dark);
                    c.setAppearanceLightNavigationBars(!dark);
                }
            }
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().setBackgroundColor(bg);
            }
            call.resolve();
        });
    }

    /** ملء الشاشة على الهاتف: إخفاء شريطي الحالة والتنقل (يظهران مؤقتاً بالسحب). */
    @PluginMethod
    public void immersive(PluginCall call) {
        final boolean on = Boolean.TRUE.equals(call.getBoolean("on", true));
        final Activity activity = getActivity();
        if (activity == null) {
            call.resolve();
            return;
        }
        activity.runOnUiThread(() -> {
            if (activity.isFinishing() || activity.isDestroyed()) {
                call.resolve();
                return;
            }
            Window w = activity.getWindow();
            if (w != null && w.getDecorView() != null) {
                WindowInsetsControllerCompat c = WindowCompat.getInsetsController(w, w.getDecorView());
                if (c != null) {
                    if (on) {
                        c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                        c.hide(WindowInsetsCompat.Type.systemBars());
                    } else {
                        c.show(WindowInsetsCompat.Type.systemBars());
                    }
                }
            }
            JSObject ret = new JSObject();
            ret.put("on", on);
            call.resolve(ret);
        });
    }

    /**
     * إعفاء التطبيق من «تحسين البطارية»: كثير من الهواتف (شاومي، هواوي، أوبو، سامسونج) تؤخّر
     * أو تلغي منبهات التطبيقات المقيّدة حين تكون الشاشة مقفلة لمدة طويلة، فلا يصل الأذان.
     */
    @PluginMethod
    public void batteryStatus(PluginCall call) {
        JSObject ret = new JSObject();
        boolean ignoring = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            android.os.PowerManager pm = (android.os.PowerManager) getContext().getSystemService(android.content.Context.POWER_SERVICE);
            ignoring = pm != null && pm.isIgnoringBatteryOptimizations(getContext().getPackageName());
        }
        ret.put("exempt", ignoring);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestBatteryExemption(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) { call.resolve(); return; }
        final Activity activity = getActivity();
        if (activity == null) { call.reject("No activity"); return; }
        activity.runOnUiThread(() -> {
            try {
                android.content.Intent i = new android.content.Intent(android.provider.Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                i.setData(android.net.Uri.parse("package:" + activity.getPackageName()));
                activity.startActivity(i);
            } catch (Exception e) {
                // بعض الهواتف لا تعرض الطلب المباشر: نفتح قائمة إعدادات البطارية العامة
                try {
                    activity.startActivity(new android.content.Intent(android.provider.Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
                } catch (Exception ignored) {}
            }
            call.resolve();
        });
    }
}
