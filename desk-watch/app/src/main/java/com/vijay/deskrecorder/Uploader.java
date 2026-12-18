package com.vijay.deskrecorder;

import android.content.Context;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/** Sends each finished recording to the server; a file is deleted only after the server confirms. */
final class Uploader {
    private static final Object LOCK = new Object();

    static void uploadAll(Context c) {
        synchronized (LOCK) {
            File[] files = Store.ready(c);
            if (files.length == 0) return;
            if (!Pairing.paired(c)) { RecordService.status = files.length + " waiting · connect in Inbox"; return; }
            int left = files.length;
            for (File f : files) {
                RecordService.status = "Uploading " + left + "…";
                int r = upload(f, Pairing.key(c));
                if (r == 200) { f.delete(); left--; }
                else if (r == 401) { Pairing.forget(c); RecordService.status = "Connect again in Inbox"; return; }
                else if (r == 400) { f.delete(); left--; } // empty recording: nothing to keep
                else { RecordService.status = left + " waiting for Wi-Fi"; return; }
            }
            RecordService.status = "Sent ✓";
        }
    }

    private static int upload(File f, String key) {
        HttpURLConnection con = null;
        try {
            // Name format: rec_<startMillis>_<durationMillis>.m4a
            String[] parts = f.getName().replace(".m4a", "").split("_");
            String started = parts.length > 1 ? parts[1] : "0";
            String duration = parts.length > 2 ? parts[2] : "0";
            con = (HttpURLConnection) new URL(BuildConfig.SERVER_URL + "/desk/upload").openConnection();
            con.setRequestMethod("POST");
            con.setDoOutput(true);
            con.setConnectTimeout(15000);
            con.setReadTimeout(60000);
            con.setFixedLengthStreamingMode(f.length());
            con.setRequestProperty("Content-Type", "audio/mp4");
            con.setRequestProperty("Authorization", "Bearer " + key);
            con.setRequestProperty("X-Started-At", started);
            con.setRequestProperty("X-Duration-Ms", duration);
                        try (InputStream in = new FileInputStream(f); OutputStream out = con.getOutputStream()) {
                byte[] buf = new byte[16384];
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            }
            int code = con.getResponseCode();
            return code >= 200 && code < 300 ? 200 : code;
        } catch (Exception e) {
            return 0;
        } finally {
            if (con != null) con.disconnect();
        }
    }
}
