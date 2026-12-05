// Small helpers for scripts/desktop.mjs, kept apart so they can be tested.

// The desktop app's tools (Electron's downloader) need a newer Node than the rest of the project.
export const MIN_NODE = [22, 12];

export function nodeProblem(version = process.versions.node) {
  const [major, minor] = version.split('.').map(Number);
  const [wantMajor, wantMinor] = MIN_NODE;
  if (major > wantMajor || (major === wantMajor && minor >= wantMinor)) return null;
  return (
    `The Windows app needs Node.js ${wantMajor}.${wantMinor} or newer, and this is Node ${version}.\n` +
    'Install the "LTS" version from https://nodejs.org, open a NEW terminal, check with: node -v\n' +
    'then run npm install again.'
  );
}
