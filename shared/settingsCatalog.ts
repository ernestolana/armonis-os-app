import type { OSSettingKey, OSSettingsState } from './types.js';

export type SettingCategoryId =
  | 'sound'
  | 'display'
  | 'power'
  | 'home'
  | 'connectivity'
  | 'voice'
  | 'system';

export type SettingControlKind = 'slider' | 'toggle' | 'choice' | 'color' | 'action';

export interface SettingsCatalogEntry {
  key: OSSettingKey;
  category: SettingCategoryId;
  label: string;
  description: string;
  controlKind: SettingControlKind;
  exampleCommands: string[];
  choices?: Array<{ value: string; label: string }>;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
}

export interface SettingCategoryMeta {
  id: SettingCategoryId;
  title: string;
  subtitle: string;
}

export const DEFAULT_OS_SETTINGS: OSSettingsState = {
  volume: 70,
  lastNonZeroVolume: 70,
  brightness: 95,
  backgroundColor: '#0b0e18',
  ambientGradient: null,
  dnd: false,
  voiceReplies: false,
  haptics: true,
  nightShift: false,
  textScale: 'standard',
  highContrast: false,
  reduceMotion: false,
  grayscale: false,
  showBatteryOnHome: false,
  batterySaver: false,
  keepScreenAwake: false,
  clockFormat: '24h',
  showSeconds: false,
  showDate: true,
  showStatusIndicators: false,
  wifi: true,
  bluetooth: true,
  airplaneMode: false,
  mobileData: true,
  locationServices: true,
  speechPauseMs: 2500,
  speechLanguage: 'en-US',
  keyboardNumbersRow: false,
  flashlight: false,
  eyesFreeMode: false,
};

export const SETTING_CATEGORIES: SettingCategoryMeta[] = [
  { id: 'sound', title: 'Sound & Focus', subtitle: 'Volume, silence, spoken prompts, and haptics' },
  { id: 'display', title: 'Display & Canvas', subtitle: 'Brightness, ambient mood, night warmth, and legibility' },
  { id: 'power', title: 'Battery & Power', subtitle: 'Charge telemetry, home badge, low power, and wake lock' },
  { id: 'home', title: 'Home & Clock', subtitle: 'Clock format, seconds, date, and status indicators' },
  { id: 'connectivity', title: 'Connectivity', subtitle: 'Wi-Fi, Bluetooth, cellular, GPS, and airplane mode' },
  { id: 'voice', title: 'Voice & Input', subtitle: 'Speech pause timing, recognition language, and keyboard' },
  { id: 'system', title: 'Utilities & System', subtitle: 'Screen flashlight, catalog, and factory reset' },
];

