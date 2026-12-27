/**
 * Cyberpunk Obstacles Manager for TRACKRUNNER 2.0.
 * Pooled 6-type obstacle roster: Neon Traffic Barricades, Energy Barriers,
 * Industrial Reactor Pods, Autonomous Cyber Vehicles, Overhead Holographic Laser Gates,
 * and Patrolling Cyber Transport Drones. Maintains fair pattern generation and collision accuracy.
 */

import * as THREE from 'three';
import { CYBERFUNK_PALETTE, LANES, OBSTACLE_TYPES, WORLD_CONFIG } from './config.js';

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
        this.animClock = 0;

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
        const orangeStripe = this.#createHazardStripeTexture('#141628', '#ff7b00');
        const magentaStripe = this.#createHazardStripeTexture('#160b29', '#ff00a8');

        this.darkChromeMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0x161e31,
                roughness: 0.32,
                metalness: 0.78,
            })
        );
        this.barricadeMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                map: orangeStripe,
                roughness: 0.4,
                metalness: 0.35,
            })
        );
        this.overheadStripeMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                map: magentaStripe,
                roughness: 0.35,
                metalness: 0.4,
            })
        );
        this.industrialBodyMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0x1d233a,
                roughness: 0.42,
                metalness: 0.65,
            })
        );
        this.neonPinkMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: CYBERFUNK_PALETTE.PINK,
                emissive: CYBERFUNK_PALETTE.PINK,
                emissiveIntensity: 1.9,
                roughness: 0.2,
            })
        );
        this.neonCyanMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: CYBERFUNK_PALETTE.CYAN,
                emissive: CYBERFUNK_PALETTE.CYAN,
                emissiveIntensity: 1.65,
                roughness: 0.2,
            })
        );
        this.neonOrangeMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: CYBERFUNK_PALETTE.ORANGE,
                emissive: CYBERFUNK_PALETTE.ORANGE,
                emissiveIntensity: 1.75,
                roughness: 0.2,
            })
        );
        this.laserFieldMat = this.#trackMat(
            new THREE.MeshBasicMaterial({
                color: CYBERFUNK_PALETTE.MAGENTA,
                transparent: true,
                opacity: 0.34,
                blending: THREE.AdditiveBlending,
            })
        );
        this.holoCyanMat = this.#trackMat(
            new THREE.MeshBasicMaterial({
                color: CYBERFUNK_PALETTE.CYAN,
                transparent: true,
                opacity: 0.4,
                blending: THREE.AdditiveBlending,
            })
        );
        this.carBodyMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0x120c29,
                roughness: 0.22,
                metalness: 0.85,
            })
        );
        this.carGlassMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0x091a38,
                emissive: 0x004477,
                emissiveIntensity: 0.45,
                roughness: 0.08,
                metalness: 0.9,
            })
        );

        // Shared geometries
        this.postGeo = this.#trackGeo(new THREE.BoxGeometry(0.24, 1.04, 0.32));
        this.laserBarGeo = this.#trackGeo(new THREE.CylinderGeometry(0.06, 0.06, 2.32, 10));
        this.energySheetGeo = this.#trackGeo(new THREE.BoxGeometry(2.26, 0.65, 0.08));

        this.barricadeBoardGeo = this.#trackGeo(new THREE.BoxGeometry(2.55, 0.72, 0.3));
        this.barricadeFootGeo = this.#trackGeo(new THREE.BoxGeometry(0.28, 0.44, 0.78));
        this.beaconGeo = this.#trackGeo(new THREE.CylinderGeometry(0.11, 0.13, 0.22, 10));

        this.indPodGeo = this.#trackGeo(new THREE.BoxGeometry(2.25, 1.08, 1.15));
        this.indVentGeo = this.#trackGeo(new THREE.BoxGeometry(1.7, 0.22, 1.2));

        this.carChassisGeo = this.#trackGeo(new THREE.BoxGeometry(2.34, 1.32, 4.15));
        this.carCabinGeo = this.#trackGeo(new THREE.BoxGeometry(2.02, 1.56, 2.65));
        this.carTrimGeo = this.#trackGeo(new THREE.BoxGeometry(2.42, 0.14, 4.2));
        this.tailLightGeo = this.#trackGeo(new THREE.BoxGeometry(1.9, 0.24, 0.12));

        this.gantryPillarGeo = this.#trackGeo(new THREE.BoxGeometry(0.28, 3.35, 0.38));
        this.gantryBeamGeo = this.#trackGeo(new THREE.BoxGeometry(2.9, 0.76, 0.56));
        this.gantryFieldGeo = this.#trackGeo(new THREE.BoxGeometry(2.34, 1.22, 0.12));
        this.holoDiamondGeo = this.#trackGeo(new THREE.OctahedronGeometry(0.32, 0));

        this.droneBodyGeo = this.#trackGeo(new THREE.OctahedronGeometry(0.84, 1));
        this.droneRingGeo = this.#trackGeo(new THREE.TorusGeometry(1.02, 0.085, 8, 22));
        this.droneBladeGeo = this.#trackGeo(new THREE.BoxGeometry(2.15, 0.14, 0.4));
    }

    #initPool() {
        const counts = {
            [OBSTACLE_TYPES.LOW_BARRIER]: 8,
            [OBSTACLE_TYPES.ROAD_BARRICADE]: 8,
            [OBSTACLE_TYPES.INDUSTRIAL_BLOCK]: 8,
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
            // Energy Barrier: Plasma Emitters + Twin Laser Beams
            for (const side of [-1, 1]) {
                const emitter = new THREE.Mesh(this.postGeo, this.darkChromeMat);
                emitter.position.set(side * 1.15, 0.52, 0);
                emitter.castShadow = true;
                group.add(emitter);

                const cap = new THREE.Mesh(this.beaconGeo, this.neonPinkMat);
                cap.position.set(side * 1.15, 1.08, 0);
                group.add(cap);
            }
            for (const yPos of [0.42, 0.86]) {
                const bar = new THREE.Mesh(this.laserBarGeo, this.neonPinkMat);
                bar.rotation.z = Math.PI / 2;
                bar.position.set(0, yPos, 0);
                group.add(bar);
            }
            const field = new THREE.Mesh(this.energySheetGeo, this.laserFieldMat);
            field.position.set(0, 0.64, 0);
            group.add(field);

            meta = { halfW: 1.05, minY: 0, maxY: 1.02, halfD: 0.28, requires: 'JUMP' };
        } else if (type === OBSTACLE_TYPES.ROAD_BARRICADE) {
            // Neon Traffic Barricade
            for (const side of [-1, 1]) {
                const foot = new THREE.Mesh(this.barricadeFootGeo, this.darkChromeMat);
                foot.position.set(side * 1.06, 0.22, 0);
                foot.castShadow = true;
                group.add(foot);

                const beacon = new THREE.Mesh(this.beaconGeo, this.neonOrangeMat);
                beacon.position.set(side * 1.06, 1.24, 0);
                group.add(beacon);
            }
            const board = new THREE.Mesh(this.barricadeBoardGeo, this.barricadeMat);
            board.position.set(0, 0.78, 0);
            board.castShadow = true;
            group.add(board);

            const holoTop = new THREE.Mesh(this.laserBarGeo, this.neonOrangeMat);
            holoTop.rotation.z = Math.PI / 2;
            holoTop.position.set(0, 1.15, 0);
            group.add(holoTop);

            meta = { halfW: 1.1, minY: 0, maxY: 1.14, halfD: 0.36, requires: 'JUMP' };
        } else if (type === OBSTACLE_TYPES.INDUSTRIAL_BLOCK) {
            // Industrial Cyber-Reactor Pod (Jumpable or Dodge)
            const pod = new THREE.Mesh(this.indPodGeo, this.industrialBodyMat);
            pod.position.set(0, 0.54, 0);
            pod.castShadow = true;
            pod.receiveShadow = true;
            group.add(pod);

            const vent = new THREE.Mesh(this.indVentGeo, this.neonCyanMat);
            vent.position.set(0, 0.62, 0);
            group.add(vent);

            const rim = new THREE.Mesh(this.indVentGeo, this.neonOrangeMat);
            rim.scale.set(1.04, 0.55, 0.96);
            rim.position.set(0, 1.05, 0);
            group.add(rim);

            meta = { halfW: 1.04, minY: 0, maxY: 1.14, halfD: 0.52, requires: 'JUMP' };
        } else if (type === OBSTACLE_TYPES.TRAFFIC_BLOCK) {
            // Futuristic Autonomous Cyber Cruiser (Change Lane!)
            const chassis = new THREE.Mesh(this.carChassisGeo, this.carBodyMat);
            chassis.position.set(0, 0.88, 0);
            chassis.castShadow = true;
            chassis.receiveShadow = true;
            group.add(chassis);

            const cabin = new THREE.Mesh(this.carCabinGeo, this.carGlassMat);
            cabin.position.set(0, 2.2, 0.15);
            cabin.castShadow = true;
            group.add(cabin);

            const trim = new THREE.Mesh(this.carTrimGeo, this.neonCyanMat);
            trim.position.set(0, 0.28, 0);
            group.add(trim);

            const tail = new THREE.Mesh(this.tailLightGeo, this.neonPinkMat);
            tail.position.set(0, 1.12, 2.1);
            group.add(tail);

            const roofBar = new THREE.Mesh(this.tailLightGeo, this.neonOrangeMat);
            roofBar.position.set(0, 3.04, 0.4);
            group.add(roofBar);

            meta = { halfW: 1.06, minY: 0, maxY: 3.15, halfD: 2.1, requires: 'LANE_CHANGE' };
        } else if (type === OBSTACLE_TYPES.OVERHEAD_BARRIER) {
            // Holographic Security Gate + Overhead Laser Curtain (Slide Under!)
            for (const side of [-1, 1]) {
                const pillar = new THREE.Mesh(this.gantryPillarGeo, this.darkChromeMat);
                pillar.position.set(side * 1.35, 1.67, 0);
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

            const bottomBar = new THREE.Mesh(this.laserBarGeo, this.neonPinkMat);
            bottomBar.rotation.z = Math.PI / 2;
            bottomBar.position.set(0, 1.38, 0);
            group.add(bottomBar);

            const holoEmblem = new THREE.Mesh(this.holoDiamondGeo, this.holoCyanMat);
            holoEmblem.position.set(0, 2.02, 0.12);
            group.add(holoEmblem);

            meta = {
                halfW: 1.15,
                minY: 1.32,
                maxY: 3.35,
                halfD: 0.34,
                requires: 'SLIDE',
                spinner: holoEmblem,
            };
        } else {
            // MOVING_OBSTACLE: Futuristic Autonomous Transport Drone
            const body = new THREE.Mesh(this.droneBodyGeo, this.carBodyMat);
            body.position.set(0, 1.06, 0);
            body.castShadow = true;
            group.add(body);

            const ring = new THREE.Mesh(this.droneRingGeo, this.neonPinkMat);
            ring.rotation.x = Math.PI / 2;
            ring.position.set(0, 1.06, 0);
            group.add(ring);

            const blade = new THREE.Mesh(this.droneBladeGeo, this.neonOrangeMat);
            blade.position.set(0, 1.06, 0);
            group.add(blade);

            meta = {
                halfW: 0.9,
                minY: 0.15,
                maxY: 2.0,
                halfD: 0.78,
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

    update(dt, worldSpeed, runDistanceMeters, collectibles) {
        this.animClock += dt;
        this.spawnCursorDistance += worldSpeed * dt;

        for (let i = this.activeObstacles.length - 1; i >= 0; i--) {
            const obs = this.activeObstacles[i];
            obs.z += worldSpeed * dt;

            if (obs.type === OBSTACLE_TYPES.MOVING_OBSTACLE) {
                obs.movePhase += obs.moveSpeed * dt;
                obs.mesh.position.x = obs.moveCenterX + Math.sin(obs.movePhase) * obs.moveAmplitude;
                obs.mesh.position.y = Math.sin(this.animClock * 4.5 + i) * 0.12;
            }
            if (obs.spinner) {
                obs.spinner.rotation.y += dt * 5.2;
            }

            obs.mesh.position.z = obs.z;

            if (obs.z > WORLD_CONFIG.DESPAWN_Z) {
                this.#release(obs);
                this.activeObstacles.splice(i, 1);
            }
        }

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
        const spawnZ = WORLD_CONFIG.SPAWN_Z + 22;
        const lanes = [0, 1, 2];

        let tier = 0;
        if (distanceMeters >= 750) tier = 3;
        else if (distanceMeters >= 350) tier = 2;
        else if (distanceMeters >= 110) tier = 1;

        const jumpTypes = [
            OBSTACLE_TYPES.LOW_BARRIER,
            OBSTACLE_TYPES.ROAD_BARRICADE,
            OBSTACLE_TYPES.INDUSTRIAL_BLOCK,
        ];
        const randomJumpType = () => jumpTypes[Math.floor(Math.random() * jumpTypes.length)];
        const pickRandom = (arr) => arr[Math.floor(Math.random() * arr.length)];

        const placements = [];
        let patternKind = 'SINGLE';
        let openLanes = [0, 1, 2];
        const roll = Math.random();

        if (tier === 0) {
            const laneIdx = pickRandom(lanes);
            const type = pickRandom([
                randomJumpType(),
                OBSTACLE_TYPES.TRAFFIC_BLOCK,
                OBSTACLE_TYPES.OVERHEAD_BARRIER,
            ]);
            placements.push({ laneIdx, type });
            openLanes = lanes.filter((l) => l !== laneIdx);
            patternKind = jumpTypes.includes(type)
                ? 'JUMP_SINGLE'
                : type === OBSTACLE_TYPES.OVERHEAD_BARRIER
                  ? 'SLIDE_SINGLE'
                  : 'SINGLE';
        } else if (tier === 1) {
            if (roll < 0.28) {
                const pair = Math.random() < 0.5 ? [0, 1] : [1, 2];
                const safeLane = pair[0] === 0 ? 2 : 0;
                placements.push({ laneIdx: pair[0], type: OBSTACLE_TYPES.MOVING_OBSTACLE, pair });
                openLanes = [safeLane];
                patternKind = 'MOVING';
            } else if (roll < 0.72) {
                const safeLane = pickRandom(lanes);
                openLanes = [safeLane];
                for (const l of lanes) {
                    if (l === safeLane) continue;
                    const t = pickRandom([
                        randomJumpType(),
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
                if (Math.random() < 0.5) {
                    placements.push({ laneIdx: thirdLane, type: randomJumpType() });
                    openLanes = [];
                } else {
                    openLanes = [thirdLane];
                }
                patternKind = 'MOVING';
            } else {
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

        const minSafeTime = patternKind.startsWith('WALL') ? 1.05 : 0.88;
        const speedSafeGap = worldSpeed * minSafeTime;
        const baseGap = Math.max(22, 34 - Math.min(11, distanceMeters * 0.008));
        const extraWallBuffer =
            patternKind.startsWith('WALL') ||
            placements.some((p) => p.type === OBSTACLE_TYPES.TRAFFIC_BLOCK)
                ? 5
                : 0;
        this.nextWaveDistance = Math.max(speedSafeGap, baseGap) + extraWallBuffer + Math.random() * 6;

        return {
            z: spawnZ,
            openLanes,
            placements: spawned,
            patternKind,
        };
    }

    checkCollision(playerBox) {
        for (let i = 0; i < this.activeObstacles.length; i++) {
            const obs = this.activeObstacles[i];
            if (obs.hitTriggered) continue;

            const ox = obs.mesh.position.x;
            const oz = obs.z;

            if (playerBox.maxZ < oz - obs.halfD || playerBox.minZ > oz + obs.halfD) continue;
            if (playerBox.maxX < ox - obs.halfW || playerBox.minX > ox + obs.halfW) continue;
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
