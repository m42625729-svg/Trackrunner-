/**
 * Expanded Ground, Overhead & Subway-Inspired Obstacle Spawner for TRACKRUNNER.
 * Integrates with FlyingObstacleManager for coordinated fair multi-layer obstacle patterns
 * (trains, autonomous cars, barricades, containers, construction rigs, damaged vehicles,
 * 4 overhead slide-under structures, and dynamic flying hazards).
 */

import * as THREE from 'three';
import { CYBERFUNK_PALETTE, LANES, OBSTACLE_TYPES, WORLD_CONFIG } from './config.js';

export class ObstacleManager {
    constructor(scene, flyingManager) {
        this.scene = scene;
        this.flyingManager = flyingManager;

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
        const yellowStripe = this.#createHazardStripeTexture('#1b1a24', '#facc15');

        this.darkChromeMat = this.#trackMat(
            new THREE.MeshStandardMaterial({ color: 0x161e31, roughness: 0.32, metalness: 0.78 })
        );
        this.barricadeMat = this.#trackMat(
            new THREE.MeshStandardMaterial({ map: orangeStripe, roughness: 0.4, metalness: 0.35 })
        );
        this.overheadStripeMat = this.#trackMat(
            new THREE.MeshStandardMaterial({ map: magentaStripe, roughness: 0.35, metalness: 0.4 })
        );
        this.constructionMat = this.#trackMat(
            new THREE.MeshStandardMaterial({ map: yellowStripe, roughness: 0.45, metalness: 0.35 })
        );
        this.containerMat = this.#trackMat(
            new THREE.MeshStandardMaterial({ color: 0x1c2541, roughness: 0.48, metalness: 0.6 })
        );
        this.wreckMat = this.#trackMat(
            new THREE.MeshStandardMaterial({ color: 0x262129, roughness: 0.75, metalness: 0.45 })
        );
        this.trainMat = this.#trackMat(
            new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.24, metalness: 0.86 })
        );
        this.neonPinkMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: CYBERFUNK_PALETTE.PINK,
                emissive: CYBERFUNK_PALETTE.PINK,
                emissiveIntensity: 1.85,
            })
        );
        this.neonCyanMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: CYBERFUNK_PALETTE.CYAN,
                emissive: CYBERFUNK_PALETTE.CYAN,
                emissiveIntensity: 1.65,
            })
        );
        this.neonOrangeMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: CYBERFUNK_PALETTE.ORANGE,
                emissive: CYBERFUNK_PALETTE.ORANGE,
                emissiveIntensity: 1.75,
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
                opacity: 0.45,
                blending: THREE.AdditiveBlending,
            })
        );
        this.carBodyMat = this.#trackMat(
            new THREE.MeshStandardMaterial({ color: 0x120c29, roughness: 0.22, metalness: 0.85 })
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

        this.containerGeo = this.#trackGeo(new THREE.BoxGeometry(2.42, 2.85, 4.4));
        this.containerRibGeo = this.#trackGeo(new THREE.BoxGeometry(2.5, 0.26, 4.45));

        this.constPodGeo = this.#trackGeo(new THREE.BoxGeometry(2.25, 1.04, 1.15));
        this.constArmGeo = this.#trackGeo(new THREE.BoxGeometry(2.4, 0.26, 0.32));

        this.carChassisGeo = this.#trackGeo(new THREE.BoxGeometry(2.34, 1.28, 4.1));
        this.carCabinGeo = this.#trackGeo(new THREE.BoxGeometry(2.02, 1.48, 2.55));
        this.carTrimGeo = this.#trackGeo(new THREE.BoxGeometry(2.42, 0.14, 4.15));
        this.tailLightGeo = this.#trackGeo(new THREE.BoxGeometry(1.9, 0.22, 0.12));

        this.trainHullGeo = this.#trackGeo(new THREE.BoxGeometry(2.48, 3.15, 13.6));
        this.trainNoseGeo = this.#trackGeo(new THREE.BoxGeometry(2.28, 2.1, 1.2));
        this.trainStripeGeo = this.#trackGeo(new THREE.BoxGeometry(2.56, 0.28, 13.2));

        this.gantryPillarGeo = this.#trackGeo(new THREE.BoxGeometry(0.28, 3.35, 0.38));
        this.gantryBeamGeo = this.#trackGeo(new THREE.BoxGeometry(2.9, 0.76, 0.56));
        this.gantryFieldGeo = this.#trackGeo(new THREE.BoxGeometry(2.34, 1.22, 0.12));
        this.holoDiamondGeo = this.#trackGeo(new THREE.OctahedronGeometry(0.32, 0));
        this.pipeGeo = this.#trackGeo(new THREE.CylinderGeometry(0.34, 0.34, 2.86, 12));
        this.signPanelGeo = this.#trackGeo(new THREE.BoxGeometry(2.65, 1.25, 0.24));
    }

    #initPool() {
        const counts = {
            [OBSTACLE_TYPES.LOW_BARRIER]: 8,
            [OBSTACLE_TYPES.ROAD_BARRICADE]: 8,
            [OBSTACLE_TYPES.CONSTRUCTION_EQUIPMENT]: 6,
            [OBSTACLE_TYPES.INDUSTRIAL_CONTAINER]: 6,
            [OBSTACLE_TYPES.DAMAGED_VEHICLE]: 6,
            [OBSTACLE_TYPES.AUTONOMOUS_CAR]: 8,
            [OBSTACLE_TYPES.TRANSPORT_TRAIN]: 4,
            [OBSTACLE_TYPES.OVERHEAD_GATE]: 6,
            [OBSTACLE_TYPES.OVERHEAD_BARRIER]: 6,
            [OBSTACLE_TYPES.LOW_HANGING_STRUCTURE]: 6,
            [OBSTACLE_TYPES.OVERHEAD_ROAD_SIGN]: 6,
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
                const post = new THREE.Mesh(this.postGeo, this.darkChromeMat);
                post.position.set(side * 1.15, 0.52, 0);
                post.castShadow = true;
                group.add(post);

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

            meta = { halfW: 1.05, minY: 0, maxY: 1.02, halfD: 0.28, extraSpeed: 0 };
        } else if (type === OBSTACLE_TYPES.ROAD_BARRICADE) {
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

            meta = { halfW: 1.1, minY: 0, maxY: 1.14, halfD: 0.36, extraSpeed: 0 };
        } else if (type === OBSTACLE_TYPES.CONSTRUCTION_EQUIPMENT) {
            const pod = new THREE.Mesh(this.constPodGeo, this.constructionMat);
            pod.position.y = 0.52;
            pod.castShadow = true;
            group.add(pod);

            const boom = new THREE.Mesh(this.constArmGeo, this.neonOrangeMat);
            boom.position.set(0, 1.05, 0);
            group.add(boom);

            const beacon = new THREE.Mesh(this.beaconGeo, this.neonOrangeMat);
            beacon.position.set(0, 1.24, 0);
            group.add(beacon);

            meta = { halfW: 1.04, minY: 0, maxY: 1.14, halfD: 0.52, extraSpeed: 0, spinner: beacon };
        } else if (type === OBSTACLE_TYPES.INDUSTRIAL_CONTAINER) {
            const box = new THREE.Mesh(this.containerGeo, this.containerMat);
            box.position.y = 1.44;
            box.castShadow = true;
            box.receiveShadow = true;
            group.add(box);

            const topBand = new THREE.Mesh(this.containerRibGeo, this.neonCyanMat);
            topBand.position.y = 2.68;
            group.add(topBand);

            const hazard = new THREE.Mesh(this.containerRibGeo, this.barricadeMat);
            hazard.position.y = 0.35;
            group.add(hazard);

            meta = { halfW: 1.1, minY: 0, maxY: 2.9, halfD: 2.15, extraSpeed: 0 };
        } else if (type === OBSTACLE_TYPES.DAMAGED_VEHICLE) {
            const chassis = new THREE.Mesh(this.carChassisGeo, this.wreckMat);
            chassis.position.y = 0.85;
            chassis.rotation.z = 0.12;
            chassis.rotation.y = 0.1;
            chassis.castShadow = true;
            group.add(chassis);

            const cabin = new THREE.Mesh(this.carCabinGeo, this.darkChromeMat);
            cabin.position.set(0, 1.9, 0.1);
            cabin.rotation.z = 0.12;
            group.add(cabin);

            const hazardGlow = new THREE.Mesh(this.tailLightGeo, this.neonOrangeMat);
            hazardGlow.position.set(0, 1.05, 2.02);
            group.add(hazardGlow);

            meta = { halfW: 1.06, minY: 0, maxY: 2.65, halfD: 2.0, extraSpeed: 0 };
        } else if (type === OBSTACLE_TYPES.AUTONOMOUS_CAR) {
            const chassis = new THREE.Mesh(this.carChassisGeo, this.carBodyMat);
            chassis.position.y = 0.85;
            chassis.castShadow = true;
            group.add(chassis);

            const cabin = new THREE.Mesh(this.carCabinGeo, this.carGlassMat);
            cabin.position.set(0, 2.05, 0.1);
            cabin.castShadow = true;
            group.add(cabin);

            const trim = new THREE.Mesh(this.carTrimGeo, this.neonCyanMat);
            trim.position.y = 0.28;
            group.add(trim);

            const headlights = new THREE.Mesh(this.tailLightGeo, this.neonCyanMat);
            headlights.position.set(0, 0.92, 2.08);
            group.add(headlights);

            const roofBeacon = new THREE.Mesh(this.tailLightGeo, this.neonPinkMat);
            roofBeacon.position.set(0, 2.84, 0.25);
            group.add(roofBeacon);

            meta = { halfW: 1.06, minY: 0, maxY: 2.95, halfD: 2.05, extraSpeed: 7.5 };
        } else if (type === OBSTACLE_TYPES.TRANSPORT_TRAIN) {
            const hull = new THREE.Mesh(this.trainHullGeo, this.trainMat);
            hull.position.y = 1.72;
            hull.castShadow = true;
            hull.receiveShadow = true;
            group.add(hull);

            const nose = new THREE.Mesh(this.trainNoseGeo, this.carGlassMat);
            nose.position.set(0, 1.45, 7.1);
            group.add(nose);

            const stripe = new THREE.Mesh(this.trainStripeGeo, this.neonCyanMat);
            stripe.position.y = 2.05;
            group.add(stripe);

            const bottomRail = new THREE.Mesh(this.trainStripeGeo, this.neonPinkMat);
            bottomRail.position.y = 0.32;
            group.add(bottomRail);

            const headBar = new THREE.Mesh(this.tailLightGeo, this.neonOrangeMat);
            headBar.position.set(0, 0.95, 7.72);
            group.add(headBar);

            meta = { halfW: 1.14, minY: 0, maxY: 3.35, halfD: 7.1, extraSpeed: 5.0 };
        } else {
            // 4 Overhead Slide-Under Obstacles
            for (const side of [-1, 1]) {
                const pillar = new THREE.Mesh(this.gantryPillarGeo, this.darkChromeMat);
                pillar.position.set(side * 1.35, 1.67, 0);
                pillar.castShadow = true;
                group.add(pillar);
            }

            let spinner = null;
            if (type === OBSTACLE_TYPES.OVERHEAD_GATE) {
                const topBeam = new THREE.Mesh(this.gantryBeamGeo, this.overheadStripeMat);
                topBeam.position.y = 2.94;
                group.add(topBeam);

                const field = new THREE.Mesh(this.gantryFieldGeo, this.laserFieldMat);
                field.position.y = 1.98;
                group.add(field);

                const emblem = new THREE.Mesh(this.holoDiamondGeo, this.holoCyanMat);
                emblem.position.set(0, 2.0, 0.14);
                group.add(emblem);
                spinner = emblem;
            } else if (type === OBSTACLE_TYPES.OVERHEAD_BARRIER) {
                const topBeam = new THREE.Mesh(this.gantryBeamGeo, this.darkChromeMat);
                topBeam.position.y = 2.94;
                group.add(topBeam);

                for (const yBar of [1.4, 1.85, 2.3]) {
                    const laser = new THREE.Mesh(this.laserBarGeo, this.neonPinkMat);
                    laser.rotation.z = Math.PI / 2;
                    laser.position.y = yBar;
                    group.add(laser);
                }
            } else if (type === OBSTACLE_TYPES.LOW_HANGING_STRUCTURE) {
                const pipe = new THREE.Mesh(this.pipeGeo, this.constructionMat);
                pipe.rotation.z = Math.PI / 2;
                pipe.position.y = 2.1;
                pipe.castShadow = true;
                group.add(pipe);

                const upper = new THREE.Mesh(this.gantryBeamGeo, this.darkChromeMat);
                upper.position.y = 2.94;
                group.add(upper);
            } else {
                // OVERHEAD_ROAD_SIGN
                const sign = new THREE.Mesh(this.signPanelGeo, this.darkChromeMat);
                sign.position.y = 2.15;
                group.add(sign);

                const trim = new THREE.Mesh(this.laserBarGeo, this.neonCyanMat);
                trim.rotation.z = Math.PI / 2;
                trim.position.y = 1.46;
                group.add(trim);
            }

            const bottomBar = new THREE.Mesh(this.laserBarGeo, this.neonPinkMat);
            bottomBar.rotation.z = Math.PI / 2;
            bottomBar.position.y = 1.38;
            group.add(bottomBar);

            meta = { halfW: 1.15, minY: 1.32, maxY: 3.35, halfD: 0.34, extraSpeed: 0, spinner };
        }

        return {
            type,
            mesh: group,
            active: false,
            hitTriggered: false,
            countedAvoided: false,
            baseX: 0,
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
                item.countedAvoided = false;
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

    update(dt, worldSpeed, runDistanceMeters, collectibles, callbacks) {
        this.animClock += dt;
        this.spawnCursorDistance += worldSpeed * dt;

        for (let i = this.activeObstacles.length - 1; i >= 0; i--) {
            const obs = this.activeObstacles[i];
            obs.z += (worldSpeed + (obs.extraSpeed || 0)) * dt;

            if (obs.spinner) {
                obs.spinner.rotation.y += dt * 4.5;
            }
            obs.mesh.position.z = obs.z;

            if (!obs.countedAvoided && !obs.hitTriggered && obs.z > 1.5) {
                obs.countedAvoided = true;
                callbacks?.onObstacleAvoided?.();
            }

            if (obs.z > WORLD_CONFIG.DESPAWN_Z + 8) {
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
        else if (distanceMeters >= 90) tier = 1;

        const jumpTypes = [
            OBSTACLE_TYPES.LOW_BARRIER,
            OBSTACLE_TYPES.ROAD_BARRICADE,
            OBSTACLE_TYPES.CONSTRUCTION_EQUIPMENT,
        ];
        const tallTypes = [
            OBSTACLE_TYPES.INDUSTRIAL_CONTAINER,
            OBSTACLE_TYPES.DAMAGED_VEHICLE,
            OBSTACLE_TYPES.AUTONOMOUS_CAR,
        ];
        const overheadTypes = [
            OBSTACLE_TYPES.OVERHEAD_GATE,
            OBSTACLE_TYPES.OVERHEAD_BARRIER,
            OBSTACLE_TYPES.LOW_HANGING_STRUCTURE,
            OBSTACLE_TYPES.OVERHEAD_ROAD_SIGN,
        ];
        const flyingTypes = [
            OBSTACLE_TYPES.FLYING_DRONE,
            OBSTACLE_TYPES.HOVER_CAR,
            OBSTACLE_TYPES.FLYING_ROBOT,
            OBSTACLE_TYPES.SURVEILLANCE_POD,
            OBSTACLE_TYPES.AERIAL_TRAFFIC,
            OBSTACLE_TYPES.HOVER_BARRIER,
        ];

        const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
        const placements = [];
        let patternKind = 'SINGLE';
        let openLanes = [0, 1, 2];
        let extraBuffer = 0;
        const roll = Math.random();

        if (tier === 0) {
            // Warmup introduces single ground, overhead, and occasional clean flying drones
            if (roll < 0.25 && this.flyingManager) {
                const laneIdx = pick(lanes);
                const fType = pick([OBSTACLE_TYPES.FLYING_DRONE, OBSTACLE_TYPES.HOVER_BARRIER]);
                this.flyingManager.spawnFlying({ type: fType, laneIdx, z: spawnZ, tier });
                openLanes = lanes.filter((l) => l !== laneIdx);
                patternKind = 'FLYING';
            } else {
                const laneIdx = pick(lanes);
                const type = pick([pick(jumpTypes), pick(tallTypes), pick(overheadTypes)]);
                placements.push({ laneIdx, type });
                openLanes = lanes.filter((l) => l !== laneIdx);
                patternKind = jumpTypes.includes(type)
                    ? 'JUMP_SINGLE'
                    : overheadTypes.includes(type)
                      ? 'SLIDE_SINGLE'
                      : 'SINGLE';
            }
        } else if (tier === 1) {
            if (roll < 0.28 && this.flyingManager) {
                // Flying obstacle combo + open safe lane
                const fType = pick(flyingTypes);
                const pair = Math.random() < 0.5 ? [0, 1] : [1, 2];
                const safeLane = pair[0] === 0 ? 2 : 0;
                const fLane = pick(pair);
                this.flyingManager.spawnFlying({
                    type: fType,
                    laneIdx: fLane,
                    pair: fType === OBSTACLE_TYPES.FLYING_DRONE || fType === OBSTACLE_TYPES.FLYING_ROBOT ? pair : null,
                    z: spawnZ,
                    tier,
                });
                openLanes = [safeLane];
                patternKind = 'FLYING';
            } else if (roll < 0.46) {
                // Subway-inspired Maglev Transport Train blocking 1 lane!
                const trainLane = pick(lanes);
                placements.push({ laneIdx: trainLane, type: OBSTACLE_TYPES.TRANSPORT_TRAIN });
                openLanes = lanes.filter((l) => l !== trainLane);
                patternKind = 'TRAIN_SPLIT';
                extraBuffer = 12;
            } else {
                // Dual obstacles leaving 1 completely free lane
                const safeLane = pick(lanes);
                openLanes = [safeLane];
                for (const l of lanes) {
                    if (l === safeLane) continue;
                    placements.push({ laneIdx: l, type: pick([pick(jumpTypes), pick(tallTypes), pick(overheadTypes)]) });
                }
                patternKind = 'DUAL';
            }
        } else {
            // Tier 2 & 3: Rich combinations (Train + side hazard, Flying Drone + Ground Traffic, 3-lane Jump/Slide walls, Risk-Reward splits)
            if (roll < 0.22 && this.flyingManager) {
                // Flying obstacle + 1 static ground obstacle in non-overlapping lane, 3rd lane ALWAYS safe!
                const pair = Math.random() < 0.5 ? [0, 1] : [1, 2];
                const thirdLane = pair[0] === 0 ? 2 : 0;
                const fType = pick(flyingTypes);
                this.flyingManager.spawnFlying({
                    type: fType,
                    laneIdx: pair[0],
                    pair: fType === OBSTACLE_TYPES.FLYING_DRONE || fType === OBSTACLE_TYPES.FLYING_ROBOT ? pair : null,
                    z: spawnZ,
                    tier,
                });
                if (Math.random() < 0.55) {
                    placements.push({ laneIdx: thirdLane, type: pick(jumpTypes) });
                    openLanes = [];
                } else {
                    openLanes = [thirdLane];
                }
                patternKind = 'FLYING_COMBO';
            } else if (roll < 0.4) {
                // Maglev Transport Train + 1 hazard in another lane (still leaves 1 clean lane!)
                const trainLane = pick(lanes);
                const otherLanes = lanes.filter((l) => l !== trainLane);
                const safeLane = pick(otherLanes);
                const hazardLane = otherLanes.find((l) => l !== safeLane);
                placements.push({ laneIdx: trainLane, type: OBSTACLE_TYPES.TRANSPORT_TRAIN });
                placements.push({ laneIdx: hazardLane, type: pick([pick(jumpTypes), pick(overheadTypes)]) });
                openLanes = [safeLane];
                patternKind = 'TRAIN_SPLIT';
                extraBuffer = 14;
            } else if (roll < 0.56) {
                // Full 3-lane Jump hurdle
                const t = pick(jumpTypes);
                for (const l of lanes) placements.push({ laneIdx: l, type: t });
                openLanes = [];
                patternKind = 'WALL_JUMP';
            } else if (roll < 0.72) {
                // Full 3-lane Slide overhead gate
                const t = pick(overheadTypes);
                for (const l of lanes) placements.push({ laneIdx: l, type: t });
                openLanes = [];
                patternKind = 'WALL_SLIDE';
            } else {
                // Dual/Mixed risk-reward lanes
                const escapeLane = pick(lanes);
                const useOpen = Math.random() < 0.55;
                if (useOpen) {
                    openLanes = [escapeLane];
                } else {
                    openLanes = [];
                    placements.push({
                        laneIdx: escapeLane,
                        type: Math.random() < 0.5 ? pick(jumpTypes) : pick(overheadTypes),
                    });
                }
                for (const l of lanes) {
                    if (l === escapeLane) continue;
                    placements.push({ laneIdx: l, type: pick([pick(tallTypes), pick(overheadTypes), pick(jumpTypes)]) });
                }
                patternKind = useOpen ? 'DUAL' : 'MIXED_WALL';
            }
        }

        const spawned = [];
        for (const p of placements) {
            const obs = this.#acquire(p.type);
            if (!obs) continue;
            obs.baseX = LANES.POSITIONS[p.laneIdx];
            obs.mesh.position.set(obs.baseX, 0, spawnZ);
            obs.z = spawnZ;
            this.activeObstacles.push(obs);
            spawned.push({ laneIdx: p.laneIdx, type: p.type, x: obs.baseX });
        }

        const minSafeTime = patternKind.startsWith('WALL') ? 1.05 : 0.9;
        const speedSafeGap = worldSpeed * minSafeTime;
        const baseGap = Math.max(22, 34 - Math.min(11, distanceMeters * 0.008));
        const tallBuffer = placements.some(
            (p) => p.type === OBSTACLE_TYPES.INDUSTRIAL_CONTAINER || p.type === OBSTACLE_TYPES.AUTONOMOUS_CAR
        )
            ? 5
            : 0;
        this.nextWaveDistance =
            Math.max(speedSafeGap, baseGap) + extraBuffer + tallBuffer + Math.random() * 6;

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
        return this.flyingManager ? this.flyingManager.checkCollision(playerBox) : null;
    }

    destroyObstacle(obs) {
        if (this.activeObstacles.includes(obs)) {
            obs.hitTriggered = true;
            this.#release(obs);
            const idx = this.activeObstacles.indexOf(obs);
            if (idx !== -1) this.activeObstacles.splice(idx, 1);
            return;
        }
        this.flyingManager?.destroyObstacle(obs);
    }

    dispose() {
        for (const list of this.pool.values()) {
            for (const item of list) this.scene.remove(item.mesh);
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
