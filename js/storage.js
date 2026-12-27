/**
 * Versioned Centralized Save Manager for TRACKRUNNER.
 * Handles schema versioning, v1 -> v2 migration, corruption recovery,
 * career stats, character unlocks/upgrades, Upgrade Lab levels, missions, and settings.
 */

import { DEFAULT_SETTINGS, SAVE_VERSION, STORAGE_KEYS, UPGRADE_CATEGORIES } from './config.js';
import { CHARACTERS } from './characters.js';

function createDefaultUpgrades() {
    const out = {};
    for (const cat of UPGRADE_CATEGORIES) {
        out[cat.id] = 1;
    }
    return out;
}

function createDefaultAbilityLevels() {
    const out = {};
    for (const c of CHARACTERS) {
        out[c.id] = 1;
    }
    return out;
}

function getTodayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getWeekKey() {
    const d = new Date();
    const jan1 = new Date(d.getFullYear(), 0, 1);
    const days = Math.floor((d - jan1) / 86400000);
    const week = Math.ceil((days + jan1.getDay() + 1) / 7);
    return `${d.getFullYear()}-W${String(week).padStart(2, '0')}`;
}

function createDefaultMissions() {
    return {
        dailyKey: getTodayKey(),
        weeklyKey: getWeekKey(),
        daily: {
            daily_coins_100: { progress: 0, claimed: false },
            daily_dist_1000: { progress: 0, claimed: false },
            daily_avoid_20: { progress: 0, claimed: false },
            daily_runs_3: { progress: 0, claimed: false },
        },
        weekly: {
            weekly_score_10000: { progress: 0, claimed: false },
            weekly_coins_1000: { progress: 0, claimed: false },
            weekly_chars_3: { progress: 0, charsUsed: [], claimed: false },
        },
    };
}

function createDefaultSave() {
    return {
        version: SAVE_VERSION,
        career: {
            lifetimeScore: 0,
            bestRunScore: 0,
            bestDistance: 0,
            totalCoinsEarned: 0,
            totalCoinsSpent: 0,
            coinsBalance: 0,
            runsCompleted: 0,
            totalObstaclesAvoided: 0,
        },
        characters: {
            selectedId: 'nexus',
            unlockedIds: ['nexus'],
            abilityLevels: createDefaultAbilityLevels(),
        },
        globalUpgrades: createDefaultUpgrades(),
        missions: createDefaultMissions(),
        settings: { ...DEFAULT_SETTINGS },
    };
}

function safeParseJSON(raw) {
    try {
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
        return null;
    }
}

export class StorageManager {
    constructor() {
        this.data = this.#loadAndMigrate();
        this.#refreshMissionPeriods();
        this.save();
    }

