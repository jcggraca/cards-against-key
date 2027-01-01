export type Phase = 'lobby' | 'playing' | 'judging' | 'reveal' | 'over';

export type GameMode = 'cards' | 'write';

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
  mine: boolean;
  voted: boolean;
  playerId?: string;
  winner?: boolean;
  votes?: number;
}

export interface PlayedCard {
  cards: string[];
  playerName: string;
  votes: number;
  winner: boolean;
}

export interface RoundHistory {
  round: number;
  blackCard: BlackCardData;
  judgeName: string;
  played: PlayedCard[];
}

export interface TopCard {
  blackCard: BlackCardData;
  cards: string[];
  playerName: string;
  votes: number;
}

export interface RoomView {
  code: string;
  isPublic: boolean;
  mode: GameMode;
  maxAnswerLength: number;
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
  topCards: TopCard[];
  history: RoundHistory[];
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
  | { type: 'vote'; submissionId: string }
  | { type: 'next' }
  | { type: 'settings'; target?: number; isPublic?: boolean; mode?: GameMode }
  | { type: 'kick'; playerId: string }
  | { type: 'transfer'; playerId: string }
  | { type: 'leave' };
