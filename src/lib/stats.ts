import type {Question, Response} from './types';

export type QuestionStats = {
  question: Question;
  answers: number;
  correctShare: number | null;   // 0 to 1; null when the question has no right answer
  avgSeconds: number | null;     // null when no answer has a time
  mostMissed: boolean;
};

// Per-question numbers across every session of a quiz, in quiz order.
// "Most missed" marks the scored question with the lowest share right (several, if tied).
export function questionStats(questions: Question[], answers: Map<string, number>, responses: Response[]): QuestionStats[] {
  const rows = questions.map(question => {
    const mine = responses.filter(r => r.question_id === question.id);
    const key = answers.get(question.id);
    const timed = mine.flatMap(r => r.elapsed_ms == null ? [] : [r.elapsed_ms]);
    return {
      question,
      answers: mine.length,
      correctShare: key === undefined || mine.length === 0 ? null : mine.filter(r => r.choice === key).length / mine.length,
      avgSeconds: timed.length ? timed.reduce((a, b) => a + b, 0) / timed.length / 1000 : null,
      mostMissed: false,
    };
  });
  const scored = rows.filter(r => r.correctShare !== null);
  const worst = Math.min(...scored.map(r => r.correctShare!));
  if (scored.length > 1) for (const r of scored) r.mostMissed = r.correctShare === worst;
  return rows;
}
