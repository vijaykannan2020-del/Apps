// Record button for Apple Watch: a control (Action button on Ultra, Control Center, Smart Stack) and a watch-face button.
// Lives inside the watch app. Own App ID com.vijaykannan.myinbox.watchkitapp.control (scripts/ios-credentials.py).
/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = () => ({
  type: 'watch-widget',
  name: 'watchcontrol',
  displayName: 'Inbox Record',
  bundleIdentifier: 'com.vijaykannan.myinbox.watchkitapp.control',
  deploymentTarget: '26.0',
  frameworks: ['SwiftUI', 'WidgetKit', 'AppIntents'],
});
