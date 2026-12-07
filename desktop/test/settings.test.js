import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {
  buildServerEnv,
  codeFromMessage,
  parseSettings,
  resolveServerUrl,
  SETTINGS_TEMPLATE,
} from '../src/settings.js';

test('the settings template switches every option off, so the first run changes nothing', () => {
  assert.deepEqual(parseSettings(SETTINGS_TEMPLATE), {});
});

test('a setting turned on in the file is read', () => {
  const settings = parseSettings(
    `${SETTINGS_TEMPLATE}\nSUPERADMIN_PHONES=+919876543210\nANTHROPIC_API_KEY=sk-ant-x # my key\n`,
  );
  assert.equal(settings.SUPERADMIN_PHONES, '+919876543210');
  assert.equal(settings.ANTHROPIC_API_KEY, 'sk-ant-x');
});

test('server settings: demo-friendly defaults, then the settings file, then the real environment', () => {
  const base = { dataDir: path.join('data'), webDir: path.join('web') };
  const plain = buildServerEnv(base);
  assert.equal(plain.SMS_PROVIDER, 'console');
  assert.equal(plain.VISION_PROVIDER, 'ocr');

  const fromFile = buildServerEnv({ ...base, settings: { SMS_PROVIDER: 'twilio' } });
  assert.equal(fromFile.SMS_PROVIDER, 'twilio');

  const fromEnv = buildServerEnv({
    ...base,
    settings: { SMS_PROVIDER: 'twilio' },
    env: { SMS_PROVIDER: 'console' },
  });
  assert.equal(fromEnv.SMS_PROVIDER, 'console');
});

test("server settings: the data folders and web app are always the app's own", () => {
  const env = buildServerEnv({
    dataDir: path.join('me', 'Ledgerly'),
    webDir: path.join('app', 'dist'),
    settings: { AGENTS_FILE: 'elsewhere.json', STATIC_DIR: 'nope', UPLOAD_DIR: 'nope' },
  });
  assert.equal(env.AGENTS_FILE, path.join('me', 'Ledgerly', 'data', 'agents.json'));
  assert.equal(env.HISTORY_FILE, path.join('me', 'Ledgerly', 'data', 'history.json'));
  assert.equal(env.UPLOAD_DIR, path.join('me', 'Ledgerly', 'uploads'));
  assert.equal(env.STATIC_DIR, path.join('app', 'dist'));
});

test("server settings: the machine's other variables (PORT, NODE_ENV) are not passed on", () => {
  const env = buildServerEnv({
    dataDir: 'd',
    webDir: 'w',
    env: {
      PORT: '80',
      NODE_ENV: 'production',
      HTTPS_PROXY: 'x',
      ANTHROPIC_API_KEY: 'k',
      EMPTY: '',
    },
  });
  assert.equal(env.PORT, undefined);
  assert.equal(env.NODE_ENV, undefined);
  assert.equal(env.HTTPS_PROXY, undefined);
  assert.equal(env.ANTHROPIC_API_KEY, 'k');
});

test('LEDGERLY_SERVER_URL: empty means use the built-in server; a good address is tidied', () => {
  assert.deepEqual(resolveServerUrl(undefined), { url: '' });
  assert.deepEqual(resolveServerUrl('  '), { url: '' });
  assert.deepEqual(resolveServerUrl(' https://ledgerly.example.com/ '), {
    url: 'https://ledgerly.example.com',
  });
  assert.deepEqual(resolveServerUrl('http://192.168.1.5:4000'), { url: 'http://192.168.1.5:4000' });
});

test('LEDGERLY_SERVER_URL: a bad address gives a plain message', () => {
  assert.match(resolveServerUrl('ledgerly').error, /not a web address/);
  assert.match(resolveServerUrl('ftp://x').error, /must start with http/);
  assert.match(resolveServerUrl('https://x/?a=1').error, /must not contain/);
});

test('the sign-in code is found in the message the server sends', () => {
  assert.equal(codeFromMessage('Your Ledgerly code is 106950.'), '106950');
  assert.equal(codeFromMessage('Your code'), null);
  assert.equal(codeFromMessage(undefined), null);
});

test('settings files: quotes, Windows line endings, blank lines and spaces around = are handled', () => {
  const settings = parseSettings(
    'A = 1\r\n\r\n# B=2\r\nC="x # not a comment"\r\nD=plain # a comment\r\nexport E=\'q\'\r\nnot a setting\r\n',
  );
  assert.deepEqual(settings, { A: '1', C: 'x # not a comment', D: 'plain', E: 'q' });
});
