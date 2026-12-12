import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';

describe('Web session and book lifecycle', () => {
  let app: INestApplication<App>;
  beforeAll(async () => {
    const fixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = fixture.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
  });
  afterAll(async () => app?.close());

  it('registers, creates a book, finds a person, rotates cookies and logs out', async () => {
    const client = request.agent(app.getHttpServer());
    const username = randomUUID();
    const account = {
      username,
      password: randomUUID(),
      email: username + '@example.test',
    };
    const header = { 'X-OpenZupu-Session': 'cookie' };
    await client.post('/api/auth/register').send(account).expect(201);
    const login = await client
      .post('/api/auth/login')
      .set(header)
      .send(account)
      .expect(201);
    expect(Object.keys(login.body as Record<string, unknown>)).toEqual([
      'user',
    ]);
    const book = await client
      .post('/api/projects')
      .send({ name: '江南支谱' })
      .expect(201);
    const projectId = (book.body as { id: string }).id;
    await client
      .post('/api/persons')
      .send({
        projectId,
        surname: '林',
        givenName: '清和',
        birthDate: '清咸丰三年',
        isLiving: false,
      })
      .expect(201);
    await client
      .post('/api/generations/replace-poem')
      .send({
        projectId,
        poem: '清、和',
        startGeneration: 12,
      })
      .expect(201);
    const refresh = await client
      .post('/api/auth/refresh')
      .set(header)
      .expect(201);
    expect(Object.keys(refresh.body as Record<string, unknown>)).toEqual([
      'user',
    ]);
    const rows = await client
      .get('/api/persons')
      .query({ projectId })
      .expect(200);
    expect(rows.body).toMatchObject([
      { givenName: '清和', birthDate: '清咸丰三年' },
    ]);
    const books = await client.get('/api/projects').expect(200);
    expect(books.body).toMatchObject([{ _count: { persons: 1 } }]);
    await client.post('/api/auth/logout').expect(201);
    await client.get('/api/projects').expect(401);
  }, 30000);
});
