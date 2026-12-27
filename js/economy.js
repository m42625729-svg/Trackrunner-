/**
 * Game Economy, Progression, Character Unlocks & Upgrade Lab Manager for TRACKRUNNER.
 * Uses lifetime career score for character unlocking, tracks coins earned/spent,
 * computes player level, enforces balanced 5-level upgrade caps, and computes live gameplay modifiers.
 */

import {
    ABILITY_UPGRADE_PRICES,
    LEVEL_LABELS,
    PLAYER_CONFIG,
    POWERUP_DURATIONS,
    POWERUP_TYPES,
    UPGRADE_CATEGORIES,
    UPGRADE_PRICES,
} from './config.js';
import { CHARACTERS, getCharacterById } from './characters.js';

export class EconomyManager {
    constructor(storage) {
        this.storage = storage;
        // Ensure any characters qualified by current lifetime score are unlocked
        this.evaluateCharacterUnlocks();
    }

    getCareer() {
        return { ...this.storage.getSave().career };
    }

    getPlayerLevelInfo() {
        const score = this.storage.getSave().career.lifetimeScore;
        // Progressive level curve: Level 1 = 0..1999, Level 2 = 2000..4999, etc.
        let level = 1;
        let threshold = 2000;
        let prevThreshold = 0;
        while (score >= threshold && level < 50) {
            level++;
            prevThreshold = threshold;
            threshold += Math.round(2000 * Math.pow(1.22, level - 1));
        }
        const span = Math.max(1, threshold - prevThreshold);
        const progressPct = Math.min(100, Math.max(0, ((score - prevThreshold) / span) * 100));

        const rankTitles = ['STREET ROOKIE', 'NEON RUNNER', 'GRID DRIFTER', 'CYBER ACE', 'SYNDICATE LEGEND'];
        const rank = rankTitles[Math.min(rankTitles.length - 1, Math.floor((level - 1) / 3))];

        return {
            level,
            rank,
            currentScore: score,
            nextLevelScore: threshold,
            progressPct,
        };
    }

    getSelectedCharacterId() {
        return this.storage.getSave().characters.selectedId;
    }

    getSelectedCharacter() {
        return getCharacterById(this.getSelectedCharacterId());
    }

    isCharacterUnlocked(charId) {
        return this.storage.getSave().characters.unlockedIds.includes(charId);
    }

    getCharacterAbilityLevel(charId) {
        return this.storage.getSave().characters.abilityLevels[charId] || 1;
    }

    selectCharacter(charId) {
        if (!this.isCharacterUnlocked(charId)) return false;
        this.storage.getSave().characters.selectedId = charId;
        this.storage.save();
        return true;
    }

    evaluateCharacterUnlocks() {
        const save = this.storage.getSave();
        const lifetime = save.career.lifetimeScore;
        const newlyUnlocked = [];

        for (const c of CHARACTERS) {
            if (lifetime >= c.unlockScore && !save.characters.unlockedIds.includes(c.id)) {
                save.characters.unlockedIds.push(c.id);
                newlyUnlocked.push(c);
            }
        }

        if (newlyUnlocked.length > 0) {
            this.storage.save();
        }
        return newlyUnlocked;
    }

    getGlobalUpgradeLevel(categoryId) {
        return this.storage.getSave().globalUpgrades[categoryId] || 1;
    }

    getUpgradeDisplayInfo(categoryId) {
        const cat = UPGRADE_CATEGORIES.find((c) => c.id === categoryId);
        if (!cat) return null;

        const level = this.getGlobalUpgradeLevel(categoryId);
        const isMax = level >= cat.maxLevel;
        const price = isMax ? null : UPGRADE_PRICES[level];

        const formatVal = (lvl) => {
            const val = cat.baseValue + (lvl - 1) * cat.perLevelBonus;
            return cat.unit === 's' ? `${val.toFixed(1)}s` : `${Math.round(val)}%`;
        };

        return {
            ...cat,
            level,
            levelLabel: LEVEL_LABELS[level - 1] || `Lv.${level}`,
            isMax,
            price,
            currentValueText: formatVal(level),
            nextValueText: isMax ? 'MAXED' : formatVal(level + 1),
        };
    }

    purchaseGlobalUpgrade(categoryId) {
        const info = this.getUpgradeDisplayInfo(categoryId);
        if (!info) return { ok: false, reason: 'Invalid upgrade category.' };
        if (info.isMax) return { ok: false, reason: `${info.name} is already at Maximum Level!` };

        const save = this.storage.getSave();
        if (save.career.coinsBalance < info.price) {
            return {
                ok: false,
                reason: `Need ${(info.price - save.career.coinsBalance).toLocaleString()} more coins!`,
            };
        }

        save.career.coinsBalance -= info.price;
        save.career.totalCoinsSpent += info.price;
        save.globalUpgrades[categoryId] = info.level + 1;
        this.storage.save();

        return {
            ok: true,
            newLevel: save.globalUpgrades[categoryId],
            pricePaid: info.price,
            category: info,
        };
    }

    getCharacterAbilityUpgradeInfo(charId) {
        const char = getCharacterById(charId);
        const level = this.getCharacterAbilityLevel(char.id);
        const isMax = level >= 5;
        const price = isMax ? null : ABILITY_UPGRADE_PRICES[level];
        const unlocked = this.isCharacterUnlocked(char.id);

        const bonusPct = Math.round((level - 1) * char.perLevelScale * 100);
        const nextBonusPct = Math.round(level * char.perLevelScale * 100);

        return {
            character: char,
            unlocked,
            level,
            levelLabel: LEVEL_LABELS[level - 1] || `Lv.${level}`,
            isMax,
            price,
            currentMasteryText: `+${bonusPct}% Mastery`,
            nextMasteryText: isMax ? 'MAXED' : `+${nextBonusPct}% Mastery`,
        };
    }

