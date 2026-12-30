// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
package com.aoso.cut;

import android.content.Intent;
import android.os.Bundle;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebSettings;
import android.webkit.WebView;

import androidx.activity.OnBackPressedCallback;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AosoMediaPlugin.class);
        super.onCreate(savedInstanceState);
        AosoMediaPlugin.keepUpright(this);
        WebView webView = getBridge().getWebView();
        WebSettings settings = webView.getSettings();
        // Videos play in the editor without a tap first, and the page can use
        // the full storage the editor needs for projects.
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        // Test builds can be inspected from a computer (chrome://inspect).
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG || BuildConfig.WEBVIEW_DEBUG);

        // The phone can take the page's memory back in the middle of heavy work.
        // Open the app again instead of closing it; the project is saved as it goes.
        getBridge().addWebViewListener(
            new WebViewListener() {
                @Override
                public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                    ExportService.stop(MainActivity.this);
                    Intent again = new Intent(MainActivity.this, MainActivity.class);
                    again.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
                    finish();
                    startActivity(again);
                    return true;
                }
            }
        );

        // Back first asks the page (android/back.ts): it closes an open panel,
        // menu or the export page, or leaves the editor for the project list.
        // Only when the page doesn't use it does Android close the app.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                webView.evaluateJavascript(
                    "(function(){try{return window.__aosoBack?window.__aosoBack():''}catch(e){return ''}})()",
                    value -> {
                        if (value != null && value.contains("handled")) return;
                        setEnabled(false);
                        getOnBackPressedDispatcher().onBackPressed();
                        setEnabled(true);
                    }
                );
            }
        });
    }
}
