import {test} from 'node:test';
import assert from 'node:assert/strict';
import {toCsv} from '../src/lib/csv.ts';

test('toCsv quotes cells, escapes quotes and blocks formulas', () => {
  const csv = toCsv([['Student', 'Answer'], ['Sam "the man"', '=HYPERLINK("x")'], ['@kim', null], ['Lee', 3]]);
  assert.equal(csv,
    '﻿"Student","Answer"\r\n"Sam ""the man""","\'=HYPERLINK(""x"")"\r\n"\'@kim",""\r\n"Lee","3"\r\n');
});
