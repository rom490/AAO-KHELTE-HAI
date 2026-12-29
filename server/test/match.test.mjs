import assert from "node:assert/strict";
import { test } from "node:test";
import { RULES, SITE } from "@game/shared";
import { createMatch } from "../dist/match.js";

const member = (id, team) => ({ id, team, ready: true, alive: true, connected: true, x: 0, z: team === "a" ? -9 : 9, using: false });
const setup = (rules = {}) => {
  const match = createMatch({ ...RULES, ...rules });
  const a = member("A", "a"), b = member("B", "b"), members = [a, b];
  const run = (seconds) => { for (let i = 0; i < Math.round(seconds * 30); i++) match.update(members, 1 / 30); };
  const live = () => { match.update(members, 1 / 30); run(RULES.freezeSeconds + 0.1); };
  const plant = () => { a.x = SITE.x; a.z = SITE.z; a.using = true; run(RULES.plantSeconds + 0.1); a.using = false; };
  return { match, s: match.state, a, b, members, run, live, plant };
};

test("waits for both teams and every ready flag", () => {
  const { match, s, a, b } = setup();
  match.update([a], 1); assert.equal(s.phase, "lobby");
  b.ready = false; match.update([a, b], 1); assert.equal(s.phase, "lobby");
  b.ready = true; assert.equal(match.update([a, b], 1), true); assert.equal(s.phase, "freeze");
  assert.equal(createMatchPhase({ minPerTeam: 2 }), "lobby");
});
const createMatchPhase = (rules) => { const t = setup(rules); t.run(1); return t.s.phase; };

test("elimination wins an unplanted round", () => {
  const t = setup(); t.live(); t.b.alive = false; t.run(0.1);
  assert.deepEqual([t.s.phase, t.s.score.a, t.s.score.b], ["roundEnd", 1, 0]);
});
test("time running out wins for defenders", () => {
  const t = setup(); t.live(); t.run(RULES.roundSeconds + 0.1);
  assert.equal(t.s.score.b, 1);
});
test("planting needs the site, the key and enough time", () => {
  const t = setup(); t.live();
  t.a.using = true; t.run(5); assert.equal(t.s.phase, "live"); // not on the site
  t.a.x = SITE.x; t.a.z = SITE.z; t.run(2); assert.ok(t.s.progress > 0.5);
  t.a.using = false; t.run(0.1); assert.equal(t.s.progress, 0);
  t.plant(); assert.equal(t.s.phase, "planted");
});
test("planted: attackers dying does not end it; explosion wins", () => {
  const t = setup(); t.live(); t.plant();
  t.a.alive = false; t.run(1); assert.equal(t.s.phase, "planted");
  t.run(RULES.bombSeconds); assert.equal(t.s.score.a, 1);
});
test("defusing wins for defenders, only next to the bomb", () => {
  const t = setup(); t.live(); t.plant();
  t.b.z = SITE.z + 3; t.b.using = true; t.run(6); assert.equal(t.s.phase, "planted");
  t.b.x = t.s.bomb.x; t.b.z = t.s.bomb.z + 1; t.run(RULES.defuseSeconds + 0.1);
  assert.equal(t.s.score.b, 1);
});
test("sides swap, the match ends at the target and returns to the lobby", () => {
  const t = setup({ roundsToWin: 3, swapAfterRounds: 2 });
  t.live();
  for (let round = 1; round <= 3; round++) {
    assert.equal(t.s.attackers, round <= 2 ? "a" : "b");
    t.b.alive = false; t.run(0.1); t.b.alive = true;
    if (round < 3) t.run(RULES.endSeconds + RULES.freezeSeconds + 0.2);
  }
  assert.equal(t.s.phase, "matchEnd");
  t.a.ready = t.b.ready = false; // the room clears ready flags
  t.run(RULES.matchEndSeconds + 0.1);
  assert.deepEqual([t.s.phase, t.s.score.a], ["lobby", 0]);
});
test("an empty team cancels the match", () => {
  const t = setup(); t.live(); t.match.update([t.a], 0.1);
  assert.equal(t.s.phase, "lobby");
});
