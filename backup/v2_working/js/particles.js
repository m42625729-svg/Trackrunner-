/**
 * High-performance pooled Cyberfunk particle & atmospheric weather system.
 * Uses pre-allocated pools + single-draw-call LineSegments rain & road mist planes
 * with zero per-frame object allocations.
 */

import * as THREE from 'three';

export class ParticleSystem {
    constructor(scene, maxParticles = 260) {
        this.scene = scene;
        this.maxParticles = maxParticles;
        this.densityMultiplier = 1.0;

        // 1. Pooled burst/trail sparks & dust particles
        this.sharedGeometry = new THREE.BoxGeometry(0.13, 0.13, 0.13);
        this.particles = [];
        this.cursor = 0;

        for (let i = 0; i < this.maxParticles; i++) {
            const mat = new THREE.MeshBasicMaterial({
                color: 0x00f5ff,
                transparent: true,
                opacity: 1,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
            });
            const mesh = new THREE.Mesh(this.sharedGeometry, mat);
            mesh.visible = false;
            this.scene.add(mesh);

            this.particles.push({
                mesh,
                mat,
                active: false,
                vx: 0,
                vy: 0,
                vz: 0,
                gravity: -16,
                life: 0,
                maxLife: 0.5,
                baseScale: 1,
                stretchZ: 1,
                spin: 4,
            });
        }

        // 2. Single-draw-call dynamic rain streak system
        this.maxRainCount = 1300;
        this.activeRainCount = 900;
        this.rainPositions = new Float32Array(this.maxRainCount * 6);
        this.rainVelocities = new Float32Array(this.maxRainCount);

        for (let i = 0; i < this.maxRainCount; i++) {
            const rx = (Math.random() - 0.5) * 38;
            const ry = Math.random() * 24;
            const rz = -95 + Math.random() * 115;
            this.rainVelocities[i] = 28 + Math.random() * 14;
            this.#writeRainSegment(i, rx, ry, rz, 0.85);
        }

        this.rainGeo = new THREE.BufferGeometry();
        this.rainAttr = new THREE.BufferAttribute(this.rainPositions, 3);
        this.rainAttr.setUsage(THREE.DynamicDrawUsage);
        this.rainGeo.setAttribute('position', this.rainAttr);
        this.rainGeo.setDrawRange(0, this.activeRainCount * 2);

        this.rainMat = new THREE.LineBasicMaterial({
            color: 0x7dd3fc,
            transparent: true,
            opacity: 0.34,
            depthWrite: false,
        });
        this.rainLines = new THREE.LineSegments(this.rainGeo, this.rainMat);
        this.rainLines.frustumCulled = false;
        this.scene.add(this.rainLines);

        // 3. Ambient floating neon city motes (single Points draw call)
        this.moteCount = 180;
        const motePos = new Float32Array(this.moteCount * 3);
        const moteColors = new Float32Array(this.moteCount * 3);
        const palette = [
            new THREE.Color(0x00f5ff),
            new THREE.Color(0xff00a8),
            new THREE.Color(0x7b2cbf),
            new THREE.Color(0xff7b00),
        ];

        for (let i = 0; i < this.moteCount; i++) {
            motePos[i * 3] = (Math.random() - 0.5) * 34;
            motePos[i * 3 + 1] = 0.4 + Math.random() * 12;
            motePos[i * 3 + 2] = -120 + Math.random() * 135;
            const col = palette[i % palette.length];
            moteColors[i * 3] = col.r;
            moteColors[i * 3 + 1] = col.g;
            moteColors[i * 3 + 2] = col.b;
        }

        this.moteGeo = new THREE.BufferGeometry();
        this.moteAttr = new THREE.BufferAttribute(motePos, 3);
        this.moteAttr.setUsage(THREE.DynamicDrawUsage);
        this.moteGeo.setAttribute('position', this.moteAttr);
        this.moteGeo.setAttribute('color', new THREE.BufferAttribute(moteColors, 3));

        this.moteMat = new THREE.PointsMaterial({
            size: 0.19,
            vertexColors: true,
            transparent: true,
            opacity: 0.62,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
        });
        this.motes = new THREE.Points(this.moteGeo, this.moteMat);
        this.motes.frustumCulled = false;
        this.scene.add(this.motes);

        // 4. Low-lying wet-road mist strips
        this.mistPlanes = [];
        this.mistGeo = new THREE.PlaneGeometry(16, 12);
        this.mistMat = new THREE.MeshBasicMaterial({
            color: 0x3b82f6,
            transparent: true,
            opacity: 0.055,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
        });
        for (let i = 0; i < 8; i++) {
            const m = new THREE.Mesh(this.mistGeo, this.mistMat);
            m.rotation.x = -Math.PI / 2;
            m.position.set((Math.random() - 0.5) * 4, 0.08 + (i % 2) * 0.06, -15 - i * 22);
            this.scene.add(m);
            this.mistPlanes.push(m);
        }
    }

