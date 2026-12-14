import type {Response} from './types';

// Votes per choice for one question, e.g. [3, 0, 5] for three choices.
export function tally(responses: Response[], questionId: string, choiceCount: number): number[] {
  const counts = Array<number>(choiceCount).fill(0);
  for (const r of responses) if (r.question_id === questionId && r.choice !== null && r.choice < choiceCount) counts[r.choice]++;
  return counts;
}

// The quiz builder takes one choice per line.
export const parseChoices = (text: string) => text.split('\n').map(s => s.trim()).filter(Boolean);

// Word cloud: open answers grouped ignoring case and extra spaces, most common first.
// Each group shows the spelling most people used.
export function cloud(responses: Response[], questionId: string): {text: string; count: number}[] {
  const groups = new Map<string, Map<string, number>>();
  for (const r of responses) {
    if (r.question_id !== questionId || !r.answer) continue;
    const text = r.answer.trim().replace(/\s+/g, ' ');
    const key = text.toLowerCase();
    const spellings = groups.get(key) ?? new Map<string, number>();
    spellings.set(text, (spellings.get(text) ?? 0) + 1);
    groups.set(key, spellings);
  }
  return [...groups.values()].map(spellings => {
    const [text] = [...spellings].sort((a, b) => b[1] - a[1])[0];
    return {text, count: [...spellings.values()].reduce((a, b) => a + b, 0)};
  }).sort((a, b) => b.count - a.count || a.text.localeCompare(b.text));
}
