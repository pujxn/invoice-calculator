// Runs or packages the Ledgerly desktop app.
//
//   node scripts/desktop.mjs run    build the web app and open the app in a window (npm run desktop)
//   node scripts/desktop.mjs dist   build the Windows installer into dist-desktop/ (npm run desktop:dist)
import { spawnSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nodeProblem } from './desktop-lib.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function run(command, args) {
  const res = spawnSync(command, args, {
    cwd: root,
    stdio: 'inherit',
    // npm and npx are .cmd files on Windows and only start through a shell; node does not need one
    // (and a shell would break its path when it has a space in it, like C:\\Program Files).
    shell: process.platform === 'win32' && /\.cmd$/.test(command),
  });
  if (res.status !== 0) {
    console.error(`\nStopped: "${[command, ...args].join(' ')}" did not finish.`);
    process.exit(res.status || 1);
  }
}

const problem = nodeProblem();
if (problem) {
  console.error(problem);
  process.exit(1);
}

const command = process.argv[2];
if (command === 'run') {
  run(npm, ['run', 'build']);
  run(npx, ['electron', 'desktop']);
} else if (command === 'dist') {
  run(npm, ['run', 'build']);
  run(process.execPath, ['scripts/desktop-stage.mjs']);
  run(npx, [
    'electron-builder',
    '--projectDir',
    'desktop',
    '--config',
    'electron-builder.yml',
    '--win',
    'nsis',
    '--x64',
    '--publish',
    'never',
  ]);
  console.log('\nDone. The installer is in the dist-desktop folder: Ledgerly-Setup-<version>.exe');
} else {
  console.error('Use: run or dist.');
  process.exit(1);
}
