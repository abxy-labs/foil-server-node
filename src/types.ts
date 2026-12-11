export interface FoilOptions {
  secretKey?: string;
  baseUrl?: string;
  timeoutMs?: number;
  fetch?: typeof globalThis.fetch;
  userAgent?: string;
}

export interface RequestOptions {
  signal?: AbortSignal;
}

export interface ListResult<T> {
  items: T[];
  limit: number;
  has_more: boolean;
  next_cursor?: string;
}

export interface CursorPagination {
  limit: number;
  has_more: boolean;
  next_cursor?: string;
}

export interface ResponseMeta {
  request_id: string;
}

export interface FoilFieldError {
  name: string;
  issue: string;
  expected?: string;
  received?: string | number | boolean | null;
}

export interface FoilErrorDetails {
  fields?: FoilFieldError[];
  allowed_values?: string[];
  header_name?: string;
  parameter_set?: string;
  next_action?: 'retry' | 'new_session' | 'reload_bundle' | 'contact_support';
  [key: string]: unknown;
}

export interface ApiErrorBody {
  code: string;
  message: string;
  status: number;
  retryable: boolean;
  request_id: string;
  docs_url?: string;
  details?: FoilErrorDetails;
}

export interface ApiErrorEnvelope {
  error: ApiErrorBody;
}

export interface Decision {
  event_id: string;
  /** @deprecated The legacy verdict. Absent for organizations that receive only the automation and anomaly scores, which includes every organization created after this change. Read `automation` and `anomaly` instead. */
  verdict?: 'bot' | 'human' | 'inconclusive';
  /** @deprecated The legacy risk score, 0-100. Absent for organizations that receive only the automation and anomaly scores, which includes every organization created after this change. Read `automation` and `anomaly` instead. */
  risk_score?: number;
  phase: 'snapshot' | 'behavioral' | null;
  is_provisional: boolean | null;
  /** @deprecated The legacy manipulation assessment, or `null` when Foil has none. Absent for organizations that receive only the automation and anomaly scores, which includes every organization created after this change. Read `automation` and `anomaly` instead. */
  manipulation?: {
    score: number | null;
    verdict: 'none' | 'low' | 'medium' | 'high' | null;
  } | null;
  /** The automation score. Absent or `null` when the decision has none. */
  automation?: AutomationScore | null;
  /** The anomaly score. Absent or `null` when the decision has none. */
  anomaly?: AnomalyScore | null;
  evaluation_duration_ms: number | null;
  evaluated_at: string;
}

export interface RequestContext {
  user_agent: string;
  url: string;
  screen_size: string | null;
  is_touch_capable: boolean | null;
  ip_address: string;
}

export interface SessionDetailRequest {
  url: string;
  referrer: string | null;
  user_agent: string;
}

export interface SessionBrowser {
  name: string | null;
  version: string | null;
  major_version: string | null;
  engine: 'blink' | 'gecko' | 'webkit' | 'unknown';
}

export interface SessionDevice {
  form_factor: 'desktop' | 'phone' | 'tablet' | 'unknown';
  operating_system: {
    name: string | null;
    version: string | null;
  };
  architecture: string | null;
  screen: {
    size: string | null;
    color_depth: number | null;
    pixel_ratio: number | null;
    orientation_type: string | null;
  };
  locale: {
    timezone: string | null;
    primary_language: string | null;
    languages: string[];
  };
  capabilities: {
    touch: {
      available: boolean | null;
      max_touch_points: number | null;
    };
    storage: {
      cookies: boolean | null;
      local_storage: boolean | null;
      indexed_db: boolean | null;
      service_worker: boolean | null;
      window_name: boolean | null;
    };
    webgpu: {
      available: boolean | null;
    };
    platform_authenticator: {
      available: boolean | null;
      conditional_mediation: boolean | null;
    };
    media_devices: {
      available: boolean | null;
    };
    speech_synthesis: {
      available: boolean | null;
    };
  };
}

