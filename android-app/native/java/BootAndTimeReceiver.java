package com.sakina.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * يسجّل الحاجة لإعادة جدولة مواقيت الأذان عند إعادة تشغيل الجهاز أو تغيير المنطقة الزمنية/الوقت
 * أو تحديث التطبيق، لتنفذها الطبقة البرمجية فوراً عند أقرب تشغيل أو استئناف.
 */
public class BootAndTimeReceiver extends BroadcastReceiver {

    public static final String PREFS_NAME = "sakina_native_prefs";
    public static final String KEY_NEEDS_RESCHEDULE = "needs_adhan_reschedule";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        String action = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action)
                || Intent.ACTION_LOCKED_BOOT_COMPLETED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            try {
                context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                        .edit()
                        .putBoolean(KEY_NEEDS_RESCHEDULE, true)
                        .apply();
            } catch (Throwable ignored) {}
        }
    }
}
