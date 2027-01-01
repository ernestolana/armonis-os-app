export type SurfaceType = 'map' | 'ride' | 'message' | 'video' | 'knowledge' | 'places' | 'generic';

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

export type DaemonStatus = 'in_progress' | 'completed' | 'failed' | 'cancelled';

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
  daemonInteractionId?: string;
  daemonStatus?: DaemonStatus;
  daemonResultSummary?: string;
  daemonSources?: GroundedSourceLink[];
  daemonPrompt?: string;
}

export type TextScaleMode = 'compact' | 'standard' | 'large';
export type ClockFormatMode = '24h' | '12h';
export type SpeechLanguageCode = 'en-US' | 'es-ES' | 'fr-FR' | 'de-DE' | 'pt-BR' | 'it-IT';

export type OSSettingKey =
  | 'volume'
  | 'mute'
  | 'brightness'
  | 'background_color'
  | 'wallpaper_prompt'
  | 'dnd'
  | 'voice_replies'
  | 'haptics'
  | 'night_shift'
  | 'text_scale'
  | 'high_contrast'
  | 'reduce_motion'
  | 'grayscale'
  | 'check_battery'
  | 'show_battery_on_home'
  | 'battery_saver'
  | 'keep_screen_awake'
  | 'clock_format'
  | 'show_seconds'
  | 'show_date'
  | 'show_status_indicators'
  | 'wifi'
  | 'bluetooth'
  | 'airplane_mode'
  | 'mobile_data'
  | 'location_services'
  | 'speech_pause_ms'
  | 'speech_language'
  | 'keyboard_numbers_row'
  | 'flashlight'
  | 'eyes_free_mode'
  | 'open_settings_catalog'
  | 'reset_settings';

export interface OSSettingsState {
  volume: number;
  lastNonZeroVolume: number;
  brightness: number;
  backgroundColor: string;
  ambientGradient: string | null;
  dnd: boolean;
  voiceReplies: boolean;
  haptics: boolean;
  nightShift: boolean;
  textScale: TextScaleMode;
  highContrast: boolean;
  reduceMotion: boolean;
  grayscale: boolean;
  showBatteryOnHome: boolean;
  batterySaver: boolean;
  keepScreenAwake: boolean;
  clockFormat: ClockFormatMode;
  showSeconds: boolean;
  showDate: boolean;
  showStatusIndicators: boolean;
  wifi: boolean;
  bluetooth: boolean;
  airplaneMode: boolean;
  mobileData: boolean;
  locationServices: boolean;
  speechPauseMs: number;
  speechLanguage: SpeechLanguageCode;
  keyboardNumbersRow: boolean;
  flashlight: boolean;
  eyesFreeMode: boolean;
}

export interface BatteryTelemetry {
  level: number; // 0 - 100
  charging: boolean;
  chargingTimeSec: number | null;
  dischargingTimeSec: number | null;
  source: 'hardware' | 'simulated';
}

export interface EphemeralSettingMutation {
  setting: OSSettingKey;
  numericValue?: number;
  stringValue?: string;
  booleanValue?: boolean;
}

export type MapEmbedMode = 'place' | 'directions' | 'search';

export interface ServiceExecutionDirective {
  connectorId: string;
  categoryVerb: string;
  surfaceType: SurfaceType;
  openInForeground: boolean;
  title: string;
  notificationText: string;
  destination?: string;
  mapMode?: MapEmbedMode;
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
  mapMode?: MapEmbedMode;
  mediaTitle?: string;
  mediaStreamUrl?: string;
}

export interface CategoryMutation {
  operation: 'add' | 'remove' | 'rename';
  verb: string;
  newVerb?: string;
}

export interface GroundedSourceLink {
  title: string;
  url: string;
}

export interface GroundedPlaceResult {
  name: string;
  url: string;
  reviewSnippets?: string[];
}

export interface YouTubeVideoOption {
  videoId: string;
  title: string;
  channel: string;
  thumbnailUrl: string;
  duration?: string;
  views?: string;
}

export interface GroundedResponsePayload {
  kind: 'search' | 'maps' | 'url_context' | 'youtube';
  title: string;
  summary: string;
  sources?: GroundedSourceLink[];
  places?: GroundedPlaceResult[];
  youtubeVideoId?: string;
  youtubeVideos?: YouTubeVideoOption[];
  youtubeDirectPlay?: boolean;
  fallbackNotice?: string;
}