    #clampInt(val, min = 0, max = 1e12, fallback = 0) {
        const n = Math.floor(Number(val));
        if (!Number.isFinite(n)) return fallback;
        return Math.min(max, Math.max(min, n));
    }

    #clamp01(val, fallback) {
        const n = Number(val);
        if (!Number.isFinite(n)) return fallback;
        return Math.min(1, Math.max(0, n));
    }

    #sanitizeSettings(raw) {
        const src = raw && typeof raw === 'object' ? raw : {};
        const quality = ['low', 'medium', 'high', 'ultra'].includes(src.graphicsQuality)
            ? src.graphicsQuality
            : DEFAULT_SETTINGS.graphicsQuality;
        const touch = ['auto', 'always', 'off'].includes(src.showTouchControls)
            ? src.showTouchControls
            : DEFAULT_SETTINGS.showTouchControls;

        return {
            musicEnabled: src.musicEnabled !== undefined ? Boolean(src.musicEnabled) : DEFAULT_SETTINGS.musicEnabled,
            sfxEnabled: src.sfxEnabled !== undefined ? Boolean(src.sfxEnabled) : DEFAULT_SETTINGS.sfxEnabled,
            ambienceEnabled: src.ambienceEnabled !== undefined ? Boolean(src.ambienceEnabled) : DEFAULT_SETTINGS.ambienceEnabled,
            musicVolume: this.#clamp01(src.musicVolume, DEFAULT_SETTINGS.musicVolume),
            sfxVolume: this.#clamp01(src.sfxVolume, DEFAULT_SETTINGS.sfxVolume),
            muted: Boolean(src.muted),
            graphicsQuality: quality,
            showTouchControls: touch,
        };
    }

    #loadAndMigrate() {
        const defaults = createDefaultSave();
        let rawV2 = null;
        try {
            rawV2 = safeParseJSON(window.localStorage.getItem(STORAGE_KEYS.SAVE));
        } catch {
            rawV2 = null;
        }

        if (rawV2) {
            return this.#sanitizeSave(rawV2, defaults);
        }

        // Migrate from v1 keys if present
        try {
            const legacyProgress = safeParseJSON(window.localStorage.getItem(STORAGE_KEYS.LEGACY_PROGRESS));
            const legacySettings = safeParseJSON(window.localStorage.getItem(STORAGE_KEYS.LEGACY_SETTINGS));
            if (legacyProgress) {
                defaults.career.lifetimeScore = this.#clampInt(legacyProgress.highScore);
                defaults.career.bestRunScore = this.#clampInt(legacyProgress.highScore);
                defaults.career.bestDistance = this.#clampInt(legacyProgress.bestDistance);
                defaults.career.totalCoinsEarned = this.#clampInt(legacyProgress.totalCoins);
                defaults.career.coinsBalance = this.#clampInt(legacyProgress.totalCoins);
                defaults.career.runsCompleted = this.#clampInt(legacyProgress.runsPlayed);
            }
            if (legacySettings) {
                defaults.settings = this.#sanitizeSettings(legacySettings);
            }
        } catch {
            // ignore legacy read issues
        }

        return defaults;
    }

    #sanitizeSave(raw, defaults) {
        const c = raw.career || {};
        const ch = raw.characters || {};
        const up = raw.globalUpgrades || {};
        const ms = raw.missions || {};

        const validCharIds = new Set(CHARACTERS.map((x) => x.id));
        const unlocked = Array.isArray(ch.unlockedIds)
            ? ch.unlockedIds.filter((id) => validCharIds.has(id))
            : ['nexus'];
        if (!unlocked.includes('nexus')) unlocked.unshift('nexus');

        const selectedId =
            typeof ch.selectedId === 'string' && unlocked.includes(ch.selectedId)
                ? ch.selectedId
                : 'nexus';

        const abilityLevels = createDefaultAbilityLevels();
        if (ch.abilityLevels && typeof ch.abilityLevels === 'object') {
            for (const id of validCharIds) {
                abilityLevels[id] = this.#clampInt(ch.abilityLevels[id], 1, 5, 1);
            }
        }

        const globalUpgrades = createDefaultUpgrades();
        for (const cat of UPGRADE_CATEGORIES) {
            globalUpgrades[cat.id] = this.#clampInt(up[cat.id], 1, cat.maxLevel, 1);
        }

        const defMissions = createDefaultMissions();
        const sanitizedMissions = {
            dailyKey: typeof ms.dailyKey === 'string' ? ms.dailyKey : defMissions.dailyKey,
            weeklyKey: typeof ms.weeklyKey === 'string' ? ms.weeklyKey : defMissions.weeklyKey,
            daily: { ...defMissions.daily },
            weekly: { ...defMissions.weekly },
        };

        for (const key of Object.keys(defMissions.daily)) {
            const entry = ms.daily?.[key];
            if (entry && typeof entry === 'object') {
                sanitizedMissions.daily[key] = {
                    progress: this.#clampInt(entry.progress, 0, 1e9, 0),
                    claimed: Boolean(entry.claimed),
                };
            }
        }
        for (const key of Object.keys(defMissions.weekly)) {
            const entry = ms.weekly?.[key];
            if (entry && typeof entry === 'object') {
                sanitizedMissions.weekly[key] = {
                    progress: this.#clampInt(entry.progress, 0, 1e9, 0),
                    claimed: Boolean(entry.claimed),
                    ...(key === 'weekly_chars_3'
                        ? {
                              charsUsed: Array.isArray(entry.charsUsed)
                                  ? entry.charsUsed.filter((id) => validCharIds.has(id))
                                  : [],
                          }
                        : {}),
                };
            }
        }

        return {
            version: SAVE_VERSION,
            career: {
                lifetimeScore: this.#clampInt(c.lifetimeScore),
                bestRunScore: this.#clampInt(c.bestRunScore),
                bestDistance: this.#clampInt(c.bestDistance),
                totalCoinsEarned: this.#clampInt(c.totalCoinsEarned),
                totalCoinsSpent: this.#clampInt(c.totalCoinsSpent),
                coinsBalance: this.#clampInt(c.coinsBalance),
                runsCompleted: this.#clampInt(c.runsCompleted),
                totalObstaclesAvoided: this.#clampInt(c.totalObstaclesAvoided),
            },
            characters: {
                selectedId,
                unlockedIds: [...new Set(unlocked)],
                abilityLevels,
            },
            globalUpgrades,
            missions: sanitizedMissions,
            settings: this.#sanitizeSettings(raw.settings || defaults.settings),
        };
    }

    #refreshMissionPeriods() {
        const today = getTodayKey();
        const week = getWeekKey();
        const def = createDefaultMissions();

        if (this.data.missions.dailyKey !== today) {
            this.data.missions.dailyKey = today;
            this.data.missions.daily = def.daily;
        }
        if (this.data.missions.weeklyKey !== week) {
            this.data.missions.weeklyKey = week;
            this.data.missions.weekly = def.weekly;
        }
    }

    save() {
        try {
            window.localStorage.setItem(STORAGE_KEYS.SAVE, JSON.stringify(this.data));
        } catch {
            // ignore storage quota errors gracefully
        }
    }

    getSave() {
        return this.data;
    }

    getSettings() {
        return { ...this.data.settings };
    }

    saveSettings(partial) {
        this.data.settings = this.#sanitizeSettings({ ...this.data.settings, ...partial });
        this.save();
        return this.getSettings();
    }
}
