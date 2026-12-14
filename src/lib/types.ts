export type Quiz = {id: string; owner_id: string; title: string; created_at: string};
export type Question = {id: string; quiz_id: string; prompt: string; choices: string[]; position: number};
export type PollSession = {
  id: string; quiz_id: string; host_id: string; code: string; status: 'lobby' | 'live' | 'ended';
  current_question_id: string | null; created_at: string; ended_at: string | null;
};
export type Participant = {session_id: string; user_id: string; nickname: string};
export type Response = {question_id: string; participant_id: string; choice: number};
