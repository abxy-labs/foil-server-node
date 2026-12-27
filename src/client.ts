import { FoilApiError, FoilConfigurationError } from './errors.js';
import type {
  AppendFeedbackRequest,
  CreateFeedbackBatchRequest,
  CreateFeedbackRequest,
  Feedback,
  FeedbackBatch,
  FeedbackListParams,
  FeedbackBatchListParams,
  ApiKey,
  ApiKeyListParams,
  CreateApiKeyRequest,
  CreateOrganizationRequest,
  CreateWebhookEndpointRequest,
  Event,
  EventListParams,
  FingerprintListParams,
  IssuedApiKey,
  ListResult,
  ApiErrorEnvelope,
  Organization,
  RequestOptions,
  ResourceEnvelope,
  ResourceListEnvelope,
  SessionDetail,
  SessionEvaluateParams,
  SessionEvaluation,
  SessionListParams,
  SessionSummary,
  FoilOptions,
  UpdateApiKeyRequest,
  UpdateOrganizationRequest,
  UpdateWebhookEndpointRequest,
  VisitorFingerprintDetail,
  VisitorFingerprintSummary,
  WebhookEndpoint,
  WebhookTest,
} from './types.js';

const DEFAULT_BASE_URL = 'https://api.usefoil.com';
const DEFAULT_TIMEOUT_MS = 30_000;
const EVALUATE_DEFAULT_WAIT_MS = 5_000;
// Room for the response to arrive after the API's long-poll ends.
const EVALUATE_RESPONSE_GRACE_MS = 10_000;
const SDK_CLIENT_HEADER = '@abxy/foil-server';

type QueryValue = string | number | boolean | undefined | null;

interface RequestConfig {
  list?: boolean;
  path: string;
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  query?: Record<string, QueryValue>;
  body?: unknown;
  signal?: AbortSignal;
  timeoutMs?: number;
}

interface ResolvedOptions {
  secretKey?: string;
  baseUrl: string;
  timeoutMs: number;
  fetch: typeof globalThis.fetch;
  userAgent?: string;
}

function resolveOptions(options: FoilOptions = {}): ResolvedOptions {
  const fetchImpl = options.fetch ?? globalThis.fetch;
  if (typeof fetchImpl !== 'function') {
    throw new FoilConfigurationError(
      'Missing fetch implementation. Pass fetch explicitly or use Node 18+.',
    );
  }

  return {
    secretKey: options.secretKey ?? process.env.FOIL_SECRET_KEY,
    baseUrl: options.baseUrl && options.baseUrl !== '' ? options.baseUrl : DEFAULT_BASE_URL,
    timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    fetch: fetchImpl,
    userAgent: options.userAgent,
  };
}

function buildUrl(baseUrl: string, path: string, query?: Record<string, QueryValue>): URL {
  const url = new URL(path, baseUrl);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null) continue;
      url.searchParams.set(key, String(value));
    }
  }
  return url;
}

function createAbortSignal(timeoutMs: number, signal?: AbortSignal) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort(new Error(`Foil request timed out after ${timeoutMs}ms.`));
  }, timeoutMs);

  const onAbort = () => controller.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) {
      onAbort();
    } else {
      signal.addEventListener('abort', onAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timeoutId);
      if (signal) {
        signal.removeEventListener('abort', onAbort);
      }
    },
  };
}

function parseRetryAfter(value: string | null): number | null {
  if (value === null || !/^\d+$/.test(value.trim())) return null;
  return Number.parseInt(value.trim(), 10);
}

function isApiErrorEnvelope(value: unknown): value is ApiErrorEnvelope {
  return typeof value === 'object'
    && value !== null
    && 'error' in value
    && typeof (value as { error?: unknown }).error === 'object'
    && (value as { error?: unknown }).error !== null;
}

function normalizeListEnvelope<T>(envelope: ResourceListEnvelope<T>): ListResult<T> {
  return {
    items: envelope.data,
    limit: envelope.pagination.limit,
    has_more: envelope.pagination.has_more,
    ...(envelope.pagination.next_cursor ? { next_cursor: envelope.pagination.next_cursor } : {}),
  };
}

