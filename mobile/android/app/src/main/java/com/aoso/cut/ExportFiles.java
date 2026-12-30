// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
package com.aoso.cut;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.ParcelFileDescriptor;
import android.os.StatFs;
import android.provider.MediaStore;

import androidx.annotation.Nullable;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Files being saved for other apps: videos in Movies, pictures in Pictures,
 * sounds in Music, the rest in Downloads, each under "AOSO CUT". A video is
 * written there piece by piece while it is made, so it never has to fit in
 * memory, and shows up in the gallery only once it is whole.
 */
class ExportFiles {

    static class Saved {

        final String where;
        final Uri uri;
        final String mime;

        Saved(String where, Uri uri, String mime) {
            this.where = where;
            this.uri = uri;
            this.mime = mime;
        }
    }

    private static class Open {

        String where;
        String mime;
        /** In the phone's media library (Android 10 and newer). */
        @Nullable
        Uri uri;
        /** The file itself, on older phones. */
        @Nullable
        File file;
        FileChannel channel;
        @Nullable
        ParcelFileDescriptor descriptor;
    }

    private final Context context;
    private final AtomicInteger lastId = new AtomicInteger();
    private final Map<Integer, Open> open = new ConcurrentHashMap<>();
    private final Map<Integer, Saved> saved = new ConcurrentHashMap<>();

    ExportFiles(Context context) {
        this.context = context;
    }

    static String safeName(String name) {
        String safe = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").trim();
        // A name that starts with a dot is hidden from the gallery.
        while (safe.startsWith(".")) safe = safe.substring(1);
        return safe.isEmpty() ? "AOSO CUT" : safe;
    }

    /** Bytes that can still be saved on the phone. */
    static long freeSpace() {
        try {
            return new StatFs(Environment.getExternalStorageDirectory().getPath()).getAvailableBytes();
        } catch (RuntimeException e) {
            return -1;
        }
    }

    int begin(String name, String mime) throws IOException {
        Open file = new Open();
        file.mime = mime;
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
        String safe = safeName(name);
        file.where = folder + "/AOSO CUT/" + safe;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContentResolver resolver = context.getContentResolver();
            ContentValues values = new ContentValues();
            values.put(MediaStore.MediaColumns.DISPLAY_NAME, safe);
            values.put(MediaStore.MediaColumns.MIME_TYPE, mime);
            values.put(MediaStore.MediaColumns.RELATIVE_PATH, folder + "/AOSO CUT");
            values.put(MediaStore.MediaColumns.IS_PENDING, 1);
            file.uri = resolver.insert(collection, values);
            if (file.uri == null) throw new IOException("The gallery refused the file");
            try {
                file.descriptor = resolver.openFileDescriptor(file.uri, "rw");
                if (file.descriptor == null) throw new IOException("Could not open the gallery file");
                file.channel = new FileOutputStream(file.descriptor.getFileDescriptor()).getChannel();
            } catch (IOException | RuntimeException e) {
                resolver.delete(file.uri, null, null);
                throw e;
            }
        } else {
            File dir = new File(Environment.getExternalStoragePublicDirectory(folder), "AOSO CUT");
            if (!dir.exists() && !dir.mkdirs()) throw new IOException("Could not make the folder " + dir);
            file.file = unused(dir, safe);
            file.where = folder + "/AOSO CUT/" + file.file.getName();
            file.channel = new RandomAccessFile(file.file, "rw").getChannel();
        }
        int id = lastId.incrementAndGet();
        open.put(id, file);
        return id;
    }

    /** "Name.mp4", or "Name (1).mp4" when there is one already. */
    private static File unused(File dir, String name) {
        int dot = name.lastIndexOf('.');
        String start = dot > 0 ? name.substring(0, dot) : name;
        String end = dot > 0 ? name.substring(dot) : "";
        File file = new File(dir, name);
        for (int i = 1; file.exists(); i++) file = new File(dir, start + " (" + i + ")" + end);
        return file;
    }

    void write(int id, long position, ByteBuffer data) throws IOException {
        Open file = open.get(id);
        if (file == null) throw new IOException("The file isn't open");
        long at = position;
        while (data.hasRemaining()) at += file.channel.write(data, at);
    }

    Saved finish(int id) throws IOException {
        Open file = open.remove(id);
        if (file == null) throw new IOException("The file isn't open");
        close(file);
        Uri uri = file.uri;
        if (uri != null) {
            ContentResolver resolver = context.getContentResolver();
            ContentValues values = new ContentValues();
            values.put(MediaStore.MediaColumns.IS_PENDING, 0);
            resolver.update(uri, values, null, null);
            file.where = nameNow(uri, file.where);
        } else if (file.file != null) {
            MediaScannerConnection.scanFile(context, new String[] { file.file.getAbsolutePath() }, new String[] { file.mime }, null);
            uri = androidx.core.content.FileProvider.getUriForFile(context, context.getPackageName() + ".fileprovider", file.file);
        }
        Saved result = new Saved(file.where, uri, file.mime);
        saved.put(id, result);
        return result;
    }

    /** The gallery numbers a second file with the same name. */
    private String nameNow(Uri uri, String where) {
        String[] columns = { MediaStore.MediaColumns.DISPLAY_NAME };
        try (android.database.Cursor cursor = context.getContentResolver().query(uri, columns, null, null, null)) {
            if (cursor != null && cursor.moveToFirst() && cursor.getString(0) != null) {
                return where.substring(0, where.lastIndexOf('/') + 1) + cursor.getString(0);
            }
        } catch (RuntimeException e) {
            // The name asked for will do.
        }
        return where;
    }

    /** Takes away a file that wasn't finished. */
    void drop(int id) {
        Open file = open.remove(id);
        if (file == null) return;
        try {
            close(file);
        } catch (IOException e) {
            // It is deleted anyway.
        }
        if (file.uri != null) context.getContentResolver().delete(file.uri, null, null);
        else if (file.file != null) file.file.delete();
    }

    void dropAll() {
        for (Integer id : open.keySet()) drop(id);
    }

    @Nullable
    Saved get(int id) {
        return saved.get(id);
    }

    private static void close(Open file) throws IOException {
        try {
            file.channel.force(false);
        } finally {
            file.channel.close();
            if (file.descriptor != null) file.descriptor.close();
        }
    }
}
