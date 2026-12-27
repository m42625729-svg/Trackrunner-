/**
 * Realistic Human Cyberfunk Protagonist & Animation State Machine for TRACKRUNNER 2.0.
 * Loads rigged human GLB (Michelle.glb) with Mixamo skeletal locomotion retargeted from Soldier.glb,
 * augments her outfit with Cyberfunk LED accessories & dynamic secondary-motion coattails,
 * layers smooth bone-level Jump, Landing, Slide, Turn, Sprint, and Crash animations,
 * and provides an upgraded articulated procedural fallback if GLB loading is unavailable.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CYBERFUNK_PALETTE, LANES, PLAYER_CONFIG, POWERUP_TYPES } from './config.js';

export const ANIM_STATES = Object.freeze({
    IDLE: 'IDLE',
    RUN: 'RUN',
    SPRINT: 'SPRINT',
    JUMP: 'JUMP',
    LANDING: 'LANDING',
    SLIDE: 'SLIDE',
    COLLISION: 'COLLISION',
    GAME_OVER: 'GAME_OVER',
});

export class Player {
    constructor(scene, particles, audio) {
        this.scene = scene;
        this.particles = particles;
        this.audio = audio;

        this.group = new THREE.Group();
        this.rig = new THREE.Group();
        this.group.add(this.rig);

        // Physics & locomotion state
        this.lane = LANES.CENTER;
        this.targetX = LANES.POSITIONS[1];
        this.x = 0;
        this.y = 0;
        this.vy = 0;
        this.grounded = true;

        this.sliding = false;
        this.slideTimer = 0;
        this.fastFalling = false;
        this.landingTimer = 0;
        this.turnLean = 0;

        this.jumpBufferTimer = 0;
        this.slideBufferTimer = 0;

        this.runPhase = 0;
        this.lastStepHalf = -1;
        this.squashY = 1;
        this.squashXZ = 1;
        this.bankAngle = 0;

        this.invulnTimer = 0;
        this.crashed = false;
        this.crashTimer = 0;

        // Animation State Machine
        this.animState = ANIM_STATES.IDLE;
        this.jumpBlend = 0;
        this.slideBlend = 0;
        this.landBlend = 0;
        this.crashBlend = 0;

        // Secondary motion spring for cyber-jacket coattails
        this.coatAngle = 0;
        this.coatVel = 0;
        this.coatSway = 0;
        this.coatFlaps = [];

        // GLB skeleton & mixer state
        this.heroLoaded = false;
        this.glbLoadingFailed = false;
        this.heroRoot = null;
        this.mixer = null;
        this.actions = {};
        this.currentAction = null;
        this.bones = {};
        this.hipsBaseY = 0;

        // Fallback procedural character refs
        this.fallbackGroup = new THREE.Group();
        this.rig.add(this.fallbackGroup);

        this.geometries = [];
        this.materials = [];

        // Reusable math scratch objects (zero per-frame allocations)
        this._qWorldDelta = new THREE.Quaternion();
        this._qWorldBone = new THREE.Quaternion();
        this._qWorldParent = new THREE.Quaternion();
        this._qLocalTarget = new THREE.Quaternion();
        this._axisX = new THREE.Vector3(1, 0, 0);
        this._axisY = new THREE.Vector3(0, 1, 0);
        this._axisZ = new THREE.Vector3(0, 0, 1);

        this.#buildFallbackHero();
        this.#buildPowerUpAuras();
        this.#loadHeroGLB();

        this.scene.add(this.group);
    }

    #trackGeo(geo) {
        this.geometries.push(geo);
        return geo;
    }

    #trackMat(mat) {
        this.materials.push(mat);
        return mat;
    }

    async #loadHeroGLB() {
        const loader = new GLTFLoader();
        try {
            const [heroGltf, locGltf] = await Promise.all([
                loader.loadAsync('./assets/models/Michelle.glb'),
                loader.loadAsync('./assets/models/Soldier.glb'),
            ]);

            this.#setupGLBHero(heroGltf, locGltf);
            this.heroLoaded = true;
            this.fallbackGroup.visible = false;
        } catch (err) {
            this.glbLoadingFailed = true;
            console.warn('GLB character load failed; using procedural Cyberfunk protagonist fallback.', err);
        }
    }

    #setupGLBHero(heroGltf, locGltf) {
        const heroScene = heroGltf.scene;
        const heroWrapper = new THREE.Group();
        // Michelle faces +Z at rest; rotate PI so she faces -Z down the cyber highway
        heroWrapper.rotation.y = Math.PI;
        heroWrapper.scale.setScalar(1.06);
        heroWrapper.add(heroScene);

        // Tune PBR materials for realistic lighting + cyberfunk rim glow without washing out face/skin
        heroScene.traverse((obj) => {
            if (obj.isMesh || obj.isSkinnedMesh) {
                obj.castShadow = true;
                obj.receiveShadow = true;
                obj.frustumCulled = false;
                if (obj.material) {
                    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
                    for (const m of mats) {
                        m.roughness = Math.min(0.85, Math.max(0.38, m.roughness ?? 0.62));
                        m.metalness = Math.min(0.28, m.metalness ?? 0.12);
                        m.envMapIntensity = 1.0;
                    }
                }
            }
            if (obj.isBone) {
                this.bones[obj.name] = obj;
            }
        });

        // Build exact TPose-calibrated retargeted clips from Soldier -> Michelle
        const retargetedClips = this.#retargetMixamoClips(heroGltf, heroWrapper, locGltf);

        this.heroRoot = heroWrapper;
        this.rig.add(this.heroRoot);

        // Attach Cyberfunk streetwear LED gear & secondary-motion jacket coattails to her Mixamo bones
        this.#attachCyberfunkGear();

        if (this.bones.mixamorigHips) {
            this.hipsBaseY = this.bones.mixamorigHips.position.y;
        }

        // AnimationMixer setup
        this.mixer = new THREE.AnimationMixer(this.heroRoot);
        for (const clip of retargetedClips) {
            const action = this.mixer.clipAction(clip);
            this.actions[clip.name] = action;
        }

        const startAction =
            this.animState === ANIM_STATES.IDLE
                ? this.actions.Idle || this.actions.Run
                : this.actions.Run || this.actions.Idle;

        if (startAction) {
            startAction.reset().play();
            this.currentAction = startAction;
        }
    }

    /**
     * World-space TPose-calibrated skeletal retargeting from Soldier.glb -> Michelle.glb.
     * Eliminates bone-roll twists between Mixamo exports while keeping Hips centered.
     */
    #retargetMixamoClips(heroGltf, heroWrapper, locGltf) {
        const srcScene = locGltf.scene;
        const srcBones = {};
        srcScene.traverse((o) => {
            if (o.isBone) srcBones[o.name] = o;
        });

        // Save Michelle's original local bone transforms before TPose sampling (do NOT call skeleton.pose() as Character has 0.01 scale!)
        const savedTargetPose = [];
        if (this.bones.mixamorigHips) {
            this.bones.mixamorigHips.traverse((b) => {
                if (b.isBone) {
                    savedTargetPose.push({
                        bone: b,
                        pos: b.position.clone(),
                        quat: b.quaternion.clone(),
                        scale: b.scale.clone(),
                    });
                }
            });
        }

        // Save bind-pose Hips rest positions BEFORE TPose sampling
        const srcHipsRestZ = srcBones.mixamorigHips ? srcBones.mixamorigHips.position.z : 106.13;
        const dstHipsRestPos = this.bones.mixamorigHips
            ? this.bones.mixamorigHips.position.clone()
            : new THREE.Vector3(0, -0.52, -102.63);
        const hipScale = Math.abs(dstHipsRestPos.z / srcHipsRestZ) || 0.967;

        // Put both skeletons in TPose at world origin facing -Z
        const srcTPose = locGltf.animations.find((a) => a.name === 'TPose');
        const dstTPose = heroGltf.animations.find((a) => a.name === 'TPose');

        const srcMixer = new THREE.AnimationMixer(srcScene);
        const dstMixer = new THREE.AnimationMixer(heroWrapper);

        if (srcTPose) {
            srcMixer.clipAction(srcTPose).play();
            srcMixer.update(0);
        }
        if (dstTPose) {
            dstMixer.clipAction(dstTPose).play();
            dstMixer.update(0);
        }

        heroWrapper.updateMatrixWorld(true);
        srcScene.updateMatrixWorld(true);

        const getPureWorldQuat = (obj, out) => {
            const p = new THREE.Vector3();
            const s = new THREE.Vector3();
            obj.matrixWorld.decompose(p, out, s);
            return out;
        };

        // Order target bones top-down so parent matrices are always fresh during sampling
        const orderedTargetBones = [];
        if (this.bones.mixamorigHips) {
            this.bones.mixamorigHips.traverse((b) => {
                if (b.isBone && srcBones[b.name]) {
                    orderedTargetBones.push(b);
                }
            });
        }

        // Compute rest bone axis offset: offset = S_tpose^-1 * M_tpose
        const restOffsets = new Map();
        const qS0 = new THREE.Quaternion();
        const qM0 = new THREE.Quaternion();
        for (const dstBone of orderedTargetBones) {
            const srcBone = srcBones[dstBone.name];
            getPureWorldQuat(srcBone, qS0);
            getPureWorldQuat(dstBone, qM0);
            restOffsets.set(dstBone.name, qS0.clone().invert().multiply(qM0));
        }

        if (srcTPose) srcMixer.stopAllAction();
        if (dstTPose) dstMixer.stopAllAction();

        const targetClipNames = ['Idle', 'Run', 'Walk'];
        const convertedClips = [];
        const fps = 30;
        const qSrcWorld = new THREE.Quaternion();
        const qDstWorld = new THREE.Quaternion();
        const qParentWorld = new THREE.Quaternion();
        const qLocal = new THREE.Quaternion();

        for (const clipName of targetClipNames) {
            const srcClip = locGltf.animations.find((a) => a.name === clipName);
            if (!srcClip) continue;

            const numFrames = Math.max(2, Math.round(srcClip.duration * fps));
            const dt = srcClip.duration / numFrames;

            const action = srcMixer.clipAction(srcClip);
            action.reset().play();
            srcMixer.setTime(0);

            const times = new Float32Array(numFrames + 1);
            const boneQuats = new Map();
            for (const b of orderedTargetBones) {
                boneQuats.set(b.name, new Float32Array((numFrames + 1) * 4));
            }
            const hipPosValues = new Float32Array((numFrames + 1) * 3);

            for (let frame = 0; frame <= numFrames; frame++) {
                const t = Math.min(srcClip.duration, frame * dt);
                times[frame] = t;
                srcMixer.setTime(t);
                srcScene.updateMatrixWorld(true);

                // Sample top-down and apply directly onto Michelle during sampling so parents stay aligned
                for (const dstBone of orderedTargetBones) {
                    const srcBone = srcBones[dstBone.name];
                    const offset = restOffsets.get(dstBone.name);

                    getPureWorldQuat(srcBone, qSrcWorld);
                    qDstWorld.multiplyQuaternions(qSrcWorld, offset);

                    dstBone.parent.updateMatrixWorld(false);
                    getPureWorldQuat(dstBone.parent, qParentWorld);
                    qLocal.copy(qParentWorld).invert().multiply(qDstWorld);

                    dstBone.quaternion.copy(qLocal);
                    dstBone.updateMatrixWorld(false);

                    qLocal.toArray(boneQuats.get(dstBone.name), frame * 4);

                    if (dstBone.name === 'mixamorigHips') {
                        // Preserve Michelle's Hips X/Y rest coordinates; transfer Soldier's vertical height & bounce cleanly
                        const targetZ = -(srcBone.position.z * hipScale);
                        hipPosValues[frame * 3] = dstHipsRestPos.x;
                        hipPosValues[frame * 3 + 1] = dstHipsRestPos.y;
                        hipPosValues[frame * 3 + 2] = Math.min(-72, Math.max(-114, targetZ));
                    }
                }
            }

            action.stop();
            srcMixer.uncacheAction(srcClip);

            const tracks = [];
            if (this.bones.mixamorigHips) {
                tracks.push(
                    new THREE.VectorKeyframeTrack('mixamorigHips.position', times, hipPosValues)
                );
            }
            for (const b of orderedTargetBones) {
                tracks.push(
                    new THREE.QuaternionKeyframeTrack(
                        `${b.name}.quaternion`,
                        times,
                        boneQuats.get(b.name)
                    )
                );
            }

            convertedClips.push(new THREE.AnimationClip(clipName, srcClip.duration, tracks));
        }

        // Restore Michelle's bind/rest bone transforms cleanly without calling skeleton.pose()
        for (const entry of savedTargetPose) {
            entry.bone.position.copy(entry.pos);
            entry.bone.quaternion.copy(entry.quat);
            entry.bone.scale.copy(entry.scale);
        }
        heroWrapper.updateMatrixWorld(true);

        return convertedClips;
    }

    /**
     * Equips Michelle with Cyberfunk glowing visor, LED collar, spine power unit,
     * wrist cyber-cuffs, sneaker sole light rails, and articulated secondary-motion coattails.
     * Note: Michelle's skeleton bones are scaled by Character (0.01), so local units = centimeters.
     */
    #attachCyberfunkGear() {
        const cyanGlow = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: CYBERFUNK_PALETTE.CYAN,
                emissive: CYBERFUNK_PALETTE.CYAN,
                emissiveIntensity: 1.9,
                roughness: 0.15,
            })
        );
        const magentaGlow = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: CYBERFUNK_PALETTE.MAGENTA,
                emissive: CYBERFUNK_PALETTE.MAGENTA,
                emissiveIntensity: 1.8,
                roughness: 0.15,
            })
        );
        const visorGlass = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0x00f5ff,
                emissive: 0x00b4ff,
                emissiveIntensity: 1.4,
                transparent: true,
                opacity: 0.72,
                roughness: 0.08,
                metalness: 0.85,
            })
        );
        const techFabric = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: 0x111827,
                roughness: 0.55,
                metalness: 0.35,
                side: THREE.DoubleSide,
            })
        );

        // 1. Cyberfunk Holographic Visor Shades on Head
        if (this.bones.mixamorigHead) {
            const visorGroup = new THREE.Group();
            visorGroup.position.set(0, 10.2, 8.6);

            const lens = new THREE.Mesh(
                this.#trackGeo(new THREE.CylinderGeometry(8.2, 8.2, 3.2, 16, 1, true, -0.65, 1.3)),
                visorGlass
            );
            lens.position.set(0, 0, -4.5);
            visorGroup.add(lens);

            const browTrim = new THREE.Mesh(
                this.#trackGeo(new THREE.TorusGeometry(8.3, 0.35, 6, 18, 1.32)),
                cyanGlow
            );
            browTrim.rotation.x = Math.PI / 2;
            browTrim.rotation.z = Math.PI / 2 - 0.66;
            browTrim.position.set(0, 1.5, -4.5);
            visorGroup.add(browTrim);

            this.bones.mixamorigHead.add(visorGroup);
        }

        // 2. Glowing LED High-Collar & Spine Reactor Core on Spine2
        if (this.bones.mixamorigSpine2) {
            const collar = new THREE.Mesh(
                this.#trackGeo(new THREE.TorusGeometry(10.6, 0.75, 8, 24, Math.PI * 1.45)),
                cyanGlow
            );
            collar.rotation.x = Math.PI / 2 + 0.12;
            collar.rotation.z = -Math.PI * 0.22;
            collar.position.set(0, 10.2, -1.5);
            this.bones.mixamorigSpine2.add(collar);

            const spinePod = new THREE.Mesh(
                this.#trackGeo(new THREE.BoxGeometry(5.2, 14.0, 2.2)),
                techFabric
            );
            spinePod.position.set(0, 1.0, -10.8);
            this.bones.mixamorigSpine2.add(spinePod);

            const spineCore = new THREE.Mesh(
                this.#trackGeo(new THREE.BoxGeometry(1.6, 11.2, 0.9)),
                magentaGlow
            );
            spineCore.position.set(0, 1.0, -11.9);
            this.bones.mixamorigSpine2.add(spineCore);
        }

        // 3. Dynamic Secondary-Motion Cyber Jacket Coattails attached to Hips
        if (this.bones.mixamorigHips) {
            this.coatFlaps = [];
            for (const side of [-1, 1]) {
                const flapPivot = new THREE.Group();
                flapPivot.position.set(side * 6.8, -3.5, -10.2);

                const panel = new THREE.Mesh(
                    this.#trackGeo(new THREE.BoxGeometry(9.2, 30.0, 1.0)),
                    techFabric
                );
                panel.position.set(0, -15.0, 0);
                flapPivot.add(panel);

                const edgeTrim = new THREE.Mesh(
                    this.#trackGeo(new THREE.BoxGeometry(1.1, 29.0, 1.2)),
                    side < 0 ? cyanGlow : magentaGlow
                );
                edgeTrim.position.set(side * 4.1, -15.0, -0.2);
                flapPivot.add(edgeTrim);

                const hemTrim = new THREE.Mesh(
                    this.#trackGeo(new THREE.BoxGeometry(9.2, 1.2, 1.2)),
                    cyanGlow
                );
                hemTrim.position.set(0, -29.6, -0.2);
                flapPivot.add(hemTrim);

                this.bones.mixamorigHips.add(flapPivot);
                this.coatFlaps.push({ pivot: flapPivot, side });
            }
        }

        // 4. Cyber-Glove LED Wristbands on Forearms
        for (const [boneName, mat] of [
            ['mixamorigLeftForeArm', cyanGlow],
            ['mixamorigRightForeArm', magentaGlow],
        ]) {
            const bone = this.bones[boneName];
            if (!bone) continue;
            const cuff = new THREE.Mesh(
                this.#trackGeo(new THREE.TorusGeometry(4.2, 0.65, 8, 18)),
                mat
            );
            cuff.rotation.x = Math.PI / 2;
            cuff.position.set(0, 19.2, 0);
            bone.add(cuff);
        }

        // 5. Sleek Neon Underglow Sneaker Strips on Feet
        const soleGlow = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: CYBERFUNK_PALETTE.CYAN,
                emissive: CYBERFUNK_PALETTE.CYAN,
                emissiveIntensity: 1.05,
                roughness: 0.2,
            })
        );
        for (const boneName of ['mixamorigLeftToeBase', 'mixamorigRightToeBase']) {
            const bone = this.bones[boneName];
            if (!bone) continue;
            const strip = new THREE.Mesh(
                this.#trackGeo(new THREE.BoxGeometry(7.4, 9.5, 0.9)),
                soleGlow
            );
            strip.position.set(0, 1.2, -0.6);
            bone.add(strip);
        }
    }

    /**
     * Fallback articulated cyberfunk human mesh used while GLBs stream in (or if offline fallback occurs).
     */
    #buildFallbackHero() {
        const jacketMat = this.#trackMat(
            new THREE.MeshStandardMaterial({ color: 0x161930, roughness: 0.45, metalness: 0.45 })
        );
        const pantsMat = this.#trackMat(
            new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6, metalness: 0.2 })
        );
        const skinMat = this.#trackMat(
            new THREE.MeshStandardMaterial({ color: 0xd9a188, roughness: 0.55 })
        );
        const neonCyan = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: CYBERFUNK_PALETTE.CYAN,
                emissive: CYBERFUNK_PALETTE.CYAN,
                emissiveIntensity: 1.6,
            })
        );
        const neonPink = this.#trackMat(
            new THREE.MeshStandardMaterial({
                color: CYBERFUNK_PALETTE.MAGENTA,
                emissive: CYBERFUNK_PALETTE.MAGENTA,
                emissiveIntensity: 1.5,
            })
        );

        this.fbTorso = new THREE.Group();
        this.fbTorso.position.set(0, 0.96, 0);
        this.fallbackGroup.add(this.fbTorso);

        const jacket = new THREE.Mesh(this.#trackGeo(new THREE.CapsuleGeometry(0.24, 0.34, 6, 12)), jacketMat);
        jacket.position.y = 0.28;
        jacket.scale.set(1.18, 1.0, 0.72);
        jacket.castShadow = true;
        this.fbTorso.add(jacket);

        const spineNeon = new THREE.Mesh(this.#trackGeo(new THREE.BoxGeometry(0.08, 0.42, 0.06)), neonPink);
        spineNeon.position.set(0, 0.29, 0.18);
        this.fbTorso.add(spineNeon);

        const collar = new THREE.Mesh(this.#trackGeo(new THREE.TorusGeometry(0.16, 0.025, 8, 18)), neonCyan);
        collar.rotation.x = Math.PI / 2;
        collar.position.set(0, 0.55, 0);
        this.fbTorso.add(collar);

        this.fbHead = new THREE.Group();
        this.fbHead.position.set(0, 0.68, 0);
        this.fbTorso.add(this.fbHead);

        const headMesh = new THREE.Mesh(this.#trackGeo(new THREE.SphereGeometry(0.15, 16, 14)), skinMat);
        headMesh.position.y = 0.14;
        headMesh.castShadow = true;
        this.fbHead.add(headMesh);

        const visor = new THREE.Mesh(this.#trackGeo(new THREE.BoxGeometry(0.26, 0.065, 0.14)), neonCyan);
        visor.position.set(0, 0.16, -0.1);
        this.fbHead.add(visor);

        const limbGeo = this.#trackGeo(new THREE.CapsuleGeometry(0.065, 0.3, 4, 8));
        const legGeo = this.#trackGeo(new THREE.CapsuleGeometry(0.082, 0.36, 4, 8));

        const makeArm = (side) => {
            const p = new THREE.Group();
            p.position.set(side * 0.31, 0.48, 0);
            const m = new THREE.Mesh(limbGeo, jacketMat);
            m.position.y = -0.22;
            m.castShadow = true;
            p.add(m);
            const cuff = new THREE.Mesh(this.#trackGeo(new THREE.TorusGeometry(0.065, 0.014, 6, 12)), neonCyan);
            cuff.rotation.x = Math.PI / 2;
            cuff.position.y = -0.36;
            p.add(cuff);
            this.fbTorso.add(p);
            return p;
        };
        this.fbLeftArm = makeArm(-1);
        this.fbRightArm = makeArm(1);

        const makeLeg = (side) => {
            const p = new THREE.Group();
            p.position.set(side * 0.14, 0.92, 0);
            const m = new THREE.Mesh(legGeo, pantsMat);
            m.position.y = -0.4;
            m.castShadow = true;
            p.add(m);
            const sole = new THREE.Mesh(this.#trackGeo(new THREE.BoxGeometry(0.14, 0.05, 0.28)), neonCyan);
            sole.position.set(0, -0.88, -0.05);
            p.add(sole);
            this.fallbackGroup.add(p);
            return p;
        };
        this.fbLeftLeg = makeLeg(-1);
        this.fbRightLeg = makeLeg(1);
    }

    #buildPowerUpAuras() {
        // Contact shadow
        const shadowMat = this.#trackMat(
            new THREE.MeshBasicMaterial({
                color: 0x030712,
                transparent: true,
                opacity: 0.55,
                depthWrite: false,
            })
        );
        this.contactShadow = new THREE.Mesh(this.#trackGeo(new THREE.CircleGeometry(0.58, 20)), shadowMat);
        this.contactShadow.rotation.x = -Math.PI / 2;
        this.contactShadow.position.y = 0.03;
        this.group.add(this.contactShadow);

        // Shield sphere
        this.shieldAura = new THREE.Group();
        this.shieldAura.add(
            new THREE.Mesh(
                this.#trackGeo(new THREE.IcosahedronGeometry(1.22, 1)),
                this.#trackMat(
                    new THREE.MeshBasicMaterial({
                        color: 0x00f5ff,
                        wireframe: true,
                        transparent: true,
                        opacity: 0.45,
                    })
                )
            )
        );
        this.shieldAura.add(
            new THREE.Mesh(
                this.#trackGeo(new THREE.SphereGeometry(1.18, 18, 14)),
                this.#trackMat(
                    new THREE.MeshBasicMaterial({
                        color: 0x00f5ff,
                        transparent: true,
                        opacity: 0.12,
                        depthWrite: false,
                    })
                )
            )
        );
        this.shieldAura.position.set(0, 1.05, 0);
        this.shieldAura.visible = false;
        this.group.add(this.shieldAura);

        // Magnet ring
        this.magnetAura = new THREE.Mesh(
            this.#trackGeo(new THREE.TorusGeometry(0.88, 0.038, 8, 28)),
            this.#trackMat(
                new THREE.MeshBasicMaterial({
                    color: 0xff00a8,
                    transparent: true,
                    opacity: 0.85,
                })
            )
        );
        this.magnetAura.rotation.x = Math.PI / 2;
        this.magnetAura.position.set(0, 1.0, 0);
        this.magnetAura.visible = false;
        this.group.add(this.magnetAura);

        // Speed Boost twin plasma ribbons
        this.boostAura = new THREE.Group();
        const flameMat = this.#trackMat(
            new THREE.MeshBasicMaterial({
                color: 0xff7b00,
                transparent: true,
                opacity: 0.88,
            })
        );
        const flameGeo = this.#trackGeo(new THREE.ConeGeometry(0.11, 0.78, 10));
        for (const side of [-1, 1]) {
            const flame = new THREE.Mesh(flameGeo, flameMat);
            flame.rotation.x = Math.PI / 2;
            flame.position.set(side * 0.15, 1.18, 0.52);
            this.boostAura.add(flame);
        }
        this.boostAura.visible = false;
        this.rig.add(this.boostAura);

        // Coin multiplier halo
        this.multiplierAura = new THREE.Mesh(
            this.#trackGeo(new THREE.TorusGeometry(0.65, 0.032, 8, 24)),
            this.#trackMat(
                new THREE.MeshBasicMaterial({
                    color: 0xa855f7,
                    transparent: true,
                    opacity: 0.85,
                })
            )
        );
        this.multiplierAura.rotation.x = Math.PI / 2;
        this.multiplierAura.position.set(0, 2.08, 0);
        this.multiplierAura.visible = false;
        this.group.add(this.multiplierAura);
    }

    #crossFadeTo(clipName, duration = 0.18) {
        const next = this.actions[clipName];
        if (!next || next === this.currentAction) return;
        next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
        if (this.currentAction) {
            this.currentAction.crossFadeTo(next, duration, true);
        }
        this.currentAction = next;
    }

    /**
     * Rotates a Mixamo bone smoothly around a world-space axis regardless of bone rest-roll.
     */
    #rotateBoneWorld(bone, worldAxis, angle) {
        if (!bone || Math.abs(angle) < 0.0005) return;
        bone.updateMatrixWorld(false);
        bone.parent.getWorldQuaternion(this._qWorldParent);
        bone.getWorldQuaternion(this._qWorldBone);
        this._qWorldDelta.setFromAxisAngle(worldAxis, angle);
        this._qWorldBone.premultiply(this._qWorldDelta);
        this._qLocalTarget.copy(this._qWorldParent).invert().multiply(this._qWorldBone);
        bone.quaternion.copy(this._qLocalTarget);
        bone.updateMatrixWorld(false);
    }

    reset() {
        this.lane = LANES.CENTER;
        this.targetX = LANES.POSITIONS[1];
        this.x = 0;
        this.y = 0;
        this.vy = 0;
        this.grounded = true;
        this.sliding = false;
        this.slideTimer = 0;
        this.fastFalling = false;
        this.landingTimer = 0;
        this.turnLean = 0;
        this.jumpBufferTimer = 0;
        this.slideBufferTimer = 0;
        this.runPhase = 0;
        this.lastStepHalf = -1;
        this.squashY = 1;
        this.squashXZ = 1;
        this.bankAngle = 0;
        this.invulnTimer = 0;
        this.crashed = false;
        this.crashTimer = 0;

        this.animState = ANIM_STATES.IDLE;
        this.jumpBlend = 0;
        this.slideBlend = 0;
        this.landBlend = 0;
        this.crashBlend = 0;
        this.coatAngle = 0;
        this.coatVel = 0;

        this.rig.visible = true;
        this.rig.position.set(0, 0, 0);
        this.rig.rotation.set(0, 0, 0);
        this.rig.scale.set(1, 1, 1);
        this.group.position.set(0, 0, 0);

        this.shieldAura.visible = false;
        this.magnetAura.visible = false;
        this.boostAura.visible = false;
        this.multiplierAura.visible = false;

        if (this.heroLoaded) {
            this.#crossFadeTo('Idle', 0.12);
        }
    }

    moveLeft() {
        if (this.crashed) return false;
        if (this.lane > LANES.LEFT) {
            this.lane -= 1;
            this.targetX = LANES.POSITIONS[this.lane + 1];
            this.turnLean = -1;
            this.audio?.playLaneSwitch();
            return true;
        }
        return false;
    }

    moveRight() {
        if (this.crashed) return false;
        if (this.lane < LANES.RIGHT) {
            this.lane += 1;
            this.targetX = LANES.POSITIONS[this.lane + 1];
            this.turnLean = 1;
            this.audio?.playLaneSwitch();
            return true;
        }
        return false;
    }

    requestJump() {
        if (this.crashed) return;
        this.jumpBufferTimer = 0.13;
        this.slideBufferTimer = 0;
    }

    requestSlide() {
        if (this.crashed) return;
        if (!this.grounded) {
            this.fastFalling = true;
            this.slideBufferTimer = 0.22;
            return;
        }
        if (!this.sliding) {
            this.#startSlide();
        } else {
            this.slideBufferTimer = 0.12;
        }
    }

    #executeJump() {
        this.grounded = false;
        this.sliding = false;
        this.slideTimer = 0;
        this.landingTimer = 0;
        this.fastFalling = false;
        this.vy = PLAYER_CONFIG.JUMP_VELOCITY;
        this.squashY = 1.14;
        this.squashXZ = 0.9;
        this.animState = ANIM_STATES.JUMP;
        this.audio?.playJump();
        this.particles?.emitBurst(this.x, 0.18, 0, CYBERFUNK_PALETTE.CYAN, 10, {
            speed: 3.6,
            upward: 2.4,
            life: 0.34,
            scale: 0.78,
        });
    }

    #startSlide() {
        this.sliding = true;
        this.slideTimer = PLAYER_CONFIG.SLIDE_DURATION;
        this.squashY = 0.88;
        this.squashXZ = 1.1;
        this.animState = ANIM_STATES.SLIDE;
        this.audio?.playSlide();
    }

    triggerShieldInvuln() {
        this.invulnTimer = PLAYER_CONFIG.INVULN_AFTER_SHIELD;
    }

    triggerCrash() {
        this.crashed = true;
        this.crashTimer = 0;
        this.sliding = false;
        this.animState = ANIM_STATES.COLLISION;
        this.shieldAura.visible = false;
        this.magnetAura.visible = false;
        this.boostAura.visible = false;
        this.multiplierAura.visible = false;
    }

    updateMenuIdle(dt) {
        this.animState = ANIM_STATES.IDLE;
        this.x += (0 - this.x) * (1 - Math.exp(-8 * dt));
        this.y = 0;
        this.rig.position.set(0, 0, 0);
        this.rig.rotation.set(0, 0, 0);
        this.rig.scale.set(1, 1, 1);
        this.group.position.set(this.x, 0, 0);
        this.contactShadow.scale.setScalar(1);

        if (this.heroLoaded && this.mixer) {
            this.#crossFadeTo('Idle', 0.25);
            this.mixer.update(dt);
            // Subtle head glance & jacket sway while waiting in rain
            const sway = Math.sin(performance.now() * 0.0022) * 0.08;
            this.#rotateBoneWorld(this.bones.mixamorigHead, this._axisY, sway * 1.4);
            this.#updateSecondaryCoattails(dt, 0, sway);
        } else {
            this.#updateFallbackIdle(dt);
        }
    }

    updateCountdownPrep(dt, speed) {
        // Ready jog / sprint stance during 3-2-1-GO!
        this.x += (0 - this.x) * (1 - Math.exp(-8 * dt));
        this.y = 0;
        this.group.position.set(this.x, 0, 0);
        if (this.heroLoaded && this.mixer) {
            this.#crossFadeTo('Run', 0.2);
            if (this.actions.Run) this.actions.Run.timeScale = 0.85;
            this.mixer.update(dt);
            this.#updateSecondaryCoattails(dt, speed * 0.5, 0);
        } else {
            this.runPhase += dt * speed * 0.45;
            this.#updateFallbackRun(this.runPhase, 0);
        }
    }

    update(dt, worldSpeed, activePowerUps) {
        if (this.crashed) {
            this.crashTimer += dt;
            this.crashBlend = Math.min(1, this.crashTimer * 3.4);
            if (this.crashTimer > 0.25) {
                this.animState = ANIM_STATES.GAME_OVER;
            }
            if (this.heroLoaded && this.mixer) {
                if (this.actions.Run) this.actions.Run.timeScale = Math.max(0.05, 1 - this.crashBlend);
                this.mixer.update(dt);
                this.#applyCrashPose(this.crashBlend);
                this.#updateSecondaryCoattails(dt, 0, 0);
            } else {
                const tumble = this.crashBlend;
                this.rig.position.y = Math.max(0.25, Math.sin(tumble * Math.PI) * 0.75);
                this.rig.rotation.x = -tumble * 1.45;
            }
            this.group.position.set(this.x, 0, 0);
            return;
        }

        // Input buffers
        if (this.jumpBufferTimer > 0) {
            this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
            if (this.grounded) {
                this.jumpBufferTimer = 0;
                this.#executeJump();
            }
        }
        if (this.slideBufferTimer > 0) {
            this.slideBufferTimer = Math.max(0, this.slideBufferTimer - dt);
            if (this.grounded && !this.sliding) {
                this.slideBufferTimer = 0;
                this.#startSlide();
            }
        }

        // Smooth lane X interpolation & banking
        const prevX = this.x;
        const factor = 1 - Math.exp(-PLAYER_CONFIG.LANE_SWITCH_SPEED * dt);
        this.x += (this.targetX - this.x) * factor;
        const lateralVel = (this.x - prevX) / Math.max(dt, 0.0001);
        const targetBank = THREE.MathUtils.clamp(-lateralVel * 0.024, -0.26, 0.26);
        this.bankAngle += (targetBank - this.bankAngle) * (1 - Math.exp(-15 * dt));
        this.turnLean *= Math.exp(-10 * dt);

        // Vertical jump physics
        if (!this.grounded) {
            const g = this.fastFalling ? PLAYER_CONFIG.FAST_FALL_GRAVITY : PLAYER_CONFIG.GRAVITY;
            this.vy += g * dt;
            this.y += this.vy * dt;

            if (this.y <= 0) {
                this.y = 0;
                this.vy = 0;
                this.grounded = true;
                this.fastFalling = false;
                this.squashY = 0.86;
                this.squashXZ = 1.12;
                this.landingTimer = 0.18;

                if (this.slideBufferTimer > 0) {
                    this.slideBufferTimer = 0;
                    this.#startSlide();
                } else {
                    this.animState = ANIM_STATES.LANDING;
                    this.audio?.playLanding?.();
                    this.particles?.emitLandingDust(this.x, 0, worldSpeed);
                }
            }
        }

        if (this.landingTimer > 0) {
            this.landingTimer = Math.max(0, this.landingTimer - dt);
        }

        // Slide timer
        if (this.sliding) {
            this.slideTimer -= dt;
            if (Math.random() < 0.8) {
                this.particles?.emitTrail(this.x, 0.08, 0.3, CYBERFUNK_PALETTE.CYAN, 1, worldSpeed, 2.8);
            }
            if (this.slideTimer <= 0) {
                this.sliding = false;
                this.slideTimer = 0;
            }
        }

        // Invulnerability blink after shield break
        if (this.invulnTimer > 0) {
            this.invulnTimer = Math.max(0, this.invulnTimer - dt);
            this.rig.visible = Math.floor(this.invulnTimer * 18) % 2 === 0;
        } else {
            this.rig.visible = true;
        }

        // Determine current Animation State Machine state
        const hasBoost = (activePowerUps[POWERUP_TYPES.SPEED_BOOST] || 0) > 0;
        if (!this.grounded) {
            this.animState = ANIM_STATES.JUMP;
        } else if (this.sliding) {
            this.animState = ANIM_STATES.SLIDE;
        } else if (this.landingTimer > 0) {
            this.animState = ANIM_STATES.LANDING;
        } else if (worldSpeed > 31 || hasBoost) {
            this.animState = ANIM_STATES.SPRINT;
        } else {
            this.animState = ANIM_STATES.RUN;
        }

        // Footstep rhythm synced to worldSpeed while grounded & not sliding
        if (this.grounded && !this.sliding) {
            this.runPhase += dt * worldSpeed * PLAYER_CONFIG.RUN_CYCLE_SPEED;
            const halfStep = Math.floor(this.runPhase / Math.PI);
            if (halfStep !== this.lastStepHalf) {
                this.lastStepHalf = halfStep;
                this.audio?.playFootstep();
            }
        }

        // Smooth animation blend weights
        const bSpeed = 1 - Math.exp(-16 * dt);
        this.jumpBlend += ((this.animState === ANIM_STATES.JUMP ? 1 : 0) - this.jumpBlend) * bSpeed;
        this.slideBlend += ((this.animState === ANIM_STATES.SLIDE ? 1 : 0) - this.slideBlend) * bSpeed;
        this.landBlend += ((this.animState === ANIM_STATES.LANDING ? 1 : 0) - this.landBlend) * bSpeed;

        // Squash & stretch recovery
        const squashLerp = 1 - Math.exp(-14 * dt);
        this.squashY += (1 - this.squashY) * squashLerp;
        this.squashXZ += (1 - this.squashXZ) * squashLerp;
        this.rig.scale.set(this.squashXZ, this.squashY, this.squashXZ);

        if (this.heroLoaded && this.mixer) {
            this.#updateGLBAnimations(dt, worldSpeed, hasBoost);
        } else {
            this.#updateFallbackPose(dt, worldSpeed);
        }

        this.group.position.set(this.x, this.y, 0);

        const heightRatio = THREE.MathUtils.clamp(1 - this.y / 4.2, 0.35, 1.0);
        this.contactShadow.position.y = -this.y + 0.03;
        this.contactShadow.scale.setScalar(heightRatio);
        this.contactShadow.material.opacity = 0.52 * heightRatio;

        this.#updatePowerUpAuras(dt, activePowerUps, worldSpeed);
    }

    #updateGLBAnimations(dt, worldSpeed, hasBoost) {
        this.#crossFadeTo('Run', 0.16);
        if (this.actions.Run) {
            const speedNorm = THREE.MathUtils.clamp(worldSpeed / 22, 0.9, 1.65);
            const targetScale = this.sliding ? 0.25 : !this.grounded ? 0.38 : speedNorm * (hasBoost ? 1.12 : 1.0);
            this.actions.Run.timeScale = targetScale;
        }
        this.mixer.update(dt);

        // Apply root lateral bank & slide drop cleanly
        this.rig.rotation.set(0, 0, this.bankAngle * (1 - this.slideBlend * 0.4));
        const slideOffsetY = -0.56 * this.slideBlend - 0.1 * this.landBlend;
        this.rig.position.set(0, slideOffsetY, 0);

        // Layered bone-level Turn / Sprint Lean / Jump / Landing / Slide poses
        const sprintLean = THREE.MathUtils.clamp((worldSpeed - 22) * 0.006, 0, 0.14);
        const turnYaw = THREE.MathUtils.clamp(this.bankAngle * -1.15, -0.35, 0.35);

        if (this.bones.mixamorigSpine1) {
            this.#rotateBoneWorld(this.bones.mixamorigSpine1, this._axisY, turnYaw);
            this.#rotateBoneWorld(this.bones.mixamorigSpine1, this._axisX, -sprintLean);
        }
        if (this.bones.mixamorigHead) {
            this.#rotateBoneWorld(this.bones.mixamorigHead, this._axisY, turnYaw * 0.65);
        }

        // Jump pose bone layering
        if (this.jumpBlend > 0.01) {
            const j = this.jumpBlend;
            const rise = THREE.MathUtils.clamp(this.vy * 0.025, -0.2, 0.22);
            this.#rotateBoneWorld(this.bones.mixamorigSpine, this._axisX, rise * j);
            this.#rotateBoneWorld(this.bones.mixamorigLeftUpLeg, this._axisX, 0.78 * j);
            this.#rotateBoneWorld(this.bones.mixamorigLeftLeg, this._axisX, -1.12 * j);
            this.#rotateBoneWorld(this.bones.mixamorigRightUpLeg, this._axisX, -0.28 * j);
            this.#rotateBoneWorld(this.bones.mixamorigRightLeg, this._axisX, -0.52 * j);
            this.#rotateBoneWorld(this.bones.mixamorigLeftArm, this._axisZ, -0.55 * j);
            this.#rotateBoneWorld(this.bones.mixamorigRightArm, this._axisZ, 0.55 * j);
        }

        // Landing compression cushion
        if (this.landBlend > 0.01) {
            const l = this.landBlend;
            this.#rotateBoneWorld(this.bones.mixamorigSpine1, this._axisX, -0.28 * l);
            this.#rotateBoneWorld(this.bones.mixamorigLeftUpLeg, this._axisX, 0.48 * l);
            this.#rotateBoneWorld(this.bones.mixamorigLeftLeg, this._axisX, -0.78 * l);
            this.#rotateBoneWorld(this.bones.mixamorigRightUpLeg, this._axisX, 0.48 * l);
            this.#rotateBoneWorld(this.bones.mixamorigRightLeg, this._axisX, -0.78 * l);
        }

        // Slide pose bone layering
        if (this.slideBlend > 0.01) {
            const s = this.slideBlend;
            this.#rotateBoneWorld(this.bones.mixamorigHips, this._axisX, 0.65 * s);
            this.#rotateBoneWorld(this.bones.mixamorigSpine1, this._axisX, 0.35 * s);
            this.#rotateBoneWorld(this.bones.mixamorigHead, this._axisX, -0.55 * s);
            this.#rotateBoneWorld(this.bones.mixamorigRightUpLeg, this._axisX, 0.92 * s);
            this.#rotateBoneWorld(this.bones.mixamorigRightLeg, this._axisX, 0.25 * s);
            this.#rotateBoneWorld(this.bones.mixamorigLeftUpLeg, this._axisX, 0.15 * s);
            this.#rotateBoneWorld(this.bones.mixamorigLeftLeg, this._axisX, -1.25 * s);
            this.#rotateBoneWorld(this.bones.mixamorigLeftArm, this._axisZ, -0.7 * s);
            this.#rotateBoneWorld(this.bones.mixamorigRightArm, this._axisZ, 0.7 * s);
        }

        this.#updateSecondaryCoattails(dt, worldSpeed, this.bankAngle);
    }

    #applyCrashPose(blend) {
        this.rig.position.set(0, Math.sin(blend * Math.PI) * 0.42 - blend * 0.48, blend * 0.65);
        this.rig.rotation.set(-blend * 1.15, 0, blend * 0.42);
        this.#rotateBoneWorld(this.bones.mixamorigSpine1, this._axisX, 0.45 * blend);
        this.#rotateBoneWorld(this.bones.mixamorigLeftArm, this._axisZ, -0.8 * blend);
        this.#rotateBoneWorld(this.bones.mixamorigRightArm, this._axisZ, 0.8 * blend);
    }

    #updateSecondaryCoattails(dt, worldSpeed, bankAngle) {
        if (!this.coatFlaps.length) return;
        const speedLift = THREE.MathUtils.clamp(worldSpeed * 0.015, 0.04, 0.68);
        const vyLift = THREE.MathUtils.clamp(-this.vy * 0.035, -0.35, 0.45);
        const targetAngle = speedLift + vyLift + Math.sin(this.runPhase * 2) * 0.09;

        const stiffness = 62;
        const damping = 9.5;
        const accel = (targetAngle - this.coatAngle) * stiffness - this.coatVel * damping;
        this.coatVel += accel * dt;
        this.coatAngle = THREE.MathUtils.clamp(this.coatAngle + this.coatVel * dt, -0.25, 1.05);
        this.coatSway += (bankAngle * 0.85 - this.coatSway) * (1 - Math.exp(-10 * dt));

        for (const flap of this.coatFlaps) {
            // In Mixamo Hips local space, rotating around X lifts the coat back behind the runner
            flap.pivot.rotation.x = -this.coatAngle;
            flap.pivot.rotation.z = flap.side * 0.08 + this.coatSway;
        }
    }

    #updateFallbackIdle(dt) {
        const breathe = Math.sin(performance.now() * 0.003) * 0.03;
        this.fbTorso.position.y = 0.96 + breathe;
        this.fbLeftArm.rotation.x = 0.05;
        this.fbRightArm.rotation.x = -0.05;
        this.fbLeftLeg.rotation.x = 0;
        this.fbRightLeg.rotation.x = 0;
        this.rig.rotation.set(0, 0, 0);
        void dt;
    }

    #updateFallbackRun(phase, bank) {
        const swing = Math.sin(phase) * 0.88;
        this.rig.position.set(0, Math.abs(Math.sin(phase)) * 0.09, 0);
        this.rig.rotation.set(0, 0, bank);
        this.fbTorso.rotation.x = -0.14;
        this.fbLeftLeg.rotation.x = swing;
        this.fbRightLeg.rotation.x = -swing;
        this.fbLeftArm.rotation.x = -swing * 0.85;
        this.fbRightArm.rotation.x = swing * 0.85;
    }

    #updateFallbackPose(dt, worldSpeed) {
        if (this.sliding) {
            this.rig.position.y = -0.5;
            this.fbTorso.rotation.x = 0.9;
            this.fbRightLeg.rotation.x = -1.2;
            this.fbLeftLeg.rotation.x = 0.3;
        } else if (!this.grounded) {
            this.rig.position.y = 0;
            this.fbTorso.rotation.x = -0.1;
            this.fbLeftLeg.rotation.x = -0.6;
            this.fbRightLeg.rotation.x = 0.35;
        } else {
            this.#updateFallbackRun(this.runPhase, this.bankAngle);
        }
        void dt;
        void worldSpeed;
    }

    #updatePowerUpAuras(dt, activePowerUps, worldSpeed) {
        const hasShield = (activePowerUps[POWERUP_TYPES.SHIELD] || 0) > 0;
        const hasMagnet = (activePowerUps[POWERUP_TYPES.MAGNET] || 0) > 0;
        const hasBoost = (activePowerUps[POWERUP_TYPES.SPEED_BOOST] || 0) > 0;
        const hasMult = (activePowerUps[POWERUP_TYPES.COIN_MULTIPLIER] || 0) > 0;

        this.shieldAura.visible = hasShield;
        if (hasShield) {
            this.shieldAura.rotation.y += dt * 1.9;
            this.shieldAura.rotation.x += dt * 0.95;
            const pulse = 1 + Math.sin(performance.now() * 0.008) * 0.04;
            this.shieldAura.scale.setScalar(pulse);
        }

        this.magnetAura.visible = hasMagnet;
        if (hasMagnet) {
            this.magnetAura.rotation.z += dt * 4.2;
            const pulse = 1 + Math.sin(performance.now() * 0.01) * 0.08;
            this.magnetAura.scale.setScalar(pulse);
        }

        this.boostAura.visible = hasBoost;
        if (hasBoost) {
            this.boostAura.scale.set(1, 1, 0.8 + Math.random() * 0.45);
            if (Math.random() < 0.85) {
                this.particles?.emitTrail(this.x, this.y + 1.05, 0.35, CYBERFUNK_PALETTE.ORANGE, 1, worldSpeed, 3.0);
            }
        }

        this.multiplierAura.visible = hasMult;
        if (hasMult) {
            this.multiplierAura.rotation.z -= dt * 3.5;
            this.multiplierAura.position.y = this.sliding ? 1.2 : 2.1;
        }
    }

    getHitbox() {
        const height = this.sliding ? PLAYER_CONFIG.SLIDE_HEIGHT : PLAYER_CONFIG.STAND_HEIGHT;
        return {
            minX: this.x - PLAYER_CONFIG.HITBOX_HALF_WIDTH,
            maxX: this.x + PLAYER_CONFIG.HITBOX_HALF_WIDTH,
            minY: this.y,
            maxY: this.y + height,
            minZ: -PLAYER_CONFIG.HITBOX_HALF_DEPTH,
            maxZ: PLAYER_CONFIG.HITBOX_HALF_DEPTH,
        };
    }

    dispose() {
        if (this.mixer) {
            this.mixer.stopAllAction();
            this.mixer = null;
        }
        this.scene.remove(this.group);
        for (const g of this.geometries) g.dispose();
        for (const m of this.materials) m.dispose();
        this.geometries.length = 0;
        this.materials.length = 0;
    }
}
