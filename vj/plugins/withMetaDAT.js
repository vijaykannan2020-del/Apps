// Meta Wearables Device Access Toolkit (glasses camera) is shipped by Meta as ready-made frameworks.
// They must be copied INTO the app, or it closes the moment it opens ("Library not loaded: MWDATCamera",
// build 3). Adding the Swift package to the module's pod linked them but did not copy them in, so instead:
// download the two frameworks for the pinned version here (before `pod install`), and let CocoaPods
// embed them through `vendored_frameworks` in modules/vj-engine/ios/VJEngine.podspec.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { withDangerousMod } = require('expo/config-plugins');

const VERSION = '1.1.1';
const REPO = 'https://github.com/facebook/meta-wearables-dat-ios';
const NAMES = ['MWDATCore.xcframework', 'MWDATCamera.xcframework'];

module.exports = (config) => withDangerousMod(config, ['ios', async (cfg) => {
  const dest = path.join(cfg.modRequest.projectRoot, 'modules', 'vj-engine', 'ios', 'Frameworks');
  const stamp = path.join(dest, 'VERSION');
  if (fs.existsSync(stamp) && fs.readFileSync(stamp, 'utf8').trim() === VERSION && NAMES.every(n => fs.existsSync(path.join(dest, n)))) return cfg;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mwdat-'));
  execFileSync('git', ['clone', '--depth', '1', '--branch', VERSION, REPO, tmp], { stdio: 'inherit' });
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  for (const n of NAMES) {
    const from = path.join(tmp, n);
    if (!fs.existsSync(from)) throw new Error(`withMetaDAT: ${n} is not in ${REPO} at ${VERSION}`);
    fs.cpSync(from, path.join(dest, n), { recursive: true, verbatimSymlinks: true });
  }
  fs.writeFileSync(stamp, VERSION + '\n');
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`withMetaDAT: Meta DAT ${VERSION} frameworks ready in ${path.relative(cfg.modRequest.projectRoot, dest)}`);
  return cfg;
}]);
