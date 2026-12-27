/** The one test weapon. Tune it here; client and server run the same code. */
export const RIFLE = {
  interval: 0.1, // seconds between shots (600 rpm)
  magazine: 30,
  reserve: 90,
  reloadSeconds: 2.2,
  damage: { body: 25, head: 70 },
  range: 60,
  adsSeconds: 0.18,
  spread: { hip: 0.028, ads: 0.002, moving: 0.012 }, // radians
  /** view kick per shot in a burst [up, right], radians; the last entry repeats */
  kick: [[0.012, 0], [0.012, 0.002], [0.011, 0.003], [0.01, -0.001], [0.009, -0.004], [0.008, -0.004], [0.007, 0.001], [0.007, 0.004]],
  recovery: 9, // per second, once the trigger rests
};

export interface GunState {
  ammo: number; reserve: number;
  cooldown: number;
  /** seconds left in the reload, 0 when not reloading */
  reload: number;
  ads: number; // 0 hip .. 1 sights
  burst: number; since: number; total: number;
  kickUp: number; kickRight: number;
}

export const newGun = (): GunState => ({
  ammo: RIFLE.magazine, reserve: RIFLE.reserve, cooldown: 0, reload: 0, ads: 0,
  burst: 0, since: 1, total: 0, kickUp: 0, kickRight: 0,
});

export interface Trigger { fire: boolean; reload: boolean; ads: boolean }

/**
 * One fixed step. `fired` means a round left the barrel during this step.
 * Ammo moves only when a reload completes; firing with rounds left cancels it.
 */
export function stepGun(prev: GunState, trigger: Trigger, dt: number) {
  const g = { ...prev };
  g.cooldown = Math.max(0, g.cooldown - dt);
  g.since += dt;
  if (g.reload > 0) {
    if (trigger.fire && g.ammo > 0) g.reload = 0;
    else {
      g.reload -= dt;
      if (g.reload <= 1e-9) {
        const moved = Math.min(RIFLE.magazine - g.ammo, g.reserve);
        g.ammo += moved;
        g.reserve -= moved;
        g.reload = 0;
      }
    }
  } else if (trigger.reload && g.ammo < RIFLE.magazine && g.reserve > 0) {
    g.reload = RIFLE.reloadSeconds;
  }
  const aiming = trigger.ads && g.reload === 0;
  g.ads = Math.min(1, Math.max(0, g.ads + (aiming ? dt : -dt) / RIFLE.adsSeconds));

  let fired = false, dry = false;
  if (trigger.fire && g.reload === 0 && g.cooldown <= 1e-9) {
    g.cooldown = RIFLE.interval;
    if (g.ammo > 0) {
      fired = true;
      if (g.since > 0.3) g.burst = 0;
      g.ammo--;
      g.total++;
      g.since = 0;
    } else dry = true;
  }
  if (g.since > RIFLE.interval + 0.02) {
    const keep = Math.exp(-RIFLE.recovery * dt);
    g.kickUp *= keep;
    g.kickRight *= keep;
  }
  return { gun: g, fired, dry };
}

/** Applies the recoil of the shot just fired; the shot itself uses the aim from before. */
export function kick(g: GunState): GunState {
  const [up, right] = RIFLE.kick[Math.min(g.burst, RIFLE.kick.length - 1)];
  const steady = 1 - 0.35 * g.ads;
  return { ...g, burst: g.burst + 1, kickUp: g.kickUp + up * steady, kickRight: g.kickRight + right * steady };
}
