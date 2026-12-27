/**
 * Bootstrap entrypoint for TRACKRUNNER.
 */

import { GameManager } from './gameManager.js';

let activeGame = null;

window.addEventListener('DOMContentLoaded', () => {
    const container = document.getElementById('game-container');
    if (!container) return;

    activeGame = new GameManager(container);

    // Expose read-only state hook for automated diagnostics without mutating gameplay
    window.__TRACKRUNNER__ = activeGame;
});

window.addEventListener('beforeunload', () => {
    if (activeGame) {
        activeGame.dispose();
        activeGame = null;
    }
});
