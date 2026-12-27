/**
 * Daily & Weekly Missions System for TRACKRUNNER.
 * Tracks real gameplay progress (coins, distance, obstacles avoided, runs, total score, characters used),
 * prevents duplicate claims, and awards persistent coin rewards.
 */

export const DAILY_MISSION_DEFS = Object.freeze([
    {
        id: 'daily_coins_100',
        title: 'Neon Harvest',
        desc: 'Collect 100 coins',
        target: 100,
        rewardCoins: 350,
    },
    {
        id: 'daily_dist_1000',
        title: 'Cyber Marathon',
        desc: 'Run 1,000 meters',
        target: 1000,
        rewardCoins: 400,
    },
    {
        id: 'daily_avoid_20',
        title: 'Reflex Master',
        desc: 'Avoid 20 obstacles',
        target: 20,
        rewardCoins: 350,
    },
    {
        id: 'daily_runs_3',
        title: 'Grid Routine',
        desc: 'Complete 3 runs',
        target: 3,
        rewardCoins: 450,
    },
]);

export const WEEKLY_MISSION_DEFS = Object.freeze([
    {
        id: 'weekly_score_10000',
        title: 'High Voltage',
        desc: 'Achieve 10,000 total score',
        target: 10000,
        rewardCoins: 1200,
    },
    {
        id: 'weekly_coins_1000',
        title: 'Syndicate Vault',
        desc: 'Collect 1,000 coins',
        target: 1000,
        rewardCoins: 1500,
    },
    {
        id: 'weekly_chars_3',
        title: 'Squad Versatility',
        desc: 'Play using 3 different characters',
        target: 3,
        rewardCoins: 1800,
    },
]);

export class MissionManager {
    constructor(storage, economy) {
        this.storage = storage;
        this.economy = economy;
    }

    getDailyMissions() {
        const state = this.storage.getSave().missions.daily;
        return DAILY_MISSION_DEFS.map((def) => {
            const st = state[def.id] || { progress: 0, claimed: false };
            const clamped = Math.min(def.target, st.progress);
            return {
                ...def,
                progress: clamped,
                completed: clamped >= def.target,
                claimed: Boolean(st.claimed),
            };
        });
    }

    getWeeklyMissions() {
        const state = this.storage.getSave().missions.weekly;
        return WEEKLY_MISSION_DEFS.map((def) => {
            const st = state[def.id] || { progress: 0, claimed: false };
            const clamped = Math.min(def.target, st.progress);
            return {
                ...def,
                progress: clamped,
                completed: clamped >= def.target,
                claimed: Boolean(st.claimed),
            };
        });
    }

    getSummary() {
        const daily = this.getDailyMissions();
        const weekly = this.getWeeklyMissions();
        const dailyCompleted = daily.filter((m) => m.completed).length;
        const claimableCount = [...daily, ...weekly].filter((m) => m.completed && !m.claimed).length;
        return {
            dailyCompleted,
            dailyTotal: daily.length,
            claimableCount,
        };
    }

    /**
     * Records live/completed run progress accurately across all daily & weekly missions.
     */
    recordRunProgress({ score, distance, coinsCollected, obstaclesAvoided, characterId }) {
        const save = this.storage.getSave();
        const daily = save.missions.daily;
        const weekly = save.missions.weekly;

        const cleanScore = Math.max(0, Math.floor(score));
        const cleanDist = Math.max(0, Math.floor(distance));
        const cleanCoins = Math.max(0, Math.floor(coinsCollected));
        const cleanAvoided = Math.max(0, Math.floor(obstaclesAvoided));

        daily.daily_coins_100.progress += cleanCoins;
        daily.daily_dist_1000.progress += cleanDist;
        daily.daily_avoid_20.progress += cleanAvoided;
        daily.daily_runs_3.progress += 1;

        weekly.weekly_score_10000.progress += cleanScore;
        weekly.weekly_coins_1000.progress += cleanCoins;

        if (characterId) {
            const used = weekly.weekly_chars_3.charsUsed || [];
            if (!used.includes(characterId)) {
                used.push(characterId);
                weekly.weekly_chars_3.charsUsed = used;
            }
            weekly.weekly_chars_3.progress = used.length;
        }

        save.career.totalObstaclesAvoided += cleanAvoided;
        this.storage.save();
    }

    claimReward(missionId) {
        const save = this.storage.getSave();
        const allDefs = [...DAILY_MISSION_DEFS, ...WEEKLY_MISSION_DEFS];
        const def = allDefs.find((d) => d.id === missionId);
        if (!def) return { ok: false, reason: 'Mission not found.' };

        const bucket = save.missions.daily[missionId] ? save.missions.daily : save.missions.weekly;
        const entry = bucket[missionId];
        if (!entry) return { ok: false, reason: 'Mission entry missing.' };
        if (entry.claimed) return { ok: false, reason: 'Reward already claimed!' };
        if (entry.progress < def.target) return { ok: false, reason: 'Mission not yet completed!' };

        entry.claimed = true;
        this.economy.grantCoins(def.rewardCoins);
        this.storage.save();

        return {
            ok: true,
            rewardCoins: def.rewardCoins,
            mission: def,
        };
    }
}
