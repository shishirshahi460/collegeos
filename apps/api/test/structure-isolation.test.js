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
const { gradeFor, scaleProblem } = require('../dist/academics/grading');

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
  put: (path, body) => req('PUT', path, { cookie: cookies[who], slug, body }),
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

const bands = () => [
  { grade: 'A', minPercent: 80, gradePoint: 4.0 },
  { grade: 'B', minPercent: 60, gradePoint: 3.0 },
  { grade: 'C', minPercent: 40, gradePoint: 2.0 },
  { grade: 'F', minPercent: 0, gradePoint: 0 },
];
const scheme = (over = {}) => ({ name: 'Percentage Scale', code: 'pct', maxGpa: 4, passPercent: 40, scale: bands(), ...over });
const program = (departmentId, over = {}) => ({
  name: 'Bachelor of IT',
  code: 'bit',
  departmentId,
  structureType: 'semester',
  periodCount: 8,
  ...over,
});
const subject = (programId, termId, over = {}) => ({
  programId,
  termId,
  code: 'csc101',
  name: 'Programming',
  creditHours: 3,
  fullMarks: 100,
  passMarks: 40,
  internalMarks: 40,
  externalMarks: 60,
  ...over,
});
const section = (programId, academicSessionId, over = {}) => ({
  programId,
  academicSessionId,
  name: 'A',
  capacity: 40,
  ...over,
});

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

  const A = as('ownerA', 'alpha');
  const B = as('ownerB', 'beta');
  const dA = (await A.post('/departments', { name: 'Computing', code: 'CMP' })).body.data.id;
  const dB = (await B.post('/departments', { name: 'Computing', code: 'CMP' })).body.data.id;

  // Alpha: ek semester program (8 term) ra ek annual program (4 term)
  ids.progA1 = (await A.post('/programs', program(dA))).body.data.id;
  ids.progA2 = (await A.post('/programs', program(dA, { name: 'BBA', code: 'BBA', structureType: 'annual', periodCount: 4 }))).body.data.id;
  ids.progB1 = (await B.post('/programs', program(dB))).body.data.id;
  await A.post(`/programs/${ids.progA1}/generate-terms`);
  await A.post(`/programs/${ids.progA2}/generate-terms`);
  await B.post(`/programs/${ids.progB1}/generate-terms`);
  ids.termA1 = (await A.get(`/terms?programId=${ids.progA1}`)).body.data[0].id;
  ids.termA1b = (await A.get(`/terms?programId=${ids.progA1}`)).body.data[1].id;
  ids.termA2 = (await A.get(`/terms?programId=${ids.progA2}`)).body.data[0].id;
  ids.termB1 = (await B.get(`/terms?programId=${ids.progB1}`)).body.data[0].id;

  const sess = (code, year) => ({ name: `${year} Session`, code, startDate: `${year}-01-15`, endDate: `${year}-12-15` });
  ids.sessA1 = (await A.post('/academic-sessions', sess('2026', 2026))).body.data.id;
  ids.sessA2 = (await A.post('/academic-sessions', sess('2027', 2027))).body.data.id;
  ids.sessB1 = (await B.post('/academic-sessions', sess('2026', 2026))).body.data.id;
}

describe('Grading logic (pure)', () => {
  it('finds the right grade at the boundaries', () => {
    const s = bands();
    assert.equal(gradeFor(s, 100).grade, 'A');
    assert.equal(gradeFor(s, 80).grade, 'A');
    assert.equal(gradeFor(s, 79.99).grade, 'B');
    assert.equal(gradeFor(s, 40).grade, 'C');
    assert.equal(gradeFor(s, 0).grade, 'F');
    assert.equal(gradeFor(s, -1), null);
    assert.equal(gradeFor(s, 100.5), null);
    assert.equal(gradeFor(s, Number.NaN), null);
  });

  it('accepts a valid scale and rejects broken ones', () => {
    assert.equal(scaleProblem(bands(), 4), null);
    assert.ok(scaleProblem(bands().slice(0, 3), 4), 'must start at 0%');
    assert.ok(scaleProblem([{ grade: 'F', minPercent: 0, gradePoint: 0 }], 4), 'needs 2+ grades');
    assert.ok(scaleProblem([...bands(), { grade: 'D', minPercent: 60, gradePoint: 2.5 }], 4), 'same start');
    assert.ok(scaleProblem(bands(), 3), 'grade point above max');
  });
});

