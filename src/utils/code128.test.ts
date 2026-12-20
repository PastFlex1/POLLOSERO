import assert from 'node:assert/strict';
import test from 'node:test';
import { encodeCode128 } from './code128';

test('encodeCode128 encodes 49-digit Ecuador SRI access key cleanly in compact Code 128C+B', () => {
  const accessKey = '1912202601179248563100110010010000010051234567819';
  assert.equal(accessKey.length, 49);

  const encoded = encodeCode128(accessKey);
  // Start C (1) + 24 pairs (24) + Switch B (1) + last digit (1) + Checksum (1) + Stop (1) = 29 symbols
  assert.equal(encoded.codes[0], 105);
  assert.equal(encoded.codes.length, 29);
  assert.equal(encoded.codes[25], 100); // Switch to Code B before 49th digit
  assert.equal(encoded.codes[26], 16 + 9); // Digit '9' in Code B
  assert.equal(encoded.codes[28], 106); // Stop symbol
  // Total modules = quietZone(10) + 28*11 + 13 + quietZone(10) = 341
  assert.equal(encoded.totalModules, 341);
  assert.ok(encoded.bars.length > 60);
});

test('encodeCode128 handles empty strings safely', () => {
  const empty = encodeCode128('   ');
  assert.equal(empty.codes.length, 0);
  assert.equal(empty.bars.length, 0);
  assert.equal(empty.totalModules, 0);
});
