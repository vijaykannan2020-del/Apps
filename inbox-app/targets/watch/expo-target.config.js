// Inbox on Apple Watch: Today (just today), Record (Action button / Siri) and Chats. Built by @bacons/apple-targets.
// Own App ID com.vijaykannan.myinbox.watchkitapp + App Store profile (scripts/ios-credentials.py). Installs with Inbox.
/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = () => ({
  type: 'watch',
  name: 'watch',
  displayName: 'Inbox',
  bundleIdentifier: '.watchkitapp',
  deploymentTarget: '10.0',
  icon: '../../assets/icon.png',
  frameworks: ['SwiftUI', 'AVFoundation', 'WatchConnectivity', 'AppIntents'],
});
