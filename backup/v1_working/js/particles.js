/**
 * Pooled 3D particle system for TRACKRUNNER.
 * Reuses a fixed pool of meshes so bursts never allocate geometries/materials during gameplay.
 */

import * as THREE from 'three';

export class ParticleSystem {
    constructor(scene, maxParticles = 180) {
        this.scene = scene;
        this.maxParticles = maxParticles;
        this.densityMultiplier = 1.0;

        this.sharedGeometry = new THREE.BoxGeometry(0.14, 0.14, 0.14);
        this.particles = [];
        this.cursor = 0;

        for (let i = 0; i < this.maxParticles; i++) {
            const mat = new THREE.MeshBasicMaterial({
                color: 0x00f0ff,
                transparent: true,
                opacity: 1,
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
                spin: 4,
            });
        }
    }

    setDensityMultiplier(mult) {
        this.densityMultiplier = Math.max(0.25, Math.min(1.0, mult));
    }

    emitBurst(x, y, z, color, count = 14, options = {}) {
        const scaledCount = Math.max(1, Math.round(count * this.densityMultiplier));
        const speed = options.speed ?? 6.5;
        const upward = options.upward ?? 4.5;
        const gravity = options.gravity ?? -18;
        const life = options.life ?? 0.52;
        const scale = options.scale ?? 1.0;
        const spread = options.spread ?? 1.0;

        for (let i = 0; i < scaledCount; i++) {
            const p = this.particles[this.cursor];
            this.cursor = (this.cursor + 1) % this.maxParticles;

            p.active = true;
            p.life = 0;
            p.maxLife = life * (0.75 + Math.random() * 0.5);
            p.gravity = gravity;
            p.baseScale = scale * (0.7 + Math.random() * 0.7);
            p.spin = (Math.random() - 0.5) * 14;

            const angle = Math.random() * Math.PI * 2;
            const horiz = (0.3 + Math.random() * 0.7) * speed * spread;
            p.vx = Math.cos(angle) * horiz;
            p.vy = (0.4 + Math.random() * 0.8) * upward;
            p.vz = Math.sin(angle) * horiz + (options.vzBias ?? 0);

            p.mat.color.setHex(color);
            p.mat.opacity = 1;
            p.mesh.position.set(
                x + (Math.random() - 0.5) * 0.28,
                y + (Math.random() - 0.5) * 0.28,
                z + (Math.random() - 0.5) * 0.28
            );
            p.mesh.scale.setScalar(p.baseScale);
            p.mesh.visible = true;
        }
    }

    emitTrail(x, y, z, color, count = 2, worldSpeed = 20) {
        const scaledCount = Math.max(1, Math.round(count * this.densityMultiplier));
        for (let i = 0; i < scaledCount; i++) {
            const p = this.particles[this.cursor];
            this.cursor = (this.cursor + 1) % this.maxParticles;

            p.active = true;
            p.life = 0;
            p.maxLife = 0.24 + Math.random() * 0.14;
            p.gravity = -5;
            p.baseScale = 0.65 + Math.random() * 0.5;
            p.spin = 8;

            p.vx = (Math.random() - 0.5) * 1.8;
            p.vy = 0.8 + Math.random() * 2.2;
            p.vz = worldSpeed * 0.45 + Math.random() * 2.5;

            p.mat.color.setHex(color);
            p.mat.opacity = 0.95;
            p.mesh.position.set(
                x + (Math.random() - 0.5) * 0.4,
                y + Math.random() * 0.2,
                z + 0.35
            );
            p.mesh.scale.setScalar(p.baseScale);
            p.mesh.visible = true;
        }
    }

    update(dt) {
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
            const s = p.baseScale * (1 - t * 0.85);
            p.mesh.scale.setScalar(Math.max(0.02, s));
            p.mat.opacity = Math.max(0, 1 - t);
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
    }
}
