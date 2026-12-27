/**
 * Reusable 3D Character Loader & Customizer for TRACKRUNNER.
 * Caches Michelle.glb, Soldier.glb, and Xbot.glb once, clones rigged skeletons cleanly,
 * applies character-specific PBR outfits, hairstyles/helmets/hoods, accessories,
 * and secondary-motion attachments for all 10 distinct playable characters.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { getCharacterById } from './characters.js';

export class CharacterAssetLoader {
    constructor() {
        this.loader = new GLTFLoader();
        this.glbs = null;
        this.michelleClips = null;
        this.loadPromise = null;
        this.loadFailed = false;
    }

    async preloadAll() {
        if (this.glbs) return true;
        if (this.loadFailed) return false;
        if (this.loadPromise) return this.loadPromise;

        this.loadPromise = (async () => {
            try {
                const [michelle, soldier, xbot] = await Promise.all([
                    this.loader.loadAsync('./assets/models/Michelle.glb'),
                    this.loader.loadAsync('./assets/models/Soldier.glb'),
                    this.loader.loadAsync('./assets/models/Xbot.glb'),
                ]);

                this.glbs = { michelle, soldier, xbot };
                this.michelleClips = this.#bakeMichelleClips(michelle, soldier);
                return true;
            } catch (err) {
                this.loadFailed = true;
                console.warn('GLB preload failed; falling back to procedural character builder.', err);
                return false;
            }
        })();

        return this.loadPromise;
    }

    /**
     * World-space TPose-calibrated retargeting from Soldier.glb -> Michelle.glb.
     * Preserves Michelle's 0.01-scaled Mixamo skeleton transforms without calling skeleton.pose().
     */
    #bakeMichelleClips(michelleGltf, soldierGltf) {
        const dstWrap = new THREE.Group();
        dstWrap.rotation.y = Math.PI;
        dstWrap.scale.setScalar(1.06);
        const dstClone = SkeletonUtils.clone(michelleGltf.scene);
        dstWrap.add(dstClone);

        const srcClone = SkeletonUtils.clone(soldierGltf.scene);

        const dstBones = {};
        dstClone.traverse((o) => {
            if (o.isBone) dstBones[o.name] = o;
        });
        const srcBones = {};
        srcClone.traverse((o) => {
            if (o.isBone) srcBones[o.name] = o;
        });

        const srcHipsRestZ = srcBones.mixamorigHips ? srcBones.mixamorigHips.position.z : 106.13;
        const dstHipsRestPos = dstBones.mixamorigHips
            ? dstBones.mixamorigHips.position.clone()
            : new THREE.Vector3(0, -0.52, -102.63);
        const hipScale = Math.abs(dstHipsRestPos.z / srcHipsRestZ) || 0.967;

        const srcTPose = soldierGltf.animations.find((a) => a.name === 'TPose');
        const dstTPose = michelleGltf.animations.find((a) => a.name === 'TPose');

        const srcMixer = new THREE.AnimationMixer(srcClone);
        const dstMixer = new THREE.AnimationMixer(dstWrap);
        if (srcTPose) {
            srcMixer.clipAction(srcTPose).play();
            srcMixer.update(0);
        }
        if (dstTPose) {
            dstMixer.clipAction(dstTPose).play();
            dstMixer.update(0);
        }

        dstWrap.updateMatrixWorld(true);
        srcClone.updateMatrixWorld(true);

        const getPureWorldQuat = (obj, out) => {
            const p = new THREE.Vector3();
            const s = new THREE.Vector3();
            obj.matrixWorld.decompose(p, out, s);
            return out;
        };

        const orderedTargetBones = [];
        if (dstBones.mixamorigHips) {
            dstBones.mixamorigHips.traverse((b) => {
                if (b.isBone && srcBones[b.name]) orderedTargetBones.push(b);
            });
        }

        const restOffsets = new Map();
        const qS0 = new THREE.Quaternion();
        const qM0 = new THREE.Quaternion();
        for (const dstBone of orderedTargetBones) {
            getPureWorldQuat(srcBones[dstBone.name], qS0);
            getPureWorldQuat(dstBone, qM0);
            restOffsets.set(dstBone.name, qS0.clone().invert().multiply(qM0));
        }

        if (srcTPose) srcMixer.stopAllAction();
        if (dstTPose) dstMixer.stopAllAction();

        const convertedClips = {};
        const fps = 30;
        const qSW = new THREE.Quaternion();
        const qDW = new THREE.Quaternion();
        const qPW = new THREE.Quaternion();
        const qLocal = new THREE.Quaternion();

        for (const clipName of ['Idle', 'Run', 'Walk']) {
            const srcClip = soldierGltf.animations.find((a) => a.name === clipName);
            if (!srcClip) continue;

            const numFrames = Math.max(2, Math.round(srcClip.duration * fps));
            const dt = srcClip.duration / numFrames;
            const act = srcMixer.clipAction(srcClip);
            act.reset().play();
            srcMixer.setTime(0);

            const times = new Float32Array(numFrames + 1);
            const boneQuats = new Map();
            for (const b of orderedTargetBones) {
                boneQuats.set(b.name, new Float32Array((numFrames + 1) * 4));
            }
            const hipPos = new Float32Array((numFrames + 1) * 3);

            for (let frame = 0; frame <= numFrames; frame++) {
                const t = Math.min(srcClip.duration, frame * dt);
                times[frame] = t;
                srcMixer.setTime(t);
                srcClone.updateMatrixWorld(true);

                for (const dstBone of orderedTargetBones) {
                    const srcBone = srcBones[dstBone.name];
                    getPureWorldQuat(srcBone, qSW);
                    qDW.multiplyQuaternions(qSW, restOffsets.get(dstBone.name));

                    dstBone.parent.updateMatrixWorld(false);
                    getPureWorldQuat(dstBone.parent, qPW);
                    qLocal.copy(qPW).invert().multiply(qDW);

                    dstBone.quaternion.copy(qLocal);
                    dstBone.updateMatrixWorld(false);
                    qLocal.toArray(boneQuats.get(dstBone.name), frame * 4);

                    if (dstBone.name === 'mixamorigHips') {
                        const targetZ = -(srcBone.position.z * hipScale);
                        hipPos[frame * 3] = dstHipsRestPos.x;
                        hipPos[frame * 3 + 1] = dstHipsRestPos.y;
                        hipPos[frame * 3 + 2] = Math.min(-72, Math.max(-114, targetZ));
                    }
                }
            }

            act.stop();
            srcMixer.uncacheAction(srcClip);

            const tracks = [];
            if (dstBones.mixamorigHips) {
                tracks.push(new THREE.VectorKeyframeTrack('mixamorigHips.position', times, hipPos));
            }
            for (const b of orderedTargetBones) {
                tracks.push(
                    new THREE.QuaternionKeyframeTrack(`${b.name}.quaternion`, times, boneQuats.get(b.name))
                );
            }
            convertedClips[clipName] = new THREE.AnimationClip(clipName, srcClip.duration, tracks);
        }

        return convertedClips;
    }

    /**
     * Instantiates a fully styled, rigged, animated 3D character instance for the given character ID.
     */
    async buildCharacterInstance(charId) {
        const charDef = getCharacterById(charId);
        const ok = await this.preloadAll();

        if (ok && this.glbs) {
            return this.#buildGLBInstance(charDef);
        }
        return this.#buildProceduralFallbackInstance(charDef);
    }

    #buildGLBInstance(charDef) {
        const ownedGeos = [];
        const ownedMats = [];
        const trackGeo = (g) => {
            ownedGeos.push(g);
            return g;
        };
        const trackMat = (m) => {
            ownedMats.push(m);
            return m;
        };

        const wrapper = new THREE.Group();
        const baseKey = charDef.baseModel; // 'michelle' | 'soldier' | 'xbot'
        const srcGltf = this.glbs[baseKey];
        const clonedScene = SkeletonUtils.clone(srcGltf.scene);

        if (baseKey === 'michelle') {
            wrapper.rotation.y = Math.PI;
            wrapper.scale.setScalar(1.06);
        } else if (baseKey === 'xbot') {
            wrapper.rotation.y = Math.PI;
            wrapper.scale.setScalar(1.02);
        } else {
            // soldier already faces -Z
            wrapper.rotation.y = 0;
            wrapper.scale.setScalar(1.0);
        }
        wrapper.add(clonedScene);

        const bones = {};
        clonedScene.traverse((obj) => {
            if (obj.isBone) bones[obj.name] = obj;
            if (obj.isMesh || obj.isSkinnedMesh) {
                obj.castShadow = true;
                obj.receiveShadow = true;
                obj.frustumCulled = false;
                this.#styleBaseMaterial(obj, charDef, trackMat);
            }
        });

        const attachments = this.#attachCharacterOutfit(bones, charDef, trackGeo, trackMat);

        const mixer = new THREE.AnimationMixer(wrapper);
        const actions = {};

        if (baseKey === 'michelle') {
            for (const [name, clip] of Object.entries(this.michelleClips || {})) {
                actions[name] = mixer.clipAction(clip);
            }
        } else if (baseKey === 'soldier') {
            for (const clipName of ['Idle', 'Run', 'Walk']) {
                const clip = srcGltf.animations.find((a) => a.name === clipName);
                if (clip) actions[clipName] = mixer.clipAction(clip);
            }
        } else {
            // xbot clip names: idle, run, walk, sneak_pose
            const map = { Idle: 'idle', Run: 'run', Walk: 'walk', Sneak: 'sneak_pose' };
            for (const [key, srcName] of Object.entries(map)) {
                const clip = srcGltf.animations.find((a) => a.name === srcName);
                if (clip) actions[key] = mixer.clipAction(clip);
            }
        }

        return {
            isGLB: true,
            charDef,
            root: wrapper,
            bones,
            mixer,
            actions,
            ...attachments,
            dispose: () => {
                mixer.stopAllAction();
                for (const g of ownedGeos) g.dispose();
                for (const m of ownedMats) m.dispose();
            },
        };
    }

    #styleBaseMaterial(mesh, charDef, trackMat) {
        if (!mesh.material) return;
        const origMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const cloned = origMats.map((m) => {
            const c = trackMat(m.clone());
            const meshName = mesh.name || '';
            const matName = m.name || '';

            if (charDef.baseModel === 'michelle') {
                // Keep skin/face natural while subtly tinting clothing mood
                if (charDef.id === 'kira') {
                    c.color.setHex(0xf1e8ff);
                    c.emissive.setHex(0x1f0c3a);
                    c.emissiveIntensity = 0.25;
                } else if (charDef.id === 'akira') {
                    c.color.setHex(0xe8f6ff);
                    c.emissive.setHex(0x06293d);
                    c.emissiveIntensity = 0.22;
                } else if (charDef.id === 'nova') {
                    c.color.setHex(0xe9d8ff);
                    c.metalness = 0.48;
                    c.roughness = 0.35;
                } else {
                    c.color.setHex(0xd4dce8);
                    c.roughness = 0.52;
                    c.metalness = 0.2;
                }
            } else if (charDef.baseModel === 'soldier') {
                if (meshName.includes('visor')) {
                    c.color.setHex(charDef.accentHex);
                    c.emissive.setHex(charDef.accentHex);
                    c.emissiveIntensity = 1.65;
                    c.roughness = 0.15;
                } else {
                    c.color.set(charDef.colorSecondary);
                    c.emissive.setHex(charDef.accentHex);
                    c.emissiveIntensity = 0.12;
                    c.roughness = 0.45;
                    c.metalness = 0.55;
                }
            } else {
                // xbot: Beta_Surface (armor plates) vs Beta_Joints (inner frame/LED)
                if (matName.includes('Joints') || meshName.includes('Joints')) {
                    c.color.setHex(charDef.accentHex);
                    c.emissive.setHex(charDef.accentHex);
                    c.emissiveIntensity = charDef.id === 'cyberx' ? 1.5 : 1.05;
                    c.roughness = 0.22;
                    c.metalness = 0.75;
                } else {
                    c.color.set(charDef.id === 'vex' ? '#991230' : charDef.colorSecondary);
                    if (charDef.id === 'ryder') c.color.set('#d95800');
                    if (charDef.id === 'phantom') c.color.set('#1a0e2e');
                    if (charDef.id === 'cyberx') {
                        c.color.set('#0e172a');
                        c.metalness = 0.88;
                        c.roughness = 0.18;
                    } else {
                        c.metalness = 0.62;
                        c.roughness = 0.34;
                    }
                    c.emissive.setHex(charDef.secondaryHex);
                    c.emissiveIntensity = 0.14;
                }
            }
            return c;
        });
        mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0];
    }

    /**
     * Builds distinct headgear, hairstyles, outerwear, armor pauldrons, wings, scarves,
     * and accessories per character directly on Mixamo bones (1 unit = 1 cm).
     */
    #attachCharacterOutfit(bones, charDef, trackGeo, trackMat) {
        const primaryGlow = trackMat(
            new THREE.MeshStandardMaterial({
                color: charDef.accentHex,
                emissive: charDef.accentHex,
                emissiveIntensity: 1.75,
                roughness: 0.18,
            })
        );
        const secondaryGlow = trackMat(
            new THREE.MeshStandardMaterial({
                color: charDef.secondaryHex,
                emissive: charDef.secondaryHex,
                emissiveIntensity: 1.55,
                roughness: 0.2,
            })
        );
        const darkArmor = trackMat(
            new THREE.MeshStandardMaterial({
                color: charDef.colorSecondary,
                roughness: 0.36,
                metalness: 0.68,
                side: THREE.DoubleSide,
            })
        );
        const lightTech = trackMat(
            new THREE.MeshStandardMaterial({
                color: 0xe2e8f0,
                roughness: 0.38,
                metalness: 0.45,
                side: THREE.DoubleSide,
            })
        );
        const visorMat = trackMat(
            new THREE.MeshStandardMaterial({
                color: charDef.accentHex,
                emissive: charDef.accentHex,
                emissiveIntensity: 1.4,
                transparent: true,
                opacity: 0.78,
                roughness: 0.08,
                metalness: 0.85,
            })
        );

        const coatFlaps = [];
        const orbiters = [];
        const animatedParts = [];

        const head = bones.mixamorigHead;
        const spine2 = bones.mixamorigSpine2;
        const hips = bones.mixamorigHips;

        // ---- HEADGEAR & HAIRSTYLE ----
        if (head) {
            const hg = charDef.headgearStyle;
            if (hg === 'cyber_visor_hair') {
                // NEXUS: Sleek translucent cyan wrap visor with dark brow frame
                const frameMat = trackMat(
                    new THREE.MeshStandardMaterial({
                        color: 0x0b1222,
                        roughness: 0.3,
                        metalness: 0.8,
                        side: THREE.DoubleSide,
                    })
                );
                const brow = new THREE.Mesh(
                    trackGeo(new THREE.CylinderGeometry(8.6, 8.6, 0.65, 16, 1, true, -0.72, 1.44)),
                    frameMat
                );
                brow.position.set(0, 11.45, 4.15);
                head.add(brow);

                const slimVisor = trackMat(
                    new THREE.MeshStandardMaterial({
                        color: charDef.accentHex,
                        emissive: charDef.accentHex,
                        emissiveIntensity: 0.9,
                        transparent: true,
                        opacity: 0.54,
                        roughness: 0.1,
                        metalness: 0.85,
                        side: THREE.DoubleSide,
                    })
                );
                const lens = new THREE.Mesh(
                    trackGeo(new THREE.CylinderGeometry(8.5, 8.5, 2.0, 16, 1, true, -0.68, 1.36)),
                    slimVisor
                );
                lens.position.set(0, 10.2, 4.15);
                head.add(lens);
            } else if (hg === 'racing_aero_helmet') {
                // VEX: Full aerodynamic racing helmet + curved red aero fin
                const shell = new THREE.Mesh(
                    trackGeo(new THREE.SphereGeometry(11.8, 18, 14)),
                    darkArmor
                );
                shell.scale.set(0.96, 1.05, 1.18);
                shell.position.set(0, 11.2, 0.2);
                head.add(shell);

                const visor = new THREE.Mesh(
                    trackGeo(new THREE.CylinderGeometry(11.4, 11.4, 4.8, 16, 1, true, -0.78, 1.56)),
                    primaryGlow
                );
                visor.position.set(0, 11.0, 2.2);
                head.add(visor);

                const fin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.0, 5.5, 22.0)), primaryGlow);
                fin.position.set(0, 22.0, -4.5);
                fin.rotation.x = -0.22;
                head.add(fin);
            } else if (hg === 'twin_cyber_buns') {
                // KIRA: Twin glowing cyber hair-buns + holographic AR monocle
                for (const side of [-1, 1]) {
                    const bun = new THREE.Mesh(
                        trackGeo(new THREE.SphereGeometry(5.6, 14, 12)),
                        darkArmor
                    );
                    bun.position.set(side * 10.2, 18.8, -2.5);
                    head.add(bun);

                    const ring = new THREE.Mesh(
                        trackGeo(new THREE.TorusGeometry(6.0, 0.7, 8, 18)),
                        primaryGlow
                    );
                    ring.position.set(side * 10.2, 18.8, -2.5);
                    ring.rotation.y = side * 0.45;
                    head.add(ring);
                }
                const monocle = new THREE.Mesh(
                    trackGeo(new THREE.CylinderGeometry(3.2, 3.2, 0.8, 14)),
                    secondaryGlow
                );
                monocle.rotation.x = Math.PI / 2;
                monocle.position.set(-4.2, 11.2, 10.6);
                head.add(monocle);
            } else if (hg === 'tactical_ballistic_helm') {
                // ZERO: Heavy armored tactical brow shield + cheek plates
                const crest = new THREE.Mesh(
                    trackGeo(new THREE.BoxGeometry(17.5, 6.2, 19.5)),
                    darkArmor
                );
                crest.position.set(0, 17.0, 0.0);
                head.add(crest);

                const browLight = new THREE.Mesh(
                    trackGeo(new THREE.BoxGeometry(14.0, 1.8, 3.0)),
                    primaryGlow
                );
                browLight.position.set(0, 15.8, 9.6);
                head.add(browLight);
            } else if (hg === 'spiked_crest_helm') {
                // RYDER: Racing helmet with fierce 3-spike neon-orange mohawk crest
                const helm = new THREE.Mesh(
                    trackGeo(new THREE.SphereGeometry(11.4, 16, 14)),
                    darkArmor
                );
                helm.scale.set(0.95, 1.04, 1.1);
                helm.position.set(0, 11.0, 0.4);
                head.add(helm);

                const goggles = new THREE.Mesh(
                    trackGeo(new THREE.BoxGeometry(16.0, 4.2, 6.0)),
                    primaryGlow
                );
                goggles.position.set(0, 11.4, 9.6);
                head.add(goggles);

                for (let s = 0; s < 3; s++) {
                    const spike = new THREE.Mesh(
                        trackGeo(new THREE.ConeGeometry(2.6, 8.8, 6)),
                        s === 1 ? secondaryGlow : primaryGlow
                    );
                    spike.position.set(0, 23.0 - s * 1.4, 3.5 - s * 5.2);
                    spike.rotation.x = -0.35 - s * 0.22;
                    head.add(spike);
                }
            } else if (hg === 'swept_ponytail_band') {
                // AKIRA: Sleek shinobi headband + swept ponytail trailing backward
                const band = new THREE.Mesh(
                    trackGeo(new THREE.TorusGeometry(9.6, 0.85, 8, 22)),
                    primaryGlow
                );
                band.rotation.x = Math.PI / 2 - 0.15;
                band.position.set(0, 15.2, 0.2);
                head.add(band);

                const tailPivot = new THREE.Group();
                tailPivot.position.set(0, 14.5, -9.8);
                const hairTail = new THREE.Mesh(
                    trackGeo(new THREE.ConeGeometry(4.2, 24.0, 8)),
                    lightTech
                );
                hairTail.rotation.x = -Math.PI * 0.65;
                hairTail.position.set(0, -5.0, -9.5);
                tailPivot.add(hairTail);

                const tip = new THREE.Mesh(
                    trackGeo(new THREE.ConeGeometry(2.6, 8.0, 8)),
                    primaryGlow
                );
                tip.rotation.x = -Math.PI * 0.65;
                tip.position.set(0, -9.8, -17.5);
                tailPivot.add(tip);

                head.add(tailPivot);
                coatFlaps.push({ pivot: tailPivot, side: 0, baseX: 0.1, scale: 0.7 });
            } else if (hg === 'stealth_hood_nvg') {
                // GHOST: Pointed matte-black stealth hood + tri-lens toxic green NVG
                const hood = new THREE.Mesh(
                    trackGeo(new THREE.ConeGeometry(13.8, 23.0, 7)),
                    darkArmor
                );
                hood.position.set(0, 16.5, -2.5);
                hood.rotation.x = -0.35;
                head.add(hood);

                for (const ox of [-4.2, 0, 4.2]) {
                    const lens = new THREE.Mesh(
                        trackGeo(new THREE.CylinderGeometry(1.6, 1.6, 2.2, 10)),
                        primaryGlow
                    );
                    lens.rotation.x = Math.PI / 2;
                    lens.position.set(ox, ox === 0 ? 13.0 : 10.8, 10.2);
                    head.add(lens);
                }
            } else if (hg === 'holo_halo_crown') {
                // NOVA: Floating holographic violet/gold halo crown
                const halo = new THREE.Mesh(
                    trackGeo(new THREE.TorusGeometry(12.2, 0.75, 8, 28)),
                    primaryGlow
                );
                halo.rotation.x = Math.PI / 2 + 0.15;
                halo.position.set(0, 24.5, -0.5);
                head.add(halo);
                animatedParts.push({ mesh: halo, mode: 'spinZ', speed: 2.2 });

                const tiara = new THREE.Mesh(
                    trackGeo(new THREE.OctahedronGeometry(2.6, 0)),
                    secondaryGlow
                );
                tiara.position.set(0, 18.5, 9.2);
                head.add(tiara);
            } else if (hg === 'razor_visor_plate') {
                // PHANTOM: Jagged cybernetic angular visor plate & twin ear antennae
                const mask = new THREE.Mesh(
                    trackGeo(new THREE.BoxGeometry(16.8, 7.2, 12.0)),
                    darkArmor
                );
                mask.position.set(0, 11.2, 5.4);
                head.add(mask);

                const slit = new THREE.Mesh(
                    trackGeo(new THREE.BoxGeometry(15.2, 1.8, 2.0)),
                    primaryGlow
                );
                slit.position.set(0, 12.2, 11.0);
                head.add(slit);

                for (const side of [-1, 1]) {
                    const ant = new THREE.Mesh(
                        trackGeo(new THREE.BoxGeometry(1.2, 12.0, 2.6)),
                        primaryGlow
                    );
                    ant.position.set(side * 9.8, 18.2, -1.5);
                    ant.rotation.z = side * -0.18;
                    head.add(ant);
                }
            } else if (hg === 'crowned_cyber_helm') {
                // CYBER-X: Prestige horned cyber helmet with animated crown crest
                const helm = new THREE.Mesh(
                    trackGeo(new THREE.SphereGeometry(11.6, 18, 14)),
                    darkArmor
                );
                helm.scale.set(0.98, 1.06, 1.12);
                helm.position.set(0, 11.5, 0.2);
                head.add(helm);

                const visor = new THREE.Mesh(
                    trackGeo(new THREE.CylinderGeometry(11.2, 11.2, 3.8, 16, 1, true, -0.82, 1.64)),
                    primaryGlow
                );
                visor.position.set(0, 11.6, 2.4);
                head.add(visor);

                for (const side of [-1, 1]) {
                    const horn = new THREE.Mesh(
                        trackGeo(new THREE.ConeGeometry(2.0, 11.5, 5)),
                        secondaryGlow
                    );
                    horn.position.set(side * 8.2, 22.0, 0.5);
                    horn.rotation.z = side * -0.38;
                    horn.rotation.x = -0.25;
                    head.add(horn);
                }

                const crownRing = new THREE.Mesh(
                    trackGeo(new THREE.TorusGeometry(9.5, 0.7, 6, 20)),
                    primaryGlow
                );
                crownRing.rotation.x = Math.PI / 2;
                crownRing.position.set(0, 25.5, -1.0);
                head.add(crownRing);
                animatedParts.push({ mesh: crownRing, mode: 'pulse', speed: 3.5 });
            }
        }

        // ---- TORSO / OUTERWEAR / BACK ACCESSORIES ----
        if (spine2) {
            const acc = charDef.accessoryStyle;
            if (acc === 'split_coattails') {
                const collarTrim = trackMat(
                    new THREE.MeshStandardMaterial({
                        color: charDef.accentHex,
                        emissive: charDef.accentHex,
                        emissiveIntensity: 1.15,
                        roughness: 0.22,
                    })
                );
                const collarShell = new THREE.Mesh(
                    trackGeo(new THREE.TorusGeometry(8.35, 0.85, 8, 20, Math.PI * 1.25)),
                    darkArmor
                );
                collarShell.rotation.x = Math.PI / 2 + 0.14;
                collarShell.rotation.z = -Math.PI * 0.125;
                collarShell.position.set(0, 8.4, -1.35);
                spine2.add(collarShell);

                const collar = new THREE.Mesh(
                    trackGeo(new THREE.TorusGeometry(8.15, 0.45, 8, 20, Math.PI * 1.2)),
                    collarTrim
                );
                collar.rotation.x = Math.PI / 2 + 0.14;
                collar.rotation.z = -Math.PI * 0.1;
                collar.position.set(0, 8.75, -1.35);
                spine2.add(collar);
            } else if (acc === 'aero_spoiler') {
                // VEX: Racing twin aero shoulder blades + rear wing spoiler
                for (const side of [-1, 1]) {
                    const fin = new THREE.Mesh(
                        trackGeo(new THREE.BoxGeometry(3.5, 9.0, 12.0)),
                        primaryGlow
                    );
                    fin.position.set(side * 16.5, 10.0, -3.5);
                    fin.rotation.z = side * -0.3;
                    spine2.add(fin);
                }
                const spoiler = new THREE.Mesh(
                    trackGeo(new THREE.BoxGeometry(34.0, 1.8, 6.5)),
                    darkArmor
                );
                spoiler.position.set(0, 6.5, -15.5);
                spine2.add(spoiler);
            } else if (acc === 'holo_wrist_arrays') {
                // KIRA: Tech backpack + purple holo ring on back
                const pack = new THREE.Mesh(
                    trackGeo(new THREE.BoxGeometry(14.0, 18.0, 6.0)),
                    lightTech
                );
                pack.position.set(0, 1.0, -11.5);
                spine2.add(pack);

                const holoRing = new THREE.Mesh(
                    trackGeo(new THREE.TorusGeometry(12.5, 0.7, 6, 24)),
                    primaryGlow
                );
                holoRing.position.set(0, 2.5, -15.5);
                spine2.add(holoRing);
                animatedParts.push({ mesh: holoRing, mode: 'spinZ', speed: 2.5 });
            } else if (acc === 'shield_emitter_pack') {
                // ZERO: Heavy shoulder pauldrons + hexagonal chest/back shield core
                for (const side of [-1, 1]) {
                    const pauldron = new THREE.Mesh(
                        trackGeo(new THREE.BoxGeometry(11.0, 8.5, 15.0)),
                        darkArmor
                    );
                    pauldron.position.set(side * 20.5, 8.5, 0);
                    pauldron.rotation.z = side * -0.25;
                    spine2.add(pauldron);

                    const trim = new THREE.Mesh(
                        trackGeo(new THREE.BoxGeometry(11.4, 1.5, 15.4)),
                        primaryGlow
                    );
                    trim.position.set(side * 20.5, 12.2, 0);
                    trim.rotation.z = side * -0.25;
                    spine2.add(trim);
                }
                const shieldDisk = new THREE.Mesh(
                    trackGeo(new THREE.CylinderGeometry(12.0, 12.0, 2.6, 6)),
                    primaryGlow
                );
                shieldDisk.rotation.x = Math.PI / 2;
                shieldDisk.position.set(0, 2.0, -14.5);
                spine2.add(shieldDisk);
            } else if (acc === 'twin_nitro_exhaust') {
                // RYDER: Twin bulky nitro canisters + burning exhaust cones
                for (const side of [-1, 1]) {
                    const tank = new THREE.Mesh(
                        trackGeo(new THREE.CylinderGeometry(4.2, 4.2, 22.0, 10)),
                        darkArmor
                    );
                    tank.position.set(side * 7.5, 2.0, -13.0);
                    tank.rotation.x = 0.16;
                    spine2.add(tank);

                    const nozzle = new THREE.Mesh(
                        trackGeo(new THREE.ConeGeometry(3.4, 9.0, 8)),
                        primaryGlow
                    );
                    nozzle.position.set(side * 7.5, -10.0, -15.5);
                    nozzle.rotation.x = Math.PI - 0.16;
                    spine2.add(nozzle);
                }
            } else if (acc === 'flowing_cyber_scarf') {
                // AKIRA: Neck collar + long animated flowing cyber-scarf + data-scabbard
                const neckScarf = new THREE.Mesh(
                    trackGeo(new THREE.TorusGeometry(11.2, 2.4, 8, 22)),
                    lightTech
                );
                neckScarf.rotation.x = Math.PI / 2;
                neckScarf.position.set(0, 11.2, -0.5);
                spine2.add(neckScarf);

                const scarfPivot = new THREE.Group();
                scarfPivot.position.set(-4.5, 9.0, -10.0);
                const scarf = new THREE.Mesh(
                    trackGeo(new THREE.BoxGeometry(7.2, 42.0, 1.2)),
                    primaryGlow
                );
                scarf.position.set(0, -21.0, 0);
                scarfPivot.add(scarf);
                spine2.add(scarfPivot);
                coatFlaps.push({ pivot: scarfPivot, side: -1, baseX: 0.25, scale: 1.35 });

                const scabbard = new THREE.Mesh(
                    trackGeo(new THREE.BoxGeometry(2.4, 46.0, 3.2)),
                    darkArmor
                );
                scabbard.position.set(0, 2.0, -12.8);
                scabbard.rotation.z = -0.68;
                spine2.add(scabbard);
            } else if (acc === 'stealth_cape_blades') {
                // GHOST: Stealth ops shoulder cowl + glowing green spine nodes
                const cowl = new THREE.Mesh(
                    trackGeo(new THREE.CylinderGeometry(14.0, 19.0, 10.0, 10, 1, true)),
                    darkArmor
                );
                cowl.position.set(0, 7.0, -1.0);
                spine2.add(cowl);

                for (let k = 0; k < 3; k++) {
                    const node = new THREE.Mesh(
                        trackGeo(new THREE.BoxGeometry(2.2, 3.4, 2.0)),
                        primaryGlow
                    );
                    node.position.set(0, 6.0 - k * 5.2, -13.0);
                    spine2.add(node);
                }
            } else if (acc === 'orbiting_prisms') {
                // NOVA: Orbiting holographic diamond crystals around shoulders
                const orbitPivot = new THREE.Group();
                orbitPivot.position.set(0, 5.0, 0);
                for (let k = 0; k < 3; k++) {
                    const angle = (k / 3) * Math.PI * 2;
                    const prism = new THREE.Mesh(
                        trackGeo(new THREE.OctahedronGeometry(3.2, 0)),
                        k === 0 ? secondaryGlow : primaryGlow
                    );
                    prism.position.set(Math.cos(angle) * 24.0, Math.sin(k) * 3.0, Math.sin(angle) * 24.0);
                    orbitPivot.add(prism);
                }
                spine2.add(orbitPivot);
                orbiters.push(orbitPivot);
            } else if (acc === 'jagged_wing_fins') {
                // PHANTOM: Jagged cybernetic blade wings + spiky shoulder fins
                for (const side of [-1, 1]) {
                    for (let w = 0; w < 2; w++) {
                        const blade = new THREE.Mesh(
                            trackGeo(new THREE.BoxGeometry(26.0 - w * 6, 3.2, 1.4)),
                            w === 0 ? primaryGlow : darkArmor
                        );
                        blade.position.set(side * (18.0 - w * 2), 9.0 - w * 7.5, -13.5);
                        blade.rotation.z = side * (0.45 - w * 0.25);
                        blade.rotation.y = side * -0.35;
                        spine2.add(blade);
                    }
                }
            } else if (acc === 'photonic_wings') {
                // CYBER-X: Animated twin photonic energy wings + floating chest/shoulder chevrons
                for (const side of [-1, 1]) {
                    const wingPivot = new THREE.Group();
                    wingPivot.position.set(side * 7.5, 6.0, -12.5);

                    for (let f = 0; f < 3; f++) {
                        const feather = new THREE.Mesh(
                            trackGeo(new THREE.BoxGeometry(28.0 - f * 5, 2.8, 1.2)),
                            f === 1 ? secondaryGlow : primaryGlow
                        );
                        feather.position.set(side * (14.0 - f * 2.5), 8.0 - f * 6.5, -2.0);
                        feather.rotation.z = side * (0.55 - f * 0.24);
                        feather.rotation.y = side * -0.3;
                        wingPivot.add(feather);
                    }
                    spine2.add(wingPivot);
                    animatedParts.push({ mesh: wingPivot, mode: 'wingFlap', side, speed: 4.0 });
                }
            }
        }

        // ---- WAIST / COATTAILS / CAPES ON HIPS ----
        if (hips) {
            if (charDef.accessoryStyle === 'split_coattails' || charDef.outfitStyle === 'silver_couture_armor') {
                for (const side of [-1, 1]) {
                    const flapPivot = new THREE.Group();
                    flapPivot.position.set(side * 6.8, -3.5, -10.2);

                    const panel = new THREE.Mesh(
                        trackGeo(new THREE.BoxGeometry(9.2, 30.0, 1.0)),
                        charDef.id === 'nova' ? lightTech : darkArmor
                    );
                    panel.position.set(0, -15.0, 0);
                    flapPivot.add(panel);

                    const edgeTrim = new THREE.Mesh(
                        trackGeo(new THREE.BoxGeometry(1.2, 29.0, 1.2)),
                        side < 0 ? primaryGlow : secondaryGlow
                    );
                    edgeTrim.position.set(side * 4.1, -15.0, -0.2);
                    flapPivot.add(edgeTrim);

                    hips.add(flapPivot);
                    coatFlaps.push({ pivot: flapPivot, side, baseX: 0, scale: 1.0 });
                }
            } else if (charDef.accessoryStyle === 'stealth_cape_blades') {
                const capePivot = new THREE.Group();
                capePivot.position.set(0, 2.0, -11.5);
                const cape = new THREE.Mesh(
                    trackGeo(new THREE.BoxGeometry(22.0, 42.0, 1.0)),
                    darkArmor
                );
                cape.position.set(0, -21.0, 0);
                capePivot.add(cape);

                const hem = new THREE.Mesh(
                    trackGeo(new THREE.BoxGeometry(22.2, 1.8, 1.2)),
                    primaryGlow
                );
                hem.position.set(0, -41.5, -0.2);
                capePivot.add(hem);

                hips.add(capePivot);
                coatFlaps.push({ pivot: capePivot, side: 0, baseX: 0.08, scale: 1.2 });
            }
        }

        return { coatFlaps, orbiters, animatedParts };
    }

    /**
     * Fallback procedural human silhouette if GLB fetch fails offline.
     */
    #buildProceduralFallbackInstance(charDef) {
        const ownedGeos = [];
        const ownedMats = [];
        const g = (geo) => { ownedGeos.push(geo); return geo; };
        const m = (mat) => { ownedMats.push(mat); return mat; };

        const root = new THREE.Group();
        const bodyMat = m(new THREE.MeshStandardMaterial({ color: charDef.colorSecondary, roughness: 0.45, metalness: 0.5 }));
        const glowMat = m(new THREE.MeshStandardMaterial({ color: charDef.accentHex, emissive: charDef.accentHex, emissiveIntensity: 1.6 }));

        const torso = new THREE.Group();
        torso.position.set(0, 0.96, 0);
        root.add(torso);

        const chest = new THREE.Mesh(g(new THREE.CapsuleGeometry(0.24, 0.36, 6, 12)), bodyMat);
        chest.position.y = 0.28;
        chest.scale.set(1.18, 1.0, 0.72);
        torso.add(chest);

        const head = new THREE.Mesh(g(new THREE.SphereGeometry(0.15, 14, 12)), bodyMat);
        head.position.set(0, 0.82, 0);
        torso.add(head);

        const visor = new THREE.Mesh(g(new THREE.BoxGeometry(0.26, 0.07, 0.14)), glowMat);
        visor.position.set(0, 0.84, -0.1);
        torso.add(visor);

        const lLeg = new THREE.Mesh(g(new THREE.CapsuleGeometry(0.08, 0.42, 4, 8)), bodyMat);
        lLeg.position.set(-0.14, 0.5, 0);
        const rLeg = new THREE.Mesh(g(new THREE.CapsuleGeometry(0.08, 0.42, 4, 8)), bodyMat);
        rLeg.position.set(0.14, 0.5, 0);
        root.add(lLeg, rLeg);

        return {
            isGLB: false,
            charDef,
            root,
            bones: {},
            mixer: null,
            actions: {},
            coatFlaps: [],
            orbiters: [],
            animatedParts: [],
            fallbackParts: { torso, lLeg, rLeg },
            dispose: () => {
                for (const geo of ownedGeos) geo.dispose();
                for (const mat of ownedMats) mat.dispose();
            },
        };
    }
}

