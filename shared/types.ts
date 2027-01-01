export type SurfaceType = 'map' | 'ride' | 'message' | 'video' | 'generic';

export interface VerbCategory {
  id: string;
  verb: string;
  samplePrompts: string[];
  isCustom?: boolean;
}

export interface ConnectorProfile {
  id: string;
  name: string;
  verbId: string;
  connected: boolean;
  isPreferred?: boolean;
  description: string;
}

export interface ContactAffinity {
  id: string;
  name: string;
  relation: string;
  preferredConnectorId: string;
  affinityScore: number;
  handle: string;
}

export interface MediaCatalogItem {
  id: string;
  title: string;
  aliases: string[];
  availableOn: string[];
  streamUrl: string;
  durationLabel: string;
  synopsis: string;
}

export interface BackgroundTask {
  id: string;
  connectorId: string;
  serviceName: string;
  categoryVerb: string;
  title: string;
  statusText: string;
  surfaceType: SurfaceType;
  payload: Record<string, string | number | boolean>;
  startedAt: number;
}

export interface EphemeralSettingMutation {
  setting: 'volume' | 'brightness' | 'background_color' | 'wallpaper_prompt' | 'dnd';
  numericValue?: number;
  stringValue?: string;
}

export interface ServiceExecutionDirective {
  connectorId: string;
  categoryVerb: string;
  surfaceType: SurfaceType;
  openInForeground: boolean;
  title: string;
  notificationText: string;
  destination?: string;
  recipientName?: string;
  messageBody?: string;
  mediaTitle?: string;
  mediaStreamUrl?: string;
}

export interface AmbiguityOption {
  id: string;
  label: string;
  description: string;
  connectorId: string;
  categoryVerb: string;
  surfaceType: SurfaceType;
  openInForeground: boolean;
  destination?: string;
  mediaTitle?: string;
  mediaStreamUrl?: string;
}

export interface CategoryMutation {
  operation: 'add' | 'remove' | 'rename';
  verb: string;
  newVerb?: string;
}

export interface OSInterpretationResult {
  intentType:
    | 'ephemeral_setting'
    | 'direct_service_execution'
    | 'ambiguous_options'
    | 'foreground_surface'
    | 'category_customization'
    | 'connector_auth';
  spokenReply: string;
  decisionRoute?: string;
  settingChange?: EphemeralSettingMutation;
  serviceAction?: ServiceExecutionDirective;
  ambiguityOptions?: AmbiguityOption[];
  targetForegroundQuery?: string;
  categoryMutation?: CategoryMutation;
  targetAuthConnectorId?: string;
  interactionId?: string;
  ambientGradient?: string;
  decisionConfidence?: number;
}

export interface OSInterpretRequest {
  utterance: string;
  previousInteractionId?: string;
  osContext: {
    volume: number;
    brightness: number;
    backgroundColor: string;
    dnd: boolean;
    homeAddress: string;
    categories: VerbCategory[];
    connectors: ConnectorProfile[];
    contacts: ContactAffinity[];
    activeTasks: Array<Pick<BackgroundTask, 'id' | 'connectorId' | 'serviceName' | 'title' | 'surfaceType'>>;
    mediaCatalog: MediaCatalogItem[];
  };
}
