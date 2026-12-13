/**
 * Facing: which way a flat bot points, faked in 2.5D. The body stays flat; the eyes ride on an
 * imagined sphere behind it, so a turned bot shows its eyes slid toward one side, the near eye full
 * width and the far one squeezed, and from the back no eyes at all. A spring moves between poses.
 *
 * Not in the Bots app: this is a prototype that lives here first.
 */
import { CENTER } from "./shapes.js";

/** Named directions. "left" and "right" are as the viewer sees them. */
export const BOT_FACINGS = [
  "front",
  "quarter-left",
  "quarter-right",
  "left",
  "right",
  "back",
] as const;
export type BotFacing = (typeof BOT_FACINGS)[number];

/** Yaw in degrees for each named direction: 0 faces the viewer, positive turns to the viewer's right. */
export const FACING_YAW: Readonly<Record<BotFacing, number>> = {
  front: 0,
  "quarter-left": -40,
  "quarter-right": 40,
  left: -75,
  right: 75,
  back: 180,
};

/** A pose in degrees. `yaw` turns about the vertical axis; positive `pitch` tips the face down. */
export interface BotPose {
  yaw: number;
  pitch: number;
}

/** Degrees of yaw for a named direction or a number of degrees. Unknown names face front. */
export function facingYaw(facing: BotFacing | number | undefined): number {
  if (typeof facing === "number") return Number.isFinite(facing) ? facing : 0;
  return (facing && FACING_YAW[facing]) ?? 0;
}

/** Radius of the imagined head the eyes sit on, in viewBox units. Smaller keeps a 3/4 face inward. */
export const FACE_RADIUS = 70;
const DEG = Math.PI / 180;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export interface EyeProjection {
  /** Where the eye's centre lands, in viewBox units. */
  x: number;
  y: number;
  /** Foreshortening of the eye glyph on each axis, 0..1. */
  sx: number;
  sy: number;
  /** False once the eye has gone round the side, out of view. */
  visible: boolean;
}

/** Projects an eye drawn at (x, y) on a front-facing bot to where it shows at `pose`. */
export function projectEye(x: number, y: number, pose: BotPose): EyeProjection {
  const a = Math.asin(clamp((x - CENTER) / FACE_RADIUS, -0.95, 0.95)) + pose.yaw * DEG;
  const b = Math.asin(clamp((y - CENTER) / FACE_RADIUS, -0.95, 0.95)) + pose.pitch * DEG;
  const zx = Math.cos(a);
  const zy = Math.cos(b);
  return {
    x: CENTER + FACE_RADIUS * Math.sin(a),
    y: CENTER + FACE_RADIUS * Math.sin(b),
    sx: Math.max(zx, 0),
    sy: Math.max(zy, 0),
    // A sliver at the very edge reads as a glitch, so the eye goes a little before the horizon.
    visible: zx > 0.12 && zy > 0.12,
  };
}

/** True when the pose is (a whole number of turns from) straight ahead. */
export function isFront(pose: BotPose): boolean {
  const y = ((pose.yaw % 360) + 360) % 360;
  return (y < 0.05 || y > 359.95) && Math.abs(pose.pitch) < 0.05;
}

export interface BodyPose {
  /** CSS transform for the body group, or "" at rest. */
  transform: string;
  /** Brightness for the back of the body, 1 when the face shows. */
  shade: number;
}

/**
 * The body's part of a pose. It narrows a little side-on and darkens from behind; while turning it
 * leans into the turn and hops on fast ones. `vel` is degrees per second.
 */
export function bodyPose(pose: BotPose, vel: BotPose): BodyPose {
  const c = Math.cos(pose.yaw * DEG);
  const sx = 0.86 + 0.14 * Math.abs(c);
  const sy = 1 - 0.05 * Math.abs(Math.sin(pose.pitch * DEG));
  const lean = clamp(vel.yaw / 140, -9, 9);
  const hop = clamp((Math.abs(vel.yaw) - 250) / 70, 0, 12);
  const dip = clamp(vel.pitch / 60, -5, 5);
  const f2 = (n: number) => n.toFixed(2);
  const parts: string[] = [];
  if (hop > 0.05 || Math.abs(dip) > 0.05) parts.push(`translateY(${f2(dip - hop)}px)`);
  if (Math.abs(lean) > 0.05) parts.push(`rotate(${f2(lean)}deg)`);
  if (sx < 0.9995 || sy < 0.9995) parts.push(`scale(${sx.toFixed(3)},${sy.toFixed(3)})`);
  return { transform: parts.join(" "), shade: c < 0 ? 1 + 0.18 * c : 1 };
}

