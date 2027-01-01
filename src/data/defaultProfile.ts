import type {
  VerbCategory,
  ConnectorProfile,
  ContactAffinity,
  MediaCatalogItem,
  MemoryVaultItem,
} from '../../shared/types';

export const MEMORY_VAULT_STORAGE_KEY = 'armonia_memory_vault_v1';

export const DEFAULT_MEMORY_VAULT: MemoryVaultItem[] = [
  {
    id: 'mem-flight-pass',
    title: 'Flight Boarding Pass',
    content: 'Flight LA-1482 to Quito, Gate B14, Boarding 18:40, Seat 07A',
    source: 'preset',
    createdAt: 1735689600000,
  },
  {
    id: 'mem-studio-wifi',
    title: 'Studio Wi-Fi & Door Code',
    content: 'Network: Armonia-Lab-5G, Wi-Fi code: Andes2027, Entry keypad: 4820',
    source: 'preset',
    createdAt: 1735693200000,
  },
];

export const DEFAULT_VERB_CATEGORIES: VerbCategory[] = [
  {
    id: 'connect',
    verb: 'Connect',
    samplePrompts: [
      "Tell my girlfriend I'm coming in 30 minutes",
      'Send a quick check-in to Carlos',
      'Start live interpreter',
    ],
  },
  {
    id: 'move',
    verb: 'Move',
    samplePrompts: [
      'Drive home',
      'I want to go home',
      'Find coffee shops nearby',
      'Show my ride',
      'Show my map',
    ],
  },
  {
    id: 'do',
    verb: 'Do',
    samplePrompts: [
      'Open workspace',
      'Move my 3pm review to tomorrow at 4pm, draft an email to Sofia with the update, and add prepare deck to my tasks',
      'Split a $148.60 dinner with 15% tip 4 ways',
      'Show me running actions',
      'Show settings catalog',
      'Check battery',
      'Turn on Night Shift',
    ],
  },
  {
    id: 'watch',
    verb: 'Watch',
    samplePrompts: [
      'Play lofi hip hop on YouTube',
      'Watch Blender Big Buck Bunny official on YouTube',
      'I want to watch Blue Forest Tales',
      'Watch Cosmos Odyssey',
    ],
  },
  {
    id: 'create',
    verb: 'Create',
    samplePrompts: [
      'Start visual co-pilot',
      'Share my screen with Armonía',
      'Open camera',
      'Take a selfie',
      'Record a video',
      'Capture a voice memo in FocusNotes',
    ],
  },
  {
    id: 'learn',
    verb: 'Learn',
    samplePrompts: [
      'Coach me through my camera',
      'Run a background research daemon on solid-state EV batteries vs LFP in 2027',
      'Live translate to Spanish',
      'Scan document with camera',
      'Latest news on solid-state batteries',
      'Summarize https://ai.google.dev',
      'Show kernel telemetry',
    ],
  },
  {
    id: 'plan',
    verb: 'Plan',
    samplePrompts: [
      'Heading home: dim screen, Night Shift on, and text Sofia my ETA',
      'What gate is my flight?',
      'Show my memory vault',
      'Add category Meditate',
      'Background color to obsidian',
    ],
  },
];

export const DEFAULT_CONNECTORS: ConnectorProfile[] = [
  {
    id: 'google-maps',
    name: 'Google Maps',
    verbId: 'move',
    connected: true,
    isPreferred: true,
    description: 'Turn-by-turn route guidance via Google Maps Platform',
  },
  {
    id: 'routeflow',
    name: 'RouteFlow Live',
    verbId: 'move',
    connected: true,
    description: 'Community real-time traffic and hazard routing',
  },
  {
    id: 'veloride',
    name: 'VeloRide',
    verbId: 'move',
    connected: true,
    description: 'On-demand background ride-hailing service',
  },
  {
    id: 'pulsechat',
    name: 'PulseChat',
    verbId: 'connect',
    connected: true,
    isPreferred: true,
    description: 'Encrypted instant messaging connector',
  },
  {
    id: 'directsms',
    name: 'DirectSMS',
    verbId: 'connect',
    connected: true,
    description: 'Carrier text messaging fallback',
  },
  {
    id: 'cinestream',
    name: 'CineStream',
    verbId: 'watch',
    connected: true,
    isPreferred: true,
    description: 'Primary 4K cinema streaming subscription',
  },
  {
    id: 'auravideo',
    name: 'AuraVideo+',
    verbId: 'watch',
    connected: true,
    description: 'Secondary connected streaming catalog',
  },
  {
    id: 'focusnotes',
    name: 'FocusNotes Cloud',
    verbId: 'create',
    connected: false,
    description: 'One-time OAuth cloud note and voice memo vault',
  },
];

export const DEFAULT_CONTACTS: ContactAffinity[] = [
  {
    id: 'c-sofia',
    name: 'Sofia',
    relation: 'girlfriend',
    preferredConnectorId: 'pulsechat',
    affinityScore: 0.94,
    handle: '@sofia.m',
  },
  {
    id: 'c-carlos',
    name: 'Carlos',
    relation: 'teammate',
    preferredConnectorId: 'directsms',
    affinityScore: 0.81,
    handle: '+1-555-0148',
  },
];

export const DEFAULT_MEDIA_CATALOG: MediaCatalogItem[] = [
  {
    id: 'm-forest-folk',
    title: 'Blue Forest Tales (Open Animated Feature)',
    aliases: ['blue forest tales', 'big buck bunny', 'animated movie', 'blue forest'],
    availableOn: ['cinestream', 'auravideo'],
    streamUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
    durationLabel: '9 min • CC-BY Open Cinema Stream',
    synopsis: 'Open-licensed animated showcase streamed seamlessly via your preferred CineStream connector.',
  },
  {
    id: 'm-sintel',
    title: 'Cosmos & Dragon Odyssey (Sintel Open Film)',
    aliases: ['cosmos odyssey', 'sintel', 'fantasy movie'],
    availableOn: ['cinestream', 'auravideo'],
    streamUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4',
    durationLabel: '14 min • CC-BY Open Cinema Stream',
    synopsis: 'Epic open-licensed animated short playing full-screen without app clutter.',
  },
];

export const DEFAULT_HOME_ADDRESS = 'Av. Cevallos & Mera, Ambato, Ecuador';
