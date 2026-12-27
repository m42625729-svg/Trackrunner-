/**
 * Persistent storage manager for TRACKRUNNER 2.0 - CYBERFUNK REBIRTH.
 * Safely stores high scores, best distance, total coins, and audio/graphics settings.
 */

import { DEFAULT_SETTINGS, STORAGE_KEYS } from './config.js';

const DEFAULT_PROGRESS = {
    highScore: 0,
    bestDistance: 0,
    totalCoins: 0,
    runsPlayed: 0,
};

function safeReadJSON(key, fallback) {
    try {
        const raw = window.localStorage.getItem(key);
        if (!raw) return { ...fallback };
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return { ...fallback };
        return { ...fallback, ...parsed };
    } catch {
        return { ...fallback };
    }
}

function safeWriteJSON(key, value) {
    try {
        window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // Ignore storage quota or private-browsing errors gracefully
    }
}

export class StorageManager {
    constructor() {
        this.progress = safeReadJSON(STORAGE_KEYS.PROGRESS, DEFAULT_PROGRESS);
        this.settings = this.#sanitizeSettings(safeReadJSON(STORAGE_KEYS.SETTINGS, DEFAULT_SETTINGS));
    }

    #sanitizeSettings(raw) {
        const quality = ['low', 'medium', 'high', 'ultra'].includes(raw.graphicsQuality)
            ? raw.graphicsQuality
            : DEFAULT_SETTINGS.graphicsQuality;
        const touch = ['auto', 'always', 'off'].includes(raw.showTouchControls)
            ? raw.showTouchControls
            : DEFAULT_SETTINGS.showTouchControls;

        return {
            musicEnabled: Boolean(raw.musicEnabled),
            sfxEnabled: Boolean(raw.sfxEnabled),
            ambienceEnabled: raw.ambienceEnabled !== undefined ? Boolean(raw.ambienceEnabled) : true,
            musicVolume: this.#clamp01(raw.musicVolume, DEFAULT_SETTINGS.musicVolume),
            sfxVolume: this.#clamp01(raw.sfxVolume, DEFAULT_SETTINGS.sfxVolume),
            muted: Boolean(raw.muted),
            graphicsQuality: quality,
            showTouchControls: touch,
        };
    }

    #clamp01(val, fallback) {
        const n = Number(val);
        if (!Number.isFinite(n)) return fallback;
        return Math.min(1, Math.max(0, n));
    }

    getProgress() {
        return { ...this.progress };
    }

    getSettings() {
        return { ...this.settings };
    }

    saveSettings(partial) {
        this.settings = this.#sanitizeSettings({ ...this.settings, ...partial });
        safeWriteJSON(STORAGE_KEYS.SETTINGS, this.settings);
        return this.getSettings();
    }

    recordRun(score, distance, coinsCollected) {
        const cleanScore = Math.max(0, Math.floor(score));
        const cleanDist = Math.max(0, Math.floor(distance));
        const cleanCoins = Math.max(0, Math.floor(coinsCollected));

        const isNewHighScore = cleanScore > this.progress.highScore;
        const isNewBestDistance = cleanDist > this.progress.bestDistance;

        this.progress = {
            highScore: Math.max(this.progress.highScore, cleanScore),
            bestDistance: Math.max(this.progress.bestDistance, cleanDist),
            totalCoins: this.progress.totalCoins + cleanCoins,
            runsPlayed: this.progress.runsPlayed + 1,
        };

        safeWriteJSON(STORAGE_KEYS.PROGRESS, this.progress);

        return {
            progress: this.getProgress(),
            isNewHighScore,
            isNewBestDistance,
        };
    }
}
