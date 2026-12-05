// Gathers everything the Windows app needs into desktop/stage/, laid out exactly like the
// repository (desktop/src, server/src, client/dist) plus a node_modules with only what the
// server needs. electron-builder then packs that folder into the installer.
//
// Run after `npm run build` (npm run desktop:dist does both). It installs packages, so run it on
// the system the installer is for: the Windows build installs the Windows version of `sharp`.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const stage = `${root}/desktop/stage`;
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

if (!existsSync(`${root}/client/dist/index.html`)) {
  console.error('The web app is not built yet. Run: npm run build');
  process.exit(1);
}

rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });

// Copies a folder, leaving out tests and anything that is not needed to run (judged from the
// path inside the folder, so where the repository lives does not matter).
const copy = (from, to) =>
  cpSync(`${root}/${from}`, `${stage}/${to}`, {
    recursive: true,
    filter: (src) =>
      !/(^|[\\/])(node_modules|test|bench|\.DS_Store)([\\/]|$)/.test(
        relative(`${root}/${from}`, src),
      ),
  });
copy('desktop/src', 'desktop/src');
copy('desktop/build', 'desktop/build');
copy('server/src', 'server/src');
copy('client/dist', 'client/dist');
copy('shared', 'packages/money');

const desktop = readJson(`${root}/desktop/package.json`);
const server = readJson(`${root}/server/package.json`);
const serverDeps = { ...server.dependencies };
delete serverDeps['@ledgerly/money']; // the shared package is copied in below

writeFileSync(
  `${stage}/package.json`,
  JSON.stringify(
    {
      name: 'ledgerly',
      productName: 'Ledgerly',
      version: desktop.version,
      description: 'Ledgerly: work out the final amount of invoices',
      author: 'Ledgerly',
      type: 'module',
      main: 'desktop/src/main.js',
      dependencies: { ...serverDeps, '@ledgerly/money': 'file:./packages/money' },
    },
    null,
    2,
  ) + '\n',
);

console.log('Installing the server packages for the app...');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const res = spawnSync(
  npm,
  ['install', '--omit=dev', '--install-links', '--no-audit', '--no-fund', '--no-package-lock'],
  { cwd: stage, stdio: 'inherit', shell: process.platform === 'win32' },
);
if (res.status !== 0) {
  console.error('npm install failed in desktop/stage.');
  process.exit(res.status || 1);
}
rmSync(`${stage}/packages`, { recursive: true, force: true });
console.log(`Staged the app in ${stage}`);