export interface SessionNetwork {
  ip_address: string | null;
  ip_version: 'ipv4' | 'ipv6' | null;
  status: 'pending' | 'ready' | 'skipped' | 'error';
  summary: string | null;
  location: {
    city: string | null;
    region: string | null;
    country: string | null;
    country_code: string | null;
    latitude: number | null;
    longitude: number | null;
    timezone: string | null;
    postal_code: string | null;
    accuracy_radius_km: number | null;
  } | null;
  routing: {
    asn: string | null;
    organization: string | null;
  };
  anonymity: {
    vpn: boolean;
    proxy: boolean;
    tor: boolean;
    relay: boolean;
    hosting: boolean;
    residential_proxy: boolean;
    /** @deprecated Always `false` for sessions evaluated since July 30, 2026. */
    callback_proxy: boolean;
    provider: string | null;
  };
  reputation: {
    listed: boolean;
    categories: string[];
    /** @deprecated Always `false` for sessions evaluated since July 30, 2026. */
    suspicious_network: boolean;
  };
  evidence: {
    risk_signals: string[];
    operator_tags: string[];
    client_types: string[];
    /** @deprecated Always `null` for sessions evaluated since July 30, 2026. */
    client_count: number | null;
  };
  evaluated_at: string | null;
}

export type ObservationHash = string | number | null;

export interface SessionClientTelemetry {
  navigator: {
    platform: string | null;
    vendor: string | null;
    hardware_concurrency: number | null;
    device_memory: number | null;
    max_touch_points: number | null;
    pdf_viewer_enabled: boolean | null;
    cookie_enabled: boolean | null;
    product_sub: string | null;
    primary_language: string | null;
    languages: string[];
    mime_types_count: number | null;
    plugins: string[];
  };
  storage: {
    cookies: boolean | null;
    local_storage: boolean | null;
    session_storage: boolean | null;
    indexed_db: boolean | null;
    service_worker: boolean | null;
    window_name: boolean | null;
  };
  canvas: {
    hash: ObservationHash;
    /** @deprecated Always `null`. Foil stopped measuring canvas geometry in July 2026. */
    geometry_hash: ObservationHash;
    text_hash: ObservationHash;
    /** @deprecated Always `null`. No Foil probe measures canvas winding. */
    winding: boolean | null;
    noise_detected: boolean | null;
    offscreen_consistent: boolean | null;
  };
  graphics: {
    webgl: {
      vendor: string | null;
      renderer: string | null;
      version: string | null;
      shading_language_version: string | null;
      parameters_hash: ObservationHash;
      extensions_hash: ObservationHash;
      /** @deprecated Use `webgl2_parameters_hash`, which carries the same value. */
      extension_parameters_hash: ObservationHash;
      webgl2_parameters_hash: ObservationHash;
      shader_precision_hash: ObservationHash;
    };
    webgpu: {
      available: boolean | null;
      adapter_vendor: string | null;
      adapter_architecture: string | null;
      fallback_adapter: boolean | null;
      features_hash: ObservationHash;
      limits_hash: ObservationHash;
    };
  };
  audio: {
    hash: ObservationHash;
    sample_rate: number | null;
    channel_count: number | null;
    voice_count: number | null;
    local_voice_count: number | null;
    default_voice_lang: string | null;
    noise_detected: boolean | null;
  };
  fonts: {
    detected_count: number | null;
    tested_count: number | null;
    enumeration_hash: ObservationHash;
    metrics_hash: ObservationHash;
    preferences_hash: ObservationHash;
    emoji_hash: ObservationHash;
  };
  media: {
    device_count: number | null;
    counts_by_kind: Record<string, number>;
    blank_label_count: number | null;
    topology_hash: ObservationHash;
  };
}

export interface SessionHighlightEvidence {
  signal: string;
  name: string;
}

export interface SessionHighlight {
  key: string;
  effect: 'increases_risk' | 'reduces_risk' | 'context';
  importance: 'high' | 'medium' | 'low';
  summary: string;
  evidence?: SessionHighlightEvidence[];
}

/** The decision on a session detail from `sessions.get`. */
export interface SessionDecision {
  event_id: string;
  /** @deprecated The legacy verdict. Absent for organizations that receive only the automation and anomaly scores, which includes every organization created after this change. Read `automation` and `anomaly` instead. */
  automation_status?: 'automated' | 'human' | 'uncertain';
  /** @deprecated The legacy risk score, 0-100. Absent for organizations that receive only the automation and anomaly scores, which includes every organization created after this change. Read `automation` and `anomaly` instead. */
  risk_score?: number;
  evaluation_phase: 'snapshot' | 'behavioral' | null;
  decision_status: 'preliminary' | 'final';
  /** The automation score. Absent or `null` when the decision has none. */
  automation?: AutomationScore | null;
  /** The anomaly score. Absent or `null` when the decision has none. */
  anomaly?: AnomalyScore | null;
  evaluated_at: string;
}

