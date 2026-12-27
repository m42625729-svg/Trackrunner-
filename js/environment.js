/**
 * Multi-Zone Cyberpunk Metropolis & Wet Reflective Highway for TRACKRUNNER.
 * Transitions seamlessly across 3 visual zones as distance progresses:
 *   ZONE 1: NEON DISTRICT (Blue & Electric Cyan city)
 *   ZONE 2: PURPLE UNDERGROUND (Purple & Magenta enclosed cyber tunnel)
 *   ZONE 3: CYBER INDUSTRIAL (Dark industrial foundry with Orange & Red highlights)
 */

import * as THREE from 'three';
import { CITY_ZONES, CYBERFUNK_PALETTE, LANES, WORLD_CONFIG } from './config.js';

export class Environment {
    constructor(scene) {
        this.scene = scene;
        this.segments = [];
        this.tunnelArches = [];
        this.distantTowers = null;
        this.flyingVehicles = [];
        this.lightShafts = [];
        this.animatedMaterials = [];

        this.geometries = [];
        this.materials = [];
        this.textures = [];

        this.pulseTime = 0;
        this.currentZoneIndex = 0;
        this.tunnelVisibility = 0;

        this._cTop = new THREE.Color(CITY_ZONES[0].skyTop);
        this._cMid = new THREE.Color(CITY_ZONES[0].skyMid);
        this._cHor = new THREE.Color(CITY_ZONES[0].skyHorizon);
        this._cFog = new THREE.Color(CITY_ZONES[0].fogColor);
        this._cRailA = new THREE.Color(CITY_ZONES[0].accentA);
        this._cRailB = new THREE.Color(CITY_ZONES[0].accentB);
        this._targetColor = new THREE.Color();

        this.#createSharedAssets();
        this.#createSkyAndHorizon();
        this.#createDistantSkyline();
        this.#createFlyingTraffic();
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

    #createWetAsphaltTextures() {
        const diffCanvas = document.createElement('canvas');
        diffCanvas.width = 512;
        diffCanvas.height = 512;
        const dctx = diffCanvas.getContext('2d');

        dctx.fillStyle = '#090c17';
        dctx.fillRect(0, 0, 512, 512);

        for (let i = 0; i < 1800; i++) {
            const x = Math.random() * 512;
            const y = Math.random() * 512;
            const h = 4 + Math.random() * 18;
            dctx.fillStyle =
                Math.random() > 0.45 ? 'rgba(130, 170, 255, 0.032)' : 'rgba(0, 0, 0, 0.25)';
            dctx.fillRect(x, y, 1.5, h);
        }

        const sheenColors = [
            'rgba(0, 245, 255, 0.055)',
            'rgba(123, 44, 191, 0.05)',
            'rgba(255, 0, 168, 0.045)',
        ];
        for (let i = 0; i < 18; i++) {
            const gx = 30 + Math.random() * 452;
            const gy = Math.random() * 512;
            const grad = dctx.createRadialGradient(gx, gy, 2, gx, gy, 42 + Math.random() * 30);
            grad.addColorStop(0, sheenColors[i % sheenColors.length]);
            grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
            dctx.fillStyle = grad;
            dctx.fillRect(gx - 80, gy - 80, 160, 160);
        }

        const roughCanvas = document.createElement('canvas');
        roughCanvas.width = 256;
        roughCanvas.height = 256;
        const rctx = roughCanvas.getContext('2d');
        rctx.fillStyle = '#707070';
        rctx.fillRect(0, 0, 256, 256);

        for (let i = 0; i < 24; i++) {
            const px = Math.random() * 256;
            const py = Math.random() * 256;
            const rx = 14 + Math.random() * 32;
            const ry = 24 + Math.random() * 44;
            const g = rctx.createRadialGradient(px, py, 2, px, py, ry);
            g.addColorStop(0, '#141414');
            g.addColorStop(0.65, '#252525');
            g.addColorStop(1, 'rgba(112, 112, 112, 0)');
            rctx.fillStyle = g;
            rctx.beginPath();
            rctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
            rctx.fill();
        }

        const diffTex = new THREE.CanvasTexture(diffCanvas);
        diffTex.wrapS = THREE.RepeatWrapping;
        diffTex.wrapT = THREE.RepeatWrapping;
        diffTex.repeat.set(1, 3);

        const roughTex = new THREE.CanvasTexture(roughCanvas);
        roughTex.wrapS = THREE.RepeatWrapping;
        roughTex.wrapT = THREE.RepeatWrapping;
        roughTex.repeat.set(1, 3);

        return {
            map: this.#trackTex(diffTex),
            roughnessMap: this.#trackTex(roughTex),
        };
    }

