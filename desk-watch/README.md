# Desk Recorder (Galaxy Watch)

A Wear OS app for the Galaxy Watch on your desk: one big red button. Tap to record, tap to stop.
Recordings go to the Inbox assistant on your server (`assistant/server/src/desk.mjs`): Sarvam turns English, Tamil
or mixed speech into English with speakers, Claude writes a summary, and what you have to do lands on Today.
The summaries are on **Inbox › Today › Recordings**.

- The watch never signs in. The first time it shows a 6-digit code: type it in Inbox › Recordings. The watch then
  gets its own key that can only upload. Remove it there to disconnect it.
- Recordings stay on the watch until the server has them, so a recording made without Wi-Fi is sent later.
- Tile: swipe to "Desk Recorder" and tap the red button to start or stop (RecordTile, androidx.wear.tiles).
- Plain Java, so it builds with only the Android SDK: `gradle assembleDebug` (needs `local.properties`
  with `sdk.dir=`). Another server: `gradle assembleDebug -PserverUrl=https://<your domain>/assistant/api`.