export type SessionAttributionLabelKind =
  | 'actor'
  | 'provider'
  | 'tool'
  | 'product'
  | 'organization'
  | 'purpose'
  | 'environment'
  | 'trust'
  | 'evasion';

export type SessionAttributionBehaviorChannel =
  | 'typing'
  | 'form'
  | 'mouse'
  | 'touch'
  | 'scroll'
  | 'clipboard';

export interface SessionAttributionLabel {
  kind: SessionAttributionLabelKind;
  value: string;
  label: string;
  confidence: number;
}

export interface SessionAttributionBehavior {
  channel: SessionAttributionBehaviorChannel;
  value: string;
  label: string;
  confidence: number;
}

export interface SessionAttribution {
  labels: SessionAttributionLabel[];
  behaviors: SessionAttributionBehavior[];
}

export type SessionWebBotAuthStatus = 'verified' | 'invalid' | 'error' | 'absent';

export interface SessionWebBotAuth {
  status: SessionWebBotAuthStatus | null;
  domain: string | null;
}

export type RuntimeIntegrityLevel = 'clean' | 'notice' | 'elevated' | 'high_risk';

export interface SessionRuntimeIntegrity {
  tampering: RuntimeIntegrityLevel;
  developer_tools: RuntimeIntegrityLevel;
  emulation: RuntimeIntegrityLevel;
  virtualization: RuntimeIntegrityLevel;
  privacy_hardening: RuntimeIntegrityLevel;
  identity_spoofing: RuntimeIntegrityLevel;
  replay: RuntimeIntegrityLevel;
  outdated_environment: RuntimeIntegrityLevel;
}

export interface VisitorFingerprintLink {
  object: 'visitor_fingerprint';
  id: string;
  confidence: number | null;
  identified_at: string | null;
}

export type VisitorResolutionMethod =
  | 'continuity'
  | 'fingerprint'
  | 'new'
  | 'native_persistent'
  | 'native_new';

export interface SessionDetailVisitorFingerprint {
  object: 'visitor_fingerprint';
  id: string;
  confidence: number | null;
  identified_at: string | null;
  resolution: {
    method: VisitorResolutionMethod | null;
    basis: 'deterministic' | 'probabilistic' | null;
  };
  lifecycle: {
    first_seen_at: string | null;
    last_seen_at: string | null;
    /**
     * @deprecated Use `resolution_count`, which carries the same value. It does not match
     * `seen_count` from `GET /v1/fingerprints/{visitorId}`, which counts sessions.
     */
    seen_count: number | null;
    resolution_count: number | null;
  };
}

export type Ja4Profile = 'chrome' | 'firefox' | 'safari' | 'nodejs' | 'python' | 'go' | 'curl' | 'unknown';

export type Ja4Family =
  | 'chromium'
  | 'firefox'
  | 'webkit'
  | 'nodejs'
  | 'python'
  | 'go'
  | 'curl'
  | 'middlebox'
  | 'unknown';

export type Ja4Confidence = 'exact' | 'strong' | 'heuristic' | 'unknown';

export type Ja4MatchSource = 'full_ja4' | 'bc_hash' | 'cipher_hash' | 'prefix' | 'unknown';

export type Http2Profile =
  | 'chrome'
  | 'firefox'
  | 'safari'
  | 'edge'
  | 'nodejs'
  | 'python'
  | 'go'
  | 'curl'
  | 'unknown';

export interface Ja4Reference {
  label: string;
  source: 'master_db' | 'heuristic';
  protocol: string;
  tls_version: string;
  sni: string;
  alpn: string;
  cipher_count: { min: number; max: number };
  ext_count: { min: number; max: number };
  sample_size: number | null;
  verified: boolean | null;
}

export interface SessionConnectionFingerprint {
  ja4: {
    hash: string | null;
    profile: Ja4Profile | null;
    family: Ja4Family | null;
    product: string | null;
    confidence: Ja4Confidence | null;
    match_source: Ja4MatchSource | null;
    reference: Ja4Reference | null;
    deterministic: boolean | null;
  };
  http2: {
    akamai_fingerprint: string | null;
    profile: Http2Profile | null;
  };
  user_agent_alignment: 'match' | 'mismatch' | 'unknown' | null;
}

