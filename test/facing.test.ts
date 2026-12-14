import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BOT_FACINGS,
  bodyPose,
  createPoseDriver,
  facingYaw,
  isFront,
  projectEye,
} from "../src/facing.js";
import { BOT_CLIPS } from "../src/motion.js";
import { CENTER, EYES } from "../src/shapes.js";
import { mountBot } from "../src/vanilla.js";

let reduced = false;
let host: HTMLDivElement;

beforeEach(() => {
  vi.useFakeTimers();
  window.matchMedia = ((q: string) => ({
    matches: reduced && q.includes("reduce"),
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
  host = document.createElement("div");
  document.body.append(host);
});
afterEach(() => {
  reduced = false;
  host.remove();
  vi.useRealTimers();
});

const advance = (ms: number) => vi.advanceTimersByTime(ms);
const face = () => host.querySelector(".fpb-face") as SVGGElement;
const clip = () => host.querySelector(".fpb-eyeclip") as SVGGElement;
const shape = () => host.querySelector(".fpb-shape") as SVGPathElement;
const eyeGroups = () => [...host.querySelectorAll(".fpb-eye > g")];
const shown = () => eyeGroups().filter((g) => g.getAttribute("opacity") !== "0").length;
const atRest = () =>
  face().style.transform === "" && shape().style.filter === "" && clip().style.clipPath === "";

describe("facing math", () => {
  it("names the six directions and reads degrees as they are", () => {
    expect(BOT_FACINGS).toEqual([
      "front",
      "quarter-left",
      "quarter-right",
      "left",
      "right",
      "back",
    ]);
    expect(facingYaw("front")).toBe(0);
    expect(facingYaw("back")).toBe(180);
    expect(facingYaw("quarter-left")).toBeLessThan(0);
    expect(facingYaw("right")).toBeGreaterThan(facingYaw("quarter-right"));
    expect(facingYaw(123)).toBe(123);
    expect(facingYaw(Number.NaN)).toBe(0);
    expect(facingYaw(undefined)).toBe(0);
  });

  it("leaves eyes where they are when facing front, and hides them from the back", () => {
    const front = projectEye(EYES.leftCx, EYES.cy, { yaw: 0, pitch: 0 });
    expect(front.x).toBeCloseTo(EYES.leftCx);
    expect(front.y).toBeCloseTo(EYES.cy);
    expect(front.visible).toBe(true);
    for (const x of [EYES.leftCx, EYES.rightCx])
      expect(projectEye(x, EYES.cy, { yaw: 180, pitch: 0 }).visible).toBe(false);
  });

  it("slides the eyes toward the turn, with the near eye wider than the far one", () => {
    const pose = { yaw: 40, pitch: 0 };
    const left = projectEye(EYES.leftCx, EYES.cy, pose);
    const right = projectEye(EYES.rightCx, EYES.cy, pose);
    expect(left.x).toBeGreaterThan(EYES.leftCx);
    expect(right.x).toBeGreaterThan(EYES.rightCx);
    expect(left.sx).toBeGreaterThan(right.sx);
  });

  it("drops the eyes for a positive pitch", () => {
    expect(projectEye(CENTER, EYES.cy, { yaw: 0, pitch: 20 }).y).toBeGreaterThan(EYES.cy);
  });

  it("treats whole turns as front", () => {
    expect(isFront({ yaw: 360, pitch: 0 })).toBe(true);
    expect(isFront({ yaw: -720, pitch: 0 })).toBe(true);
    expect(isFront({ yaw: 30, pitch: 0 })).toBe(false);
    expect(isFront({ yaw: 0, pitch: 5 })).toBe(false);
  });

  it("leaves the body untouched at rest, and leans and hops only while turning", () => {
    const still = { yaw: 0, pitch: 0 };
    expect(bodyPose(still, still)).toEqual({ transform: "", shade: 1 });
    expect(bodyPose({ yaw: 180, pitch: 0 }, still).shade).toBeLessThan(1);
    const spinning = bodyPose({ yaw: 90, pitch: 0 }, { yaw: 900, pitch: 0 });
    expect(spinning.transform).toMatch(/translateY\(-/);
    expect(spinning.transform).toMatch(/rotate\(\d/);
  });

  it("springs to a target, settles exactly on it, and takes the short way round", () => {
    const seen: number[] = [];
    const d = createPoseDriver((p) => seen.push(p.yaw));
    d.target({ yaw: 90, pitch: 0 });
    advance(3000);
    expect(d.pose()).toEqual({ yaw: 90, pitch: 0 });
    // Under-damped: it overshoots before settling.
    expect(Math.max(...seen)).toBeGreaterThan(90);

    d.drive({ yaw: 350, pitch: 0 });
    d.target({ yaw: 0, pitch: 0 });
    d.drive(null);
    advance(3000);
    expect(d.pose()).toEqual({ yaw: 0, pitch: 0 });
    // From 350 it went up through 360 (shown as 0 after wrapping), never back down through 180.
    expect(seen.filter((y) => y > 100 && y < 260)).toHaveLength(0);
  });
});

describe("mountBot facing", () => {
  it("draws a front-facing bot exactly as before", () => {
    mountBot(host, { shape: "hex", color: "blue" });
    expect(atRest()).toBe(true);
    expect(eyeGroups()[0]?.getAttribute("transform")).not.toContain("scale");
    expect(host.querySelector("clipPath")).toBeNull();
  });

  it("starts in the facing it is given: from the back, no eyes and a darker body", () => {
    mountBot(host, { shape: "hex", color: "blue", facing: "back" });
    expect(shown()).toBe(0);
    expect(shape().style.filter).toMatch(/brightness\(0\.\d+\)/);
    expect(clip().style.clipPath).toMatch(/^url\("?#fpb\d+-clip"?\)$/);
    expect(host.querySelector("clipPath")).not.toBeNull();
  });

  it("shows one eye side-on and both from three-quarters", () => {
    mountBot(host, { shape: "hex", color: "blue", facing: "quarter-right" });
    expect(shown()).toBe(2);
    mountBot(host, { shape: "hex", color: "blue", facing: "right", identity: "a" });
    expect(shown()).toBe(1);
  });

  it("turns to a new facing with face(), and back to the untouched front", () => {
    const bot = mountBot(host, { shape: "hex", color: "blue" });
    bot.face("back");
    advance(3000);
    expect(shown()).toBe(0);
    bot.face("front");
    advance(3000);
    expect(shown()).toBe(2);
    expect(atRest()).toBe(true);
  });

  it("keeps its facing through update()", () => {
    const bot = mountBot(host, { shape: "hex", color: "blue", facing: "back" });
    bot.update({ shape: "heart", color: "red", facing: "back" });
    expect(shown()).toBe(0);
  });

  it("snaps to the new facing under reduced motion", () => {
    reduced = true;
    const bot = mountBot(host, { shape: "hex", color: "blue" });
    bot.face("back");
    expect(shown()).toBe(0);
  });

  it("turns toward its gaze only with turnToLook", () => {
    const plain = mountBot(host, { shape: "hex", color: "blue" });
    plain.look(1, 0);
    advance(3000);
    expect(atRest()).toBe(true);

    const turning = mountBot(host, { shape: "hex", color: "blue", turnToLook: true });
    turning.look(1, 0);
    advance(3000);
    expect(clip().style.clipPath).not.toBe("");
    expect(face().style.transform).toContain("scale");
    turning.look();
    advance(3000);
    expect(atRest()).toBe(true);
  });

  it("plays the turning clips and comes back to its own facing", () => {
    for (const name of ["turn", "nod", "shake", "lookback"] as const) {
      expect(BOT_CLIPS).toContain(name);
      const bot = mountBot(host, { shape: "hex", color: "blue", identity: name });
      bot.play(name);
      advance(250);
      expect(atRest()).toBe(false);
      advance(5000);
      expect(atRest()).toBe(true);
      expect(shown()).toBe(2);
      bot.destroy();
    }
  });

  it("comes back to a held facing after a clip, not to the front", () => {
    const bot = mountBot(host, { shape: "hex", color: "blue", facing: "back" });
    bot.play("shake");
    advance(5000);
    expect(shown()).toBe(0);
    expect(shape().style.filter).not.toBe("");
  });
});
