package com.vijay.deskrecorder;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/** The watch never signs in. It shows a code; you type it in Inbox (Recordings); then it gets its own upload-only key. */
final class Pairing {
    static volatile String code = "";      // shown on screen while pairing
    static volatile String message = "";
    private static volatile String pair = "";
    private static volatile boolean running = false;

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("desk", Context.MODE_PRIVATE); }
    static String key(Context c) { return prefs(c).getString("key", ""); }
    static boolean paired(Context c) { return !key(c).isEmpty(); }
    static void forget(Context c) { prefs(c).edit().remove("key").apply(); code = ""; pair = ""; }

    /** Get a code, then wait for it to be typed in Inbox. Runs until paired or the code expires (then starts over). */
    static void start(Context c) {
        if (running || paired(c)) return;
        running = true;
        final Context app = c.getApplicationContext();
        new Thread(() -> {
            try {
                while (!paired(app)) {
                    if (pair.isEmpty()) {
                        message = "Getting a code…";
                        JSONObject j = call("POST", "/desk/pair");
                        if (j == null) { message = "No internet. Trying again…"; Thread.sleep(5000); continue; }
                        pair = j.optString("pair"); code = j.optString("code"); message = "";
                    }
                    Thread.sleep(3000);
                    JSONObject s = call("GET", "/desk/pair?pair=" + pair);
                    if (s == null) continue;
                    if (s.has("key")) { prefs(app).edit().putString("key", s.optString("key")).apply(); code = ""; pair = ""; message = "Connected ✓"; }
                    else if (!s.optBoolean("waiting")) { pair = ""; code = ""; } // expired: new code
                }
            } catch (InterruptedException ignored) {
            } finally { running = false; }
        }).start();
    }

    /** null = no connection; an error answer from the server counts as an expired code. */
    private static JSONObject call(String method, String path) {
        HttpURLConnection con = null;
        try {
            con = (HttpURLConnection) new URL(BuildConfig.SERVER_URL + path).openConnection();
            con.setRequestMethod(method);
            con.setConnectTimeout(10000);
            con.setReadTimeout(15000);
            if ("POST".equals(method)) { con.setDoOutput(true); con.setFixedLengthStreamingMode(0); con.getOutputStream().close(); }
            int code = con.getResponseCode();
            InputStream in = code < 400 ? con.getInputStream() : con.getErrorStream();
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            if (in != null) { byte[] buf = new byte[4096]; int n; while ((n = in.read(buf)) > 0) b.write(buf, 0, n); in.close(); }
            if (code >= 500) return null;
            return code < 400 ? new JSONObject(b.toString("UTF-8")) : new JSONObject();
        } catch (Exception e) {
            return null;
        } finally {
            if (con != null) con.disconnect();
        }
    }
}