    #createBuildingFacadeTexture(primaryHex, secondaryHex, styleIndex) {
        const canvas = document.createElement('canvas');
        canvas.width = 128;
        canvas.height = 256;
        const ctx = canvas.getContext('2d');

        ctx.fillStyle = '#070914';
        ctx.fillRect(0, 0, 128, 256);

        ctx.fillStyle = 'rgba(30, 41, 59, 0.45)';
        for (let x = 0; x < 128; x += 32) {
            ctx.fillRect(x, 0, 3, 256);
        }

        const cols = 8;
        const rows = 20;
        const cw = 128 / cols;
        const ch = 256 / rows;

        for (let r = 1; r < rows - 1; r++) {
            const bandBright = r % 5 === 0 || Math.random() > 0.25;
            for (let c = 0; c < cols; c++) {
                if (!bandBright && Math.random() > 0.2) continue;
                const p = Math.random();
                if (p < 0.42) ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
                else if (p < 0.78) ctx.fillStyle = primaryHex;
                else if (p < 0.94) ctx.fillStyle = secondaryHex;
                else ctx.fillStyle = '#ffffff';

                if (styleIndex % 2 === 0) {
                    ctx.fillRect(c * cw + 3, r * ch + 3, cw - 6, ch - 5);
                } else {
                    ctx.fillRect(c * cw + 2, r * ch + 4, cw - 4, ch - 8);
                }
            }
        }

        ctx.fillStyle = primaryHex;
        ctx.fillRect(0, 72, 128, 3);
        ctx.fillRect(0, 184, 128, 3);