function missingSecretKeyError(): FoilConfigurationError {
  return new FoilConfigurationError(
    'Missing Foil secret key. Pass secretKey explicitly or set FOIL_SECRET_KEY.',
  );
}

function validPage(payload: object, cursor: QueryValue): boolean {
  const { data, pagination } = payload as Partial<ResourceListEnvelope<unknown>>;
  if (!Array.isArray(data) || !pagination || !Number.isInteger(pagination.limit)
      || typeof pagination.has_more !== 'boolean') return false;
  const next = pagination.next_cursor;
  return !pagination.has_more || (typeof next === 'string' && next.trim() !== '' && next !== cursor);
}

class HttpClient {
  constructor(private readonly options: ResolvedOptions) {}

  get timeoutMs(): number {
    return this.options.timeoutMs;
  }

  async request<T>(config: RequestConfig): Promise<T> {
    const { signal, cleanup } = createAbortSignal(config.timeoutMs ?? this.options.timeoutMs, config.signal);
    try {
      const response = await this.options.fetch(buildUrl(this.options.baseUrl, config.path, config.query), {
        method: config.method ?? 'GET',
        headers: this.buildHeaders(config),
        ...(config.body !== undefined ? { body: JSON.stringify(config.body) } : {}),
        signal,
      });

      const text = await response.text();
      let payload: unknown = null;
      try {
        if (text) payload = JSON.parse(text);
      } catch (error) {
        // An intermediary can return plain text. Preserve its HTTP failure below.
        if (!(error instanceof SyntaxError)) throw error;
      }

      if (!response.ok) {
        const requestId = response.headers.get('x-request-id');
        const retryAfter = parseRetryAfter(response.headers.get('retry-after'));
        if (isApiErrorEnvelope(payload)) {
          throw new FoilApiError({
            status: response.status,
            code: payload.error.code,
            message: payload.error.message,
            request_id: requestId ?? payload.error.request_id ?? null,
            field_errors: payload.error.details?.fields ?? [],
            docs_url: payload.error.docs_url ?? null,
            retry_after: retryAfter,
            body: payload,
          });
        }

        throw new FoilApiError({
          status: response.status,
          code: 'request.failed',
          message: response.statusText || 'Foil request failed.',
          request_id: requestId,
          retry_after: retryAfter,
          body: payload,
        });
      }

      if (!payload || typeof payload !== 'object' || !('data' in payload) || payload.data == null
          || (config.list && !validPage(payload, config.query?.cursor))) {
        throw new FoilApiError({
          status: response.status,
          code: 'response.invalid_json',
          message: 'Foil API returned an invalid response envelope.',
          request_id: response.headers.get('x-request-id'),
          body: payload,
        });
      }
      return payload as T;
    } finally {
      cleanup();
    }
  }

  private buildHeaders(config: RequestConfig): Record<string, string> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-Foil-Client': SDK_CLIENT_HEADER,
      ...(this.options.userAgent ? { 'User-Agent': this.options.userAgent } : {}),
      ...(config.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    };

    if (!this.options.secretKey) {
      throw missingSecretKeyError();
    }
    headers.Authorization = `Bearer ${this.options.secretKey}`;
    return headers;
  }
}

async function* iterateCursor<T, TParams extends { cursor?: string } & RequestOptions>(
  list: (params: TParams) => Promise<ListResult<T>>,
  params: Omit<TParams, 'cursor'>,
): AsyncGenerator<T, void, void> {
  let cursor: string | undefined;
  for (;;) {
    const page = await list({ ...params, ...(cursor ? { cursor } : {}) } as TParams);
    for (const item of page.items) {
      yield item;
    }
    if (!page.has_more || !page.next_cursor) {
      return;
    }
    cursor = page.next_cursor;
  }
}

export class Foil {
  private readonly http: HttpClient;

