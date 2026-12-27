/**
 * Cyberfunk Procedural Audio Engine for TRACKRUNNER.
 * Synthesizes synthwave music, rainy city ambience, drone & hovercar cues,
 * character-nuanced jump sounds, landing splashes, unlock/upgrade/mission fanfares,
 * and UI feedback natively via Web Audio API.
 */

export class AudioManager {
    constructor(settings) {
        this.ctx = null;
        this.masterGain = null;
        this.musicGain = null;
        this.sfxGain = null;
        this.ambienceGain = null;
        this.noiseBuffer = null;

        this.ambienceSource = null;
        this.ambienceDrone = null;
        this.ambienceStarted = false;

        this.settings = { ...settings };
        this.musicPlaying = false;
        this.musicPaused = false;
        this.bgmTimerId = null;
        this.bgmStep = 0;
        this.nextNoteTime = 0;
        this.tempoMultiplier = 1.0;

        this.coinStreak = 0;
        this.lastCoinTime = 0;
    }

    init() {
        if (this.ctx) {
            if (this.ctx.state === 'suspended') {
                this.ctx.resume().catch(() => {});
            }
            return true;
        }

        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return false;

        try {
            this.ctx = new AudioCtx();
            this.masterGain = this.ctx.createGain();
            this.musicGain = this.ctx.createGain();
            this.sfxGain = this.ctx.createGain();
            this.ambienceGain = this.ctx.createGain();

            this.musicGain.connect(this.masterGain);
            this.sfxGain.connect(this.masterGain);
            this.ambienceGain.connect(this.masterGain);
            this.masterGain.connect(this.ctx.destination);

            this.noiseBuffer = this.#createNoiseBuffer(2.0);
            this.applySettings(this.settings);
            this.#startAmbience();
            return true;
        } catch {
            return false;
        }
    }