export interface SessionAnalysisCoverage {
  browser: boolean;
  device: boolean;
  network: boolean;
  runtime: boolean;
  behavioral: boolean;
  visitor_identity: boolean;
}

export type SessionSignalCategory =
  | 'environment'
  | 'eventTrust'
  | 'fingerprint'
  | 'mouse'
  | 'keyboard'
  | 'timing'
  | 'touch';

export type SessionSignalStrength = 'definitive' | 'strong' | 'behavioral' | 'weak';

export interface SessionSignalFired {
  signal: string;
  role: 'risk';
  category: SessionSignalCategory;
  strength: SessionSignalStrength;
  signal_score: number;
}

export interface SessionSummary {
  object: 'session';
  id: string;
  created_at: string | null;
  client_user_id: string | null;
  client_application_id: string | null;
  client_session_id: string | null;
  latest_decision: Decision;
  visitor_fingerprint: VisitorFingerprintLink | null;
}

export interface SessionDetail {
  object: 'session';
  id: string;
  created_at: string | null;
  client_user_id: string | null;
  client_application_id: string | null;
  client_session_id: string | null;
  decision: SessionDecision;
  highlights: SessionHighlight[];
  attribution: SessionAttribution | null;
  web_bot_auth: SessionWebBotAuth | null;
  network: SessionNetwork;
  runtime_integrity: SessionRuntimeIntegrity;
  native_runtime_integrity: Record<string, unknown> | null;
  native_app: Record<string, unknown> | null;
  native_carrier: Record<string, unknown> | null;
  native_motion_print: Record<string, unknown> | null;
  device_identity: Record<string, unknown> | null;
  install_id: string | null;
  visitor_fingerprint: SessionDetailVisitorFingerprint | null;
  connection_fingerprint: SessionConnectionFingerprint;
  previous_decisions: SessionDecision[];
  request: SessionDetailRequest;
  browser: SessionBrowser;
  device: SessionDevice;
  analysis_coverage: SessionAnalysisCoverage;
  signals_fired: SessionSignalFired[];
  client_telemetry: SessionClientTelemetry;
}

export type Verdict = 'bot' | 'human' | 'inconclusive';

export type AnomalyLevel = 'clean' | 'notice' | 'elevated' | 'high_risk';

/** Whether a person or automation drove the session. */
export interface AutomationScore {
  verdict: Verdict;
  /** 0-100. */
  score: number;
}

export interface AnomalyReason {
  key: string;
  label: string;
}

export interface AnomalySide {
  level: AnomalyLevel;
  /** 0-100. */
  score: number;
  /** Why this side is raised. Empty when its level is `clean`. */
  reasons?: AnomalyReason[];
}

/** How unusual the device and network look, whoever drove the session. */
export interface AnomalyScore {
  level: AnomalyLevel;
  /** 0-100. */
  score: number;
  device: AnomalySide;
  network: AnomalySide;
}

/** The automation and anomaly decision on a {@link Session}. */
export interface SessionEvaluationDecision {
  event_id: string;
  phase: 'snapshot' | 'behavioral' | null;
  /** `true` while Foil may still update the decision as more of the session arrives. */
  is_provisional: boolean;
  automation: AutomationScore;
  anomaly: AnomalyScore;
  evaluated_at: string;
}

export interface DeviceCluster {
  object: 'device_cluster';
  id: string;
  /** 0-100. */
  confidence: number;
  matched_by: 'visitor_membership' | 'fingerprint' | 'new' | null;
}

export type SessionHostEnvironment =
  | 'browser'
  | 'android-webview'
  | 'ios-webview'
  | 'electron'
  | 'tauri'
  | 'pwa'
  | 'in-app-browser'
  | 'extension'
  | 'unknown';

export interface SessionEmbed {
  frame_depth: number;
  frame_type: 'top' | 'iframe' | 'nested-iframe';
  cross_origin_parent: boolean;
  sandbox_flags: string | null;
  frame_element_accessible: boolean;
  host_env: SessionHostEnvironment;
  host_app_hint: string | null;
  ancestor_origin: string | null;
}

/**
 * A Foil session with its automation and anomaly decision. Fields that need a
 * decision are `null`, or empty lists, until the session has one.
 */
