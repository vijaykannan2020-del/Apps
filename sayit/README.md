# SayIt (iPhone app)

Handy-style speech-to-text for iPhone. Trigger it from anywhere, talk, and the text is copied
to the clipboard, ready to paste in any app.

- Speech-to-text: NVIDIA **Parakeet TDT v2** (English) running on the iPhone's Neural Engine through
  [FluidAudio](https://github.com/FluidInference/FluidAudio) (pinned to `v0.18.6` in `plugins/withSayItNative.js`).
  No server, no API key. The model (about 450 MB) downloads on first launch.
- Trigger: the **Dictate with SayIt** shortcut (App Intent in `plugins/DictateIntent.swift`). Put it on Back Tap,
  the Action Button, Control Center or Siri. Run it once to start, and again to stop (it also stops by itself on a pause).
  The link `sayit://dictate` does the same thing.
- Flow: trigger → SayIt opens already listening → speak → pause → text copied (haptic) → tap ◀ top-left → paste.

## Code

| Path | What it does |
|---|---|
| `src/App.tsx` | The whole UI: mic button, timer, waveform, history, settings |
| `modules/sayit-engine/ios/SayItEngineModule.swift` | Native module: mic recording (16 kHz WAV), Parakeet transcription, shortcut events |
| `plugins/withSayItNative.js` | Adds FluidAudio to the Podfile and the App Intent to the app target |
| `scripts/ios-credentials.py` | Signing on GitHub without a Mac (same as Sideline TV) |

## Build → TestFlight

Change `ios-build.txt` (or run the **SayIt iPhone build** workflow). It builds on GitHub's Mac with the shared Apple
secrets. TestFlight upload needs SayIt to exist in App Store Connect with bundle ID `com.vijaykannan.sayit`;
the workflow finds its Apple ID by itself.

iPhone only for now (`platforms: ["ios"]`). An Android version would need its own speech engine (for example sherpa-onnx).

## Over-the-air updates

Changes in `sayit/src/` go straight to the installed app (workflow **SayIt app update**), no new TestFlight
build needed. The app picks them up the next time it's opened (close and reopen it). Native changes (Swift,
plugins, new packages) still need a TestFlight build; raise `runtimeVersion` in `app.json` when you make one.
