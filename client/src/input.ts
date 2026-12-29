/** Keyboard, mouse look and pointer lock. No movement or camera logic here. */
export function createInput(canvas: HTMLCanvasElement, onActive: (active: boolean, note: string) => void) {
  const keys = new Set<string>();
  const look = { yaw: 0, pitch: 0 };
  let jumpQueued = false, fireQueued = false, reloadQueued = false, fireHeld = false, adsHeld = false;
  let active = false;
  let sensitivity = 1;
  const maxPitch = (85 * Math.PI) / 180;

  const clear = () => { keys.clear(); jumpQueued = fireQueued = reloadQueued = fireHeld = adsHeld = false; };

  async function lock() {
    (document.activeElement as HTMLElement | null)?.blur();
    try {
      try {
        await canvas.requestPointerLock({ unadjustedMovement: true });
      } catch (error) {
        if ((error as Error).name !== "NotSupportedError") throw error;
        await canvas.requestPointerLock();
      }
    } catch {
      // Browsers refuse to re-lock for about a second after Esc.
      onActive(false, "Mouse not captured. Click again.");
    }
  }

  canvas.addEventListener("click", () => { if (!active) void lock(); });
  document.addEventListener("pointerlockchange", () => {
    active = document.pointerLockElement === canvas;
    clear();
    onActive(active, "");
  });
  document.addEventListener("mousemove", (e) => {
    if (!active) return;
    // Some browsers report a single huge delta right after locking.
    if (Math.abs(e.movementX) > 500 || Math.abs(e.movementY) > 500) return;
    look.yaw = (look.yaw + e.movementX * 0.002 * sensitivity) % (Math.PI * 2);
    look.pitch = Math.max(-maxPitch, Math.min(maxPitch, look.pitch + e.movementY * 0.002 * sensitivity));
  });
  window.addEventListener("keydown", (e) => {
    if (!active) return;
    e.preventDefault();
    keys.add(e.code);
    if (e.code === "Space" && !e.repeat) jumpQueued = true;
    if (e.code === "KeyR" && !e.repeat) reloadQueued = true;
  });
  // The click that captures the mouse does not fire: it arrives before `active`.
  document.addEventListener("mousedown", (e) => {
    if (!active) return;
    if (e.button === 0) fireHeld = fireQueued = true;
    if (e.button === 2) adsHeld = true;
  });
  document.addEventListener("mouseup", (e) => {
    if (e.button === 0) fireHeld = false;
    if (e.button === 2) adsHeld = false;
  });
  window.addEventListener("keyup", (e) => keys.delete(e.code));
  const lost = () => { clear(); if (active) document.exitPointerLock(); };
  window.addEventListener("blur", lost);
  document.addEventListener("visibilitychange", () => { if (document.hidden) lost(); });

  const axis = (positive: string, negative: string) => Number(keys.has(positive)) - Number(keys.has(negative));

  return {
    look,
    active: () => active,
    aiming: () => adsHeld,
    sensitivity: (value: number) => (sensitivity = value),
    /** Input for one simulation step. Quick presses are kept until a step consumes them. */
    sample() {
      const jump = jumpQueued, reload = reloadQueued, fire = fireHeld || fireQueued;
      jumpQueued = reloadQueued = fireQueued = false;
      return {
        forward: axis("KeyW", "KeyS"), right: axis("KeyD", "KeyA"), yaw: look.yaw, pitch: look.pitch,
        jump, crouch: keys.has("KeyC"), fire, reload, ads: adsHeld, use: keys.has("KeyE"),
      };
    },
  };
}