export interface PoseDriver {
  /** The pose now. */
  pose(): BotPose;
  /** Springs to `pose` and holds it, or jumps there with `snap`. */
  target(pose: BotPose, snap?: boolean): void;
  /** Sets the pose directly each frame (for clips); `null` hands back to the spring. */
  drive(pose: BotPose | null): void;
  stop(): void;
}

/** Under-damped a touch, so a turn overshoots and settles. */
const OMEGA = 13;
const ZETA = 0.62;

/** Runs the spring and calls `apply` with each new pose and its velocity (degrees per second). */
export function createPoseDriver(apply: (pose: BotPose, vel: BotPose) => void): PoseDriver {
  let cur: BotPose = { yaw: 0, pitch: 0 };
  let vel: BotPose = { yaw: 0, pitch: 0 };
  let goal: BotPose = { yaw: 0, pitch: 0 };
  let driven = false;
  let lastDrive = 0;
  let raf = 0;
  let last = 0;

  const settled = () =>
    Math.abs(goal.yaw - cur.yaw) < 0.1 &&
    Math.abs(goal.pitch - cur.pitch) < 0.1 &&
    Math.abs(vel.yaw) < 2 &&
    Math.abs(vel.pitch) < 2;

  const step = (now: number) => {
    raf = 0;
    let dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    while (dt > 0) {
      const h = Math.min(dt, 1 / 240);
      dt -= h;
      for (const k of ["yaw", "pitch"] as const) {
        const a = -OMEGA * OMEGA * (cur[k] - goal[k]) - 2 * ZETA * OMEGA * vel[k];
        vel[k] += a * h;
        cur[k] += vel[k] * h;
      }
    }
    if (settled()) {
      cur = { ...goal };
      vel = { yaw: 0, pitch: 0 };
      apply(cur, vel);
      return;
    }
    apply(cur, vel);
    raf = requestAnimationFrame(step);
  };
  const run = () => {
    if (raf || driven) return;
    if (settled()) {
      cur = { ...goal };
      apply(cur, { yaw: 0, pitch: 0 });
      return;
    }
    last = performance.now();
    raf = requestAnimationFrame(step);
  };
  // Take the short way round: a bot facing 350 degrees heads for 0 via 360, not back through 180.
  const wrapToward = (p: BotPose) => {
    cur = { ...cur, yaw: cur.yaw - 360 * Math.round((cur.yaw - p.yaw) / 360) };
  };

  return {
    pose: () => ({ ...cur }),
    target(p, snap) {
      goal = { ...p };
      if (driven) return;
      if (snap) {
        cancelAnimationFrame(raf);
        raf = 0;
        cur = { ...goal };
        vel = { yaw: 0, pitch: 0 };
        apply(cur, vel);
        return;
      }
      wrapToward(goal);
      run();
    },
    drive(p) {
      const now = performance.now();
      if (!p) {
        if (!driven) return;
        driven = false;
        wrapToward(goal);
        run();
        return;
      }
      cancelAnimationFrame(raf);
      raf = 0;
      const dt = (now - lastDrive) / 1000;
      vel =
        driven && dt > 0 && dt < 0.1
          ? { yaw: (p.yaw - cur.yaw) / dt, pitch: (p.pitch - cur.pitch) / dt }
          : { yaw: 0, pitch: 0 };
      driven = true;
      lastDrive = now;
      cur = { ...p };
      apply(cur, vel);
    },
    stop() {
      cancelAnimationFrame(raf);
      raf = 0;
      driven = false;
    },
  };
}
