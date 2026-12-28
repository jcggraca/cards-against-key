export type Phase = 'lobby' | 'playing' | 'judging' | 'reveal' | 'over';

export interface PublicPlayer {
  id: string;
  name: string;
  score: number;
  connected: boolean;
  isHost: boolean;
  isJudge: boolean;
  submitted: boolean;
}

export interface BlackCardData {
  text: string;
  pick: number;
}

export interface SubmissionView {
  id: string;
  cards: string[];
  playerId?: string;
  winner?: boolean;
}

export interface RoomView {
  code: string;
  isPublic: boolean;
  phase: Phase;
  round: number;
  target: number;
  maxPlayers: number;
  minPlayers: number;
  players: PublicPlayer[];
  blackCard: BlackCardData | null;
  submissions: SubmissionView[];
  roundWinnerId: string | null;
  gameWinnerId: string | null;
  you: {
    id: string;
    hand: string[];
    submitted: string[] | null;
  };
}

export interface Credentials {
  code: string;
  playerId: string;
  token: string;
}

export type Action =
  | { type: 'start' }
  | { type: 'submit'; cards: string[] }
  | { type: 'pick'; submissionId: string }
  | { type: 'next' }
  | { type: 'settings'; target?: number; isPublic?: boolean }
  | { type: 'kick'; playerId: string }
  | { type: 'leave' };
