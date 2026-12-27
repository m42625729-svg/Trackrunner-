/**
 * Cyberfunk UI & Screen Manager for TRACKRUNNER 2.0 - CYBERFUNK REBIRTH.
 * Handles Main Menu, How To Play, Settings (including 4 Graphics Presets & Ambience),
 * Countdown, HUD, Pause Menu, Game Over Screen, and smooth animated score counters.
 */

import { GAME_STATES, POWERUP_DURATIONS, POWERUP_META, POWERUP_TYPES } from './config.js';

export class UIManager {
    constructor(audio, handlers) {
        this.audio = audio;
        this.handlers = handlers;

        this.screens = {
            menu: document.getElementById('screen-menu'),
            countdown: document.getElementById('screen-countdown'),
            hud: document.getElementById('hud'),
            pause: document.getElementById('screen-pause'),
            gameover: document.getElementById('screen-gameover'),
            howto: document.getElementById('modal-howto'),
            settings: document.getElementById('modal-settings'),
        };

        this.els = {
            menuHighScore: document.getElementById('menu-high-score'),
            menuBestDistance: document.getElementById('menu-best-distance'),
            menuTotalCoins: document.getElementById('menu-total-coins'),

            countdownText: document.getElementById('countdown-text'),

            hudDistance: document.getElementById('hud-distance'),
            hudScore: document.getElementById('hud-score'),
            hudBest: document.getElementById('hud-best'),
            hudCoins: document.getElementById('hud-coins'),
            hudSpeed: document.getElementById('hud-speed'),
            hudToast: document.getElementById('hud-toast'),
            powerupHud: document.getElementById('powerup-hud'),
            btnHudMute: document.getElementById('btn-hud-mute'),
            mobileControls: document.getElementById('mobile-controls'),

            pauseDistance: document.getElementById('pause-distance'),
            pauseScore: document.getElementById('pause-score'),

            overDistance: document.getElementById('over-distance'),
            overScore: document.getElementById('over-score'),
            overCoins: document.getElementById('over-coins'),
            overBestDistance: document.getElementById('over-best-distance'),
            overBestScore: document.getElementById('over-best-score'),
            overRecordBadge: document.getElementById('gameover-record-badge'),

            toggleMusic: document.getElementById('toggle-music'),
            toggleSfx: document.getElementById('toggle-sfx'),
            toggleAmbience: document.getElementById('toggle-ambience'),
            toggleMute: document.getElementById('toggle-mute'),
            sliderMusicVol: document.getElementById('slider-music-vol'),
            sliderSfxVol: document.getElementById('slider-sfx-vol'),
            valMusicVol: document.getElementById('val-music-vol'),
            valSfxVol: document.getElementById('val-sfx-vol'),
        };

        this.displayedScore = 0;
        this.toastTimer = null;
        this.settingsReturnState = 'menu';
        this.activeModal = null;
        this.gameOverAnimFrame = null;

        this.#createPowerUpRows();
        this.#bindEvents();
    }

    #createPowerUpRows() {
        this.powerUpRows = {};
        if (!this.els.powerupHud) return;
        this.els.powerupHud.innerHTML = '';

