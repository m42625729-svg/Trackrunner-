/**
 * AAA Cyberfunk UI & Dashboard Manager for TRACKRUNNER.
 * Manages all 6 Lobby Sections (HOME, PLAY, CHARACTERS, UPGRADE LAB, MISSIONS, SETTINGS),
 * in-game HUD, Zone Indicator, Countdown, Pause, Game Over, Unlock Celebrations,
 * and responsive non-overflowing layouts.
 */

import {
    GAME_STATES,
    LOBBY_SECTIONS,
    POWERUP_META,
    POWERUP_TYPES,
} from './config.js';
import { CHARACTERS, getCharacterById } from './characters.js';
import { getCharacterPortraitSVG } from './characterLoader.js';

export class UIManager {
    constructor(audio, economy, missions, handlers) {
        this.audio = audio;
        this.economy = economy;
        this.missions = missions;
        this.handlers = handlers;

        this.screens = {
            dashboard: document.getElementById('screen-dashboard'),
            countdown: document.getElementById('screen-countdown'),
            hud: document.getElementById('hud'),
            pause: document.getElementById('screen-pause'),
            gameover: document.getElementById('screen-gameover'),
            howto: document.getElementById('modal-howto'),
            settingsModal: document.getElementById('modal-settings'),
        };

        this.lobbySections = {
            [LOBBY_SECTIONS.HOME]: document.getElementById('section-home'),
            [LOBBY_SECTIONS.CHARACTERS]: document.getElementById('section-characters'),
            [LOBBY_SECTIONS.UPGRADES]: document.getElementById('section-upgrades'),
            [LOBBY_SECTIONS.MISSIONS]: document.getElementById('section-missions'),
            [LOBBY_SECTIONS.SETTINGS]: document.getElementById('section-settings'),
        };

        this.els = {
            lobbyCoins: document.getElementById('lobby-coins'),
            lobbyLevel: document.getElementById('lobby-level'),
            missionsNavBadge: document.getElementById('nav-missions-badge'),
            lobbyToast: document.getElementById('lobby-toast'),

            // Home Profile & Status
            homeLevel: document.getElementById('home-level'),
            homeRank: document.getElementById('home-rank'),
            homeXpBar: document.getElementById('home-xp-bar'),
            homeLifetimeScore: document.getElementById('home-lifetime-score'),
            homeBestScore: document.getElementById('home-best-score'),
            homeTotalCoins: document.getElementById('home-total-coins'),
            homeCharPortrait: document.getElementById('home-char-portrait'),
            homeCharName: document.getElementById('home-char-name'),
            homeCharAbility: document.getElementById('home-char-ability'),
            homeMissionSummary: document.getElementById('home-mission-summary'),

            // Characters section
            charGrid: document.getElementById('characters-grid'),
            charDetailPanel: document.getElementById('character-detail-panel'),
            charShowcaseStage: document.getElementById('char-showcase-stage'),

            // Upgrade Lab
            upgradesCoinBalance: document.getElementById('upgrades-coin-balance'),
            upgradesTotalSpent: document.getElementById('upgrades-total-spent'),
            globalUpgradesGrid: document.getElementById('global-upgrades-grid'),
            charAbilityUpgradeBox: document.getElementById('char-ability-upgrade-box'),

            // Missions
            dailyMissionsList: document.getElementById('daily-missions-list'),
            weeklyMissionsList: document.getElementById('weekly-missions-list'),

            // Countdown & HUD
            countdownText: document.getElementById('countdown-text'),
            hudDistance: document.getElementById('hud-distance'),
            hudScore: document.getElementById('hud-score'),
            hudBest: document.getElementById('hud-best'),
            hudCoins: document.getElementById('hud-coins'),
            hudSpeed: document.getElementById('hud-speed'),
            hudZone: document.getElementById('hud-zone'),
            hudToast: document.getElementById('hud-toast'),
            powerupHud: document.getElementById('powerup-hud'),
            btnHudMute: document.getElementById('btn-hud-mute'),
            mobileControls: document.getElementById('mobile-controls'),

            // Pause & Game Over
            pauseDistance: document.getElementById('pause-distance'),
            pauseScore: document.getElementById('pause-score'),
            overDistance: document.getElementById('over-distance'),
            overScore: document.getElementById('over-score'),
            overCoins: document.getElementById('over-coins'),
            overBestScore: document.getElementById('over-best-score'),
            overCareerScore: document.getElementById('over-career-score'),
            overRecordBadge: document.getElementById('gameover-record-badge'),
            overUnlockBanner: document.getElementById('gameover-unlock-banner'),

            // Settings (shared inside lobby & pause modal)
            settingsMountLobby: document.getElementById('settings-mount-lobby'),
            settingsMountModal: document.getElementById('settings-mount-modal'),
            settingsCardContent: document.getElementById('settings-card-content'),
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
        this.bannerToastTimer = null;
        this.activeModal = null;
        this.gameOverAnimFrame = null;
        this.inspectedCharId = this.economy.getSelectedCharacterId();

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

        // Top Navigation buttons
        document.querySelectorAll('[data-nav]').forEach((btn) => {
            btn.addEventListener('mouseenter', () => this.audio?.playButtonHover());
            btn.addEventListener('click', () => {
                btn.blur();
                this.audio?.playButtonClick();
                this.handlers.onNavigate?.(btn.dataset.nav);
            });
        });

        bindClick('btn-play-now', () => this.handlers.onStartGame?.());
        bindClick('btn-home-howto', () => this.openModal('howto'));
        bindClick('btn-home-characters', () => this.handlers.onNavigate?.(LOBBY_SECTIONS.CHARACTERS));
        bindClick('btn-home-upgrades', () => this.handlers.onNavigate?.(LOBBY_SECTIONS.UPGRADES));
        bindClick('btn-close-howto', () => this.closeModals());
        bindClick('btn-close-settings-modal', () => this.closeModals());

        // Showcase rotation buttons + drag-to-spin
        bindClick('btn-rot-left', () => this.handlers.onRotateShowcase?.(-0.55));
        bindClick('btn-rot-right', () => this.handlers.onRotateShowcase?.(0.55));

        if (this.els.charShowcaseStage) {
            let dragging = false;
            let lastX = 0;
            this.els.charShowcaseStage.addEventListener('pointerdown', (e) => {
                dragging = true;
                lastX = e.clientX;
            });
            window.addEventListener('pointermove', (e) => {
                if (!dragging) return;
                const dx = e.clientX - lastX;
                lastX = e.clientX;
                this.handlers.onRotateShowcase?.(dx * 0.014);
            });
            window.addEventListener('pointerup', () => {
                dragging = false;
            });
        }

        // HUD & Pause & Game Over
        bindClick('btn-hud-pause', () => this.handlers.onPauseToggle?.(false));
        bindClick('btn-hud-mute', () => this.handlers.onToggleMute?.());
        bindClick('btn-resume', () => this.handlers.onResumeGame?.());
        bindClick('btn-restart', () => this.handlers.onRestartGame?.());
        bindClick('btn-pause-settings', () => this.openModal('settings'));
        bindClick('btn-pause-menu', () => this.handlers.onReturnToMenu?.());
        bindClick('btn-play-again', () => this.handlers.onRestartGame?.());
        bindClick('btn-over-menu', () => this.handlers.onReturnToMenu?.());

        // Settings bindings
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

    openModal(modalName) {
        this.activeModal = modalName;
        this.screens.howto?.classList.add('hidden');
        this.screens.settingsModal?.classList.add('hidden');

        if (modalName === 'howto') {
            this.screens.howto?.classList.remove('hidden');
        } else if (modalName === 'settings') {
            // Move shared settings card cleanly into pause modal mount
            if (this.els.settingsMountModal && this.els.settingsCardContent) {
                this.els.settingsMountModal.appendChild(this.els.settingsCardContent);
            }
            this.screens.settingsModal?.classList.remove('hidden');
        }
    }

    closeModals() {
        this.activeModal = null;
        this.screens.howto?.classList.add('hidden');
        this.screens.settingsModal?.classList.add('hidden');
        // Return shared settings card to lobby mount
        if (this.els.settingsMountLobby && this.els.settingsCardContent) {
            this.els.settingsMountLobby.appendChild(this.els.settingsCardContent);
        }
    }

    hasOpenModal() {
        return this.activeModal !== null;
    }

    setLobbySection(section) {
        document.querySelectorAll('[data-nav]').forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.nav === section);
        });

