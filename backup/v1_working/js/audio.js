/**
 * Procedural Web Audio synthesizer & sound manager for TRACKRUNNER.
 * Generates background music and all gameplay/UI sound effects natively with Web Audio API
 * so audio works reliably offline and never fails on missing external audio files.
 */

export class AudioManager {
    constructor(settings) {
        this.ctx = null;
        this.masterGain = null;
        this.musicGain = null;
        this.sfxGain = null;
        this.noiseBuffer = null;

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

            this.musicGain.connect(this.masterGain);
            this.sfxGain.connect(this.masterGain);
            this.masterGain.connect(this.ctx.destination);

            this.noiseBuffer = this.#createNoiseBuffer(1.0);
            this.applySettings(this.settings);
            return true;
        } catch {
            return false;
        }
    }

    #createNoiseBuffer(seconds) {
        const length = Math.floor(this.ctx.sampleRate * seconds);
        const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < length; i++) {
            data[i] = Math.random() * 2 - 1;
        }
        return buffer;
    }

    applySettings(settings) {
        this.settings = { ...this.settings, ...settings };
        if (!this.ctx) return;

        const now = this.ctx.currentTime;
        const masterTarget = this.settings.muted ? 0.0 : 1.0;
        const musicTarget =
            this.settings.musicEnabled && !this.settings.muted
                ? this.settings.musicVolume * (this.musicPaused ? 0.18 : 0.42)
                : 0.0;
        const sfxTarget =
            this.settings.sfxEnabled && !this.settings.muted ? this.settings.sfxVolume : 0.0;

        this.masterGain.gain.setTargetAtTime(masterTarget, now, 0.025);
        this.musicGain.gain.setTargetAtTime(musicTarget, now, 0.04);
        this.sfxGain.gain.setTargetAtTime(sfxTarget, now, 0.025);
    }

    setMusicTempoScale(scale) {
        this.tempoMultiplier = Math.max(0.95, Math.min(1.28, scale));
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
            const baseBpm = 128 * this.tempoMultiplier;
            const sixteenth = 60 / baseBpm / 4;
            this.nextNoteTime += sixteenth;
            this.bgmStep = (this.bgmStep + 1) % 32;
        }

        this.bgmTimerId = window.setTimeout(() => this.#scheduleMusicLoop(), 45);
    }

    #scheduleBgmStep(step, time) {
        // Futuristic synthwave chord root progression in A minor: Am -> F -> C -> G
        const bassRoots = [
            55.0, 55.0, 55.0, 55.0, 55.0, 55.0, 55.0, 55.0,
            43.65, 43.65, 43.65, 43.65, 43.65, 43.65, 43.65, 43.65,
            65.41, 65.41, 65.41, 65.41, 65.41, 65.41, 65.41, 65.41,
            49.0, 49.0, 49.0, 49.0, 49.0, 49.0, 49.0, 49.0,
        ];
        const arpNotes = [
            220, 261.63, 329.63, 440, 329.63, 261.63, 220, 329.63,
            174.61, 220, 261.63, 349.23, 261.63, 220, 174.61, 261.63,
            261.63, 329.63, 392.0, 523.25, 392.0, 329.63, 261.63, 392.0,
            196.0, 246.94, 293.66, 392.0, 293.66, 246.94, 196.0, 293.66,
        ];

        // Driving 8th-note synth bass
        if (step % 2 === 0) {
            const osc = this.ctx.createOscillator();
            const filter = this.ctx.createBiquadFilter();
            const gain = this.ctx.createGain();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(bassRoots[step], time);

            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(520, time);
            filter.frequency.exponentialRampToValueAtTime(160, time + 0.16);

            gain.gain.setValueAtTime(0.001, time);
            gain.gain.linearRampToValueAtTime(0.24, time + 0.015);
            gain.gain.exponentialRampToValueAtTime(0.001, time + 0.18);

            osc.connect(filter);
            filter.connect(gain);
            gain.connect(this.musicGain);
            osc.start(time);
            osc.stop(time + 0.2);
        }

        // Crisp cyber-arpeggio lead
        const arp = this.ctx.createOscillator();
        const arpGain = this.ctx.createGain();
        arp.type = 'triangle';
        arp.frequency.setValueAtTime(arpNotes[step], time);
        arpGain.gain.setValueAtTime(0.001, time);
        arpGain.gain.linearRampToValueAtTime(step % 4 === 0 ? 0.13 : 0.08, time + 0.01);
        arpGain.gain.exponentialRampToValueAtTime(0.001, time + 0.11);
        arp.connect(arpGain);
        arpGain.connect(this.musicGain);
        arp.start(time);
        arp.stop(time + 0.12);

        // Kick on quarter beats
        if (step % 4 === 0) {
            const kick = this.ctx.createOscillator();
            const kickGain = this.ctx.createGain();
            kick.type = 'sine';
            kick.frequency.setValueAtTime(125, time);
            kick.frequency.exponentialRampToValueAtTime(38, time + 0.11);
            kickGain.gain.setValueAtTime(0.32, time);
            kickGain.gain.exponentialRampToValueAtTime(0.001, time + 0.13);
            kick.connect(kickGain);
            kickGain.connect(this.musicGain);
            kick.start(time);
            kick.stop(time + 0.14);
        }

        // Off-beat crisp hi-hat
        if (step % 4 === 2 && this.noiseBuffer) {
            const hat = this.ctx.createBufferSource();
            hat.buffer = this.noiseBuffer;
            const hp = this.ctx.createBiquadFilter();
            hp.type = 'highpass';
            hp.frequency.setValueAtTime(6500, time);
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
        osc.frequency.setValueAtTime(620, now);
        osc.frequency.exponentialRampToValueAtTime(760, now + 0.035);
        gain.gain.setValueAtTime(0.06, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + 0.05);
    }

    playButtonClick() {
        if (!this.#canPlaySfx()) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(980, now + 0.07);
        gain.gain.setValueAtTime(0.18, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + 0.1);
    }

    playCountdown(isGo = false) {
        if (!this.#canPlaySfx()) return;
        const now = this.ctx.currentTime;
        const freqs = isGo ? [523.25, 659.25, 783.99, 1046.5] : [440];
        freqs.forEach((f, idx) => {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = isGo ? 'triangle' : 'sine';
            const t = now + idx * 0.03;
            osc.frequency.setValueAtTime(f, t);
            gain.gain.setValueAtTime(isGo ? 0.16 : 0.22, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + (isGo ? 0.32 : 0.18));
            osc.connect(gain);
            gain.connect(this.sfxGain);
            osc.start(t);
            osc.stop(t + 0.35);
        });
    }

    playFootstep() {
        if (!this.#canPlaySfx() || !this.noiseBuffer) return;
        const now = this.ctx.currentTime;
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(240 + Math.random() * 60, now);
        filter.Q.setValueAtTime(1.4, now);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

        src.connect(filter);
        filter.connect(gain);
        gain.connect(this.sfxGain);
        src.start(now);
        src.stop(now + 0.05);
    }

    playLaneSwitch() {
        if (!this.#canPlaySfx()) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(300, now);
        osc.frequency.exponentialRampToValueAtTime(480, now + 0.06);
        gain.gain.setValueAtTime(0.11, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + 0.08);
    }

    playJump() {
        if (!this.#canPlaySfx()) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(210, now);
        osc.frequency.exponentialRampToValueAtTime(640, now + 0.16);
        gain.gain.setValueAtTime(0.24, now);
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
        filter.frequency.setValueAtTime(1600, now);
        filter.frequency.exponentialRampToValueAtTime(420, now + 0.28);
        filter.Q.setValueAtTime(1.8, now);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.22, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.sfxGain);
        noise.start(now);
        noise.stop(now + 0.32);

        const sub = this.ctx.createOscillator();
        const subGain = this.ctx.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(280, now);
        sub.frequency.exponentialRampToValueAtTime(110, now + 0.22);
        subGain.gain.setValueAtTime(0.14, now);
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
        const f1 = 880 * semitoneFactor;
        const f2 = 1318.5 * semitoneFactor;

        const osc1 = this.ctx.createOscillator();
        const gain1 = this.ctx.createGain();
        osc1.type = 'sine';
        osc1.frequency.setValueAtTime(f1, now);
        osc1.frequency.setValueAtTime(f2, now + 0.055);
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
        const notes = [440, 554.37, 659.25, 880, 1108.73];
        notes.forEach((freq, idx) => {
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
        const freqs = [980, 740, 520];
        freqs.forEach((f, idx) => {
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
        sub.frequency.exponentialRampToValueAtTime(36, now + 0.34);
        subGain.gain.setValueAtTime(0.38, now);
        subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
        sub.connect(subGain);
        subGain.connect(this.sfxGain);
        sub.start(now);
        sub.stop(now + 0.38);

        if (this.noiseBuffer) {
            const crash = this.ctx.createBufferSource();
            crash.buffer = this.noiseBuffer;
            const filter = this.ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(1900, now);
            filter.frequency.exponentialRampToValueAtTime(220, now + 0.32);
            const gain = this.ctx.createGain();
            gain.gain.setValueAtTime(0.34, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.33);
            crash.connect(filter);
            filter.connect(gain);
            gain.connect(this.sfxGain);
            crash.start(now);
            crash.stop(now + 0.35);
        }
    }

    playGameOver() {
        if (!this.#canPlaySfx()) return;
        const now = this.ctx.currentTime;
        const notes = [392.0, 349.23, 311.13, 261.63];
        notes.forEach((freq, i) => {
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
        if (this.ctx) {
            this.ctx.close().catch(() => {});
            this.ctx = null;
        }
    }
}
