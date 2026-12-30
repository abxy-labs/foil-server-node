import { describe, expect, it, vi } from 'vitest';
import { Foil } from '../src/client.js';
import { FoilApiError, FoilConfigurationError } from '../src/errors.js';
import type {
  ApiKey,
  ApiErrorEnvelope,
  Decision,
  Event,
  IssuedApiKey,
  Organization,
  ResourceEnvelope,
  ResourceListEnvelope,
  SessionDecision,
  SessionDetail,
  SessionEvaluation,
  SessionSummary,
  VisitorFingerprintDetail,
  VisitorFingerprintSummary,
} from '../src/types.js';
import { jsonResponse, loadFixture } from './helpers.js';

function createFetchMock(
  handler: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response> | Response,
) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => handler(input, init));
}

describe('Foil client', () => {
  it('uses the env secret key by default', async () => {
    const original = process.env.FOIL_SECRET_KEY;
    process.env.FOIL_SECRET_KEY = 'sk_env_default';
    const fixture = loadFixture<ResourceListEnvelope<SessionSummary>>('api/sessions/list.json');
    const fetch = createFetchMock(() => jsonResponse(fixture));

    try {
      const client = new Foil({ fetch });
      await client.sessions.list();
      expect(fetch).toHaveBeenCalledTimes(1);
    } finally {
      if (original) process.env.FOIL_SECRET_KEY = original;
      else delete process.env.FOIL_SECRET_KEY;
    }
  });

  it('defers the missing secret key error until a request is made', () => {
    const original = process.env.FOIL_SECRET_KEY;
    delete process.env.FOIL_SECRET_KEY;
    try {
      const client = new Foil({ fetch: createFetchMock(() => jsonResponse({})) });
      expect(client.sessions.list).toBeTypeOf('function');
    } finally {
      if (original) process.env.FOIL_SECRET_KEY = original;
    }
  });

  it('throws at request time when called without a secret key', async () => {
    const original = process.env.FOIL_SECRET_KEY;
    delete process.env.FOIL_SECRET_KEY;
    try {
      const client = new Foil({ fetch: createFetchMock(() => jsonResponse({})) });
      await expect(client.sessions.list()).rejects.toBeInstanceOf(FoilConfigurationError);
    } finally {
      if (original) process.env.FOIL_SECRET_KEY = original;
    }
  });

  it('lists sessions with normalized pagination and auth headers', async () => {
    const fixture = loadFixture<ResourceListEnvelope<SessionSummary>>('api/sessions/list.json');
    const fetch = createFetchMock((input, init) => {
      const url = new URL(String(input));
      expect(url.pathname).toBe('/v1/sessions');
      expect(url.searchParams.get('verdict')).toBe('bot');
      expect(url.searchParams.get('limit')).toBe('25');
      expect(init?.headers).toMatchObject({
        Authorization: 'Bearer sk_live_test',
        'X-Foil-Client': '@abxy/foil-server',
      });
      return jsonResponse(fixture);
    });

    const client = new Foil({ secretKey: 'sk_live_test', fetch });
    const result = await client.sessions.list({ verdict: 'bot', limit: 25 });
    expect(result).toEqual({
      items: fixture.data,
      limit: 50,
      has_more: true,
      next_cursor: 'cur_sessions_page_2',
    });
  });

  it('iterates through paginated session results', async () => {
    const firstPage = loadFixture<ResourceListEnvelope<SessionSummary>>('api/sessions/list.json');
    const secondPage: ResourceListEnvelope<SessionSummary> = {
      data: [
        {
          ...firstPage.data[0],
          id: 'sid_123456789abcdefghjkmnpqrst',
          latest_decision: {
            ...firstPage.data[0].latest_decision,
            event_id: 'evt_3456789abcdefghjkmnpqrstvw',
            evaluated_at: '2026-03-24T20:01:05.000Z',
          },
        },
      ],
      pagination: {
        limit: 50,
        has_more: false,
      },
      meta: {
        request_id: 'req_0123456789abcdef0123456789abcdef',
      },
    };

    const fetch = createFetchMock((input) => {
      const cursor = new URL(String(input)).searchParams.get('cursor');
      return jsonResponse(cursor ? secondPage : firstPage);
    });

    const client = new Foil({ secretKey: 'sk_live_test', fetch });
    const items: SessionSummary[] = [];
    for await (const item of client.sessions.iter({ verdict: 'human' })) {
      items.push(item);
    }

    expect(items.map((item) => item.id)).toEqual(['sid_0123456789abcdefghjkmnpqrs', 'sid_123456789abcdefghjkmnpqrst']);
  });

  it('fetches a session detail resource', async () => {
    const fixture = loadFixture<ResourceEnvelope<SessionDetail>>('api/sessions/detail.json');
    const fetch = createFetchMock((input) => {
      expect(String(input)).toContain('/v1/sessions/sid_0123456789abcdefghjkmnpqrs');
      return jsonResponse(fixture);
    });

    const client = new Foil({ secretKey: 'sk_live_test', fetch });
    const session = await client.sessions.get('sid_0123456789abcdefghjkmnpqrs');
    expect(session).toEqual(fixture.data);
    expect(session.client_user_id).toBe('user_123');
    expect(session.client_application_id).toBe('app_123');
    expect(session.client_session_id).toBe('sess_123');
    expect(session.native_runtime_integrity).toBeNull();
    expect(session.native_app).toBeNull();
    expect(session.native_carrier).toBeNull();
    expect(session.native_motion_print).toBeNull();
    expect(session.device_identity).toBeNull();
    expect(session.install_id).toBeNull();
    expect(session.client_telemetry.graphics.webgl.webgl2_parameters_hash).toBe('webgl2_456');
    expect(session.visitor_fingerprint?.resolution.method).toBe('continuity');
    expect(session.visitor_fingerprint?.lifecycle.resolution_count).toBe(14);
    expect(session.connection_fingerprint.ja4.match_source).toBe('full_ja4');
    expect(session.connection_fingerprint.ja4.reference?.sample_size).toBe(1);
  });

  it('attaches and clears a client user ID on a session', async () => {
    const fixture = loadFixture<ResourceEnvelope<SessionDetail>>('api/sessions/detail.json');
    const fetch = createFetchMock((input, init) => {
      expect(String(input)).toContain('/v1/sessions/sid_0123456789abcdefghjkmnpqrs');
      expect(init?.method).toBe('PATCH');
      expect(init?.headers).toMatchObject({
        Authorization: 'Bearer sk_live_test',
        'Content-Type': 'application/json',
      });
      const body = JSON.parse(String(init?.body));
      expect(['user_123', null]).toContain(body.client_user_id);
      return jsonResponse(fixture);
    });

    const client = new Foil({ secretKey: 'sk_live_test', fetch });
    await expect(client.sessions.attachClientUser('sid_0123456789abcdefghjkmnpqrs', 'user_123')).resolves.toEqual(fixture.data);
    await expect(client.sessions.clearClientUser('sid_0123456789abcdefghjkmnpqrs')).resolves.toEqual(fixture.data);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('attaches and clears a client application ID on a session', async () => {
    const fixture = loadFixture<ResourceEnvelope<SessionDetail>>('api/sessions/detail.json');
    const bodies: unknown[] = [];
    const fetch = createFetchMock((input, init) => {
      expect(String(input)).toContain('/v1/sessions/sid_0123456789abcdefghjkmnpqrs');
      expect(init?.method).toBe('PATCH');
      bodies.push(JSON.parse(String(init?.body)));
      return jsonResponse(fixture);
    });

    const client = new Foil({ secretKey: 'sk_live_test', fetch });
    await expect(client.sessions.attachClientApplication('sid_0123456789abcdefghjkmnpqrs', 'app_123')).resolves.toEqual(fixture.data);
    await expect(client.sessions.clearClientApplication('sid_0123456789abcdefghjkmnpqrs')).resolves.toEqual(fixture.data);
    // Each sends only its own field, so the other ID keeps its value.
    expect(bodies).toEqual([{ client_application_id: 'app_123' }, { client_application_id: null }]);
  });

  it('attaches and clears a client session ID on a session', async () => {
    const fixture = loadFixture<ResourceEnvelope<SessionDetail>>('api/sessions/detail.json');
    const bodies: unknown[] = [];
    const fetch = createFetchMock((input, init) => {
      expect(String(input)).toContain('/v1/sessions/sid_0123456789abcdefghjkmnpqrs');
      expect(init?.method).toBe('PATCH');
      bodies.push(JSON.parse(String(init?.body)));
      return jsonResponse(fixture);
    });

    const client = new Foil({ secretKey: 'sk_live_test', fetch });
    await expect(client.sessions.attachClientSession('sid_0123456789abcdefghjkmnpqrs', 'sess_123')).resolves.toEqual(fixture.data);
    await expect(client.sessions.clearClientSession('sid_0123456789abcdefghjkmnpqrs')).resolves.toEqual(fixture.data);
    // Each sends only its own field, so the other IDs keep their values.
    expect(bodies).toEqual([{ client_session_id: 'sess_123' }, { client_session_id: null }]);
  });

  it('filters sessions by client user, application and session IDs', async () => {
    const fixture = loadFixture<ResourceListEnvelope<SessionSummary>>('api/sessions/list.json');
    const fetch = createFetchMock((input) => {
      const url = new URL(String(input));
      expect(url.searchParams.get('client_user_id')).toBe('user_123');
      expect(url.searchParams.get('client_application_id')).toBe('app_123');
      expect(url.searchParams.get('client_session_id')).toBe('sess_123');
      return jsonResponse(fixture);
    });

    const client = new Foil({ secretKey: 'sk_live_test', fetch });
    const result = await client.sessions.list({
      client_user_id: 'user_123', client_application_id: 'app_123', client_session_id: 'sess_123',
    });
    expect(result.items[0]?.client_application_id).toBe('app_123');
    expect(result.items[0]?.client_session_id).toBe('sess_123');
  });

  it('lists and fetches fingerprints', async () => {
    const listFixture = loadFixture<ResourceListEnvelope<VisitorFingerprintSummary>>('api/fingerprints/list.json');
    const detailFixture = loadFixture<ResourceEnvelope<VisitorFingerprintDetail>>('api/fingerprints/detail.json');
    const fetch = createFetchMock((input) => {
      const url = String(input);
      if (url.includes('/v1/fingerprints/vid_456789abcdefghjkmnpqrstvwx')) {
        return jsonResponse(detailFixture);
      }
      return jsonResponse(listFixture);
    });

    const client = new Foil({ secretKey: 'sk_live_test', fetch });
    expect(await client.fingerprints.list()).toEqual({
      items: listFixture.data,
      limit: 50,
      has_more: false,
    });
    expect(await client.fingerprints.get('vid_456789abcdefghjkmnpqrstvwx')).toEqual(detailFixture.data);
  });

  it('supports organizations and api key management endpoints', async () => {
    const organizationFixture = loadFixture<ResourceEnvelope<Organization>>('api/organizations/organization.json');
    const organizationCreateFixture = loadFixture<ResourceEnvelope<Organization>>('api/organizations/organization-create.json');
    const organizationUpdateFixture = loadFixture<ResourceEnvelope<Organization>>('api/organizations/organization-update.json');
    const createKeyFixture = loadFixture<ResourceEnvelope<IssuedApiKey>>('api/organizations/api-key-create.json');
    const listKeyFixture = loadFixture<ResourceListEnvelope<ApiKey>>('api/organizations/api-key-list.json');
    const updateKeyFixture = loadFixture<ResourceEnvelope<ApiKey>>('api/organizations/api-key-update.json');
    const revokeKeyFixture = loadFixture<ResourceEnvelope<ApiKey>>('api/organizations/api-key-revoke.json');
    const rotateKeyFixture = loadFixture<ResourceEnvelope<IssuedApiKey>>('api/organizations/api-key-rotate.json');

    const fetch = createFetchMock((input, init) => {
      const url = String(input);
      if (url.endsWith('/api-keys/key_6789abcdefghjkmnpqrstvwxyz/rotations')) {
        return jsonResponse(rotateKeyFixture, { status: 201 });
      }
      if (url.endsWith('/api-keys/key_6789abcdefghjkmnpqrstvwxyz') && init?.method === 'PATCH') {
        return jsonResponse(updateKeyFixture);
      }
      if (url.endsWith('/api-keys/key_6789abcdefghjkmnpqrstvwxyz')) {
        return jsonResponse(revokeKeyFixture);
      }
      if (url.endsWith('/api-keys') && init?.method === 'POST') {
        return jsonResponse(createKeyFixture, { status: 201 });
      }
      if (url.endsWith('/api-keys')) {
        return jsonResponse(listKeyFixture);
      }
      if (url.endsWith('/v1/organizations') && init?.method === 'POST') {
        return jsonResponse(organizationCreateFixture, { status: 201 });
      }
      if (url.endsWith('/v1/organizations/org_56789abcdefghjkmnpqrstvwxy') && init?.method === 'PATCH') {
        return jsonResponse(organizationUpdateFixture);
      }
      return jsonResponse(organizationFixture);
    });

    const client = new Foil({ secretKey: 'sk_live_test', fetch });
    expect(await client.organizations.get('org_56789abcdefghjkmnpqrstvwxy')).toEqual(organizationFixture.data);
    expect(await client.organizations.create({ name: 'Example Organization', slug: 'example-organization' })).toEqual(organizationCreateFixture.data);
    expect(await client.organizations.update('org_56789abcdefghjkmnpqrstvwxy', { name: 'Example Organization' })).toEqual(organizationUpdateFixture.data);
    expect(await client.organizations.apiKeys.create('org_56789abcdefghjkmnpqrstvwxy', { name: 'Production Backend' })).toEqual(createKeyFixture.data);
    expect(await client.organizations.apiKeys.list('org_56789abcdefghjkmnpqrstvwxy')).toEqual({
      items: listKeyFixture.data,
      limit: 50,
      has_more: false,
    });
    expect(
      await client.organizations.apiKeys.update('org_56789abcdefghjkmnpqrstvwxy', 'key_6789abcdefghjkmnpqrstvwxyz', {
        name: 'Updated Web App',
      }),
    ).toEqual(updateKeyFixture.data);
    await expect(client.organizations.apiKeys.revoke('org_56789abcdefghjkmnpqrstvwxy', 'key_6789abcdefghjkmnpqrstvwxyz')).resolves.toEqual(revokeKeyFixture.data);
    expect(await client.organizations.apiKeys.rotate('org_56789abcdefghjkmnpqrstvwxy', 'key_6789abcdefghjkmnpqrstvwxyz')).toEqual(rotateKeyFixture.data);
  });

  it('uses organization event history for webhook deliveries', async () => {
    const delivery = {
      object: 'webhook_delivery',
      id: 'wdlv_0123456789abcdef0123456789abcdef',
      event_id: 'wevt_0123456789abcdef0123456789abcdef',
      endpoint_id: 'we_0123456789abcdef0123456789abcdef',
      event_type: 'session.result.persisted',
      status: 'succeeded',
      attempts: 1,
      response_status: 200,
      response_body: '{}',
      error: null,
      created_at: '2026-03-24T20:00:00.000Z',
      updated_at: '2026-03-24T20:00:05.000Z',
    } as const;
    const event: Event = {
      object: 'event',
      id: 'wevt_0123456789abcdef0123456789abcdef',
      type: 'session.result.persisted',
      subject: { type: 'session', id: 'sid_0123456789abcdefghjkmnpqrs' },
      data: { source: 'waitForFingerprint' },
      webhook_deliveries: [delivery],
      created_at: '2026-03-24T20:00:00.000Z',
    };
    const listResponse: ResourceListEnvelope<Event> = {
      data: [event],
      pagination: { limit: 25, has_more: false },
      meta: { request_id: 'req_0123456789abcdef0123456789abcdef' },
    };
    const detailResponse: ResourceEnvelope<Event> = {
      data: event,
      meta: { request_id: 'req_0123456789abcdef0123456789abcdef' },
    };

    const fetch = createFetchMock((input, init) => {
      const url = new URL(String(input));
      expect(init?.headers).toMatchObject({ Authorization: 'Bearer sk_live_test' });
      if (url.pathname === '/v1/organizations/org_56789abcdefghjkmnpqrstvwxy/events') {
        expect(url.searchParams.get('endpoint_id')).toBe('we_0123456789abcdef0123456789abcdef');
        expect(url.searchParams.get('type')).toBe('session.result.persisted');
        return jsonResponse(listResponse);
      }
      if (url.pathname === '/v1/organizations/org_56789abcdefghjkmnpqrstvwxy/events/wevt_0123456789abcdef0123456789abcdef') {
        return jsonResponse(detailResponse);
      }
      throw new Error(`Unexpected request ${init?.method ?? 'GET'} ${url.pathname}`);
    });

    const client = new Foil({ secretKey: 'sk_live_test', fetch });
    await expect(
      client.webhooks.listEvents('org_56789abcdefghjkmnpqrstvwxy', {
        endpoint_id: 'we_0123456789abcdef0123456789abcdef',
        type: 'session.result.persisted',
        limit: 25,
      }),
    ).resolves.toEqual({
      items: [event],
      limit: 25,
      has_more: false,
    });
    await expect(client.webhooks.retrieveEvent('org_56789abcdefghjkmnpqrstvwxy', 'wevt_0123456789abcdef0123456789abcdef')).resolves.toEqual(event);
  });

  it('parses API errors into FoilApiError', async () => {
    const fixture = loadFixture<ApiErrorEnvelope>('errors/validation-error.json');
    const fetch = createFetchMock(() => jsonResponse(fixture, {
      status: fixture.error.status,
      headers: { 'x-request-id': fixture.error.request_id },
    }));

    const client = new Foil({ secretKey: 'sk_live_test', fetch });

    await expect(client.sessions.list({ limit: 999 })).rejects.toMatchObject({
      name: 'FoilApiError',
      status: 422,
      code: fixture.error.code,
      request_id: fixture.error.request_id,
      field_errors: fixture.error.details?.fields,
      docs_url: fixture.error.docs_url ?? null,
    } satisfies Partial<FoilApiError>);
  });
});

describe('sessions.evaluate', () => {
  const sessionId = 'sid_87wfetm98myh9awj0dpt28a3kc';

  function delayedResponse(body: unknown, delayMs: number) {
    return createFetchMock((_input, init) => new Promise<Response>((resolve, reject) => {
      const timer = setTimeout(() => resolve(jsonResponse(body)), delayMs);
      init?.signal?.addEventListener('abort', () => {
        clearTimeout(timer);
        reject(init.signal?.reason);
      }, { once: true });
    }));
  }

  it('posts the options it was given and returns the evaluation', async () => {
    const fixture = loadFixture<ResourceEnvelope<SessionEvaluation>>('api/sessions/evaluate-ready.json');
    const fetch = createFetchMock((input, init) => {
      expect(new URL(String(input)).pathname).toBe(`/v1/sessions/${sessionId}/evaluate`);
      expect(init?.method).toBe('POST');
      expect(init?.headers).toMatchObject({
        Authorization: 'Bearer sk_live_test',
        'Content-Type': 'application/json',
      });
      expect(JSON.parse(String(init?.body))).toEqual({
        wait_for: 'verdict',
        timeout_ms: 2000,
        client_user_id: 'user_123',
      });
      return jsonResponse(fixture);
    });

    const client = new Foil({ secretKey: 'sk_live_test', fetch });
    const evaluation = await client.sessions.evaluate(sessionId, {
      wait_for: 'verdict',
      timeout_ms: 2000,
      client_user_id: 'user_123',
      client_session_id: undefined,
      // A JavaScript caller can pass null; evaluate never clears an identifier.
      client_application_id: null as unknown as string,
    });

    expect(evaluation).toEqual(fixture.data);
    expect(evaluation.status).toBe('ready');
    expect(evaluation.decision?.automation.verdict).toBe('bot');
    expect(evaluation.decision?.anomaly.device.reasons?.[0]?.key).toBe('tampering');
  });

  it('sends an empty object without options', async () => {
    const fixture = loadFixture<ResourceEnvelope<SessionEvaluation>>('api/sessions/evaluate-pending.json');
    const fetch = createFetchMock((_input, init) => {
      expect(init?.body).toBe('{}');
      return jsonResponse(fixture);
    });

    const evaluation = await new Foil({ secretKey: 'sk_live_test', fetch }).sessions.evaluate(sessionId);
    expect(evaluation.status).toBe('pending');
    expect(evaluation.decision).toBeNull();
    expect(evaluation.highlights).toEqual([]);
  });

  it('waits past the client timeout for the long-poll it asked for', async () => {
    vi.useFakeTimers();
    try {
      const fixture = loadFixture<ResourceEnvelope<SessionEvaluation>>('api/sessions/evaluate-ready.json');
      const client = new Foil({ secretKey: 'sk_live_test', timeoutMs: 1_000, fetch: delayedResponse(fixture, 12_000) });
      const pending = client.sessions.evaluate(sessionId, { timeout_ms: 5_000 });
      await vi.advanceTimersByTimeAsync(12_000);
      await expect(pending).resolves.toMatchObject({ status: 'ready' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('still times out once the long-poll and grace period have passed', async () => {
    vi.useFakeTimers();
    try {
      const fixture = loadFixture<ResourceEnvelope<SessionEvaluation>>('api/sessions/evaluate-ready.json');
      const client = new Foil({ secretKey: 'sk_live_test', timeoutMs: 1_000, fetch: delayedResponse(fixture, 20_000) });
      const pending = client.sessions.evaluate(sessionId, { timeout_ms: 0 });
      const assertion = expect(pending).rejects.toThrow('timed out after 10000ms');
      await vi.advanceTimersByTimeAsync(10_000);
      await assertion;
    } finally {
      vi.useRealTimers();
    }
  });

  it('surfaces a concurrency rejection as a FoilApiError', async () => {
    const fixture = loadFixture<ApiErrorEnvelope>('errors/rate-limited.json');
    const fetch = createFetchMock(() => jsonResponse(fixture, { status: 429, headers: { 'retry-after': '1' } }));

    const error = await new Foil({ secretKey: 'sk_live_test', fetch }).sessions
      .evaluate(sessionId)
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(FoilApiError);
    expect(error).toMatchObject({ status: 429, code: 'rate_limit.exceeded' });
  });
});

describe('automation and anomaly scores', () => {
  it('passes the scores through on session detail and the session list', async () => {
    const detail = loadFixture<ResourceEnvelope<SessionDetail>>('api/sessions/detail.json');
    const list = loadFixture<ResourceListEnvelope<SessionSummary>>('api/sessions/list.json');
    const automation = { verdict: 'bot' as const, score: 94 };
    const anomaly = {
      level: 'elevated' as const,
      score: 71,
      device: { level: 'elevated' as const, score: 71, reasons: [{ key: 'tampering', label: 'Browser or app surfaces were modified' }] },
      network: { level: 'clean' as const, score: 4, reasons: [] },
    };
    detail.data.decision = { ...detail.data.decision, automation, anomaly };
    list.data[0]!.latest_decision = { ...list.data[0]!.latest_decision, automation, anomaly: null };
    const fetch = createFetchMock((input) => (
      new URL(String(input)).pathname === '/v1/sessions' ? jsonResponse(list) : jsonResponse(detail)
    ));
    const client = new Foil({ secretKey: 'sk_live_test', fetch });

    const session = await client.sessions.get('sid_87wfetm98myh9awj0dpt28a3kc');
    expect(session.decision.automation?.verdict).toBe('bot');
    expect(session.decision.anomaly?.device.reasons?.[0]?.key).toBe('tampering');

    const page = await client.sessions.list();
    expect(page.items[0]!.latest_decision.automation?.score).toBe(94);
    expect(page.items[0]!.latest_decision.anomaly).toBeNull();
  });
});

describe('split-only decisions', () => {
  // Organizations that receive only the automation and anomaly scores get decisions without the legacy fields.
  // These literals fail type-checking if the legacy fields become required again.
  const splitOnlyDecision: Decision = {
    event_id: 'evt_23456789abcdefghjkmnpqrstv',
    phase: 'behavioral',
    is_provisional: false,
    automation: { verdict: 'human', score: 9 },
    anomaly: {
      level: 'clean',
      score: 3,
      device: { level: 'clean', score: 3 },
      network: { level: 'clean', score: 2 },
    },
    evaluation_duration_ms: 142,
    evaluated_at: '2026-03-24T20:00:05.000Z',
  };
  const splitOnlySessionDecision: SessionDecision = {
    event_id: 'evt_23456789abcdefghjkmnpqrstv',
    evaluation_phase: 'behavioral',
    decision_status: 'final',
    automation: { verdict: 'bot', score: 94 },
    anomaly: null,
    evaluated_at: '2026-03-24T20:00:05.000Z',
  };

  function expectNoLegacyFields(decision: object, fields: string[]) {
    for (const field of fields) {
      expect(decision).not.toHaveProperty(field);
    }
  }

  it('reads a split-only session detail', async () => {
    const fixture = loadFixture<ResourceEnvelope<SessionDetail>>('api/sessions/detail-split-only.json');
    const fetch = createFetchMock(() => jsonResponse(fixture));
    const client = new Foil({ secretKey: 'sk_live_test', fetch });

    for (const session of [
      await client.sessions.get('sid_0123456789abcdefghjkmnpqrs'),
      await client.sessions.attachClientUser('sid_0123456789abcdefghjkmnpqrs', 'user_123'),
    ]) {
      expect(session).toEqual(fixture.data);
      expect(session.decision.automation).toEqual({ verdict: 'bot', score: 94 });
      expect(session.decision.anomaly?.device.reasons?.[0]?.key).toBe('tampering');
      expect(session.decision.automation_status).toBeUndefined();
      expect(session.decision.risk_score).toBeUndefined();
      expect(session.previous_decisions.length).toBeGreaterThan(0);
      for (const decision of [session.decision, ...session.previous_decisions]) {
        expectNoLegacyFields(decision, ['automation_status', 'risk_score']);
        expect(decision.automation).toBeTruthy();
        expect(decision.anomaly).toBeTruthy();
      }
    }
  });

  it('reads a split-only session list', async () => {
    const fixture = loadFixture<ResourceListEnvelope<SessionSummary>>('api/sessions/list-split-only.json');
    const fetch = createFetchMock(() => jsonResponse({ ...fixture, pagination: { ...fixture.pagination, has_more: false } }));
    const client = new Foil({ secretKey: 'sk_live_test', fetch });

    const page = await client.sessions.list();
    expect(page.items).toEqual(fixture.data);
    const decision = page.items[0]!.latest_decision;
    expectNoLegacyFields(decision, ['verdict', 'risk_score', 'manipulation']);
    expect(decision.verdict).toBeUndefined();
    expect(decision.automation).toEqual({ verdict: 'human', score: 9 });
    expect(decision.anomaly?.level).toBe('clean');

    const items: SessionSummary[] = [];
    for await (const item of client.sessions.iter()) items.push(item);
    expect(items.map((item) => item.latest_decision)).toEqual([decision]);
  });

  it('reads split-only fingerprint activity decisions', async () => {
    const fixture = loadFixture<ResourceEnvelope<VisitorFingerprintDetail>>('api/fingerprints/detail.json');
    for (const activity of fixture.data.activity.sessions) {
      activity.decision = { ...splitOnlyDecision, event_id: activity.decision.event_id };
    }
    const fetch = createFetchMock(() => jsonResponse(fixture));
    const client = new Foil({ secretKey: 'sk_live_test', fetch });

    const fingerprint = await client.fingerprints.get('vid_456789abcdefghjkmnpqrstvwx');
    expect(fingerprint).toEqual(fixture.data);
    for (const activity of fingerprint.activity.sessions) {
      expectNoLegacyFields(activity.decision, ['verdict', 'risk_score', 'manipulation']);
      expect(activity.decision.automation?.verdict).toBe('human');
    }
  });

  it('types split-only decisions without the legacy fields', () => {
    expectNoLegacyFields(splitOnlyDecision, ['verdict', 'risk_score', 'manipulation']);
    expectNoLegacyFields(splitOnlySessionDecision, ['automation_status', 'risk_score']);
  });
});

describe('FoilApiError.retry_after', () => {
  const fixture = loadFixture<ApiErrorEnvelope>('errors/rate-limited.json');

  it('reads the Retry-After header in seconds', async () => {
    const fetch = createFetchMock(() => jsonResponse(fixture, { status: 429, headers: { 'retry-after': '2' } }));
    const error = await new Foil({ secretKey: 'sk_live_test', fetch }).sessions.get('sid_1').catch((caught: unknown) => caught);
    expect(error).toMatchObject({ status: 429, retry_after: 2 });
  });

  it('is null without the header or with a date', async () => {
    for (const headers of [{}, { 'retry-after': 'Wed, 21 Oct 2026 07:28:00 GMT' }] as Record<string, string>[]) {
      const fetch = createFetchMock(() => jsonResponse(fixture, { status: 503, headers }));
      const error = await new Foil({ secretKey: 'sk_live_test', fetch }).sessions.get('sid_1').catch((caught: unknown) => caught);
      expect(error).toMatchObject({ status: 503, retry_after: null });
    }
  });
});

describe('feedback', () => {
  it('sends all nine operations and preserves list pagination', async () => {
    const item = { target: { session_id: 'sid_example' }, label: { name: 'reviewed' } };
    const id = 'example/id';
    const expected = [
      ['POST', '/v1/feedback', 'item'],
      ['GET', '/v1/feedback?include_retracted=false&cursor=c', 'items'],
      ['GET', '/v1/feedback/example%2Fid', 'item'],
      ['DELETE', '/v1/feedback/example%2Fid', 'item-retracted'],
      ['POST', '/v1/feedback/batches', 'batch'],
      ['POST', '/v1/feedback/batches/example%2Fid/items', 'batch'],
      ['GET', '/v1/feedback/batches?limit=1', 'batches'],
      ['GET', '/v1/feedback/batches/example%2Fid', 'batch'],
      ['DELETE', '/v1/feedback/batches/example%2Fid', 'batch-retracted'],
    ];
    let calls = 0;
    const fetch = createFetchMock((input, init) => {
      const [method, path, fixture] = expected[calls++];
      expect([init?.method, String(input)]).toEqual([method, 'https://api.usefoil.com' + path]);
      if (method === 'POST') {
        expect(JSON.parse(String(init?.body))).toEqual(path === '/v1/feedback' ? item : { items: [item] });
      }
      return jsonResponse(loadFixture('api/feedback/' + fixture + '.json'));
    });
    const { feedback } = new Foil({ secretKey: 'sk_test', fetch });
    expect((await feedback.create(item)).object).toBe('feedback');
    expect((await feedback.list({ include_retracted: false, cursor: 'c' })).items).toHaveLength(1);
    await feedback.get(id);
    expect((await feedback.retract(id)).retracted_at).toBeTruthy();
    await feedback.batches.create({ items: [item] });
    await feedback.batches.append(id, { items: [item] });
    expect((await feedback.batches.list({ limit: 1 })).has_more).toBe(false);
    await feedback.batches.get(id);
    expect((await feedback.batches.retract(id)).active_item_count).toBe(0);
    expect(calls).toBe(9);
  });
});

describe('response and query handling', () => {
  it('keeps explicit empty exact filters for API validation', async () => {
    const fetch = createFetchMock(() => Response.json({ data: [], pagination: { limit: 1, has_more: false } }));
    const client = new Foil({ secretKey: 'test', fetch });
    for (const field of ['client_user_id', 'client_application_id', 'client_session_id']) {
      await client.sessions.list({ [field]: '' });
      expect(new URL(String(fetch.mock.calls.at(-1)?.[0])).search).toBe('?' + field + '=');
    }
  });

  it('preserves HTTP metadata on non-JSON failures', async () => {
    const fetch = createFetchMock(() => new Response('Busy', {
      status: 429, headers: { 'Retry-After': '30', 'X-Request-ID': 'test' },
    }));
    await expect(new Foil({ secretKey: 'test', fetch }).sessions.list()).rejects.toMatchObject({
      status: 429, request_id: 'test', retry_after: 30,
    });
  });

  it.each(['', 'null', '{}', 'broken'])('rejects missing session data in %j', async (body) => {
    const fetch = createFetchMock(() => new Response(body));
    await expect(new Foil({ secretKey: 'test', fetch }).sessions.get('sid_example'))
      .rejects.toMatchObject({ code: 'response.invalid_json' });
  });
});


function client(...pages: unknown[]) {
  return new Foil({
    secretKey: 'fixture',
    fetch: (async () => {
      if (!pages.length) throw new Error('fixture exhausted');
      return Response.json(pages.shift(), { headers: { 'x-request-id': 'fixture' } });
    }) as typeof fetch,
  });
}

function page(id: string, more: boolean, cursor?: string) {
  return { data: [{ id }], pagination: { limit: 1, has_more: more, next_cursor: cursor } };
}

async function walk(foil: Foil) {
  const ids = [];
  for await (const row of foil.sessions.iter()) {
    ids.push(row.id);
    if (ids.length === 3) break;
  }
  return ids;
}

it('control valid pagination yields both items', async () => {
  expect(await walk(client(page('a', true, 'next'), page('b', false)))).toEqual(['a', 'b']);
});
it('list missing pagination produces a structured error', async () => {
  await expect(client({ data: [] }).sessions.list()).rejects.toMatchObject({
    name: 'FoilApiError',
    request_id: 'fixture',
  });
});
it('missing continuation cannot silently end iteration', async () => {
  await expect(walk(client(page('a', true)))).rejects.toBeInstanceOf(FoilApiError);
});
it('a repeated continuation must stop with an error before replaying a page', async () => {
  await expect(
    walk(client(page('a', true, 'next'), page('b', true, 'next'), page('b', true, 'next'))),
  ).rejects.toBeInstanceOf(FoilApiError);
});

it('preserves native key targets on create and read', async () => {
  const fetch = createFetchMock((_input, init) => {
    expect(JSON.parse(String(init?.body))).toMatchObject({ client_target: 'native-ios' });
    return jsonResponse({ data: { client_target: 'native-ios' } });
  });
  const foil = new Foil({ secretKey: 'fixture', fetch });
  const key = await foil.organizations.apiKeys.create('org', {
    name: 'App', type: 'publishable', client_target: 'native-ios',
  });
  expect(key.client_target).toBe('native-ios');
});

it('sends, clears and reads secret key IP limits and expiry', async () => {
  const limits = { allowed_ips: ['203.0.113.0/24'], expires_at: '2027-06-30T00:00:00.000Z' };
  const bodies: unknown[] = [];
  const fetch = createFetchMock((_input, init) => {
    bodies.push(JSON.parse(String(init?.body)));
    return jsonResponse({ data: limits });
  });
  const foil = new Foil({ secretKey: 'fixture', fetch });
  const key = await foil.organizations.apiKeys.create('org', { name: 'Backend', type: 'secret', scopes: ['*'], ...limits });
  await foil.organizations.apiKeys.update('org', 'key', { allowed_ips: [], expires_at: null });
  expect(key).toMatchObject(limits);
  expect(bodies).toEqual([
    { name: 'Backend', type: 'secret', scopes: ['*'], ...limits },
    { allowed_ips: [], expires_at: null },
  ]);
});