    purchaseCharacterAbilityUpgrade(charId) {
        const info = this.getCharacterAbilityUpgradeInfo(charId);
        if (!info.unlocked) return { ok: false, reason: `Unlock ${info.character.name} first!` };
        if (info.isMax) return { ok: false, reason: `${info.character.name}'s ability is already Maximum!` };

        const save = this.storage.getSave();
        if (save.career.coinsBalance < info.price) {
            return {
                ok: false,
                reason: `Need ${(info.price - save.career.coinsBalance).toLocaleString()} more coins!`,
            };
        }

        save.career.coinsBalance -= info.price;
        save.career.totalCoinsSpent += info.price;
        save.characters.abilityLevels[charId] = info.level + 1;
        this.storage.save();

        return {
            ok: true,
            newLevel: save.characters.abilityLevels[charId],
            pricePaid: info.price,
            character: info.character,
        };
    }

    grantCoins(amount) {
        const clean = Math.max(0, Math.floor(amount));
        if (clean === 0) return;
        const save = this.storage.getSave();
        save.career.coinsBalance += clean;
        save.career.totalCoinsEarned += clean;
        this.storage.save();
    }

    recordRunCompleted({ score, distance, coinsCollected }) {
        const save = this.storage.getSave();
        const cleanScore = Math.max(0, Math.floor(score));
        const cleanDist = Math.max(0, Math.floor(distance));
        const cleanCoins = Math.max(0, Math.floor(coinsCollected));

        const isNewBestRun = cleanScore > save.career.bestRunScore;
        const isNewBestDistance = cleanDist > save.career.bestDistance;

        save.career.lifetimeScore += cleanScore;
        save.career.bestRunScore = Math.max(save.career.bestRunScore, cleanScore);
        save.career.bestDistance = Math.max(save.career.bestDistance, cleanDist);
        save.career.totalCoinsEarned += cleanCoins;
        save.career.coinsBalance += cleanCoins;
        save.career.runsCompleted += 1;

        this.storage.save();
        const newlyUnlocked = this.evaluateCharacterUnlocks();

        return {
            career: this.getCareer(),
            isNewBestRun,
            isNewBestDistance,
            newlyUnlocked,
        };
    }

    /**
     * Computes live gameplay stats combining Global Upgrade Lab levels + Selected Character ability & level.
     */
    getEffectiveGameplayModifiers() {
        const char = this.getSelectedCharacter();
        const charLevel = this.getCharacterAbilityLevel(char.id);
        const masteryBonus = (charLevel - 1) * char.perLevelScale;

        const gSpeed = this.getGlobalUpgradeLevel('speedControl');
        const gMagnet = this.getGlobalUpgradeLevel('magnetPower');
        const gShield = this.getGlobalUpgradeLevel('shieldTech');
        const gJump = this.getGlobalUpgradeLevel('jumpSystem');
        const gBoost = this.getGlobalUpgradeLevel('boostEngine');
        const gCoin = this.getGlobalUpgradeLevel('coinBonus');

        const charAllPu = char.bonuses.allPowerUpMult * (char.id === 'phantom' || char.id === 'cyberx' ? 1 + masteryBonus : 1);

        const laneSwitchSpeed =
            PLAYER_CONFIG.LANE_SWITCH_SPEED *
            (1 + (gSpeed - 1) * 0.09) *
            (char.bonuses.laneSwitchMult + (char.id === 'vex' || char.id === 'cyberx' ? masteryBonus : 0));

        const jumpVelocity =
            PLAYER_CONFIG.JUMP_VELOCITY *
            (1 + (gJump - 1) * 0.032) *
            (char.bonuses.jumpControlMult + (char.id === 'akira' ? masteryBonus * 0.8 : 0));

        const powerUpDurations = {
            [POWERUP_TYPES.MAGNET]:
                (POWERUP_DURATIONS[POWERUP_TYPES.MAGNET] + (gMagnet - 1) * 1.5) *
                (char.bonuses.magnetMult + (char.id === 'kira' ? masteryBonus : 0)) *
                charAllPu,
            [POWERUP_TYPES.SHIELD]:
                (POWERUP_DURATIONS[POWERUP_TYPES.SHIELD] + (gShield - 1) * 2.0) *
                (char.bonuses.shieldMult + (char.id === 'zero' ? masteryBonus : 0)) *
                charAllPu,
            [POWERUP_TYPES.SPEED_BOOST]:
                (POWERUP_DURATIONS[POWERUP_TYPES.SPEED_BOOST] + (gBoost - 1) * 0.9) *
                (char.bonuses.boostMult + (char.id === 'ryder' ? masteryBonus : 0)) *
                charAllPu,
            [POWERUP_TYPES.COIN_MULTIPLIER]:
                POWERUP_DURATIONS[POWERUP_TYPES.COIN_MULTIPLIER] * charAllPu,
        };

        const coinBonusMultiplier =
            (1 + (gCoin - 1) * 0.12) *
            (char.bonuses.coinBonusMult + (char.id === 'nova' ? masteryBonus : 0));

        const recoveryInvulnBonus =
            char.id === 'ghost' ? 1.0 + masteryBonus * 3.0 : 1.0;

        return {
            characterId: char.id,
            laneSwitchSpeed,
            jumpVelocity,
            powerUpDurations,
            coinBonusMultiplier,
            recoveryCharges: char.bonuses.recoveryCharges,
            recoveryInvulnBonus,
            slideDurationScale: char.id === 'ghost' ? Math.max(0.72, 1 - masteryBonus) : 1.0,
        };
    }
}
