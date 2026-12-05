import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createExtractor } from '../src/extraction/index.js';
import { createClaudeProvider } from '../src/extraction/providers/claude.js';

// Replays recorded-style Claude answers (test/fixtures/claude, see the README there) through the
// real picture preparation, validator and normaliser, with only the network call faked.
const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const dir = path.join(here, 'fixtures/claude');
const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg' };

test('there are fixtures to replay', () => assert.ok(files.length >= 15));

for (const file of files) {
  const fixture = JSON.parse(readFileSync(path.join(dir, file), 'utf8'));
  test(`${file.replace('.json', '')}: ${fixture.what}`, async () => {
    const sent = [];
    const client = {
      messages: {
        create: async (body) => {
          sent.push(body);
          return fixture.response;
        },
      },
    };
    const extractor = createExtractor({
      provider: createClaudeProvider({ model: 'claude-opus-5-5', client }),
    });
    const imagePath = path.join(repoRoot, fixture.image);
    const data = readFileSync(imagePath);
    const run = extractor.extract({ data, mimeType: MIME[path.extname(imagePath)] });

    if (fixture.expect.error) {
      await assert.rejects(run, fixture.expect.error);
      return;
    }
    const got = await run;
    const want = fixture.expect;
    assert.deepEqual(
      [got.debit, got.credit, got.confidence, got.currency],
      [want.debit, want.credit, want.confidence, 'INR'],
    );
    assert.deepEqual(got.amountConfidence, want.amountConfidence);
    assert.deepEqual(
      got.warnings.map((w) => w.code),
      want.warnings,
    );
    if (want.notesInclude) assert.match(got.notes, new RegExp(want.notesInclude));

    // The model was shown a prepared JPEG of the picture, nothing else of the person's data.
    const image = sent[0].messages[0].content[0];
    assert.equal(image.source.media_type, 'image/jpeg');
    assert.ok(Buffer.from(image.source.data, 'base64').length > 1000);
    // The amounts the screen shows only ever came out of the answer's own fields.
    for (const value of [got.debit, got.credit])
      assert.ok(value === null || /^\d+(\.\d+)?$/.test(value));
  });
}
