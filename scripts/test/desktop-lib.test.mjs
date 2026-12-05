import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nodeProblem } from '../desktop-lib.mjs';

test('Node 22.12 and newer can build the desktop app', () => {
  assert.equal(nodeProblem('22.12.0'), null);
  assert.equal(nodeProblem('22.20.1'), null);
  assert.equal(nodeProblem('24.1.0'), null);
});

test('older Node is told what to install', () => {
  for (const old of ['20.12.0', '22.11.9', '18.19.0']) {
    assert.match(nodeProblem(old), /needs Node\.js 22\.12 or newer/);
    assert.match(nodeProblem(old), /nodejs\.org/);
  }
});