    #createNoiseBuffer(seconds) {
        const length = Math.floor(this.ctx.sampleRate * seconds);
        const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        let b0 = 0;
        let b1 = 0;
        let b2 = 0;
        for (let i = 0; i < length; i++) {
            const white = Math.random() * 2 - 1;
            b0 = 0.997 * b0 + white * 0.029;
            b1 = 0.985 * b1 + white * 0.032;
            b2 = 0.95 * b2 + white * 0.048;
            data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 1.4));
        }
        return buffer;
    }

    #startAmbience() {
        if (this.ambienceStarted || !this.ctx || !this.noiseBuffer) return;
        this.ambienceStarted = true;

        const rain = this.ctx.createBufferSource();
        rain.buffer = this.noiseBuffer;
        rain.loop = true;

        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1450;
        bp.Q.value = 0.55;

        const rainGain = this.ctx.createGain();
        rainGain.gain.value = 0.45;

        rain.connect(bp);
        bp.connect(rainGain);
        rainGain.connect(this.ambienceGain);
        rain.start();
        this.ambienceSource = rain;

        const drone = this.ctx.createOscillator();
        const droneLp = this.ctx.createBiquadFilter();
        const droneGain = this.ctx.createGain();
        drone.type = 'sawtooth';
        drone.frequency.value = 36.71;
        droneLp.type = 'lowpass';
        droneLp.frequency.value = 118;
        droneGain.gain.value = 0.12;

        drone.connect(droneLp);
        droneLp.connect(droneGain);
        droneGain.connect(this.ambienceGain);
        drone.start();
        this.ambienceDrone = drone;
    }

    applySettings(settings) {
        this.settings = { ...this.settings, ...settings };
        if (!this.ctx) return;

        const now = this.ctx.currentTime;
        const masterTarget = this.settings.muted ? 0.0 : 1.0;
        const musicTarget =
            this.settings.musicEnabled && !this.settings.muted
                ? this.settings.musicVolume * (this.musicPaused ? 0.14 : 0.34)
                : 0.0;
        const sfxTarget =
            this.settings.sfxEnabled && !this.settings.muted ? this.settings.sfxVolume : 0.0;
        const ambTarget =
            this.settings.ambienceEnabled && !this.settings.muted
                ? Math.max(0.08, this.settings.musicVolume * 0.22)
                : 0.0;

        this.masterGain.gain.setTargetAtTime(masterTarget, now, 0.025);
        this.musicGain.gain.setTargetAtTime(musicTarget, now, 0.04);
        this.sfxGain.gain.setTargetAtTime(sfxTarget, now, 0.025);
        this.ambienceGain.gain.setTargetAtTime(ambTarget, now, 0.06);
    }

    setMusicTempoScale(scale) {
        this.tempoMultiplier = Math.max(0.95, Math.min(1.26, scale));
    }

    startMusic() {
        if (!this.init()) return;
        this.musicPaused = false;
        this.applySettings(this.settings);

        if (this.musicPlaying) return;
        this.musicPlaying = true;
        this.bgmStep = 0;
        this.nextNoteTime = this.ctx.currentTime + 0.05;
        this.#scheduleMusicLoop();
    }

    pauseMusic() {
        this.musicPaused = true;
        this.applySettings(this.settings);
    }

    resumeMusic() {
        if (!this.ctx) return;
        if (this.ctx.state === 'suspended') {
            this.ctx.resume().catch(() => {});
        }
        this.musicPaused = false;
        this.applySettings(this.settings);
        if (!this.musicPlaying) {
            this.startMusic();
        }
    }

    stopMusic() {
        this.musicPlaying = false;
        this.musicPaused = false;
        if (this.bgmTimerId !== null) {
            window.clearTimeout(this.bgmTimerId);
            this.bgmTimerId = null;
        }
    }

    #scheduleMusicLoop() {
        if (!this.musicPlaying || !this.ctx) return;

        const lookahead = 0.14;
        while (this.nextNoteTime < this.ctx.currentTime + lookahead) {
            if (!this.musicPaused && this.settings.musicEnabled && !this.settings.muted) {
                this.#scheduleBgmStep(this.bgmStep, this.nextNoteTime);
            }
            const baseBpm = 124 * this.tempoMultiplier;
            const sixteenth = 60 / baseBpm / 4;
            this.nextNoteTime += sixteenth;
            this.bgmStep = (this.bgmStep + 1) % 32;
        }

        this.bgmTimerId = window.setTimeout(() => this.#scheduleMusicLoop(), 45);
    }

    #scheduleBgmStep(step, time) {
        const bassRoots = [
            73.42, 73.42, 73.42, 73.42, 73.42, 73.42, 73.42, 73.42,
            58.27, 58.27, 58.27, 58.27, 58.27, 58.27, 58.27, 58.27,
            65.41, 65.41, 65.41, 65.41, 65.41, 65.41, 65.41, 65.41,
            55.0, 55.0, 55.0, 55.0, 55.0, 55.0, 55.0, 55.0,
        ];
        const arpNotes = [
            293.66, 349.23, 440.0, 587.33, 440.0, 349.23, 293.66, 440.0,
            233.08, 293.66, 349.23, 466.16, 349.23, 293.66, 233.08, 349.23,
            261.63, 329.63, 392.0, 523.25, 392.0, 329.63, 261.63, 392.0,
            220.0, 261.63, 329.63, 440.0, 329.63, 261.63, 220.0, 329.63,
        ];

        if (step % 2 === 0) {
            const osc = this.ctx.createOscillator();
            const filter = this.ctx.createBiquadFilter();
            const gain = this.ctx.createGain();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(bassRoots[step], time);

            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(step % 4 === 2 ? 640 : 420, time);
            filter.frequency.exponentialRampToValueAtTime(140, time + 0.16);

            gain.gain.setValueAtTime(0.001, time);
            gain.gain.linearRampToValueAtTime(step % 4 === 0 ? 0.12 : 0.24, time + 0.018);
            gain.gain.exponentialRampToValueAtTime(0.001, time + 0.18);

            osc.connect(filter);
            filter.connect(gain);
            gain.connect(this.musicGain);
            osc.start(time);
            osc.stop(time + 0.2);
        }

        const arp = this.ctx.createOscillator();
        const arpFilter = this.ctx.createBiquadFilter();
        const arpGain = this.ctx.createGain();
        arp.type = 'triangle';
        arp.frequency.setValueAtTime(arpNotes[step], time);
        arpFilter.type = 'lowpass';
        arpFilter.frequency.setValueAtTime(2400, time);
        arpGain.gain.setValueAtTime(0.001, time);
        arpGain.gain.linearRampToValueAtTime(step % 4 === 0 ? 0.12 : 0.075, time + 0.01);
        arpGain.gain.exponentialRampToValueAtTime(0.001, time + 0.12);
        arp.connect(arpFilter);
        arpFilter.connect(arpGain);
        arpGain.connect(this.musicGain);
        arp.start(time);
        arp.stop(time + 0.13);

        if (step % 8 === 0) {
            const pad = this.ctx.createOscillator();
            const padGain = this.ctx.createGain();
            pad.type = 'sine';
            pad.frequency.setValueAtTime(bassRoots[step] * 2, time);
            padGain.gain.setValueAtTime(0.001, time);
            padGain.gain.linearRampToValueAtTime(0.11, time + 0.12);
            padGain.gain.exponentialRampToValueAtTime(0.001, time + 0.9);
            pad.connect(padGain);
            padGain.connect(this.musicGain);
            pad.start(time);
            pad.stop(time + 0.95);
        }

        if (step % 4 === 0) {
            const kick = this.ctx.createOscillator();
            const kickGain = this.ctx.createGain();
            kick.type = 'sine';
            kick.frequency.setValueAtTime(135, time);
            kick.frequency.exponentialRampToValueAtTime(36, time + 0.12);
            kickGain.gain.setValueAtTime(0.32, time);
            kickGain.gain.exponentialRampToValueAtTime(0.001, time + 0.14);
            kick.connect(kickGain);
            kickGain.connect(this.musicGain);
            kick.start(time);
            kick.stop(time + 0.15);
        }

        if (step % 8 === 4 && this.noiseBuffer) {
            const snare = this.ctx.createBufferSource();
            snare.buffer = this.noiseBuffer;
            const bp = this.ctx.createBiquadFilter();
            bp.type = 'bandpass';
            bp.frequency.setValueAtTime(1850, time);
            const sGain = this.ctx.createGain();
            sGain.gain.setValueAtTime(0.12, time);
            sGain.gain.exponentialRampToValueAtTime(0.001, time + 0.13);
            snare.connect(bp);
            bp.connect(sGain);
            sGain.connect(this.musicGain);
            snare.start(time);
            snare.stop(time + 0.15);
        }

        if (step % 4 === 2 && this.noiseBuffer) {
            const hat = this.ctx.createBufferSource();
            hat.buffer = this.noiseBuffer;
            const hp = this.ctx.createBiquadFilter();
            hp.type = 'highpass';
            hp.frequency.setValueAtTime(6800, time);
            const hatGain = this.ctx.createGain();
            hatGain.gain.setValueAtTime(0.055, time);
            hatGain.gain.exponentialRampToValueAtTime(0.001, time + 0.045);
            hat.connect(hp);
            hp.connect(hatGain);
            hatGain.connect(this.musicGain);
            hat.start(time);
            hat.stop(time + 0.05);
        }
    }

    #canPlaySfx() {
        return this.init() && this.settings.sfxEnabled && !this.settings.muted && this.ctx.state === 'running';
    }

    playButtonHover() {
        if (!this.#canPlaySfx()) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(720, now);
        osc.frequency.exponentialRampToValueAtTime(920, now + 0.032);
        gain.gain.setValueAtTime(0.06, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + 0.045);
    }

    playButtonClick() {
        if (!this.#canPlaySfx()) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(560, now);
        osc.frequency.exponentialRampToValueAtTime(1120, now + 0.065);
        gain.gain.setValueAtTime(0.18, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + 0.095);
    }

    playErrorBuzz() {
        if (!this.#canPlaySfx()) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(175, now);
        osc.frequency.setValueAtTime(135, now + 0.08);
        gain.gain.setValueAtTime(0.16, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + 0.2);
    }

    playUnlock() {
        if (!this.#canPlaySfx()) return;
        const now = this.ctx.currentTime;
        const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
        notes.forEach((f, idx) => {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'triangle';
            const t = now + idx * 0.065;
            osc.frequency.setValueAtTime(f, t);
            gain.gain.setValueAtTime(0.2, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
            osc.connect(gain);
            gain.connect(this.sfxGain);
            osc.start(t);
            osc.stop(t + 0.4);
        });
    }

    playUpgrade() {
        if (!this.#canPlaySfx()) return;
        const now = this.ctx.currentTime;
        [440, 659.25, 987.77].forEach((f, idx) => {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sine';
            const t = now + idx * 0.045;
            osc.frequency.setValueAtTime(f, t);
            gain.gain.setValueAtTime(0.2, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
            osc.connect(gain);
            gain.connect(this.sfxGain);
            osc.start(t);
            osc.stop(t + 0.24);
        });
    }

    playMissionClaim() {
        if (!this.#canPlaySfx()) return;
        const now = this.ctx.currentTime;
        [587.33, 880, 1174.66, 1567.98].forEach((f, idx) => {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sine';
            const t = now + idx * 0.05;
            osc.frequency.setValueAtTime(f, t);
            gain.gain.setValueAtTime(0.18, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
            osc.connect(gain);
            gain.connect(this.sfxGain);
            osc.start(t);
            osc.stop(t + 0.28);
        });
    }

    playDroneHum() {
        if (!this.#canPlaySfx()) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.linearRampToValueAtTime(340, now + 0.14);
        osc.frequency.linearRampToValueAtTime(190, now + 0.34);

        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 900;

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.085, now + 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

        osc.connect(lp);
        lp.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + 0.38);
    }

    playHovercarPass() {
        if (!this.#canPlaySfx()) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(420, now);
        osc.frequency.exponentialRampToValueAtTime(115, now + 0.28);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.14, now + 0.06);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + 0.32);
    }

    playCountdown(isGo = false) {
        if (!this.#canPlaySfx()) return;
        const now = this.ctx.currentTime;
        const freqs = isGo ? [587.33, 739.99, 880.0, 1174.66] : [440];
        freqs.forEach((f, idx) => {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = isGo ? 'triangle' : 'sine';
            const t = now + idx * 0.03;
            osc.frequency.setValueAtTime(f, t);
            gain.gain.setValueAtTime(isGo ? 0.17 : 0.22, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + (isGo ? 0.34 : 0.18));
            osc.connect(gain);
            gain.connect(this.sfxGain);
            osc.start(t);
            osc.stop(t + 0.36);
        });
    }

    playFootstep() {
        if (!this.#canPlaySfx() || !this.noiseBuffer) return;
        const now = this.ctx.currentTime;
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(420 + Math.random() * 140, now);
        filter.Q.setValueAtTime(1.2, now);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.09, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.048);

        src.connect(filter);
        filter.connect(gain);
        gain.connect(this.sfxGain);
        src.start(now);
        src.stop(now + 0.055);
    }

    playLanding() {
        if (!this.#canPlaySfx()) return;
        const now = this.ctx.currentTime;
        const thud = this.ctx.createOscillator();
        const tGain = this.ctx.createGain();
        thud.type = 'sine';
        thud.frequency.setValueAtTime(140, now);
        thud.frequency.exponentialRampToValueAtTime(48, now + 0.11);
        tGain.gain.setValueAtTime(0.24, now);
        tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        thud.connect(tGain);
        tGain.connect(this.sfxGain);
        thud.start(now);
        thud.stop(now + 0.13);

        if (this.noiseBuffer) {
            const splash = this.ctx.createBufferSource();
            splash.buffer = this.noiseBuffer;
            const bp = this.ctx.createBiquadFilter();
            bp.type = 'bandpass';
            bp.frequency.setValueAtTime(1100, now);
            const sGain = this.ctx.createGain();
            sGain.gain.setValueAtTime(0.11, now);
            sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
            splash.connect(bp);
            bp.connect(sGain);
            sGain.connect(this.sfxGain);
            splash.start(now);
            splash.stop(now + 0.1);
        }
    }

    playLaneSwitch() {
        if (!this.#canPlaySfx()) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(320, now);
        osc.frequency.exponentialRampToValueAtTime(520, now + 0.06);
        gain.gain.setValueAtTime(0.11, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + 0.08);
    }

    playJump(characterId = 'nexus') {
        if (!this.#canPlaySfx()) return;
        const now = this.ctx.currentTime;
        const pitchMult =
            characterId === 'akira' || characterId === 'vex'
                ? 1.15
                : characterId === 'zero' || characterId === 'phantom'
                  ? 0.86
                  : 1.0;

        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = characterId === 'cyberx' ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(220 * pitchMult, now);
        osc.frequency.exponentialRampToValueAtTime(680 * pitchMult, now + 0.16);
        gain.gain.setValueAtTime(0.22, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + 0.2);
    }

    playSlide() {
        if (!this.#canPlaySfx() || !this.noiseBuffer) return;
        const now = this.ctx.currentTime;

        const noise = this.ctx.createBufferSource();
        noise.buffer = this.noiseBuffer;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1750, now);
        filter.frequency.exponentialRampToValueAtTime(420, now + 0.28);
        filter.Q.setValueAtTime(1.8, now);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.24, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.sfxGain);
        noise.start(now);
        noise.stop(now + 0.32);

        const sub = this.ctx.createOscillator();
        const subGain = this.ctx.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(300, now);
        sub.frequency.exponentialRampToValueAtTime(105, now + 0.22);
        subGain.gain.setValueAtTime(0.15, now);
        subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        sub.connect(subGain);
        subGain.connect(this.sfxGain);
        sub.start(now);
        sub.stop(now + 0.25);
    }

    playCoin() {
        if (!this.#canPlaySfx()) return;
        const now = this.ctx.currentTime;
        if (now - this.lastCoinTime < 0.75) {
            this.coinStreak = Math.min(8, this.coinStreak + 1);
        } else {
            this.coinStreak = 0;
        }
        this.lastCoinTime = now;

        const semitoneFactor = Math.pow(2, this.coinStreak / 12);
        const osc1 = this.ctx.createOscillator();
        const gain1 = this.ctx.createGain();
        osc1.type = 'sine';
        osc1.frequency.setValueAtTime(880 * semitoneFactor, now);
        osc1.frequency.setValueAtTime(1318.5 * semitoneFactor, now + 0.055);
        gain1.gain.setValueAtTime(0.22, now);
        gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        osc1.connect(gain1);
        gain1.connect(this.sfxGain);
        osc1.start(now);
        osc1.stop(now + 0.2);
    }

    playPowerUp() {
        if (!this.#canPlaySfx()) return;
        const now = this.ctx.currentTime;
        [440, 554.37, 659.25, 880, 1108.73].forEach((freq, idx) => {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'triangle';
            const t = now + idx * 0.045;
            osc.frequency.setValueAtTime(freq, t);
            gain.gain.setValueAtTime(0.18, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
            osc.connect(gain);
            gain.connect(this.sfxGain);
            osc.start(t);
            osc.stop(t + 0.25);
        });
    }

    playShieldBreak() {
        if (!this.#canPlaySfx()) return;
        const now = this.ctx.currentTime;
        [980, 740, 520].forEach((f, idx) => {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sawtooth';
            const t = now + idx * 0.04;
            osc.frequency.setValueAtTime(f, t);
            osc.frequency.exponentialRampToValueAtTime(f * 0.55, t + 0.18);
            gain.gain.setValueAtTime(0.16, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
            osc.connect(gain);
            gain.connect(this.sfxGain);
            osc.start(t);
            osc.stop(t + 0.22);
        });
    }

    playCollision() {
        if (!this.#canPlaySfx()) return;
        const now = this.ctx.currentTime;

        const sub = this.ctx.createOscillator();
        const subGain = this.ctx.createGain();
        sub.type = 'sawtooth';
        sub.frequency.setValueAtTime(160, now);
        sub.frequency.exponentialRampToValueAtTime(34, now + 0.36);
        subGain.gain.setValueAtTime(0.4, now);
        subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
        sub.connect(subGain);
        subGain.connect(this.sfxGain);
        sub.start(now);
        sub.stop(now + 0.4);

        if (this.noiseBuffer) {
            const crash = this.ctx.createBufferSource();
            crash.buffer = this.noiseBuffer;
            const filter = this.ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(2100, now);
            filter.frequency.exponentialRampToValueAtTime(200, now + 0.34);
            const gain = this.ctx.createGain();
            gain.gain.setValueAtTime(0.35, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
            crash.connect(filter);
            filter.connect(gain);
            gain.connect(this.sfxGain);
            crash.start(now);
            crash.stop(now + 0.36);
        }
    }

    playGameOver() {
        if (!this.#canPlaySfx()) return;
        const now = this.ctx.currentTime;
        [392.0, 349.23, 311.13, 261.63].forEach((freq, i) => {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sawtooth';
            const filter = this.ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(1100, now + i * 0.14);

            const t = now + i * 0.14;
            osc.frequency.setValueAtTime(freq, t);
            gain.gain.setValueAtTime(0.18, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);

            osc.connect(filter);
            filter.connect(gain);
            gain.connect(this.sfxGain);
            osc.start(t);
            osc.stop(t + 0.38);
        });
    }

    dispose() {
        this.stopMusic();
        if (this.ambienceSource) {
            try { this.ambienceSource.stop(); } catch {}
            this.ambienceSource = null;
        }
        if (this.ambienceDrone) {
            try { this.ambienceDrone.stop(); } catch {}
            this.ambienceDrone = null;
        }
        if (this.ctx) {
            this.ctx.close().catch(() => {});
            this.ctx = null;
        }
    }
}
