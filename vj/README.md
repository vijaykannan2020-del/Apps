# San (iPhone app; App Store name Santy; folder and bundle ID are still `vj`)

"Hey Sangu" (or "Sangu", "Hey VJ", "VJ", "Hey Claude") through Ray-Ban Meta glasses. The glasses are the mic and the speakers (Bluetooth); the iPhone
does the listening; Claude Code on the Forge server (`forge/server`) is the brain.

Flow: say **Hey Sangu** → speak → pause → the words go to the chosen Forge chat → the answer is read aloud →
one follow-up sentence is taken without the wake phrase. Say **stop** to cancel. Tapping the circle also listens.

- Ears: Apple speech recognition on the iPhone (`modules/vj-engine/ios/VJEngineModule.swift`). Nothing leaves
  the phone until the wake phrase is heard. The app must have been started once; it keeps listening in the
  background (audio background mode).
- Brain: the existing Forge API (`/login`, `/sessions`, `/sessions/<id>/message`, `/events`). No server change.
  Requests run in Agent mode with Auto-send off, so code changes stay on the chat's branch until sent from Forge.
- Voice: the iPhone's own voice (AVSpeechSynthesizer).
- Eyes: when the request sounds like "look at this" (`wantsEyes` in `src/logic.ts`), the app takes one photo with the
  glasses camera and sends it with the words. Meta Wearables Device Access Toolkit 1.1.1 (Swift package, in the
  module's podspec); code in `modules/vj-engine/ios/Eyes.swift`. Each look opens a session, takes the photo and
  closes it again. First use: turn on Developer Mode in the Meta AI app, then tap **Connect glasses camera** in VJ.
  Developer Mode needs no Meta app ID; for release without it, fill `MWDAT.MetaAppID` and `ClientToken` in `app.json`
  from the Wearables Developer Center.
- "Hey Meta, start VJ" (Meta's experimental voice launch) makes VJ take your next sentence, if Meta allows it
  for this app. Otherwise it does nothing.
- Reference for the glasses part: Meta's CameraAccess sample, and VisionClaude (MIT) for the overall idea.

| Path | What it does |
|---|---|
| `src/App.tsx` | Sign-in, the listening screen, project picker |
| `src/logic.ts` | Wake phrases, the note added to each spoken request, reply clean-up for speech |
| `modules/vj-engine/` | Native ears and voice (`VJEngineModule.swift`) and eyes (`Eyes.swift`) |
| `scripts/ios-credentials.py` | Signing on GitHub without a Mac (same as SayIt) |

Build → TestFlight: change `ios-build.txt` (workflow **VJ iPhone build**). Upload needs VJ to exist in
App Store Connect with bundle ID `com.vijaykannan.vj`. Changes in `src/` go over the air (**VJ app update**).

Not yet run on a real iPhone or with the glasses.
