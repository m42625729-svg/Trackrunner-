/**
 * Pooled obstacle spawner and collision detector for TRACKRUNNER.
 * Uses a single deterministic distance-driven spawner with fair difficulty scaling
 * across 5 distinct obstacle types requiring jump, slide, or lane-change reactions.
 */

import * as THREE from 'three';
import { LANES, OBSTACLE_TYPES, WORLD_CONFIG } from './config.js';

export class ObstacleManager {
    constructor(scene) {
        this.scene = scene;
        this.pool = new Map();
        this.activeObstacles = [];
        this.geometries = [];
        this.materials = [];
        this.textures = [];

        this.spawnCursorDistance = 0;
        this.nextWaveDistance = 26;
        this.waveIndex = 0;

        this.#createSharedAssets();
        this.#initPool();
    }

    #trackGeo(geo) {
        this.geometries.push(geo);
        return geo;
    }

    #trackMat(mat) {
        this.materials.push(mat);
        return mat;
    }

    #trackTex(tex) {
        this.textures.push(tex);
        return tex;
    }

    #createHazardStripeTexture(bgHex, stripeHex) {
        const canvas = document.createElement('canvas');
        canvas.width = 128;
        canvas.height = 64;
        const ctx = canvas.getContext('2d');

        ctx.fillStyle = bgHex;
        ctx.fillRect(0, 0, 128, 64);

        ctx.fillStyle = stripeHex;
        for (let i = -64; i < 192; i += 32) {
            ctx.beginPath();
            ctx.moveTo(i, 0);
            ctx.lineTo(i + 16, 0);
            ctx.lineTo(i - 16, 64);
            ctx.lineTo(i - 32, 64);
            ctx.closePath();
            ctx.fill();
        }

        const tex = new THREE.CanvasTexture(canvas);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(2, 1);
        return this.#trackTex(tex);
    }

    #createSharedAssets() {
        const orangeStripe = this.#createHazardStripeTexture('#1f2937', '#ff6b1a');
        const redStripe = this.#createHazardStripeTexture('#1e1b2e', '#ff2a5f');

        this.darkMetalMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0x1e293b,
                roughness: 0.45,
                metalness: 0.65,
            })
        );
        this.barricadeMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                map: orangeStripe,
                roughness: 0.5,
                metalness: 0.25,
            })
        );
        this.overheadStripeMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                map: redStripe,
                roughness: 0.4,
                metalness: 0.3,
            })
        );
        this.neonRedMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0xff2a5f,
                emissive: 0xff1e4d,
                emissiveIntensity: 1.7,
                roughness: 0.2,
            })
        );
        this.neonAmberMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0xff9f1c,
                emissive: 0xff7700,
                emissiveIntensity: 1.5,
                roughness: 0.2,
            })
        );
        this.laserFieldMat = this.#trackMat(
            new THREE.MeshBasicMaterial({
                color: 0xff2a5f,
                transparent: true,
                opacity: 0.32,
            })
        );
        this.truckBodyMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0x2a1a3d,
                roughness: 0.38,
                metalness: 0.55,
            })
        );
        this.truckAccentMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0x475569,
                roughness: 0.35,
                metalness: 0.7,
            })
        );
        this.droneMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0x3b0d3e,
                roughness: 0.3,
                metalness: 0.75,
            })
        );
        this.droneGlowMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0xff007f,
                emissive: 0xff006e,
                emissiveIntensity: 1.8,
            })
        );

        // Shared geometries
        this.postGeo = this.#trackGeo(new THREE.BoxGeometry(0.22, 1.05, 0.24));
        this.lowBeamGeo = this.#trackGeo(new THREE.BoxGeometry(2.45, 0.38, 0.32));
        this.lowLaserGeo = this.#trackGeo(new THREE.BoxGeometry(2.2, 0.12, 0.12));

        this.barricadeBoardGeo = this.#trackGeo(new THREE.BoxGeometry(2.55, 0.76, 0.34));
        this.barricadeFootGeo = this.#trackGeo(new THREE.BoxGeometry(0.26, 0.42, 0.72));
        this.beaconGeo = this.#trackGeo(new THREE.CylinderGeometry(0.11, 0.13, 0.2, 10));

        this.truckCargoGeo = this.#trackGeo(new THREE.BoxGeometry(2.38, 2.75, 3.85));
        this.truckRoofGeo = this.#trackGeo(new THREE.BoxGeometry(2.1, 0.42, 3.2));
        this.truckCabGeo = this.#trackGeo(new THREE.BoxGeometry(2.15, 1.45, 1.0));
        this.tailLightGeo = this.#trackGeo(new THREE.BoxGeometry(0.55, 0.22, 0.1));

        this.gantryPillarGeo = this.#trackGeo(new THREE.BoxGeometry(0.26, 3.35, 0.36));
        this.gantryBeamGeo = this.#trackGeo(new THREE.BoxGeometry(2.85, 0.78, 0.56));
        this.gantryFieldGeo = this.#trackGeo(new THREE.BoxGeometry(2.32, 1.25, 0.14));

        this.droneBodyGeo = this.#trackGeo(new THREE.OctahedronGeometry(0.88, 1));
        this.droneRingGeo = this.#trackGeo(new THREE.TorusGeometry(1.02, 0.09, 8, 20));
        this.droneBladeGeo = this.#trackGeo(new THREE.BoxGeometry(2.2, 0.16, 0.45));
    }

    #initPool() {
        const counts = {
            [OBSTACLE_TYPES.LOW_BARRIER]: 10,
            [OBSTACLE_TYPES.ROAD_BARRICADE]: 10,
            [OBSTACLE_TYPES.TRAFFIC_BLOCK]: 10,
            [OBSTACLE_TYPES.OVERHEAD_BARRIER]: 10,
            [OBSTACLE_TYPES.MOVING_OBSTACLE]: 6,
        };

        for (const [type, count] of Object.entries(counts)) {
            const list = [];
            for (let i = 0; i < count; i++) {
                const item = this.#buildObstacleInstance(type);
                item.mesh.visible = false;
                this.scene.add(item.mesh);
                list.push(item);
            }
            this.pool.set(type, list);
        }
    }

    #buildObstacleInstance(type) {
        const group = new THREE.Group();
        let meta = {};

        if (type === OBSTACLE_TYPES.LOW_BARRIER) {
            for (const side of [-1, 1]) {
                const post = new THREE.Mesh(this.postGeo, this.darkMetalMat);
                post.position.set(side * 1.15, 0.52, 0);
                post.castShadow = true;
                group.add(post);
            }
            const beam = new THREE.Mesh(this.lowBeamGeo, this.neonRedMat);
            beam.position.set(0, 0.86, 0);
            beam.castShadow = true;
            group.add(beam);

            const laser = new THREE.Mesh(this.lowLaserGeo, this.neonAmberMat);
            laser.position.set(0, 0.42, 0);
            group.add(laser);

            meta = {
                halfW: 1.05,
                minY: 0,
                maxY: 1.02,
                halfD: 0.28,
                requires: 'JUMP',
            };
        } else if (type === OBSTACLE_TYPES.ROAD_BARRICADE) {
            for (const side of [-1, 1]) {
                const foot = new THREE.Mesh(this.barricadeFootGeo, this.darkMetalMat);
                foot.position.set(side * 1.05, 0.21, 0);
                foot.castShadow = true;
                group.add(foot);

                const beacon = new THREE.Mesh(this.beaconGeo, this.neonAmberMat);
                beacon.position.set(side * 1.05, 1.24, 0);
                group.add(beacon);
            }
            const board = new THREE.Mesh(this.barricadeBoardGeo, this.barricadeMat);
            board.position.set(0, 0.78, 0);
            board.castShadow = true;
            group.add(board);

            meta = {
                halfW: 1.1,
                minY: 0,
                maxY: 1.14,
                halfD: 0.36,
                requires: 'JUMP',
            };
        } else if (type === OBSTACLE_TYPES.TRAFFIC_BLOCK) {
            const cargo = new THREE.Mesh(this.truckCargoGeo, this.truckBodyMat);
            cargo.position.set(0, 1.56, 0.28);
            cargo.castShadow = true;
            cargo.receiveShadow = true;
            group.add(cargo);

            const roof = new THREE.Mesh(this.truckRoofGeo, this.truckAccentMat);
            roof.position.set(0, 3.05, 0.28);
            roof.castShadow = true;
            group.add(roof);

            const cab = new THREE.Mesh(this.truckCabGeo, this.truckAccentMat);
            cab.position.set(0, 0.92, -1.78);
            cab.castShadow = true;
            group.add(cab);

            // Glowing rear brake lights facing the player (+Z side)
            for (const side of [-1, 1]) {
                const tail = new THREE.Mesh(this.tailLightGeo, this.neonRedMat);
                tail.position.set(side * 0.76, 0.85, 2.24);
                group.add(tail);

                const beacon = new THREE.Mesh(this.beaconGeo, this.neonAmberMat);
                beacon.position.set(side * 0.85, 3.3, 1.62);
                group.add(beacon);
            }

            meta = {
                halfW: 1.06,
                minY: 0,
                maxY: 3.18,
                halfD: 2.2,
                requires: 'LANE_CHANGE',
            };
        } else if (type === OBSTACLE_TYPES.OVERHEAD_BARRIER) {
            for (const side of [-1, 1]) {
                const pillar = new THREE.Mesh(this.gantryPillarGeo, this.darkMetalMat);
                pillar.position.set(side * 1.34, 1.67, 0);
                pillar.castShadow = true;
                group.add(pillar);
            }
            const topBeam = new THREE.Mesh(this.gantryBeamGeo, this.overheadStripeMat);
            topBeam.position.set(0, 2.94, 0);
            topBeam.castShadow = true;
            group.add(topBeam);

            const barrierPlate = new THREE.Mesh(this.gantryFieldGeo, this.laserFieldMat);
            barrierPlate.position.set(0, 1.98, 0);
            group.add(barrierPlate);

            const bottomBar = new THREE.Mesh(this.lowLaserGeo, this.neonRedMat);
            bottomBar.position.set(0, 1.38, 0);
            group.add(bottomBar);

            meta = {
                halfW: 1.15,
                minY: 1.32,
                maxY: 3.35,
                halfD: 0.34,
                requires: 'SLIDE',
            };
        } else {
            // MOVING_OBSTACLE: Cyber patrol sweeper drone
            const body = new THREE.Mesh(this.droneBodyGeo, this.droneMat);
            body.position.set(0, 1.05, 0);
            body.castShadow = true;
            group.add(body);

            const ring = new THREE.Mesh(this.droneRingGeo, this.droneGlowMat);
            ring.rotation.x = Math.PI / 2;
            ring.position.set(0, 1.05, 0);
            group.add(ring);

            const blade = new THREE.Mesh(this.droneBladeGeo, this.neonRedMat);
            blade.position.set(0, 1.05, 0);
            group.add(blade);

            meta = {
                halfW: 0.92,
                minY: 0.15,
                maxY: 2.0,
                halfD: 0.8,
                requires: 'DODGE_MOVING',
                spinner: blade,
            };
        }

        return {
            type,
            mesh: group,
            active: false,
            hitTriggered: false,
            baseX: 0,
            moveCenterX: 0,
            moveAmplitude: 0,
            movePhase: 0,
            moveSpeed: 0,
            z: 0,
            ...meta,
        };
    }

    #acquire(type) {
        const list = this.pool.get(type);
        if (!list) return null;
        for (const item of list) {
            if (!item.active) {
                item.active = true;
                item.hitTriggered = false;
                item.moveAmplitude = 0;
                item.moveSpeed = 0;
                item.mesh.visible = true;
                return item;
            }
        }
        return null;
    }

    #release(item) {
        item.active = false;
        item.mesh.visible = false;
    }

    reset() {
        for (const item of this.activeObstacles) {
            this.#release(item);
        }
        this.activeObstacles.length = 0;
        this.spawnCursorDistance = 0;
        this.nextWaveDistance = 24;
        this.waveIndex = 0;
    }

    /**
     * Updates obstacle positions, spawns fair waves, and returns newly spawned wave metadata
     * so CollectibleManager can align coins & power-ups cleanly.
     */
    update(dt, worldSpeed, runDistanceMeters, collectibles) {
        this.spawnCursorDistance += worldSpeed * dt;

        // Move active obstacles toward player (+Z)
        for (let i = this.activeObstacles.length - 1; i >= 0; i--) {
            const obs = this.activeObstacles[i];
            obs.z += worldSpeed * dt;

            if (obs.type === OBSTACLE_TYPES.MOVING_OBSTACLE) {
                obs.movePhase += obs.moveSpeed * dt;
                obs.mesh.position.x = obs.moveCenterX + Math.sin(obs.movePhase) * obs.moveAmplitude;
                if (obs.spinner) {
                    obs.spinner.rotation.y += dt * 7.5;
                }
            }

            obs.mesh.position.z = obs.z;

            if (obs.z > WORLD_CONFIG.DESPAWN_Z) {
                this.#release(obs);
                this.activeObstacles.splice(i, 1);
            }
        }

        // Single deterministic spawner
        if (this.spawnCursorDistance >= this.nextWaveDistance) {
            this.spawnCursorDistance = 0;
            const wave = this.#spawnFairWave(runDistanceMeters, worldSpeed);
            if (collectibles && wave) {
                collectibles.spawnForWave(wave, this.waveIndex, runDistanceMeters);
            }
            this.waveIndex++;
        }
    }

    #spawnFairWave(distanceMeters, worldSpeed) {
        const spawnZ = WORLD_CONFIG.SPAWN_Z + 22; // -178
        const lanes = [0, 1, 2]; // index into LANES.POSITIONS

        // Determine difficulty tier from distance
        let tier = 0;
        if (distanceMeters >= 750) tier = 3;
        else if (distanceMeters >= 350) tier = 2;
        else if (distanceMeters >= 110) tier = 1;

        const jumpTypes = [OBSTACLE_TYPES.LOW_BARRIER, OBSTACLE_TYPES.ROAD_BARRICADE];
        const randomJumpType = () => jumpTypes[Math.floor(Math.random() * jumpTypes.length)];
        const pickRandom = (arr) => arr[Math.floor(Math.random() * arr.length)];

        // Build pattern: array of { laneIndex, type, extra? }
        const placements = [];
        let patternKind = 'SINGLE';
        let openLanes = [0, 1, 2];

        const roll = Math.random();

        if (tier === 0) {
            // Warmup: single obstacle, 2 lanes open
            const laneIdx = pickRandom(lanes);
            const type = pickRandom([
                OBSTACLE_TYPES.LOW_BARRIER,
                OBSTACLE_TYPES.ROAD_BARRICADE,
                OBSTACLE_TYPES.TRAFFIC_BLOCK,
                OBSTACLE_TYPES.OVERHEAD_BARRIER,
            ]);
            placements.push({ laneIdx, type });
            openLanes = lanes.filter((l) => l !== laneIdx);
            patternKind = type === OBSTACLE_TYPES.LOW_BARRIER || type === OBSTACLE_TYPES.ROAD_BARRICADE
                ? 'JUMP_SINGLE'
                : type === OBSTACLE_TYPES.OVERHEAD_BARRIER
                  ? 'SLIDE_SINGLE'
                  : 'SINGLE';
        } else if (tier === 1) {
            if (roll < 0.28) {
                // Single moving drone patrolling between 2 adjacent lanes, 3rd lane always safe!
                const pair = Math.random() < 0.5 ? [0, 1] : [1, 2];
                const safeLane = pair[0] === 0 ? 2 : 0;
                placements.push({ laneIdx: pair[0], type: OBSTACLE_TYPES.MOVING_OBSTACLE, pair });
                openLanes = [safeLane];
                patternKind = 'MOVING';
            } else if (roll < 0.72) {
                // Dual lane obstacles (always leaving 1 completely free lane)
                const safeLane = pickRandom(lanes);
                openLanes = [safeLane];
                for (const l of lanes) {
                    if (l === safeLane) continue;
                    const t = pickRandom([
                        OBSTACLE_TYPES.LOW_BARRIER,
                        OBSTACLE_TYPES.ROAD_BARRICADE,
                        OBSTACLE_TYPES.TRAFFIC_BLOCK,
                        OBSTACLE_TYPES.OVERHEAD_BARRIER,
                    ]);
                    placements.push({ laneIdx: l, type: t });
                }
                patternKind = 'DUAL';
            } else {
                const laneIdx = pickRandom(lanes);
                const t = pickRandom([
                    OBSTACLE_TYPES.TRAFFIC_BLOCK,
                    OBSTACLE_TYPES.OVERHEAD_BARRIER,
                    randomJumpType(),
                ]);
                placements.push({ laneIdx, type: t });
                openLanes = lanes.filter((l) => l !== laneIdx);
                patternKind = 'SINGLE';
            }
        } else if (tier === 2) {
            if (roll < 0.2) {
                // Full 3-lane jump hurdle!
                const t = randomJumpType();
                for (const l of lanes) placements.push({ laneIdx: l, type: t });
                openLanes = [];
                patternKind = 'WALL_JUMP';
            } else if (roll < 0.38) {
                // Full 3-lane slide gate!
                for (const l of lanes) {
                    placements.push({ laneIdx: l, type: OBSTACLE_TYPES.OVERHEAD_BARRIER });
                }
                openLanes = [];
                patternKind = 'WALL_SLIDE';
            } else if (roll < 0.62) {
                // Moving drone + 1 static obstacle in the non-overlapping 3rd lane? No — keep 3rd lane safe OR jumpable!
                const pair = Math.random() < 0.5 ? [0, 1] : [1, 2];
                const thirdLane = pair[0] === 0 ? 2 : 0;
                placements.push({ laneIdx: pair[0], type: OBSTACLE_TYPES.MOVING_OBSTACLE, pair });
                // Put a jumpable/slideable hazard in third lane occasionally so player has two valid escapes (wait/dodge OR jump/slide)
                if (Math.random() < 0.5) {
                    placements.push({ laneIdx: thirdLane, type: randomJumpType() });
                    openLanes = [];
                } else {
                    openLanes = [thirdLane];
                }
                patternKind = 'MOVING';
            } else {
                // 2 lanes blocked (at least 1 tall or overhead) + 1 free lane
                const safeLane = pickRandom(lanes);
                openLanes = [safeLane];
                for (const l of lanes) {
                    if (l === safeLane) continue;
                    const t = pickRandom([
                        OBSTACLE_TYPES.TRAFFIC_BLOCK,
                        OBSTACLE_TYPES.OVERHEAD_BARRIER,
                        randomJumpType(),
                    ]);
                    placements.push({ laneIdx: l, type: t });
                }
                patternKind = 'DUAL';
            }
        } else {
            // Tier 3 (750m+): All patterns including 3-lane jump/slide walls, moving drones, and dense 2-lane + 1-action waves
            if (roll < 0.2) {
                const t = randomJumpType();
                for (const l of lanes) placements.push({ laneIdx: l, type: t });
                openLanes = [];
                patternKind = 'WALL_JUMP';
            } else if (roll < 0.38) {
                for (const l of lanes) {
                    placements.push({ laneIdx: l, type: OBSTACLE_TYPES.OVERHEAD_BARRIER });
                }
                openLanes = [];
                patternKind = 'WALL_SLIDE';
            } else if (roll < 0.62) {
                const pair = Math.random() < 0.5 ? [0, 1] : [1, 2];
                const thirdLane = pair[0] === 0 ? 2 : 0;
                placements.push({ laneIdx: pair[0], type: OBSTACLE_TYPES.MOVING_OBSTACLE, pair });
                placements.push({
                    laneIdx: thirdLane,
                    type: Math.random() < 0.5 ? randomJumpType() : OBSTACLE_TYPES.OVERHEAD_BARRIER,
                });
                openLanes = [];
                patternKind = 'MOVING';
            } else {
                // 2 Traffic blocks + 1 jumpable/slideable OR 1 open lane (NEVER 3 traffic blocks!)
                const escapeLane = pickRandom(lanes);
                const useOpen = Math.random() < 0.55;
                if (useOpen) {
                    openLanes = [escapeLane];
                } else {
                    openLanes = [];
                    placements.push({
                        laneIdx: escapeLane,
                        type: Math.random() < 0.5 ? randomJumpType() : OBSTACLE_TYPES.OVERHEAD_BARRIER,
                    });
                }
                for (const l of lanes) {
                    if (l === escapeLane) continue;
                    const t = pickRandom([
                        OBSTACLE_TYPES.TRAFFIC_BLOCK,
                        OBSTACLE_TYPES.OVERHEAD_BARRIER,
                        randomJumpType(),
                    ]);
                    placements.push({ laneIdx: l, type: t });
                }
                patternKind = useOpen ? 'DUAL' : 'MIXED_WALL';
            }
        }

        // Instantiate pooled obstacles
        const spawned = [];
        for (const p of placements) {
            const obs = this.#acquire(p.type);
            if (!obs) continue;

            if (p.type === OBSTACLE_TYPES.MOVING_OBSTACLE && p.pair) {
                const xA = LANES.POSITIONS[p.pair[0]];
                const xB = LANES.POSITIONS[p.pair[1]];
                obs.moveCenterX = (xA + xB) * 0.5;
                obs.moveAmplitude = Math.abs(xB - xA) * 0.5;
                obs.movePhase = Math.random() * Math.PI * 2;
                obs.moveSpeed = 2.0 + tier * 0.25;
                obs.mesh.position.set(obs.moveCenterX, 0, spawnZ);
            } else {
                obs.baseX = LANES.POSITIONS[p.laneIdx];
                obs.mesh.position.set(obs.baseX, 0, spawnZ);
            }

            obs.z = spawnZ;
            this.activeObstacles.push(obs);
            spawned.push({ laneIdx: p.laneIdx, type: p.type, x: obs.mesh.position.x });
        }

        // Compute fair longitudinal gap before next wave, scaled by current speed
        const minSafeTime = patternKind.startsWith('WALL') ? 1.05 : 0.88;
        const speedSafeGap = worldSpeed * minSafeTime;
        const baseGap = Math.max(22, 34 - Math.min(11, distanceMeters * 0.008));
        const extraWallBuffer = patternKind.startsWith('WALL') || placements.some((p) => p.type === OBSTACLE_TYPES.TRAFFIC_BLOCK) ? 5 : 0;
        this.nextWaveDistance = Math.max(speedSafeGap, baseGap) + extraWallBuffer + Math.random() * 6;

        return {
            z: spawnZ,
            openLanes,
            placements: spawned,
            patternKind,
        };
    }

    /**
     * Checks player hitbox against active obstacles.
     * Returns collided obstacle or null.
     */
    checkCollision(playerBox) {
        for (let i = 0; i < this.activeObstacles.length; i++) {
            const obs = this.activeObstacles[i];
            if (obs.hitTriggered) continue;

            const ox = obs.mesh.position.x;
            const oz = obs.z;

            // Quick Z reject
            if (playerBox.maxZ < oz - obs.halfD || playerBox.minZ > oz + obs.halfD) continue;
            // X overlap
            if (playerBox.maxX < ox - obs.halfW || playerBox.minX > ox + obs.halfW) continue;
            // Y overlap (handles jumping over low barriers and sliding under overhead gates)
            if (playerBox.maxY < obs.minY || playerBox.minY > obs.maxY) continue;

            return obs;
        }
        return null;
    }

    destroyObstacle(obs) {
        obs.hitTriggered = true;
        this.#release(obs);
        const idx = this.activeObstacles.indexOf(obs);
        if (idx !== -1) this.activeObstacles.splice(idx, 1);
    }

    dispose() {
        for (const list of this.pool.values()) {
            for (const item of list) {
                this.scene.remove(item.mesh);
            }
        }
        this.pool.clear();
        this.activeObstacles.length = 0;

        for (const g of this.geometries) g.dispose();
        for (const m of this.materials) m.dispose();
        for (const t of this.textures) t.dispose();
        this.geometries.length = 0;
        this.materials.length = 0;
        this.textures.length = 0;
    }
}
