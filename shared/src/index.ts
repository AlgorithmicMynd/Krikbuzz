export type HealthResponse = {
  status: "ok";
};

export type Ball = {
  type: "ball";
  matchId: string;
  seq: number;
  cycle: number;
  innings: number;
  over: number;
  ball: number;
  batter: string;
  batterId: number;
  bowler: string;
  bowlerId: number;
  runs: number;
  batRuns: number;
  extra: "wide" | "noBall" | null;
  isLegal: boolean;
  isWicket: boolean;
  freeHit: boolean;
  score: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  createdAt: string;
};

export type MatchScore = {
  id: string;
  seq: number;
  cycle: number;
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  oversLimit: number;
  runRate: number;
  target: number | null;
  result: string | null;
  complete: boolean;
  recentBalls: Ball[];
};

export type PublicUser = {
  id: string;
  email: string;
  name: string;
  role: "fan" | "admin";
};

export type AuthResponse = {
  token: string;
  user: PublicUser;
};

export type PredictionBucket = "0-5" | "6-10" | "11+";

export type PredictionItem = {
  id: string;
  matchId: string;
  cycle: number;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  points: number | null;
  createdAt: string;
};

export type LeaderboardEntry = {
  rank: number;
  userId: string;
  name: string;
  points: number;
  exactCount: number;
  adjacentCount: number;
  scoredCount: number;
};
