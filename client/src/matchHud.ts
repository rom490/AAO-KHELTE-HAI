import { DEFUSE_RANGE, SITE, sideOf, type MatchState, type PlayerSnapshot } from "@game/shared";

interface Actions { ready(value: boolean): void; team(value: "a" | "b"): void }

/** Lobby controls, round banner and scoreboard. Shows server state; decides nothing. */
export function createMatchHud(actions: Actions) {
  const make = (css: string) => {
    const el = document.createElement("div");
    el.style.cssText = `position:fixed;color:#eee;font:14px monospace;text-shadow:0 0 3px #000;${css}`;
    document.body.append(el);
    return el;
  };
  const banner = make("left:50%;top:8px;transform:translateX(-50%);text-align:center;pointer-events:none;white-space:pre");
  const prompt = make("left:50%;top:68%;transform:translateX(-50%);text-align:center;pointer-events:none;white-space:pre");
  const lobby = make("right:8px;top:8px;padding:10px;background:#000b;border-radius:4px;text-align:right");
  lobby.innerHTML = `<button id="ready"></button> <button id="team">Switch team (T)</button><br><small>Enter ready · Tab scores</small>`;
  const board = make("left:50%;top:80px;transform:translateX(-50%);padding:10px 16px;background:#000d;border-radius:4px;pointer-events:none;white-space:pre");
  const ready = lobby.querySelector<HTMLButtonElement>("#ready")!;
  const team = lobby.querySelector<HTMLButtonElement>("#team")!;

  let me: PlayerSnapshot | undefined;
  let showBoard = false;
  const toggleReady = () => me && actions.ready(!me.ready);
  const switchTeam = () => me && actions.team(me.team === "a" ? "b" : "a");
  ready.onclick = () => { toggleReady(); ready.blur(); };
  team.onclick = () => { switchTeam(); team.blur(); };
  window.addEventListener("keydown", (e) => {
    if (e.code === "Tab") { e.preventDefault(); showBoard = true; }
    if (e.repeat || lobby.hidden) return;
    if (e.code === "Enter") { e.preventDefault(); toggleReady(); }
    if (e.code === "KeyT") switchTeam();
  });
  window.addEventListener("keyup", (e) => { if (e.code === "Tab") showBoard = false; });
  window.addEventListener("blur", () => (showBoard = false));

  const clock = (s: number) => `${Math.floor(Math.ceil(s) / 60)}:${String(Math.ceil(s) % 60).padStart(2, "0")}`;

  return {
    update(match: MatchState | null, players: readonly PlayerSnapshot[], id: string) {
      me = players.find((p) => p.id === id);
      const shown = !!match && !!me;
      banner.hidden = prompt.hidden = !shown;
      lobby.hidden = !shown || match!.phase !== "lobby";
      board.hidden = !shown || !(showBoard || match!.phase === "lobby" || match!.phase === "matchEnd");
      if (!shown || !match || !me) return;

      const side = sideOf(me.team, match.attackers);
      const alive = (t: "a" | "b") => players.filter((p) => p.team === t && p.health > 0).length;
      const playing = match.phase !== "lobby";
      banner.textContent = playing
        ? `A ${match.score.a}  ${clock(match.timeLeft)}  ${match.score.b} B\nalive ${alive("a")} v ${alive("b")} · you: ${me.team.toUpperCase()} ${side === "attack" ? "attacking" : "defending"}\n${match.message}`
        : `${match.message}\nYou are on team ${me.team.toUpperCase()}`;
      ready.textContent = me.ready ? "Not ready (Enter)" : "Ready (Enter)";

      const near = (x: number, z: number, range: number) => Math.hypot(me!.x - x, me!.z - z) <= range;
      let text = "";
      if (match.actor) {
        text = `${match.phase === "planted" ? "Defusing" : "Planting"} ${"█".repeat(Math.round(match.progress * 20)).padEnd(20, "░")}`;
      } else if (me.health > 0 && match.phase === "live" && side === "attack") {
        text = near(SITE.x, SITE.z, SITE.radius) ? "Hold E, standing still, to plant" : "Plant the bomb at the marked site, or eliminate the defenders";
      } else if (me.health > 0 && match.bomb && match.phase === "planted" && side === "defend") {
        text = near(match.bomb.x, match.bomb.z, DEFUSE_RANGE) ? "Hold E, standing still, to defuse" : "Defuse the bomb";
      } else if (match.phase === "freeze") {
        text = side === "attack" ? "Get ready: attack the site" : "Get ready: defend the site";
      }
      prompt.textContent = text;

      const table = (t: "a" | "b") =>
        [`TEAM ${t.toUpperCase()}  ${match.score[t]}`, ...players.filter((p) => p.team === t).sort((x, y) => y.kills - x.kills).map((p) =>
          `${p.id === id ? ">" : " "}P${p.number}`.padEnd(6) + `K ${p.kills}  D ${p.deaths}  ` +
          (match.phase === "lobby" ? (p.ready ? "ready" : "not ready") : !p.connected ? "lost" : p.health > 0 ? "alive" : "out"))].join("\n");
      board.textContent = `${table("a")}\n\n${table("b")}`;
    },
  };
}
