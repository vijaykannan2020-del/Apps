// 1) Pins FluidAudio (Parakeet speech-to-text) to a release tag from GitHub — CocoaPods trunk only has an old version.
// 2) Adds the "Dictate with SayIt" App Intent (DictateIntent.swift) to the iPhone app target.
const fs = require('fs');
const path = require('path');
const { withDangerousMod, withXcodeProject, IOSConfig } = require('expo/config-plugins');

const FLUID = "  pod 'FluidAudio', :git => 'https://github.com/FluidInference/FluidAudio.git', :tag => 'v0.18.6'";

function withFluidAudioPod(config) {
  return withDangerousMod(config, ['ios', async (cfg) => {
    const podfile = path.join(cfg.modRequest.platformProjectRoot, 'Podfile');
    let src = fs.readFileSync(podfile, 'utf8');
    if (!src.includes("pod 'FluidAudio'")) {
      src = src.replace(/^(\s*use_expo_modules!.*)$/m, `$1\n${FLUID}`);
      if (!src.includes("pod 'FluidAudio'")) throw new Error('withSayItNative: could not find use_expo_modules! in Podfile');
      fs.writeFileSync(podfile, src);
    }
    return cfg;
  }]);
}

function withDictateIntent(config) {
  config = withDangerousMod(config, ['ios', async (cfg) => {
    const name = IOSConfig.XcodeUtils.getProjectName(cfg.modRequest.projectRoot);
    const dest = path.join(cfg.modRequest.platformProjectRoot, name, 'DictateIntent.swift');
    fs.copyFileSync(path.join(cfg.modRequest.projectRoot, 'plugins', 'DictateIntent.swift'), dest);
    return cfg;
  }]);
  return withXcodeProject(config, (cfg) => {
    const name = IOSConfig.XcodeUtils.getProjectName(cfg.modRequest.projectRoot);
    const filepath = `${name}/DictateIntent.swift`;
    if (!cfg.modResults.hasFile(filepath)) {
      IOSConfig.XcodeUtils.addBuildSourceFileToGroup({ filepath, groupName: name, project: cfg.modResults });
    }
    return cfg;
  });
}

module.exports = (config) => withDictateIntent(withFluidAudioPod(config));
