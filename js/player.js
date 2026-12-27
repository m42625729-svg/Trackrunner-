/**
 * Gameplay Player Controller for TRACKRUNNER.
 * Connects physics, 3-lane responsiveness, jump/slide, Ghost Phase Recovery,
 * power-up auras, and live 3D Character swapping across all 10 playable runners.
 */

import * as THREE from 'three';
import { CYBERFUNK_PALETTE, LANES, PLAYER_CONFIG, POWERUP_TYPES } from './config.js';
import { ANIM_STATES, CharacterAnimator } from './characterAnimator.js';

export class Player {
    constructor(scene, particles, audio, characterLoader) {
        this.scene = scene;
        this.particles = particles;
        this.audio = audio;
        this.characterLoader = characterLoader;
        this.animator = new CharacterAnimator();

        this.group = new THREE.Group();
        this.rig = new THREE.Group();
        this.group.add(this.rig);

        this.activeInstance = null;
        this.activeCharacterId = 'nexus';
        this.loadingToken = 0;

        // Gameplay modifiers driven by Character Abilities + Upgrade Lab
        this.modifiers = {
            laneSwitchSpeed: PLAYER_CONFIG.LANE_SWITCH_SPEED,
            jumpVelocity: PLAYER_CONFIG.JUMP_VELOCITY,
            slideDurationScale: 1.0,
            recoveryCharges: 0,
            recoveryInvulnBonus: 1.0,
        };
        this.remainingRecoveryCharges = 0;

        // Physics & locomotion state
        this.lane = LANES.CENTER;
        this.targetX = LANES.POSITIONS[1];
        this.x = 0;
        this.y = 0;
        this.vy = 0;
        this.grounded = true;

        this.sliding = false;
        this.slideTimer = 0;
        this.fastFalling = false;
        this.landingTimer = 0;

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

        this.#buildContactShadowAndAuras();
        this.scene.add(this.group);
    }

