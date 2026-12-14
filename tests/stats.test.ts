import {test} from 'node:test';
import assert from 'node:assert/strict';
import {questionStats} from '../src/lib/stats.ts';
import type {Question} from '../src/lib/types.ts';

const q = (id: string, kind: Question['kind'] = 'choice'): Question =>
  ({id, quiz_id: 'z', prompt: id, choices: kind === 'open' ? [] : ['A', 'B'], position: 0, time_limit: 20, kind});

test('questionStats gives answers, share right, average time and the most-missed question', () => {
  const responses = [
    {question_id: 'easy', participant_id: 'a', choice: 0, elapsed_ms: 2000},
    {question_id: 'easy', participant_id: 'b', choice: 0, elapsed_ms: 4000},
    {question_id: 'hard', participant_id: 'a', choice: 1, elapsed_ms: null},
    {question_id: 'hard', participant_id: 'b', choice: 0, elapsed_ms: 9000},
    {question_id: 'poll', participant_id: 'a', choice: 1},
  ];
  const rows = questionStats([q('easy'), q('hard'), q('poll'), q('unanswered')],
    new Map([['easy', 0], ['hard', 0], ['unanswered', 1]]), responses);
  assert.deepEqual(rows.map(r => [r.question.id, r.answers, r.correctShare, r.avgSeconds, r.mostMissed]), [
    ['easy', 2, 1, 3, false],
    ['hard', 2, 0.5, 9, true],
    ['poll', 1, null, null, false],          // opinion poll: no right answer
    ['unanswered', 0, null, null, false],    // nobody answered yet
  ]);
});

test('a single scored question is never flagged as most missed', () => {
  const rows = questionStats([q('only')], new Map([['only', 0]]), [{question_id: 'only', participant_id: 'a', choice: 1}]);
  assert.equal(rows[0].mostMissed, false);
});