  readonly feedback: {
    create: (body: CreateFeedbackRequest, options?: RequestOptions) => Promise<Feedback>;
    list: (params?: FeedbackListParams) => Promise<ListResult<Feedback>>;
    get: (id: string, options?: RequestOptions) => Promise<Feedback>;
    retract: (id: string, options?: RequestOptions) => Promise<Feedback>;
    batches: {
      create: (body: CreateFeedbackBatchRequest, options?: RequestOptions) => Promise<FeedbackBatch>;
      append: (id: string, body: AppendFeedbackRequest, options?: RequestOptions) => Promise<FeedbackBatch>;
      list: (params?: FeedbackBatchListParams) => Promise<ListResult<FeedbackBatch>>;
      get: (id: string, options?: RequestOptions) => Promise<FeedbackBatch>;
      retract: (id: string, options?: RequestOptions) => Promise<FeedbackBatch>;
    };
  };

  readonly sessions: {
    list: (params?: SessionListParams) => Promise<ListResult<SessionSummary>>;
    get: (sessionId: string, options?: RequestOptions) => Promise<SessionDetail>;
    evaluate: (sessionId: string, params?: SessionEvaluateParams) => Promise<SessionEvaluation>;
    attachClientUser: (sessionId: string, clientUserId: string, options?: RequestOptions) => Promise<SessionDetail>;
    clearClientUser: (sessionId: string, options?: RequestOptions) => Promise<SessionDetail>;
    attachClientApplication: (sessionId: string, clientApplicationId: string, options?: RequestOptions) => Promise<SessionDetail>;
    clearClientApplication: (sessionId: string, options?: RequestOptions) => Promise<SessionDetail>;
    attachClientSession: (sessionId: string, clientSessionId: string, options?: RequestOptions) => Promise<SessionDetail>;
    clearClientSession: (sessionId: string, options?: RequestOptions) => Promise<SessionDetail>;
    iter: (params?: Omit<SessionListParams, 'cursor'>) => AsyncGenerator<SessionSummary, void, void>;
  };

  readonly fingerprints: {
    list: (params?: FingerprintListParams) => Promise<ListResult<VisitorFingerprintSummary>>;
    get: (visitorId: string, options?: RequestOptions) => Promise<VisitorFingerprintDetail>;
    iter: (params?: Omit<FingerprintListParams, 'cursor'>) => AsyncGenerator<VisitorFingerprintSummary, void, void>;
  };

  readonly organizations: {
    create: (body: CreateOrganizationRequest) => Promise<Organization>;
    get: (organizationId: string, options?: RequestOptions) => Promise<Organization>;
    update: (organizationId: string, body: UpdateOrganizationRequest) => Promise<Organization>;
    apiKeys: {
      create: (organizationId: string, body: CreateApiKeyRequest) => Promise<IssuedApiKey>;
      list: (organizationId: string, params?: ApiKeyListParams) => Promise<ListResult<ApiKey>>;
      update: (organizationId: string, keyId: string, body: UpdateApiKeyRequest) => Promise<ApiKey>;
      revoke: (organizationId: string, keyId: string, options?: RequestOptions) => Promise<ApiKey>;
      rotate: (organizationId: string, keyId: string, options?: RequestOptions) => Promise<IssuedApiKey>;
    };
  };

  readonly webhooks: {
    listEndpoints: (organizationId: string, options?: RequestOptions) => Promise<ListResult<WebhookEndpoint>>;
    createEndpoint: (organizationId: string, body: CreateWebhookEndpointRequest) => Promise<WebhookEndpoint>;
    updateEndpoint: (organizationId: string, endpointId: string, body: UpdateWebhookEndpointRequest) => Promise<WebhookEndpoint>;
    disableEndpoint: (organizationId: string, endpointId: string, options?: RequestOptions) => Promise<WebhookEndpoint>;
    rotateSecret: (organizationId: string, endpointId: string, options?: RequestOptions) => Promise<WebhookEndpoint>;
    sendTest: (organizationId: string, endpointId: string, options?: RequestOptions) => Promise<WebhookTest>;
    listEvents: (organizationId: string, params?: EventListParams) => Promise<ListResult<Event>>;
    retrieveEvent: (organizationId: string, eventId: string, options?: RequestOptions) => Promise<Event>;
  };