export interface Session {
  session_id: string;
  created_at: string | null;
  client_user_id: string | null;
  client_application_id: string | null;
  client_session_id: string | null;
  visitor_fingerprint: SessionDetailVisitorFingerprint | null;
  device_cluster: DeviceCluster | null;
  decision: SessionEvaluationDecision | null;
  attribution: SessionAttribution | null;
  web_bot_auth: SessionWebBotAuth | null;
  highlights: SessionHighlight[];
  runtime_integrity: SessionRuntimeIntegrity | null;
  network: SessionNetwork | null;
  connection_fingerprint: SessionConnectionFingerprint | null;
  request: SessionDetailRequest | null;
  browser: SessionBrowser | null;
  device: SessionDevice | null;
  embed: SessionEmbed | null;
  signals_fired: SessionSignalFired[];
}

/**
 * The result of `sessions.evaluate`: the session, and whether the result you
 * waited for is in it. `pending` means the wait ended first; call again.
 */
export interface SessionEvaluation extends Session {
  status: 'ready' | 'pending';
}

/** Evaluate accepts string identifiers. To clear one, use the corresponding sessions.clearClient* method. */
export interface SessionEvaluateParams extends RequestOptions {
  /** `verdict` (the default) waits for the decision. `fingerprint` returns once the visitor fingerprint is known. */
  wait_for?: 'fingerprint' | 'verdict';
  /** How long the API waits, from 0 to 15000 ms. Defaults to 5000. */
  timeout_ms?: number;
  /** Saved before the wait starts. Requires the `sessions:update` scope. */
  client_user_id?: string;
  client_application_id?: string;
  client_session_id?: string;
}

export interface VisitorFingerprintSummary {
  object: 'visitor_fingerprint';
  id: string;
  lifecycle: {
    first_seen_at: string;
    last_seen_at: string;
    seen_count: number;
    /** @deprecated Always `9999-12-31T00:00:00.000Z`. Visitor IDs do not expire. */
    expires_at: string;
  };
  latest_request: {
    user_agent: string;
    ip_address: string;
  };
  /**
   * @deprecated Always `false` from `/v1/fingerprints`. Treat the flags as unavailable, not as
   * evidence that a store was absent.
   */
  storage: {
    cookies: boolean;
    local_storage: boolean;
    indexed_db: boolean;
    service_worker: boolean;
    window_name: boolean;
  };
  /** @deprecated Always `null` from `/v1/fingerprints`. */
  anchors: {
    webgl_hash: string | null;
    parameters_hash: string | null;
    audio_hash: string | null;
  };
}

export interface VisitorFingerprintActivitySession {
  session_id: string;
  decision: Decision;
  request: RequestContext;
  score_breakdown: {
    categories: Record<string, number> | null;
  };
}

export interface VisitorFingerprintDetail extends VisitorFingerprintSummary {
  components: {
    /** @deprecated Always empty from `/v1/fingerprints`. */
    vector: number[] | null;
  };
  activity: {
    sessions: VisitorFingerprintActivitySession[];
  };
}

export interface Organization {
  object: 'organization';
  id: string;
  name: string;
  slug: string;
  status: 'active' | 'suspended' | 'deleted';
  created_at: string;
  updated_at: string | null;
}

export interface ApiKey {
  object: 'api_key';
  id: string;
  type: 'publishable' | 'secret';
  name: string;
  environment: 'live' | 'test';
  allowed_origins: string[] | null;
  scopes: string[] | null;
  rate_limit: number | null;
  status: 'active' | 'rotating' | 'revoked';
  key_preview: string;
  display_key?: string;
  revealed_key?: string;
  last_used_at: string | null;
  created_at: string;
  rotated_at: string | null;
  revoked_at: string | null;
  grace_expires_at: string | null;
}

export interface IssuedApiKey extends ApiKey {
  revealed_key: string;
}

export interface SessionListParams extends RequestOptions {
  limit?: number;
  cursor?: string;
  verdict?: 'bot' | 'human' | 'inconclusive';
  search?: string;
  /** Exact, case-sensitive match on the session's client_user_id. */
  client_user_id?: string;
  /** Exact, case-sensitive match on the session's client_application_id. */
  client_application_id?: string;
  /** Exact, case-sensitive match on the session's client_session_id. */
  client_session_id?: string;
}

export interface FingerprintListParams extends RequestOptions {
  limit?: number;
  cursor?: string;
  search?: string;
  sort?: 'seen_count' | 'first_seen';
}

export interface ApiKeyListParams extends RequestOptions {
  limit?: number;
  cursor?: string;
}

