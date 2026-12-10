// Live Activity for background dictation (Dynamic Island + Lock Screen). Built by @bacons/apple-targets at prebuild.
// Own App ID com.vijaykannan.sayit.recording + App Store profile (scripts/ios-credentials.py).
/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = () => ({
  type: 'widget',
  name: 'recording',
  displayName: 'SayIt',
  bundleIdentifier: '.recording',
  deploymentTarget: '18.0',
  frameworks: ['SwiftUI', 'WidgetKit', 'ActivityKit', 'AppIntents'],
});
