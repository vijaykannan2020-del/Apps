package com.vijay.deskrecorder;

import android.content.Context;
import androidx.annotation.NonNull;
import androidx.concurrent.futures.CallbackToFutureAdapter;
import androidx.wear.protolayout.ActionBuilders;
import androidx.wear.protolayout.ColorBuilders;
import androidx.wear.protolayout.DimensionBuilders;
import androidx.wear.protolayout.LayoutElementBuilders;
import androidx.wear.protolayout.ModifiersBuilders;
import androidx.wear.protolayout.ResourceBuilders;
import androidx.wear.protolayout.TimelineBuilders;
import androidx.wear.tiles.RequestBuilders;
import androidx.wear.tiles.TileBuilders;
import androidx.wear.tiles.TileService;
import com.google.common.util.concurrent.ListenableFuture;

/** The Tile: one big red button. Tap it and Desk Recorder opens already recording (or stops, while it records). */
public class RecordTile extends TileService {
    private static final String RES = "1";

    static void refresh(Context c) {
        try { TileService.getUpdater(c).requestUpdate(RecordTile.class); } catch (Exception ignored) { }
    }

    @NonNull @Override
    protected ListenableFuture<TileBuilders.Tile> onTileRequest(@NonNull RequestBuilders.TileRequest req) {
        boolean rec = RecordService.recording;
        ActionBuilders.LaunchAction open = new ActionBuilders.LaunchAction.Builder()
                .setAndroidActivity(new ActionBuilders.AndroidActivity.Builder()
                        .setPackageName(getPackageName())
                        .setClassName(MainActivity.class.getName())
                        .addKeyToExtraMapping(MainActivity.EXTRA_TOGGLE, new ActionBuilders.AndroidBooleanExtra.Builder().setValue(true).build())
                        .build())
                .build();
        ModifiersBuilders.Clickable click = new ModifiersBuilders.Clickable.Builder().setId("toggle").setOnClick(open).build();

        float size = 96;
        LayoutElementBuilders.LayoutElement inner = rec
                ? new LayoutElementBuilders.Box.Builder() // rounded square = stop
                    .setWidth(DimensionBuilders.dp(34)).setHeight(DimensionBuilders.dp(34))
                    .setModifiers(new ModifiersBuilders.Modifiers.Builder().setBackground(new ModifiersBuilders.Background.Builder()
                        .setColor(ColorBuilders.argb(0xFFFF4D4D)).setCorner(new ModifiersBuilders.Corner.Builder().setRadius(DimensionBuilders.dp(8)).build()).build()).build())
                    .build()
                : new LayoutElementBuilders.Box.Builder().build();
        LayoutElementBuilders.Box button = new LayoutElementBuilders.Box.Builder()
                .setWidth(DimensionBuilders.dp(size)).setHeight(DimensionBuilders.dp(size))
                .setHorizontalAlignment(LayoutElementBuilders.HORIZONTAL_ALIGN_CENTER)
                .setVerticalAlignment(LayoutElementBuilders.VERTICAL_ALIGN_CENTER)
                .setModifiers(new ModifiersBuilders.Modifiers.Builder()
                        .setClickable(click)
                        .setSemantics(new ModifiersBuilders.Semantics.Builder().setContentDescription(rec ? "Stop recording" : "Start recording").build())
                        .setBackground(new ModifiersBuilders.Background.Builder()
                                .setColor(ColorBuilders.argb(rec ? 0x40FF4D4D : 0xFFFF4D4D))
                                .setCorner(new ModifiersBuilders.Corner.Builder().setRadius(DimensionBuilders.dp(size / 2)).build()).build())
                        .build())
                .addContent(inner)
                .build();
        LayoutElementBuilders.Text label = new LayoutElementBuilders.Text.Builder()
                .setText(rec ? "Recording · tap to stop" : "Desk Recorder")
                .setFontStyle(new LayoutElementBuilders.FontStyle.Builder().setSize(DimensionBuilders.sp(14)).setColor(ColorBuilders.argb(rec ? 0xFFFF4D4D : 0xFFF4F5F7)).build())
                .build();
        LayoutElementBuilders.Column col = new LayoutElementBuilders.Column.Builder()
                .setHorizontalAlignment(LayoutElementBuilders.HORIZONTAL_ALIGN_CENTER)
                .addContent(button)
                .addContent(new LayoutElementBuilders.Spacer.Builder().setHeight(DimensionBuilders.dp(12)).build())
                .addContent(label)
                .build();
        LayoutElementBuilders.Box root = new LayoutElementBuilders.Box.Builder()
                .setWidth(DimensionBuilders.expand()).setHeight(DimensionBuilders.expand())
                .setHorizontalAlignment(LayoutElementBuilders.HORIZONTAL_ALIGN_CENTER)
                .setVerticalAlignment(LayoutElementBuilders.VERTICAL_ALIGN_CENTER)
                .addContent(col).build();

        TileBuilders.Tile tile = new TileBuilders.Tile.Builder()
                .setResourcesVersion(RES)
                .setFreshnessIntervalMillis(rec ? 60_000 : 0)
                .setTileTimeline(new TimelineBuilders.Timeline.Builder()
                        .addTimelineEntry(new TimelineBuilders.TimelineEntry.Builder()
                                .setLayout(new LayoutElementBuilders.Layout.Builder().setRoot(root).build()).build()).build())
                .build();
        return CallbackToFutureAdapter.getFuture(c -> c.set(tile));
    }

    @NonNull @Override
    protected ListenableFuture<ResourceBuilders.Resources> onTileResourcesRequest(@NonNull RequestBuilders.ResourcesRequest req) {
        ResourceBuilders.Resources r = new ResourceBuilders.Resources.Builder().setVersion(RES).build();
        return CallbackToFutureAdapter.getFuture(c -> c.set(r));
    }
}
