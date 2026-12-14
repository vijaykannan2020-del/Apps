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
  # Meta Wearables Device Access Toolkit (glasses camera). Swift Package only, binary frameworks.
  spm_dependency(s,
    url: 'https://github.com/facebook/meta-wearables-dat-ios',
    requirement: { kind: 'exactVersion', version: '1.1.1' },
    products: ['MWDATCore', 'MWDATCamera'])
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files   = '**/*.swift'
end
