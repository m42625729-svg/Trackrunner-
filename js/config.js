/**
 * Central configuration for TRACKRUNNER ("Welcome to the Cyberfunk World.").
 * Defines states, lobby sections, 3-lane physics, 3 City Zones, Upgrade Lab curves,
 * power-ups, graphics presets, and save versioning.
 */

export const GAME_STATES = Object.freeze({
    DASHBOARD: 'DASHBOARD',
    COUNTDOWN: 'COUNTDOWN',
    PLAYING: 'PLAYING',
    PAUSED: 'PAUSED',
    GAME_OVER: 'GAME_OVER',
});

export const LOBBY_SECTIONS = Object.freeze({
    HOME: 'HOME',
    PLAY: 'PLAY',
    CHARACTERS: 'CHARACTERS',
    UPGRADES: 'UPGRADES',
    MISSIONS: 'MISSIONS',
    SETTINGS: 'SETTINGS',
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
    LANE_SWITCH_SPEED: 15.0,
    JUMP_VELOCITY: 16.2,
    GRAVITY: -43.5,
    FAST_FALL_GRAVITY: -82.0,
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
    MAX_SPEED: 52.0,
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
    GREEN: 0x10ff88,
    BLACK: 0x04040c,
});

export const CITY_ZONES = Object.freeze([
    {
        id: 'NEON_DISTRICT',
        name: 'NEON DISTRICT',
        subtitle: 'Sector 01 • Cyber Plaza',
        skyTop: 0x030512,
        skyMid: 0x0e1842,
        skyHorizon: 0x093a66,
        fogColor: 0x0a1c3d,
        accentA: 0x00f5ff,
        accentB: 0x2563ff,
        hemiSky: 0x38bdf8,
        hemiGround: 0x140d33,
        tunnelOpacity: 0,
    },
    {
        id: 'PURPLE_UNDERGROUND',
        name: 'PURPLE UNDERGROUND',
        subtitle: 'Sector 04 • Sub-Rail Tunnel',
        skyTop: 0x070210,
        skyMid: 0x240840,
        skyHorizon: 0x450b5e,
        fogColor: 0x210838,
        accentA: 0xc026d3,
        accentB: 0xff00a8,
        hemiSky: 0xd946ef,
        hemiGround: 0x1b052b,
        tunnelOpacity: 1,
    },
    {
        id: 'CYBER_INDUSTRIAL',
        name: 'CYBER INDUSTRIAL',
        subtitle: 'Sector 09 • Reactor Foundry',
        skyTop: 0x090405,
        skyMid: 0x290c14,
        skyHorizon: 0x5c1d0c,
        fogColor: 0x260c0c,
        accentA: 0xff7b00,
        accentB: 0xff2a5f,
        hemiSky: 0xfb923c,
        hemiGround: 0x1f080d,
        tunnelOpacity: 0,
    },
]);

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
        color: 0xa855f7,
        hex: '#a855f7',
        description: 'Doubles all coin rewards & points',
    },
});

export const OBSTACLE_TYPES = Object.freeze({
    // Ground Obstacles
    LOW_BARRIER: 'LOW_BARRIER',
    ROAD_BARRICADE: 'ROAD_BARRICADE',
    INDUSTRIAL_CONTAINER: 'INDUSTRIAL_CONTAINER',
    CONSTRUCTION_EQUIPMENT: 'CONSTRUCTION_EQUIPMENT',
    DAMAGED_VEHICLE: 'DAMAGED_VEHICLE',
    AUTONOMOUS_CAR: 'AUTONOMOUS_CAR',
    TRANSPORT_TRAIN: 'TRANSPORT_TRAIN',

    // Overhead Obstacles (Slide Under)
    OVERHEAD_GATE: 'OVERHEAD_GATE',
    OVERHEAD_BARRIER: 'OVERHEAD_BARRIER',
    LOW_HANGING_STRUCTURE: 'LOW_HANGING_STRUCTURE',
    OVERHEAD_ROAD_SIGN: 'OVERHEAD_ROAD_SIGN',

    // Dynamic Flying Obstacles
    FLYING_DRONE: 'FLYING_DRONE',
    HOVER_CAR: 'HOVER_CAR',
    FLYING_ROBOT: 'FLYING_ROBOT',
    SURVEILLANCE_POD: 'SURVEILLANCE_POD',
    AERIAL_TRAFFIC: 'AERIAL_TRAFFIC',
    HOVER_BARRIER: 'HOVER_BARRIER',
});

