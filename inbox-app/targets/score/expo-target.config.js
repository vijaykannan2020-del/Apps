// Live cricket score on the Lock Screen and in the Dynamic Island. Built by @bacons/apple-targets at prebuild.
// Own App ID com.vijaykannan.myinbox.score + App Store profile (scripts/ios-credentials.py). Updated by pushes from your server.
/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = () => ({
  type: 'widget',
  name: 'score',
  displayName: 'Inbox Score',
  bundleIdentifier: '.score',
  deploymentTarget: '18.0',
  frameworks: ['SwiftUI', 'WidgetKit', 'ActivityKit'],
});
