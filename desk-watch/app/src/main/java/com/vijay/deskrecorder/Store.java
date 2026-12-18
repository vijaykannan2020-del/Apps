package com.vijay.deskrecorder;

import android.content.Context;
import java.io.File;

final class Store {
    static File pendingDir(Context c) {
        File d = new File(c.getFilesDir(), "pending");
        if (!d.exists()) d.mkdirs();
        return d;
    }

    /** Finished recordings still waiting to upload. */
    static File[] ready(Context c) {
        File[] f = pendingDir(c).listFiles((dir, name) -> name.endsWith(".m4a"));
        return f == null ? new File[0] : f;
    }
}
