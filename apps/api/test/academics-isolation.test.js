'use strict';
require('./setup-env');

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { NestFactory } = require('@nestjs/core');
const { getConnectionToken, getModelToken } = require('@nestjs/mongoose');
const { Types } = require('mongoose');

const { AppModule } = require('../dist/app.module');
const { configureApp } = require('../dist/app.setup');
const { College } = require('../dist/colleges/schemas/college.schema');
const { UsersService } = require('../dist/users/users.service');
const { PasswordService } = require('../dist/auth/password.service');
const { RolesService } = require('../dist/tenancy/roles.service');
const { MembershipsService } = require('../dist/tenancy/memberships.service');

const PASSWORD = 'TestPassword123';

let app;
let base;
let db;
const ids = {};
const cookies = {};

async function req(method, path, { cookie, slug, body } = {}) {
  const res = await fetch(`${base}/api/v1${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(cookie ? { cookie } : {}),
      ...(slug ? { 'x-tenant-slug': slug } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, body: json, headers: res.headers };
}

const as = (who, slug) => ({
  get: (path) => req('GET', path, { cookie: cookies[who], slug }),
  post: (path, body) => req('POST', path, { cookie: cookies[who], slug, body }),
  patch: (path, body) => req('PATCH', path, { cookie: cookies[who], slug, body }),
  del: (path) => req('DELETE', path, { cookie: cookies[who], slug }),
});

async function login(email) {
  const r = await req('POST', '/auth/login', { body: { email, password: PASSWORD } });
  assert.equal(r.status, 200, `login failed for ${email}`);
  const cookie = r.headers.getSetCookie().find((c) => c.startsWith('cos_session='));
  assert.ok(cookie, `no session cookie for ${email}`);
  return cookie.split(';')[0];
}

const countIn = (collection, collegeKey) =>
  db.collection(collection).countDocuments({ collegeId: new Types.ObjectId(ids[collegeKey]) });

async function setup() {
  app = await NestFactory.create(AppModule, { logger: ['error'] });
  configureApp(app);
  await app.listen(0);
  base = `http://127.0.0.1:${app.getHttpServer().address().port}`;

  db = app.get(getConnectionToken(), { strict: false });
  assert.match(db.name, /_test$/, 'tests must run on a *_test database');
  await Promise.all(
    Object.values(db.models).map(async (model) => {
      await model.init();
      await model.deleteMany({});
    }),
  );

  const colleges = app.get(getModelToken(College.name), { strict: false });
  const users = app.get(UsersService, { strict: false });
  const passwords = app.get(PasswordService, { strict: false });
  const roles = app.get(RolesService, { strict: false });
  const memberships = app.get(MembershipsService, { strict: false });

  const alpha = await colleges.create({ name: 'Alpha College', subdomain: 'alpha', email: 'info@alpha.test' });
  const beta = await colleges.create({ name: 'Beta College', subdomain: 'beta', email: 'info@beta.test' });
  ids.alpha = String(alpha._id);
  ids.beta = String(beta._id);
  await roles.ensureDefaultRoles(ids.alpha);
  await roles.ensureDefaultRoles(ids.beta);

  const passwordHash = await passwords.hash(PASSWORD);
  const person = async (email, fullName) => String((await users.create({ fullName, email, passwordHash }))._id);
  const join = async (userId, collegeKey, roleKey) => {
    const role = await roles.findByKey(ids[collegeKey], roleKey);
    await memberships.add(ids[collegeKey], userId, [role._id]);
  };

  await join(await person('ownera@alpha.test', 'Owner A'), 'alpha', 'college_owner');
  await join(await person('teachera@alpha.test', 'Teacher A'), 'alpha', 'teacher');
  await join(await person('ownerb@beta.test', 'Owner B'), 'beta', 'college_owner');

  cookies.ownerA = await login('ownera@alpha.test');
  cookies.teacherA = await login('teachera@alpha.test');
  cookies.ownerB = await login('ownerb@beta.test');

  const deptA = await as('ownerA', 'alpha').post('/departments', { name: 'Computing', code: 'CMP' });
  const deptB = await as('ownerB', 'beta').post('/departments', { name: 'Computing', code: 'CMP' });
  assert.equal(deptA.status, 201);
  assert.equal(deptB.status, 201);
  ids.deptA = deptA.body.data.id;
  ids.deptB = deptB.body.data.id;
}

const program = (departmentId, over = {}) => ({
  name: 'Bachelor of IT',
  code: 'bit',
  departmentId,
  structureType: 'semester',
  periodCount: 8,
  durationYears: 4,
  ...over,
});

describe('Academic structure isolation', () => {
  before(setup);
  after(async () => {
    if (app) await app.close();
  });

  describe('programs', () => {
    it('each college creates its own, even with the same code', async () => {
      const a = await as('ownerA', 'alpha').post('/programs', program(ids.deptA));
      const b = await as('ownerB', 'beta').post('/programs', program(ids.deptB));
      assert.equal(a.status, 201);
      assert.equal(b.status, 201);
      assert.equal(a.body.data.code, 'BIT');
      assert.equal('collegeId' in a.body.data, false, 'collegeId must never be exposed');
      ids.progA = a.body.data.id;
      ids.progB = b.body.data.id;
    });

    it('rejects a duplicate code inside one college', async () => {
      const r = await as('ownerA', 'alpha').post('/programs', program(ids.deptA, { name: 'Other' }));
      assert.equal(r.status, 409);
    });

    it('rejects a department that belongs to another college', async () => {
      const before = await countIn('programs', 'beta');
      const r = await as('ownerB', 'beta').post('/programs', program(ids.deptA, { code: 'BAD', name: 'Bad' }));
      assert.equal(r.status, 400);
      assert.equal(await countIn('programs', 'beta'), before, 'nothing may be created');
      const moved = await as('ownerB', 'beta').patch(`/programs/${ids.progB}`, { departmentId: ids.deptA });
      assert.equal(moved.status, 400);
      const still = await as('ownerB', 'beta').get(`/programs/${ids.progB}`);
      assert.equal(still.body.data.departmentId, ids.deptB);
    });

    it('rejects an archived department', async () => {
      const old = await as('ownerA', 'alpha').post('/departments', { name: 'Old', code: 'OLD' });
      await as('ownerA', 'alpha').del(`/departments/${old.body.data.id}`);
      const r = await as('ownerA', 'alpha').post('/programs', program(old.body.data.id, { code: 'OLDP', name: 'Old Program' }));
      assert.equal(r.status, 400);
    });

    it('College B cannot read, edit, archive or generate terms for College A program', async () => {
      const b = as('ownerB', 'beta');
      assert.equal((await b.get(`/programs/${ids.progA}`)).status, 404);
      assert.equal((await b.patch(`/programs/${ids.progA}`, { name: 'HACKED' })).status, 404);
      assert.equal((await b.del(`/programs/${ids.progA}`)).status, 404);
      assert.equal((await b.post(`/programs/${ids.progA}/generate-terms`)).status, 404);
      const still = await as('ownerA', 'alpha').get(`/programs/${ids.progA}`);
      assert.equal(still.body.data.name, 'Bachelor of IT');
      assert.equal(still.body.data.status, 'active');
    });

    it('lists only the callers own programs, even when filtering by another colleges department', async () => {
      const a = (await as('ownerA', 'alpha').get('/programs')).body.data.map((p) => p.id);
      assert.ok(a.includes(ids.progA) && !a.includes(ids.progB));
      const other = await as('ownerB', 'beta').get(`/programs?departmentId=${ids.deptA}`);
      assert.equal(other.status, 200);
      assert.equal(other.body.meta.total, 0);
    });

    it('validates the structure', async () => {
      const a = as('ownerA', 'alpha');
      assert.equal((await a.post('/programs', program(ids.deptA, { code: 'X1', periodCount: 0 }))).status, 400);
      assert.equal((await a.post('/programs', program(ids.deptA, { code: 'X2', structureType: 'weekly' }))).status, 400);
      assert.equal((await a.post('/programs', program('not-an-id', { code: 'X3' }))).status, 400);
    });

    it('rejects collegeId in the body and operator injection in queries', async () => {
      const a = as('ownerA', 'alpha');
      assert.equal((await a.post('/programs', program(ids.deptA, { code: 'EV', collegeId: ids.beta }))).status, 400);
      assert.equal((await a.get('/programs?status%5B%24ne%5D=archived')).status, 400);
    });

    it('a teacher can view but not create', async () => {
      const t = as('teacherA', 'alpha');
      assert.equal((await t.get('/programs')).status, 200);
      assert.equal((await t.post('/programs', program(ids.deptA, { code: 'TP', name: 'T' }))).status, 403);
    });
  });

  describe('terms', () => {
    it('generates one term per period, and again without duplicating', async () => {
      const first = await as('ownerA', 'alpha').post(`/programs/${ids.progA}/generate-terms`);
      assert.equal(first.status, 201);
      assert.equal(first.body.data.created.length, 8);
      assert.deepEqual(
        first.body.data.created.map((t) => t.name),
        ['Semester 1', 'Semester 2', 'Semester 3', 'Semester 4', 'Semester 5', 'Semester 6', 'Semester 7', 'Semester 8'],
      );
      const again = await as('ownerA', 'alpha').post(`/programs/${ids.progA}/generate-terms`);
      assert.equal(again.body.data.created.length, 0);
      assert.equal(again.body.data.skipped, 8);
      ids.termA = first.body.data.created[0].id;
    });

    it('does not generate for a custom structure', async () => {
      const custom = await as('ownerA', 'alpha').post(
        '/programs',
        program(ids.deptA, { code: 'DIP', name: 'Diploma', structureType: 'custom', periodCount: 3 }),
      );
      assert.equal(custom.status, 201);
      const r = await as('ownerA', 'alpha').post(`/programs/${custom.body.data.id}/generate-terms`);
      assert.equal(r.status, 400);
    });

    it('College B cannot see or change College A terms', async () => {
      const b = as('ownerB', 'beta');
      const list = await b.get(`/terms?programId=${ids.progA}`);
      assert.equal(list.status, 200);
      assert.equal(list.body.meta.total, 0);
      assert.equal((await b.get(`/terms/${ids.termA}`)).status, 404);
      assert.equal((await b.patch(`/terms/${ids.termA}`, { name: 'HACKED' })).status, 404);
      assert.equal((await b.del(`/terms/${ids.termA}`)).status, 404);
      const mine = await as('ownerA', 'alpha').get(`/terms?programId=${ids.progA}`);
      assert.equal(mine.body.meta.total, 8);
    });

    it('College B cannot attach a term to College A program', async () => {
      const before = await countIn('terms', 'beta');
      const r = await as('ownerB', 'beta').post('/terms', { programId: ids.progA, name: 'Sneaky', order: 1 });
      assert.equal(r.status, 400);
      assert.equal(await countIn('terms', 'beta'), before);
    });

    it('rejects duplicate order or name in one program, allows extra terms', async () => {
      const a = as('ownerA', 'alpha');
      assert.equal((await a.post('/terms', { programId: ids.progA, name: 'Another', order: 1 })).status, 409);
      assert.equal((await a.post('/terms', { programId: ids.progA, name: 'Semester 1', order: 9 })).status, 409);
      const extra = await a.post('/terms', { programId: ids.progA, name: 'Summer', order: 9 });
      assert.equal(extra.status, 201);
      assert.equal((await a.patch(`/terms/${extra.body.data.id}`, { order: 1 })).status, 409);
      const renamed = await a.patch(`/terms/${extra.body.data.id}`, { name: 'Summer School' });
      assert.equal(renamed.status, 200);
      assert.equal(renamed.body.data.name, 'Summer School');
      const archived = await a.del(`/terms/${extra.body.data.id}`);
      assert.equal(archived.body.data.status, 'archived');
    });

    it('a teacher can view but not create terms', async () => {
      const t = as('teacherA', 'alpha');
      assert.equal((await t.get('/terms')).status, 200);
      assert.equal((await t.post('/terms', { programId: ids.progA, name: 'X', order: 20 })).status, 403);
    });
  });

  describe('academic sessions', () => {
    it('creates sessions and validates dates', async () => {
      const a = as('ownerA', 'alpha');
      const s1 = await a.post('/academic-sessions', { name: '2026 Session', code: '2026', startDate: '2026-01-15', endDate: '2026-12-15' });
      const s2 = await a.post('/academic-sessions', { name: '2027 Session', code: '2027', startDate: '2027-01-15', endDate: '2027-12-15' });
      assert.equal(s1.status, 201);
      assert.equal(s2.status, 201);
      assert.equal(s1.body.data.startDate, '2026-01-15', 'date-only value must not shift');
      ids.s1 = s1.body.data.id;
      ids.s2 = s2.body.data.id;

      const backwards = await a.post('/academic-sessions', { name: 'Bad', code: 'BAD', startDate: '2026-12-15', endDate: '2026-01-15' });
      const fake = await a.post('/academic-sessions', { name: 'Bad', code: 'BAD2', startDate: '2026-02-30', endDate: '2026-12-15' });
      const format = await a.post('/academic-sessions', { name: 'Bad', code: 'BAD3', startDate: '15/01/2026', endDate: '2026-12-15' });
      assert.equal(backwards.status, 400);
      assert.equal(fake.status, 400);
      assert.equal(format.status, 400);
      assert.equal((await a.post('/academic-sessions', { name: 'Dup', code: '2026', startDate: '2026-01-01', endDate: '2026-02-01' })).status, 409);
    });

    it('only one session is current in a college', async () => {
      const a = as('ownerA', 'alpha');
      assert.equal((await a.post(`/academic-sessions/${ids.s1}/set-current`)).body.data.isCurrent, true);
      assert.equal((await a.post(`/academic-sessions/${ids.s2}/set-current`)).body.data.isCurrent, true);
      const list = (await a.get('/academic-sessions')).body.data;
      assert.equal(list.filter((s) => s.isCurrent).length, 1);
      assert.equal((await a.get(`/academic-sessions/${ids.s1}`)).body.data.isCurrent, false);
    });

    it('another college has its own current session and cannot change ours', async () => {
      const b = as('ownerB', 'beta');
      const sb = await b.post('/academic-sessions', { name: '2026 Session', code: '2026', startDate: '2026-01-15', endDate: '2026-12-15' });
      assert.equal(sb.status, 201, 'same code is allowed in another college');
      assert.equal((await b.post(`/academic-sessions/${sb.body.data.id}/set-current`)).status, 200);

      assert.equal((await b.post(`/academic-sessions/${ids.s1}/set-current`)).status, 404);
      assert.equal((await b.patch(`/academic-sessions/${ids.s1}`, { name: 'HACKED' })).status, 404);
      assert.equal((await b.del(`/academic-sessions/${ids.s2}`)).status, 404);

      const ours = await as('ownerA', 'alpha').get(`/academic-sessions/${ids.s2}`);
      assert.equal(ours.body.data.isCurrent, true, 'College A current session must be untouched');
      assert.equal(ours.body.data.name, '2027 Session');
    });

    it('lists only the callers own sessions', async () => {
      const a = (await as('ownerA', 'alpha').get('/academic-sessions')).body.data;
      assert.equal(a.length, 2);
      assert.ok(a.every((s) => ['2026', '2027'].includes(s.code)));
    });

    it('updating dates is re-validated against the stored values', async () => {
      const a = as('ownerA', 'alpha');
      assert.equal((await a.patch(`/academic-sessions/${ids.s1}`, { endDate: '2025-01-01' })).status, 400);
      const ok = await a.patch(`/academic-sessions/${ids.s1}`, { endDate: '2026-11-30' });
      assert.equal(ok.status, 200);
      assert.equal(ok.body.data.endDate, '2026-11-30');
    });

    it('archiving the current session clears it, and an archived one cannot be current', async () => {
      const a = as('ownerA', 'alpha');
      const archived = await a.del(`/academic-sessions/${ids.s2}`);
      assert.equal(archived.body.data.status, 'archived');
      assert.equal(archived.body.data.isCurrent, false);
      assert.equal((await a.post(`/academic-sessions/${ids.s2}/set-current`)).status, 400);
    });

    it('a teacher can view but not create', async () => {
      const t = as('teacherA', 'alpha');
      assert.equal((await t.get('/academic-sessions')).status, 200);
      const r = await t.post('/academic-sessions', { name: 'T', code: 'TT', startDate: '2030-01-01', endDate: '2030-12-01' });
      assert.equal(r.status, 403);
    });
  });
});