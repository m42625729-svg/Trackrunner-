/**
 * Core GameManager for TRACKRUNNER ("Welcome to the Cyberfunk World.").
 * Integrates Lobby Sections (HOME, PLAY, CHARACTERS, UPGRADE LAB, MISSIONS, SETTINGS),
 * Economy & Missions, 10 Playable Characters, 3 City Zones, Flying Obstacles,
 * EffectComposer Bloom, and Responsive Third-Person Chase Camera.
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
    LOBBY_SECTIONS,
    POWERUP_META,
    POWERUP_TYPES,
    SCORING_CONFIG,
    SPEED_CONFIG,
} from './config.js';
import { getCharacterById } from './characters.js';
import { StorageManager } from './storage.js';
import { EconomyManager } from './economy.js';
import { MissionManager } from './missions.js';
import { CharacterAssetLoader } from './characterLoader.js';
import { AudioManager } from './audio.js';
import { InputController } from './controls.js';
import { ParticleSystem } from './particles.js';
import { Player } from './player.js';
import { Environment } from './environment.js';
import { FlyingObstacleManager } from './flyingObstacles.js';
import { ObstacleManager } from './obstacles.js';
import { CollectibleManager } from './collectibles.js';
import { UIManager } from './ui.js';

export class GameManager {
    constructor(container) {
        this.container = container;
        this.storage = new StorageManager();
        this.economy = new EconomyManager(this.storage);
        this.missions = new MissionManager(this.storage, this.economy);
        this.characterLoader = new CharacterAssetLoader();
        this.settings = this.storage.getSettings();

        this.state = GAME_STATES.DASHBOARD;
        this.activeSection = LOBBY_SECTIONS.HOME;
        this.previewCharacterId = this.economy.getSelectedCharacterId();
        this.showcaseYaw = 0;

        this.lastFrameTime = performance.now();
        this.rafId = null;

        // Run metrics
        this.distance = 0;
        this.score = 0;
        this.bonusScore = 0;
        this.coins = 0;
        this.obstaclesAvoided = 0;
        this.currentZoneName = 'NEON DISTRICT';
        this.currentSpeed = SPEED_CONFIG.BASE_SPEED;
        this.runModifiers = this.economy.getEffectiveGameplayModifiers();
        this.activePowerUps = {
            [POWERUP_TYPES.MAGNET]: 0,
            [POWERUP_TYPES.SHIELD]: 0,
            [POWERUP_TYPES.SPEED_BOOST]: 0,
            [POWERUP_TYPES.COIN_MULTIPLIER]: 0,
        };
        this.activePowerUpMax = { ...this.activePowerUps };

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

        this.ui.syncAllLobbyData();
        this.ui.syncSettings(this.settings);
        this.ui.setState(GAME_STATES.DASHBOARD);
        this.ui.setLobbySection(LOBBY_SECTIONS.HOME);
        this.applyGraphicsQuality(this.settings.graphicsQuality);

        // Load selected 3D character for live Lobby Showcase immediately
        this.player.setCharacter(this.economy.getSelectedCharacterId());

        this.boundResize = () => this.#onResize();
        this.boundVisibility = () => this.#onVisibilityChange();
        window.addEventListener('resize', this.boundResize);
        document.addEventListener('visibilitychange', this.boundVisibility);

        this.#startLoop();
    }

    #initThree() {
        const preset = GRAPHICS_PRESETS[this.settings.graphicsQuality] || GRAPHICS_PRESETS.high;

        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x030512);
        this.scene.fog = new THREE.FogExp2(0x0a1c3d, preset.fogDensity);

        const width = window.innerWidth || 1280;
        const height = window.innerHeight || 720;

        this.camera = new THREE.PerspectiveCamera(64, width / height, 0.1, 400);
        this.camera.position.set(-0.9, 2.0, 4.9);
        this.camera.lookAt(-1.2, 1.1, -6);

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

        this.hemiLight = new THREE.HemisphereLight(0x38bdf8, 0x140d33, 1.1);
        this.scene.add(this.hemiLight);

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

        this.cyanRimLight = new THREE.DirectionalLight(CYBERFUNK_PALETTE.CYAN, 0.95);
        this.cyanRimLight.position.set(-14, 7, -22);
        this.scene.add(this.cyanRimLight);

        this.magentaRimLight = new THREE.DirectionalLight(CYBERFUNK_PALETTE.MAGENTA, 0.85);
        this.magentaRimLight.position.set(14, 6, -18);
        this.scene.add(this.magentaRimLight);

        this.playerNeonLight = new THREE.PointLight(CYBERFUNK_PALETTE.CYAN, 2.2, 22, 1.6);
        this.playerNeonLight.position.set(0, 2.5, -2.5);
        this.scene.add(this.playerNeonLight);
    }

    #initSubsystems() {
        this.audio = new AudioManager(this.settings);
        this.particles = new ParticleSystem(this.scene, 260);
        this.environment = new Environment(this.scene);
        this.player = new Player(this.scene, this.particles, this.audio, this.characterLoader);
        this.flyingObstacles = new FlyingObstacleManager(this.scene, this.audio);
        this.obstacles = new ObstacleManager(this.scene, this.flyingObstacles);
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

        this.ui = new UIManager(this.audio, this.economy, this.missions, {
            onNavigate: (section) => this.navigateLobby(section),
            onStartGame: () => this.startNewRun(),
            onResumeGame: () => this.resumeGame(),
            onRestartGame: () => this.startNewRun(),
            onReturnToMenu: () => this.returnToLobby(),
            onPauseToggle: () => this.#handlePauseKey(false),
            onPreviewCharacter: (charId) => this.previewCharacter(charId),
            onSelectCharacter: (charId) => this.selectCharacter(charId),
            onUpgradeGlobal: (categoryId) => this.purchaseGlobalUpgrade(categoryId),
            onUpgradeAbility: (charId) => this.purchaseAbilityUpgrade(charId),
            onClaimMission: (missionId) => this.claimMission(missionId),
            onToggleMute: () => {
                const updated = this.storage.saveSettings({ muted: !this.settings.muted });
                this.settings = updated;
                this.audio.applySettings(updated);
                this.ui.syncSettings(updated);
            },
            onUpdateSettings: (partial) => this.updateSettings(partial),
            onRotateShowcase: (deltaYaw) => {
                this.showcaseYaw += deltaYaw;
            },
        });
    }

    navigateLobby(section) {
        if (section === LOBBY_SECTIONS.PLAY) {
            this.startNewRun();
            return;
        }
        this.activeSection = section;
        this.ui.setLobbySection(section);

        if (section === LOBBY_SECTIONS.CHARACTERS) {
            this.showcaseYaw = 0.25;
            this.player.setCharacter(this.previewCharacterId);
        } else {
            this.showcaseYaw = 0;
            this.previewCharacterId = this.economy.getSelectedCharacterId();
            this.player.setCharacter(this.previewCharacterId);
        }
        this.ui.syncAllLobbyData();
    }

    previewCharacter(charId) {
        this.previewCharacterId = charId;
        this.showcaseYaw = 0.25;
        this.player.setCharacter(charId);
        this.ui.renderCharactersSection(charId);
    }

    selectCharacter(charId) {
        if (this.economy.selectCharacter(charId)) {
            this.previewCharacterId = charId;
            this.player.setCharacter(charId);
            this.audio.playUpgrade();
            const char = getCharacterById(charId);
            this.ui.showBannerToast(`${char.name} SELECTED!`, char.colorPrimary);
            this.ui.syncAllLobbyData();
        } else {
            const char = getCharacterById(charId);
            this.audio.playErrorBuzz();
            this.ui.showBannerToast(
                `LOCKED — Reach ${char.unlockScore.toLocaleString()} Career Score`,
                '#ff2e93'
            );
        }
    }

    purchaseGlobalUpgrade(categoryId) {
        const res = this.economy.purchaseGlobalUpgrade(categoryId);
        if (res.ok) {
            this.audio.playUpgrade();
            this.ui.showBannerToast(
                `${res.category.name} UPGRADED TO LV.${res.newLevel}!`,
                '#00f5ff'
            );
            this.ui.syncAllLobbyData();
        } else {
            this.audio.playErrorBuzz();
            this.ui.showBannerToast(res.reason, '#ff2e93');
        }
    }

    purchaseAbilityUpgrade(charId) {
        const res = this.economy.purchaseCharacterAbilityUpgrade(charId);
        if (res.ok) {
            this.audio.playUpgrade();
            this.ui.showBannerToast(
                `${res.character.name} ABILITY LV.${res.newLevel}!`,
                res.character.colorPrimary
            );
            this.ui.syncAllLobbyData();
        } else {
            this.audio.playErrorBuzz();
            this.ui.showBannerToast(res.reason, '#ff2e93');
        }
    }

    claimMission(missionId) {
        const res = this.missions.claimReward(missionId);
        if (res.ok) {
            this.audio.playMissionClaim();
            this.ui.showBannerToast(
                `+${res.rewardCoins.toLocaleString()} COINS CLAIMED!`,
                '#ffd166'
            );
            this.ui.syncAllLobbyData();
        } else {
            this.audio.playErrorBuzz();
            this.ui.showBannerToast(res.reason, '#ff2e93');
        }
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

    async startNewRun() {
        this.audio.init();
        this.audio.startMusic();
        this.audio.setMusicTempoScale(1.0);

        const selectedId = this.economy.getSelectedCharacterId();
        this.runModifiers = this.economy.getEffectiveGameplayModifiers();
        this.player.applyModifiers(this.runModifiers);
        await this.player.setCharacter(selectedId);

        this.distance = 0;
        this.score = 0;
        this.bonusScore = 0;
        this.coins = 0;
        this.obstaclesAvoided = 0;
        this.currentZoneName = 'NEON DISTRICT';
        this.currentSpeed = SPEED_CONFIG.BASE_SPEED;
        this.pendingGameOver = false;
        this.crashSequenceTimer = 0;
        this.cameraShake = 0;
        this.cameraRoll = 0;
        this.landingCamDip = 0;
        this.wasGrounded = true;

        for (const key of Object.keys(this.activePowerUps)) {
            this.activePowerUps[key] = 0;
            this.activePowerUpMax[key] = this.runModifiers.powerUpDurations[key] || 10;
        }

        this.player.reset();
        this.environment.reset();
        this.flyingObstacles.reset();
        this.obstacles.reset();
        this.collectibles.reset();
        this.particles.clear();
        this.ui.resetHud(this.economy.getCareer().bestRunScore);

        this.camera.fov = 66;
        this.camera.rotation.z = 0;
        this.camera.updateProjectionMatrix();
        this.camera.position.set(0, 4.35, 8.15);
        this.camera.lookAt(0, 1.55, -14);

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

    returnToLobby() {
        this.pendingGameOver = false;
        this.state = GAME_STATES.DASHBOARD;
        this.activeSection = LOBBY_SECTIONS.HOME;
        this.showcaseYaw = 0;
        this.audio.stopMusic();

        this.player.setCharacter(this.economy.getSelectedCharacterId());
        this.player.reset();
        this.flyingObstacles.reset();
        this.obstacles.reset();
        this.collectibles.reset();
        this.particles.clear();
        this.environment.reset();

        this.camera.fov = 64;
        this.camera.rotation.z = 0;
        this.camera.updateProjectionMatrix();

        this.ui.syncAllLobbyData();
        this.ui.setState(GAME_STATES.DASHBOARD);
        this.ui.setLobbySection(LOBBY_SECTIONS.HOME);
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
        const duration = this.runModifiers.powerUpDurations[type] || 8.0;
        this.activePowerUps[type] = duration;
        this.activePowerUpMax[type] = duration;
        this.bonusScore += SCORING_CONFIG.POWERUP_COLLECT_POINTS;
        this.audio.playPowerUp();
        this.ui.showToast(`${meta.label} (${duration.toFixed(1)}s)!`, meta.hex);
    }

    #handleCoinCollected() {
        const puMult = this.activePowerUps[POWERUP_TYPES.COIN_MULTIPLIER] > 0 ? 2 : 1;
        const coinBonusMult = this.runModifiers.coinBonusMultiplier || 1.0;
        const coinsEarned = Math.max(1, Math.round(puMult * coinBonusMult));
        this.coins += coinsEarned;
        this.bonusScore += Math.round(SCORING_CONFIG.COIN_BASE_POINTS * puMult * coinBonusMult);
        this.audio.playCoin();
    }

    #triggerObstacleImpact(obs) {
        // 1. Active Energy Shield absorbs 1 collision
        if (this.activePowerUps[POWERUP_TYPES.SHIELD] > 0) {
            this.activePowerUps[POWERUP_TYPES.SHIELD] = 0;
            this.player.triggerShieldInvuln(1.0);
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

        // 2. GHOST Stealth Phase Recovery absorbs 1 hit cleanly per run
        if (this.player.consumeGhostRecovery()) {
            this.obstacles.destroyObstacle(obs);
            this.cameraShake = 0.25;
            this.audio.playShieldBreak();
            this.particles.emitBurst(this.player.x, this.player.y + 1.1, 0, CYBERFUNK_PALETTE.GREEN, 22, {
                speed: 8.0,
                upward: 5.0,
                life: 0.5,
                scale: 1.15,
            });
            this.ui.showToast('STEALTH PHASE RECOVERY!', '#10ff88');
            return;
        }

        // 3. Fatal collision -> crash sequence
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

        const result = this.economy.recordRunCompleted({
            score: this.score,
            distance: this.distance,
            coinsCollected: this.coins,
        });

        this.missions.recordRunProgress({
            score: this.score,
            distance: this.distance,
            coinsCollected: this.coins,
            obstaclesAvoided: this.obstaclesAvoided,
            characterId: this.economy.getSelectedCharacterId(),
        });

        if (result.newlyUnlocked.length > 0) {
            this.audio.playUnlock();
        }

        this.ui.syncAllLobbyData();
        this.ui.setState(GAME_STATES.GAME_OVER, {
            distance: this.distance,
            score: this.score,
            coins: this.coins,
            bestScore: result.career.bestRunScore,
            bestDistance: result.career.bestDistance,
            lifetimeScore: result.career.lifetimeScore,
            isNewBestRun: result.isNewBestRun,
            isNewBestDistance: result.isNewBestDistance,
            newlyUnlocked: result.newlyUnlocked,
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

        const enteredZone = this.environment.update(dt, this.currentSpeed, this.distance, this.hemiLight);
        if (enteredZone) {
            this.currentZoneName = enteredZone.name;
            this.ui.showToast(`ENTERING ${enteredZone.name}`, `#${enteredZone.accentA.toString(16).padStart(6, '0')}`);
        }

        this.player.update(dt, this.currentSpeed, this.activePowerUps);

        if (!this.wasGrounded && this.player.grounded) {
            this.landingCamDip = 0.28;
        }
        this.wasGrounded = this.player.grounded;

        const avoidCallback = {
            onObstacleAvoided: () => {
                this.obstaclesAvoided += 1;
            },
        };
        this.flyingObstacles.update(dt, this.currentSpeed, avoidCallback);
        this.obstacles.update(dt, this.currentSpeed, this.distance, this.collectibles, avoidCallback);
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

        this.playerNeonLight.position.set(this.player.x, 2.4 + this.player.y * 0.5, -1.5);
        this.playerNeonLight.intensity = hasBoost ? 2.5 : 2.0;
        this.playerNeonLight.color.setHex(
            hasBoost ? CYBERFUNK_PALETTE.ORANGE : CYBERFUNK_PALETTE.CYAN
        );

        this.#updateGameplayCamera(dt, hasBoost);
        this.ui.updateHud(dt, {
            distance: this.distance,
            score: this.score,
            coins: this.coins,
            speed: this.currentSpeed,
            zoneName: this.currentZoneName,
            activePowerUps: this.activePowerUps,
            activePowerUpMax: this.activePowerUpMax,
        });
    }

    #updateGameplayCamera(dt, hasBoost) {
        const speedNorm =
            (this.currentSpeed - SPEED_CONFIG.BASE_SPEED) /
            (SPEED_CONFIG.MAX_SPEED - SPEED_CONFIG.BASE_SPEED);
        const targetFov = hasBoost ? 77 : 66 + THREE.MathUtils.clamp(speedNorm * 6.5, 0, 7);
        this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-5.5 * dt));
        this.camera.updateProjectionMatrix();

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

        const targetRoll = THREE.MathUtils.clamp(-this.player.bankAngle * 0.14, -0.04, 0.04);
        this.cameraRoll += (targetRoll - this.cameraRoll) * (1 - Math.exp(-9 * dt));
        this.camera.rotation.z += this.cameraRoll;
    }

    #updateDashboardScene(dt) {
        this.menuOrbitTime += dt;
        this.environment.update(dt, SPEED_CONFIG.MENU_CRUISE_SPEED * 0.38, 0, this.hemiLight);
        this.particles.update(dt, SPEED_CONFIG.MENU_CRUISE_SPEED * 0.75);

        const selectedDef = getCharacterById(this.economy?.getSelectedCharacterId?.() || 'nexus');
        this.playerNeonLight.color.setHex(selectedDef.accentHex);
        this.playerNeonLight.intensity = 1.5;

        if (this.activeSection === LOBBY_SECTIONS.CHARACTERS) {
            // Center showcase camera for Characters screen (facing character clearly!)
            this.showcaseYaw += dt * 0.28;
            this.player.updateLobbyIdle(dt, Math.PI + this.showcaseYaw);
            this.playerNeonLight.position.set(0.6, 2.8, 2.1);
            this.camera.position.set(0, 1.55, 3.6);
            this.camera.lookAt(0, 1.05, 0);
            this.camera.rotation.z = 0;
        } else {
            // Home & other lobby sections: protagonist on right showcase, city behind
            this.player.updateLobbyIdle(dt, Math.PI * 0.85 + Math.sin(this.menuOrbitTime * 0.5) * 0.18);
            this.playerNeonLight.position.set(0.7, 3.1, 1.5);
            const wide = (window.innerWidth || 1280) >= 960;
            const camX = wide ? -0.95 : 0.75;
            const lookX = wide ? -1.35 : 0;
            this.camera.position.set(
                camX + Math.sin(this.menuOrbitTime * 0.38) * 0.3,
                1.85 + Math.cos(this.menuOrbitTime * 0.3) * 0.12,
                4.45
            );
            this.camera.lookAt(lookX, 1.08, -6);
            this.camera.rotation.z = 0;
        }
    }

    #updateCountdownScene(dt) {
        this.environment.update(dt, SPEED_CONFIG.MENU_CRUISE_SPEED, 0, this.hemiLight);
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

            if (this.state === GAME_STATES.DASHBOARD) {
                this.#updateDashboardScene(dt);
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
        this.flyingObstacles.dispose();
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
