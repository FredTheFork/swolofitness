import { Test, type TestingModule } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { loadConfig } from '@swolo/platform';
import request from 'supertest';
import { buildAppModule } from '../../src/app.module.js';
import { ProblemDetailsFilter } from '../../src/system/problem-details.filter.js';

const describeIntegration =
  process.env.RUN_INTEGRATION === '1' ? describe : describe.skip;

describeIntegration('local stack integration', () => {
  let app: NestExpressApplication;
  let module: TestingModule;

  beforeAll(async () => {
    const config = loadConfig({ loadEnvFile: false });
    module = await Test.createTestingModule({
      imports: [buildAppModule(config)],
    }).compile();
    app = module.createNestApplication<NestExpressApplication>({ logger: false });
    app.useGlobalFilters(new ProblemDetailsFilter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('reports ready against the real PostGIS and Redis containers', async () => {
    const response = await request(app.getHttpServer())
      .get('/health/ready')
      .expect(200);
    expect(response.body.status).toBe('ok');
    expect(response.body.checks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'database', status: 'ok' }),
        expect.objectContaining({ name: 'redis', status: 'ok' }),
      ]),
    );
  });

  it('serves the seeded MapLibre style through the API', async () => {
    const response = await request(app.getHttpServer())
      .get('/v1/map/style.json')
      .expect(200);
    expect(response.body.metadata['swolo:fixture']).toBe(true);
  });

  it('keeps the admin surface off the member port', async () => {
    await request(app.getHttpServer()).get('/v1/admin/reports').expect(404);
  });
});
