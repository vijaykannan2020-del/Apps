Pod::Spec.new do |s|
  s.name           = 'SayItEngine'
  s.version        = '1.0.0'
  s.summary        = 'On-device speech-to-text (Parakeet via FluidAudio + Whisper via WhisperKit) for SayIt'
  s.author         = 'Vijay'
  s.homepage       = 'https://github.com/vijaykannan2020-del/Apps'
  s.license        = 'MIT'
  s.platforms      = { :ios => '18.0' }
  s.source         = { :git => '' }
  s.static_framework = true
  s.swift_version  = '5.9'
  s.dependency 'ExpoModulesCore'
  s.dependency 'FluidAudio'   # pinned to a git tag in the Podfile by plugins/withFluidAudio.js
  # Whisper (Tamil + other languages), Swift Package only — added through React Native's SPM helper.
  spm_dependency(s,
    url: 'https://github.com/argmaxinc/WhisperKit.git',
    requirement: { kind: 'exactVersion', version: '1.1.1' },
    products: ['WhisperKit'])
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files   = '**/*.swift'
end
