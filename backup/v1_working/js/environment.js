/**
 * Recycled 3D futuristic highway environment for TRACKRUNNER.
 * Manages endless road segments, lane markings, city buildings, arched street lights,
 * cyber-parkway trees, sky gradient dome, and drifting 3D clouds via object pooling.
 */

import * as THREE from 'three';
import { LANES, WORLD_CONFIG } from './config.js';

export class Environment {
    constructor(scene) {
        this.scene = scene;
        this.segments = [];
        this.clouds = [];
        this.geometries = [];
        this.materials = [];
        this.textures = [];

        this.#createSharedAssets();
        this.#createSkyAndHorizon();
        this.#createClouds();
        this.#createRoadSegments();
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

    #createAsphaltTexture() {
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 256;
        const ctx = canvas.getContext('2d');

        ctx.fillStyle = '#182132';
        ctx.fillRect(0, 0, 256, 256);

        // Subtle longitudinal speed grain
        for (let i = 0; i < 900; i++) {
            const x = Math.random() * 256;
            const y = Math.random() * 256;
            const w = 1 + Math.random() * 2;
            const h = 4 + Math.random() * 14;
            const shade = Math.random() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.14)';
            ctx.fillStyle = shade;
            ctx.fillRect(x, y, w, h);
        }

        // Subtle worn lane track bands
        ctx.fillStyle = 'rgba(0, 220, 255, 0.035)';
        ctx.fillRect(36, 0, 22, 256);
        ctx.fillRect(117, 0, 22, 256);
        ctx.fillRect(198, 0, 22, 256);

