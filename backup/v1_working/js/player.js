/**
 * Articulated procedural 3D cyber-runner character for TRACKRUNNER.
 * Features lane smoothing, responsive jump + fast-fall, sliding pose, running kinematics,
 * crash animation, and visual power-up auras.
 */

import * as THREE from 'three';
import { LANES, PLAYER_CONFIG, POWERUP_TYPES } from './config.js';

export class Player {
    constructor(scene, particles, audio) {
        this.scene = scene;
        this.particles = particles;
        this.audio = audio;

        this.group = new THREE.Group();
        this.rig = new THREE.Group();
        this.group.add(this.rig);

        this.lane = LANES.CENTER;
        this.targetX = LANES.POSITIONS[1];
        this.x = 0;
        this.y = 0;
        this.vy = 0;
        this.grounded = true;

        this.sliding = false;
        this.slideTimer = 0;
        this.fastFalling = false;

        this.jumpBufferTimer = 0;
        this.slideBufferTimer = 0;

        this.runPhase = 0;
        this.lastStepHalf = -1;
        this.squashY = 1;
        this.squashXZ = 1;
        this.bankAngle = 0;

        this.invulnTimer = 0;
        this.crashed = false;
        this.crashTimer = 0;

        this.geometries = [];
        this.materials = [];

        this.#buildCharacter();
        this.#buildPowerUpAuras();

        this.scene.add(this.group);
    }

