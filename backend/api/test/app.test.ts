import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Test, type TestingModule } from '@nestjs/testing';
import { createTestConfig, HealthService, resolveRealtimeUrl } from '@swolo/platform';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { buildAdminModule, buildAppModule } from '../src/app.module.js';
import { ProblemDetailsFilter } from '../src/system/problem-details.filter.js';

const healthy = {
  check: async () => ({
    status: 'ok' as const,
    checks: [
      { name: 'database' as const, status: 'ok' as const, latency_ms: 1 },
      { name: 'redis' as const, status: 'ok' as const, latency_ms: 1 },
    ],
  }),
};

const degraded = {
  check: async () => ({
    status: 'degraded' as const,
    checks: [
      {
        name: 'database' as const,
        status: 'degraded' as const,
        latency_ms: 1,
        error: 'connection refused',
      },
      { name: 'redis' as const, status: 'ok' as const, latency_ms: 1 },
    ],
  }),
};

describe('API bootstrap', () => {
  let fixtureRoot: string;
  let app: NestExpressApplication;
  let module: TestingModule;

  beforeAll(async () => {
    fixtureRoot = await mkdtemp(path.join(tmpdir(), 'swolo-map-'));
    await mkdir(fixtureRoot, { recursive: true });
    await writeFile(
      path.join(fixtureRoot, 'style.json'),
      JSON.stringify({ version: 8, sources: {}, layers: [] }),
    );

    const config = { ...createTestConfig(), localMapFixtures: fixtureRoot };
    module = await Test.createTestingModule({
      imports: [buildAppModule(config)],
    })
      .overrideProvider(HealthService)
      .useValue(healthy)
      .compile();

    app = module.createNestApplication<NestExpressApplication>({ logger: false });
    app.set('trust proxy', false);
    app.useBodyParser('json', { limit: '1mb' });
    app.useGlobalFilters(new ProblemDetailsFilter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    await rm(fixtureRoot, { recursive: true, force: true });
  });

  it('serves the public contract health shape', async () => {
    const response = await request(app.getHttpServer()).get('/v1/health').expect(200);
    expect(response.body).toEqual({ status: 'ok', version: '0.1.0' });
  });

  it('serves liveness and dependency readiness', async () => {
    await request(app.getHttpServer()).get('/health/live').expect(200);
    const response = await request(app.getHttpServer())
      .get('/health/ready')
      .expect(200);
    expect(response.body.status).toBe('ok');
    expect(response.body.checks).toHaveLength(2);
  });

  it('returns the client configuration with an absolute map URL', async () => {
    const response = await request(app.getHttpServer()).get('/v1/config').expect(200);
    expect(response.body).toMatchObject({
      min_supported_version: { ios: '0.1.0', android: '0.1.0' },
      capabilities: {},
      realtime_url: 'ws://127.0.0.1:3001',
      locales: ['en'],
    });
    expect(response.body.map_style_url).toMatch(
      /^http:\/\/127\.0\.0\.1:\d+\/v1\/map\/style\.json$/,
    );
    expect(response.body.limits.image_max_bytes).toBe(15 * 1024 * 1024);
  });

  it('rewrites a loopback realtime URL for the Android emulator host', async () => {
    const response = await request(app.getHttpServer())
      .get('/v1/config')
      .set('Host', '10.0.2.2:3996')
      .expect(200);
    expect(response.body.realtime_url).toBe('ws://10.0.2.2:3001');
    expect(response.body.map_style_url).toBe(
      'http://10.0.2.2:3996/v1/map/style.json',
    );
  });

  it('rewrites a loopback realtime URL for a LAN host', async () => {
    const response = await request(app.getHttpServer())
      .get('/v1/config')
      .set('Host', '192.168.1.44:3996')
      .expect(200);
    expect(response.body.realtime_url).toBe('ws://192.168.1.44:3001');
  });

  it('does not rewrite a loopback realtime URL for a tunnel host', async () => {
    const response = await request(app.getHttpServer())
      .get('/v1/config')
      .set('Host', 'test.trycloudflare.com')
      .expect(200);
    expect(response.body.realtime_url).toBe('ws://localhost:3001');
  });

  it('leaves an explicitly configured non-loopback realtime URL untouched', () => {
    expect(
      resolveRealtimeUrl(
        'wss://realtime.example.com/socket',
        'http://10.0.2.2:3996',
      ),
    ).toBe('wss://realtime.example.com/socket');
  });

  it('serves the local MapLibre style fixture', async () => {
    const response = await request(app.getHttpServer())
      .get('/v1/map/style.json')
      .expect(200)
      .expect('content-type', /json/);
    expect(response.body.version).toBe(8);
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('does not register admin routes on the member listener', async () => {
    await request(app.getHttpServer()).get('/v1/admin/reports').expect(404);
  });

  it('uses problem+json for an unknown route', async () => {
    const response = await request(app.getHttpServer())
      .get('/v1/does-not-exist')
      .expect(404)
      .expect('content-type', /application\/problem\+json/);
    expect(response.body).toMatchObject({
      status: 404,
      code: 'not_found',
      instance: '/v1/does-not-exist',
    });
    expect(response.body.trace_id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('maps an oversized JSON body to problem+json 413', async () => {
    const response = await request(app.getHttpServer())
      .post('/v1/config')
      .send({ payload: 'x'.repeat(2 * 1024 * 1024) })
      .expect(413)
      .expect('content-type', /application\/problem\+json/);
    expect(response.body).toMatchObject({
      status: 413,
      code: 'payload_too_large',
      detail: 'Request body exceeds the 1 MB limit',
    });
  });

  it('maps malformed JSON to problem+json 400', async () => {
    const response = await request(app.getHttpServer())
      .post('/v1/config')
      .set('Content-Type', 'application/json')
      .send('{"unterminated"')
      .expect(400)
      .expect('content-type', /application\/problem\+json/);
    expect(response.body).toMatchObject({
      status: 400,
      code: 'bad_request',
      detail: 'Malformed request body',
    });
  });

  it('returns 503 from readiness when a dependency is down', async () => {
    const degradedModule = await Test.createTestingModule({
      imports: [buildAppModule(createTestConfig())],
    })
      .overrideProvider(HealthService)
      .useValue(degraded)
      .compile();
    const degradedApp = degradedModule.createNestApplication<NestExpressApplication>({
      logger: false,
    });
    await degradedApp.init();
    try {
      const response = await request(degradedApp.getHttpServer())
        .get('/health/ready')
        .expect(503);
      expect(response.body.status).toBe('degraded');
      expect(response.body.checks[0]).not.toHaveProperty('error');
      const publicHealth = await request(degradedApp.getHttpServer())
        .get('/v1/health')
        .expect(200);
      expect(publicHealth.body.status).toBe('degraded');
    } finally {
      await degradedApp.close();
    }
  });

  it('keeps member routes off the admin listener', async () => {
    const adminModule = await Test.createTestingModule({
      imports: [buildAdminModule(createTestConfig())],
    })
      .overrideProvider(HealthService)
      .useValue(healthy)
      .compile();
    const adminApp = adminModule.createNestApplication<NestExpressApplication>({
      logger: false,
    });
    await adminApp.init();
    try {
      await request(adminApp.getHttpServer()).get('/health/live').expect(200);
      await request(adminApp.getHttpServer()).get('/v1/health').expect(404);
      await request(adminApp.getHttpServer()).get('/v1/config').expect(404);
    } finally {
      await adminApp.close();
    }
  });
});
