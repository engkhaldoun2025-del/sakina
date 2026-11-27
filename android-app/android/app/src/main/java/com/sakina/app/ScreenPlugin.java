package com.sakina.app;

import android.view.WindowManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * إبقاء الشاشة مضاءة ما دام التطبيق ظاهراً (ساعة صلاة على الشاشة).
 * كثير من الهواتف تطفئ الشاشة بعد 30 ثانية، ويظهر عند إيقاظها وميض إعادة الرسم.
 * الإعداد في «تخصيص» ← «إبقاء الشاشة مضاءة»؛ لا أثر له حين يكون التطبيق في الخلفية.
 */
@CapacitorPlugin(name = "SakinaScreen")
public class ScreenPlugin extends Plugin {

    @PluginMethod
    public void keepOn(PluginCall call) {
        final boolean on = Boolean.TRUE.equals(call.getBoolean("on", true));
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            JSObject ret = new JSObject();
            ret.put("on", on);
            call.resolve(ret);
        });
    }

    /**
     * لون خلفية النافذة وشريطي النظام يتبع مظهر التطبيق (مضيء/مظلم):
     * عند إيقاظ الشاشة يظهر لون النافذة لحظة قبل رسم الواجهة؛ إن خالف المظهر بدا كوميض.
     */
    @PluginMethod
    public void theme(PluginCall call) {
        final boolean dark = Boolean.TRUE.equals(call.getBoolean("dark", true));
        getActivity().runOnUiThread(() -> {
            int bg = dark ? 0xFF0B1124 : 0xFFE5E9F0;
            android.view.Window w = getActivity().getWindow();
            w.setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(bg));
            w.setStatusBarColor(bg);
            w.setNavigationBarColor(bg);
            androidx.core.view.WindowInsetsControllerCompat c =
                androidx.core.view.WindowCompat.getInsetsController(w, w.getDecorView());
            c.setAppearanceLightStatusBars(!dark);
            c.setAppearanceLightNavigationBars(!dark);
            if (getBridge() != null && getBridge().getWebView() != null) getBridge().getWebView().setBackgroundColor(bg);
            call.resolve();
        });
    }

    /** ملء الشاشة على الهاتف: إخفاء شريطي الحالة والتنقل (يظهران مؤقتاً بالسحب). */
    @PluginMethod
    public void immersive(PluginCall call) {
        final boolean on = Boolean.TRUE.equals(call.getBoolean("on", true));
        getActivity().runOnUiThread(() -> {
            android.view.Window w = getActivity().getWindow();
            androidx.core.view.WindowInsetsControllerCompat c =
                androidx.core.view.WindowCompat.getInsetsController(w, w.getDecorView());
            if (on) {
                c.setSystemBarsBehavior(androidx.core.view.WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                c.hide(androidx.core.view.WindowInsetsCompat.Type.systemBars());
            } else {
                c.show(androidx.core.view.WindowInsetsCompat.Type.systemBars());
            }
            JSObject ret = new JSObject();
            ret.put("on", on);
            call.resolve(ret);
        });
    }
}