    #trackGeo(g) {
        this.geometries.push(g);
        return g;
    }

    #trackMat(m) {
        this.materials.push(m);
        return m;
    }

    #buildContactShadowAndAuras() {
        const shadowMat = this.#trackMat(
            new THREE.MeshBasicMaterial({
                color: 0x030712,
                transparent: true,
                opacity: 0.55,
                depthWrite: false,
            })
        );
        this.contactShadow = new THREE.Mesh(this.#trackGeo(new THREE.CircleGeometry(0.58, 20)), shadowMat);
        this.contactShadow.rotation.x = -Math.PI / 2;
        this.contactShadow.position.y = 0.03;
        this.group.add(this.contactShadow);

        // Shield Aura
        this.shieldAura = new THREE.Group();
        this.shieldAura.add(
            new THREE.Mesh(
                this.#trackGeo(new THREE.IcosahedronGeometry(1.22, 1)),
                this.#trackMat(
                    new THREE.MeshBasicMaterial({
                        color: 0x00f5ff,
                        wireframe: true,
                        transparent: true,
                        opacity: 0.45,
                    })
                )
            )
        );
        this.shieldAura.add(
            new THREE.Mesh(
                this.#trackGeo(new THREE.SphereGeometry(1.18, 18, 14)),
                this.#trackMat(
                    new THREE.MeshBasicMaterial({
                        color: 0x00f5ff,
                        transparent: true,
                        opacity: 0.12,
                        depthWrite: false,
                    })
                )
            )
        );
        this.shieldAura.position.set(0, 1.05, 0);
        this.shieldAura.visible = false;
        this.group.add(this.shieldAura);

        // Magnet Aura
        this.magnetAura = new THREE.Mesh(
            this.#trackGeo(new THREE.TorusGeometry(0.88, 0.038, 8, 28)),
            this.#trackMat(
                new THREE.MeshBasicMaterial({
                    color: 0xff00a8,
                    transparent: true,
                    opacity: 0.85,
                })
            )
        );
        this.magnetAura.rotation.x = Math.PI / 2;
        this.magnetAura.position.set(0, 1.0, 0);
        this.magnetAura.visible = false;
        this.group.add(this.magnetAura);

        // Speed Boost Jet Flame
        this.boostAura = new THREE.Group();
        const flameMat = this.#trackMat(
            new THREE.MeshBasicMaterial({
                color: 0xff7b00,
                transparent: true,
                opacity: 0.88,
            })
        );
        const flameGeo = this.#trackGeo(new THREE.ConeGeometry(0.11, 0.78, 10));
        for (const side of [-1, 1]) {
            const flame = new THREE.Mesh(flameGeo, flameMat);
            flame.rotation.x = Math.PI / 2;
            flame.position.set(side * 0.15, 1.18, 0.52);
            this.boostAura.add(flame);
        }
        this.boostAura.visible = false;
        this.rig.add(this.boostAura);

        // Coin Multiplier Halo
        this.multiplierAura = new THREE.Mesh(
            this.#trackGeo(new THREE.TorusGeometry(0.65, 0.032, 8, 24)),
            this.#trackMat(
                new THREE.MeshBasicMaterial({
                    color: 0xa855f7,
                    transparent: true,
                    opacity: 0.85,
                })
            )
        );
        this.multiplierAura.rotation.x = Math.PI / 2;
        this.multiplierAura.position.set(0, 2.08, 0);
        this.multiplierAura.visible = false;
        this.group.add(this.multiplierAura);
    }

    async setCharacter(charId) {
        if (this.activeCharacterId === charId && this.activeInstance) return;
        this.activeCharacterId = charId;
        const token = ++this.loadingToken;

        const instance = await this.characterLoader.buildCharacterInstance(charId);
        if (token !== this.loadingToken) {
            instance.dispose();
            return;
        }

        if (this.activeInstance) {
            this.rig.remove(this.activeInstance.root);
            this.activeInstance.dispose();
        }
        this.activeInstance = instance;
        this.rig.add(instance.root);
        this.animator.reset(instance);
    }

    applyModifiers(mods) {
        this.modifiers = { ...this.modifiers, ...mods };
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
        this.landingTimer = 0;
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
        this.remainingRecoveryCharges = this.modifiers.recoveryCharges || 0;

        this.rig.visible = true;
        this.rig.position.set(0, 0, 0);
        this.rig.rotation.set(0, 0, 0);
        this.rig.scale.set(1, 1, 1);
        this.group.position.set(0, 0, 0);
        this.group.rotation.set(0, 0, 0);

        this.shieldAura.visible = false;
        this.magnetAura.visible = false;
        this.boostAura.visible = false;
        this.multiplierAura.visible = false;

        this.animator.reset(this.activeInstance);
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
            this.fastFalling = true;
            this.slideBufferTimer = 0.22;
            return;
        }
        if (!this.sliding) {
            this.#startSlide();
        } else {
            this.slideBufferTimer = 0.12;
        }
    }

    #executeJump() {
        this.grounded = false;
        this.sliding = false;
        this.slideTimer = 0;
        this.landingTimer = 0;
        this.fastFalling = false;
        this.vy = this.modifiers.jumpVelocity;
        this.squashY = 1.14;
        this.squashXZ = 0.9;
        this.audio?.playJump(this.activeCharacterId);
        this.particles?.emitBurst(this.x, 0.18, 0, CYBERFUNK_PALETTE.CYAN, 10, {
            speed: 3.6,
            upward: 2.4,
            life: 0.34,
            scale: 0.78,
        });
    }

    #startSlide() {
        this.sliding = true;
        this.slideTimer = PLAYER_CONFIG.SLIDE_DURATION * (this.modifiers.slideDurationScale || 1.0);
        this.squashY = 0.88;
        this.squashXZ = 1.1;
        this.audio?.playSlide();
    }

    triggerShieldInvuln(mult = 1.0) {
        this.invulnTimer = PLAYER_CONFIG.INVULN_AFTER_SHIELD * mult;
    }

    consumeGhostRecovery() {
        if (this.remainingRecoveryCharges > 0) {
            this.remainingRecoveryCharges -= 1;
            this.triggerShieldInvuln(this.modifiers.recoveryInvulnBonus || 1.4);
            return true;
        }
        return false;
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

    updateLobbyIdle(dt, showcaseSpin = 0) {
        this.x += (0 - this.x) * (1 - Math.exp(-8 * dt));
        this.y = 0;
        this.group.position.set(this.x, 0, 0);
        this.group.rotation.y = showcaseSpin;
        this.rig.position.set(0, 0, 0);
        this.rig.rotation.set(0, 0, 0);
        this.rig.scale.set(1, 1, 1);
        this.contactShadow.scale.setScalar(1);
        this.animator.updateIdle(this.activeInstance, this.rig, dt);
    }

    updateCountdownPrep(dt, speed) {
        this.group.rotation.y = 0;
        this.x += (0 - this.x) * (1 - Math.exp(-8 * dt));
        this.y = 0;
        this.group.position.set(this.x, 0, 0);
        this.animator.updateCountdown(this.activeInstance, this.rig, dt, speed);
    }

    update(dt, worldSpeed, activePowerUps) {
        this.group.rotation.y = 0;

        if (this.crashed) {
            this.crashTimer += dt;
            const state = this.crashTimer > 0.25 ? ANIM_STATES.GAME_OVER : ANIM_STATES.COLLISION;
            this.animator.updateGameplay(this.activeInstance, this.rig, state, dt, 0, {
                bankAngle: 0,
                vy: 0,
                runPhase: this.runPhase,
                crashTimer: this.crashTimer,
                sliding: false,
                grounded: true,
            });
            this.group.position.set(this.x, 0, 0);
            return;
        }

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

        const prevX = this.x;
        const factor = 1 - Math.exp(-this.modifiers.laneSwitchSpeed * dt);
        this.x += (this.targetX - this.x) * factor;
        const lateralVel = (this.x - prevX) / Math.max(dt, 0.0001);
        const targetBank = THREE.MathUtils.clamp(-lateralVel * 0.024, -0.26, 0.26);
        this.bankAngle += (targetBank - this.bankAngle) * (1 - Math.exp(-15 * dt));

        if (!this.grounded) {
            const g = this.fastFalling ? PLAYER_CONFIG.FAST_FALL_GRAVITY : PLAYER_CONFIG.GRAVITY;
            this.vy += g * dt;
            this.y += this.vy * dt;

            if (this.y <= 0) {
                this.y = 0;
                this.vy = 0;
                this.grounded = true;
                this.fastFalling = false;
                this.squashY = 0.86;
                this.squashXZ = 1.12;
                this.landingTimer = 0.18;

                if (this.slideBufferTimer > 0) {
                    this.slideBufferTimer = 0;
                    this.#startSlide();
                } else {
                    this.audio?.playLanding?.();
                    this.particles?.emitLandingDust(this.x, 0, worldSpeed);
                }
            }
        }

        if (this.landingTimer > 0) {
            this.landingTimer = Math.max(0, this.landingTimer - dt);
        }

        if (this.sliding) {
            this.slideTimer -= dt;
            if (Math.random() < 0.8) {
                this.particles?.emitTrail(this.x, 0.08, 0.3, CYBERFUNK_PALETTE.CYAN, 1, worldSpeed, 2.8);
            }
            if (this.slideTimer <= 0) {
                this.sliding = false;
                this.slideTimer = 0;
            }
        }

        if (this.invulnTimer > 0) {
            this.invulnTimer = Math.max(0, this.invulnTimer - dt);
            this.rig.visible = Math.floor(this.invulnTimer * 18) % 2 === 0;
        } else {
            this.rig.visible = true;
        }

        const hasBoost = (activePowerUps[POWERUP_TYPES.SPEED_BOOST] || 0) > 0;
        let state = ANIM_STATES.RUN;
        if (!this.grounded) state = ANIM_STATES.JUMP;
        else if (this.sliding) state = ANIM_STATES.SLIDE;
        else if (this.landingTimer > 0) state = ANIM_STATES.LANDING;
        else if (worldSpeed > 31 || hasBoost) state = ANIM_STATES.SPRINT;

        if (this.grounded && !this.sliding) {
            this.runPhase += dt * worldSpeed * PLAYER_CONFIG.RUN_CYCLE_SPEED;
            const halfStep = Math.floor(this.runPhase / Math.PI);
            if (halfStep !== this.lastStepHalf) {
                this.lastStepHalf = halfStep;
                this.audio?.playFootstep();
            }
        }

        const squashLerp = 1 - Math.exp(-14 * dt);
        this.squashY += (1 - this.squashY) * squashLerp;
        this.squashXZ += (1 - this.squashXZ) * squashLerp;
        this.rig.scale.set(this.squashXZ, this.squashY, this.squashXZ);

        this.animator.updateGameplay(this.activeInstance, this.rig, state, dt, worldSpeed, {
            bankAngle: this.bankAngle,
            vy: this.vy,
            runPhase: this.runPhase,
            crashTimer: this.crashTimer,
            sliding: this.sliding,
            grounded: this.grounded,
        });

        this.group.position.set(this.x, this.y, 0);

        const heightRatio = THREE.MathUtils.clamp(1 - this.y / 4.2, 0.35, 1.0);
        this.contactShadow.position.y = -this.y + 0.03;
        this.contactShadow.scale.setScalar(heightRatio);
        this.contactShadow.material.opacity = 0.52 * heightRatio;

        this.#updatePowerUpAuras(dt, activePowerUps, worldSpeed);
    }

    #updatePowerUpAuras(dt, activePowerUps, worldSpeed) {
        const hasShield = (activePowerUps[POWERUP_TYPES.SHIELD] || 0) > 0;
        const hasMagnet = (activePowerUps[POWERUP_TYPES.MAGNET] || 0) > 0;
        const hasBoost = (activePowerUps[POWERUP_TYPES.SPEED_BOOST] || 0) > 0;
        const hasMult = (activePowerUps[POWERUP_TYPES.COIN_MULTIPLIER] || 0) > 0;

        this.shieldAura.visible = hasShield;
        if (hasShield) {
            this.shieldAura.rotation.y += dt * 1.9;
            this.shieldAura.rotation.x += dt * 0.95;
            this.shieldAura.scale.setScalar(1 + Math.sin(performance.now() * 0.008) * 0.04);
        }

        this.magnetAura.visible = hasMagnet;
        if (hasMagnet) {
            this.magnetAura.rotation.z += dt * 4.2;
            this.magnetAura.scale.setScalar(1 + Math.sin(performance.now() * 0.01) * 0.08);
        }

        this.boostAura.visible = hasBoost;
        if (hasBoost) {
            this.boostAura.scale.set(1, 1, 0.8 + Math.random() * 0.45);
            if (Math.random() < 0.85) {
                this.particles?.emitTrail(this.x, this.y + 1.05, 0.35, CYBERFUNK_PALETTE.ORANGE, 1, worldSpeed, 3.0);
            }
        }

        this.multiplierAura.visible = hasMult;
        if (hasMult) {
            this.multiplierAura.rotation.z -= dt * 3.5;
            this.multiplierAura.position.y = this.sliding ? 1.2 : 2.1;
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
        if (this.activeInstance) {
            this.rig.remove(this.activeInstance.root);
            this.activeInstance.dispose();
            this.activeInstance = null;
        }
        this.scene.remove(this.group);
        for (const g of this.geometries) g.dispose();
        for (const m of this.materials) m.dispose();
        this.geometries.length = 0;
        this.materials.length = 0;
    }
}
