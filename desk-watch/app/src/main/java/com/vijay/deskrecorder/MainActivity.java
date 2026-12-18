package com.vijay.deskrecorder;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.pm.PackageManager;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;

import java.util.ArrayList;
import java.util.List;

public class MainActivity extends Activity {
    static final String EXTRA_TOGGLE = "toggle";
    private RecorderView view;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private boolean wasPaired = true;
    private final Runnable tick = new Runnable() {
        @Override public void run() {
            if (RecordService.recording) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            boolean p = Pairing.paired(MainActivity.this);
            if (p && !wasPaired && !RecordService.recording && Store.ready(MainActivity.this).length > 0) RecordService.send(MainActivity.this, RecordService.ACTION_SYNC);
            wasPaired = p;
            view.invalidate();
            handler.postDelayed(this, 33);
        }
    };

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        view = new RecorderView(this);
        setContentView(view);
        askPermissions();
        if (b == null) fromTile(getIntent()); // a re-created screen (e.g. on the charger) must not toggle again
    }

    @Override protected void onResume() {
        super.onResume();
        handler.post(tick);
        Pairing.start(this);
        // Try any recordings that were waiting for Wi-Fi.
        if (!RecordService.recording && Store.ready(this).length > 0) RecordService.send(this, RecordService.ACTION_SYNC);
    }

    @Override protected void onNewIntent(android.content.Intent i) { super.onNewIntent(i); fromTile(i); }

    /** Opened from the Tile: start (or stop) right away. */
    private void fromTile(android.content.Intent i) {
        if (i != null && i.getBooleanExtra(EXTRA_TOGGLE, false)) { i.removeExtra(EXTRA_TOGGLE); toggle(); }
    }

    @Override protected void onPause() { super.onPause(); handler.removeCallbacks(tick); }

    private void askPermissions() {
        List<String> need = new ArrayList<>();
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED)
            need.add(Manifest.permission.RECORD_AUDIO);
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
            need.add(Manifest.permission.POST_NOTIFICATIONS);
        if (!need.isEmpty()) requestPermissions(need.toArray(new String[0]), 1);
    }

    private long lastToggle = 0;

    void toggle() {
        long now = System.currentTimeMillis();
        if (now - lastToggle < 1500) return; // one tap, one toggle
        lastToggle = now;
        if (!Pairing.paired(this) && !RecordService.recording) { Pairing.start(this); return; }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            askPermissions();
            return;
        }
        buzz();
        RecordService.send(this, RecordService.recording ? RecordService.ACTION_STOP : RecordService.ACTION_START);
    }

    private void buzz() {
        Vibrator v = getSystemService(Vibrator.class);
        try { if (v != null) v.vibrate(VibrationEffect.createOneShot(40, VibrationEffect.DEFAULT_AMPLITUDE)); } catch (Exception ignored) { } // a buzz is never worth a crash
    }

    /** One screen: a big record button, a smooth minute ring and a timer. */
    static class RecorderView extends View {
        private static final int BG = 0xFF0B0C0F, RED = 0xFFFF4D4D, TRACK = 0xFF1E2128,
                TEXT = 0xFFF4F5F7, MUTED = 0xFF8A8F98;
        private final Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint ring = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint big = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint small = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final RectF rect = new RectF();
        private float press = 0f;

        RecorderView(Context c) {
            super(c);
            ring.setStyle(Paint.Style.STROKE);
            ring.setStrokeCap(Paint.Cap.ROUND);
            big.setColor(TEXT);
            big.setTextAlign(Paint.Align.CENTER);
            big.setTypeface(Typeface.create("sans-serif-light", Typeface.NORMAL));
            small.setColor(MUTED);
            small.setTextAlign(Paint.Align.CENTER);
            small.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        }

        @Override
        protected void onDraw(Canvas c) {
            float w = getWidth(), h = getHeight(), cx = w / 2f, cy = h / 2f, r = Math.min(w, h) / 2f;
            c.drawColor(BG);
            boolean rec = RecordService.recording;
            if (!rec && !Pairing.paired(getContext())) {
                small.setColor(MUTED); small.setTextSize(r * 0.095f);
                c.drawText("Connect to Inbox", cx, cy - r * 0.42f, small);
                String code = Pairing.code;
                if (code != null && code.length() == 6) {
                    big.setTextSize(r * 0.3f);
                    c.drawText(code.substring(0, 3) + " " + code.substring(3), cx, cy + r * 0.08f, big);
                    small.setTextSize(r * 0.078f);
                    c.drawText("Inbox › Today › Recordings", cx, cy + r * 0.36f, small);
                    c.drawText("type this code", cx, cy + r * 0.48f, small);
                } else {
                    small.setColor(TEXT); small.setTextSize(r * 0.1f);
                    c.drawText(Pairing.message.isEmpty() ? "Getting a code…" : Pairing.message, cx, cy + r * 0.05f, small);
                }
                return;
            }
            long elapsed = rec ? System.currentTimeMillis() - RecordService.startedAt : 0;

            // Ring around the edge: fills once per minute while recording.
            float stroke = r * 0.035f;
            ring.setStrokeWidth(stroke);
            rect.set(cx - r + stroke * 2, cy - r + stroke * 2, cx + r - stroke * 2, cy + r - stroke * 2);
            ring.setColor(TRACK);
            c.drawArc(rect, 0, 360, false, ring);
            if (rec) {
                ring.setColor(RED);
                c.drawArc(rect, -90, (elapsed % 60000) / 60000f * 360f, false, ring);
            }

            float scale = 1f - press * 0.06f;
            if (rec) {
                long s = elapsed / 1000;
                String t = s >= 3600 ? String.format("%d:%02d:%02d", s / 3600, (s / 60) % 60, s % 60)
                                     : String.format("%02d:%02d", s / 60, s % 60);
                big.setTextSize(r * 0.36f);
                c.drawText(t, cx, cy - r * 0.08f, big);
                // Stop button: soft red circle with a rounded square.
                float by = cy + r * 0.42f, br = r * 0.2f * scale;
                fill.setColor(0x33FF4D4D);
                c.drawCircle(cx, by, br, fill);
                fill.setColor(RED);
                float q = br * 0.42f;
                rect.set(cx - q, by - q, cx + q, by + q);
                c.drawRoundRect(rect, q * 0.3f, q * 0.3f, fill);
                // Gentle pulse dot under the timer.
                float pulse = (float) (0.5 + 0.5 * Math.sin(elapsed / 300.0));
                fill.setColor(RED);
                fill.setAlpha((int) (90 + 165 * pulse));
                c.drawCircle(cx, cy - r * 0.46f, r * 0.035f, fill);
                fill.setAlpha(255);
            } else {
                float br = r * 0.36f * scale;
                fill.setColor(0x26FF4D4D);
                c.drawCircle(cx, cy - r * 0.04f, br * 1.18f, fill);
                fill.setColor(RED);
                c.drawCircle(cx, cy - r * 0.04f, br, fill);
                small.setTextSize(r * 0.1f);
                small.setColor(TEXT);
                c.drawText("Tap to record", cx, cy + r * 0.52f, small);
            }
            String status = RecordService.status;
            if (status != null && !status.isEmpty()) {
                small.setTextSize(r * 0.085f);
                small.setColor(MUTED);
                c.drawText(status, cx, cy + r * (rec ? 0.78f : 0.68f), small);
            }
        }

        @Override
        public boolean onTouchEvent(MotionEvent e) {
            if (e.getAction() == MotionEvent.ACTION_DOWN) { press = 1f; return true; }
            if (e.getAction() == MotionEvent.ACTION_UP) {
                press = 0f;
                ((MainActivity) getContext()).toggle();
                return true;
            }
            if (e.getAction() == MotionEvent.ACTION_CANCEL) press = 0f;
            return true;
        }
    }
}
