Pod::Spec.new do |s|
  s.name           = 'InboxReply'
  s.version        = '1.0.0'
  s.summary        = 'Reply and Mark as read from an Inbox notification'
  s.description    = 'Sends the reply typed on a notification straight to your server, without opening Inbox'
  s.author         = 'Inbox'
  s.homepage       = 'https://github.com/vijaykannan2020-del/Apps'
  s.license        = { :type => 'MIT' }
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.dependency 'ExpoNotifications'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.{h,m,mm,swift}'
end
