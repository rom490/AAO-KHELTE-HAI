import type { GunState } from "@game/shared";

export function createHud() {
  const make = (css: string) => {
    const el = document.createElement("div");
    el.style.cssText = `position:fixed;pointer-events:none;color:#eee;font:14px monospace;text-shadow:0 0 3px #000;${css}`;
    document.body.append(el);
    return el;
  };
  const ammo = make("right:18px;bottom:14px;font-size:22px;text-align:right;white-space:pre");
  const health = make("left:18px;bottom:14px;font-size:22px");
  const marker = make("left:50%;top:50%;transform:translate(-50%,-50%);font-size:22px");
  const damage = make("inset:0;box-shadow:inset 0 0 120px #900;opacity:0");
  const centre = make("left:50%;top:62%;transform:translateX(-50%)");
  let markerLeft = 0, damageLeft = 0, lastHealth = 100;

  return {
    hit(head: boolean, killed: boolean) {
      marker.textContent = "✕";
      marker.style.color = killed ? "#f44" : head ? "#fd4" : "#fff";
      markerLeft = 0.15;
    },
    update(gun: GunState, hp: number, dt: number) {
      if (hp < lastHealth) damageLeft = 0.4;
      const hurt = hp < lastHealth;
      lastHealth = hp;
      ammo.textContent = `${gun.ammo} / ${gun.reserve}`;
      health.textContent = `HP ${hp}`;
      centre.textContent = hp <= 0 ? "You are out until the next round" : gun.reload > 0 ? "Reloading…" : gun.ammo === 0 ? (gun.reserve ? "Press R to reload" : "Out of ammo") : "";
      marker.style.opacity = (markerLeft -= dt) > 0 ? "1" : "0";
      damage.style.opacity = String(Math.max(0, (damageLeft -= dt) / 0.4));
      return hurt;
    },
  };
}