export interface CreateOrganizationRequest extends RequestOptions {
  name: string;
  slug: string;
}

export interface UpdateOrganizationRequest extends RequestOptions {
  name?: string;
  status?: 'active' | 'suspended' | 'deleted';
}

export interface CreateApiKeyRequest extends RequestOptions {
  name: string;
  type?: 'publishable' | 'secret';
  environment?: 'live' | 'test';
  allowed_origins?: string[];
  scopes?: string[];
}

export interface UpdateApiKeyRequest extends RequestOptions {
  name?: string;
  allowed_origins?: string[];
  scopes?: string[];
}

export type WebhookEventType = 'session.result.persisted';

export type WebhookDeliveryEventType = WebhookEventType | 'webhook.test';
export type WebhookEndpointStatus = 'active' | 'disabled';
export type WebhookDeliveryStatus = 'pending' | 'delivering' | 'succeeded' | 'failed' | 'skipped';

export interface WebhookEndpoint {
  object: 'webhook_endpoint';
  id: string;
  name: string;
  url: string;
  status: WebhookEndpointStatus;
  event_types: WebhookEventType[];
  signing_secret?: string;
  created_at: string;
  updated_at: string;
}

export interface WebhookDelivery {
  object: 'webhook_delivery';
  id: string;
  event_id: string;
  endpoint_id: string;
  event_type: WebhookDeliveryEventType;
  status: WebhookDeliveryStatus;
  attempts: number;
  response_status: number | null;
  response_body: string | null;
  error: string | null;
  created_at: string;
  updated_at: string;
}

export interface WebhookTest {
  object: 'webhook_test';
  event_id: string;
  delivery_ids: string[];
  latest_delivery: WebhookDelivery | null;
}

export interface CreateWebhookEndpointRequest extends RequestOptions {
  name: string;
  url: string;
  event_types: WebhookEventType[];
}

export interface UpdateWebhookEndpointRequest extends RequestOptions {
  name?: string;
  url?: string;
  status?: WebhookEndpointStatus;
  event_types?: WebhookEventType[];
}

export interface EventSubject {
  type: string;
  id: string;
}

export interface Event {
  object: 'event';
  id: string;
  type: WebhookDeliveryEventType;
  subject: EventSubject;
  data: Record<string, unknown>;
  webhook_deliveries: WebhookDelivery[];
  created_at: string;
}

export interface EventListParams extends RequestOptions {
  endpoint_id?: string;
  type?: WebhookDeliveryEventType;
  limit?: number;
}

export interface SessionFingerprintCalculatedPayload {
  object: 'session_fingerprint';
  session: { id: string };
  visitor_fingerprint: { id: string; confidence: number | null; identified_at: string | null };
  request: Record<string, unknown>;
  calculated_at: string;
}

export interface SessionResultPersistedPayload {
  object: 'session_result';
  session: { id: string };
  event: Record<string, unknown>;
  decision: {
    /** @deprecated The legacy verdict. Absent for organizations that receive only the automation and anomaly scores, which includes every organization created after this change. Read `automation` and `anomaly` instead. */
    verdict?: 'bot' | 'human' | 'inconclusive';
    /** @deprecated The legacy risk score, 0-100. Absent for organizations that receive only the automation and anomaly scores, which includes every organization created after this change. Read `automation` and `anomaly` instead. */
    risk_score?: number;
    /** @deprecated The legacy risk score, 0-1. Absent for organizations that receive only the automation and anomaly scores, which includes every organization created after this change. Read `automation` and `anomaly` instead. */
    score?: number;
    /** @deprecated The legacy manipulation assessment, or `null` when Foil has none. Absent for organizations that receive only the automation and anomaly scores, which includes every organization created after this change. Read `automation` and `anomaly` instead. */
    manipulation?: { score: number | null; verdict: string | null } | null;
    /** The automation score. Absent or `null` when the decision has none. */
    automation?: AutomationScore | null;
    /** The anomaly score. Absent or `null` when the decision has none. */
    anomaly?: AnomalyScore | null;
    [key: string]: unknown;
  };
  visitor_fingerprint: { id: string } | null;
  request: Record<string, unknown>;
  score_breakdown: Record<string, unknown>;
  signals: Array<Record<string, unknown>>;
  attribution: Record<string, unknown>;
}

export type WebhookEventPayload =
  | SessionFingerprintCalculatedPayload
  | SessionResultPersistedPayload
  | Record<string, unknown>;

