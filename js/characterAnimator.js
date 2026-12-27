/**
 * Character Animation State Machine for TRACKRUNNER.
 * Drives smooth blending across character-specific IDLE personalities, RUN, SPRINT,
 * JUMP, LANDING, SLIDE, TURN, COLLISION, and GAME_OVER, plus secondary motion for
 * scarves, coattails, capes, wings, and orbiting cyber-prisms.
 */

import * as THREE from 'three';

export const ANIM_STATES = Object.freeze({
    IDLE: 'IDLE',
    RUN: 'RUN',
    SPRINT: 'SPRINT',
    JUMP: 'JUMP',
    LANDING: 'LANDING',
    SLIDE: 'SLIDE',
    COLLISION: 'COLLISION',
    GAME_OVER: 'GAME_OVER',
});

export class CharacterAnimator {
    constructor() {
        this.currentAction = null;
        this.jumpBlend = 0;
        this.slideBlend = 0;
        this.landBlend = 0;
        this.crashBlend = 0;

        this.coatAngle = 0;
        this.coatVel = 0;
        this.coatSway = 0;
        this.idleTime = 0;

        // Reusable scratch objects (zero per-frame allocations)
        this._qWorldDelta = new THREE.Quaternion();
        this._qWorldBone = new THREE.Quaternion();
        this._qWorldParent = new THREE.Quaternion();
        this._qLocalTarget = new THREE.Quaternion();
        this._axisX = new THREE.Vector3(1, 0, 0);
        this._axisY = new THREE.Vector3(0, 1, 0);
        this._axisZ = new THREE.Vector3(0, 0, 1);
    }

    reset(instance) {
        this.currentAction = null;
        this.jumpBlend = 0;
        this.slideBlend = 0;
        this.landBlend = 0;
        this.crashBlend = 0;
        this.coatAngle = 0;
        this.coatVel = 0;
        this.coatSway = 0;
        this.idleTime = 0;

        if (instance?.actions?.Idle) {
            instance.actions.Idle.reset().play();
            this.currentAction = instance.actions.Idle;
        }
    }

