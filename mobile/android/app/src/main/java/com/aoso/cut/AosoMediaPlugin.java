// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
package com.aoso.cut;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageInfo;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.WindowManager;

import androidx.core.content.FileProvider;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * Saving exports on the phone. The page sends the file in base64 pieces to a
 * file in the app's cache, then asks for it to be put in the gallery (videos
 * and pictures), Music or Downloads, or shared to another app.
 */
@CapacitorPlugin(name = "AosoMedia")
public class AosoMediaPlugin extends Plugin {

    private File exportsDir() {
        File dir = new File(getContext().getCacheDir(), "exports");
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    /** Only plain names inside the exports folder. */
    private File fileFor(String name) {
        String safe = name.replaceAll("[\\\\/:*?\"<>|]", "_");
        if (safe.isEmpty() || safe.equals(".") || safe.equals("..")) safe = "export";
        return new File(exportsDir(), safe);
    }

    @PluginMethod
    public void begin(PluginCall call) {
        String name = call.getString("name", "export");
        File file = fileFor(name);
        if (file.exists() && !file.delete()) {
            call.reject("Could not replace the old file");
            return;
        }
        JSObject ret = new JSObject();
        ret.put("name", file.getName());
        call.resolve(ret);
    }

    @PluginMethod
    public void append(PluginCall call) {
        String name = call.getString("name");
        String data = call.getString("data");
        if (name == null || data == null) {
            call.reject("Missing name or data");
            return;
        }
        try (OutputStream out = new FileOutputStream(fileFor(name), true)) {
            out.write(Base64.decode(data, Base64.DEFAULT));
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not write the file: " + e.getMessage());
        }
    }

    /** Copies the finished file to the shared folders, where other apps see it. */
    @PluginMethod
    public void saveToGallery(PluginCall call) {
        String name = call.getString("name");
        String mime = call.getString("mime", "application/octet-stream");
        if (name == null) {
            call.reject("Missing name");
            return;
        }
        File src = fileFor(name);
        if (!src.exists()) {
            call.reject("The file is missing");
            return;
        }
        String folder;
        Uri collection;
        if (mime.startsWith("video/")) {
            folder = Environment.DIRECTORY_MOVIES;
            collection = MediaStore.Video.Media.EXTERNAL_CONTENT_URI;
        } else if (mime.startsWith("image/")) {
            folder = Environment.DIRECTORY_PICTURES;
            collection = MediaStore.Images.Media.EXTERNAL_CONTENT_URI;
        } else if (mime.startsWith("audio/")) {
            folder = Environment.DIRECTORY_MUSIC;
            collection = MediaStore.Audio.Media.EXTERNAL_CONTENT_URI;
        } else {
            folder = Environment.DIRECTORY_DOWNLOADS;
            collection = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? MediaStore.Downloads.EXTERNAL_CONTENT_URI : null;
        }
        try {
            String where;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver resolver = getContext().getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, src.getName());
                values.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, folder + "/AOSO CUT");
                values.put(MediaStore.MediaColumns.IS_PENDING, 1);
                Uri uri = resolver.insert(collection, values);
                if (uri == null) throw new Exception("The gallery refused the file");
                try (InputStream in = new FileInputStream(src); OutputStream out = resolver.openOutputStream(uri)) {
                    if (out == null) throw new Exception("Could not open the gallery file");
                    copy(in, out);
                }
                values.clear();
                values.put(MediaStore.MediaColumns.IS_PENDING, 0);
                resolver.update(uri, values, null, null);
                where = folder + "/AOSO CUT/" + src.getName();
            } else {
                File dir = new File(Environment.getExternalStoragePublicDirectory(folder), "AOSO CUT");
                if (!dir.exists()) dir.mkdirs();
                File dest = new File(dir, src.getName());
                try (InputStream in = new FileInputStream(src); OutputStream out = new FileOutputStream(dest)) {
                    copy(in, out);
                }
                MediaScannerConnection.scanFile(getContext(), new String[] { dest.getAbsolutePath() }, new String[] { mime }, null);
                where = dest.getAbsolutePath();
            }
            JSObject ret = new JSObject();
            ret.put("where", where);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Could not save: " + e.getMessage());
        }
    }

    /** Opens the Android share sheet for a finished file. */
    @PluginMethod
    public void share(PluginCall call) {
        String name = call.getString("name");
        String mime = call.getString("mime", "application/octet-stream");
        if (name == null) {
            call.reject("Missing name");
            return;
        }
        File src = fileFor(name);
        if (!src.exists()) {
            call.reject("The file is missing");
            return;
        }
        try {
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", src);
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType(mime);
            send.putExtra(Intent.EXTRA_STREAM, uri);
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(send, null);
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getActivity().startActivity(chooser);
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not share: " + e.getMessage());
        }
    }

    /** Deletes finished exports from the app's cache. */
    @PluginMethod
    public void clear(PluginCall call) {
        File[] files = exportsDir().listFiles();
        if (files != null) for (File f : files) f.delete();
        call.resolve();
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

    private static void copy(InputStream in, OutputStream out) throws Exception {
        byte[] buf = new byte[1 << 16];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
    }
}