        const tex = new THREE.CanvasTexture(canvas);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(1, 3);
        return this.#trackTex(tex);
    }

    #createBuildingTexture(accentHex) {
        const canvas = document.createElement('canvas');
        canvas.width = 128;
        canvas.height = 256;
        const ctx = canvas.getContext('2d');

        ctx.fillStyle = '#0c1426';
        ctx.fillRect(0, 0, 128, 256);

        const cols = 6;
        const rows = 14;
        const cellW = 128 / cols;
        const cellH = 256 / rows;

        for (let r = 1; r < rows - 1; r++) {
            const rowActive = Math.random() > 0.2;
            for (let c = 0; c < cols; c++) {
                if (!rowActive && Math.random() > 0.25) continue;
                const lit = Math.random();
                if (lit < 0.35) {
                    ctx.fillStyle = 'rgba(15, 30, 56, 0.9)';
                } else if (lit < 0.78) {
                    ctx.fillStyle = accentHex;
                } else {
                    ctx.fillStyle = '#a5f3fc';
                }
                ctx.fillRect(c * cellW + 4, r * cellH + 4, cellW - 8, cellH - 8);
            }
        }

        const tex = new THREE.CanvasTexture(canvas);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        return this.#trackTex(tex);
    }

    #createSharedAssets() {
        const asphaltTex = this.#createAsphaltTexture();

        this.roadMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                map: asphaltTex,
                roughness: 0.78,
                metalness: 0.2,
            })
        );

        this.groundMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0x0b1526,
                roughness: 0.92,
                metalness: 0.08,
            })
        );

        this.sidewalkMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0x1c2c47,
                roughness: 0.65,
                metalness: 0.3,
            })
        );

        this.laneLineMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0xcffafe,
                emissive: 0x00d9ff,
                emissiveIntensity: 0.85,
                roughness: 0.3,
            })
        );

        this.neonRailMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0x00f0ff,
                emissive: 0x00b4ff,
                emissiveIntensity: 1.45,
                roughness: 0.25,
            })
        );

        this.poleMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0x334766,
                roughness: 0.4,
                metalness: 0.75,
            })
        );

        this.lampGlowMat = this.#trackMat(
            new THREE.MeshBasicMaterial({
                color: 0x99f6ff,
            })
        );

        this.lampPoolMat = this.#trackMat(
            new THREE.MeshBasicMaterial({
                color: 0x00c8ff,
                transparent: true,
                opacity: 0.09,
                depthWrite: false,
            })
        );

        this.trunkMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0x3a2e39,
                roughness: 0.85,
            })
        );

        this.foliageMatA = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0x0d7a6f,
                emissive: 0x043d3b,
                emissiveIntensity: 0.35,
                roughness: 0.65,
                flatShading: true,
            })
        );

        this.foliageMatB = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0x11998e,
                emissive: 0x064c56,
                emissiveIntensity: 0.4,
                roughness: 0.6,
                flatShading: true,
            })
        );

        this.buildingMats = [
            this.#trackMat(
                new THREE.MeshStandardMaterial({
                    map: this.#createBuildingTexture('#00d4ff'),
                    emissive: 0x005588,
                    emissiveIntensity: 0.35,
                    roughness: 0.45,
                    metalness: 0.4,
                })
            ),
            this.#trackMat(
                new THREE.MeshStandardMaterial({
                    map: this.#createBuildingTexture('#3b82f6'),
                    emissive: 0x102f70,
                    emissiveIntensity: 0.35,
                    roughness: 0.45,
                    metalness: 0.4,
                })
            ),
            this.#trackMat(
                new THREE.MeshStandardMaterial({
                    map: this.#createBuildingTexture('#38bdf8'),
                    emissive: 0x0a4968,
                    emissiveIntensity: 0.38,
                    roughness: 0.4,
                    metalness: 0.5,
                })
            ),
        ];

        this.roofAccentMat = this.#trackMat(
            new THREE.MeshBasicMaterial({
                color: 0x00e5ff,
            })
        );

        this.pylonMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0x1e293b,
                metalness: 0.6,
                roughness: 0.4,
            })
        );

        // Shared geometries
        this.roadGeo = this.#trackGeo(
            new THREE.BoxGeometry(LANES.ROAD_WIDTH, 0.5, WORLD_CONFIG.SEGMENT_LENGTH)
        );
        this.groundGeo = this.#trackGeo(
            new THREE.PlaneGeometry(160, WORLD_CONFIG.SEGMENT_LENGTH)
        );
        this.sidewalkGeo = this.#trackGeo(
            new THREE.BoxGeometry(2.6, 0.64, WORLD_CONFIG.SEGMENT_LENGTH)
        );
        this.dashGeo = this.#trackGeo(new THREE.BoxGeometry(0.18, 0.04, 3.6));
        this.railGeo = this.#trackGeo(new THREE.BoxGeometry(0.18, 0.24, WORLD_CONFIG.SEGMENT_LENGTH));
        this.poleGeo = this.#trackGeo(new THREE.CylinderGeometry(0.08, 0.12, 6.2, 8));
        this.armGeo = this.#trackGeo(new THREE.BoxGeometry(2.1, 0.1, 0.14));
        this.lampBarGeo = this.#trackGeo(new THREE.BoxGeometry(1.4, 0.08, 0.22));
        this.lampPoolGeo = this.#trackGeo(new THREE.CircleGeometry(2.8, 16));
        this.trunkGeo = this.#trackGeo(new THREE.CylinderGeometry(0.14, 0.24, 1.6, 7));
        this.coneLowGeo = this.#trackGeo(new THREE.ConeGeometry(1.15, 2.2, 7));
        this.coneTopGeo = this.#trackGeo(new THREE.ConeGeometry(0.85, 1.8, 7));
        this.buildingUnitGeo = this.#trackGeo(new THREE.BoxGeometry(1, 1, 1));
        this.pylonBodyGeo = this.#trackGeo(new THREE.BoxGeometry(0.28, 1.1, 0.28));
        this.pylonTopGeo = this.#trackGeo(new THREE.BoxGeometry(0.32, 0.18, 0.32));
    }

    #createSkyAndHorizon() {
        const skyGeo = this.#trackGeo(new THREE.SphereGeometry(280, 24, 16));
        const skyMat = this.#trackMat(
            new THREE.ShaderMaterial({
                side: THREE.BackSide,
                depthWrite: false,
                uniforms: {
                    topColor: { value: new THREE.Color(0x04091a) },
                    midColor: { value: new THREE.Color(0x0b2147) },
                    horizonColor: { value: new THREE.Color(0x165e85) },
                },
                vertexShader: `
                    varying vec3 vWorldPosition;
                    void main() {
                        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
                        vWorldPosition = worldPosition.xyz;
                        gl_Position = projectionMatrix * viewMatrix * worldPosition;
                    }
                `,
                fragmentShader: `
                    uniform vec3 topColor;
                    uniform vec3 midColor;
                    uniform vec3 horizonColor;
                    varying vec3 vWorldPosition;
                    void main() {
                        float h = normalize(vWorldPosition).y;
                        float midMix = smoothstep(-0.05, 0.24, h);
                        float topMix = smoothstep(0.18, 0.72, h);
                        vec3 col = mix(horizonColor, midColor, midMix);
                        col = mix(col, topColor, topMix);
                        gl_FragColor = vec4(col, 1.0);
                    }
                `,
            })
        );
        this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
        this.scene.add(this.skyMesh);

        // Subtle starfield high in the twilight sky
        const starCount = 260;
        const starPositions = new Float32Array(starCount * 3);
        for (let i = 0; i < starCount; i++) {
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.random() * Math.PI * 0.42;
            const r = 240;
            starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
            starPositions[i * 3 + 1] = r * Math.cos(phi) + 12;
            starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
        }
        const starGeo = this.#trackGeo(new THREE.BufferGeometry());
        starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
        const starMat = this.#trackMat(
            new THREE.PointsMaterial({
                color: 0xbbeeff,
                size: 1.25,
                transparent: true,
                opacity: 0.75,
                fog: false,
            })
        );
        this.stars = new THREE.Points(starGeo, starMat);
        this.scene.add(this.stars);
    }

    #createClouds() {
        const cloudMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0x3b6e9c,
                emissive: 0x0e345c,
                emissiveIntensity: 0.45,
                roughness: 0.9,
                flatShading: true,
                transparent: true,
                opacity: 0.85,
            })
        );
        const puffGeo = this.#trackGeo(new THREE.IcosahedronGeometry(1, 1));

        for (let i = 0; i < 16; i++) {
            const cloud = new THREE.Group();
            const puffs = 3 + (i % 3);
            for (let p = 0; p < puffs; p++) {
                const puff = new THREE.Mesh(puffGeo, cloudMat);
                const sx = 2.6 + Math.random() * 2.4;
                const sy = 1.1 + Math.random() * 0.9;
                const sz = 2.0 + Math.random() * 1.8;
                puff.scale.set(sx, sy, sz);
                puff.position.set((p - (puffs - 1) / 2) * 2.6, Math.random() * 0.7, (Math.random() - 0.5) * 1.2);
                cloud.add(puff);
            }

            const side = i % 2 === 0 ? -1 : 1;
            cloud.position.set(
                side * (16 + Math.random() * 44),
                24 + Math.random() * 18,
                WORLD_CONFIG.SPAWN_Z + Math.random() * 220
            );
            this.scene.add(cloud);
            this.clouds.push({
                mesh: cloud,
                driftSpeed: (Math.random() - 0.5) * 1.2,
                depthScale: 0.28 + Math.random() * 0.16,
            });
        }
    }

    #createRoadSegments() {
        const segLen = WORLD_CONFIG.SEGMENT_LENGTH;
        const startZ = WORLD_CONFIG.DESPAWN_Z;

        for (let i = 0; i < WORLD_CONFIG.SEGMENT_COUNT; i++) {
            const seg = new THREE.Group();
            seg.position.z = startZ - i * segLen;

            // Ground plane
            const ground = new THREE.Mesh(this.groundGeo, this.groundMat);
            ground.rotation.x = -Math.PI / 2;
            ground.position.y = -0.26;
            ground.receiveShadow = true;
            seg.add(ground);

            // Highway slab
            const road = new THREE.Mesh(this.roadGeo, this.roadMat);
            road.position.y = -0.25;
            road.receiveShadow = true;
            seg.add(road);

            // Sidewalks + neon curbs
            for (const side of [-1, 1]) {
                const walk = new THREE.Mesh(this.sidewalkGeo, this.sidewalkMat);
                walk.position.set(side * (LANES.ROAD_WIDTH / 2 + 1.3), -0.18, 0);
                walk.receiveShadow = true;
                seg.add(walk);

                const rail = new THREE.Mesh(this.railGeo, this.neonRailMat);
                rail.position.set(side * (LANES.ROAD_WIDTH / 2 + 0.08), 0.15, 0);
                seg.add(rail);
            }

            // Lane divider dashes between Left/Center (x = -1.6) and Center/Right (x = +1.6)
            for (const xPos of [-LANES.WIDTH / 2, LANES.WIDTH / 2]) {
                for (let d = -1; d <= 1; d++) {
                    const dash = new THREE.Mesh(this.dashGeo, this.laneLineMat);
                    dash.position.set(xPos, 0.02, d * (segLen / 3));
                    seg.add(dash);
                }
            }

            // Street Lights (2 pairs per segment)
            for (const zOff of [-6, 6]) {
                for (const side of [-1, 1]) {
                    const pole = new THREE.Mesh(this.poleGeo, this.poleMat);
                    pole.position.set(side * (LANES.ROAD_WIDTH / 2 + 0.9), 3.1, zOff);
                    seg.add(pole);

                    const arm = new THREE.Mesh(this.armGeo, this.poleMat);
                    arm.position.set(side * (LANES.ROAD_WIDTH / 2 + 0.0), 6.1, zOff);
                    seg.add(arm);

                    const lamp = new THREE.Mesh(this.lampBarGeo, this.lampGlowMat);
                    lamp.position.set(side * (LANES.ROAD_WIDTH / 2 - 0.55), 6.02, zOff);
                    seg.add(lamp);

                    const pool = new THREE.Mesh(this.lampPoolGeo, this.lampPoolMat);
                    pool.rotation.x = -Math.PI / 2;
                    pool.position.set(side * (LANES.ROAD_WIDTH / 2 - 1.1), 0.015, zOff);
                    seg.add(pool);
                }
            }

            // Roadside Cyber-Trees & Decorative Pylons
            for (const side of [-1, 1]) {
                const treeZ = (i % 2 === 0 ? -2 : 2) + side * 2;
                const tree = new THREE.Group();
                const trunk = new THREE.Mesh(this.trunkGeo, this.trunkMat);
                trunk.position.y = 0.8;
                trunk.castShadow = true;
                tree.add(trunk);

                const mat = (i + (side > 0 ? 1 : 0)) % 2 === 0 ? this.foliageMatA : this.foliageMatB;
                const c1 = new THREE.Mesh(this.coneLowGeo, mat);
                c1.position.y = 2.25;
                c1.castShadow = true;
                tree.add(c1);

                const c2 = new THREE.Mesh(this.coneTopGeo, mat);
                c2.position.y = 3.35;
                c2.castShadow = true;
                tree.add(c2);

                tree.position.set(side * 9.4, 0, treeZ);
                seg.add(tree);

                // Roadside glowing bollard pylon
                const pylon = new THREE.Mesh(this.pylonBodyGeo, this.pylonMat);
                pylon.position.set(side * 6.45, 0.55, -zOffSafe(i));
                seg.add(pylon);

                const pylonTop = new THREE.Mesh(this.pylonTopGeo, this.neonRailMat);
                pylonTop.position.set(side * 6.45, 1.15, -zOffSafe(i));
                seg.add(pylonTop);
            }

            // Roadside Futuristic City Buildings (2 staggered buildings on each side)
            for (const side of [-1, 1]) {
                for (let b = 0; b < 2; b++) {
                    const seed = (i * 7 + b * 3 + (side > 0 ? 5 : 1)) % 11;
                    const width = 5.5 + (seed % 4) * 1.4;
                    const depth = 7.0 + ((seed + 2) % 3) * 1.6;
                    const height = 13 + ((seed * 3) % 24);
                    const xOffset = side * (14.5 + width * 0.5 + (seed % 3) * 1.8);
                    const zOffset = (b === 0 ? -6 : 6) + ((seed % 3) - 1) * 0.8;

                    const bMat = this.buildingMats[(i + b + (side > 0 ? 1 : 0)) % this.buildingMats.length];
                    const bMesh = new THREE.Mesh(this.buildingUnitGeo, bMat);
                    bMesh.scale.set(width, height, depth);
                    bMesh.position.set(xOffset, height / 2 - 0.25, zOffset);
                    bMesh.castShadow = false;
                    bMesh.receiveShadow = true;
                    seg.add(bMesh);

                    // Glowing rooftop trim frame
                    const roof = new THREE.Mesh(this.buildingUnitGeo, this.roofAccentMat);
                    roof.scale.set(width * 0.96, 0.28, depth * 0.96);
                    roof.position.set(xOffset, height - 0.1, zOffset);
                    seg.add(roof);
                }
            }

            this.scene.add(seg);
            this.segments.push(seg);
        }
    }

    update(dt, speed) {
        const segLen = WORLD_CONFIG.SEGMENT_LENGTH;
        const recycleThreshold = WORLD_CONFIG.DESPAWN_Z + segLen * 0.8;

        let minZ = Infinity;
        for (let i = 0; i < this.segments.length; i++) {
            this.segments[i].position.z += speed * dt;
            if (this.segments[i].position.z < minZ) {
                minZ = this.segments[i].position.z;
            }
        }

        // Recycle any segment that passed behind the camera cleanly behind the furthest segment
        for (let i = 0; i < this.segments.length; i++) {
            if (this.segments[i].position.z > recycleThreshold) {
                minZ -= segLen;
                this.segments[i].position.z = minZ;
            }
        }

        // Clouds parallax drift
        for (let i = 0; i < this.clouds.length; i++) {
            const c = this.clouds[i];
            c.mesh.position.z += speed * c.depthScale * dt;
            c.mesh.position.x += c.driftSpeed * dt;
            if (c.mesh.position.z > 30) {
                c.mesh.position.z = WORLD_CONFIG.SPAWN_Z - Math.random() * 40;
                const side = Math.random() > 0.5 ? 1 : -1;
                c.mesh.position.x = side * (15 + Math.random() * 46);
            }
        }
    }

    reset() {
        const segLen = WORLD_CONFIG.SEGMENT_LENGTH;
        for (let i = 0; i < this.segments.length; i++) {
            this.segments[i].position.z = WORLD_CONFIG.DESPAWN_Z - i * segLen;
        }
    }

    dispose() {
        for (const seg of this.segments) this.scene.remove(seg);
        for (const c of this.clouds) this.scene.remove(c.mesh);
        if (this.skyMesh) this.scene.remove(this.skyMesh);
        if (this.stars) this.scene.remove(this.stars);

        for (const g of this.geometries) g.dispose();
        for (const m of this.materials) m.dispose();
        for (const t of this.textures) t.dispose();

        this.segments.length = 0;
        this.clouds.length = 0;
        this.geometries.length = 0;
        this.materials.length = 0;
        this.textures.length = 0;
    }
}

function zOffSafe(index) {
    return index % 2 === 0 ? 0 : 12;
}