export interface WebhookEventEnvelope<TData = WebhookEventPayload> {
  id: string;
  object: 'webhook_event';
  type: WebhookDeliveryEventType;
  created: string;
  data: TData;
}

export interface VerifiedFoilSignal {
  id: string;
  category: string;
  confidence: string;
  score: number;
  [key: string]: unknown;
}

export interface VerifiedFoilToken {
  object: 'session_verification';
  session_id: string;
  decision: Decision;
  request: RequestContext;
  visitor_fingerprint: VisitorFingerprintLink | null;
  signals: VerifiedFoilSignal[];
  score_breakdown: {
    categories: Record<string, number>;
  };
  attribution: {
    /**
     * The same object as `attribution` in the session detail. Confidences
     * are integers from 0 to 100. Tokens issued before November 2026 carried
     * fractions from 0 to 1 and no `label` strings.
     */
    bot: SessionAttribution | null;
    [key: string]: unknown;
  };
  embed: Record<string, unknown> | null;
  [key: string]: unknown;
}

export interface SafeVerifyFoilTokenSuccess {
  ok: true;
  data: VerifiedFoilToken;
}

export interface SafeVerifyFoilTokenFailure {
  ok: false;
  error: Error;
}

export type SafeVerifyFoilTokenResult =
  | SafeVerifyFoilTokenSuccess
  | SafeVerifyFoilTokenFailure;

export interface ResourceEnvelope<T> {
  data: T;
  meta: ResponseMeta;
}

export interface ResourceListEnvelope<T> {
  data: T[];
  pagination: CursorPagination;
  meta: ResponseMeta;
}

export interface FeedbackTarget {
  session_id?: string;
  client_session_id?: string;
  client_user_id?: string;
  visitor_id?: string;
  event_id?: string;
  occurred_at?: string;
  time_range?: { from: string; to: string };
}

export interface FeedbackLabel {
  name: string;
  polarity?: 'good' | 'bad' | 'suspicious' | 'neutral';
  metadata?: Record<string, unknown>;
}

export interface FeedbackDetection {
  area: 'overall' | 'automation' | 'device_anomaly' | 'network_anomaly' | 'fingerprint' | 'attribution' | 'other';
  assessment: 'false_negative' | 'false_positive' | 'misclassified' | 'confirmed';
  expected?: string;
  suspected_tool?: string;
}

export interface FeedbackDefaults {
  label?: FeedbackLabel;
  detection_feedback?: FeedbackDetection;
  confidence?: 'confirmed' | 'high' | 'medium' | 'low';
  source?: {
    type: 'manual_review' | 'payment_dispute' | 'automated_rule' | 'user_appeal' | 'internal_test' | 'third_party' | 'other';
    system?: string;
  };
}

export interface FeedbackBatchItem extends FeedbackDefaults {
  target: FeedbackTarget;
  external_id?: string;
  note?: string;
}

export type CreateFeedbackRequest = FeedbackBatchItem & (
  { label: FeedbackLabel } | { detection_feedback: FeedbackDetection }
);

export interface AppendFeedbackRequest {
  items: FeedbackBatchItem[];
}

export interface CreateFeedbackBatchRequest extends AppendFeedbackRequest {
  title?: string;
  note?: string;
  external_id?: string;
  defaults?: FeedbackDefaults;
}

export interface Feedback extends FeedbackBatchItem {
  object: 'feedback';
  id: string;
  batch_id: string | null;
  channel: 'api' | 'csv' | 'dashboard';
  created_at: string;
  retracted_at: string | null;
}

export interface FeedbackBatch {
  object: 'feedback_batch';
  id: string;
  title: string | null;
  note: string | null;
  external_id: string | null;
  channel: Feedback['channel'];
  item_count: number;
  active_item_count: number;
  created_at: string;
  retracted_at: string | null;
}

export interface FeedbackBatchListParams extends RequestOptions {
  include_retracted?: boolean;
  since?: string;
  until?: string;
  limit?: number;
  cursor?: string;
}

export interface FeedbackListParams extends FeedbackBatchListParams {
  session_id?: string;
  client_session_id?: string;
  client_user_id?: string;
  visitor_id?: string;
  batch_id?: string;
  label?: string;
  area?: FeedbackDetection['area'];
  assessment?: FeedbackDetection['assessment'];
}
