// Pure helpers for scripts/try-ai.mjs (the "try the real AI on the sample invoices" check), kept
// apart so they can be tested without a key or a network.
import path from 'node:path';

export const USAGE = `Try Ledgerly's real AI reader on the sample invoices (or on your own pictures).

  npm run try:ai                          read the 4 sample invoices in docs/demo/
  npm run try:ai -- photo1.jpg scan2.png  read your own pictures (no expected amounts to check)

Options (after the --):
  --save-dir <folder>   also save every raw AI answer there (same format as the test fixtures)
  --model <name>        use another model than ANTHROPIC_MODEL (default claude-opus-5-5)
  --effort <level>      low, medium, high, xhigh or max (default medium)
  --offline             no key and no network: replay the recorded-style answers, to see what
                        the output looks like
  --help                show this

Needs ANTHROPIC_API_KEY, in your terminal or in server/.env. The key is only ever sent to Anthropic.`;

export function parseArgs(argv) {
  const out = { files: [], saveDir: null, model: null, effort: null, offline: false, help: false };
  const needsValue = { '--save-dir': 'saveDir', '--model': 'model', '--effort': 'effort' };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') out.help = true;
    else if (arg === '--offline') out.offline = true;
    else if (arg in needsValue) {
      const value = argv[++i];
      if (!value || value.startsWith('--')) return { error: `${arg} needs a value after it.` };
      out[needsValue[arg]] = value;
    } else if (arg.startsWith('--')) return { error: `Unknown option ${arg}. Try --help.` };
    else out.files.push(arg);
  }
  const levels = ['low', 'medium', 'high', 'xhigh', 'max'];
  if (out.effort && !levels.includes(out.effort)) {
    return { error: `--effort must be one of: ${levels.join(', ')}.` };
  }
  return out;
}

// US dollars per million tokens (input, output). A rough guide for the "about how much did that
// cost" line; check https://www.anthropic.com/pricing for the real figures.
const PRICES = {
  'claude-opus-5-5': [4, 20],
  'claude-opus-5': [5, 25],
  'claude-sonnet-5-5': [2, 10],
  'claude-sonnet-5': [2, 10],
  'claude-haiku-5-5': [0.1, 0.5],
};

export function estimateCost(model, usage) {
  const price = PRICES[model];
  if (!price || !usage) return null;
  const input = (usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0);
  return (input * price[0] + (usage.output_tokens ?? 0) * price[1]) / 1e6;
}

const money = (usd) => (usd === null ? 'n/a' : `$${usd.toFixed(usd < 0.1 ? 4 : 2)}`);

// Compares one reading with the amounts the sample invoice really shows.
// Returns { verdict: 'pass' | 'wrong' | 'unchecked', problems: [...], dangerous: boolean }.
// "dangerous" is the case that matters most: a wrong amount the app would show as High confidence.
export function judge(result, expected) {
  if (!expected) return { verdict: 'unchecked', problems: [], dangerous: false };
  const problems = [];
  let dangerous = false;
  for (const field of ['debit', 'credit']) {
    if (result[field] === expected[field]) continue;
    const label = field === 'debit' ? 'Debit' : 'Credit';
    const flag = result.amountConfidence?.[field];
    problems.push(`${label}: expected ${expected[field]}, got ${result[field] ?? 'nothing'}`);
    if (result[field] !== null && flag === 'high') {
      dangerous = true;
      problems.push(`${label} is WRONG but marked High confidence`);
    }
  }
  return { verdict: problems.length ? 'wrong' : 'pass', problems, dangerous };
}

const flagText = (f) => (f === 'high' ? 'High' : f === 'low' ? 'Low' : '-');

export function describeReading(result) {
  return (
    `Debit ${result.debit ?? 'empty'} (${flagText(result.amountConfidence?.debit)})  ` +
    `Credit ${result.credit ?? 'empty'} (${flagText(result.amountConfidence?.credit)})`
  );
}

export function describeUsage(usage, elapsedMs) {
  const secs = `${(elapsedMs / 1000).toFixed(1)}s`;
  if (!usage) return secs;
  return `${secs}, ${usage.input_tokens ?? 0} tokens in / ${usage.output_tokens ?? 0} out`;
}

// The closing lines of the report.
export function summarize(rows) {
  const checked = rows.filter((r) => r.verdict !== 'unchecked');
  const right = checked.filter((r) => r.verdict === 'pass').length;
  const failed = rows.filter((r) => r.verdict === 'error').length;
  const dangerous = rows.filter((r) => r.dangerous).length;
  const cost = rows.reduce((sum, r) => (r.cost === null ? sum : sum + r.cost), 0);
  const lines = [];
  if (checked.length) {
    lines.push(`${right} of ${checked.length} sample invoices read exactly right.`);
  }
  if (failed) lines.push(`${failed} could not be read at all (see the messages above).`);
  if (dangerous) {
    lines.push(
      `WARNING: ${dangerous} wrong amount${dangerous > 1 ? 's were' : ' was'} marked High confidence. Do not rely on the flags until this is looked at.`,
    );
  }
  lines.push(`Cost of this run: about ${money(cost)} (an estimate from the token counts).`);
  const ok = !failed && !dangerous && right === checked.length;
  return { lines, ok };
}

// What gets saved with --save-dir: the same shape as server/test/fixtures/claude/*.json.
export function fixtureFor({ file, repoRoot, response, result, expected, verdict }) {
  const rel = path.relative(repoRoot, path.resolve(file)).split(path.sep).join('/');
  const what =
    verdict === 'pass'
      ? 'Real answer from the Claude API; the amounts match the invoice.'
      : verdict === 'wrong'
        ? 'Real answer from the Claude API. DID NOT match the invoice: review before keeping.'
        : 'Real answer from the Claude API on your own picture: check the amounts by eye before keeping.';
  return {
    what,
    image: rel,
    response,
    expect: {
      debit: result.debit,
      credit: result.credit,
      amountConfidence: result.amountConfidence,
      confidence: result.confidence,
      warnings: result.warnings.map((w) => w.code),
      ...(expected && { checkedAgainst: expected }),
    },
  };
}

export const redact = (text, secret) =>
  secret ? String(text).split(secret).join('***') : String(text);
