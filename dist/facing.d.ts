/** Named directions. "left" and "right" are as the viewer sees them. */
export declare const BOT_FACINGS: readonly ["front", "quarter-left", "quarter-right", "left", "right", "back"];
export type BotFacing = (typeof BOT_FACINGS)[number];
/** Yaw in degrees for each named direction: 0 faces the viewer, positive turns to the viewer's right. */
export declare const FACING_YAW: Readonly<Record<BotFacing, number>>;
/** A pose in degrees. `yaw` turns about the vertical axis; positive `pitch` tips the face down. */
export interface BotPose {
    yaw: number;
    pitch: number;
}
/** Degrees of yaw for a named direction or a number of degrees. Unknown names face front. */
export declare function facingYaw(facing: BotFacing | number | undefined): number;
/** Radius of the imagined head the eyes sit on, in viewBox units. Smaller keeps a 3/4 face inward. */
export declare const FACE_RADIUS = 70;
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
export declare function projectEye(x: number, y: number, pose: BotPose): EyeProjection;
/** True when the pose is (a whole number of turns from) straight ahead. */
export declare function isFront(pose: BotPose): boolean;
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
export declare function bodyPose(pose: BotPose, vel: BotPose): BodyPose;
export interface PoseDriver {
    /** The pose now. */
    pose(): BotPose;
    /** Springs to `pose` and holds it, or jumps there with `snap`. */
    target(pose: BotPose, snap?: boolean): void;
    /** Sets the pose directly each frame (for clips); `null` hands back to the spring. */
    drive(pose: BotPose | null): void;
    stop(): void;
}
/** Runs the spring and calls `apply` with each new pose and its velocity (degrees per second). */
export declare function createPoseDriver(apply: (pose: BotPose, vel: BotPose) => void): PoseDriver;
