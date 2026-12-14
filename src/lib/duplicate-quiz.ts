import {supabase} from '@/lib/supabase';
import type {Question} from '@/lib/types';

// Copies a quiz with its questions and answer keys. The copy has never been run, so it can be edited.
// Several inserts, not one transaction: if a later step fails, the half-made copy is deleted.
export async function duplicateQuiz(id: string): Promise<{id: string} | {error: string}> {
  const [quiz, questions, keys] = await Promise.all([
    supabase.from('quizzes').select('title').eq('id', id).single(),
    supabase.from('questions').select('*').eq('quiz_id', id).order('position'),
    supabase.from('answer_keys').select('question_id, correct, questions!inner(quiz_id)').eq('questions.quiz_id', id),
  ]);
  const failed = [quiz, questions, keys].find(r => r.error);
  if (failed?.error) return {error: failed.error.message};

  const copy = await supabase.from('quizzes').insert({title: `${quiz.data!.title.slice(0, 93)} (copy)`}).select('id').single();
  if (copy.error) return {error: copy.error.message};
  const undo = async (message: string) => { await supabase.from('quizzes').delete().eq('id', copy.data.id); return {error: message}; };

  const source = questions.data as Question[];
  if (source.length === 0) return {id: copy.data.id};
  // Renumbered 0, 1, 2… so each new question can be matched back to its original by position.
  const made = await supabase.from('questions')
    .insert(source.map((q, i) => ({quiz_id: copy.data.id, prompt: q.prompt, kind: q.kind, choices: q.choices, time_limit: q.time_limit, position: i,
      // Picture fields only when there is one, so quizzes without pictures work before migration 005. The copy shares the file.
      ...(q.image_path ? {image_path: q.image_path, image_alt: q.image_alt} : {})})))
    .select('id, position');
  if (made.error) return undo(made.error.message);
  const newId = new Map(made.data.map(r => [r.position, r.id]));
  const index = new Map(source.map((q, i) => [q.id, i]));

  if (keys.data!.length > 0) {
    const k = await supabase.from('answer_keys')
      .insert(keys.data!.map(k => ({question_id: newId.get(index.get(k.question_id)!), correct: k.correct})));
    if (k.error) return undo(k.error.message);
  }
  return {id: copy.data.id};
}
