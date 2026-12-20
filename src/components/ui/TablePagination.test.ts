import assert from 'node:assert/strict';
import test from 'node:test';
import { getVisiblePageNumbers, paginateItems } from './TablePagination';

test('paginateItems slices 10 items per page and clamps out-of-range pages', () => {
  const rows = Array.from({ length: 25 }, (_, i) => i + 1);

  const p1 = paginateItems(rows, 1, 10);
  assert.equal(p1.page, 1);
  assert.equal(p1.totalPages, 3);
  assert.equal(p1.startIndex, 1);
  assert.equal(p1.endIndex, 10);
  assert.deepEqual(p1.pageItems, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

  const p3 = paginateItems(rows, 3, 10);
  assert.equal(p3.page, 3);
  assert.equal(p3.startIndex, 21);
  assert.equal(p3.endIndex, 25);
  assert.deepEqual(p3.pageItems, [21, 22, 23, 24, 25]);

  const clampedHigh = paginateItems(rows, 99, 10);
  assert.equal(clampedHigh.page, 3);

  const empty = paginateItems([], 2, 10);
  assert.equal(empty.page, 1);
  assert.equal(empty.totalPages, 1);
  assert.equal(empty.startIndex, 0);
  assert.equal(empty.endIndex, 0);
  assert.deepEqual(empty.pageItems, []);
});

test('getVisiblePageNumbers includes ellipses when totalPages exceeds 7', () => {
  assert.deepEqual(getVisiblePageNumbers(2, 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(getVisiblePageNumbers(6, 12), [
    1,
    'ellipsis',
    5,
    6,
    7,
    'ellipsis',
    12,
  ]);
});
