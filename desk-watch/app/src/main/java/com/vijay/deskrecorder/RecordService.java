package com.vijay.deskrecorder;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import java.io.File;

/** Records audio in the foreground so it keeps going when the screen sleeps, then uploads. */
public class RecordService extends Service {
    public static final String ACTION_START = "start";
    public static final String ACTION_STOP = "stop";
    public static final String ACTION_SYNC = "sync";
    private static final String CHANNEL = "recorder";

    // Shared state read by the screen.
    public static volatile boolean recording = false;
    public static volatile long startedAt = 0;
    public static volatile String status = "";

    private MediaRecorder recorder;
    private File current;
    private PowerManager.WakeLock wakeLock;

    public static void send(Context c, String action) {
        Intent i = new Intent(c, RecordService.class).setAction(action);
        if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? ACTION_SYNC : intent.getAction();
        boolean mic = ACTION_START.equals(action);
        goForeground(mic);
        if (ACTION_START.equals(action)) start();
        else if (ACTION_STOP.equals(action)) stopAndUpload();
        else syncThenMaybeStop();
        return START_NOT_STICKY;
    }

    private void goForeground(boolean mic) {
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CHANNEL) == null) {
            nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Recording", NotificationManager.IMPORTANCE_LOW));
        }
        PendingIntent open = PendingIntent.getActivity(this, 0,
                new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(this, CHANNEL)
                .setContentTitle(mic ? "Recording" : "Desk Recorder")
                .setContentText(mic ? "Tap to open" : "Uploading notes")
                .setSmallIcon(R.drawable.ic_launcher)
                .setContentIntent(open)
                .setOngoing(true)
                .build();
        if (Build.VERSION.SDK_INT >= 29) {
            int type = mic ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
                           : ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC;
            startForeground(1, n, type);
        } else {
            startForeground(1, n);
        }
    }

    private void start() {
        if (recording) return;
        try {
            current = new File(Store.pendingDir(this), "rec_" + System.currentTimeMillis() + ".m4a.part");
            recorder = Build.VERSION.SDK_INT >= 31 ? new MediaRecorder(this) : new MediaRecorder();
            recorder.setAudioSource(MediaRecorder.AudioSource.MIC);
            recorder.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
            recorder.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
            recorder.setAudioChannels(1);
            recorder.setAudioSamplingRate(16000);
            recorder.setAudioEncodingBitRate(48000);
            recorder.setOutputFile(current.getAbsolutePath());
            recorder.prepare();
            recorder.start();
            PowerManager pm = getSystemService(PowerManager.class);
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "deskrecorder:rec");
            wakeLock.acquire(4 * 60 * 60 * 1000L);
            startedAt = System.currentTimeMillis();
            recording = true;
            status = "";
            RecordTile.refresh(this);
        } catch (Exception e) {
            status = "Mic error";
            cleanupRecorder();
            stopSelf();
        }
    }

    private void stopAndUpload() {
        if (recording) {
            long duration = System.currentTimeMillis() - startedAt;
            try { recorder.stop(); } catch (Exception ignored) { }
            cleanupRecorder();
            recording = false;
            if (current != null && current.exists()) {
                // Keep start time and length in the name, drop ".part" so it is ready to upload.
                String done = current.getName().replace(".m4a.part", "_" + duration + ".m4a");
                current.renameTo(new File(current.getParentFile(), done));
            }
        }
        RecordTile.refresh(this);
        // Mic is off now; keep running only as an uploader.
        goForeground(false);
        syncThenMaybeStop();
    }

    private void syncThenMaybeStop() {
        new Thread(() -> {
            Uploader.uploadAll(this);
            if (!recording) {
                stopForeground(STOP_FOREGROUND_REMOVE);
                stopSelf();
            }
        }).start();
    }

    private void cleanupRecorder() {
        if (recorder != null) { try { recorder.release(); } catch (Exception ignored) { } }
        recorder = null;
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        wakeLock = null;
    }

    @Override
    public void onDestroy() {
        if (recording) {
            try { recorder.stop(); } catch (Exception ignored) { }
            cleanupRecorder();
            recording = false;
            if (current != null && current.exists()) {
                long duration = System.currentTimeMillis() - startedAt;
                current.renameTo(new File(current.getParentFile(),
                        current.getName().replace(".m4a.part", "_" + duration + ".m4a")));
            }
        }
        super.onDestroy();
    }
}
