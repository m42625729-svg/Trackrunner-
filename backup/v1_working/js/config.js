/**
 * Central configuration constants for TRACKRUNNER.
 * Keeps lane coordinates, physics tuning, visual palettes, and graphics presets consistent.
 */

export const GAME_STATES = Object.freeze({
    MENU: 'MENU',
    COUNTDOWN: 'COUNTDOWN',
    PLAYING: 'PLAYING',
    PAUSED: 'PAUSED',
    GAME_OVER: 'GAME_OVER',
});

export const LANES = Object.freeze({
    LEFT: -1,
    CENTER: 0,
    RIGHT: 1,
    POSITIONS: [-3.2, 0, 3.2],
    WIDTH: 3.2,
    ROAD_WIDTH: 11.4,
});

export const PLAYER_CONFIG = Object.freeze({
    LANE_SWITCH_SPEED: 15.5,
    JUMP_VELOCITY: 16.2,
    GRAVITY: -43.0,
    FAST_FALL_GRAVITY: -78.0,
    SLIDE_DURATION: 0.72,
    RUN_CYCLE_SPEED: 0.56,
    HITBOX_HALF_WIDTH: 0.38,
    HITBOX_HALF_DEPTH: 0.38,
    STAND_HEIGHT: 1.88,
    SLIDE_HEIGHT: 0.84,
    INVULN_AFTER_SHIELD: 1.05,
});

export const SPEED_CONFIG = Object.freeze({
    BASE_SPEED: 22.0,
    MAX_SPEED: 48.0,
    RAMP_RATE: 0.022,
    BOOST_MULTIPLIER: 1.38,
    METERS_PER_UNIT: 0.85,
    MENU_CRUISE_SPEED: 11.0,
});

export const SCORING_CONFIG = Object.freeze({
    POINTS_PER_METER: 10,
    COIN_BASE_POINTS: 25,
    POWERUP_COLLECT_POINTS: 50,
    BOOST_SCORE_MULTIPLIER: 1.5,
});

export const POWERUP_TYPES = Object.freeze({
    MAGNET: 'MAGNET',
    SHIELD: 'SHIELD',
    SPEED_BOOST: 'SPEED_BOOST',
    COIN_MULTIPLIER: 'COIN_MULTIPLIER',
});

export const POWERUP_DURATIONS = Object.freeze({
    [POWERUP_TYPES.MAGNET]: 8.5,
    [POWERUP_TYPES.SHIELD]: 12.0,
    [POWERUP_TYPES.SPEED_BOOST]: 5.2,
    [POWERUP_TYPES.COIN_MULTIPLIER]: 10.0,
});

export const POWERUP_META = Object.freeze({
    [POWERUP_TYPES.MAGNET]: {
        label: 'MAGNET',
        color: 0xe84aff,
        hex: '#e84aff',
        description: 'Pulls nearby coins straight to you',
    },
    [POWERUP_TYPES.SHIELD]: {
        label: 'SHIELD',
        color: 0x00f5d4,
        hex: '#00f5d4',
        description: 'Absorbs one obstacle collision',
    },
    [POWERUP_TYPES.SPEED_BOOST]: {
        label: 'HYPER BOOST',
        color: 0xffa62b,
        hex: '#ffa62b',
        description: 'Temporary speed rush & bonus score',
    },
    [POWERUP_TYPES.COIN_MULTIPLIER]: {
        label: '2X COINS',
        color: 0x38bdf8,
        hex: '#38bdf8',
        description: 'Doubles all coin rewards & points',
    },
});

export const OBSTACLE_TYPES = Object.freeze({
    LOW_BARRIER: 'LOW_BARRIER',
    ROAD_BARRICADE: 'ROAD_BARRICADE',
    TRAFFIC_BLOCK: 'TRAFFIC_BLOCK',
    OVERHEAD_BARRIER: 'OVERHEAD_BARRIER',
    MOVING_OBSTACLE: 'MOVING_OBSTACLE',
});

export const WORLD_CONFIG = Object.freeze({
    SEGMENT_LENGTH: 24,
    SEGMENT_COUNT: 11,
    SPAWN_Z: -200,
    DESPAWN_Z: 22,
    PLAYER_Z: 0,
});

export const GRAPHICS_PRESETS = Object.freeze({
    low: {
        label: 'Low',
        maxPixelRatio: 1.0,
        shadows: false,
        shadowMapSize: 512,
        fogDensity: 0.0085,
        particleMultiplier: 0.45,
        antialias: false,
    },
    medium: {
        label: 'Medium',
        maxPixelRatio: 1.5,
        shadows: true,
        shadowMapSize: 1024,
        fogDensity: 0.0072,
        particleMultiplier: 0.8,
        antialias: true,
    },
    high: {
        label: 'High',
        maxPixelRatio: 2.0,
        shadows: true,
        shadowMapSize: 2048,
        fogDensity: 0.0064,
        particleMultiplier: 1.0,
        antialias: true,
    },
});

export const STORAGE_KEYS = Object.freeze({
    PROGRESS: 'trackrunner_progress_v1',
    SETTINGS: 'trackrunner_settings_v1',
});

export const DEFAULT_SETTINGS = Object.freeze({
    musicEnabled: true,
    sfxEnabled: true,
    musicVolume: 0.55,
    sfxVolume: 0.78,
    muted: false,
    graphicsQuality: 'high',
    showTouchControls: 'auto', // 'auto' | 'always' | 'off'
});
