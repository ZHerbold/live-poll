import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseChoices, tally} from '../src/lib/tally.ts';

test('tally counts votes per choice for one question only', () => {
  const votes = [
    {question_id: 'q1', participant_id: 'a', choice: 0},
    {question_id: 'q1', participant_id: 'b', choice: 2},
    {question_id: 'q1', participant_id: 'c', choice: 2},
    {question_id: 'q2', participant_id: 'a', choice: 1},
  ];
  assert.deepEqual(tally(votes, 'q1', 3), [1, 0, 2]);
  assert.deepEqual(tally(votes, 'q3', 2), [0, 0]);
});

test('parseChoices takes one choice per line and drops blanks', () => {
  assert.deepEqual(parseChoices(' Yes \n\nNo\n  \nMaybe'), ['Yes', 'No', 'Maybe']);
});

import {secondsLeft} from '../src/lib/clock.ts';

test('secondsLeft counts down from the limit, stops at 0, and is null without a timer', () => {
  const start = '2026-12-14T10:00:00.000Z';
  const t = Date.parse(start);
  assert.equal(secondsLeft(start, 20, t), 20);
  assert.equal(secondsLeft(start, 20, t + 100), 20);
  assert.equal(secondsLeft(start, 20, t + 19_001), 1);
  assert.equal(secondsLeft(start, 20, t + 60_000), 0);
  assert.equal(secondsLeft(start, 20, t - 5_000), 20);   // a phone clock running behind
  assert.equal(secondsLeft(start, null, t), null);
  assert.equal(secondsLeft(null, 20, t), null);
});

import {cloud} from '../src/lib/tally.ts';

test('cloud groups open answers ignoring case and spacing, most common first', () => {
  const r = (answer: string | null, question_id = 'q1') => ({question_id, participant_id: 'x', choice: null, answer});
  assert.deepEqual(cloud([r('Fun'), r(' fun '), r('Hard'), r('FUN'), r('super  fun'), r('Super fun'), r('Other', 'q2'), r(null)], 'q1'),
    [{text: 'Fun', count: 3}, {text: 'super fun', count: 2}, {text: 'Hard', count: 1}]);
});
