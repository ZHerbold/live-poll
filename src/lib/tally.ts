import type {Response} from './types';

// Votes per choice for one question, e.g. [3, 0, 5] for three choices.
export function tally(responses: Response[], questionId: string, choiceCount: number): number[] {
  const counts = Array<number>(choiceCount).fill(0);
  for (const r of responses) if (r.question_id === questionId && r.choice !== null && r.choice < choiceCount) counts[r.choice]++;
  return counts;
}

// The quiz builder takes one choice per line.
export const parseChoices = (text: string) => text.split('\n').map(s => s.trim()).filter(Boolean);