export interface SemanticSettingMatch {
  settingKey: OSSettingKey;
  score: number;
}

export type CameraFacingMode = 'environment' | 'user';
export type CameraLaunchMode = 'photo' | 'video' | 'translate' | 'lens';
export type VisionAnalysisMode = 'ask' | 'describe' | 'translate' | 'ocr' | 'identify' | 'scan';

export interface CameraLaunchDirective {
  mode: CameraLaunchMode;
  facingMode: CameraFacingMode;
  autoCapture?: boolean;
  initialPrompt?: string;
  targetLanguage?: string;
}

export interface VisionFrameInput {
  imageBase64: string;
  mimeType: string;
}

export interface VisionAnalysisRequest {
  mode: VisionAnalysisMode;
  frames: VisionFrameInput[];
  question?: string;
  targetLanguage?: string;
  previousAnswer?: string;
}

export interface VisionTranslationItem {
  original: string;
  translated: string;
}

export interface VisionAnalysisResponse {
  mode: VisionAnalysisMode;
  title: string;
  answer: string;
  detectedLanguage?: string;
  targetLanguage?: string;
  extractedText?: string;
  translatedText?: string;
  translations?: VisionTranslationItem[];
  detectedLinks?: string[];
  model: string;
}

export type LiveCoPilotSource = 'camera' | 'screen';
export type LiveCoPilotMode = 'duplex' | 'multimodal_live';

export interface LiveCoPilotTokenResponse {
  token: string;
  expiresAt: string;
  activeStreamModel: string;
  duplexModel: string;
  preferredMode: LiveCoPilotMode;
  systemInstructionPresets: {
    camera: string;
    screen: string;
    accessibility: string;
  };
}

export type OSNavigationAction =
  | 'exit_current'
  | 'minimize_to_background'
  | 'go_home'
  | 'go_back'
  | 'show_running_actions'
  | 'clear_all_tasks'
  | 'open_categories'
  | 'open_keyboard'
  | 'open_memory_vault'
  | 'open_live_interpreter'
  | 'open_live_copilot'
  | 'open_telemetry'
  | 'open_workspace'
  | 'cancel_daemon'
  | 'switch_task';

export interface OSNavigationDirective {
  action: OSNavigationAction;
  targetQuery?: string;
  preferredSource?: LiveCoPilotSource;
}

export interface MacroStep {
  stepType: 'ephemeral_setting' | 'direct_service_execution' | 'category_customization';
  settingChange?: EphemeralSettingMutation;
  serviceAction?: ServiceExecutionDirective;
  categoryMutation?: CategoryMutation;
}

export interface MemoryVaultItem {
  id: string;
  title: string;
  content: string;
  source: 'voice' | 'camera' | 'preset';
  createdAt: number;
}

export interface MemoryActionDirective {
  operation: 'save' | 'query' | 'open';
  title?: string;
  content?: string;
  query?: string;
}

export interface MemoryQueryRequest {
  query: string;
  items: MemoryVaultItem[];
  contacts?: ContactAffinity[];
}

export interface MemoryQueryResponse {
  answer: string;
  matchedItemIds: string[];
  suggestedServiceAction?: ServiceExecutionDirective;
  model: string;
}

export interface LiveInterpreterDirective {
  sourceLanguage?: string;
  targetLanguage?: string;
}

export type ProactiveRoutineId =
  | 'low_battery_commute'
  | 'evening_eye_comfort'
  | 'resume_active_ride';

export interface ProactiveRoutineRequest {
  batteryLevel: number;
  charging: boolean;
  localHour: number;
  nightShift: boolean;
  batterySaver: boolean;
  activeTaskCount: number;
}

export interface ProactiveRoutineResponse {
  shouldSuggest: boolean;
  score: number;
  confidence: number;
  routineId?: ProactiveRoutineId;
  label?: string;
  macroSteps?: MacroStep[];
  model: string;
}

export interface KernelTelemetryEntry {
  timestamp: number;
  utterance: string;
  endpoint: string;
  decisionRoute?: string;
  confidence?: number;
  interactionId?: string;
  latencyMs: number;
  zeroOutputTokenSaved: boolean;
  offlineHandled: boolean;
  privacyMaskedCount?: number;
}