/**
 * Generates an inline SVG data-URL portrait uniquely depicting each of the 10 characters
 * for crisp, zero-404 Character Collection cards.
 */
export function getCharacterPortraitSVG(charDef) {
    const c1 = charDef.colorPrimary;
    const c2 = charDef.colorSecondary;

    let silhouette = '';
    if (charDef.headgearStyle === 'racing_aero_helmet') {
        silhouette = `<path d="M24 44 C24 22,56 22,56 44 Z" fill="${c2}" stroke="${c1}" stroke-width="2.5"/><path d="M36 16 L46 26 L36 30 Z" fill="${c1}"/><rect x="28" y="34" width="24" height="6" rx="3" fill="${c1}"/>`;
    } else if (charDef.headgearStyle === 'twin_cyber_buns') {
        silhouette = `<circle cx="24" cy="24" r="7" fill="${c1}" opacity="0.85"/><circle cx="56" cy="24" r="7" fill="${c1}" opacity="0.85"/><circle cx="40" cy="34" r="12" fill="#e2e8f0" stroke="${c1}" stroke-width="2"/><circle cx="45" cy="34" r="3.5" fill="${c1}"/>`;
    } else if (charDef.headgearStyle === 'tactical_ballistic_helm') {
        silhouette = `<rect x="25" y="20" width="30" height="24" rx="6" fill="${c2}" stroke="${c1}" stroke-width="2.5"/><rect x="28" y="28" width="24" height="5" fill="${c1}"/>`;
    } else if (charDef.headgearStyle === 'spiked_crest_helm') {
        silhouette = `<polygon points="40,10 46,24 34,24" fill="${c1}"/><polygon points="31,14 37,26 27,26" fill="#ffd166"/><polygon points="49,14 53,26 43,26" fill="#ffd166"/><circle cx="40" cy="34" r="12" fill="${c2}" stroke="${c1}" stroke-width="2"/><rect x="29" y="31" width="22" height="5" rx="2" fill="${c1}"/>`;
    } else if (charDef.headgearStyle === 'swept_ponytail_band') {
        silhouette = `<path d="M48 24 C64 18,68 38,60 48" stroke="${c1}" stroke-width="5" fill="none" stroke-linecap="round"/><circle cx="40" cy="34" r="12" fill="#f8fafc" stroke="${c1}" stroke-width="2"/><rect x="28" y="28" width="24" height="4" fill="${c1}"/>`;
    } else if (charDef.headgearStyle === 'stealth_hood_nvg') {
        silhouette = `<polygon points="40,12 58,46 22,46" fill="#0b1220" stroke="${c1}" stroke-width="2"/><circle cx="34" cy="34" r="2.6" fill="${c1}"/><circle cx="40" cy="30" r="2.6" fill="${c1}"/><circle cx="46" cy="34" r="2.6" fill="${c1}"/>`;
    } else if (charDef.headgearStyle === 'holo_halo_crown') {
        silhouette = `<ellipse cx="40" cy="18" rx="16" ry="4" fill="none" stroke="${c1}" stroke-width="2.5"/><polygon points="40,21 44,27 40,30 36,27" fill="#ffd166"/><circle cx="40" cy="36" r="11" fill="#e2e8f0" stroke="${c1}" stroke-width="2"/>`;
    } else if (charDef.headgearStyle === 'razor_visor_plate') {
        silhouette = `<polygon points="24,22 28,12 31,26" fill="${c1}"/><polygon points="56,22 52,12 49,26" fill="${c1}"/><polygon points="26,26 54,26 50,46 30,46" fill="${c2}" stroke="${c1}" stroke-width="2"/><rect x="29" y="33" width="22" height="3.5" fill="${c1}"/>`;
    } else if (charDef.headgearStyle === 'crowned_cyber_helm') {
        silhouette = `<polygon points="25,24 21,10 31,20" fill="#ffd166"/><polygon points="55,24 59,10 49,20" fill="#ffd166"/><ellipse cx="40" cy="14" rx="12" ry="3" fill="none" stroke="${c1}" stroke-width="2"/><circle cx="40" cy="34" r="12" fill="#0f172a" stroke="${c1}" stroke-width="2.5"/><rect x="29" y="32" width="22" height="5" rx="2" fill="#ff00a8"/>`;
    } else {
        silhouette = `<circle cx="40" cy="33" r="12" fill="#1e293b" stroke="${c1}" stroke-width="2"/><rect x="29" y="30" width="22" height="5.5" rx="2.5" fill="${c1}"/>`;
    }

    return `
        <svg viewBox="0 0 80 80" width="64" height="64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <defs>
                <linearGradient id="bg_${charDef.id}" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stop-color="#0a0820"/>
                    <stop offset="100%" stop-color="${c1}" stop-opacity="0.28"/>
                </linearGradient>
            </defs>
            <rect width="80" height="80" rx="14" fill="url(#bg_${charDef.id})" stroke="${c1}" stroke-opacity="0.55" stroke-width="2"/>
            <path d="M18 76 C20 56,60 56,62 76 Z" fill="${c2}" stroke="${c1}" stroke-width="2"/>
            ${silhouette}
        </svg>
    `;
}
