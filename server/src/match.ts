import { DEFUSE_RANGE, SITE, sideOf, type MatchState, type Rules, type Side, type Team } from "@game/shared";

export interface Member {
  id: string;
  team: Team;
  ready: boolean;
  alive: boolean;
  connected: boolean;
  x: number; z: number;
  /** holding the use key, standing still and not shooting */
  using: boolean;
}

/**
 * Match and round flow. Knows nothing about networking: the room passes in who is
 * where, and `update` returns true when a new round needs everyone respawned.
 */
export function createMatch(rules: Rules) {
  const state: MatchState = {
    phase: "lobby", timeLeft: 0, round: 0, score: { a: 0, b: 0 }, attackers: "a",
    bomb: null, progress: 0, actor: null, message: "Waiting for players",
  };

  const clearAction = () => { state.progress = 0; state.actor = null; };

  function toLobby(message: string) {
    Object.assign(state, { phase: "lobby", timeLeft: 0, round: 0, score: { a: 0, b: 0 }, attackers: "a", bomb: null, message });
    clearAction();
  }

  function startRound() {
    state.round++;
    if (state.round === rules.swapAfterRounds + 1) state.attackers = state.attackers === "a" ? "b" : "a";
    Object.assign(state, { phase: "freeze", timeLeft: rules.freezeSeconds, bomb: null, message: `Round ${state.round}` });
    clearAction();
  }

  function endRound(winner: Side, reason: string) {
    const team: Team = winner === "attack" ? state.attackers : state.attackers === "a" ? "b" : "a";
    state.score[team]++;
    clearAction();
    const over = state.score[team] >= rules.roundsToWin;
    state.phase = over ? "matchEnd" : "roundEnd";
    state.timeLeft = over ? rules.matchEndSeconds : rules.endSeconds;
    state.message = over ? `Team ${team.toUpperCase()} wins the match` : `${winner === "attack" ? "Attackers" : "Defenders"} win: ${reason}`;
  }

  /** Progress for one plant or defuse; true when it completes. */
  function act(candidates: Member[], seconds: number, dt: number) {
    const actor = candidates.find((m) => m.id === state.actor) ?? candidates[0];
    if (!actor) { clearAction(); return false; }
    if (actor.id !== state.actor) { state.actor = actor.id; state.progress = 0; }
    state.progress = Math.min(1, state.progress + dt / seconds);
    return state.progress >= 1 - 1e-9;
  }

  function update(members: readonly Member[], dt: number): boolean {
    const count = (team: Team) => members.filter((m) => m.team === team).length;
    if (state.phase === "lobby") {
      const enough = count("a") >= rules.minPerTeam && count("b") >= rules.minPerTeam;
      if (!enough || !members.every((m) => m.ready && m.connected)) return false;
      startRound();
      return true;
    }
    if (!count("a") || !count("b")) {
      toLobby("A team left. Match cancelled");
      return true;
    }
    state.timeLeft = Math.max(0, state.timeLeft - dt);
    const timeUp = state.timeLeft <= 1e-9;
    const alive = (side: Side) => members.filter((m) => m.alive && sideOf(m.team, state.attackers) === side);

    if (state.phase === "freeze") {
      if (timeUp) Object.assign(state, { phase: "live", timeLeft: rules.roundSeconds });
    } else if (state.phase === "live") {
      const attackers = alive("attack");
      if (!attackers.length) endRound("defend", "attackers eliminated");
      else if (!alive("defend").length) endRound("attack", "defenders eliminated");
      else {
        const planters = attackers.filter((m) => m.using && Math.hypot(m.x - SITE.x, m.z - SITE.z) <= SITE.radius);
        if (act(planters, rules.plantSeconds, dt)) {
          const planter = planters.find((m) => m.id === state.actor)!;
          Object.assign(state, { phase: "planted", timeLeft: rules.bombSeconds, bomb: { x: planter.x, z: planter.z }, message: "Bomb planted" });
          clearAction();
        } else if (timeUp) endRound("defend", "time ran out");
      }
    } else if (state.phase === "planted") {
      const bomb = state.bomb!;
      const defusers = alive("defend").filter((m) => m.using && Math.hypot(m.x - bomb.x, m.z - bomb.z) <= DEFUSE_RANGE);
      if (timeUp) endRound("attack", "bomb exploded");
      else if (!alive("defend").length) endRound("attack", "defenders eliminated");
      else if (act(defusers, rules.defuseSeconds, dt)) endRound("defend", "bomb defused");
    } else if (timeUp) {
      if (state.phase === "roundEnd") { startRound(); return true; }
      toLobby("Match over. Ready up for another");
      return true;
    }
    return false;
  }

  return { state, update };
}
