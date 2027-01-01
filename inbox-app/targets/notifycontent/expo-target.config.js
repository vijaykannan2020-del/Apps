// WhatsApp-style quick reply: press and hold (or pull down) a message notification and the chat's latest messages show
// with the keyboard already open. Built by @bacons/apple-targets at prebuild.
// Own App ID com.vijaykannan.myinbox.notifycontent + App Store profile (scripts/ios-credentials.py).
// Reads your sign-in from the shared keychain group the main app writes (modules/inbox-reply).
/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = () => ({
  type: 'notification-content',
  name: 'notifycontent',
  displayName: 'Inbox Reply',
  bundleIdentifier: '.notifycontent',
  deploymentTarget: '18.0',
  frameworks: ['UIKit', 'UserNotifications', 'UserNotificationsUI', 'Security'],
  entitlements: { 'keychain-access-groups': ['95A592GEVD.com.vijaykannan.myinbox.shared'] },
});
