export type Quiz = {id: string; owner_id: string; title: string; created_at: string};
export type Question = {
  id: string; quiz_id: string; prompt: string; choices: string[]; position: number; time_limit: number | null;
  kind: 'choice' | 'open';   // open: students type a short answer, shown as a word cloud
  image_path?: string | null; image_alt?: string | null;   // optional picture (migration 005)
};
export type PollSession = {
  id: string; quiz_id: string; host_id: string; code: string; status: 'lobby' | 'live' | 'ended';
  current_question_id: string | null; created_at: string; ended_at: string | null;
  question_started_at: string | null; revealed: boolean;
};
export type Participant = {session_id: string; user_id: string; nickname: string};
export type Response = {question_id: string; participant_id: string; choice: number | null; answer?: string | null; elapsed_ms?: number | null};
export type AnswerKey = {question_id: string; correct: number};
export type Standing = {nickname: string; score: number; place: number};
