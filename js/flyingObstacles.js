/**
 * Dynamic Flying Obstacles AI & Pool for TRACKRUNNER.
 * Implements all 6 flying obstacle types: Flying Security Drones, Autonomous Hovercars,
 * Flying Robot Units, Cybernetic Surveillance Devices, Moving Aerial Traffic, and
 * Futuristic Hovering Barriers — with clear lane warning indicators and fair hitboxes.
 */

import * as THREE from 'three';
import { CYBERFUNK_PALETTE, LANES, OBSTACLE_TYPES, WORLD_CONFIG } from './config.js';

export class FlyingObstacleManager {
    constructor(scene, audio) {
        this.scene = scene;
        this.audio = audio;

        this.pool = new Map();
        this.activeFlying = [];
        this.geometries = [];
        this.materials = [];
        this.clock = 0;

        this.#createSharedAssets();
        this.#initPool();
    }

    #trackGeo(g) {
        this.geometries.push(g);
        return g;
    }

    #trackMat(m) {
        this.materials.push(m);
        return m;
    }

    #createSharedAssets() {
        this.darkMetal = this.#trackMat(
            new THREE.MeshStandardMaterial({ color: 0x151a2d, roughness: 0.3, metalness: 0.82 })
        );
        this.hoverCarBody = this.#trackMat(
            new THREE.MeshStandardMaterial({ color: 0x1e1038, roughness: 0.22, metalness: 0.85 })
        );
        this.cyanGlow = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: CYBERFUNK_PALETTE.CYAN,
                emissive: CYBERFUNK_PALETTE.CYAN,
                emissiveIntensity: 1.75,
            })
        );
        this.pinkGlow = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: CYBERFUNK_PALETTE.MAGENTA,
                emissive: CYBERFUNK_PALETTE.MAGENTA,
                emissiveIntensity: 1.85,
            })
        );
        this.orangeGlow = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: CYBERFUNK_PALETTE.ORANGE,
                emissive: CYBERFUNK_PALETTE.ORANGE,
                emissiveIntensity: 1.8,
            })
        );
        this.greenGlow = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: CYBERFUNK_PALETTE.GREEN,
                emissive: CYBERFUNK_PALETTE.GREEN,
                emissiveIntensity: 1.65,
            })
        );
        this.scanBeamMat = this.#trackMat(
            new THREE.MeshBasicMaterial({
                color: CYBERFUNK_PALETTE.MAGENTA,
                transparent: true,
                opacity: 0.24,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
            })
        );
        this.warningStripMat = this.#trackMat(
            new THREE.MeshBasicMaterial({
                color: CYBERFUNK_PALETTE.ORANGE,
                transparent: true,
                opacity: 0.42,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
            })
        );

        this.droneSphereGeo = this.#trackGeo(new THREE.OctahedronGeometry(0.68, 1));
        this.droneRingGeo = this.#trackGeo(new THREE.TorusGeometry(0.95, 0.08, 8, 22));
        this.rotorGeo = this.#trackGeo(new THREE.BoxGeometry(2.1, 0.1, 0.28));
        this.scanConeGeo = this.#trackGeo(new THREE.ConeGeometry(0.95, 1.8, 12, 1, true));
        this.warnStripGeo = this.#trackGeo(new THREE.PlaneGeometry(1.7, 7.0));

        this.hoverChassisGeo = this.#trackGeo(new THREE.BoxGeometry(2.1, 0.85, 3.6));
        this.hoverWingGeo = this.#trackGeo(new THREE.BoxGeometry(2.5, 0.16, 1.3));
        this.hoverHeadlightGeo = this.#trackGeo(new THREE.BoxGeometry(1.6, 0.2, 0.14));

        this.robotTorsoGeo = this.#trackGeo(new THREE.BoxGeometry(1.15, 1.25, 0.95));
        this.robotHeadGeo = this.#trackGeo(new THREE.BoxGeometry(0.75, 0.52, 0.75));
        this.robotArmGeo = this.#trackGeo(new THREE.BoxGeometry(0.32, 0.95, 0.35));

        this.barrierBarGeo = this.#trackGeo(new THREE.BoxGeometry(2.45, 0.58, 0.42));
        this.podGeo = this.#trackGeo(new THREE.BoxGeometry(0.38, 0.75, 0.5));
    }

    #initPool() {
        const counts = {
            [OBSTACLE_TYPES.FLYING_DRONE]: 6,
            [OBSTACLE_TYPES.HOVER_CAR]: 5,
            [OBSTACLE_TYPES.FLYING_ROBOT]: 5,
            [OBSTACLE_TYPES.SURVEILLANCE_POD]: 5,
            [OBSTACLE_TYPES.AERIAL_TRAFFIC]: 5,
            [OBSTACLE_TYPES.HOVER_BARRIER]: 5,
        };

        for (const [type, count] of Object.entries(counts)) {
            const list = [];
            for (let i = 0; i < count; i++) {
                const item = this.#buildFlyingInstance(type);
                item.mesh.visible = false;
                this.scene.add(item.mesh);
                list.push(item);
            }
            this.pool.set(type, list);
        }
    }

    #buildFlyingInstance(type) {
        const group = new THREE.Group();
        let meta = {};

        // Ground warning shadow/beacon marker so depth is always readable
        const warn = new THREE.Mesh(this.warnStripGeo, this.warningStripMat);
        warn.rotation.x = -Math.PI / 2;
        warn.position.set(0, 0.03, 1.6);
        group.add(warn);

        if (type === OBSTACLE_TYPES.FLYING_DRONE) {
            const core = new THREE.Mesh(this.droneSphereGeo, this.darkMetal);
            core.position.y = 1.15;
            core.castShadow = true;
            group.add(core);

            const ring = new THREE.Mesh(this.droneRingGeo, this.pinkGlow);
            ring.rotation.x = Math.PI / 2;
            ring.position.y = 1.15;
            group.add(ring);

            const rotor = new THREE.Mesh(this.rotorGeo, this.orangeGlow);
            rotor.position.y = 1.58;
            group.add(rotor);

            const beam = new THREE.Mesh(this.scanConeGeo, this.scanBeamMat);
            beam.position.y = 0.85;
            group.add(beam);

            meta = {
                halfW: 0.88,
                minY: 0.35,
                maxY: 1.95,
                halfD: 0.78,
                spinner: rotor,
                extraSpeed: 2.5,
                soundType: 'drone',
            };
        } else if (type === OBSTACLE_TYPES.HOVER_CAR) {
            const chassis = new THREE.Mesh(this.hoverChassisGeo, this.hoverCarBody);
            chassis.position.y = 1.02;
            chassis.castShadow = true;
            group.add(chassis);

            const wings = new THREE.Mesh(this.hoverWingGeo, this.darkMetal);
            wings.position.y = 0.82;
            group.add(wings);

            const headLights = new THREE.Mesh(this.hoverHeadlightGeo, this.cyanGlow);
            headLights.position.set(0, 0.98, 1.84);
            group.add(headLights);

            const thruster = new THREE.Mesh(this.hoverHeadlightGeo, this.pinkGlow);
            thruster.position.set(0, 0.96, -1.84);
            group.add(thruster);

            meta = {
                halfW: 1.04,
                minY: 0.35,
                maxY: 1.75,
                halfD: 1.8,
                extraSpeed: 13.0, // zooms oncoming down its lane!
                soundType: 'hovercar',
            };
        } else if (type === OBSTACLE_TYPES.FLYING_ROBOT) {
            const torso = new THREE.Mesh(this.robotTorsoGeo, this.darkMetal);
            torso.position.y = 1.25;
            torso.castShadow = true;
            group.add(torso);

            const head = new THREE.Mesh(this.robotHeadGeo, this.darkMetal);
            head.position.y = 2.15;
            group.add(head);

            const eye = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.16, 0.15), this.pinkGlow);
            eye.position.set(0, 2.18, 0.36);
            group.add(eye);

            for (const s of [-1, 1]) {
                const arm = new THREE.Mesh(this.robotArmGeo, this.orangeGlow);
                arm.position.set(s * 0.78, 1.25, 0);
                group.add(arm);
            }

            meta = {
                halfW: 0.86,
                minY: 0.45,
                maxY: 2.45,
                halfD: 0.65,
                extraSpeed: 4.0,
                soundType: 'drone',
            };
        } else if (type === OBSTACLE_TYPES.SURVEILLANCE_POD) {
            // High hovering scanner pod — slide under OR change lane!
            const pod = new THREE.Mesh(this.droneSphereGeo, this.darkMetal);
            pod.position.y = 2.05;
            pod.castShadow = true;
            group.add(pod);

            const ring = new THREE.Mesh(this.droneRingGeo, this.greenGlow);
            ring.rotation.x = Math.PI / 2;
            ring.position.y = 2.05;
            group.add(ring);

            const beam = new THREE.Mesh(this.scanConeGeo, this.scanBeamMat);
            beam.position.y = 1.4;
            group.add(beam);

            meta = {
                halfW: 0.9,
                minY: 1.32,
                maxY: 2.8,
                halfD: 0.75,
                spinner: ring,
                extraSpeed: 0,
                soundType: 'drone',
            };
        } else if (type === OBSTACLE_TYPES.AERIAL_TRAFFIC) {
            const pod = new THREE.Mesh(this.hoverChassisGeo, this.darkMetal);
            pod.scale.set(0.85, 0.9, 1.0);
            pod.position.y = 1.25;
            pod.castShadow = true;
            group.add(pod);

            const strip = new THREE.Mesh(this.hoverHeadlightGeo, this.orangeGlow);
            strip.position.set(0, 1.25, 1.82);
            group.add(strip);

            meta = {
                halfW: 0.95,
                minY: 0.55,
                maxY: 1.95,
                halfD: 1.7,
                extraSpeed: 10.5,
                soundType: 'hovercar',
            };
        } else {
            // HOVER_BARRIER: Levitating dual-thruster energy barrier at jumpable height
            for (const s of [-1, 1]) {
                const pod = new THREE.Mesh(this.podGeo, this.darkMetal);
                pod.position.set(s * 1.15, 0.65, 0);
                group.add(pod);
            }
            const bar = new THREE.Mesh(this.barrierBarGeo, this.pinkGlow);
            bar.position.y = 0.72;
            group.add(bar);

            meta = {
                halfW: 1.05,
                minY: 0.15,
                maxY: 1.04,
                halfD: 0.32,
                extraSpeed: 0,
                soundType: 'drone',
            };
        }

        return {
            type,
            mesh: group,
            active: false,
            hitTriggered: false,
            countedAvoided: false,
            soundPlayed: false,
            baseX: 0,
            moveCenterX: 0,
            moveAmplitude: 0,
            movePhase: 0,
            moveSpeed: 0,
            bobPhase: Math.random() * Math.PI * 2,
            z: 0,
            ...meta,
        };
    }

    spawnFlying({ type, laneIdx, pair, z, tier = 1 }) {
        const list = this.pool.get(type);
        if (!list) return null;

        let item = null;
        for (const cand of list) {
            if (!cand.active) {
                item = cand;
                break;
            }
        }
        if (!item) return null;

        item.active = true;
        item.hitTriggered = false;
        item.countedAvoided = false;
        item.soundPlayed = false;
        item.z = z;

        if (pair && (type === OBSTACLE_TYPES.FLYING_DRONE || type === OBSTACLE_TYPES.FLYING_ROBOT)) {
            const xA = LANES.POSITIONS[pair[0]];
            const xB = LANES.POSITIONS[pair[1]];
            item.moveCenterX = (xA + xB) * 0.5;
            item.moveAmplitude = Math.abs(xB - xA) * 0.5;
            item.movePhase = Math.random() * Math.PI * 2;
            item.moveSpeed = 1.9 + tier * 0.28;
            item.mesh.position.set(item.moveCenterX, 0, z);
        } else {
            item.moveAmplitude = 0;
            item.moveSpeed = 0;
            item.baseX = LANES.POSITIONS[laneIdx];
            item.mesh.position.set(item.baseX, 0, z);
        }

        item.mesh.visible = true;
        this.activeFlying.push(item);
        return item;
    }

    update(dt, worldSpeed, callbacks) {
        this.clock += dt;

        for (let i = this.activeFlying.length - 1; i >= 0; i--) {
            const f = this.activeFlying[i];
            f.z += (worldSpeed + f.extraSpeed) * dt;

            if (f.moveAmplitude > 0) {
                f.movePhase += f.moveSpeed * dt;
                f.mesh.position.x = f.moveCenterX + Math.sin(f.movePhase) * f.moveAmplitude;
            }

            f.mesh.position.y = Math.sin(this.clock * 4.2 + f.bobPhase) * 0.09;
            f.mesh.position.z = f.z;

            if (f.spinner) {
                f.spinner.rotation.y += dt * 6.5;
            }

            // Proximity audio cue before arrival
            if (!f.soundPlayed && f.z > -48 && f.z < -25) {
                f.soundPlayed = true;
                if (f.soundType === 'hovercar') {
                    this.audio?.playHovercarPass?.();
                } else {
                    this.audio?.playDroneHum?.();
                }
            }

            // Count avoided once safely past player
            if (!f.countedAvoided && !f.hitTriggered && f.z > 1.5) {
                f.countedAvoided = true;
                callbacks?.onObstacleAvoided?.();
            }

            if (f.z > WORLD_CONFIG.DESPAWN_Z) {
                f.active = false;
                f.mesh.visible = false;
                this.activeFlying.splice(i, 1);
            }
        }
    }

    checkCollision(playerBox) {
        for (let i = 0; i < this.activeFlying.length; i++) {
            const obs = this.activeFlying[i];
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
        obs.active = false;
        obs.mesh.visible = false;
        const idx = this.activeFlying.indexOf(obs);
        if (idx !== -1) this.activeFlying.splice(idx, 1);
    }

    reset() {
        for (const item of this.activeFlying) {
            item.active = false;
            item.mesh.visible = false;
        }
        this.activeFlying.length = 0;
    }

    dispose() {
        this.reset();
        for (const list of this.pool.values()) {
            for (const item of list) this.scene.remove(item.mesh);
        }
        this.pool.clear();
        for (const g of this.geometries) g.dispose();
        for (const m of this.materials) m.dispose();
        this.geometries.length = 0;
        this.materials.length = 0;
    }
}