  constructor(options: FoilOptions = {}) {
    this.http = new HttpClient(resolveOptions(options));

    const feedbackPath = '/v1/feedback';
    const batchPath = feedbackPath + '/batches';
    const resource = async <T>(config: RequestConfig) =>
      (await this.http.request<ResourceEnvelope<T>>(config)).data;
    const list = async <T>(path: string, { signal, ...query }: FeedbackListParams) =>
      normalizeListEnvelope(await this.http.request<ResourceListEnvelope<T>>({ list: true, path, signal, query }));

    this.feedback = {
      create: (body, options) => resource({ path: feedbackPath, method: 'POST', body, signal: options?.signal }),
      list: (params = {}) => list(feedbackPath, params),
      get: (id, options) => resource({ path: feedbackPath + '/' + encodeURIComponent(id), signal: options?.signal }),
      retract: (id, options) => resource({ path: feedbackPath + '/' + encodeURIComponent(id), method: 'DELETE', signal: options?.signal }),
      batches: {
        create: (body, options) => resource({ path: batchPath, method: 'POST', body, signal: options?.signal }),
        append: (id, body, options) => resource({ path: batchPath + '/' + encodeURIComponent(id) + '/items', method: 'POST', body, signal: options?.signal }),
        list: (params = {}) => list(batchPath, params),
        get: (id, options) => resource({ path: batchPath + '/' + encodeURIComponent(id), signal: options?.signal }),
        retract: (id, options) => resource({ path: batchPath + '/' + encodeURIComponent(id), method: 'DELETE', signal: options?.signal }),
      },
    };

    this.sessions = {
      list: async (params = {}) => {
        const { signal, ...query } = params;
        const response = await this.http.request<ResourceListEnvelope<SessionSummary>>({
          list: true,
          path: '/v1/sessions',
          query,
          signal,
        });
        return normalizeListEnvelope(response);
      },
      get: async (sessionId, options = {}) => {
        const response = await this.http.request<ResourceEnvelope<SessionDetail>>({
          path: `/v1/sessions/${encodeURIComponent(sessionId)}`,
          signal: options.signal,
        });
        return response.data;
      },
      evaluate: async (sessionId, params = {}) => {
        const { signal, ...fields } = params;
        const body = Object.fromEntries(
          Object.entries(fields).filter(([, value]) => value !== undefined && value !== null),
        );
        const waitMs = params.timeout_ms ?? EVALUATE_DEFAULT_WAIT_MS;
        const response = await this.http.request<ResourceEnvelope<SessionEvaluation>>({
          path: `/v1/sessions/${encodeURIComponent(sessionId)}/evaluate`,
          method: 'POST',
          body,
          signal,
          timeoutMs: Math.max(this.http.timeoutMs, waitMs + EVALUATE_RESPONSE_GRACE_MS),
        });
        return response.data;
      },
      attachClientUser: async (sessionId, clientUserId, options = {}) => {
        const response = await this.http.request<ResourceEnvelope<SessionDetail>>({
          path: `/v1/sessions/${encodeURIComponent(sessionId)}`,
          method: 'PATCH',
          body: { client_user_id: clientUserId },
          signal: options.signal,
        });
        return response.data;
      },
      clearClientUser: async (sessionId, options = {}) => {
        const response = await this.http.request<ResourceEnvelope<SessionDetail>>({
          path: `/v1/sessions/${encodeURIComponent(sessionId)}`,
          method: 'PATCH',
          body: { client_user_id: null },
          signal: options.signal,
        });
        return response.data;
      },
      attachClientApplication: async (sessionId, clientApplicationId, options = {}) => {
        const response = await this.http.request<ResourceEnvelope<SessionDetail>>({
          path: `/v1/sessions/${encodeURIComponent(sessionId)}`,
          method: 'PATCH',
          body: { client_application_id: clientApplicationId },
          signal: options.signal,
        });
        return response.data;
      },
      clearClientApplication: async (sessionId, options = {}) => {
        const response = await this.http.request<ResourceEnvelope<SessionDetail>>({
          path: `/v1/sessions/${encodeURIComponent(sessionId)}`,
          method: 'PATCH',
          body: { client_application_id: null },
          signal: options.signal,
        });
        return response.data;
      },
      attachClientSession: async (sessionId, clientSessionId, options = {}) => {
        const response = await this.http.request<ResourceEnvelope<SessionDetail>>({
          path: `/v1/sessions/${encodeURIComponent(sessionId)}`,
          method: 'PATCH',
          body: { client_session_id: clientSessionId },
          signal: options.signal,
        });
        return response.data;
      },
      clearClientSession: async (sessionId, options = {}) => {
        const response = await this.http.request<ResourceEnvelope<SessionDetail>>({
          path: `/v1/sessions/${encodeURIComponent(sessionId)}`,
          method: 'PATCH',
          body: { client_session_id: null },
          signal: options.signal,
        });
        return response.data;
      },
      iter: async function* (params = {}) {
        yield* iterateCursor<SessionSummary, SessionListParams>(this.list, params);
      },
    };
    this.sessions.iter = this.sessions.iter.bind(this.sessions);

    this.fingerprints = {
      list: async (params = {}) => {
        const { signal, ...query } = params;
        const response = await this.http.request<ResourceListEnvelope<VisitorFingerprintSummary>>({
          list: true,
          path: '/v1/fingerprints',
          query,
          signal,
        });
        return normalizeListEnvelope(response);
      },
      get: async (visitorId, options = {}) => {
        const response = await this.http.request<ResourceEnvelope<VisitorFingerprintDetail>>({
          path: `/v1/fingerprints/${encodeURIComponent(visitorId)}`,
          signal: options.signal,
        });
        return response.data;
      },
      iter: async function* (params = {}) {
        yield* iterateCursor<VisitorFingerprintSummary, FingerprintListParams>(this.list, params);
      },
    };
    this.fingerprints.iter = this.fingerprints.iter.bind(this.fingerprints);

    this.organizations = {
      create: async (body) => {
        const { signal, ...payload } = body;
        const response = await this.http.request<ResourceEnvelope<Organization>>({
          path: '/v1/organizations',
          method: 'POST',
          body: payload,
          signal,
        });
        return response.data;
      },
      get: async (organizationId, options = {}) => {
        const response = await this.http.request<ResourceEnvelope<Organization>>({
          path: `/v1/organizations/${encodeURIComponent(organizationId)}`,
          signal: options.signal,
        });
        return response.data;
      },
      update: async (organizationId, body) => {
        const { signal, ...payload } = body;
        const response = await this.http.request<ResourceEnvelope<Organization>>({
          path: `/v1/organizations/${encodeURIComponent(organizationId)}`,
          method: 'PATCH',
          body: payload,
          signal,
        });
        return response.data;
      },
      apiKeys: {
        create: async (organizationId, body) => {
          const { signal, ...payload } = body;
          const response = await this.http.request<ResourceEnvelope<IssuedApiKey>>({
            path: `/v1/organizations/${encodeURIComponent(organizationId)}/api-keys`,
            method: 'POST',
            body: payload,
            signal,
          });
          return response.data;
        },
        list: async (organizationId, params = {}) => {
          const { signal, ...query } = params;
          const response = await this.http.request<ResourceListEnvelope<ApiKey>>({
            list: true,
            path: `/v1/organizations/${encodeURIComponent(organizationId)}/api-keys`,
            query,
            signal,
          });
          return normalizeListEnvelope(response);
        },
        update: async (organizationId, keyId, body) => {
          const { signal, ...payload } = body;
          const response = await this.http.request<ResourceEnvelope<ApiKey>>({
            path: `/v1/organizations/${encodeURIComponent(organizationId)}/api-keys/${encodeURIComponent(keyId)}`,
            method: 'PATCH',
            body: payload,
            signal,
          });
          return response.data;
        },
        revoke: async (organizationId, keyId, options = {}) => {
          const response = await this.http.request<ResourceEnvelope<ApiKey>>({
            path: `/v1/organizations/${encodeURIComponent(organizationId)}/api-keys/${encodeURIComponent(keyId)}`,
            method: 'DELETE',
            signal: options.signal,
          });
          return response.data;
        },
        rotate: async (organizationId, keyId, options = {}) => {
          const response = await this.http.request<ResourceEnvelope<IssuedApiKey>>({
            path: `/v1/organizations/${encodeURIComponent(organizationId)}/api-keys/${encodeURIComponent(keyId)}/rotations`,
            method: 'POST',
            signal: options.signal,
          });
          return response.data;
        },
      },
    };

    this.webhooks = {
      listEndpoints: async (organizationId, options = {}) => {
        const response = await this.http.request<ResourceListEnvelope<WebhookEndpoint>>({
          list: true,
          path: `/v1/organizations/${encodeURIComponent(organizationId)}/webhooks/endpoints`,
          signal: options.signal,
        });
        return normalizeListEnvelope(response);
      },
      createEndpoint: async (organizationId, body) => {
        const { signal, ...payload } = body;
        const response = await this.http.request<ResourceEnvelope<WebhookEndpoint>>({
          path: `/v1/organizations/${encodeURIComponent(organizationId)}/webhooks/endpoints`,
          method: 'POST',
          body: payload,
          signal,
        });
        return response.data;
      },
      updateEndpoint: async (organizationId, endpointId, body) => {
        const { signal, ...payload } = body;
        const response = await this.http.request<ResourceEnvelope<WebhookEndpoint>>({
          path: `/v1/organizations/${encodeURIComponent(organizationId)}/webhooks/endpoints/${encodeURIComponent(endpointId)}`,
          method: 'PATCH',
          body: payload,
          signal,
        });
        return response.data;
      },
      disableEndpoint: async (organizationId, endpointId, options = {}) => {
        const response = await this.http.request<ResourceEnvelope<WebhookEndpoint>>({
          path: `/v1/organizations/${encodeURIComponent(organizationId)}/webhooks/endpoints/${encodeURIComponent(endpointId)}`,
          method: 'DELETE',
          signal: options.signal,
        });
        return response.data;
      },
      rotateSecret: async (organizationId, endpointId, options = {}) => {
        const response = await this.http.request<ResourceEnvelope<WebhookEndpoint>>({
          path: `/v1/organizations/${encodeURIComponent(organizationId)}/webhooks/endpoints/${encodeURIComponent(endpointId)}/rotations`,
          method: 'POST',
          signal: options.signal,
        });
        return response.data;
      },
      sendTest: async (organizationId, endpointId, options = {}) => {
        const response = await this.http.request<ResourceEnvelope<WebhookTest>>({
          path: `/v1/organizations/${encodeURIComponent(organizationId)}/webhooks/endpoints/${encodeURIComponent(endpointId)}/test`,
          method: 'POST',
          signal: options.signal,
        });
        return response.data;
      },
      listEvents: async (organizationId, params = {}) => {
        const { signal, ...query } = params;
        const response = await this.http.request<ResourceListEnvelope<Event>>({
          list: true,
          path: `/v1/organizations/${encodeURIComponent(organizationId)}/events`,
          query,
          signal,
        });
        return normalizeListEnvelope(response);
      },
      retrieveEvent: async (organizationId, eventId, options = {}) => {
        const response = await this.http.request<ResourceEnvelope<Event>>({
          path: `/v1/organizations/${encodeURIComponent(organizationId)}/events/${encodeURIComponent(eventId)}`,
          signal: options.signal,
        });
        return response.data;
      },
    };
  }
}