export const UPGRADE_CATEGORIES = Object.freeze([
    {
        id: 'speedControl',
        name: 'SPEED CONTROL',
        desc: 'Improves lane switching responsiveness and lateral agility.',
        unit: '%',
        baseValue: 100,
        perLevelBonus: 9,
        maxLevel: 5,
    },
    {
        id: 'magnetPower',
        name: 'MAGNET POWER',
        desc: 'Increases Coin Magnet pull duration.',
        unit: 's',
        baseValue: 8.5,
        perLevelBonus: 1.5,
        maxLevel: 5,
    },
    {
        id: 'shieldTech',
        name: 'SHIELD TECHNOLOGY',
        desc: 'Extends protective Energy Shield active duration.',
        unit: 's',
        baseValue: 12.0,
        perLevelBonus: 2.0,
        maxLevel: 5,
    },
    {
        id: 'jumpSystem',
        name: 'JUMP SYSTEM',
        desc: 'Improves jump lift control and mid-air responsiveness.',
        unit: '%',
        baseValue: 100,
        perLevelBonus: 5,
        maxLevel: 5,
    },
    {
        id: 'boostEngine',
        name: 'BOOST ENGINE',
        desc: 'Extends Hyper Speed Boost duration.',
        unit: 's',
        baseValue: 5.2,
        perLevelBonus: 0.9,
        maxLevel: 5,
    },
    {
        id: 'coinBonus',
        name: 'COIN BONUS',
        desc: 'Increases bonus coin yield from runs and pickups.',
        unit: '%',
        baseValue: 100,
        perLevelBonus: 12,
        maxLevel: 5,
    },
]);

export const UPGRADE_PRICES = Object.freeze([0, 500, 1000, 2000, 3500]); // index = current level (1->2 is 500, ..., 4->5 is 3500)
export const ABILITY_UPGRADE_PRICES = Object.freeze([0, 600, 1200, 2400, 4000]);

export const LEVEL_LABELS = Object.freeze(['Default', 'Improved', 'Advanced', 'Elite', 'Maximum']);

export const WORLD_CONFIG = Object.freeze({
    SEGMENT_LENGTH: 24,
    SEGMENT_COUNT: 11,
    SPAWN_Z: -200,
    DESPAWN_Z: 24,
    PLAYER_Z: 0,
    ZONE_DISTANCE_STEP: 350,
});

export const GRAPHICS_PRESETS = Object.freeze({
    low: {
        label: 'Low',
        maxPixelRatio: 1.0,
        shadows: false,
        shadowMapSize: 512,
        bloom: false,
        bloomStrength: 0.0,
        rainCount: 280,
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
        bloomStrength: 0.34,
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
        bloomStrength: 0.44,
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
        bloomStrength: 0.54,
        rainCount: 1300,
        mistEnabled: true,
        lightShafts: true,
        dynamicPointLight: true,
        fogDensity: 0.0065,
        particleMultiplier: 1.35,
        antialias: true,
    },
});

export const SAVE_VERSION = 2;

export const STORAGE_KEYS = Object.freeze({
    SAVE: 'trackrunner_save_v2',
    LEGACY_PROGRESS: 'trackrunner_progress_v1',
    LEGACY_SETTINGS: 'trackrunner_settings_v1',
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
