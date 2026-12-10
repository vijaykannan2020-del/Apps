# SayIt (iPhone app)

Handy-style speech-to-text for iPhone. Trigger it from anywhere, talk, and the text is copied
to the clipboard, ready to paste in any app.

- Speech-to-text: NVIDIA **Parakeet TDT v2** (English) running on the iPhone's Neural Engine through
  [FluidAudio](https://github.com/FluidInference/FluidAudio) (pinned to `v0.18.6` in `plugins/withSayItNative.js`).
  No server, no API key. The model (about 450 MB) downloads on first launch.
- Language (Settings, like Handy): **English** uses Parakeet; **Tamil** and **Auto-detect** use Whisper large-v3
  (WhisperKit, `openai_whisper-large-v3-v20240930_turbo_632MB`, downloaded once). WhisperKit comes in as a Swift
  package through React Native's `spm_dependency` in the module's podspec.
- Trigger: the **Dictate with SayIt** shortcut (`plugins/DictateIntent.swift`, an `AudioRecordingIntent`, iOS 18+).
  Put it on Back Tap (via a shortcut in the Shortcuts app), the Action Button or Siri. It does **not** open the app:
  it records in the background while a Live Activity (`targets/recording`) shows in the Dynamic Island.
  Run it again, tap Stop on the Live Activity, or just pause, and the text is copied.
- Flow: trigger → red pill in the Dynamic Island → speak → pause → "Copied" → paste in the app you're in.
  Background dictations show up in the app's history next time it opens.

## Code

| Path | What it does |
|---|---|
| `src/App.tsx` | The whole UI: mic button, timer, waveform, history, settings |
| `modules/sayit-engine/ios/SayItEngineModule.swift` | Native module: mic recording (16 kHz WAV), Parakeet transcription, shortcut events |
| `targets/recording/` | Live Activity extension (Dynamic Island / Lock Screen), built by `@bacons/apple-targets`; `_shared/` is linked into the app too |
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
