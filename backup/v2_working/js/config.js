/**
 * Central configuration constants for TRACKRUNNER 2.0 - CYBERFUNK REBIRTH.
 * Defines game states, three-lane coordinates, physics tuning, Cyberfunk color palette,
 * obstacle/power-up definitions, and 4 graphics presets (LOW, MEDIUM, HIGH, ULTRA).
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
    JUMP_VELOCITY: 16.4,
    GRAVITY: -43.5,
    FAST_FALL_GRAVITY: -80.0,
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
    MAX_SPEED: 50.0,
    BOOST_MULTIPLIER: 1.38,
    METERS_PER_UNIT: 0.85,
    MENU_CRUISE_SPEED: 10.5,
});

export const SCORING_CONFIG = Object.freeze({
    POINTS_PER_METER: 10,
    COIN_BASE_POINTS: 25,
    POWERUP_COLLECT_POINTS: 50,
    BOOST_SCORE_MULTIPLIER: 1.5,
});

export const CYBERFUNK_PALETTE = Object.freeze({
    CYAN: 0x00f5ff,
    NEON_BLUE: 0x2563ff,
    ELECTRIC_BLUE: 0x38bdf8,
    PURPLE: 0x7b2cbf,
    DEEP_PURPLE: 0x1b0b3b,
    MAGENTA: 0xff00a8,
    PINK: 0xff2e93,
    ORANGE: 0xff7b00,
    BLACK: 0x04040c,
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
        color: 0xff00a8,
        hex: '#ff00a8',
        description: 'Pulls nearby coins straight to you',
    },
    [POWERUP_TYPES.SHIELD]: {
        label: 'SHIELD',
        color: 0x00f5ff,
        hex: '#00f5ff',
        description: 'Absorbs one obstacle collision',
    },
    [POWERUP_TYPES.SPEED_BOOST]: {
        label: 'HYPER BOOST',
        color: 0xff7b00,
        hex: '#ff7b00',
        description: 'Temporary speed rush & 1.5x score',
    },
    [POWERUP_TYPES.COIN_MULTIPLIER]: {
        label: '2X COINS',
        color: 0x8b5cf6,
        hex: '#a855f7',
        description: 'Doubles all coin rewards & points',
    },
});

export const OBSTACLE_TYPES = Object.freeze({
    LOW_BARRIER: 'LOW_BARRIER',
    ROAD_BARRICADE: 'ROAD_BARRICADE',
    INDUSTRIAL_BLOCK: 'INDUSTRIAL_BLOCK',
    TRAFFIC_BLOCK: 'TRAFFIC_BLOCK',
    OVERHEAD_BARRIER: 'OVERHEAD_BARRIER',
    MOVING_OBSTACLE: 'MOVING_OBSTACLE',
});

export const WORLD_CONFIG = Object.freeze({
    SEGMENT_LENGTH: 24,
    SEGMENT_COUNT: 11,
    SPAWN_Z: -200,
    DESPAWN_Z: 24,
    PLAYER_Z: 0,
});

export const GRAPHICS_PRESETS = Object.freeze({
    low: {
        label: 'Low',
        maxPixelRatio: 1.0,
        shadows: false,
        shadowMapSize: 512,
        bloom: false,
        bloomStrength: 0.0,
        rainCount: 300,
        mistEnabled: false,
        lightShafts: false,
        dynamicPointLight: false,
        fogDensity: 0.0092,
        particleMultiplier: 0.4,
        antialias: false,
    },
    medium: {
        label: 'Medium',
        maxPixelRatio: 1.35,
        shadows: true,
        shadowMapSize: 1024,
        bloom: true,
        bloomStrength: 0.36,
        rainCount: 550,
        mistEnabled: true,
        lightShafts: true,
        dynamicPointLight: false,
        fogDensity: 0.008,
        particleMultiplier: 0.75,
        antialias: true,
    },
    high: {
        label: 'High',
        maxPixelRatio: 1.75,
        shadows: true,
        shadowMapSize: 2048,
        bloom: true,
        bloomStrength: 0.46,
        rainCount: 900,
        mistEnabled: true,
        lightShafts: true,
        dynamicPointLight: true,
        fogDensity: 0.0072,
        particleMultiplier: 1.0,
        antialias: true,
    },
    ultra: {
        label: 'Ultra',
        maxPixelRatio: 2.0,
        shadows: true,
        shadowMapSize: 2048,
        bloom: true,
        bloomStrength: 0.56,
        rainCount: 1300,
        mistEnabled: true,
        lightShafts: true,
        dynamicPointLight: true,
        fogDensity: 0.0065,
        particleMultiplier: 1.35,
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
    ambienceEnabled: true,
    musicVolume: 0.5,
    sfxVolume: 0.82,
    muted: false,
    graphicsQuality: 'high',
    showTouchControls: 'auto',
});