        const tex = new THREE.CanvasTexture(canvas);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        return this.#trackTex(tex);
    }

    #createBillboardTexture(title, subtitle, c1, c2) {
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 128;
        const ctx = canvas.getContext('2d');

        const grad = ctx.createLinearGradient(0, 0, 256, 128);
        grad.addColorStop(0, '#090518');
        grad.addColorStop(0.5, '#190b36');
        grad.addColorStop(1, '#071a33');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 256, 128);

        ctx.strokeStyle = c1;
        ctx.lineWidth = 5;
        ctx.strokeRect(5, 5, 246, 118);

        ctx.fillStyle = c1;
        ctx.font = 'bold 34px "Segoe UI", Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(title, 128, 60);

        ctx.fillStyle = c2;
        ctx.font = 'bold 16px "Segoe UI", Arial, sans-serif';
        ctx.fillText(subtitle, 128, 92);

        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        for (let y = 0; y < 128; y += 6) {
            ctx.fillRect(0, y, 256, 2);
        }

        return this.#trackTex(new THREE.CanvasTexture(canvas));
    }

    #createSharedAssets() {
        const asphalt = this.#createWetAsphaltTextures();

        this.roadMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                map: asphalt.map,
                roughnessMap: asphalt.roughnessMap,
                roughness: 0.28,
                metalness: 0.45,
            })
        );
        this.groundMat = this.#trackMat(
            new THREE.MeshStandardMaterial({ color: 0x050711, roughness: 0.65, metalness: 0.35 })
        );
        this.sidewalkMat = this.#trackMat(
            new THREE.MeshStandardMaterial({ color: 0x11182c, roughness: 0.32, metalness: 0.48 })
        );
        this.laneLineMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0xa5f3fc,
                emissive: CYBERFUNK_PALETTE.CYAN,
                emissiveIntensity: 1.4,
                roughness: 0.2,
            })
        );

        // Zone-reactive accent rails
        this.zoneRailAMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: CYBERFUNK_PALETTE.CYAN,
                emissive: CYBERFUNK_PALETTE.CYAN,
                emissiveIntensity: 1.75,
                roughness: 0.2,
            })
        );
        this.zoneRailBMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: CYBERFUNK_PALETTE.NEON_BLUE,
                emissive: CYBERFUNK_PALETTE.NEON_BLUE,
                emissiveIntensity: 1.65,
                roughness: 0.2,
            })
        );

        this.tunnelWallMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0x160a2e,
                roughness: 0.4,
                metalness: 0.65,
                transparent: true,
                opacity: 0,
            })
        );
        this.tunnelNeonMat = this.#trackMat(
            new THREE.MeshBasicMaterial({
                color: CYBERFUNK_PALETTE.MAGENTA,
                transparent: true,
                opacity: 0,
            })
        );

        this.poleMat = this.#trackMat(
            new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.8 })
        );

        this.wetReflectionCyanMat = this.#trackMat(
            new THREE.MeshBasicMaterial({
                color: CYBERFUNK_PALETTE.CYAN,
                transparent: true,
                opacity: 0.14,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
            })
        );
        this.wetReflectionMagentaMat = this.#trackMat(
            new THREE.MeshBasicMaterial({
                color: CYBERFUNK_PALETTE.MAGENTA,
                transparent: true,
                opacity: 0.12,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
            })
        );
        this.lightShaftMat = this.#trackMat(
            new THREE.MeshBasicMaterial({
                color: 0x38bdf8,
                transparent: true,
                opacity: 0.055,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
                side: THREE.DoubleSide,
            })
        );

        this.buildingMats = [
            this.#trackMat(
                new THREE.MeshStandardMaterial({
                    map: this.#createBuildingFacadeTexture('#00f5ff', '#3b82f6', 0),
                    emissive: 0x0a385c,
                    emissiveIntensity: 0.65,
                    roughness: 0.25,
                    metalness: 0.65,
                })
            ),
            this.#trackMat(
                new THREE.MeshStandardMaterial({
                    map: this.#createBuildingFacadeTexture('#ff00a8', '#8b5cf6', 1),
                    emissive: 0x3b0c4a,
                    emissiveIntensity: 0.65,
                    roughness: 0.25,
                    metalness: 0.65,
                })
            ),
            this.#trackMat(
                new THREE.MeshStandardMaterial({
                    map: this.#createBuildingFacadeTexture('#ff7b00', '#ff2a5f', 2),
                    emissive: 0x3d140c,
                    emissiveIntensity: 0.6,
                    roughness: 0.28,
                    metalness: 0.6,
                })
            ),
            this.#trackMat(
                new THREE.MeshStandardMaterial({
                    map: this.#createBuildingFacadeTexture('#a855f7', '#00f5ff', 3),
                    emissive: 0x26114d,
                    emissiveIntensity: 0.65,
                    roughness: 0.25,
                    metalness: 0.65,
                })
            ),
        ];

        const boardConfigs = [
            ['CYBERFUNK', 'WELCOME TO SECTOR 01', '#00f5ff', '#ff00a8'],
            ['TRACKRUNNER', 'NEON GRID ACTIVE', '#ff00a8', '#38bdf8'],
            ['HYPER TECH', 'SUB-TUNNEL TRANSIT', '#a855f7', '#00f5ff'],
            ['FOUNDRY 09', 'CYBER INDUSTRIAL ZONE', '#ff7b00', '#00f5ff'],
        ];
        this.billboardMats = boardConfigs.map(([t, s, c1]) => {
            const m = this.#trackMat(
                new THREE.MeshStandardMaterial({
                    map: this.#createBillboardTexture(t, s, c1, '#f8fafc'),
                    emissive: new THREE.Color(c1),
                    emissiveIntensity: 0.55,
                    roughness: 0.2,
                })
            );
            this.animatedMaterials.push(m);
            return m;
        });

        this.holoRingMat = this.#trackMat(
            new THREE.MeshBasicMaterial({
                color: CYBERFUNK_PALETTE.MAGENTA,
                transparent: true,
                opacity: 0.55,
                blending: THREE.AdditiveBlending,
                side: THREE.DoubleSide,
            })
        );

        // Shared geometries
        this.roadGeo = this.#trackGeo(
            new THREE.BoxGeometry(LANES.ROAD_WIDTH, 0.5, WORLD_CONFIG.SEGMENT_LENGTH)
        );
        this.groundGeo = this.#trackGeo(new THREE.PlaneGeometry(220, WORLD_CONFIG.SEGMENT_LENGTH));
        this.sidewalkGeo = this.#trackGeo(
            new THREE.BoxGeometry(3.2, 0.66, WORLD_CONFIG.SEGMENT_LENGTH)
        );
        this.dashGeo = this.#trackGeo(new THREE.BoxGeometry(0.16, 0.04, 3.8));
        this.railGeo = this.#trackGeo(
            new THREE.BoxGeometry(0.16, 0.26, WORLD_CONFIG.SEGMENT_LENGTH)
        );
        this.wetStreakGeo = this.#trackGeo(new THREE.PlaneGeometry(1.1, WORLD_CONFIG.SEGMENT_LENGTH));
        this.poleGeo = this.#trackGeo(new THREE.CylinderGeometry(0.08, 0.13, 6.8, 8));
        this.armGeo = this.#trackGeo(new THREE.BoxGeometry(2.3, 0.1, 0.14));
        this.lampBarGeo = this.#trackGeo(new THREE.BoxGeometry(1.5, 0.09, 0.22));
        this.buildingUnitGeo = this.#trackGeo(new THREE.BoxGeometry(1, 1, 1));
        this.billboardGeo = this.#trackGeo(new THREE.BoxGeometry(7.2, 3.6, 0.25));
        this.skyBridgeGeo = this.#trackGeo(new THREE.BoxGeometry(34, 2.2, 4.4));
        this.bridgeStripGeo = this.#trackGeo(new THREE.BoxGeometry(34, 0.2, 0.4));
        this.shaftGeo = this.#trackGeo(new THREE.ConeGeometry(4.2, 18, 12, 1, true));
        this.holoRingGeo = this.#trackGeo(new THREE.TorusGeometry(2.6, 0.08, 8, 28));
        this.pylonGeo = this.#trackGeo(new THREE.BoxGeometry(0.26, 1.2, 0.26));
        this.pylonCapGeo = this.#trackGeo(new THREE.BoxGeometry(0.32, 0.18, 0.32));

        // Underground tunnel arch geometries
        this.tunnelWallGeo = this.#trackGeo(new THREE.BoxGeometry(1.2, 9.6, WORLD_CONFIG.SEGMENT_LENGTH));
        this.tunnelRoofGeo = this.#trackGeo(new THREE.BoxGeometry(19.6, 1.1, WORLD_CONFIG.SEGMENT_LENGTH));
        this.tunnelRibGeo = this.#trackGeo(new THREE.BoxGeometry(18.8, 0.35, 0.6));
    }

    #createSkyAndHorizon() {
        const skyGeo = this.#trackGeo(new THREE.SphereGeometry(320, 24, 16));
        this.skyMat = this.#trackMat(
            new THREE.ShaderMaterial({
                side: THREE.BackSide,
                depthWrite: false,
                uniforms: {
                    topColor: { value: new THREE.Color(CITY_ZONES[0].skyTop) },
                    midColor: { value: new THREE.Color(CITY_ZONES[0].skyMid) },
                    horizonColor: { value: new THREE.Color(CITY_ZONES[0].skyHorizon) },
                },
                vertexShader: `
                    varying vec3 vWorldPos;
                    void main() {
                        vec4 wp = modelMatrix * vec4(position, 1.0);
                        vWorldPos = wp.xyz;
                        gl_Position = projectionMatrix * viewMatrix * wp;
                    }
                `,
                fragmentShader: `
                    uniform vec3 topColor;
                    uniform vec3 midColor;
                    uniform vec3 horizonColor;
                    varying vec3 vWorldPos;
                    void main() {
                        float h = normalize(vWorldPos).y;
                        float m1 = smoothstep(-0.04, 0.18, h);
                        float m2 = smoothstep(0.16, 0.68, h);
                        vec3 col = mix(horizonColor, midColor, m1);
                        col = mix(col, topColor, m2);
                        gl_FragColor = vec4(col, 1.0);
                    }
                `,
            })
        );
        this.skyMesh = new THREE.Mesh(skyGeo, this.skyMat);
        this.scene.add(this.skyMesh);

        this.horizonBandMat = this.#trackMat(
            new THREE.MeshBasicMaterial({
                color: CITY_ZONES[0].accentB,
                transparent: true,
                opacity: 0.16,
                blending: THREE.AdditiveBlending,
                fog: false,
            })
        );
        this.horizonBand = new THREE.Mesh(
            this.#trackGeo(new THREE.PlaneGeometry(360, 18)),
            this.horizonBandMat
        );
        this.horizonBand.position.set(0, 8, -235);
        this.scene.add(this.horizonBand);
    }

    #createDistantSkyline() {
        const count = 48;
        const towerMat = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0x090b1b,
                emissive: 0x1e0f42,
                emissiveIntensity: 0.65,
                roughness: 0.4,
                metalness: 0.6,
            })
        );

        this.distantTowers = new THREE.InstancedMesh(this.buildingUnitGeo, towerMat, count);
        const dummy = new THREE.Object3D();

        for (let i = 0; i < count; i++) {
            const angle = Math.PI * 0.12 + (i / (count - 1)) * Math.PI * 0.76;
            const radius = 145 + (i % 5) * 22;
            const x = Math.cos(angle) * radius * (i % 2 === 0 ? 1 : -1) * 0.85;
            const z = -110 - Math.sin(angle) * radius * 0.85;
            const w = 10 + (i % 4) * 5;
            const h = 38 + ((i * 13) % 58);
            const d = 10 + ((i + 2) % 4) * 5;

            dummy.position.set(x, h / 2 - 2, z);
            dummy.scale.set(w, h, d);
            dummy.updateMatrix();
            this.distantTowers.setMatrixAt(i, dummy.matrix);
        }
        this.distantTowers.instanceMatrix.needsUpdate = true;
        this.scene.add(this.distantTowers);
    }

    #createFlyingTraffic() {
        const bodyMat = this.#trackMat(
            new THREE.MeshStandardMaterial({ color: 0x12182b, roughness: 0.25, metalness: 0.8 })
        );
        const bodyGeo = this.#trackGeo(new THREE.BoxGeometry(1.4, 0.55, 3.4));
        const wingGeo = this.#trackGeo(new THREE.BoxGeometry(2.4, 0.12, 1.1));
        const lightGeo = this.#trackGeo(new THREE.BoxGeometry(1.1, 0.16, 0.16));

        for (let i = 0; i < 14; i++) {
            const vGroup = new THREE.Group();
            vGroup.add(new THREE.Mesh(bodyGeo, bodyMat));
            vGroup.add(new THREE.Mesh(wingGeo, bodyMat));

            const oncoming = i % 2 === 0;
            const frontGlow = new THREE.Mesh(lightGeo, oncoming ? this.zoneRailAMat : this.zoneRailBMat);
            frontGlow.position.set(0, 0, oncoming ? 1.72 : -1.72);
            vGroup.add(frontGlow);

            const rearGlow = new THREE.Mesh(lightGeo, oncoming ? this.zoneRailBMat : this.zoneRailAMat);
            rearGlow.position.set(0, 0, oncoming ? -1.72 : 1.72);
            vGroup.add(rearGlow);

            const laneX = (i % 2 === 0 ? -1 : 1) * (10 + (i % 5) * 6.5);
            const skyY = 11.5 + (i % 4) * 4.2;
            const zPos = -200 + i * 16;

            vGroup.position.set(laneX, skyY, zPos);
            this.scene.add(vGroup);

            this.flyingVehicles.push({
                mesh: vGroup,
                speed: oncoming ? 32 + (i % 4) * 7 : -(22 + (i % 3) * 6),
                baseY: skyY,
                phase: i * 0.9,
            });
        }
    }

    #createRoadSegments() {
        const segLen = WORLD_CONFIG.SEGMENT_LENGTH;
        const startZ = WORLD_CONFIG.DESPAWN_Z;

        for (let i = 0; i < WORLD_CONFIG.SEGMENT_COUNT; i++) {
            const seg = new THREE.Group();
            seg.position.z = startZ - i * segLen;

            const ground = new THREE.Mesh(this.groundGeo, this.groundMat);
            ground.rotation.x = -Math.PI / 2;
            ground.position.y = -0.26;
            ground.receiveShadow = true;
            seg.add(ground);

            const road = new THREE.Mesh(this.roadGeo, this.roadMat);
            road.position.y = -0.25;
            road.receiveShadow = true;
            seg.add(road);

            for (const side of [-1, 1]) {
                const walk = new THREE.Mesh(this.sidewalkGeo, this.sidewalkMat);
                walk.position.set(side * (LANES.ROAD_WIDTH / 2 + 1.6), -0.18, 0);
                walk.receiveShadow = true;
                seg.add(walk);

                const railMat = (i + (side > 0 ? 1 : 0)) % 2 === 0 ? this.zoneRailAMat : this.zoneRailBMat;
                const rail = new THREE.Mesh(this.railGeo, railMat);
                rail.position.set(side * (LANES.ROAD_WIDTH / 2 + 0.08), 0.16, 0);
                seg.add(rail);

                const streakMat =
                    (i + (side > 0 ? 1 : 0)) % 2 === 0
                        ? this.wetReflectionCyanMat
                        : this.wetReflectionMagentaMat;
                const streak = new THREE.Mesh(this.wetStreakGeo, streakMat);
                streak.rotation.x = -Math.PI / 2;
                streak.position.set(side * (LANES.ROAD_WIDTH / 2 - 0.65), 0.012, 0);
                seg.add(streak);
            }

            for (const xPos of [-LANES.WIDTH / 2, LANES.WIDTH / 2]) {
                for (let d = -1; d <= 1; d++) {
                    const dash = new THREE.Mesh(this.dashGeo, this.laneLineMat);
                    dash.position.set(xPos, 0.018, d * (segLen / 3));
                    seg.add(dash);
                }
            }

            for (const zOff of [-6, 6]) {
                for (const side of [-1, 1]) {
                    const pole = new THREE.Mesh(this.poleGeo, this.poleMat);
                    pole.position.set(side * (LANES.ROAD_WIDTH / 2 + 0.95), 3.4, zOff);
                    seg.add(pole);

                    const arm = new THREE.Mesh(this.armGeo, this.poleMat);
                    arm.position.set(side * (LANES.ROAD_WIDTH / 2 - 0.1), 6.75, zOff);
                    seg.add(arm);

                    const lamp = new THREE.Mesh(
                        this.lampBarGeo,
                        zOff < 0 ? this.zoneRailAMat : this.zoneRailBMat
                    );
                    lamp.position.set(side * (LANES.ROAD_WIDTH / 2 - 0.65), 6.66, zOff);
                    seg.add(lamp);
                }
            }

            for (const side of [-1, 1]) {
                const pylon = new THREE.Mesh(this.pylonGeo, this.poleMat);
                pylon.position.set(side * 6.8, 0.6, 0);
                seg.add(pylon);

                const cap = new THREE.Mesh(
                    this.pylonCapGeo,
                    side < 0 ? this.zoneRailAMat : this.zoneRailBMat
                );
                cap.position.set(side * 6.8, 1.28, 0);
                seg.add(cap);
            }

            // Underground Tunnel Enclosure Structure (visible smoothly during ZONE 2: PURPLE UNDERGROUND!)
            const tunnelGroup = new THREE.Group();
            tunnelGroup.visible = false;
            for (const side of [-1, 1]) {
                const wall = new THREE.Mesh(this.tunnelWallGeo, this.tunnelWallMat);
                wall.position.set(side * 9.2, 4.6, 0);
                tunnelGroup.add(wall);
            }
            const roof = new THREE.Mesh(this.tunnelRoofGeo, this.tunnelWallMat);
            roof.position.set(0, 9.6, 0);
            tunnelGroup.add(roof);
            for (const rz of [-8, 0, 8]) {
                const rib = new THREE.Mesh(this.tunnelRibGeo, this.tunnelNeonMat);
                rib.position.set(0, 8.95, rz);
                tunnelGroup.add(rib);
            }
            seg.add(tunnelGroup);
            this.tunnelArches.push(tunnelGroup);

            // Skyscrapers
            for (const side of [-1, 1]) {
                for (let b = 0; b < 2; b++) {
                    const seed = (i * 11 + b * 5 + (side > 0 ? 7 : 2)) % 13;
                    const width = 7.5 + (seed % 4) * 2.2;
                    const depth = 8.5 + ((seed + 2) % 3) * 2.2;
                    const height = 24 + ((seed * 5) % 36);
                    const xOffset = side * (16.5 + width * 0.5 + (seed % 3) * 2.6);
                    const zOffset = (b === 0 ? -6.2 : 6.2) + ((seed % 3) - 1) * 0.6;

                    const bMat = this.buildingMats[(i + b + (side > 0 ? 1 : 0)) % this.buildingMats.length];
                    const bMesh = new THREE.Mesh(this.buildingUnitGeo, bMat);
                    bMesh.scale.set(width, height, depth);
                    bMesh.position.set(xOffset, height / 2 - 0.25, zOffset);
                    bMesh.receiveShadow = true;
                    seg.add(bMesh);

                    const trimMat = (i + b) % 2 === 0 ? this.zoneRailAMat : this.zoneRailBMat;
                    const trim = new THREE.Mesh(this.buildingUnitGeo, trimMat);
                    trim.scale.set(0.28, height * 0.92, 0.28);
                    trim.position.set(
                        xOffset - side * (width * 0.5 + 0.08),
                        height * 0.46,
                        zOffset + depth * 0.44
                    );
                    seg.add(trim);

                    const roofTrim = new THREE.Mesh(this.buildingUnitGeo, trimMat);
                    roofTrim.scale.set(width * 0.96, 0.35, depth * 0.96);
                    roofTrim.position.set(xOffset, height - 0.1, zOffset);
                    seg.add(roofTrim);

                    if (b === 0 && i % 2 === 0) {
                        const boardMat = this.billboardMats[(i + (side > 0 ? 1 : 0)) % this.billboardMats.length];
                        const board = new THREE.Mesh(this.billboardGeo, boardMat);
                        board.position.set(
                            xOffset - side * (width * 0.5 + 0.25),
                            11 + (seed % 4) * 2.5,
                            zOffset
                        );
                        board.rotation.y = side * -Math.PI * 0.44;
                        seg.add(board);
                    }
                }
            }

            if (i % 3 === 1) {
                const bridge = new THREE.Mesh(this.skyBridgeGeo, this.poleMat);
                bridge.position.set(0, 15.5, 0);
                seg.add(bridge);

                const strip = new THREE.Mesh(
                    this.bridgeStripGeo,
                    i % 2 === 0 ? this.zoneRailAMat : this.zoneRailBMat
                );
                strip.position.set(0, 14.35, 2.25);
                seg.add(strip);

                const holo = new THREE.Mesh(this.holoRingGeo, this.holoRingMat);
                holo.position.set(0, 11.2, 0);
                seg.userData.holo = holo;
                seg.add(holo);

                for (const sSide of [-1, 1]) {
                    const shaft = new THREE.Mesh(this.shaftGeo, this.lightShaftMat);
                    shaft.position.set(sSide * 8.5, 7.5, 0);
                    shaft.rotation.z = sSide * 0.28;
                    seg.add(shaft);
                    this.lightShafts.push(shaft);
                }
            }

            this.scene.add(seg);
            this.segments.push(seg);
        }
    }

    setLightShaftsEnabled(enabled) {
        for (const s of this.lightShafts) {
            s.visible = Boolean(enabled);
        }
    }

    getZoneForDistance(distanceMeters) {
        const idx = Math.floor(distanceMeters / WORLD_CONFIG.ZONE_DISTANCE_STEP) % CITY_ZONES.length;
        return { index: idx, zone: CITY_ZONES[idx] };
    }

    update(dt, speed, distanceMeters = 0, hemiLight = null) {
        this.pulseTime += dt;

        // Zone color & tunnel transition
        const { index: zoneIdx, zone } = this.getZoneForDistance(distanceMeters);
        const zoneChanged = zoneIdx !== this.currentZoneIndex;
        this.currentZoneIndex = zoneIdx;

        const blend = 1 - Math.exp(-1.6 * dt);
        this._cTop.lerp(this._targetColor.setHex(zone.skyTop), blend);
        this._cMid.lerp(this._targetColor.setHex(zone.skyMid), blend);
        this._cHor.lerp(this._targetColor.setHex(zone.skyHorizon), blend);
        this._cFog.lerp(this._targetColor.setHex(zone.fogColor), blend);
        this._cRailA.lerp(this._targetColor.setHex(zone.accentA), blend);
        this._cRailB.lerp(this._targetColor.setHex(zone.accentB), blend);

        this.skyMat.uniforms.topColor.value.copy(this._cTop);
        this.skyMat.uniforms.midColor.value.copy(this._cMid);
        this.skyMat.uniforms.horizonColor.value.copy(this._cHor);
        if (this.scene.fog) this.scene.fog.color.copy(this._cFog);
        this.horizonBandMat.color.copy(this._cRailB);

        this.zoneRailAMat.color.copy(this._cRailA);
        this.zoneRailAMat.emissive.copy(this._cRailA);
        this.zoneRailBMat.color.copy(this._cRailB);
        this.zoneRailBMat.emissive.copy(this._cRailB);

        if (hemiLight) {
            hemiLight.color.lerp(this._targetColor.setHex(zone.hemiSky), blend);
            hemiLight.groundColor.lerp(this._targetColor.setHex(zone.hemiGround), blend);
        }

        // Smooth Underground Tunnel visibility
        this.tunnelVisibility += (zone.tunnelOpacity - this.tunnelVisibility) * (1 - Math.exp(-2.2 * dt));
        const showTunnel = this.tunnelVisibility > 0.03;
        this.tunnelWallMat.opacity = this.tunnelVisibility * 0.92;
        this.tunnelNeonMat.opacity = this.tunnelVisibility * 0.85;
        for (let i = 0; i < this.tunnelArches.length; i++) {
            this.tunnelArches[i].visible = showTunnel;
        }

        // Recycle road segments
        const segLen = WORLD_CONFIG.SEGMENT_LENGTH;
        const recycleThreshold = WORLD_CONFIG.DESPAWN_Z + segLen * 0.85;
        let minZ = Infinity;
        for (let i = 0; i < this.segments.length; i++) {
            const seg = this.segments[i];
            seg.position.z += speed * dt;
            if (seg.userData.holo) seg.userData.holo.rotation.y += dt * 1.1;
            if (seg.position.z < minZ) minZ = seg.position.z;
        }
        for (let i = 0; i < this.segments.length; i++) {
            if (this.segments[i].position.z > recycleThreshold) {
                minZ -= segLen;
                this.segments[i].position.z = minZ;
            }
        }

        // Flying vehicles traffic update
        for (let i = 0; i < this.flyingVehicles.length; i++) {
            const v = this.flyingVehicles[i];
            v.mesh.position.z += (v.speed + speed * 0.35) * dt;
            v.mesh.position.y = v.baseY + Math.sin(this.pulseTime * 1.8 + v.phase) * 0.45;
            if (v.mesh.position.z > 40) v.mesh.position.z = -220;
            else if (v.mesh.position.z < -230) v.mesh.position.z = 35;
        }

        for (let i = 0; i < this.animatedMaterials.length; i++) {
            this.animatedMaterials[i].emissiveIntensity =
                0.45 + Math.sin(this.pulseTime * 2.4 + i * 1.3) * 0.16;
        }

        return zoneChanged ? zone : null;
    }

    reset() {
        const segLen = WORLD_CONFIG.SEGMENT_LENGTH;
        for (let i = 0; i < this.segments.length; i++) {
            this.segments[i].position.z = WORLD_CONFIG.DESPAWN_Z - i * segLen;
        }
        this.currentZoneIndex = 0;
        this.tunnelVisibility = 0;
        for (const t of this.tunnelArches) t.visible = false;
    }

    dispose() {
        for (const seg of this.segments) this.scene.remove(seg);
        for (const v of this.flyingVehicles) this.scene.remove(v.mesh);
        if (this.distantTowers) this.scene.remove(this.distantTowers);
        if (this.skyMesh) this.scene.remove(this.skyMesh);
        if (this.horizonBand) this.scene.remove(this.horizonBand);

        for (const g of this.geometries) g.dispose();
        for (const m of this.materials) m.dispose();
        for (const t of this.textures) t.dispose();

        this.segments.length = 0;
        this.tunnelArches.length = 0;
        this.flyingVehicles.length = 0;
        this.lightShafts.length = 0;
        this.animatedMaterials.length = 0;
        this.geometries.length = 0;
        this.materials.length = 0;
        this.textures.length = 0;
    }
}
