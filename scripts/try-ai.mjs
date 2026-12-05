// Reads invoice pictures with the REAL Claude API, through exactly the code the app uses, and
// says whether the amounts are right. Needs your own ANTHROPIC_API_KEY; nothing is stored.
//   npm run try:ai            (see --help for the options)
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../server/src/config.js';
import { createExtractor } from '../server/src/extraction/index.js';
import { ExtractionError } from '../server/src/extraction/errors.js';
import { createClaudeProvider } from '../server/src/extraction/providers/claude.js';
import {
  USAGE,
  describeReading,
  describeUsage,
  estimateCost,
  fixtureFor,
  judge,
  parseArgs,
  redact,
  summarize,
} from './try-ai-lib.mjs';

const repoRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const demoDir = path.join(repoRoot, 'docs/demo');
const fixtureDir = path.join(repoRoot, 'server/test/fixtures/claude');
const MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.heic': 'image/heic',
  '.webp': 'image/webp',
};

const args = parseArgs(process.argv.slice(2));
if (args.error) {
  console.error(`${args.error}\n\n${USAGE}`);
  process.exit(2);
}
if (args.help) {
  console.log(USAGE);
  process.exit(0);
}

// The same settings file the server reads (real environment variables win).
const envFile = path.join(repoRoot, 'server/.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const vision = loadConfig(process.env).vision;
const model = args.model || vision.model;
const effort = args.effort || vision.effort;
const apiKey = process.env.ANTHROPIC_API_KEY || '';

if (!args.offline && !apiKey) {
  console.error(
    [
      'No ANTHROPIC_API_KEY found, so there is nothing to call the AI with.',
      '',
      'Put your key in this terminal session, then run this again:',
      '  Mac / Linux:        export ANTHROPIC_API_KEY=sk-ant-...',
      '  Windows PowerShell: $env:ANTHROPIC_API_KEY = "sk-ant-..."',
      'or add the line ANTHROPIC_API_KEY=sk-ant-... to server/.env (it is never committed).',
      'Get a key at https://console.anthropic.com. Want to see what the output looks like first? Run with --offline.',
    ].join('\n'),
  );
  process.exit(2);
}

const files = args.files.length
  ? args.files
  : readdirSync(demoDir)
      .filter((f) => MIME[path.extname(f).toLowerCase()])
      .sort()
      .map((f) => path.join(demoDir, f));
if (!files.length) {
  console.error('No pictures to read.');
  process.exit(2);
}
const expectedAll = JSON.parse(readFileSync(path.join(demoDir, 'expected.json'), 'utf8'));

// What the provider's hook hands us for the picture being read right now.
let lastResponse = null;
let lastElapsed = 0;
let current = null;

// --offline: a pretend client that replays the recorded-style answer for each sample picture.
function offlineClient() {
  const fixtures = readdirSync(fixtureDir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(path.join(fixtureDir, f), 'utf8')));
  return {
    messages: {
      create: async () => {
        const name = path.basename(current);
        const match = fixtures.find((fx) => path.basename(fx.image) === name && !fx.expect.error);
        if (!match)
          throw new ExtractionError(
            'provider_unavailable',
            `No recorded answer for ${name} (--offline only knows the sample invoices).`,
            { status: 502 },
          );
        return match.response;
      },
    },
  };
}

const provider = createClaudeProvider({
  apiKey: apiKey || 'offline',
  model,
  effort: effort === 'none' ? '' : effort,
  timeoutMs: vision.timeoutMs,
  fallbacks: vision.fallbacks,
  ...(args.offline && { client: offlineClient() }),
  onResponse: (response, info) => {
    lastResponse = response;
    lastElapsed = info.elapsedMs;
  },
});
const extractor = createExtractor({ provider });

console.log(
  `Ledgerly real-AI check${args.offline ? ' (OFFLINE replay: no AI is being called)' : ''}`,
);
console.log(
  `Model ${model}, effort ${effort || 'default'}, time limit ${vision.timeoutMs / 1000}s per picture\n`,
);

if (args.saveDir) mkdirSync(args.saveDir, { recursive: true });
const rows = [];
for (const file of files) {
  current = file;
  lastResponse = null;
  const name = path.basename(file);
  const expected = expectedAll[name] ?? null;
  const started = Date.now();
  try {
    const data = readFileSync(file);
    const mimeType = MIME[path.extname(file).toLowerCase()];
    if (!mimeType)
      throw new ExtractionError(
        'unreadable_image',
        'That file type is not a picture Ledgerly reads.',
        { status: 422 },
      );
    const result = await extractor.extract({ data, mimeType });
    const verdict = judge(result, expected);
    const usage = lastResponse?.usage ?? null;
    const cost = estimateCost(model, usage);
    console.log(
      `${verdict.verdict === 'pass' ? 'PASS ' : verdict.verdict === 'wrong' ? 'WRONG' : 'read '}  ${name}`,
    );
    console.log(
      `       ${describeReading(result)}   [${describeUsage(usage, lastElapsed || Date.now() - started)}]`,
    );
    for (const problem of verdict.problems) console.log(`       ! ${problem}`);
    if (result.notes) console.log(`       AI note: ${result.notes}`);
    for (const w of result.warnings) console.log(`       warning: ${w.message}`);
    rows.push({ ...verdict, cost });
    if (args.saveDir && lastResponse) {
      const out = path.join(args.saveDir, `${path.basename(name, path.extname(name))}.json`);
      writeFileSync(
        out,
        `${JSON.stringify(fixtureFor({ file, repoRoot, response: lastResponse, result, expected, verdict: verdict.verdict }), null, 2)}\n`,
      );
    }
  } catch (err) {
    const why =
      err instanceof ExtractionError ? `${err.code}: ${err.message}` : String(err?.message || err);
    console.log(`ERROR  ${name}`);
    console.log(`       ${redact(why, apiKey)}`);
    if (err?.cause)
      console.log(`       (detail: ${redact(err.cause.message || err.cause, apiKey)})`);
    rows.push({
      verdict: 'error',
      problems: [why],
      dangerous: false,
      cost: estimateCost(model, lastResponse?.usage),
    });
  }
}

const { lines, ok } = summarize(rows);
console.log(`\n${(args.offline ? lines.filter((l) => !l.startsWith('Cost')) : lines).join('\n')}`);
if (args.saveDir) console.log(`Raw answers saved in ${path.resolve(args.saveDir)}`);
process.exit(ok ? 0 : 1);