    #writeRainSegment(index, x, y, z, lenY) {
        const base = index * 6;
        this.rainPositions[base] = x;
        this.rainPositions[base + 1] = y;
        this.rainPositions[base + 2] = z;
        // Slight slant forward + wind angle
        this.rainPositions[base + 3] = x - 0.06;
        this.rainPositions[base + 4] = y + lenY;
        this.rainPositions[base + 5] = z - 0.18;
    }

    configureQuality(preset) {
        this.densityMultiplier = Math.max(0.3, Math.min(1.4, preset.particleMultiplier));
        this.activeRainCount = Math.min(this.maxRainCount, preset.rainCount || 600);
        this.rainGeo.setDrawRange(0, this.activeRainCount * 2);
        this.rainLines.visible = this.activeRainCount > 0;
        for (const m of this.mistPlanes) {
            m.visible = Boolean(preset.mistEnabled);
        }
        this.motes.visible = preset.particleMultiplier >= 0.6;
    }

    emitBurst(x, y, z, color, count = 14, options = {}) {
        const scaledCount = Math.max(1, Math.round(count * this.densityMultiplier));
        const speed = options.speed ?? 6.8;
        const upward = options.upward ?? 4.5;
        const gravity = options.gravity ?? -18;
        const life = options.life ?? 0.52;
        const scale = options.scale ?? 1.0;
        const spread = options.spread ?? 1.0;
        const stretchZ = options.stretchZ ?? 1.0;

        for (let i = 0; i < scaledCount; i++) {
            const p = this.particles[this.cursor];
            this.cursor = (this.cursor + 1) % this.maxParticles;

            p.active = true;
            p.life = 0;
            p.maxLife = life * (0.75 + Math.random() * 0.5);
            p.gravity = gravity;
            p.baseScale = scale * (0.65 + Math.random() * 0.7);
            p.stretchZ = stretchZ;
            p.spin = (Math.random() - 0.5) * 14;

            const angle = Math.random() * Math.PI * 2;
            const horiz = (0.28 + Math.random() * 0.72) * speed * spread;
            p.vx = Math.cos(angle) * horiz;
            p.vy = (0.35 + Math.random() * 0.85) * upward;
            p.vz = Math.sin(angle) * horiz + (options.vzBias ?? 0);

            p.mat.color.setHex(color);
            p.mat.opacity = 1;
            p.mesh.position.set(
                x + (Math.random() - 0.5) * 0.28,
                y + (Math.random() - 0.5) * 0.28,
                z + (Math.random() - 0.5) * 0.28
            );
            p.mesh.scale.set(p.baseScale, p.baseScale, p.baseScale * p.stretchZ);
            p.mesh.visible = true;
        }
    }

    emitTrail(x, y, z, color, count = 2, worldSpeed = 20, stretchZ = 2.4) {
        const scaledCount = Math.max(1, Math.round(count * this.densityMultiplier));
        for (let i = 0; i < scaledCount; i++) {
            const p = this.particles[this.cursor];
            this.cursor = (this.cursor + 1) % this.maxParticles;

            p.active = true;
            p.life = 0;
            p.maxLife = 0.22 + Math.random() * 0.14;
            p.gravity = -4;
            p.baseScale = 0.55 + Math.random() * 0.45;
            p.stretchZ = stretchZ;
            p.spin = 6;

            p.vx = (Math.random() - 0.5) * 1.9;
            p.vy = 0.6 + Math.random() * 2.0;
            p.vz = worldSpeed * 0.48 + Math.random() * 2.5;

            p.mat.color.setHex(color);
            p.mat.opacity = 0.92;
            p.mesh.position.set(
                x + (Math.random() - 0.5) * 0.42,
                y + Math.random() * 0.2,
                z + 0.35
            );
            p.mesh.scale.set(p.baseScale, p.baseScale, p.baseScale * stretchZ);
            p.mesh.visible = true;
        }
    }

    emitLandingDust(x, z, worldSpeed = 22) {
        this.emitBurst(x, 0.14, z, 0x38bdf8, 10, {
            speed: 4.4,
            upward: 1.5,
            gravity: -6,
            life: 0.36,
            scale: 0.9,
            vzBias: worldSpeed * 0.25,
        });
    }

    update(dt, worldSpeed = 12) {
        // 1. Pooled burst & trail particles
        for (let i = 0; i < this.maxParticles; i++) {
            const p = this.particles[i];
            if (!p.active) continue;

            p.life += dt;
            if (p.life >= p.maxLife) {
                p.active = false;
                p.mesh.visible = false;
                continue;
            }

            p.vy += p.gravity * dt;
            p.mesh.position.x += p.vx * dt;
            p.mesh.position.y = Math.max(0.05, p.mesh.position.y + p.vy * dt);
            p.mesh.position.z += p.vz * dt;

            p.mesh.rotation.x += p.spin * dt;
            p.mesh.rotation.y += p.spin * dt;

            const t = p.life / p.maxLife;
            const s = Math.max(0.02, p.baseScale * (1 - t * 0.85));
            p.mesh.scale.set(s, s, s * p.stretchZ);
            p.mat.opacity = Math.max(0, 1 - t);
        }

        // 2. Dynamic rain streaks
        if (this.rainLines.visible) {
            const streakLen = 0.72 + Math.min(0.65, worldSpeed * 0.014);
            for (let i = 0; i < this.activeRainCount; i++) {
                const base = i * 6;
                let rx = this.rainPositions[base] - 1.4 * dt;
                let ry = this.rainPositions[base + 1] - this.rainVelocities[i] * dt;
                let rz = this.rainPositions[base + 2] + worldSpeed * 0.65 * dt;

                if (ry < 0 || rz > 18) {
                    rx = (Math.random() - 0.5) * 38;
                    ry = 18 + Math.random() * 8;
                    rz = -95 + Math.random() * 105;
                }
                this.#writeRainSegment(i, rx, ry, rz, streakLen);
            }
            this.rainAttr.needsUpdate = true;
        }

        // 3. Ambient floating neon motes
        if (this.motes.visible) {
            const mArr = this.moteAttr.array;
            for (let i = 0; i < this.moteCount; i++) {
                const idx = i * 3;
                mArr[idx + 1] += Math.sin(performance.now() * 0.001 + i) * 0.25 * dt;
                mArr[idx + 2] += worldSpeed * 0.45 * dt;
                if (mArr[idx + 2] > 16) {
                    mArr[idx] = (Math.random() - 0.5) * 34;
                    mArr[idx + 1] = 0.4 + Math.random() * 12;
                    mArr[idx + 2] = -125;
                }
            }
            this.moteAttr.needsUpdate = true;
        }

        // 4. Low road mist scroll
        for (let i = 0; i < this.mistPlanes.length; i++) {
            const m = this.mistPlanes[i];
            if (!m.visible) continue;
            m.position.z += worldSpeed * 0.72 * dt;
            if (m.position.z > 20) {
                m.position.z = -155 - Math.random() * 20;
                m.position.x = (Math.random() - 0.5) * 5;
            }
        }
    }

    clear() {
        for (let i = 0; i < this.maxParticles; i++) {
            this.particles[i].active = false;
            this.particles[i].mesh.visible = false;
        }
    }

    dispose() {
        this.clear();
        this.sharedGeometry.dispose();
        for (let i = 0; i < this.maxParticles; i++) {
            this.scene.remove(this.particles[i].mesh);
            this.particles[i].mat.dispose();
        }
        this.particles.length = 0;

        this.scene.remove(this.rainLines);
        this.rainGeo.dispose();
        this.rainMat.dispose();

        this.scene.remove(this.motes);
        this.moteGeo.dispose();
        this.moteMat.dispose();

        for (const m of this.mistPlanes) this.scene.remove(m);
        this.mistPlanes.length = 0;
        this.mistGeo.dispose();
        this.mistMat.dispose();
    }
}
