// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
package com.aoso.cut;

import android.content.Context;
import android.util.AttributeSet;
import android.view.View;

import com.getcapacitor.CapacitorWebView;

/**
 * The page is told it is out of sight when another app is opened or the screen
 * turns off, and then it is slowed down to almost nothing. While a video is
 * being made it isn't told, so the export goes on at full speed.
 */
public class EditorWebView extends CapacitorWebView {

    private boolean working = false;
    private int windowVisibility = View.VISIBLE;

    public EditorWebView(Context context, AttributeSet attrs) {
        super(context, attrs);
    }

    /** Call on the main thread. */
    void setWorking(boolean on) {
        if (working == on) return;
        working = on;
        super.onWindowVisibilityChanged(on ? View.VISIBLE : windowVisibility);
    }

    @Override
    protected void onWindowVisibilityChanged(int visibility) {
        windowVisibility = visibility;
        super.onWindowVisibilityChanged(working ? View.VISIBLE : visibility);
    }
}
