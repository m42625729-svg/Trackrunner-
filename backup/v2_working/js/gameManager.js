/**
 * Core GameManager & Three.js Cyberfunk Engine for TRACKRUNNER 2.0.
 * Manages EffectComposer + UnrealBloomPass post-processing, cinematic neon lighting,
 * third-person chase camera with turn roll/jump/landing/boost responses,
 * 4 graphics presets (LOW, MEDIUM, HIGH, ULTRA), and complete gameplay state machine.
 */

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
    CYBERFUNK_PALETTE,
    GAME_STATES,
    GRAPHICS_PRESETS,
    POWERUP_DURATIONS,
    POWERUP_META,
    POWERUP_TYPES,
    SCORING_CONFIG,
    SPEED_CONFIG,
} from './config.js';
import { StorageManager } from './storage.js';
import { AudioManager } from './audio.js';
import { InputController } from './controls.js';
import { ParticleSystem } from './particles.js';
import { Player } from './player.js';
import { Environment } from './environment.js';
import { ObstacleManager } from './obstacles.js';
import { CollectibleManager } from './collectibles.js';
import { UIManager } from './ui.js';

export class GameManager {
    constructor(container) {
        this.container = container;
        this.storage = new StorageManager();
        this.settings = this.storage.getSettings();
        this.progress = this.storage.getProgress();

        this.state = GAME_STATES.MENU;
        this.lastFrameTime = performance.now();
        this.rafId = null;

        this.distance = 0;
        this.score = 0;
        this.bonusScore = 0;
        this.coins = 0;
        this.currentSpeed = SPEED_CONFIG.BASE_SPEED;
        this.activePowerUps = {
            [POWERUP_TYPES.MAGNET]: 0,
            [POWERUP_TYPES.SHIELD]: 0,
            [POWERUP_TYPES.SPEED_BOOST]: 0,
            [POWERUP_TYPES.COIN_MULTIPLIER]: 0,
        };

        this.countdownTimer = 0;
        this.lastCountdownStep = null;
        this.crashSequenceTimer = 0;
        this.pendingGameOver = false;
        this.cameraShake = 0;
        this.cameraRoll = 0;
        this.landingCamDip = 0;
        this.wasGrounded = true;
        this.menuOrbitTime = 0;

        this.bloomEnabled = true;
        this.composer = null;
        this.bloomPass = null;

        this.#initThree();
        this.#initSubsystems();

        this.ui.syncProgress(this.progress);
        this.ui.syncSettings(this.settings);
        this.ui.setState(GAME_STATES.MENU);
        this.applyGraphicsQuality(this.settings.graphicsQuality);

        this.boundResize = () => this.#onResize();
        this.boundVisibility = () => this.#onVisibilityChange();
        window.addEventListener('resize', this.boundResize);
        document.addEventListener('visibilitychange', this.boundVisibility);

        this.#startLoop();
    }

