// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
package com.aoso.cut;

import android.app.Activity;
import android.app.ActivityManager;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.util.Base64;
import android.view.Window;
import android.view.WindowManager;

import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import com.getcapacitor.JSObject;
import com.getcapacitor.Logger;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.File;
import java.nio.ByteBuffer;
import java.util.Collections;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * What the page can't do by itself: saving files where other apps see them,
 * sharing them, going on with an export while another app is open, and
 * holding the screen on or turned.
 */
@CapacitorPlugin(
    name = "AosoMedia",
    permissions = { @Permission(alias = "notifications", strings = { "android.permission.POST_NOTIFICATIONS" }) }
)
public class AosoMediaPlugin extends Plugin {

    /** The page posts file pieces to this object as bytes, without turning them into text first. */
    private static final String PIECES = "aosoFiles";
    private static final int PIECE_HEADER = 16;

    private ExportFiles files;
    private final ExecutorService writer = Executors.newSingleThreadExecutor();

    @Override
    public void load() {
        files = new ExportFiles(getContext());
        clearOldCopies();
        if (
            WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER) &&
            WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_ARRAY_BUFFER)
        ) {
            WebViewCompat.addWebMessageListener(
                getBridge().getWebView(),
                PIECES,
                Collections.singleton("https://localhost"),
                (view, message, origin, isMainFrame, reply) -> {
                    if (message.getType() != WebMessageCompat.TYPE_ARRAY_BUFFER) return;
                    byte[] bytes = message.getArrayBuffer();
                    writer.execute(() -> {
                        ByteBuffer data = ByteBuffer.wrap(bytes);
                        if (data.remaining() < PIECE_HEADER) return;
                        int id = data.getInt();
                        int piece = data.getInt();
                        long position = (long) data.getDouble();
                        String answer = "";
                        try {
                            files.write(id, position, data);
                        } catch (Exception e) {
                            answer = String.valueOf(e.getMessage());
                        }
                        String text = piece + ":" + answer;
                        view.post(() -> reply.postMessage(text));
                    });
                }
            );
        }
    }

    /** Earlier versions kept a second copy of every export in the app's own storage. */
    private void clearOldCopies() {
        writer.execute(() -> {
            File[] old = new File(getContext().getCacheDir(), "exports").listFiles();
            if (old != null) for (File file : old) file.delete();
        });
    }

    @Override
    protected void handleOnDestroy() {
        ExportService.stop(getContext());
        writer.execute(() -> files.dropAll());
        writer.shutdown();
    }

    /** Opens a file to be written in pieces. It is seen by other apps once it is finished. */
    @PluginMethod
    public void begin(PluginCall call) {
        String name = call.getString("name", "AOSO CUT");
        String mime = call.getString("mime", "application/octet-stream");
        writer.execute(() -> {
            try {
                JSObject ret = new JSObject();
                ret.put("id", files.begin(name, mime));
                ret.put("free", ExportFiles.freeSpace());
                call.resolve(ret);
            } catch (Exception e) {
                call.reject(String.valueOf(e.getMessage()));
            }
        });
    }

    /** A piece as text, for phones whose browser part can't pass bytes. */
    @PluginMethod
    public void write(PluginCall call) {
        int id = call.getInt("id", 0);
        double position = call.getDouble("position", 0.0);
        String data = call.getString("data", "");
        writer.execute(() -> {
            try {
                files.write(id, (long) position, ByteBuffer.wrap(Base64.decode(data, Base64.DEFAULT)));
                call.resolve();
            } catch (Exception e) {
                call.reject(String.valueOf(e.getMessage()));
            }
        });
    }

    @PluginMethod
    public void finish(PluginCall call) {
        int id = call.getInt("id", 0);
        writer.execute(() -> {
            try {
                JSObject ret = new JSObject();
                ret.put("where", files.finish(id).where);
                call.resolve(ret);
            } catch (Exception e) {
                files.drop(id);
                call.reject(String.valueOf(e.getMessage()));
            }
        });
    }

    @PluginMethod
    public void drop(PluginCall call) {
        int id = call.getInt("id", 0);
        writer.execute(() -> {
            files.drop(id);
            call.resolve();
        });
    }

    /** Opens the Android share sheet for a finished file. */
    @PluginMethod
    public void share(PluginCall call) {
        ExportFiles.Saved saved = files.get(call.getInt("id", 0));
        if (saved == null || saved.uri == null) {
            call.reject("The file is missing");
            return;
        }
        try {
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType(saved.mime);
            send.putExtra(Intent.EXTRA_STREAM, saved.uri);
            send.setClipData(ClipData.newRawUri(null, saved.uri));
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(send, null);
            chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(chooser);
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not share: " + e.getMessage());
        }
    }

    /**
     * A video is being made: keeps the app going when another one is opened
     * or the screen turns off, and shows how far it is in the notifications.
     */
    @PluginMethod
    public void working(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        String title = call.getString("title", "AOSO CUT");
        String text = call.getString("text", "");
        int percent = Math.max(0, Math.min(100, call.getInt("percent", 0)));
        getActivity().runOnUiThread(() -> {
            if (getBridge().getWebView() instanceof EditorWebView) ((EditorWebView) getBridge().getWebView()).setWorking(on);
            try {
                if (on) ExportService.show(getContext(), title, text, percent);
                else ExportService.stop(getContext());
            } catch (RuntimeException e) {
                // Without the notification the export still runs while the app is open.
                Logger.warn("AosoMedia", "No export service: " + e.getMessage());
            }
            call.resolve();
        });
    }

    /** Says that a video is ready, when the app isn't on the screen. */
    @PluginMethod
    public void announce(PluginCall call) {
        if (!onScreen) ExportService.done(getContext(), call.getString("title", "AOSO CUT"), call.getString("text", ""));
        call.resolve();
    }

    private volatile boolean onScreen = true;

    @Override
    protected void handleOnStart() {
        onScreen = true;
        ExportService.clearDone(getContext());
    }

    @Override
    protected void handleOnStop() {
        onScreen = false;
    }

    /** Asks once to show notifications (Android 13 and newer). */
    @PluginMethod
    public void askNotifications(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || getPermissionState("notifications") != PermissionState.PROMPT) {
            call.resolve();
            return;
        }
        requestPermissionForAlias("notifications", call, "notificationsAnswered");
    }

    @PermissionCallback
    private void notificationsAnswered(PluginCall call) {
        call.resolve();
    }

    /** How much memory the phone has, to choose how much to keep ready at once. */
    @PluginMethod
    public void memory(PluginCall call) {
        ActivityManager.MemoryInfo info = new ActivityManager.MemoryInfo();
        ((ActivityManager) getContext().getSystemService(Context.ACTIVITY_SERVICE)).getMemoryInfo(info);
        JSObject ret = new JSObject();
        ret.put("total", info.totalMem);
        ret.put("free", info.availMem);
        ret.put("low", info.lowMemory);
        call.resolve(ret);
    }

    @PluginMethod
    public void info(PluginCall call) {
        try {
            PackageInfo pkg = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            JSObject ret = new JSObject();
            ret.put("version", pkg.versionName);
            ret.put("sdk", Build.VERSION.SDK_INT);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    /** Opens a web address in the phone's browser (only GitHub, for updates). */
    @PluginMethod
    public void openUrl(PluginCall call) {
        String url = call.getString("url", "");
        if (!url.startsWith("https://github.com/")) {
            call.reject("Only GitHub links can be opened");
            return;
        }
        Intent view = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
        view.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getActivity().startActivity(view);
        call.resolve();
    }

    /** Keeps the screen on while a long export runs. */
    @PluginMethod
    public void keepAwake(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        });
        call.resolve();
    }

    /** The phone's own bars take the app's colour, light or dark. */
    @PluginMethod
    public void look(PluginCall call) {
        boolean dark = !Boolean.FALSE.equals(call.getBoolean("dark", true));
        int color;
        try {
            color = Color.parseColor(call.getString("color", "#1D1D1C"));
        } catch (IllegalArgumentException e) {
            call.reject("Not a colour");
            return;
        }
        Activity activity = getActivity();
        activity.runOnUiThread(() -> {
            Window window = activity.getWindow();
            window.getDecorView().setBackgroundColor(color);
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
                window.setStatusBarColor(color);
                window.setNavigationBarColor(color);
            }
            WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(window, window.getDecorView());
            bars.setAppearanceLightStatusBars(!dark);
            bars.setAppearanceLightNavigationBars(!dark);
        });
        call.resolve();
    }

    /** A screen with a narrower short side than this is a phone's. */
    private static final int TABLET_DP = 600;

    private static boolean isPhone(Activity activity) {
        return activity.getResources().getConfiguration().smallestScreenWidthDp < TABLET_DP;
    }

    /** Phones stay upright, the way the editor is laid out; tablets turn as they like. */
    static void keepUpright(Activity activity) {
        activity.setRequestedOrientation(
            isPhone(activity) ? ActivityInfo.SCREEN_ORIENTATION_PORTRAIT : ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
        );
    }

    /** Watching full screen: hides the phone's bars, and turns the screen for a wide video. */
    @PluginMethod
    public void hold(PluginCall call) {
        boolean sideways = "sideways".equals(call.getString("way", "upright"));
        boolean full = Boolean.TRUE.equals(call.getBoolean("full", false));
        Activity activity = getActivity();
        activity.runOnUiThread(() -> {
            if (sideways && isPhone(activity)) {
                activity.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
            } else {
                keepUpright(activity);
            }
            WindowInsetsControllerCompat bars =
                WindowCompat.getInsetsController(activity.getWindow(), activity.getWindow().getDecorView());
            if (full) {
                bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                bars.hide(WindowInsetsCompat.Type.systemBars());
            } else {
                bars.show(WindowInsetsCompat.Type.systemBars());
            }
        });
        call.resolve();
    }
}