    #crossFadeTo(instance, name, duration = 0.18) {
        const next = instance?.actions?.[name];
        if (!next || next === this.currentAction) return;
        next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
        if (this.currentAction) {
            this.currentAction.crossFadeTo(next, duration, true);
        }
        this.currentAction = next;
    }

    #rotateBoneWorld(bone, worldAxis, angle) {
        if (!bone || Math.abs(angle) < 0.0005) return;
        bone.updateMatrixWorld(false);
        bone.parent.getWorldQuaternion(this._qWorldParent);
        bone.getWorldQuaternion(this._qWorldBone);
        this._qWorldDelta.setFromAxisAngle(worldAxis, angle);
        this._qWorldBone.premultiply(this._qWorldDelta);
        this._qLocalTarget.copy(this._qWorldParent).invert().multiply(this._qWorldBone);
        bone.quaternion.copy(this._qLocalTarget);
        bone.updateMatrixWorld(false);
    }

    updateIdle(instance, rigGroup, dt) {
        if (!instance) return;
        this.idleTime += dt;

        if (instance.isGLB && instance.mixer) {
            this.#crossFadeTo(instance, 'Idle', 0.22);
            instance.mixer.update(dt);

            const b = instance.bones;
            const t = this.idleTime;
            const style = instance.charDef.idleStyle;

            // Character-unique idle personalities
            if (style === 'sprinter_coil') {
                // VEX: coiled forward lean, scanning turn
                this.#rotateBoneWorld(b.mixamorigSpine1, this._axisX, -0.18);
                this.#rotateBoneWorld(b.mixamorigHead, this._axisY, Math.sin(t * 1.4) * 0.18);
            } else if (style === 'tech_holo_check') {
                // KIRA: raises left wrist subtly to check holographic display
                this.#rotateBoneWorld(b.mixamorigLeftArm, this._axisX, 0.35 + Math.sin(t * 2) * 0.04);
                this.#rotateBoneWorld(b.mixamorigHead, this._axisY, 0.18 + Math.sin(t * 1.2) * 0.08);
            } else if (style === 'armored_guard') {
                // ZERO: broad defensive shoulder brace
                this.#rotateBoneWorld(b.mixamorigSpine1, this._axisY, 0.12);
                this.#rotateBoneWorld(b.mixamorigLeftArm, this._axisZ, -0.18);
                this.#rotateBoneWorld(b.mixamorigRightArm, this._axisZ, 0.18);
            } else if (style === 'energetic_bounce') {
                // RYDER: rhythmic synth-beat bounce
                rigGroup.position.y = Math.abs(Math.sin(t * 3.8)) * 0.04;
                this.#rotateBoneWorld(b.mixamorigHead, this._axisX, Math.sin(t * 7.6) * 0.05);
            } else if (style === 'acrobat_poise') {
                // AKIRA: light poised tilt & subtle head sway
                this.#rotateBoneWorld(b.mixamorigSpine1, this._axisZ, Math.sin(t * 1.5) * 0.06);
                this.#rotateBoneWorld(b.mixamorigHead, this._axisY, Math.sin(t * 1.1) * 0.15);
            } else if (style === 'stealth_crouch') {
                // GHOST: lowered silent sentinel crouch
                rigGroup.position.y = -0.08;
                this.#rotateBoneWorld(b.mixamorigSpine1, this._axisX, -0.22);
                this.#rotateBoneWorld(b.mixamorigHead, this._axisY, Math.sin(t * 1.8) * 0.25);
            } else if (style === 'floating_grace') {
                // NOVA: graceful poise & slight arm lift
                this.#rotateBoneWorld(b.mixamorigLeftArm, this._axisZ, -0.16);
                this.#rotateBoneWorld(b.mixamorigRightArm, this._axisZ, 0.16);
                this.#rotateBoneWorld(b.mixamorigHead, this._axisY, Math.sin(t * 1.0) * 0.12);
            } else if (style === 'cyber_sentinel' || style === 'apex_levitate_poise') {
                // PHANTOM & CYBER-X: imposing poised scan + slight hover float for CYBER-X
                if (style === 'apex_levitate_poise') {
                    rigGroup.position.y = 0.06 + Math.sin(t * 2.8) * 0.04;
                }
                this.#rotateBoneWorld(b.mixamorigSpine1, this._axisY, Math.sin(t * 0.9) * 0.1);
                this.#rotateBoneWorld(b.mixamorigHead, this._axisY, Math.sin(t * 1.5) * 0.2);
            } else {
                // NEXUS: relaxed scan
                this.#rotateBoneWorld(b.mixamorigHead, this._axisY, Math.sin(t * 1.2) * 0.16);
            }

            this.#updateAttachments(instance, dt, 0, Math.sin(t * 2.0) * 0.04, 0, 0);
        } else if (instance.fallbackParts) {
            rigGroup.position.y = Math.sin(this.idleTime * 2.5) * 0.03;
            instance.fallbackParts.lLeg.rotation.x = 0;
            instance.fallbackParts.rLeg.rotation.x = 0;
        }
    }

    updateCountdown(instance, rigGroup, dt, speed) {
        if (!instance) return;
        if (instance.isGLB && instance.mixer) {
            this.#crossFadeTo(instance, 'Run', 0.2);
            if (instance.actions.Run) instance.actions.Run.timeScale = 0.88;
            instance.mixer.update(dt);
            rigGroup.position.set(0, 0, 0);
            rigGroup.rotation.set(0, 0, 0);
            this.#updateAttachments(instance, dt, speed * 0.5, 0, 0, 0);
        }
    }

    updateGameplay(instance, rigGroup, state, dt, worldSpeed, params) {
        if (!instance) return;

        const { bankAngle, vy, runPhase, crashTimer, sliding, grounded } = params;

        if (state === 'COLLISION' || state === 'GAME_OVER') {
            this.crashBlend = Math.min(1, crashTimer * 3.4);
            if (instance.isGLB && instance.mixer) {
                if (instance.actions.Run) {
                    instance.actions.Run.timeScale = Math.max(0.05, 1 - this.crashBlend);
                }
                instance.mixer.update(dt);
                rigGroup.position.set(0, Math.sin(this.crashBlend * Math.PI) * 0.42 - this.crashBlend * 0.48, this.crashBlend * 0.65);
                rigGroup.rotation.set(-this.crashBlend * 1.15, 0, this.crashBlend * 0.42);
                const b = instance.bones;
                this.#rotateBoneWorld(b.mixamorigSpine1, this._axisX, 0.45 * this.crashBlend);
                this.#rotateBoneWorld(b.mixamorigLeftArm, this._axisZ, -0.8 * this.crashBlend);
                this.#rotateBoneWorld(b.mixamorigRightArm, this._axisZ, 0.8 * this.crashBlend);
                this.#updateAttachments(instance, dt, 0, 0, 0, runPhase);
            } else {
                rigGroup.position.y = Math.max(0.25, Math.sin(this.crashBlend * Math.PI) * 0.75);
                rigGroup.rotation.x = -this.crashBlend * 1.45;
            }
            return;
        }

        const bSpeed = 1 - Math.exp(-16 * dt);
        this.jumpBlend += ((state === ANIM_STATES.JUMP ? 1 : 0) - this.jumpBlend) * bSpeed;
        this.slideBlend += ((state === ANIM_STATES.SLIDE ? 1 : 0) - this.slideBlend) * bSpeed;
        this.landBlend += ((state === ANIM_STATES.LANDING ? 1 : 0) - this.landBlend) * bSpeed;

        if (instance.isGLB && instance.mixer) {
            this.#crossFadeTo(instance, 'Run', 0.16);
            if (instance.actions.Run) {
                const speedNorm = THREE.MathUtils.clamp(worldSpeed / 22, 0.9, 1.68);
                const scale = sliding ? 0.25 : !grounded ? 0.38 : speedNorm * (state === ANIM_STATES.SPRINT ? 1.1 : 1.0);
                instance.actions.Run.timeScale = scale;
            }
            instance.mixer.update(dt);

            rigGroup.rotation.set(0, 0, bankAngle * (1 - this.slideBlend * 0.4));
            const slideOffsetY = -0.56 * this.slideBlend - 0.1 * this.landBlend;
            rigGroup.position.set(0, slideOffsetY, 0);

            const b = instance.bones;
            const sprintLean = THREE.MathUtils.clamp((worldSpeed - 22) * 0.006, 0, 0.15);
            const turnYaw = THREE.MathUtils.clamp(bankAngle * -1.15, -0.36, 0.36);

            this.#rotateBoneWorld(b.mixamorigSpine1, this._axisY, turnYaw);
            this.#rotateBoneWorld(b.mixamorigSpine1, this._axisX, -sprintLean);
            this.#rotateBoneWorld(b.mixamorigHead, this._axisY, turnYaw * 0.65);

            if (this.jumpBlend > 0.01) {
                const j = this.jumpBlend;
                const rise = THREE.MathUtils.clamp(vy * 0.025, -0.2, 0.22);
                this.#rotateBoneWorld(b.mixamorigSpine, this._axisX, rise * j);
                this.#rotateBoneWorld(b.mixamorigLeftUpLeg, this._axisX, 0.78 * j);
                this.#rotateBoneWorld(b.mixamorigLeftLeg, this._axisX, -1.12 * j);
                this.#rotateBoneWorld(b.mixamorigRightUpLeg, this._axisX, -0.28 * j);
                this.#rotateBoneWorld(b.mixamorigRightLeg, this._axisX, -0.52 * j);
                this.#rotateBoneWorld(b.mixamorigLeftArm, this._axisZ, -0.55 * j);
                this.#rotateBoneWorld(b.mixamorigRightArm, this._axisZ, 0.55 * j);
            }

            if (this.landBlend > 0.01) {
                const l = this.landBlend;
                this.#rotateBoneWorld(b.mixamorigSpine1, this._axisX, -0.28 * l);
                this.#rotateBoneWorld(b.mixamorigLeftUpLeg, this._axisX, 0.48 * l);
                this.#rotateBoneWorld(b.mixamorigLeftLeg, this._axisX, -0.78 * l);
                this.#rotateBoneWorld(b.mixamorigRightUpLeg, this._axisX, 0.48 * l);
                this.#rotateBoneWorld(b.mixamorigRightLeg, this._axisX, -0.78 * l);
            }

            if (this.slideBlend > 0.01) {
                const s = this.slideBlend;
                this.#rotateBoneWorld(b.mixamorigHips, this._axisX, 0.65 * s);
                this.#rotateBoneWorld(b.mixamorigSpine1, this._axisX, 0.35 * s);
                this.#rotateBoneWorld(b.mixamorigHead, this._axisX, -0.55 * s);
                this.#rotateBoneWorld(b.mixamorigRightUpLeg, this._axisX, 0.92 * s);
                this.#rotateBoneWorld(b.mixamorigRightLeg, this._axisX, 0.25 * s);
                this.#rotateBoneWorld(b.mixamorigLeftUpLeg, this._axisX, 0.15 * s);
                this.#rotateBoneWorld(b.mixamorigLeftLeg, this._axisX, -1.25 * s);
                this.#rotateBoneWorld(b.mixamorigLeftArm, this._axisZ, -0.7 * s);
                this.#rotateBoneWorld(b.mixamorigRightArm, this._axisZ, 0.7 * s);
            }

            this.#updateAttachments(instance, dt, worldSpeed, bankAngle, vy, runPhase);
        } else if (instance.fallbackParts) {
            const swing = Math.sin(runPhase) * 0.85;
            rigGroup.position.y = sliding ? -0.48 : Math.abs(Math.sin(runPhase)) * 0.08;
            rigGroup.rotation.set(sliding ? 0.85 : 0, 0, bankAngle);
            instance.fallbackParts.lLeg.rotation.x = grounded ? swing : -0.5;
            instance.fallbackParts.rLeg.rotation.x = grounded ? -swing : 0.35;
        }
    }

    #updateAttachments(instance, dt, worldSpeed, bankAngle, vy, runPhase) {
        if (instance.coatFlaps && instance.coatFlaps.length) {
            const speedLift = THREE.MathUtils.clamp(worldSpeed * 0.016, 0.04, 0.75);
            const vyLift = THREE.MathUtils.clamp(-vy * 0.035, -0.35, 0.45);
            const target = speedLift + vyLift + Math.sin(runPhase * 2) * 0.09;
            const accel = (target - this.coatAngle) * 62 - this.coatVel * 9.5;
            this.coatVel += accel * dt;
            this.coatAngle = THREE.MathUtils.clamp(this.coatAngle + this.coatVel * dt, -0.25, 1.1);
            this.coatSway += (bankAngle * 0.85 - this.coatSway) * (1 - Math.exp(-10 * dt));

            for (const flap of instance.coatFlaps) {
                const sc = flap.scale || 1.0;
                flap.pivot.rotation.x = -(this.coatAngle * sc + (flap.baseX || 0));
                flap.pivot.rotation.z = flap.side * 0.08 + this.coatSway;
            }
        }

        if (instance.orbiters && instance.orbiters.length) {
            for (const orb of instance.orbiters) {
                orb.rotation.y += dt * 2.2;
            }
        }

        if (instance.animatedParts && instance.animatedParts.length) {
            const now = performance.now() * 0.001;
            for (const part of instance.animatedParts) {
                if (part.mode === 'spinZ') {
                    part.mesh.rotation.z += dt * part.speed;
                } else if (part.mode === 'pulse') {
                    part.mesh.scale.setScalar(1 + Math.sin(now * part.speed) * 0.08);
                } else if (part.mode === 'wingFlap') {
                    part.mesh.rotation.y = part.side * Math.sin(now * part.speed) * 0.14;
                }
            }
        }
    }
}