        for (const [key, panel] of Object.entries(this.lobbySections)) {
            panel?.classList.toggle('hidden', key !== section);
        }

        if (section === LOBBY_SECTIONS.SETTINGS && this.els.settingsMountLobby && this.els.settingsCardContent) {
            this.els.settingsMountLobby.appendChild(this.els.settingsCardContent);
        }
    }

    syncAllLobbyData() {
        const career = this.economy.getCareer();
        const levelInfo = this.economy.getPlayerLevelInfo();
        const selectedChar = this.economy.getSelectedCharacter();
        const missionSummary = this.missions.getSummary();

        // Top Bar
        if (this.els.lobbyCoins) this.els.lobbyCoins.textContent = career.coinsBalance.toLocaleString();
        if (this.els.lobbyLevel) this.els.lobbyLevel.textContent = `LV.${levelInfo.level}`;
        if (this.els.missionsNavBadge) {
            this.els.missionsNavBadge.textContent = String(missionSummary.claimableCount);
            this.els.missionsNavBadge.classList.toggle('hidden', missionSummary.claimableCount === 0);
        }

        // Home Section
        if (this.els.homeLevel) this.els.homeLevel.textContent = `LEVEL ${levelInfo.level}`;
        if (this.els.homeRank) this.els.homeRank.textContent = levelInfo.rank;
        if (this.els.homeXpBar) this.els.homeXpBar.style.width = `${levelInfo.progressPct.toFixed(1)}%`;
        if (this.els.homeLifetimeScore) this.els.homeLifetimeScore.textContent = career.lifetimeScore.toLocaleString();
        if (this.els.homeBestScore) this.els.homeBestScore.textContent = career.bestRunScore.toLocaleString();
        if (this.els.homeTotalCoins) this.els.homeTotalCoins.textContent = career.coinsBalance.toLocaleString();
        if (this.els.homeCharPortrait) this.els.homeCharPortrait.innerHTML = getCharacterPortraitSVG(selectedChar);
        if (this.els.homeCharName) this.els.homeCharName.textContent = selectedChar.name;
        if (this.els.homeCharAbility) this.els.homeCharAbility.textContent = `${selectedChar.abilityIcon} ${selectedChar.abilityName}`;
        if (this.els.homeMissionSummary) {
            this.els.homeMissionSummary.textContent = `${missionSummary.dailyCompleted} / ${missionSummary.dailyTotal} Daily Completed`;
        }

        if (this.els.hudBest) {
            this.els.hudBest.textContent = career.bestRunScore.toLocaleString();
        }

        this.renderCharactersSection(this.inspectedCharId);
        this.renderUpgradeLab();
        this.renderMissionsSection();
    }

    renderCharactersSection(inspectedId = this.inspectedCharId) {
        this.inspectedCharId = inspectedId || this.economy.getSelectedCharacterId();
        const selectedId = this.economy.getSelectedCharacterId();
        const career = this.economy.getCareer();

        if (this.els.charGrid) {
            this.els.charGrid.innerHTML = '';
            for (const c of CHARACTERS) {
                const unlocked = this.economy.isCharacterUnlocked(c.id);
                const isSelected = c.id === selectedId;
                const isInspected = c.id === this.inspectedCharId;

                const card = document.createElement('button');
                card.type = 'button';
                card.className = `char-card ${unlocked ? 'unlocked' : 'locked'} ${isSelected ? 'is-selected' : ''} ${isInspected ? 'is-inspected' : ''}`;
                card.style.setProperty('--char-color', c.colorPrimary);

                card.innerHTML = `
                    <div class="char-card-portrait">${getCharacterPortraitSVG(c)}</div>
                    <div class="char-card-meta">
                        <div class="char-card-top">
                            <span class="char-card-name">${c.name}</span>
                            <span class="char-card-icon" title="${c.abilityName}">${c.abilityIcon}</span>
                        </div>
                        <div class="char-card-status">
                            ${
                                isSelected
                                    ? '<span class="tag tag-active">ACTIVE</span>'
                                    : unlocked
                                      ? '<span class="tag tag-unlocked">UNLOCKED</span>'
                                      : `<span class="tag tag-locked">🔒 ${c.unlockScore.toLocaleString()} PTS</span>`
                            }
                        </div>
                    </div>
                `;

                card.addEventListener('mouseenter', () => this.audio?.playButtonHover());
                card.addEventListener('click', () => {
                    this.audio?.playButtonClick();
                    this.handlers.onPreviewCharacter?.(c.id);
                });
                this.els.charGrid.appendChild(card);
            }
        }

        if (this.els.charDetailPanel) {
            const c = getCharacterById(this.inspectedCharId);
            const unlocked = this.economy.isCharacterUnlocked(c.id);
            const isSelected = c.id === selectedId;
            const abInfo = this.economy.getCharacterAbilityUpgradeInfo(c.id);
            const unlockPct = c.unlockScore > 0 ? Math.min(100, Math.round((career.lifetimeScore / c.unlockScore) * 100)) : 100;

            this.els.charDetailPanel.style.setProperty('--char-color', c.colorPrimary);
            this.els.charDetailPanel.innerHTML = `
                <div class="detail-header">
                    <span class="detail-kicker">${c.title}</span>
                    <h3 class="detail-name">${c.name}</h3>
                    <p class="detail-desc">${c.personality}</p>
                </div>

                <div class="detail-ability-box">
                    <div class="detail-ability-head">
                        <span>${c.abilityIcon} ${c.abilityName}</span>
                        <span class="ability-lvl-pill">LV.${abInfo.level} (${abInfo.levelLabel})</span>
                    </div>
                    <p class="detail-ability-text">${c.abilitySummary}</p>
                    <div class="detail-mastery-row">
                        <span>Ability Mastery: <strong>${abInfo.currentMasteryText}</strong></span>
                        <span>${abInfo.isMax ? 'MAX LEVEL' : `Next: ${abInfo.nextMasteryText} (${abInfo.price?.toLocaleString()} 💰)`}</span>
                    </div>
                </div>

                <div class="detail-stats-list">
                    ${this.#statBarHTML('SPEED', c.stats.speed, c.colorPrimary)}
                    ${this.#statBarHTML('AGILITY', c.stats.agility, c.colorPrimary)}
                    ${this.#statBarHTML('TECH', c.stats.tech, c.colorPrimary)}
                    ${this.#statBarHTML('DEFENSE', c.stats.defense, c.colorPrimary)}
                </div>

                <div class="detail-unlock-box">
                    ${
                        unlocked
                            ? '<div class="unlock-ok">✓ UNLOCKED IN ROSTER</div>'
                            : `<div class="unlock-req">🔒 Requires ${c.unlockScore.toLocaleString()} Career Score (${career.lifetimeScore.toLocaleString()} / ${c.unlockScore.toLocaleString()})</div>
                               <div class="xp-track"><div class="xp-fill" style="width:${unlockPct}%"></div></div>`
                    }
                </div>

                <div class="detail-actions">
                    <button id="btn-char-select" class="btn ${isSelected ? 'btn-glass' : 'btn-primary'}" type="button" ${!unlocked || isSelected ? 'disabled' : ''}>
                        ${isSelected ? 'SELECTED' : unlocked ? 'SELECT RUNNER' : 'LOCKED'}
                    </button>
                    <button id="btn-char-upgrade" class="btn btn-glass" type="button" ${!unlocked || abInfo.isMax ? 'disabled' : ''}>
                        ${abInfo.isMax ? 'ABILITY MAXED' : `UPGRADE ABILITY (${abInfo.price?.toLocaleString()})`}
                    </button>
                </div>
            `;

            const btnSel = document.getElementById('btn-char-select');
            const btnUp = document.getElementById('btn-char-upgrade');
            btnSel?.addEventListener('click', () => this.handlers.onSelectCharacter?.(c.id));
            btnUp?.addEventListener('click', () => this.handlers.onUpgradeAbility?.(c.id));
        }
    }

    #statBarHTML(label, val, color) {
        return `
            <div class="stat-row">
                <span class="stat-row-label">${label}</span>
                <div class="stat-row-track">
                    <div class="stat-row-fill" style="width:${val}%; background:${color};"></div>
                </div>
                <span class="stat-row-num">${val}</span>
            </div>
        `;
    }

    renderUpgradeLab() {
        const career = this.economy.getCareer();
        if (this.els.upgradesCoinBalance) {
            this.els.upgradesCoinBalance.textContent = career.coinsBalance.toLocaleString();
        }
        if (this.els.upgradesTotalSpent) {
            this.els.upgradesTotalSpent.textContent = career.totalCoinsSpent.toLocaleString();
        }

        if (this.els.globalUpgradesGrid) {
            this.els.globalUpgradesGrid.innerHTML = '';
            const categories = ['speedControl', 'magnetPower', 'shieldTech', 'jumpSystem', 'boostEngine', 'coinBonus'];
            for (const catId of categories) {
                const info = this.economy.getUpgradeDisplayInfo(catId);
                if (!info) continue;

                const pips = Array.from({ length: info.maxLevel }, (_, idx) =>
                    `<span class="lvl-pip ${idx < info.level ? 'filled' : ''}"></span>`
                ).join('');

                const card = document.createElement('div');
                card.className = 'upgrade-card';
                card.innerHTML = `
                    <div class="upgrade-head">
                        <div>
                            <div class="upgrade-title">${info.name}</div>
                            <div class="upgrade-sub">${info.desc}</div>
                        </div>
                        <span class="upgrade-lvl-badge">LV.${info.level}/${info.maxLevel}</span>
                    </div>
                    <div class="upgrade-pips">${pips} <span class="lvl-word">${info.levelLabel}</span></div>
                    <div class="upgrade-values">
                        <span>Current: <strong class="accent-cyan">${info.currentValueText}</strong></span>
                        <span>Next: <strong class="accent-pink">${info.nextValueText}</strong></span>
                    </div>
                    <button class="btn ${info.isMax ? 'btn-glass' : 'btn-primary'} btn-upgrade-action" type="button" ${info.isMax ? 'disabled' : ''}>
                        ${info.isMax ? 'MAX LEVEL' : `UPGRADE • ${info.price.toLocaleString()} COINS`}
                    </button>
                `;
                const btn = card.querySelector('.btn-upgrade-action');
                btn.addEventListener('mouseenter', () => this.audio?.playButtonHover());
                btn.addEventListener('click', () => this.handlers.onUpgradeGlobal?.(catId));
                this.els.globalUpgradesGrid.appendChild(card);
            }
        }

        if (this.els.charAbilityUpgradeBox) {
            const selectedChar = this.economy.getSelectedCharacter();
            const ab = this.economy.getCharacterAbilityUpgradeInfo(selectedChar.id);
            const pips = Array.from({ length: 5 }, (_, idx) =>
                `<span class="lvl-pip ${idx < ab.level ? 'filled' : ''}"></span>`
            ).join('');

            this.els.charAbilityUpgradeBox.style.setProperty('--char-color', selectedChar.colorPrimary);
            this.els.charAbilityUpgradeBox.innerHTML = `
                <div class="char-ab-left">
                    <div class="char-ab-portrait">${getCharacterPortraitSVG(selectedChar)}</div>
                    <div>
                        <div class="modal-kicker">CHARACTER-SPECIFIC MASTERY UPGRADE</div>
                        <div class="char-ab-title">${selectedChar.name} — ${selectedChar.abilityIcon} ${selectedChar.abilityName}</div>
                        <div class="upgrade-sub">${selectedChar.abilitySummary}</div>
                        <div class="upgrade-pips">${pips} <span class="lvl-word">LV.${ab.level}/5 (${ab.levelLabel})</span></div>
                    </div>
                </div>
                <div class="char-ab-right">
                    <div class="upgrade-values">
                        <span>Current: <strong class="accent-cyan">${ab.currentMasteryText}</strong></span>
                        <span>Next: <strong class="accent-pink">${ab.nextMasteryText}</strong></span>
                    </div>
                    <button id="btn-lab-char-upgrade" class="btn ${ab.isMax ? 'btn-glass' : 'btn-primary'}" type="button" ${ab.isMax ? 'disabled' : ''}>
                        ${ab.isMax ? 'ABILITY MAXED' : `UPGRADE • ${ab.price.toLocaleString()} COINS`}
                    </button>
                </div>
            `;
            document.getElementById('btn-lab-char-upgrade')?.addEventListener('click', () => {
                this.handlers.onUpgradeAbility?.(selectedChar.id);
            });
        }
    }

    renderMissionsSection() {
        const renderList = (el, list) => {
            if (!el) return;
            el.innerHTML = '';
            for (const m of list) {
                const pct = Math.min(100, Math.round((m.progress / m.target) * 100));
                const card = document.createElement('div');
                card.className = `mission-card ${m.completed ? 'is-complete' : ''} ${m.claimed ? 'is-claimed' : ''}`;
                card.innerHTML = `
                    <div class="mission-head">
                        <div>
                            <div class="mission-title">${m.title}</div>
                            <div class="mission-desc">${m.desc}</div>
                        </div>
                        <span class="mission-reward">+${m.rewardCoins.toLocaleString()} COINS</span>
                    </div>
                    <div class="mission-progress-row">
                        <div class="xp-track"><div class="xp-fill" style="width:${pct}%"></div></div>
                        <span class="mission-count">${m.progress.toLocaleString()} / ${m.target.toLocaleString()}</span>
                    </div>
                    <button class="btn ${m.claimed ? 'btn-glass' : m.completed ? 'btn-primary' : 'btn-glass'} btn-claim-mission" type="button" ${!m.completed || m.claimed ? 'disabled' : ''}>
                        ${m.claimed ? 'REWARD CLAIMED ✓' : m.completed ? 'CLAIM REWARD' : 'IN PROGRESS'}
                    </button>
                `;
                const btn = card.querySelector('.btn-claim-mission');
                btn.addEventListener('click', () => this.handlers.onClaimMission?.(m.id));
                el.appendChild(card);
            }
        };

        renderList(this.els.dailyMissionsList, this.missions.getDailyMissions());
        renderList(this.els.weeklyMissionsList, this.missions.getWeeklyMissions());
    }

    showBannerToast(message, accentHex = '#00f5ff') {
        if (!this.els.lobbyToast) return;
        this.els.lobbyToast.textContent = message;
        this.els.lobbyToast.style.setProperty('--toast-color', accentHex);
        this.els.lobbyToast.classList.add('visible');

        if (this.bannerToastTimer !== null) {
            window.clearTimeout(this.bannerToastTimer);
        }
        this.bannerToastTimer = window.setTimeout(() => {
            this.els.lobbyToast?.classList.remove('visible');
        }, 2600);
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

        this.screens.dashboard?.classList.toggle('hidden', state !== GAME_STATES.DASHBOARD);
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
            if (this.els.hudScore) this.els.hudScore.textContent = exactScore.toLocaleString();
            if (this.els.pauseDistance) {
                this.els.pauseDistance.textContent = `${Math.floor(snapshot.distance || 0).toLocaleString()} m`;
            }
            if (this.els.pauseScore) this.els.pauseScore.textContent = exactScore.toLocaleString();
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

        if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
        this.toastTimer = window.setTimeout(() => {
            this.els.hudToast?.classList.remove('visible');
        }, 1800);
    }

    resetHud(bestRunScore = 0) {
        this.displayedScore = 0;
        if (this.els.hudDistance) this.els.hudDistance.textContent = '0 m';
        if (this.els.hudScore) this.els.hudScore.textContent = '0';
        if (this.els.hudBest) this.els.hudBest.textContent = Math.floor(bestRunScore).toLocaleString();
        if (this.els.hudCoins) this.els.hudCoins.textContent = '0';
        if (this.els.hudSpeed) this.els.hudSpeed.textContent = '79 km/h';
        if (this.els.hudZone) this.els.hudZone.textContent = 'NEON DISTRICT';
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

        if (this.els.hudDistance) this.els.hudDistance.textContent = `${Math.floor(data.distance).toLocaleString()} m`;
        if (this.els.hudScore) this.els.hudScore.textContent = this.displayedScore.toLocaleString();
        if (this.els.hudCoins) this.els.hudCoins.textContent = data.coins.toLocaleString();
        if (this.els.hudSpeed) this.els.hudSpeed.textContent = `${Math.round(data.speed * 3.6)} km/h`;
        if (this.els.hudZone && data.zoneName) this.els.hudZone.textContent = data.zoneName;

        for (const [type, ui] of Object.entries(this.powerUpRows)) {
            const remaining = data.activePowerUps[type] || 0;
            const maxDur = data.activePowerUpMax?.[type] || 10;
            if (remaining > 0) {
                ui.row.classList.remove('hidden');
                ui.timeEl.textContent = `${remaining.toFixed(1)}s`;
                const pct = Math.min(100, Math.max(0, (remaining / maxDur) * 100));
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
        const bestScore = Math.floor(snapshot.bestScore || finalScore);
        const careerScore = Math.floor(snapshot.lifetimeScore || finalScore);

        if (this.els.overBestScore) this.els.overBestScore.textContent = bestScore.toLocaleString();
        if (this.els.overCareerScore) this.els.overCareerScore.textContent = careerScore.toLocaleString();

        if (this.els.overRecordBadge) {
            const badgeText = snapshot.isNewBestRun
                ? 'NEW BEST RUN SCORE!'
                : snapshot.isNewBestDistance
                  ? 'NEW BEST DISTANCE!'
                  : '';
            this.els.overRecordBadge.textContent = badgeText;
            this.els.overRecordBadge.classList.toggle('hidden', !badgeText);
        }

        if (this.els.overUnlockBanner) {
            const unlocked = snapshot.newlyUnlocked || [];
            if (unlocked.length > 0) {
                const names = unlocked.map((c) => c.name).join(', ');
                this.els.overUnlockBanner.textContent = `CHARACTER UNLOCKED: ${names}!`;
                this.els.overUnlockBanner.classList.remove('hidden');
            } else {
                this.els.overUnlockBanner.classList.add('hidden');
            }
        }

        const duration = 650;
        const start = performance.now();
        const tick = (now) => {
            const t = Math.min(1, (now - start) / duration);
            const eased = 1 - Math.pow(1 - t, 3);

            if (this.els.overDistance) this.els.overDistance.textContent = `${Math.round(finalDist * eased).toLocaleString()} m`;
            if (this.els.overScore) this.els.overScore.textContent = Math.round(finalScore * eased).toLocaleString();
            if (this.els.overCoins) this.els.overCoins.textContent = Math.round(finalCoins * eased).toLocaleString();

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
        if (this.bannerToastTimer !== null) window.clearTimeout(this.bannerToastTimer);
        if (this.gameOverAnimFrame !== null) cancelAnimationFrame(this.gameOverAnimFrame);
    }
}