export interface ComputePlotPoint {
  label: string;
  value: number;
}

export interface ComputeLineItem {
  label: string;
  amount: string;
  assignee?: string;
}

export interface ComputeUtilityResponse {
  title: string;
  answer: string;
  executedPython?: string;
  executionOutput?: string;
  lineItems?: ComputeLineItem[];
  plotTitle?: string;
  plotUnit?: string;
  plotSeries?: ComputePlotPoint[];
  suggestedServiceAction?: ServiceExecutionDirective;
  sources?: GroundedSourceLink[];
  model: string;
}

export interface WorkspaceEvent {
  id: string;
  title: string;
  startIso: string;
  endIso: string;
  location?: string;
  attendees?: string[];
}

export interface WorkspaceEmail {
  id: string;
  from: string;
  to?: string;
  subject: string;
  snippet: string;
  isDraft?: boolean;
  timestamp: number;
}

export interface WorkspaceTaskItem {
  id: string;
  title: string;
  dueLabel?: string;
  completed: boolean;
}

export interface WorkspaceDocBrief {
  id: string;
  title: string;
  summary: string;
  updatedLabel: string;
}

export interface WorkspaceStateSnapshot {
  mode: 'twin' | 'google_oauth';
  connectedEmail?: string;
  events: WorkspaceEvent[];
  emails: WorkspaceEmail[];
  tasks: WorkspaceTaskItem[];
  docs: WorkspaceDocBrief[];
}

export interface WorkspaceMutationAction {
  kind:
    | 'reschedule_event'
    | 'create_event'
    | 'draft_email'
    | 'send_email'
    | 'add_task'
    | 'complete_task';
  summary: string;
  targetId?: string;
  title?: string;
  startIso?: string;
  endIso?: string;
  recipient?: string;
  subject?: string;
  body?: string;
  dueLabel?: string;
}

export interface WorkspaceOrchestrationResponse {
  spokenSummary: string;
  appliedMutations: WorkspaceMutationAction[];
  updatedSnapshot: WorkspaceStateSnapshot;
  model: string;
}

export interface DaemonStartResponse {
  interactionId: string;
  status: DaemonStatus;
  immediateSummary?: string;
  sources?: GroundedSourceLink[];
  model: string;
}

export interface DaemonPollResponse {
  id: string;
  status: DaemonStatus;
  summary?: string;
  sources?: GroundedSourceLink[];
  error?: string;
}

export interface OSInterpretationResult {
  intentType:
    | 'ephemeral_setting'
    | 'direct_service_execution'
    | 'ambiguous_options'
    | 'foreground_surface'
    | 'category_customization'
    | 'connector_auth'
    | 'grounded_response'
    | 'camera_action'
    | 'os_navigation'
    | 'macro_execution'
    | 'memory_vault'
    | 'live_interpreter'
    | 'compute_utility'
    | 'workspace_action'
    | 'daemon_start';
  spokenReply: string;
  decisionRoute?: string;
  settingChange?: EphemeralSettingMutation;
  serviceAction?: ServiceExecutionDirective;
  ambiguityOptions?: AmbiguityOption[];
  targetForegroundQuery?: string;
  categoryMutation?: CategoryMutation;
  targetAuthConnectorId?: string;
  groundedResponse?: GroundedResponsePayload;
  cameraAction?: CameraLaunchDirective;
  osNavigation?: OSNavigationDirective;
  macroSteps?: MacroStep[];
  memoryAction?: MemoryActionDirective;
  liveInterpreter?: LiveInterpreterDirective;
  computeResult?: ComputeUtilityResponse;
  workspaceAction?: { utterance: string; openOverlay?: boolean };
  daemonDirective?: { prompt: string; title?: string };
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
    settings?: Partial<OSSettingsState>;
    battery?: BatteryTelemetry;
    userLocation?: { latitude: number; longitude: number };
    homeAddress: string;
    categories: VerbCategory[];
    connectors: ConnectorProfile[];
    contacts: ContactAffinity[];
    activeTasks: Array<Pick<BackgroundTask, 'id' | 'connectorId' | 'serviceName' | 'title' | 'surfaceType'>>;
    mediaCatalog: MediaCatalogItem[];
    memoryVault?: MemoryVaultItem[];
  };
}