describe('Grading schemes, subjects and sections: isolation', () => {
  before(setup);
  after(async () => {
    if (app) await app.close();
  });

  describe('grading schemes', () => {
    it('each college creates its own, even with the same code', async () => {
      const a = await as('ownerA', 'alpha').post('/grading-schemes', scheme());
      const b = await as('ownerB', 'beta').post('/grading-schemes', scheme());
      assert.equal(a.status, 201);
      assert.equal(b.status, 201);
      assert.equal(a.body.data.code, 'PCT');
      assert.equal(a.body.data.scale[0].grade, 'A', 'scale is returned highest first');
      assert.equal('collegeId' in a.body.data, false);
      ids.gsA = a.body.data.id;
      ids.gsB = b.body.data.id;
      assert.equal((await as('ownerA', 'alpha').post('/grading-schemes', scheme())).status, 409);
    });

    it('rejects invalid scales', async () => {
      const a = as('ownerA', 'alpha');
      const bad = (scale, over = {}) => a.post('/grading-schemes', scheme({ code: 'BAD', scale, ...over }));
      assert.equal((await bad([{ grade: 'F', minPercent: 0, gradePoint: 0 }])).status, 400, 'one band');
      assert.equal((await bad(bands().slice(0, 3))).status, 400, 'no 0% band');
      assert.equal((await bad([...bands(), { grade: 'D', minPercent: 60, gradePoint: 2.5 }])).status, 400, 'same start');
      assert.equal((await bad(bands().map((b) => (b.grade === 'A' ? { ...b, gradePoint: 5 } : b)))).status, 400, 'above max');
      assert.equal((await bad(bands().map((b) => (b.grade === 'A' ? { ...b, gradePoint: 2.5 } : b)))).status, 400, 'higher % lower point');
      assert.equal((await bad(bands().map((b) => (b.grade === 'C' ? { ...b, grade: 'B' } : b)))).status, 400, 'repeated grade');
      assert.equal((await bad(bands().map((b) => (b.grade === 'A' ? { ...b, minPercent: 101 } : b)))).status, 400, 'over 100%');
      assert.equal(await countIn('grading_schemes', 'alpha'), 1, 'nothing invalid may be saved');
    });

    it('College B cannot read, edit or archive College A scheme', async () => {
      const b = as('ownerB', 'beta');
      assert.equal((await b.get(`/grading-schemes/${ids.gsA}`)).status, 404);
      assert.equal((await b.patch(`/grading-schemes/${ids.gsA}`, { name: 'HACKED' })).status, 404);
      assert.equal((await b.del(`/grading-schemes/${ids.gsA}`)).status, 404);
      const still = await as('ownerA', 'alpha').get(`/grading-schemes/${ids.gsA}`);
      assert.equal(still.body.data.name, 'Percentage Scale');
      assert.equal(still.body.data.status, 'active');
    });

    it('lists only the callers own schemes', async () => {
      const a = (await as('ownerA', 'alpha').get('/grading-schemes')).body.data.map((s) => s.id);
      assert.ok(a.includes(ids.gsA) && !a.includes(ids.gsB));
    });

    it('re-validates the scale on update', async () => {
      const a = as('ownerA', 'alpha');
      assert.equal((await a.patch(`/grading-schemes/${ids.gsA}`, { maxGpa: 3 })).status, 400, 'existing 4.0 is now above max');
      const bad = await a.patch(`/grading-schemes/${ids.gsA}`, { scale: bands().slice(0, 3) });
      assert.equal(bad.status, 400);
      const ok = await a.patch(`/grading-schemes/${ids.gsA}`, { name: 'Percentage Scale v2' });
      assert.equal(ok.status, 200);
      assert.equal(ok.body.data.name, 'Percentage Scale v2');
    });

    it('program and scheme must belong to the same college', async () => {
      const b = as('ownerB', 'beta');
      assert.equal((await b.put(`/programs/${ids.progB1}/grading-scheme`, { gradingSchemeId: ids.gsA })).status, 400);
      assert.equal((await b.put(`/programs/${ids.progA1}/grading-scheme`, { gradingSchemeId: ids.gsB })).status, 404);
      assert.equal((await as('ownerA', 'alpha').put(`/programs/${ids.progA1}/grading-scheme`, {})).status, 400);

      const prog = await as('ownerA', 'alpha').get(`/programs/${ids.progA1}`);
      assert.equal(prog.body.data.gradingSchemeId, null, 'nothing may have been assigned');
      const progB = await b.get(`/programs/${ids.progB1}`);
      assert.equal(progB.body.data.gradingSchemeId, null);
    });

    it('assigns, blocks archiving while in use, then allows it after unassigning', async () => {
      const a = as('ownerA', 'alpha');
      const set = await a.put(`/programs/${ids.progA1}/grading-scheme`, { gradingSchemeId: ids.gsA });
      assert.equal(set.status, 200);
      assert.equal((await a.get(`/programs/${ids.progA1}`)).body.data.gradingSchemeId, ids.gsA);

      assert.equal((await a.del(`/grading-schemes/${ids.gsA}`)).status, 409);
      assert.equal((await a.put(`/programs/${ids.progA1}/grading-scheme`, { gradingSchemeId: null })).status, 200);
      assert.equal((await a.get(`/programs/${ids.progA1}`)).body.data.gradingSchemeId, null);

      const archived = await a.del(`/grading-schemes/${ids.gsA}`);
      assert.equal(archived.status, 200);
      assert.equal(archived.body.data.status, 'archived');
      assert.equal((await a.put(`/programs/${ids.progA1}/grading-scheme`, { gradingSchemeId: ids.gsA })).status, 400);
    });

    it('a teacher can view but not create', async () => {
      const t = as('teacherA', 'alpha');
      assert.equal((await t.get('/grading-schemes')).status, 200);
      assert.equal((await t.post('/grading-schemes', scheme({ code: 'TT' }))).status, 403);
    });
  });

  describe('subjects', () => {
    it('each college creates its own, even with the same code', async () => {
      const a = await as('ownerA', 'alpha').post('/subjects', subject(ids.progA1, ids.termA1));
      const b = await as('ownerB', 'beta').post('/subjects', subject(ids.progB1, ids.termB1));
      assert.equal(a.status, 201);
      assert.equal(b.status, 201);
      assert.equal(a.body.data.code, 'CSC101');
      assert.equal(a.body.data.kind, 'compulsory');
      assert.equal('collegeId' in a.body.data, false);
      ids.subA = a.body.data.id;
      ids.subB = b.body.data.id;
    });

    it('rejects a duplicate code in the same program, allows it in another program', async () => {
      const a = as('ownerA', 'alpha');
      assert.equal((await a.post('/subjects', subject(ids.progA1, ids.termA1b))).status, 409);
      assert.equal((await a.post('/subjects', subject(ids.progA2, ids.termA2))).status, 201);
    });

    it('rejects a program or term from another college', async () => {
      const b = as('ownerB', 'beta');
      const before = await countIn('subjects', 'beta');
      assert.equal((await b.post('/subjects', subject(ids.progA1, ids.termA1, { code: 'X1' }))).status, 400, 'program of College A');
      assert.equal((await b.post('/subjects', subject(ids.progB1, ids.termA1, { code: 'X2' }))).status, 400, 'term of College A');
      assert.equal(await countIn('subjects', 'beta'), before, 'nothing may be created');
    });

    it('rejects a term that belongs to a different program of the same college', async () => {
      const a = as('ownerA', 'alpha');
      assert.equal((await a.post('/subjects', subject(ids.progA1, ids.termA2, { code: 'MIX' }))).status, 400);
      assert.equal((await a.patch(`/subjects/${ids.subA}`, { termId: ids.termA2 })).status, 400);
      assert.equal((await a.get(`/subjects/${ids.subA}`)).body.data.termId, ids.termA1);
      const moved = await a.patch(`/subjects/${ids.subA}`, { termId: ids.termA1b });
      assert.equal(moved.status, 200, 'another term of the same program is fine');
      await a.patch(`/subjects/${ids.subA}`, { termId: ids.termA1 });
    });

    it('validates marks', async () => {
      const a = as('ownerA', 'alpha');
      const bad = (over) => a.post('/subjects', subject(ids.progA1, ids.termA1, { code: 'MRK', ...over }));
      assert.equal((await bad({ passMarks: 120 })).status, 400, 'pass above full');
      assert.equal((await bad({ externalMarks: undefined })).status, 400, 'internal without external');
      assert.equal((await bad({ internalMarks: 30 })).status, 400, 'does not add up');
      assert.equal((await bad({ fullMarks: 0 })).status, 400);
      const ok = await bad({ code: 'MRK2', fullMarks: 50, passMarks: 20, internalMarks: 20, externalMarks: 30 });
      assert.equal(ok.status, 201);
      const none = await bad({ code: 'MRK3', internalMarks: undefined, externalMarks: undefined });
      assert.equal(none.status, 201, 'internal/external are optional');
      assert.equal((await a.patch(`/subjects/${ids.subA}`, { passMarks: 150 })).status, 400, 'merged with stored full marks');
    });

    it('College B cannot read, edit or archive College A subject', async () => {
      const b = as('ownerB', 'beta');
      assert.equal((await b.get(`/subjects/${ids.subA}`)).status, 404);
      assert.equal((await b.patch(`/subjects/${ids.subA}`, { name: 'HACKED' })).status, 404);
      assert.equal((await b.del(`/subjects/${ids.subA}`)).status, 404);
      const still = await as('ownerA', 'alpha').get(`/subjects/${ids.subA}`);
      assert.equal(still.body.data.name, 'Programming');
      assert.equal(still.body.data.status, 'active');
    });

    it('lists only the callers own subjects, even when filtering by another college', async () => {
      const a = (await as('ownerA', 'alpha').get('/subjects')).body.data.map((s) => s.id);
      assert.ok(a.includes(ids.subA) && !a.includes(ids.subB));
      const other = await as('ownerB', 'beta').get(`/subjects?programId=${ids.progA1}`);
      assert.equal(other.status, 200);
      assert.equal(other.body.meta.total, 0);
      const byTerm = await as('ownerB', 'beta').get(`/subjects?termId=${ids.termA1}`);
      assert.equal(byTerm.body.meta.total, 0);
    });

    it('rejects collegeId, programId changes and operator injection', async () => {
      const a = as('ownerA', 'alpha');
      assert.equal((await a.post('/subjects', subject(ids.progA1, ids.termA1, { code: 'EV', collegeId: ids.beta }))).status, 400);
      assert.equal((await a.patch(`/subjects/${ids.subA}`, { programId: ids.progA2 })).status, 400);
      assert.equal((await a.get('/subjects?status%5B%24ne%5D=archived')).status, 400);
    });

    it('a teacher can view but not create', async () => {
      const t = as('teacherA', 'alpha');
      assert.equal((await t.get('/subjects')).status, 200);
      assert.equal((await t.post('/subjects', subject(ids.progA1, ids.termA1, { code: 'TS' }))).status, 403);
    });
  });

  describe('sections', () => {
    it('each college creates its own', async () => {
      const a = await as('ownerA', 'alpha').post('/sections', section(ids.progA1, ids.sessA1));
      const b = await as('ownerB', 'beta').post('/sections', section(ids.progB1, ids.sessB1));
      assert.equal(a.status, 201);
      assert.equal(b.status, 201);
      assert.equal('collegeId' in a.body.data, false);
      ids.secA = a.body.data.id;
      ids.secB = b.body.data.id;
    });

    it('rejects duplicate names in the same program and session only', async () => {
      const a = as('ownerA', 'alpha');
      assert.equal((await a.post('/sections', section(ids.progA1, ids.sessA1))).status, 409);
      assert.equal((await a.post('/sections', section(ids.progA1, ids.sessA2))).status, 201, 'other session');
      assert.equal((await a.post('/sections', section(ids.progA2, ids.sessA1))).status, 201, 'other program');
      assert.equal((await a.post('/sections', section(ids.progA1, ids.sessA1, { name: 'B' }))).status, 201);
    });

    it('rejects a program or session from another college', async () => {
      const b = as('ownerB', 'beta');
      const before = await countIn('sections', 'beta');
      assert.equal((await b.post('/sections', section(ids.progA1, ids.sessB1, { name: 'X' }))).status, 400, 'program of College A');
      assert.equal((await b.post('/sections', section(ids.progB1, ids.sessA1, { name: 'Y' }))).status, 400, 'session of College A');
      assert.equal(await countIn('sections', 'beta'), before);
    });

    it('rejects an archived session or program', async () => {
      const a = as('ownerA', 'alpha');
      const old = await a.post('/academic-sessions', { name: 'Old', code: 'OLD', startDate: '2020-01-01', endDate: '2020-12-01' });
      await a.del(`/academic-sessions/${old.body.data.id}`);
      assert.equal((await a.post('/sections', section(ids.progA1, old.body.data.id, { name: 'Z' }))).status, 400);
    });

    it('College B cannot read, edit or archive College A section', async () => {
      const b = as('ownerB', 'beta');
      assert.equal((await b.get(`/sections/${ids.secA}`)).status, 404);
      assert.equal((await b.patch(`/sections/${ids.secA}`, { name: 'HACKED' })).status, 404);
      assert.equal((await b.del(`/sections/${ids.secA}`)).status, 404);
      const still = await as('ownerA', 'alpha').get(`/sections/${ids.secA}`);
      assert.equal(still.body.data.name, 'A');
      assert.equal(still.body.data.status, 'active');
    });

    it('lists only the callers own sections', async () => {
      const a = (await as('ownerA', 'alpha').get('/sections')).body.data.map((s) => s.id);
      assert.ok(a.includes(ids.secA) && !a.includes(ids.secB));
      const other = await as('ownerB', 'beta').get(`/sections?academicSessionId=${ids.sessA1}`);
      assert.equal(other.body.meta.total, 0);
    });

    it('validates capacity and updates', async () => {
      const a = as('ownerA', 'alpha');
      assert.equal((await a.post('/sections', section(ids.progA1, ids.sessA1, { name: 'C', capacity: 0 }))).status, 400);
      assert.equal((await a.patch(`/sections/${ids.secA}`, { capacity: 600 })).status, 400);
      const ok = await a.patch(`/sections/${ids.secA}`, { capacity: 50 });
      assert.equal(ok.body.data.capacity, 50);
      assert.equal((await a.patch(`/sections/${ids.secA}`, { name: 'B' })).status, 409);
      assert.equal((await a.del(`/sections/${ids.secA}`)).body.data.status, 'archived');
    });

    it('a teacher can view but not create', async () => {
      const t = as('teacherA', 'alpha');
      assert.equal((await t.get('/sections')).status, 200);
      assert.equal((await t.post('/sections', section(ids.progA1, ids.sessA1, { name: 'T' }))).status, 403);
    });
  });
});