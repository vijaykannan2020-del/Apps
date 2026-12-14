Pod::Spec.new do |s|
  s.name           = 'VJEngine'
  s.version        = '1.0.0'
  s.summary        = 'Ears, voice and eyes for VJ: wake word + speech-to-text, spoken replies, glasses camera (Meta DAT)'
  s.author         = 'Vijay'
  s.homepage       = 'https://github.com/vijaykannan2020-del/Apps'
  s.license        = 'MIT'
  s.platforms      = { :ios => '18.0' }
  s.source         = { :git => '' }
  s.static_framework = true
  s.swift_version  = '5.9'
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'AVFoundation', 'Speech'
  # Meta Wearables Device Access Toolkit (glasses camera): ready-made dynamic frameworks, downloaded into
  # Frameworks/ by plugins/withMetaDAT.js before pod install. vendored_frameworks makes CocoaPods copy them
  # into the app (the Swift-package route linked them but left them out of the app: crash at launch, build 3).
  s.vendored_frameworks = 'Frameworks/MWDATCore.xcframework', 'Frameworks/MWDATCamera.xcframework'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files   = '*.swift'
end
