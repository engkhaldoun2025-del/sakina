package com.sakina.app;

import android.content.Intent;
import android.os.Bundle;
import android.webkit.WebSettings;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ScreenPlugin.class);
        registerPlugin(PlaybackPlugin.class);
        super.onCreate(savedInstanceState);
        // وكيل الصوت وحفظ السور (بديل الخادم المحلي في نسخة ويندوز)
        getBridge().setWebViewClient(new SakinaWebViewClient(getBridge()));
        WebSettings settings = getBridge().getWebView().getSettings();
        // تشغيل الأذان والتلاوة دون انتظار لمسة على الشاشة
        settings.setMediaPlaybackRequiresUserGesture(false);
        // الإذاعات القديمة تبث عبر http
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
    }

    @Override
    public void onPause() {
        super.onPause();
        // عند إغلاق الشاشة أو الانتقال للخلفية أثناء التشغيل، نُبقي WebView نشطاً
        // حتى لا يتوقف الصوت أو تتجمد مؤقتات الانتقال للسورة التالية.
        if (MediaPlaybackService.isRunning && getBridge() != null) {
            WebView wv = getBridge().getWebView();
            if (wv != null) {
                wv.onResume();
                wv.resumeTimers();
            }
        }
    }

    @Override
    public void onDestroy() {
        if (isFinishing()) {
            try { stopService(new Intent(this, MediaPlaybackService.class)); } catch (Throwable ignored) {}
        }
        super.onDestroy();
    }
}
