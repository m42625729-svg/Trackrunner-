/**
 * Pooled Cyberfunk coins & power-up collectibles manager for TRACKRUNNER 2.0.
 * Recognizes all 3 jumpable obstacle types for jump-arc coin spawning
 * and supports Cyberfunk neon power-ups.
 */

import * as THREE from 'three';
import { LANES, OBSTACLE_TYPES, POWERUP_META, POWERUP_TYPES, WORLD_CONFIG } from './config.js';

const JUMPABLE_TYPES = new Set([
    OBSTACLE_TYPES.LOW_BARRIER,
    OBSTACLE_TYPES.ROAD_BARRICADE,
    OBSTACLE_TYPES.CONSTRUCTION_EQUIPMENT,
]);

export class CollectibleManager {
    constructor(scene, particles) {
        this.scene = scene;
        this.particles = particles;

        this.coinPool = [];
        this.activeCoins = [];

        this.powerUpPool = new Map();
        this.activePowerUps = [];

        this.geometries = [];
        this.materials = [];

        this.wavesSincePowerUp = 2;
        this.nextPowerUpThreshold = 5;

        this.#createSharedAssets();
        this.#initPools();
    }

    #trackGeo(geo) {
        this.geometries.push(geo);
        return geo;
    }

    #trackMat(mat) {
        this.materials.push(mat);
        return mat;
    }

    #createSharedAssets() {
        this.coinOuterMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0xffd166,
                emissive: 0xff9f1c,
                emissiveIntensity: 1.2,
                roughness: 0.2,
                metalness: 0.85,
            })
        );
        this.coinCoreMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0xfff3b0,
                emissive: 0xffd000,
                emissiveIntensity: 1.45,
                roughness: 0.18,
                metalness: 0.9,
            })
        );
        this.coinDiscGeo = this.#trackGeo(new THREE.CylinderGeometry(0.42, 0.42, 0.1, 18));
        this.coinRimGeo = this.#trackGeo(new THREE.TorusGeometry(0.42, 0.055, 8, 20));
        this.coinInnerGeo = this.#trackGeo(new THREE.OctahedronGeometry(0.18, 0));

        this.haloRingGeo = this.#trackGeo(new THREE.TorusGeometry(0.64, 0.045, 8, 24));
    }

    #initPools() {
        for (let i = 0; i < 60; i++) {
            const coinGroup = new THREE.Group();

            const disc = new THREE.Mesh(this.coinDiscGeo, this.coinOuterMat);
            disc.rotation.x = Math.PI / 2;
            coinGroup.add(disc);

            const rim = new THREE.Mesh(this.coinRimGeo, this.coinCoreMat);
            coinGroup.add(rim);

            const inner = new THREE.Mesh(this.coinInnerGeo, this.coinCoreMat);
            coinGroup.add(inner);

            coinGroup.visible = false;
            this.scene.add(coinGroup);

            this.coinPool.push({
                mesh: coinGroup,
                active: false,
                baseY: 0.88,
                phase: Math.random() * Math.PI * 2,
                magnetized: false,
                z: 0,
            });
        }

        for (const type of Object.values(POWERUP_TYPES)) {
            const list = [];
            for (let i = 0; i < 3; i++) {
                const mesh = this.#buildPowerUpMesh(type);
                mesh.visible = false;
                this.scene.add(mesh);
                list.push({
                    type,
                    mesh,
                    active: false,
                    baseY: 1.1,
                    phase: Math.random() * Math.PI * 2,
                    z: 0,
                });
            }
            this.powerUpPool.set(type, list);
        }
    }

    #buildPowerUpMesh(type) {
        const meta = POWERUP_META[type];
        const group = new THREE.Group();

        const mainMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: meta.color,
                emissive: meta.color,
                emissiveIntensity: 1.55,
                roughness: 0.18,
                metalness: 0.65,
            })
        );
        const trimMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0xffffff,
                emissive: meta.color,
                emissiveIntensity: 1.15,
                roughness: 0.2,
                metalness: 0.8,
            })
        );
        const haloMat = this.#trackMat(
            new THREE.MeshBasicMaterial({
                color: meta.color,
                transparent: true,
                opacity: 0.82,
                blending: THREE.AdditiveBlending,
            })
        );

        const coreGroup = new THREE.Group();
        group.add(coreGroup);

        if (type === POWERUP_TYPES.MAGNET) {
            const arc = new THREE.Mesh(
                this.#trackGeo(new THREE.TorusGeometry(0.32, 0.1, 10, 20, Math.PI)),
                mainMat
            );
            arc.position.y = 0.08;
            coreGroup.add(arc);

            const legGeo = this.#trackGeo(new THREE.CylinderGeometry(0.1, 0.1, 0.28, 10));
            const tipGeo = this.#trackGeo(new THREE.CylinderGeometry(0.105, 0.105, 0.12, 10));
            for (const side of [-1, 1]) {
                const leg = new THREE.Mesh(legGeo, mainMat);
                leg.position.set(side * 0.32, -0.06, 0);
                coreGroup.add(leg);

                const tip = new THREE.Mesh(tipGeo, trimMat);
                tip.position.set(side * 0.32, -0.22, 0);
                coreGroup.add(tip);
            }
        } else if (type === POWERUP_TYPES.SHIELD) {
            const crystal = new THREE.Mesh(this.#trackGeo(new THREE.IcosahedronGeometry(0.42, 0)), mainMat);
            crystal.scale.set(1.0, 1.2, 0.55);
            coreGroup.add(crystal);

            const ring = new THREE.Mesh(
                this.#trackGeo(new THREE.TorusGeometry(0.54, 0.045, 8, 20)),
                trimMat
            );
            coreGroup.add(ring);
        } else if (type === POWERUP_TYPES.SPEED_BOOST) {
            const cone = new THREE.Mesh(this.#trackGeo(new THREE.ConeGeometry(0.28, 0.72, 6)), mainMat);
            cone.position.y = 0.08;
            coreGroup.add(cone);

            const fin = new THREE.Mesh(this.#trackGeo(new THREE.BoxGeometry(0.75, 0.16, 0.12)), trimMat);
            fin.position.y = -0.15;
            coreGroup.add(fin);
        } else {
            const prism = new THREE.Mesh(this.#trackGeo(new THREE.OctahedronGeometry(0.38, 0)), mainMat);
            coreGroup.add(prism);

            const orbit = new THREE.Mesh(
                this.#trackGeo(new THREE.TorusGeometry(0.52, 0.04, 8, 20)),
                trimMat
            );
            orbit.rotation.x = Math.PI / 3;
            coreGroup.add(orbit);
        }

        const halo = new THREE.Mesh(this.haloRingGeo, haloMat);
        halo.rotation.x = Math.PI / 2;
        halo.position.y = -0.58;
        group.add(halo);

        group.userData.coreGroup = coreGroup;
        group.userData.halo = halo;

        return group;
    }

    #spawnCoin(x, y, z) {
        for (const coin of this.coinPool) {
            if (!coin.active) {
                coin.active = true;
                coin.magnetized = false;
                coin.baseY = y;
                coin.z = z;
                coin.mesh.position.set(x, y, z);
                coin.mesh.visible = true;
                this.activeCoins.push(coin);
                return coin;
            }
        }
        return null;
    }

    #spawnPowerUp(type, x, z) {
        const list = this.powerUpPool.get(type);
        if (!list) return null;
        for (const item of list) {
            if (!item.active) {
                item.active = true;
                item.z = z;
                item.mesh.position.set(x, item.baseY, z);
                item.mesh.visible = true;
                this.activePowerUps.push(item);
                return item;
            }
        }
        return null;
    }

    spawnForWave(wave, waveIndex, distanceMeters) {
        this.wavesSincePowerUp++;

        let spawnedPowerUpLane = -1;
        if (this.wavesSincePowerUp >= this.nextPowerUpThreshold) {
            const candidateLanes =
                wave.openLanes.length > 0 ? wave.openLanes : [0, 1, 2];
            const laneIdx = candidateLanes[Math.floor(Math.random() * candidateLanes.length)];

            const types = Object.values(POWERUP_TYPES);
            const chosenType = types[(waveIndex + Math.floor(Math.random() * types.length)) % types.length];
            const zOff = wave.openLanes.includes(laneIdx) ? 0 : 9.0;
            this.#spawnPowerUp(chosenType, LANES.POSITIONS[laneIdx], wave.z + zOff);
            this.wavesSincePowerUp = 0;
            this.nextPowerUpThreshold = 5 + Math.floor(Math.random() * 4);
            spawnedPowerUpLane = laneIdx;
        }

        if (wave.patternKind === 'WALL_JUMP') {
            const arcLane = Math.floor(Math.random() * 3);
            const x = LANES.POSITIONS[arcLane];
            const offsets = [-4.2, -2.1, 0, 2.1, 4.2];
            const heights = [0.85, 1.85, 2.45, 1.85, 0.85];
            for (let i = 0; i < offsets.length; i++) {
                this.#spawnCoin(x, heights[i], wave.z + offsets[i]);
            }
            return;
        }

        if (wave.patternKind === 'WALL_SLIDE') {
            const slideLane = Math.floor(Math.random() * 3);
            const x = LANES.POSITIONS[slideLane];
            for (let i = -2; i <= 2; i++) {
                this.#spawnCoin(x, 0.52, wave.z + i * 2.1);
            }
            return;
        }

        const coinCandidates = wave.openLanes.filter((l) => l !== spawnedPowerUpLane);
        if (coinCandidates.length > 0 && Math.random() < 0.85) {
            const laneIdx = coinCandidates[Math.floor(Math.random() * coinCandidates.length)];
            const x = LANES.POSITIONS[laneIdx];
            const count = distanceMeters > 400 ? 5 : 4;
            for (let i = 0; i < count; i++) {
                this.#spawnCoin(x, 0.88, wave.z - 5 + i * 2.4);
            }
        } else {
            const jumpTarget = wave.placements.find((p) => JUMPABLE_TYPES.has(p.type));
            if (jumpTarget) {
                const offsets = [-3.6, -1.8, 0, 1.8, 3.6];
                const heights = [0.9, 1.85, 2.4, 1.85, 0.9];
                for (let i = 0; i < offsets.length; i++) {
                    this.#spawnCoin(jumpTarget.x, heights[i], wave.z + offsets[i]);
                }
            }
        }
    }

    update(dt, worldSpeed, player, hasMagnet, callbacks) {
        const playerCenterY = player.y + (player.sliding ? 0.5 : 1.0);

        for (let i = this.activeCoins.length - 1; i >= 0; i--) {
            const coin = this.activeCoins[i];
            coin.z += worldSpeed * dt;
            coin.phase += dt * 3.8;

            if (hasMagnet && coin.z > -24 && coin.z < 3.0) {
                coin.magnetized = true;
            }

            if (coin.magnetized) {
                const dx = player.x - coin.mesh.position.x;
                const dy = playerCenterY - coin.mesh.position.y;
                const dz = 0 - coin.z;
                const pull = 1 - Math.exp(-15 * dt);
                coin.mesh.position.x += dx * pull;
                coin.mesh.position.y += dy * pull;
                coin.z += dz * pull;
            } else {
                coin.mesh.position.y = coin.baseY + Math.sin(coin.phase) * 0.14;
            }

            coin.mesh.position.z = coin.z;
            coin.mesh.rotation.y += dt * 3.6;

            const dx = Math.abs(player.x - coin.mesh.position.x);
            const dy = Math.abs(playerCenterY - coin.mesh.position.y);
            const dz = Math.abs(coin.z);
            if (dx < 0.95 && dy < 1.15 && dz < 0.95) {
                this.particles?.emitBurst(
                    coin.mesh.position.x,
                    coin.mesh.position.y,
                    0,
                    0xffd166,
                    12,
                    { speed: 4.8, upward: 3.6, life: 0.38, scale: 0.85 }
                );
                this.#releaseCoin(coin, i);
                callbacks?.onCoinCollected?.();
                continue;
            }

            if (coin.z > WORLD_CONFIG.DESPAWN_Z) {
                this.#releaseCoin(coin, i);
            }
        }

        for (let i = this.activePowerUps.length - 1; i >= 0; i--) {
            const p = this.activePowerUps[i];
            p.z += worldSpeed * dt;
            p.phase += dt * 3.0;

            p.mesh.position.z = p.z;
            p.mesh.position.y = p.baseY + Math.sin(p.phase) * 0.18;

            const core = p.mesh.userData.coreGroup;
            if (core) core.rotation.y += dt * 2.4;
            const halo = p.mesh.userData.halo;
            if (halo) {
                halo.scale.setScalar(1 + Math.sin(p.phase * 2) * 0.08);
            }

            const dx = Math.abs(player.x - p.mesh.position.x);
            const dy = Math.abs(playerCenterY - p.mesh.position.y);
            const dz = Math.abs(p.z);
            if (dx < 1.08 && dy < 1.3 && dz < 1.1) {
                const meta = POWERUP_META[p.type];
                this.particles?.emitBurst(
                    p.mesh.position.x,
                    p.mesh.position.y,
                    0,
                    meta.color,
                    20,
                    { speed: 6.5, upward: 4.8, life: 0.5, scale: 1.1 }
                );
                this.#releasePowerUp(p, i);
                callbacks?.onPowerUpCollected?.(p.type);
                continue;
            }

            if (p.z > WORLD_CONFIG.DESPAWN_Z) {
                this.#releasePowerUp(p, i);
            }
        }
    }

    #releaseCoin(coin, activeIndex) {
        coin.active = false;
        coin.magnetized = false;
        coin.mesh.visible = false;
        this.activeCoins.splice(activeIndex, 1);
    }

    #releasePowerUp(item, activeIndex) {
        item.active = false;
        item.mesh.visible = false;
        this.activePowerUps.splice(activeIndex, 1);
    }

    reset() {
        for (let i = this.activeCoins.length - 1; i >= 0; i--) {
            this.#releaseCoin(this.activeCoins[i], i);
        }
        for (let i = this.activePowerUps.length - 1; i >= 0; i--) {
            this.#releasePowerUp(this.activePowerUps[i], i);
        }
        this.wavesSincePowerUp = 2;
        this.nextPowerUpThreshold = 5;
    }

    dispose() {
        this.reset();
        for (const coin of this.coinPool) this.scene.remove(coin.mesh);
        for (const list of this.powerUpPool.values()) {
            for (const item of list) this.scene.remove(item.mesh);
        }
        this.coinPool.length = 0;
        this.powerUpPool.clear();

        for (const g of this.geometries) g.dispose();
        for (const m of this.materials) m.dispose();
        this.geometries.length = 0;
        this.materials.length = 0;
    }
}
