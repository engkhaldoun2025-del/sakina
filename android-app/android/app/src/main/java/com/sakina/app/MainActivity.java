package com.sakina.app;

import android.os.Bundle;
import android.webkit.WebSettings;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ScreenPlugin.class);
        super.onCreate(savedInstanceState);
        // وكيل الصوت وحفظ السور (بديل الخادم المحلي في نسخة ويندوز)
        getBridge().setWebViewClient(new SakinaWebViewClient(getBridge()));
        WebSettings settings = getBridge().getWebView().getSettings();
        // تشغيل الأذان والتلاوة دون انتظار لمسة على الشاشة
        settings.setMediaPlaybackRequiresUserGesture(false);
        // الإذاعات القديمة تبث عبر http
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
    }
}
