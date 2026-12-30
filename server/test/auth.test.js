import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../src/auth/passwords.js';
import { startTestApp } from './helpers.js';

const ana = { email: 'ana@example.test', name: 'Ana', password: 'parola-de-test' };
const credentials = { email: ana.email, password: ana.password };

let app, sequelize, stop;
beforeAll(async () => ({ app, sequelize, stop } = await startTestApp()));
afterAll(() => stop());
beforeEach(async () => {
  await sequelize.query('DELETE FROM sessions');
  await sequelize.query('DELETE FROM users');
});

const rows = async (sql) => (await sequelize.query(sql))[0];
const register = (body = ana) => request(app).post('/api/auth/register').send(body);
const login = (body = credentials) => request(app).post('/api/auth/login').send(body);
const me = (cookie) => request(app).get('/api/auth/me').set('Cookie', cookie ?? '');
const cookieOf = (res) => res.headers['set-cookie'][0].split(';')[0];

describe('parole', () => {
  it('aceeași parolă primește hash-uri diferite, ambele valide', async () => {
    const [a, b] = await Promise.all([hashPassword('secret123'), hashPassword('secret123')]);
    expect(a).not.toBe(b);
    expect(await verifyPassword('secret123', a)).toBe(true);
    expect(await verifyPassword('secret124', a)).toBe(false);
  });
});

describe('cont nou', () => {
  it('creează contul și autentifică utilizatorul', async () => {
    const res = await register();
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ user: { id: expect.any(Number), email: ana.email, name: 'Ana' } });
    expect((await me(cookieOf(res))).body).toEqual(res.body);
  });

  it('nu păstrează în bază nici parola, nici tokenul', async () => {
    const token = cookieOf(await register()).split('=')[1];
    const stored = JSON.stringify([await rows('SELECT * FROM users'), await rows('SELECT * FROM sessions')]);
    expect(stored).toContain('scrypt$');
    expect(stored).not.toContain(ana.password);
    expect(stored).not.toContain(token);
  });

  it('refuză un email folosit, chiar scris cu alte majuscule', async () => {
    await register();
    const res = await register({ ...ana, email: ' ANA@Example.test ' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('din două cereri simultane cu același email reușește una', async () => {
    const results = await Promise.all([register(), register()]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await rows('SELECT id FROM users')).toHaveLength(1);
  });

  it.each([
    ['email greșit', { ...ana, email: 'ana' }, 'email'],
    ['email lipsă', { name: 'Ana', password: ana.password }, 'email'],
    ['nume gol', { ...ana, name: '   ' }, 'name'],
    ['parolă scurtă', { ...ana, password: '1234567' }, 'password'],
    ['parolă prea lungă', { ...ana, password: 'x'.repeat(129) }, 'password'],
    ['parolă care nu e text', { ...ana, password: 12345678 }, 'password'],
    ['câmp necunoscut', { ...ana, role: 'manager' }, ''],
  ])('refuză: %s', async (_, body, field) => {
    const res = await register(body);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.fields.map((f) => f.field)).toEqual([field]);
    expect(await rows('SELECT id FROM users')).toHaveLength(0);
  });

  it('refuză o cerere fără corp JSON', async () => {
    expect((await request(app).post('/api/auth/register')).status).toBe(400);
  });
});

describe('login', () => {
  beforeEach(() => register());

  it('acceptă datele corecte, indiferent de majusculele din email', async () => {
    const res = await login({ ...credentials, email: 'Ana@EXAMPLE.test' });
    expect(res.status).toBe(200);
    expect((await me(cookieOf(res))).status).toBe(200);
  });

  it('răspunde identic la parolă greșită și la email inexistent', async () => {
    const wrongPassword = await login({ ...credentials, password: 'alta-parola' });
    const unknownEmail = await login({ ...credentials, email: 'nimeni@example.test' });
    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(unknownEmail.body).toEqual(wrongPassword.body);
    expect(wrongPassword.headers['set-cookie']).toBeUndefined();
  });

  it('nu trimite niciodată hash-ul parolei', async () => {
    const res = await login();
    const current = await me(cookieOf(res));
    expect(res.text + current.text).not.toMatch(/scrypt|password/i);
  });

  it('protejează cookie-ul', async () => {
    const header = (await login()).headers['set-cookie'][0];
    expect(header).toContain('HttpOnly');
    expect(header).toContain('SameSite=Lax');
    expect(header).not.toContain('Secure');
  });
});

describe('sesiuni', () => {
  it('fără cookie sau cu token inventat răspunde 401', async () => {
    for (const cookie of [undefined, 'session=inventat']) {
      const res = await me(cookie);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHENTICATED');
    }
  });

  it('logout anulează sesiunea pe server și doar pe aceea', async () => {
    const first = cookieOf(await register());
    const second = cookieOf(await login());
    const res = await request(app).post('/api/auth/logout').set('Cookie', first);
    expect(res.status).toBe(204);
    expect((await me(first)).status).toBe(401);
    expect((await me(second)).status).toBe(200);
  });

  it('o sesiune expirată este refuzată, iar loginul următor o șterge', async () => {
    const cookie = cookieOf(await register());
    const { Session } = sequelize.models;
    await Session.update({ expiresAt: new Date(Date.now() - 1000) }, { where: {} });
    expect((await me(cookie)).status).toBe(401);
    await login();
    expect(await rows('SELECT * FROM sessions')).toHaveLength(1);
  });

  it('cu cookieSecure, cookie-ul este marcat Secure', async () => {
    const secure = await startTestApp({ cookieSecure: true });
    try {
      const res = await request(secure.app).post('/api/auth/register').send(ana);
      expect(res.headers['set-cookie'][0]).toContain('Secure');
    } finally {
      await secure.stop();
    }
  });
});