    #initThree() {
        const preset = GRAPHICS_PRESETS[this.settings.graphicsQuality] || GRAPHICS_PRESETS.high;

        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x050412);
        this.scene.fog = new THREE.FogExp2(0x100828, preset.fogDensity);

        const width = window.innerWidth || 1280;
        const height = window.innerHeight || 720;

        this.camera = new THREE.PerspectiveCamera(66, width / height, 0.1, 400);
        this.camera.position.set(1.6, 3.2, 6.8);
        this.camera.lookAt(0, 1.4, -10);

        this.renderer = new THREE.WebGLRenderer({
            antialias: preset.antialias,
            powerPreference: 'high-performance',
        });
        this.renderer.setSize(width, height);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.maxPixelRatio));
        this.renderer.shadowMap.enabled = preset.shadows;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.08;

        this.container.appendChild(this.renderer.domElement);

        // Post-processing Composer + Balanced UnrealBloomPass
        this.composer = new EffectComposer(this.renderer);
        this.renderPass = new RenderPass(this.scene, this.camera);
        this.composer.addPass(this.renderPass);

        this.bloomPass = new UnrealBloomPass(
            new THREE.Vector2(width, height),
            preset.bloomStrength,
            0.42,
            0.78
        );
        this.composer.addPass(this.bloomPass);

        this.outputPass = new OutputPass();
        this.composer.addPass(this.outputPass);

        // Cinematic Cyberfunk Night Lighting
        this.hemiLight = new THREE.HemisphereLight(0x38bdf8, 0x220a3d, 1.05);
        this.scene.add(this.hemiLight);

        // Key moon/city directional light with shadows
        this.dirLight = new THREE.DirectionalLight(0xe0f2fe, 1.75);
        this.dirLight.position.set(14, 24, 16);
        this.dirLight.castShadow = preset.shadows;
        this.dirLight.shadow.mapSize.width = preset.shadowMapSize;
        this.dirLight.shadow.mapSize.height = preset.shadowMapSize;
        this.dirLight.shadow.camera.near = 2;
        this.dirLight.shadow.camera.far = 95;
        this.dirLight.shadow.camera.left = -16;
        this.dirLight.shadow.camera.right = 16;
        this.dirLight.shadow.camera.top = 26;
        this.dirLight.shadow.camera.bottom = -40;
        this.dirLight.shadow.bias = -0.0005;
        this.scene.add(this.dirLight);
        this.scene.add(this.dirLight.target);
        this.dirLight.target.position.set(0, 0, -18);

        // Neon cyan & magenta rim lights for realistic silhouette separation
        this.cyanRimLight = new THREE.DirectionalLight(CYBERFUNK_PALETTE.CYAN, 0.95);
        this.cyanRimLight.position.set(-14, 7, -22);
        this.scene.add(this.cyanRimLight);

        this.magentaRimLight = new THREE.DirectionalLight(CYBERFUNK_PALETTE.MAGENTA, 0.85);
        this.magentaRimLight.position.set(14, 6, -18);
        this.scene.add(this.magentaRimLight);

        // Dynamic wet-road neon reflection point light near runner
        this.playerNeonLight = new THREE.PointLight(CYBERFUNK_PALETTE.CYAN, 2.2, 22, 1.6);
        this.playerNeonLight.position.set(0, 2.5, -2.5);
        this.scene.add(this.playerNeonLight);
    }

    #initSubsystems() {
        this.audio = new AudioManager(this.settings);
        this.particles = new ParticleSystem(this.scene, 260);
        this.environment = new Environment(this.scene);
        this.player = new Player(this.scene, this.particles, this.audio);
        this.obstacles = new ObstacleManager(this.scene);
        this.collectibles = new CollectibleManager(this.scene, this.particles);

        this.controls = new InputController({
            isPlaying: () => this.state === GAME_STATES.PLAYING && !this.pendingGameOver,
            onMoveLeft: () => {
                if (this.state === GAME_STATES.PLAYING && !this.pendingGameOver) {
                    this.player.moveLeft();
                }
            },
            onMoveRight: () => {
                if (this.state === GAME_STATES.PLAYING && !this.pendingGameOver) {
                    this.player.moveRight();
                }
            },
            onJump: () => {
                if (this.state === GAME_STATES.PLAYING && !this.pendingGameOver) {
                    this.player.requestJump();
                }
            },
            onSlide: () => {
                if (this.state === GAME_STATES.PLAYING && !this.pendingGameOver) {
                    this.player.requestSlide();
                }
            },
            onPauseToggle: (isEscape) => this.#handlePauseKey(isEscape),
        });

        this.ui = new UIManager(this.audio, {
            onStartGame: () => this.startNewRun(),
            onResumeGame: () => this.resumeGame(),
            onRestartGame: () => this.startNewRun(),
            onReturnToMenu: () => this.returnToMenu(),
            onPauseToggle: () => this.#handlePauseKey(false),
            onToggleMute: () => {
                const updated = this.storage.saveSettings({ muted: !this.settings.muted });
                this.settings = updated;
                this.audio.applySettings(updated);
                this.ui.syncSettings(updated);
            },
            onUpdateSettings: (partial) => this.updateSettings(partial),
        });
    }

    updateSettings(partial) {
        const prevQuality = this.settings.graphicsQuality;
        this.settings = this.storage.saveSettings(partial);
        this.audio.applySettings(this.settings);
        this.ui.syncSettings(this.settings);

        if (partial.graphicsQuality && partial.graphicsQuality !== prevQuality) {
            this.applyGraphicsQuality(this.settings.graphicsQuality);
        }
    }

    applyGraphicsQuality(qualityKey) {
        const preset = GRAPHICS_PRESETS[qualityKey] || GRAPHICS_PRESETS.high;
        const width = window.innerWidth || 1280;
        const height = window.innerHeight || 720;

        const dpr = Math.min(window.devicePixelRatio || 1, preset.maxPixelRatio);
        this.renderer.setPixelRatio(dpr);
        this.renderer.shadowMap.enabled = preset.shadows;
        this.dirLight.castShadow = preset.shadows;

        if (
            this.dirLight.shadow.mapSize.width !== preset.shadowMapSize ||
            this.dirLight.shadow.mapSize.height !== preset.shadowMapSize
        ) {
            this.dirLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
            if (this.dirLight.shadow.map) {
                this.dirLight.shadow.map.dispose();
                this.dirLight.shadow.map = null;
            }
        }
        this.renderer.shadowMap.needsUpdate = true;

        this.bloomEnabled = Boolean(preset.bloom);
        if (this.bloomPass) {
            this.bloomPass.enabled = this.bloomEnabled;
            this.bloomPass.strength = preset.bloomStrength;
        }
        if (this.composer) {
            this.composer.setPixelRatio(dpr);
            this.composer.setSize(width, height);
        }

        if (this.scene.fog) {
            this.scene.fog.density = preset.fogDensity;
        }
        this.playerNeonLight.visible = Boolean(preset.dynamicPointLight);
        this.environment.setLightShaftsEnabled(preset.lightShafts);
        this.particles.configureQuality(preset);
    }

    #handlePauseKey(isEscape) {
        if (this.ui.hasOpenModal()) {
            if (isEscape) this.ui.closeModals();
            return;
        }
        if (this.state === GAME_STATES.PLAYING && !this.pendingGameOver) {
            this.pauseGame();
        } else if (this.state === GAME_STATES.PAUSED) {
            this.resumeGame();
        }
    }

    startNewRun() {
        this.audio.init();
        this.audio.startMusic();
        this.audio.setMusicTempoScale(1.0);

        this.distance = 0;
        this.score = 0;
        this.bonusScore = 0;
        this.coins = 0;
        this.currentSpeed = SPEED_CONFIG.BASE_SPEED;
        this.pendingGameOver = false;
        this.crashSequenceTimer = 0;
        this.cameraShake = 0;
        this.cameraRoll = 0;
        this.landingCamDip = 0;
        this.wasGrounded = true;

        for (const key of Object.keys(this.activePowerUps)) {
            this.activePowerUps[key] = 0;
        }

        this.player.reset();
        this.environment.reset();
        this.obstacles.reset();
        this.collectibles.reset();
        this.particles.clear();
        this.ui.resetHud();

        this.camera.fov = 66;
        this.camera.rotation.z = 0;
        this.camera.updateProjectionMatrix();
        this.camera.position.set(0, 4.4, 8.2);
        this.camera.lookAt(0, 1.5, -14);

        this.state = GAME_STATES.COUNTDOWN;
        this.countdownTimer = 2.95;
        this.lastCountdownStep = null;
        this.ui.setState(GAME_STATES.COUNTDOWN);
        this.#tickCountdown(0);
    }

    pauseGame() {
        if (this.state !== GAME_STATES.PLAYING || this.pendingGameOver) return;
        this.state = GAME_STATES.PAUSED;
        this.audio.pauseMusic();
        this.ui.setState(GAME_STATES.PAUSED, {
            distance: this.distance,
            score: this.score,
        });
    }

    resumeGame() {
        if (this.state !== GAME_STATES.PAUSED) return;
        this.state = GAME_STATES.PLAYING;
        this.lastFrameTime = performance.now();
        this.audio.resumeMusic();
        this.ui.setState(GAME_STATES.PLAYING);
    }

    returnToMenu() {
        this.pendingGameOver = false;
        this.state = GAME_STATES.MENU;
        this.audio.stopMusic();
        this.player.reset();
        this.obstacles.reset();
        this.collectibles.reset();
        this.particles.clear();
        this.environment.reset();

        this.camera.fov = 66;
        this.camera.rotation.z = 0;
        this.camera.updateProjectionMatrix();

        this.ui.syncProgress(this.storage.getProgress());
        this.ui.setState(GAME_STATES.MENU);
    }

    #tickCountdown(dt) {
        this.countdownTimer -= dt;
        let label = '3';
        let isGo = false;

        if (this.countdownTimer <= 0.55) {
            label = 'GO!';
            isGo = true;
        } else if (this.countdownTimer <= 1.35) {
            label = '1';
        } else if (this.countdownTimer <= 2.15) {
            label = '2';
        }

        if (label !== this.lastCountdownStep) {
            this.lastCountdownStep = label;
            this.ui.showCountdownValue(label);
            this.audio.playCountdown(isGo);
        }

        if (this.countdownTimer <= 0) {
            this.state = GAME_STATES.PLAYING;
            this.ui.setState(GAME_STATES.PLAYING);
        }
    }

    #handlePowerUpCollected(type) {
        const meta = POWERUP_META[type];
        this.activePowerUps[type] = POWERUP_DURATIONS[type];
        this.bonusScore += SCORING_CONFIG.POWERUP_COLLECT_POINTS;
        this.audio.playPowerUp();
        this.ui.showToast(`${meta.label} ACTIVATED!`, meta.hex);
    }

    #handleCoinCollected() {
        const mult = this.activePowerUps[POWERUP_TYPES.COIN_MULTIPLIER] > 0 ? 2 : 1;
        this.coins += mult;
        this.bonusScore += SCORING_CONFIG.COIN_BASE_POINTS * mult;
        this.audio.playCoin();
    }

    #triggerObstacleImpact(obs) {
        if (this.activePowerUps[POWERUP_TYPES.SHIELD] > 0) {
            this.activePowerUps[POWERUP_TYPES.SHIELD] = 0;
            this.player.triggerShieldInvuln();
            this.obstacles.destroyObstacle(obs);
            this.cameraShake = 0.42;
            this.audio.playShieldBreak();
            this.particles.emitBurst(this.player.x, this.player.y + 1.1, 0, CYBERFUNK_PALETTE.CYAN, 24, {
                speed: 8.5,
                upward: 5.5,
                life: 0.55,
                scale: 1.25,
            });
            this.ui.showToast('SHIELD ABSORBED HIT!', '#00f5ff');
            return;
        }

        this.pendingGameOver = true;
        this.crashSequenceTimer = 0.65;
        this.cameraShake = 0.68;
        this.player.triggerCrash();
        this.audio.playCollision();
        this.audio.pauseMusic();
        this.particles.emitBurst(this.player.x, this.player.y + 1.0, 0, CYBERFUNK_PALETTE.MAGENTA, 34, {
            speed: 9.5,
            upward: 6.2,
            life: 0.65,
            scale: 1.3,
        });
    }

    #finalizeGameOver() {
        this.pendingGameOver = false;
        this.state = GAME_STATES.GAME_OVER;
        this.audio.stopMusic();
        this.audio.playGameOver();

        const result = this.storage.recordRun(this.score, this.distance, this.coins);
        this.progress = result.progress;
        this.ui.syncProgress(this.progress);

        this.ui.setState(GAME_STATES.GAME_OVER, {
            distance: this.distance,
            score: this.score,
            coins: this.coins,
            bestDistance: this.progress.bestDistance,
            bestScore: this.progress.highScore,
            isNewHighScore: result.isNewHighScore,
            isNewBestDistance: result.isNewBestDistance,
        });
    }

    #updatePlaying(dt) {
        if (this.pendingGameOver) {
            this.player.update(dt, 0, this.activePowerUps);
            this.particles.update(dt, 4);
            this.crashSequenceTimer -= dt;
            this.#updateGameplayCamera(dt, false);

            if (this.crashSequenceTimer <= 0) {
                this.#finalizeGameOver();
            }
            return;
        }

        for (const key of Object.keys(this.activePowerUps)) {
            if (this.activePowerUps[key] > 0) {
                this.activePowerUps[key] = Math.max(0, this.activePowerUps[key] - dt);
            }
        }

        const baseRampSpeed =
            SPEED_CONFIG.BASE_SPEED +
            (SPEED_CONFIG.MAX_SPEED - SPEED_CONFIG.BASE_SPEED) *
                (1 - Math.exp(-this.distance * 0.00145));

        const hasBoost = this.activePowerUps[POWERUP_TYPES.SPEED_BOOST] > 0;
        const targetSpeed = hasBoost
            ? baseRampSpeed * SPEED_CONFIG.BOOST_MULTIPLIER
            : baseRampSpeed;

        this.currentSpeed += (targetSpeed - this.currentSpeed) * (1 - Math.exp(-6 * dt));
        this.audio.setMusicTempoScale(0.98 + (this.currentSpeed - SPEED_CONFIG.BASE_SPEED) * 0.0075);

        const deltaMeters = this.currentSpeed * dt * SPEED_CONFIG.METERS_PER_UNIT;
        this.distance += deltaMeters;
        const scoreMult = hasBoost ? SCORING_CONFIG.BOOST_SCORE_MULTIPLIER : 1.0;
        this.score = this.distance * SCORING_CONFIG.POINTS_PER_METER * scoreMult + this.bonusScore;

        this.environment.update(dt, this.currentSpeed);
        this.player.update(dt, this.currentSpeed, this.activePowerUps);

        // Landing camera cushion trigger
        if (!this.wasGrounded && this.player.grounded) {
            this.landingCamDip = 0.28;
        }
        this.wasGrounded = this.player.grounded;

        this.obstacles.update(dt, this.currentSpeed, this.distance, this.collectibles);
        this.collectibles.update(
            dt,
            this.currentSpeed,
            this.player,
            this.activePowerUps[POWERUP_TYPES.MAGNET] > 0,
            {
                onCoinCollected: () => this.#handleCoinCollected(),
                onPowerUpCollected: (type) => this.#handlePowerUpCollected(type),
            }
        );
        this.particles.update(dt, this.currentSpeed);

        if (this.player.invulnTimer <= 0) {
            const hitObs = this.obstacles.checkCollision(this.player.getHitbox());
            if (hitObs) {
                this.#triggerObstacleImpact(hitObs);
            }
        }

        // Dynamic wet-road neon light tracks player
        this.playerNeonLight.position.set(this.player.x, 2.4 + this.player.y * 0.5, -1.5);
        this.playerNeonLight.color.setHex(
            hasBoost ? CYBERFUNK_PALETTE.ORANGE : CYBERFUNK_PALETTE.CYAN
        );

        this.#updateGameplayCamera(dt, hasBoost);
        this.ui.updateHud(dt, {
            distance: this.distance,
            score: this.score,
            coins: this.coins,
            speed: this.currentSpeed,
            activePowerUps: this.activePowerUps,
        });
    }

    #updateGameplayCamera(dt, hasBoost) {
        const speedNorm = (this.currentSpeed - SPEED_CONFIG.BASE_SPEED) / (SPEED_CONFIG.MAX_SPEED - SPEED_CONFIG.BASE_SPEED);
        const targetFov = hasBoost ? 77 : 66 + THREE.MathUtils.clamp(speedNorm * 6.5, 0, 7);
        this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-5.5 * dt));
        this.camera.updateProjectionMatrix();

        // Landing dip recovery
        this.landingCamDip *= Math.exp(-12 * dt);

        const targetCamX = this.player.x * 0.62;
        const targetCamY = 4.35 + this.player.y * 0.44 - this.landingCamDip - (this.player.sliding ? 0.25 : 0);
        const targetCamZ = hasBoost ? 8.85 : 8.15 + speedNorm * 0.45;

        const lerp = 1 - Math.exp(-10.5 * dt);
        this.camera.position.x += (targetCamX - this.camera.position.x) * lerp;
        this.camera.position.y += (targetCamY - this.camera.position.y) * lerp;
        this.camera.position.z += (targetCamZ - this.camera.position.z) * lerp;

        if (this.cameraShake > 0) {
            this.cameraShake = Math.max(0, this.cameraShake - dt * 3.0);
            this.camera.position.x += (Math.random() - 0.5) * this.cameraShake * 0.65;
            this.camera.position.y += (Math.random() - 0.5) * this.cameraShake * 0.5;
        }

        this.camera.lookAt(this.player.x * 0.48, 1.55 + this.player.y * 0.35 - this.landingCamDip * 0.4, -14);

        // Subtle banking roll into turns
        const targetRoll = THREE.MathUtils.clamp(-this.player.bankAngle * 0.14, -0.04, 0.04);
        this.cameraRoll += (targetRoll - this.cameraRoll) * (1 - Math.exp(-9 * dt));
        this.camera.rotation.z += this.cameraRoll;
    }

    #updateMenuScene(dt) {
        this.menuOrbitTime += dt;
        this.environment.update(dt, SPEED_CONFIG.MENU_CRUISE_SPEED * 0.45);
        this.player.updateMenuIdle(dt);
        this.particles.update(dt, SPEED_CONFIG.MENU_CRUISE_SPEED * 0.8);

        // On desktop, frame protagonist cleanly on the right side beside the left-aligned menu card
        const wideDesktop = (window.innerWidth || 1280) >= 960;
        const baseCamX = wideDesktop ? -0.95 : 1.25;
        const lookX = wideDesktop ? -1.45 : -0.1;
        const swayX = baseCamX + Math.sin(this.menuOrbitTime * 0.42) * 0.45;
        const swayY = 2.05 + Math.cos(this.menuOrbitTime * 0.35) * 0.2;
        this.camera.position.set(swayX, swayY, 4.9);
        this.camera.lookAt(lookX, 1.15, -6);
        this.camera.rotation.z = 0;
    }

    #updateCountdownScene(dt) {
        this.environment.update(dt, SPEED_CONFIG.MENU_CRUISE_SPEED);
        this.player.updateCountdownPrep(dt, SPEED_CONFIG.MENU_CRUISE_SPEED);
        this.particles.update(dt, SPEED_CONFIG.MENU_CRUISE_SPEED);

        const lerp = 1 - Math.exp(-6 * dt);
        this.camera.position.x += (0 - this.camera.position.x) * lerp;
        this.camera.position.y += (4.35 - this.camera.position.y) * lerp;
        this.camera.position.z += (8.15 - this.camera.position.z) * lerp;
        this.camera.lookAt(0, 1.55, -14);

        this.#tickCountdown(dt);
    }

    #startLoop() {
        const frame = (now) => {
            this.rafId = requestAnimationFrame(frame);

            const rawDt = (now - this.lastFrameTime) / 1000;
            this.lastFrameTime = now;
            const dt = Math.min(Math.max(rawDt, 0), 0.05);

            if (this.state === GAME_STATES.MENU) {
                this.#updateMenuScene(dt);
            } else if (this.state === GAME_STATES.COUNTDOWN) {
                this.#updateCountdownScene(dt);
            } else if (this.state === GAME_STATES.PLAYING) {
                this.#updatePlaying(dt);
            }

            if (this.bloomEnabled && this.composer) {
                this.composer.render();
            } else {
                this.renderer.render(this.scene, this.camera);
            }
        };

        this.lastFrameTime = performance.now();
        this.rafId = requestAnimationFrame(frame);
    }

    #onVisibilityChange() {
        if (document.hidden && this.state === GAME_STATES.PLAYING && !this.pendingGameOver) {
            this.pauseGame();
        }
    }

    #onResize() {
        const width = window.innerWidth || 1280;
        const height = window.innerHeight || 720;
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(width, height);
        if (this.composer) {
            this.composer.setSize(width, height);
        }
        this.ui.updateMobileControlsVisibility(this.settings.showTouchControls);
    }

    dispose() {
        if (this.rafId !== null) {
            cancelAnimationFrame(this.rafId);
            this.rafId = null;
        }
        window.removeEventListener('resize', this.boundResize);
        document.removeEventListener('visibilitychange', this.boundVisibility);

        this.controls.dispose();
        this.ui.dispose();
        this.audio.dispose();
        this.particles.dispose();
        this.player.dispose();
        this.environment.dispose();
        this.obstacles.dispose();
        this.collectibles.dispose();

        if (this.composer) {
            this.composer.dispose();
            this.composer = null;
        }
        this.renderer.dispose();

        if (this.renderer.domElement && this.renderer.domElement.parentNode) {
            this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
        }
    }
}