export const OS_SETTINGS_CATALOG: SettingsCatalogEntry[] = [
  // Sound & Focus
  {
    key: 'volume',
    category: 'sound',
    label: 'Master Volume',
    description: 'Controls media playback and spoken prompt gain.',
    controlKind: 'slider',
    min: 0,
    max: 100,
    step: 5,
    unit: '%',
    exampleCommands: ['Volume to 50%', 'Turn volume up', 'Mute volume'],
  },
  {
    key: 'dnd',
    category: 'sound',
    label: 'Do Not Disturb',
    description: 'Hides background service notifications on the home screen.',
    controlKind: 'toggle',
    exampleCommands: ['Turn on Do Not Disturb', 'Disable Do Not Disturb'],
  },
  {
    key: 'voice_replies',
    category: 'sound',
    label: 'Spoken Clarifications',
    description: 'Reads clarifying questions and knowledge answers aloud.',
    controlKind: 'toggle',
    exampleCommands: ['Turn off voice replies', 'Enable spoken replies'],
  },
  {
    key: 'haptics',
    category: 'sound',
    label: 'Tactile Haptics',
    description: 'Subtle vibration feedback on supported mobile devices.',
    controlKind: 'toggle',
    exampleCommands: ['Turn off haptics', 'Enable vibration feedback'],
  },
  {
    key: 'eyes_free_mode',
    category: 'sound',
    label: 'Eyes-Free Mode',
    description: 'Boosts text size, high contrast, spoken confirmations, haptic patterns, and 1-tap scene narration.',
    controlKind: 'toggle',
    exampleCommands: ['Enable Eyes-Free Mode', 'Accessibility narrator on'],
  },

  // Display & Canvas
  {
    key: 'brightness',
    category: 'display',
    label: 'Screen Brightness',
    description: 'Adjusts overall display luminance from 20% to 100%.',
    controlKind: 'slider',
    min: 20,
    max: 100,
    step: 5,
    unit: '%',
    exampleCommands: ['Brightness to 75%', 'Dim the screen', 'Max brightness'],
  },
  {
    key: 'background_color',
    category: 'display',
    label: 'Ambient Canvas',
    description: 'Sets solid color or procedural atmospheric gradient.',
    controlKind: 'color',
    exampleCommands: ['Background to deep ocean', 'Ambient aurora canvas', 'Background to obsidian'],
  },
  {
    key: 'night_shift',
    category: 'display',
    label: 'Night Shift',
    description: 'Applies a warm amber blue-light filter for evening viewing.',
    controlKind: 'toggle',
    exampleCommands: ['Turn on Night Shift', 'Disable blue light filter'],
  },
  {
    key: 'text_scale',
    category: 'display',
    label: 'Text Size',
    description: 'Scales typography across the OS for comfort or density.',
    controlKind: 'choice',
    choices: [
      { value: 'compact', label: 'Compact' },
      { value: 'standard', label: 'Standard' },
      { value: 'large', label: 'Large' },
    ],
    exampleCommands: ['Make text larger', 'Set text size to compact', 'Default text size'],
  },
  {
    key: 'high_contrast',
    category: 'display',
    label: 'High Contrast',
    description: 'Boosts visual contrast and text clarity across surfaces.',
    controlKind: 'toggle',
    exampleCommands: ['Enable high contrast', 'Turn off high contrast'],
  },
  {
    key: 'grayscale',
    category: 'display',
    label: 'Grayscale Mode',
    description: 'Switches the entire display to distraction-free monochrome.',
    controlKind: 'toggle',
    exampleCommands: ['Turn on grayscale', 'Exit monochrome mode'],
  },
  {
    key: 'reduce_motion',
    category: 'display',
    label: 'Reduce Motion',
    description: 'Calms orbital ring, ripple, and transition animations.',
    controlKind: 'toggle',
    exampleCommands: ['Reduce motion', 'Turn animations back on'],
  },

  // Battery & Power
  {
    key: 'check_battery',
    category: 'power',
    label: 'Check Battery Status',
    description: 'Inspects live state of charge, charging status, and time left.',
    controlKind: 'action',
    exampleCommands: ['Check battery', 'What is my battery level?'],
  },
  {
    key: 'show_battery_on_home',
    category: 'power',
    label: 'Battery on Home Screen',
    description: 'Shows or hides live state of charge on the home screen.',
    controlKind: 'toggle',
    exampleCommands: ['Show battery on home screen', 'Hide battery percentage'],
  },
  {
    key: 'battery_saver',
    category: 'power',
    label: 'Battery Saver',
    description: 'Caps brightness and reduces animations to extend charge.',
    controlKind: 'toggle',
    exampleCommands: ['Turn on battery saver', 'Disable low power mode'],
  },
  {
    key: 'keep_screen_awake',
    category: 'power',
    label: 'Keep Screen Awake',
    description: 'Holds a screen wake lock so the display does not dim or sleep.',
    controlKind: 'toggle',
    exampleCommands: ['Keep screen awake', 'Allow screen to sleep'],
  },

  // Home & Clock
  {
    key: 'clock_format',
    category: 'home',
    label: 'Clock Format',
    description: 'Switches the home clock between 24-hour and 12-hour time.',
    controlKind: 'choice',
    choices: [
      { value: '24h', label: '24h' },
      { value: '12h', label: '12h' },
    ],
    exampleCommands: ['Switch to 12-hour clock', 'Use 24-hour time'],
  },
  {
    key: 'show_seconds',
    category: 'home',
    label: 'Clock Seconds',
    description: 'Displays or hides live ticking seconds on the home clock.',
    controlKind: 'toggle',
    exampleCommands: ['Show seconds on clock', 'Hide clock seconds'],
  },
  {
    key: 'show_date',
    category: 'home',
    label: 'Home Screen Date',
    description: 'Shows or hides the weekday and date beneath the clock.',
    controlKind: 'toggle',
    exampleCommands: ['Hide date on home screen', 'Show the date'],
  },
  {
    key: 'show_status_indicators',
    category: 'home',
    label: 'Home Status Strip',
    description: 'Displays quiet icons for active modes and radios at the top.',
    controlKind: 'toggle',
    exampleCommands: ['Show status bar', 'Hide status indicators'],
  },

  // Connectivity
  {
    key: 'wifi',
    category: 'connectivity',
    label: 'Wi-Fi',
    description: 'Toggles wireless network connectivity.',
    controlKind: 'toggle',
    exampleCommands: ['Turn off Wi-Fi', 'Enable Wi-Fi'],
  },
  {
    key: 'bluetooth',
    category: 'connectivity',
    label: 'Bluetooth',
    description: 'Toggles wireless audio and peripheral radio.',
    controlKind: 'toggle',
    exampleCommands: ['Turn on Bluetooth', 'Disable Bluetooth'],
  },
  {
    key: 'airplane_mode',
    category: 'connectivity',
    label: 'Airplane Mode',
    description: 'Suspends Wi-Fi, Bluetooth, and mobile data in one step.',
    controlKind: 'toggle',
    exampleCommands: ['Turn on airplane mode', 'Disable flight mode'],
  },
  {
    key: 'mobile_data',
    category: 'connectivity',
    label: 'Mobile Data',
    description: 'Controls cellular data connectivity.',
    controlKind: 'toggle',
    exampleCommands: ['Turn off mobile data', 'Enable cellular data'],
  },
  {
    key: 'location_services',
    category: 'connectivity',
    label: 'Location Services',
    description: 'Controls GPS access for maps and ride dispatch.',
    controlKind: 'toggle',
    exampleCommands: ['Turn off location', 'Enable GPS'],
  },

  // Voice & Input
  {
    key: 'speech_pause_ms',
    category: 'voice',
    label: 'Voice Pause Delay',
    description: 'Silence duration before spoken commands execute automatically.',
    controlKind: 'slider',
    min: 1500,
    max: 4000,
    step: 500,
    unit: 'ms',
    exampleCommands: ['Set voice pause to 3 seconds', 'Voice pause 2 seconds'],
  },
  {
    key: 'speech_language',
    category: 'voice',
    label: 'Voice Language',
    description: 'Language used for live speech recognition.',
    controlKind: 'choice',
    choices: [
      { value: 'en-US', label: 'English' },
      { value: 'es-ES', label: 'Español' },
      { value: 'fr-FR', label: 'Français' },
      { value: 'de-DE', label: 'Deutsch' },
      { value: 'pt-BR', label: 'Português' },
      { value: 'it-IT', label: 'Italiano' },
    ],
    exampleCommands: ['Switch voice language to Spanish', 'Voice language English'],
  },
  {
    key: 'keyboard_numbers_row',
    category: 'voice',
    label: 'Keyboard Numbers Row',
    description: 'Keeps digits 1–0 visible on the borderless edit keyboard.',
    controlKind: 'toggle',
    exampleCommands: ['Show keyboard numbers row', 'Hide number row'],
  },

  // Utilities & System
  {
    key: 'flashlight',
    category: 'system',
    label: 'Screen Flashlight',
    description: 'Turns the display into a full-brightness pure white torch.',
    controlKind: 'toggle',
    exampleCommands: ['Turn on flashlight', 'Turn off torch'],
  },
  {
    key: 'reset_settings',
    category: 'system',
    label: 'Reset All Settings',
    description: 'Restores every OS preference back to factory defaults.',
    controlKind: 'action',
    exampleCommands: ['Reset all settings', 'Restore default settings'],
  },
];

export const ALL_SETTING_KEYS: OSSettingKey[] = [
  'volume',
  'mute',
  'brightness',
  'background_color',
  'wallpaper_prompt',
  'dnd',
  'voice_replies',
  'haptics',
  'night_shift',
  'text_scale',
  'high_contrast',
  'reduce_motion',
  'grayscale',
  'check_battery',
  'show_battery_on_home',
  'battery_saver',
  'keep_screen_awake',
  'clock_format',
  'show_seconds',
  'show_date',
  'show_status_indicators',
  'wifi',
  'bluetooth',
  'airplane_mode',
  'mobile_data',
  'location_services',
  'speech_pause_ms',
  'speech_language',
  'keyboard_numbers_row',
  'flashlight',
  'eyes_free_mode',
  'open_settings_catalog',
  'reset_settings',
];
