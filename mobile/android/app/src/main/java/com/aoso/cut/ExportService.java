// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
package com.aoso.cut;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.ServiceCompat;

import com.getcapacitor.Logger;

/**
 * Tells Android that a video is being made, with a notification showing how
 * far it is. Without it the system freezes the app a few seconds after
 * another one is opened, or closes it to free memory, and the export is lost.
 */
public class ExportService extends Service {

    private static final int RUNNING_ID = 1;
    private static final int DONE_ID = 2;
    private static final String RUNNING_CHANNEL = "export";
    private static final String DONE_CHANNEL = "export-done";
    /** Longer than any export; the lock is let go when the export ends. */
    private static final long LONGEST_MS = 5 * 60 * 60 * 1000L;

    private static String title = "AOSO CUT";
    private static String text = "";
    private static int percent = 0;
    private static ExportService running;

    private PowerManager.WakeLock wakeLock;

    /** Starts it, or shows the new progress. */
    static void show(Context context, String newTitle, String newText, int newPercent) {
        title = newTitle;
        text = newText;
        percent = newPercent;
        if (running != null) {
            post(context, RUNNING_ID, runningNotification(context));
            return;
        }
        channels(context, newTitle);
        // An ordinary start, which the app may ask for while it is on the
        // screen. After startForegroundService Android closes the whole app if
        // the notification can't be shown for any reason.
        context.startService(new Intent(context, ExportService.class));
    }

    static void stop(Context context) {
        if (running != null) running.finish();
        context.stopService(new Intent(context, ExportService.class));
    }

    /** "Your video is ready", for when another app is on the screen. */
    static void done(Context context, String doneTitle, String doneText) {
        channels(context, doneTitle);
        post(
            context,
            DONE_ID,
            new NotificationCompat.Builder(context, DONE_CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_export)
                .setContentTitle(doneTitle)
                .setContentText(doneText)
                .setContentIntent(openApp(context))
                .setAutoCancel(true)
                .build()
        );
    }

    static void clearDone(Context context) {
        NotificationManagerCompat.from(context).cancel(DONE_ID);
    }

    @SuppressWarnings("MissingPermission")
    private static void post(Context context, int id, Notification notification) {
        try {
            NotificationManagerCompat.from(context).notify(id, notification);
        } catch (SecurityException e) {
            // Notifications aren't allowed: the export runs all the same.
        }
    }

    private static void channels(Context context, String name) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel(RUNNING_CHANNEL, name, NotificationManager.IMPORTANCE_LOW));
        manager.createNotificationChannel(new NotificationChannel(DONE_CHANNEL, name, NotificationManager.IMPORTANCE_DEFAULT));
    }

    private static PendingIntent openApp(Context context) {
        Intent open = new Intent(context, MainActivity.class);
        open.setAction(Intent.ACTION_MAIN);
        open.addCategory(Intent.CATEGORY_LAUNCHER);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static Notification runningNotification(Context context) {
        return new NotificationCompat.Builder(context, RUNNING_CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_export)
            .setContentTitle(title)
            .setContentText(text)
            .setProgress(100, percent, false)
            .setContentIntent(openApp(context))
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .build();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        channels(this, title);
        if (!comeForward()) {
            // Not allowed just now: the export goes on without it.
            stopSelf();
            return START_NOT_STICKY;
        }
        running = this;
        if (wakeLock == null) {
            PowerManager power = (PowerManager) getSystemService(Context.POWER_SERVICE);
            wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "AosoCut:export");
            wakeLock.setReferenceCounted(false);
            wakeLock.acquire(LONGEST_MS);
        }
        return START_NOT_STICKY;
    }

    /**
     * Shows the notification. (ServiceCompat drops the kind of work Android 15
     * has for this, and Android then refuses.)
     */
    private boolean comeForward() {
        Notification notification = runningNotification(this);
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            startForeground(RUNNING_ID, notification);
            return true;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            try {
                startForeground(RUNNING_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROCESSING);
                return true;
            } catch (RuntimeException e) {
                Logger.warn("ExportService", "Not as media work: " + e.getMessage());
            }
        }
        try {
            startForeground(RUNNING_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
            return true;
        } catch (RuntimeException e) {
            Logger.warn("ExportService", "Not at all: " + e.getMessage());
            return false;
        }
    }

    private void finish() {
        running = null;
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        wakeLock = null;
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    /** Android 15 gives such work a few hours a day. */
    @Override
    public void onTimeout(int startId, int fgsType) {
        finish();
    }

    /** The app was swiped away: the page that made the video is gone. */
    @Override
    public void onTaskRemoved(Intent rootIntent) {
        finish();
    }

    @Override
    public void onDestroy() {
        if (running == this) running = null;
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        wakeLock = null;
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
