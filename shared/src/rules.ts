/** Search & Destroy (lite). One place for every match number. */
export const RULES = {
  teamSize: 5,
  minPerTeam: 1, // lets two people test; raise for real matches
  freezeSeconds: 5,
  roundSeconds: 115,
  bombSeconds: 40,
  plantSeconds: 3,
  defuseSeconds: 5,
  endSeconds: 5,
  matchEndSeconds: 12,
  roundsToWin: 5,
  swapAfterRounds: 4, // teams change sides once
};
export type Rules = typeof RULES;

export const SITE = { x: 0, z: 8.2, radius: 2.2 };
export const DEFUSE_RANGE = 1.5;

export type Team = "a" | "b";
export type Side = "attack" | "defend";
export type Phase = "lobby" | "freeze" | "live" | "planted" | "roundEnd" | "matchEnd";

export interface MatchState {
  phase: Phase;
  timeLeft: number;
  round: number;
  score: Record<Team, number>;
  attackers: Team;
  bomb: { x: number; z: number } | null;
  /** plant or defuse progress 0..1, and who is doing it */
  progress: number;
  actor: string | null;
  message: string;
}

export const sideOf = (team: Team, attackers: Team): Side => (team === attackers ? "attack" : "defend");

export function spawnPoint(side: Side, index: number) {
  return { x: [0, -1.5, 1.5, -3, 3][index % 5], z: side === "attack" ? -9.6 : 9.8, yaw: side === "attack" ? 0 : Math.PI };
}

/** During freeze time players may look and reload, not move or shoot. */
export function restrict<T extends { forward: number; right: number; jump: boolean; fire: boolean }>(input: T, phase: Phase): T {
  return phase === "freeze" ? { ...input, forward: 0, right: 0, jump: false, fire: false } : input;
}