    #trackGeo(geo) {
        this.geometries.push(geo);
        return geo;
    }

    #trackMat(mat) {
        this.materials.push(mat);
        return mat;
    }

    #buildCharacter() {
        const suitDark = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0x101c33,
                roughness: 0.42,
                metalness: 0.55,
            })
        );
        const suitMid = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0x243b61,
                roughness: 0.35,
                metalness: 0.65,
            })
        );
        const neonCyan = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0x00ffff,
                emissive: 0x00d9ff,
                emissiveIntensity: 1.5,
                roughness: 0.2,
                metalness: 0.3,
            })
        );
        const visorMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0x7df9ff,
                emissive: 0x00e5ff,
                emissiveIntensity: 2.0,
                roughness: 0.12,
                metalness: 0.8,
            })
        );
        const bootSoleMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0x00ffff,
                emissive: 0x00b4ff,
                emissiveIntensity: 1.2,
            })
        );

        // Torso assembly (hips around y = 0.96)
        this.torsoGroup = new THREE.Group();
        this.torsoGroup.position.set(0, 0.98, 0);
        this.rig.add(this.torsoGroup);

        // Chest armor
        const chest = new THREE.Mesh(this.#trackGeo(new THREE.BoxGeometry(0.56, 0.56, 0.32)), suitDark);
        chest.position.set(0, 0.26, 0);
        chest.castShadow = true;
        this.torsoGroup.add(chest);

        // Shoulder armor pads
        const shoulderGeo = this.#trackGeo(new THREE.BoxGeometry(0.76, 0.16, 0.36));
        const shoulders = new THREE.Mesh(shoulderGeo, suitMid);
        shoulders.position.set(0, 0.48, 0);
        shoulders.castShadow = true;
        this.torsoGroup.add(shoulders);

        // Waist / belt core
        const waist = new THREE.Mesh(this.#trackGeo(new THREE.BoxGeometry(0.48, 0.18, 0.28)), suitMid);
        waist.position.set(0, -0.02, 0);
        waist.castShadow = true;
        this.torsoGroup.add(waist);

        // Glowing chest reactor + back spine energy bar (prominent from 3rd-person camera!)
        const spine = new THREE.Mesh(this.#trackGeo(new THREE.BoxGeometry(0.11, 0.46, 0.08)), neonCyan);
        spine.position.set(0, 0.25, 0.17);
        this.torsoGroup.add(spine);

        const chestCore = new THREE.Mesh(this.#trackGeo(new THREE.CylinderGeometry(0.09, 0.09, 0.06, 12)), neonCyan);
        chestCore.rotation.x = Math.PI / 2;
        chestCore.position.set(0, 0.3, -0.16);
        this.torsoGroup.add(chestCore);

        // Twin sleek jetpack thruster pods on back (+Z faces camera)
        const podGeo = this.#trackGeo(new THREE.CylinderGeometry(0.07, 0.09, 0.32, 10));
        for (const side of [-1, 1]) {
            const pod = new THREE.Mesh(podGeo, suitMid);
            pod.position.set(side * 0.14, 0.29, 0.2);
            pod.rotation.x = 0.14;
            pod.castShadow = true;
            this.torsoGroup.add(pod);

            const ring = new THREE.Mesh(
                this.#trackGeo(new THREE.TorusGeometry(0.075, 0.018, 8, 16)),
                neonCyan
            );
            ring.rotation.x = Math.PI / 2 + 0.14;
            ring.position.set(side * 0.14, 0.14, 0.22);
            this.torsoGroup.add(ring);
        }

        // Head & futuristic aero-helmet
        this.headGroup = new THREE.Group();
        this.headGroup.position.set(0, 0.64, 0);
        this.torsoGroup.add(this.headGroup);

        const helmet = new THREE.Mesh(this.#trackGeo(new THREE.BoxGeometry(0.36, 0.36, 0.38)), suitDark);
        helmet.position.set(0, 0.16, 0);
        helmet.castShadow = true;
        this.headGroup.add(helmet);

        const crest = new THREE.Mesh(this.#trackGeo(new THREE.BoxGeometry(0.07, 0.1, 0.42)), neonCyan);
        crest.position.set(0, 0.35, 0.02);
        this.headGroup.add(crest);

        const visor = new THREE.Mesh(this.#trackGeo(new THREE.BoxGeometry(0.38, 0.12, 0.26)), visorMat);
        visor.position.set(0, 0.17, -0.09);
        this.headGroup.add(visor);

        // Articulated Arms
        const upperArmGeo = this.#trackGeo(new THREE.BoxGeometry(0.14, 0.32, 0.14));
        const foreArmGeo = this.#trackGeo(new THREE.BoxGeometry(0.12, 0.28, 0.12));
        const wristGeo = this.#trackGeo(new THREE.BoxGeometry(0.14, 0.06, 0.14));

        const createArm = (side) => {
            const shoulderPivot = new THREE.Group();
            shoulderPivot.position.set(side * 0.39, 0.46, 0);

            const upper = new THREE.Mesh(upperArmGeo, suitMid);
            upper.position.set(0, -0.14, 0);
            upper.castShadow = true;
            shoulderPivot.add(upper);

            const elbowPivot = new THREE.Group();
            elbowPivot.position.set(0, -0.29, 0);
            shoulderPivot.add(elbowPivot);

            const fore = new THREE.Mesh(foreArmGeo, suitDark);
            fore.position.set(0, -0.13, 0);
            fore.castShadow = true;
            elbowPivot.add(fore);

            const wrist = new THREE.Mesh(wristGeo, neonCyan);
            wrist.position.set(0, -0.23, 0);
            elbowPivot.add(wrist);

            return { shoulderPivot, elbowPivot };
        };

        this.leftArm = createArm(-1);
        this.rightArm = createArm(1);
        this.torsoGroup.add(this.leftArm.shoulderPivot);
        this.torsoGroup.add(this.rightArm.shoulderPivot);

        // Articulated Legs
        const thighGeo = this.#trackGeo(new THREE.BoxGeometry(0.19, 0.44, 0.2));
        const shinGeo = this.#trackGeo(new THREE.BoxGeometry(0.16, 0.42, 0.18));
        const bootGeo = this.#trackGeo(new THREE.BoxGeometry(0.19, 0.13, 0.32));
        const soleGeo = this.#trackGeo(new THREE.BoxGeometry(0.2, 0.04, 0.34));

        const createLeg = (side) => {
            const hipPivot = new THREE.Group();
            hipPivot.position.set(side * 0.16, 0.94, 0);

            const thigh = new THREE.Mesh(thighGeo, suitDark);
            thigh.position.set(0, -0.21, 0);
            thigh.castShadow = true;
            hipPivot.add(thigh);

            const kneeStrip = new THREE.Mesh(
                this.#trackGeo(new THREE.BoxGeometry(0.2, 0.07, 0.22)),
                neonCyan
            );
            kneeStrip.position.set(0, -0.43, 0);
            hipPivot.add(kneeStrip);

            const kneePivot = new THREE.Group();
            kneePivot.position.set(0, -0.44, 0);
            hipPivot.add(kneePivot);

            const shin = new THREE.Mesh(shinGeo, suitMid);
            shin.position.set(0, -0.21, 0);
            shin.castShadow = true;
            kneePivot.add(shin);

            const boot = new THREE.Mesh(bootGeo, suitDark);
            boot.position.set(0, -0.43, -0.05);
            boot.castShadow = true;
            kneePivot.add(boot);

            const sole = new THREE.Mesh(soleGeo, bootSoleMat);
            sole.position.set(0, -0.49, -0.05);
            kneePivot.add(sole);

            return { hipPivot, kneePivot };
        };

        this.leftLeg = createLeg(-1);
        this.rightLeg = createLeg(1);
        this.rig.add(this.leftLeg.hipPivot);
        this.rig.add(this.rightLeg.hipPivot);

        // Ground contact shadow blob for sharp depth perception even when shadows are disabled
        const shadowMat = this.#trackMat(
            new THREE.MeshBasicMaterial({
                color: 0x001528,
                transparent: true,
                opacity: 0.45,
                depthWrite: false,
            })
        );
        this.contactShadow = new THREE.Mesh(
            this.#trackGeo(new THREE.CircleGeometry(0.55, 20)),
            shadowMat
        );
        this.contactShadow.rotation.x = -Math.PI / 2;
        this.contactShadow.position.y = 0.03;
        this.group.add(this.contactShadow);
    }

    #buildPowerUpAuras() {
        // Shield bubble
        const shieldGeo = this.#trackGeo(new THREE.IcosahedronGeometry(1.24, 1));
        this.shieldMat = this.#trackMat(
            new THREE.MeshBasicMaterial({
                color: 0x00f5d4,
                wireframe: true,
                transparent: true,
                opacity: 0.55,
            })
        );
        this.shieldCoreMat = this.#trackMat(
            new THREE.MeshBasicMaterial({
                color: 0x00f5d4,
                transparent: true,
                opacity: 0.14,
                depthWrite: false,
            })
        );
        this.shieldAura = new THREE.Group();
        this.shieldAura.add(new THREE.Mesh(shieldGeo, this.shieldMat));
        this.shieldAura.add(new THREE.Mesh(this.#trackGeo(new THREE.SphereGeometry(1.2, 18, 14)), this.shieldCoreMat));
        this.shieldAura.position.set(0, 1.05, 0);
        this.shieldAura.visible = false;
        this.group.add(this.shieldAura);

        // Magnet ring
        this.magnetAura = new THREE.Mesh(
            this.#trackGeo(new THREE.TorusGeometry(0.85, 0.04, 10, 28)),
            this.#trackMat(
                new THREE.MeshBasicMaterial({
                    color: 0xe84aff,
                    transparent: true,
                    opacity: 0.85,
                })
            )
        );
        this.magnetAura.rotation.x = Math.PI / 2;
        this.magnetAura.position.set(0, 1.0, 0);
        this.magnetAura.visible = false;
        this.group.add(this.magnetAura);

        // Speed Boost jet flames + aura ring
        this.boostAura = new THREE.Group();
        const flameMat = this.#trackMat(
            new THREE.MeshBasicMaterial({
                color: 0xffa62b,
                transparent: true,
                opacity: 0.9,
            })
        );
        const flameGeo = this.#trackGeo(new THREE.ConeGeometry(0.11, 0.72, 10));
        for (const side of [-1, 1]) {
            const flame = new THREE.Mesh(flameGeo, flameMat);
            flame.rotation.x = Math.PI / 2;
            flame.position.set(side * 0.14, 1.08, 0.56);
            this.boostAura.add(flame);
        }
        this.boostAura.visible = false;
        this.rig.add(this.boostAura);

        // Coin multiplier halo
        this.multiplierAura = new THREE.Mesh(
            this.#trackGeo(new THREE.TorusGeometry(0.68, 0.035, 8, 24)),
            this.#trackMat(
                new THREE.MeshBasicMaterial({
                    color: 0x38bdf8,
                    transparent: true,
                    opacity: 0.85,
                })
            )
        );
        this.multiplierAura.position.set(0, 2.05, 0);
        this.multiplierAura.rotation.x = Math.PI / 2;
        this.multiplierAura.visible = false;
        this.group.add(this.multiplierAura);
    }

    reset() {
        this.lane = LANES.CENTER;
        this.targetX = LANES.POSITIONS[1];
        this.x = 0;
        this.y = 0;
        this.vy = 0;
        this.grounded = true;
        this.sliding = false;
        this.slideTimer = 0;
        this.fastFalling = false;
        this.jumpBufferTimer = 0;
        this.slideBufferTimer = 0;
        this.runPhase = 0;
        this.lastStepHalf = -1;
        this.squashY = 1;
        this.squashXZ = 1;
        this.bankAngle = 0;
        this.invulnTimer = 0;
        this.crashed = false;
        this.crashTimer = 0;

        this.rig.visible = true;
        this.rig.position.set(0, 0, 0);
        this.rig.rotation.set(0, 0, 0);
        this.rig.scale.set(1, 1, 1);
        this.group.position.set(0, 0, 0);

        this.shieldAura.visible = false;
        this.magnetAura.visible = false;
        this.boostAura.visible = false;
        this.multiplierAura.visible = false;
    }

    moveLeft() {
        if (this.crashed) return false;
        if (this.lane > LANES.LEFT) {
            this.lane -= 1;
            this.targetX = LANES.POSITIONS[this.lane + 1];
            this.audio?.playLaneSwitch();
            return true;
        }
        return false;
    }

    moveRight() {
        if (this.crashed) return false;
        if (this.lane < LANES.RIGHT) {
            this.lane += 1;
            this.targetX = LANES.POSITIONS[this.lane + 1];
            this.audio?.playLaneSwitch();
            return true;
        }
        return false;
    }

    requestJump() {
        if (this.crashed) return;
        this.jumpBufferTimer = 0.13;
        this.slideBufferTimer = 0;
    }

    requestSlide() {
        if (this.crashed) return;
        if (!this.grounded) {
            // Fast-fall slam straight into slide on landing
            this.fastFalling = true;
            this.slideBufferTimer = 0.22;
            return;
        }
        if (!this.sliding) {
            this.#startSlide();
        } else {
            // Refresh slide slightly if pressed cleanly near end
            this.slideBufferTimer = 0.12;
        }
    }

    #executeJump() {
        this.grounded = false;
        this.sliding = false;
        this.slideTimer = 0;
        this.fastFalling = false;
        this.vy = PLAYER_CONFIG.JUMP_VELOCITY;
        this.squashY = 1.18;
        this.squashXZ = 0.88;
        this.audio?.playJump();
        this.particles?.emitBurst(this.x, 0.2, 0, 0x00f0ff, 8, {
            speed: 3.4,
            upward: 2.2,
            life: 0.3,
            scale: 0.75,
        });
    }

    #startSlide() {
        this.sliding = true;
        this.slideTimer = PLAYER_CONFIG.SLIDE_DURATION;
        this.squashY = 0.85;
        this.squashXZ = 1.14;
        this.audio?.playSlide();
    }

    triggerShieldInvuln() {
        this.invulnTimer = PLAYER_CONFIG.INVULN_AFTER_SHIELD;
    }

    triggerCrash() {
        this.crashed = true;
        this.crashTimer = 0;
        this.sliding = false;
        this.shieldAura.visible = false;
        this.magnetAura.visible = false;
        this.boostAura.visible = false;
        this.multiplierAura.visible = false;
    }

    /**
     * Idle cruise update shown behind the Main Menu.
     */
    updateMenuIdle(dt, speed) {
        this.runPhase += dt * speed * PLAYER_CONFIG.RUN_CYCLE_SPEED;
        this.x += (0 - this.x) * (1 - Math.exp(-8 * dt));
        this.y = 0;
        this.rig.position.set(0, Math.abs(Math.sin(this.runPhase)) * 0.09, 0);
        this.rig.rotation.set(0, 0, 0);
        this.rig.scale.set(1, 1, 1);
        this.#applyRunPose(this.runPhase, false);
        this.group.position.set(this.x, 0, 0);
        this.contactShadow.scale.setScalar(1);
    }

    update(dt, worldSpeed, activePowerUps) {
        if (this.crashed) {
            this.crashTimer += dt;
            const tumble = Math.min(1, this.crashTimer * 2.8);
            this.rig.position.y = Math.max(0.25, Math.sin(tumble * Math.PI) * 0.9 + (1 - tumble) * this.y);
            this.rig.position.z = tumble * 1.1;
            this.rig.rotation.x = -tumble * 1.45;
            this.rig.rotation.z = tumble * 0.55;
            this.group.position.set(this.x, 0, 0);
            return;
        }

        // Input buffers
        if (this.jumpBufferTimer > 0) {
            this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
            if (this.grounded) {
                this.jumpBufferTimer = 0;
                this.#executeJump();
            }
        }
        if (this.slideBufferTimer > 0) {
            this.slideBufferTimer = Math.max(0, this.slideBufferTimer - dt);
            if (this.grounded && !this.sliding) {
                this.slideBufferTimer = 0;
                this.#startSlide();
            }
        }

        // Smooth lane X interpolation + bank tilt
        const prevX = this.x;
        const factor = 1 - Math.exp(-PLAYER_CONFIG.LANE_SWITCH_SPEED * dt);
        this.x += (this.targetX - this.x) * factor;
        const lateralVel = (this.x - prevX) / Math.max(dt, 0.0001);
        const targetBank = THREE.MathUtils.clamp(-lateralVel * 0.025, -0.28, 0.28);
        this.bankAngle += (targetBank - this.bankAngle) * (1 - Math.exp(-16 * dt));

        // Vertical jump physics
        if (!this.grounded) {
            const g = this.fastFalling ? PLAYER_CONFIG.FAST_FALL_GRAVITY : PLAYER_CONFIG.GRAVITY;
            this.vy += g * dt;
            this.y += this.vy * dt;

            if (this.y <= 0) {
                this.y = 0;
                this.vy = 0;
                this.grounded = true;
                this.fastFalling = false;
                this.squashY = 0.82;
                this.squashXZ = 1.16;

                if (this.slideBufferTimer > 0) {
                    this.slideBufferTimer = 0;
                    this.#startSlide();
                } else {
                    this.audio?.playFootstep();
                }
            }
        }

        // Slide timer
        if (this.sliding) {
            this.slideTimer -= dt;
            if (Math.random() < 0.75) {
                this.particles?.emitTrail(this.x, 0.08, 0.3, 0x00f0ff, 1, worldSpeed);
            }
            if (this.slideTimer <= 0) {
                this.sliding = false;
                this.slideTimer = 0;
            }
        }

        // Invulnerability blink after shield break
        if (this.invulnTimer > 0) {
            this.invulnTimer = Math.max(0, this.invulnTimer - dt);
            this.rig.visible = Math.floor(this.invulnTimer * 18) % 2 === 0;
        } else {
            this.rig.visible = true;
        }

        // Squash & stretch recovery
        const squashLerp = 1 - Math.exp(-14 * dt);
        this.squashY += (1 - this.squashY) * squashLerp;
        this.squashXZ += (1 - this.squashXZ) * squashLerp;
        this.rig.scale.set(this.squashXZ, this.squashY, this.squashXZ);

        // Pose animation
        if (this.sliding) {
            this.#applySlidePose(dt);
        } else if (!this.grounded) {
            this.#applyJumpPose(dt);
        } else {
            this.runPhase += dt * worldSpeed * PLAYER_CONFIG.RUN_CYCLE_SPEED;
            const halfStep = Math.floor(this.runPhase / Math.PI);
            if (halfStep !== this.lastStepHalf) {
                this.lastStepHalf = halfStep;
                this.audio?.playFootstep();
            }
            this.#applyRunPose(this.runPhase, true);
        }

        this.group.position.set(this.x, this.y, 0);

        // Contact shadow shrinks & softens with altitude
        const heightRatio = THREE.MathUtils.clamp(1 - this.y / 4.2, 0.35, 1.0);
        this.contactShadow.position.y = -this.y + 0.03;
        this.contactShadow.scale.setScalar(heightRatio);
        this.contactShadow.material.opacity = 0.45 * heightRatio;

        // Power-up visuals
        this.#updatePowerUpAuras(dt, activePowerUps, worldSpeed);
    }

    #applyRunPose(phase, allowLean) {
        const swing = Math.sin(phase) * 0.95;
        const bob = Math.abs(Math.sin(phase)) * 0.11;

        this.rig.position.set(0, bob, 0);
        this.rig.rotation.set(0, 0, allowLean ? this.bankAngle : 0);

        this.torsoGroup.rotation.x = -0.14; // slight forward sprint lean (facing -Z)
        this.torsoGroup.rotation.y = Math.sin(phase) * 0.12;
        this.headGroup.rotation.x = 0.1;

        // Legs
        this.leftLeg.hipPivot.rotation.x = swing;
        this.rightLeg.hipPivot.rotation.x = -swing;
        this.leftLeg.kneePivot.rotation.x = Math.max(0, -Math.cos(phase)) * 1.15;
        this.rightLeg.kneePivot.rotation.x = Math.max(0, Math.cos(phase)) * 1.15;

        // Arms counter-swing
        this.leftArm.shoulderPivot.rotation.x = -swing * 0.9;
        this.rightArm.shoulderPivot.rotation.x = swing * 0.9;
        this.leftArm.elbowPivot.rotation.x = -0.85 - Math.max(0, swing) * 0.35;
        this.rightArm.elbowPivot.rotation.x = -0.85 - Math.max(0, -swing) * 0.35;
    }

    #applyJumpPose(dt) {
        const blend = 1 - Math.exp(-12 * dt);
        this.rig.position.y += (0 - this.rig.position.y) * blend;
        this.rig.rotation.z = this.bankAngle;

        const pitch = THREE.MathUtils.clamp(this.vy * 0.02, -0.25, 0.25);
        this.torsoGroup.rotation.x = -0.1 + pitch;
        this.torsoGroup.rotation.y *= 0.85;

        // Athletic parkour tuck
        this.leftLeg.hipPivot.rotation.x = -0.65;
        this.leftLeg.kneePivot.rotation.x = 1.15;
        this.rightLeg.hipPivot.rotation.x = 0.35;
        this.rightLeg.kneePivot.rotation.x = 0.55;

        this.leftArm.shoulderPivot.rotation.x = -1.2;
        this.rightArm.shoulderPivot.rotation.x = -0.9;
        this.leftArm.elbowPivot.rotation.x = -0.5;
        this.rightArm.elbowPivot.rotation.x = -0.5;
    }

    #applySlidePose(dt) {
        const blend = 1 - Math.exp(-18 * dt);
        this.rig.position.y += (-0.52 - this.rig.position.y) * blend;
        this.rig.rotation.z = this.bankAngle * 0.5;

        // Lean back into sleek ground slide
        this.torsoGroup.rotation.x = 0.95;
        this.torsoGroup.rotation.y = 0.18;
        this.headGroup.rotation.x = -0.55;

        // Extended lead leg + tucked rear leg
        this.rightLeg.hipPivot.rotation.x = -1.35;
        this.rightLeg.kneePivot.rotation.x = 0.15;
        this.leftLeg.hipPivot.rotation.x = -0.5;
        this.leftLeg.kneePivot.rotation.x = 1.45;

        this.leftArm.shoulderPivot.rotation.x = 0.5;
        this.rightArm.shoulderPivot.rotation.x = -0.7;
        this.leftArm.elbowPivot.rotation.x = -0.4;
        this.rightArm.elbowPivot.rotation.x = -0.4;
    }

    #updatePowerUpAuras(dt, activePowerUps, worldSpeed) {
        const hasShield = (activePowerUps[POWERUP_TYPES.SHIELD] || 0) > 0;
        const hasMagnet = (activePowerUps[POWERUP_TYPES.MAGNET] || 0) > 0;
        const hasBoost = (activePowerUps[POWERUP_TYPES.SPEED_BOOST] || 0) > 0;
        const hasMult = (activePowerUps[POWERUP_TYPES.COIN_MULTIPLIER] || 0) > 0;

        this.shieldAura.visible = hasShield;
        if (hasShield) {
            this.shieldAura.rotation.y += dt * 1.8;
            this.shieldAura.rotation.x += dt * 0.9;
            const pulse = 1 + Math.sin(performance.now() * 0.008) * 0.04;
            this.shieldAura.scale.setScalar(pulse);
        }

        this.magnetAura.visible = hasMagnet;
        if (hasMagnet) {
            this.magnetAura.rotation.z += dt * 4.0;
            const pulse = 1 + Math.sin(performance.now() * 0.01) * 0.08;
            this.magnetAura.scale.setScalar(pulse);
        }

        this.boostAura.visible = hasBoost;
        if (hasBoost) {
            const flicker = 0.8 + Math.random() * 0.45;
            this.boostAura.scale.set(1, 1, flicker);
            if (Math.random() < 0.85) {
                this.particles?.emitTrail(this.x, this.y + 1.0, 0.35, 0xffa62b, 1, worldSpeed);
            }
        }

        this.multiplierAura.visible = hasMult;
        if (hasMult) {
            this.multiplierAura.rotation.z -= dt * 3.5;
            this.multiplierAura.position.y = this.sliding ? 1.25 : 2.08;
        }
    }

    getHitbox() {
        const height = this.sliding ? PLAYER_CONFIG.SLIDE_HEIGHT : PLAYER_CONFIG.STAND_HEIGHT;
        return {
            minX: this.x - PLAYER_CONFIG.HITBOX_HALF_WIDTH,
            maxX: this.x + PLAYER_CONFIG.HITBOX_HALF_WIDTH,
            minY: this.y,
            maxY: this.y + height,
            minZ: -PLAYER_CONFIG.HITBOX_HALF_DEPTH,
            maxZ: PLAYER_CONFIG.HITBOX_HALF_DEPTH,
        };
    }

    dispose() {
        this.scene.remove(this.group);
        for (const g of this.geometries) g.dispose();
        for (const m of this.materials) m.dispose();
        this.geometries.length = 0;
        this.materials.length = 0;
    }
}
