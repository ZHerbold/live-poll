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