        for (const type of Object.values(POWERUP_TYPES)) {
            const meta = POWERUP_META[type];
            const row = document.createElement('div');
            row.className = 'powerup-pill hidden';
            row.style.setProperty('--pu-color', meta.hex);

            row.innerHTML = `
                <div class="powerup-pill-head">
                    <span class="powerup-dot"></span>
                    <span class="powerup-name">${meta.label}</span>
                    <span class="powerup-time">0.0s</span>
                </div>
                <div class="powerup-bar-track">
                    <div class="powerup-bar-fill"></div>
                </div>
            `;

            this.els.powerupHud.appendChild(row);
            this.powerUpRows[type] = {
                row,
                timeEl: row.querySelector('.powerup-time'),
                fillEl: row.querySelector('.powerup-bar-fill'),
            };
        }
    }

    #bindEvents() {
        const bindClick = (id, fn) => {
            const el = document.getElementById(id);
            if (!el) return;
            el.addEventListener('mouseenter', () => this.audio?.playButtonHover());
            el.addEventListener('click', () => {
                el.blur();
                this.audio?.playButtonClick();
                fn();
            });
        };

        bindClick('btn-play', () => this.handlers.onStartGame?.());
        bindClick('btn-how-to-play', () => this.openModal('howto'));
        bindClick('btn-settings', () => this.openModal('settings', 'menu'));

        bindClick('btn-close-howto', () => this.closeModals());
        bindClick('btn-close-settings', () => this.closeModals());

        bindClick('btn-hud-pause', () => this.handlers.onPauseToggle?.(false));
        bindClick('btn-hud-mute', () => this.handlers.onToggleMute?.());

        bindClick('btn-resume', () => this.handlers.onResumeGame?.());
        bindClick('btn-restart', () => this.handlers.onRestartGame?.());
        bindClick('btn-pause-settings', () => this.openModal('settings', 'pause'));
        bindClick('btn-pause-menu', () => this.handlers.onReturnToMenu?.());

        bindClick('btn-play-again', () => this.handlers.onRestartGame?.());
        bindClick('btn-over-menu', () => this.handlers.onReturnToMenu?.());

        this.els.toggleMusic?.addEventListener('change', (e) => {
            this.audio?.playButtonClick();
            this.handlers.onUpdateSettings?.({ musicEnabled: e.target.checked });
        });
        this.els.toggleSfx?.addEventListener('change', (e) => {
            this.handlers.onUpdateSettings?.({ sfxEnabled: e.target.checked });
            this.audio?.playButtonClick();
        });
        this.els.toggleAmbience?.addEventListener('change', (e) => {
            this.audio?.playButtonClick();
            this.handlers.onUpdateSettings?.({ ambienceEnabled: e.target.checked });
        });
        this.els.toggleMute?.addEventListener('change', (e) => {
            this.handlers.onUpdateSettings?.({ muted: e.target.checked });
            if (!e.target.checked) this.audio?.playButtonClick();
        });

        this.els.sliderMusicVol?.addEventListener('input', (e) => {
            const val = Number(e.target.value) / 100;
            if (this.els.valMusicVol) this.els.valMusicVol.textContent = `${e.target.value}%`;
            this.handlers.onUpdateSettings?.({ musicVolume: val });
        });

        this.els.sliderSfxVol?.addEventListener('input', (e) => {
            const val = Number(e.target.value) / 100;
            if (this.els.valSfxVol) this.els.valSfxVol.textContent = `${e.target.value}%`;
            this.handlers.onUpdateSettings?.({ sfxVolume: val });
        });

        document.querySelectorAll('[data-graphics]').forEach((btn) => {
            btn.addEventListener('mouseenter', () => this.audio?.playButtonHover());
            btn.addEventListener('click', () => {
                btn.blur();
                this.audio?.playButtonClick();
                this.handlers.onUpdateSettings?.({ graphicsQuality: btn.dataset.graphics });
            });
        });

        document.querySelectorAll('[data-touch]').forEach((btn) => {
            btn.addEventListener('mouseenter', () => this.audio?.playButtonHover());
            btn.addEventListener('click', () => {
                btn.blur();
                this.audio?.playButtonClick();
                this.handlers.onUpdateSettings?.({ showTouchControls: btn.dataset.touch });
            });
        });
    }

    openModal(modalName, returnTarget = 'menu') {
        this.settingsReturnState = returnTarget;
        this.activeModal = modalName;
        this.screens.howto?.classList.add('hidden');
        this.screens.settings?.classList.add('hidden');

        if (modalName === 'howto') {
            this.screens.howto?.classList.remove('hidden');
        } else if (modalName === 'settings') {
            this.screens.settings?.classList.remove('hidden');
        }
    }

    closeModals() {
        this.activeModal = null;
        this.screens.howto?.classList.add('hidden');
        this.screens.settings?.classList.add('hidden');
    }

    hasOpenModal() {
        return this.activeModal !== null;
    }

    syncProgress(progress) {
        if (this.els.menuHighScore) {
            this.els.menuHighScore.textContent = progress.highScore.toLocaleString();
        }
        if (this.els.menuBestDistance) {
            this.els.menuBestDistance.textContent = `${progress.bestDistance.toLocaleString()} m`;
        }
        if (this.els.menuTotalCoins) {
            this.els.menuTotalCoins.textContent = progress.totalCoins.toLocaleString();
        }
        if (this.els.hudBest) {
            this.els.hudBest.textContent = progress.highScore.toLocaleString();
        }
    }

    syncSettings(settings) {
        if (this.els.toggleMusic) this.els.toggleMusic.checked = settings.musicEnabled;
        if (this.els.toggleSfx) this.els.toggleSfx.checked = settings.sfxEnabled;
        if (this.els.toggleAmbience) this.els.toggleAmbience.checked = settings.ambienceEnabled;
        if (this.els.toggleMute) this.els.toggleMute.checked = settings.muted;

        const mPct = Math.round(settings.musicVolume * 100);
        const sPct = Math.round(settings.sfxVolume * 100);
        if (this.els.sliderMusicVol) this.els.sliderMusicVol.value = String(mPct);
        if (this.els.sliderSfxVol) this.els.sliderSfxVol.value = String(sPct);
        if (this.els.valMusicVol) this.els.valMusicVol.textContent = `${mPct}%`;
        if (this.els.valSfxVol) this.els.valSfxVol.textContent = `${sPct}%`;

        document.querySelectorAll('[data-graphics]').forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.graphics === settings.graphicsQuality);
        });
        document.querySelectorAll('[data-touch]').forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.touch === settings.showTouchControls);
        });

        if (this.els.btnHudMute) {
            this.els.btnHudMute.classList.toggle('is-muted', settings.muted);
            this.els.btnHudMute.setAttribute('aria-label', settings.muted ? 'Unmute Audio' : 'Mute Audio');
            this.els.btnHudMute.title = settings.muted ? 'Unmute Audio' : 'Mute Audio';
            this.els.btnHudMute.textContent = settings.muted ? 'MUTED' : 'SOUND';
        }

        this.updateMobileControlsVisibility(settings.showTouchControls);
    }

    updateMobileControlsVisibility(mode) {
        if (!this.els.mobileControls) return;
        const isTouchDevice =
            'ontouchstart' in window ||
            navigator.maxTouchPoints > 0 ||
            window.matchMedia('(pointer: coarse)').matches ||
            window.innerWidth <= 860;

        const visible = mode === 'always' || (mode === 'auto' && isTouchDevice);
        this.els.mobileControls.classList.toggle('force-visible', visible);
        this.els.mobileControls.classList.toggle('force-hidden', mode === 'off');
    }

    setState(state, snapshot = {}) {
        this.closeModals();

        if (this.gameOverAnimFrame !== null) {
            cancelAnimationFrame(this.gameOverAnimFrame);
            this.gameOverAnimFrame = null;
        }

        this.screens.menu?.classList.toggle('hidden', state !== GAME_STATES.MENU);
        this.screens.countdown?.classList.toggle('hidden', state !== GAME_STATES.COUNTDOWN);
        this.screens.pause?.classList.toggle('hidden', state !== GAME_STATES.PAUSED);
        this.screens.gameover?.classList.toggle('hidden', state !== GAME_STATES.GAME_OVER);

        const showHud =
            state === GAME_STATES.COUNTDOWN ||
            state === GAME_STATES.PLAYING ||
            state === GAME_STATES.PAUSED;
        this.screens.hud?.classList.toggle('hidden', !showHud);

        if (state === GAME_STATES.PAUSED) {
            const exactScore = Math.floor(snapshot.score || 0);
            this.displayedScore = exactScore;
            if (this.els.hudScore) {
                this.els.hudScore.textContent = exactScore.toLocaleString();
            }
            if (this.els.pauseDistance) {
                this.els.pauseDistance.textContent = `${Math.floor(snapshot.distance || 0).toLocaleString()} m`;
            }
            if (this.els.pauseScore) {
                this.els.pauseScore.textContent = `${exactScore.toLocaleString()}`;
            }
        }

        if (state === GAME_STATES.GAME_OVER) {
            this.#renderGameOver(snapshot);
        }
    }

    showCountdownValue(text) {
        if (!this.els.countdownText) return;
        this.els.countdownText.textContent = text;
        this.els.countdownText.classList.remove('pop');
        void this.els.countdownText.offsetWidth;
        this.els.countdownText.classList.add('pop');
    }

    showToast(message, accentHex = '#00f5ff') {
        if (!this.els.hudToast) return;
        this.els.hudToast.textContent = message;
        this.els.hudToast.style.setProperty('--toast-color', accentHex);
        this.els.hudToast.classList.add('visible');

        if (this.toastTimer !== null) {
            window.clearTimeout(this.toastTimer);
        }
        this.toastTimer = window.setTimeout(() => {
            this.els.hudToast?.classList.remove('visible');
        }, 1600);
    }

    resetHud() {
        this.displayedScore = 0;
        if (this.els.hudDistance) this.els.hudDistance.textContent = '0 m';
        if (this.els.hudScore) this.els.hudScore.textContent = '0';
        if (this.els.hudCoins) this.els.hudCoins.textContent = '0';
        if (this.els.hudSpeed) this.els.hudSpeed.textContent = '79 km/h';
        this.els.hudToast?.classList.remove('visible');
        for (const row of Object.values(this.powerUpRows)) {
            row.row.classList.add('hidden');
        }
    }

    updateHud(dt, data) {
        const targetScore = Math.floor(data.score);
        if (this.displayedScore < targetScore) {
            const step = Math.max(1, Math.ceil((targetScore - this.displayedScore) * Math.min(1, dt * 14)));
            this.displayedScore = Math.min(targetScore, this.displayedScore + step);
        } else {
            this.displayedScore = targetScore;
        }

        if (this.els.hudDistance) {
            this.els.hudDistance.textContent = `${Math.floor(data.distance).toLocaleString()} m`;
        }
        if (this.els.hudScore) {
            this.els.hudScore.textContent = this.displayedScore.toLocaleString();
        }
        if (this.els.hudCoins) {
            this.els.hudCoins.textContent = data.coins.toLocaleString();
        }
        if (this.els.hudSpeed) {
            const kmh = Math.round(data.speed * 3.6);
            this.els.hudSpeed.textContent = `${kmh} km/h`;
        }

        for (const [type, ui] of Object.entries(this.powerUpRows)) {
            const remaining = data.activePowerUps[type] || 0;
            if (remaining > 0) {
                ui.row.classList.remove('hidden');
                ui.timeEl.textContent = `${remaining.toFixed(1)}s`;
                const pct = Math.min(100, Math.max(0, (remaining / POWERUP_DURATIONS[type]) * 100));
                ui.fillEl.style.width = `${pct}%`;
            } else {
                ui.row.classList.add('hidden');
            }
        }
    }

    #renderGameOver(snapshot) {
        const finalDist = Math.floor(snapshot.distance || 0);
        const finalScore = Math.floor(snapshot.score || 0);
        const finalCoins = Math.floor(snapshot.coins || 0);
        const bestDist = Math.floor(snapshot.bestDistance || finalDist);
        const bestScore = Math.floor(snapshot.bestScore || finalScore);

        if (this.els.overBestDistance) {
            this.els.overBestDistance.textContent = `${bestDist.toLocaleString()} m`;
        }
        if (this.els.overBestScore) {
            this.els.overBestScore.textContent = bestScore.toLocaleString();
        }

        if (this.els.overRecordBadge) {
            const badgeText = snapshot.isNewHighScore
                ? 'NEW HIGH SCORE!'
                : snapshot.isNewBestDistance
                  ? 'NEW BEST DISTANCE!'
                  : '';
            this.els.overRecordBadge.textContent = badgeText;
            this.els.overRecordBadge.classList.toggle('hidden', !badgeText);
        }

        const duration = 650;
        const start = performance.now();

        const tick = (now) => {
            const t = Math.min(1, (now - start) / duration);
            const eased = 1 - Math.pow(1 - t, 3);

            if (this.els.overDistance) {
                this.els.overDistance.textContent = `${Math.round(finalDist * eased).toLocaleString()} m`;
            }
            if (this.els.overScore) {
                this.els.overScore.textContent = Math.round(finalScore * eased).toLocaleString();
            }
            if (this.els.overCoins) {
                this.els.overCoins.textContent = Math.round(finalCoins * eased).toLocaleString();
            }

            if (t < 1) {
                this.gameOverAnimFrame = requestAnimationFrame(tick);
            } else {
                this.gameOverAnimFrame = null;
            }
        };

        this.gameOverAnimFrame = requestAnimationFrame(tick);
    }

    dispose() {
        if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
        if (this.gameOverAnimFrame !== null) cancelAnimationFrame(this.gameOverAnimFrame);
    }
}
