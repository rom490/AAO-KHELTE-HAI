import { interpolate, type Pose } from "@game/shared";

export const MAX_REWIND_MS = 400;

/** Pose at the time the shooter reports seeing, never further back than the limit. */
export function rewind(history: readonly Pose[], view: number, now: number) {
  const time = view > 0 ? Math.min(now, Math.max(now - MAX_REWIND_MS, view)) : now;
  return interpolate(history, time);
}
