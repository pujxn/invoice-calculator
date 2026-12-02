// Settings for the desktop app. Pure functions (no Electron) so they can be unit tested.
//
// The person never edits code: the first run writes a settings file in the app's data folder
// (settings.env, in the same KEY=value form as server/.env) with every option explained and
// switched off. Anything set in it, or in the real environment, reaches the server.
import path from 'node:path';

// The port the app prefers. A fixed one keeps the page's address (and so the theme the person
// chose in it) the same on every launch; if it is taken the app silently uses another.
export const PREFERRED_PORT = 4317;

export const SETTINGS_TEMPLATE = `# Ledgerly desktop settings. Lines starting with # are ignored.
# Remove the # at the start of a line to turn that setting on, then restart Ledgerly.

# Who can sign in as the superadmin (adds agents and sees every agent's list).
# Without this, the demo superadmin +91 99999 00000 is used and the sign-in code is shown
# in a pop-up window instead of being sent as a text message.
# SUPERADMIN_PHONES=+919876543210

# Read pictures with the AI (Claude) as well as the free reader on this computer.
# ANTHROPIC_API_KEY=sk-ant-...

# Send real text messages for sign-in (needs a Twilio account).
# SMS_PROVIDER=twilio
# TWILIO_ACCOUNT_SID=
# TWILIO_AUTH_TOKEN=
# TWILIO_FROM_NUMBER=

# Use a Ledgerly server that is already running somewhere else, instead of the one built into
# this app. The app then opens that address and nothing is started on this computer.
# LEDGERLY_SERVER_URL=https://ledgerly.example.com
`;

// Reads the text of a settings file into { KEY: 'value' }. Lines starting with # are ignored, a
// value may be in quotes, and an unquoted value ends at a space followed by #. (Written by hand
// rather than with node:util parseEnv, which older Node versions read comment lines wrongly.)
export function parseSettings(text) {
  const settings = {};
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    let [, key, value] = match;
    const quote = /^(["'])(.*?)\1/.exec(value);
    value = quote ? quote[2] : value.replace(/\s+#.*$/, '').trim();
    settings[key] = value;
  }
  return settings;
}

// Checks LEDGERLY_SERVER_URL. Returns { url } (no trailing slash), { url: '' } when it is not set,
// or { error } with a plain message when it is set to something that cannot be used.
export function resolveServerUrl(raw) {
  const value = String(raw ?? '').trim();
  if (!value) return { url: '' };
  let url;
  try {
    url = new URL(value);
  } catch {
    return { error: `LEDGERLY_SERVER_URL is not a web address: ${value}` };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return {
      error: `LEDGERLY_SERVER_URL must start with http:// or https://, not ${url.protocol}`,
    };
  }
  if (url.search || url.hash) return { error: 'LEDGERLY_SERVER_URL must not contain ? or #.' };
  return { url: value.replace(/\/+$/, '') };
}

// The environment the built-in server is started with. From weakest to strongest: the app's own
// defaults, the settings file, the real environment. The folders and the web app are always ours.
export function buildServerEnv({ dataDir, webDir, settings = {}, env = {} }) {
  return {
    SMS_PROVIDER: 'console',
    VISION_PROVIDER: 'ocr',
    ...settings,
    ...pickKnown(env),
    AGENTS_FILE: path.join(dataDir, 'data', 'agents.json'),
    HISTORY_FILE: path.join(dataDir, 'data', 'history.json'),
    UPLOAD_DIR: path.join(dataDir, 'uploads'),
    STATIC_DIR: webDir,
  };
}

// Only these real environment variables are passed on, so the machine's other variables (a stray
// PORT, NODE_ENV=production, a proxy setting) cannot change how the app behaves.
const FROM_ENVIRONMENT = [
  'SUPERADMIN_PHONES',
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_MODEL',
  'SMS_PROVIDER',
  'TWILIO_ACCOUNT_SID',
  'TWILIO_AUTH_TOKEN',
  'TWILIO_FROM_NUMBER',
  'VISION_PROVIDER',
  'AUTH_SECRET',
  'OCR_TIMEOUT_SECONDS',
  'UPLOAD_MAX_MB',
];
function pickKnown(env) {
  return Object.fromEntries(
    FROM_ENVIRONMENT.filter((key) => env[key] !== undefined && env[key] !== '').map((key) => [
      key,
      env[key],
    ]),
  );
}

// Finds the six-digit sign-in code in the text message the server "sends".
export function codeFromMessage(body) {
  return /\b(\d{6})\b/.exec(String(body ?? ''))?.[1] ?? null;
}
