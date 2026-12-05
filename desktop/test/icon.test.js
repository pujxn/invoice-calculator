import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const file = (name) => fileURLToPath(new URL(`../build/${name}`, import.meta.url));

test('the Windows icon is a real .ico with every size Windows asks for', async () => {
  const ico = await readFile(file('icon.ico'));
  assert.equal(ico.readUInt16LE(0), 0); // reserved
  assert.equal(ico.readUInt16LE(2), 1); // type: icon
  const count = ico.readUInt16LE(4);
  const sizes = [];
  for (let i = 0; i < count; i++) {
    const entry = 6 + i * 16;
    sizes.push(ico.readUInt8(entry) || 256);
    const offset = ico.readUInt32LE(entry + 12);
    const length = ico.readUInt32LE(entry + 8);
    assert.ok(offset + length <= ico.length, 'picture inside the file');
    // Each picture is a PNG.
    assert.equal(ico.subarray(offset, offset + 8).toString('hex'), '89504e470d0a1a0a');
  }
  for (const needed of [16, 32, 48, 256]) assert.ok(sizes.includes(needed), `has ${needed}px`);
});

test('the window icon is a 512 pixel PNG', async () => {
  const png = await readFile(file('icon.png'));
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  assert.equal(png.readUInt32BE(16), 512); // width
  assert.equal(png.readUInt32BE(20), 512); // height
});
