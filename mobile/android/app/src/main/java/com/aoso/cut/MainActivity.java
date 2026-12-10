// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
package com.aoso.cut;

import android.os.Bundle;
import android.webkit.WebSettings;
import android.webkit.WebView;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AosoMediaPlugin.class);
        super.onCreate(savedInstanceState);
        WebView webView = getBridge().getWebView();
        WebSettings settings = webView.getSettings();
        // Videos play in the editor without a tap first, and the page can use
        // the full storage the editor needs for projects.
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        // Test builds can be inspected from a computer (chrome://inspect).
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG || BuildConfig.WEBVIEW_DEBUG);
    }
}
