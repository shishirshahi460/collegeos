'use strict';
require('./setup-env');

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { NestFactory } = require('@nestjs/core');
const { getConnectionToken, getModelToken } = require('@nestjs/mongoose');
const { Types } = require('mongoose');
const { todayInTimezone } = require('@collegeos/calendar');

const { AppModule } = require('../dist/app.module');
const { configureApp } = require('../dist/app.setup');
const { College } = require('../dist/colleges/schemas/college.schema');
const { UsersService } = require('../dist/users/users.service');
const { PasswordService } = require('../dist/auth/password.service');
const { RolesService } = require('../dist/tenancy/roles.service');
const { MembershipsService } = require('../dist/tenancy/memberships.service');
const { CountersRepository } = require('../dist/counters/counters.repository');
const { EnrollmentsRepository } = require('../dist/enrollments/enrollments.repository');

const PASSWORD = 'TestPassword123';
const oid = (value) => new Types.ObjectId(value);

let app;
let base;
let db;
let counters;
let enrollmentsRepo;
let studentCounter = 0;
const ids = {};
const cookies = {};
const userIds = {};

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
const A = () => as('ownerA', 'alpha');
const B = () => as('ownerB', 'beta');

async function login(email) {
  const r = await req('POST', '/auth/login', { body: { email, password: PASSWORD } });
  assert.equal(r.status, 200, `login failed for ${email}`);
  const cookie = r.headers.getSetCookie().find((c) => c.startsWith('cos_session='));
  assert.ok(cookie, `no session cookie for ${email}`);
  return cookie.split(';')[0];
}

const tenantCtx = (key) => ({
  collegeId: ids[key],
  slug: key,
  collegeName: key,
  dateDisplay: 'BOTH',
  membershipId: 'test',
  roles: [],
  permissions: [],
});

const today = () => todayInTimezone('Asia/Kathmandu');
const countIn = (collection, key) => db.collection(collection).countDocuments({ collegeId: oid(ids[key]) });
const activeCount = (key, sectionId) =>
  db.collection('enrollments').countDocuments({ collegeId: oid(ids[key]), sectionId: oid(sectionId), status: 'active' });
const activeFor = (studentId) => db.collection('enrollments').countDocuments({ studentId: oid(studentId), status: 'active' });
const seats = async (key, sectionId) => {
  const doc = await db.collection('counters').findOne({ collegeId: oid(ids[key]), key: `seats:${sectionId}` });
  return doc ? doc.seq : 0;
};

async function newStudent(who = 'ownerA', slug = 'alpha') {
  studentCounter += 1;
  const r = await as(who, slug).post('/students', { firstName: 'Stu', lastName: `N${studentCounter}`, admissionDate: '2026-05-01' });
  assert.equal(r.status, 201, `student create: ${JSON.stringify(r.body)}`);
  return r.body.data.id;
}

async function mkSection(programId, sessionId, name, capacity) {
  const r = await A().post('/sections', { programId, academicSessionId: sessionId, name, ...(capacity ? { capacity } : {}) });
  assert.equal(r.status, 201, `section ${name}: ${JSON.stringify(r.body)}`);
  return r.body.data.id;
}

const enroll = (body, who = 'ownerA', slug = 'alpha') => as(who, slug).post('/enrollments', body);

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
  counters = app.get(CountersRepository, { strict: false });
  enrollmentsRepo = app.get(EnrollmentsRepository, { strict: false });

  const alpha = await colleges.create({ name: 'Alpha College', subdomain: 'alpha', email: 'info@alpha.test' });
  const beta = await colleges.create({ name: 'Beta College', subdomain: 'beta', email: 'info@beta.test' });
  ids.alpha = String(alpha._id);
  ids.beta = String(beta._id);
  await roles.ensureDefaultRoles(ids.alpha);
  await roles.ensureDefaultRoles(ids.beta);

  const passwordHash = await passwords.hash(PASSWORD);
  const person = async (key, email, fullName) => {
    userIds[key] = String((await users.create({ fullName, email, passwordHash }))._id);
    return email;
  };
  const join = async (key, collegeKey, roleKey) => {
    const role = await roles.findByKey(ids[collegeKey], roleKey);
    await memberships.add(ids[collegeKey], userIds[key], [role._id]);
  };

  const emails = {
    ownerA: await person('ownerA', 'ownera@alpha.test', 'Owner A'),
    teacherA: await person('teacherA', 'teachera@alpha.test', 'Teacher A'),
    viewerA: await person('viewerA', 'viewera@alpha.test', 'Viewer A'),
    ownerB: await person('ownerB', 'ownerb@beta.test', 'Owner B'),
  };
  await join('ownerA', 'alpha', 'college_owner');
  await join('teacherA', 'alpha', 'teacher');
  await join('ownerB', 'beta', 'college_owner');
  cookies.ownerA = await login(emails.ownerA);
  cookies.ownerB = await login(emails.ownerB);

  const viewerRole = await A().post('/tenant/roles', {
    name: 'Enrollment Viewer',
    permissions: ['college.view', 'students.view', 'enrollments.view'],
  });
  assert.equal(viewerRole.status, 201, JSON.stringify(viewerRole.body));
  await memberships.add(ids.alpha, userIds.viewerA, [oid(viewerRole.body.data.id)]);
  cookies.teacherA = await login(emails.teacherA);
  cookies.viewerA = await login(emails.viewerA);

  ids.deptA = (await A().post('/departments', { name: 'Computing', code: 'CMP' })).body.data.id;
  const deptB = (await B().post('/departments', { name: 'Computing', code: 'CMP' })).body.data.id;

  const program = (departmentId, over) => ({ name: 'Bachelor of IT', code: 'BIT', departmentId, structureType: 'semester', periodCount: 8, ...over });
  ids.progA1 = (await A().post('/programs', program(ids.deptA))).body.data.id;
  ids.progA2 = (await A().post('/programs', program(ids.deptA, { name: 'BBA', code: 'BBA', structureType: 'annual', periodCount: 4 }))).body.data.id;
  ids.progB1 = (await B().post('/programs', program(deptB))).body.data.id;
  for (const id of [ids.progA1, ids.progA2]) await A().post(`/programs/${id}/generate-terms`);
  await B().post(`/programs/${ids.progB1}/generate-terms`);

  const termsOf = async (api, programId) => (await api.get(`/terms?programId=${programId}`)).body.data.map((t) => t.id);
  [ids.t1, ids.t2, ids.t3] = (await termsOf(A(), ids.progA1)).slice(0, 3);
  ids.tY1 = (await termsOf(A(), ids.progA2))[0];
  ids.tB1 = (await termsOf(B(), ids.progB1))[0];

  const session = { name: '2026 Batch', code: '2026', startDate: '2026-01-15', endDate: '2026-12-15' };
  ids.sessA1 = (await A().post('/academic-sessions', session)).body.data.id;
  ids.sessB1 = (await B().post('/academic-sessions', session)).body.data.id;

  ids.secMain = await mkSection(ids.progA1, ids.sessA1, 'MAIN');
  ids.secOther = await mkSection(ids.progA2, ids.sessA1, 'OTHER');
  ids.secB = (await B().post('/sections', { programId: ids.progB1, academicSessionId: ids.sessB1, name: 'A' })).body.data.id;
}

describe('Enrollments', () => {
  before(setup);
  after(async () => {
    if (app) await app.close();
  });

  describe('enrolling', () => {
    it('enrolls a student, deriving program and session from the section', async () => {
      const studentId = await newStudent();
      const r = await enroll({ studentId, sectionId: ids.secMain, termId: ids.t1, rollNumber: '12' });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      const d = r.body.data;
      assert.equal(d.status, 'active');
      assert.equal(d.rollNumber, '12');
      assert.equal(d.enrollmentDate, today());
      assert.equal(d.student.id, studentId);
      assert.equal(d.program.code, 'BIT');
      assert.equal(d.academicSession.code, '2026');
      assert.equal(d.term.name, 'Semester 1');
      assert.equal(d.section.name, 'MAIN');
      assert.equal(d.previousEnrollmentId, undefined);
      assert.equal('collegeId' in d, false);
      assert.deepEqual(Object.keys(d.student).sort(), ['fullName', 'id', 'studentCode']);
      ids.enr1 = d.id;
      ids.stu1 = studentId;
    });

    it('a student can have only one active enrollment', async () => {
      const r = await enroll({ studentId: ids.stu1, sectionId: ids.secMain, termId: ids.t2 });
      assert.equal(r.status, 409);
      assert.equal(await activeFor(ids.stu1), 1);
    });

    it('rejects what does not belong together, and writes nothing', async () => {
      const s = await newStudent();
      const sb = await newStudent('ownerB', 'beta');
      const beforeA = await countIn('enrollments', 'alpha');
      const beforeB = await countIn('enrollments', 'beta');

      assert.equal((await enroll({ studentId: s, sectionId: ids.secB, termId: ids.tB1 }, 'ownerB', 'beta')).status, 400, 'student of College A');
      assert.equal((await enroll({ studentId: sb, sectionId: ids.secMain, termId: ids.tB1 }, 'ownerB', 'beta')).status, 400, 'section of College A');
      assert.equal((await enroll({ studentId: sb, sectionId: ids.secB, termId: ids.t1 }, 'ownerB', 'beta')).status, 400, 'term of College A');
      assert.equal((await enroll({ studentId: s, sectionId: ids.secB, termId: ids.t1 })).status, 400, 'section of College B');
      assert.equal((await enroll({ studentId: s, sectionId: ids.secMain, termId: ids.tB1 })).status, 400, 'term of College B');
      assert.equal((await enroll({ studentId: s, sectionId: ids.secMain, termId: ids.tY1 })).status, 400, 'term of another program');
      assert.equal((await enroll({ studentId: s, sectionId: ids.secOther, termId: ids.t1 })).status, 400, 'term of the wrong program for this section');

      assert.equal(await countIn('enrollments', 'alpha'), beforeA);
      assert.equal(await countIn('enrollments', 'beta'), beforeB);
    });

    it('only an active student can be enrolled', async () => {
      const a = A();
      const graduated = await newStudent();
      assert.equal((await a.patch(`/students/${graduated}/status`, { status: 'graduated' })).status, 200);
      const withdrawn = await newStudent();
      assert.equal((await a.patch(`/students/${withdrawn}/status`, { status: 'withdrawn' })).status, 200);
      const archived = await newStudent();
      assert.equal((await a.del(`/students/${archived}`)).status, 200);
      for (const studentId of [graduated, withdrawn, archived]) {
        assert.equal((await enroll({ studentId, sectionId: ids.secMain, termId: ids.t1 })).status, 400);
      }
    });

    it('rejects archived sections, sessions and programs', async () => {
      const a = A();
      const s = await newStudent();

      const sec = await mkSection(ids.progA1, ids.sessA1, 'ARCH');
      await a.del(`/sections/${sec}`);
      assert.equal((await enroll({ studentId: s, sectionId: sec, termId: ids.t1 })).status, 400);

      const sess = await a.post('/academic-sessions', { name: 'Temp', code: 'TMP', startDate: '2030-01-01', endDate: '2030-12-01' });
      const sec2 = await mkSection(ids.progA1, sess.body.data.id, 'S2');
      await a.del(`/academic-sessions/${sess.body.data.id}`);
      assert.equal((await enroll({ studentId: s, sectionId: sec2, termId: ids.t1 })).status, 400);

      const prog = (await a.post('/programs', { name: 'Temp Program', code: 'TMPP', departmentId: ids.deptA, structureType: 'semester', periodCount: 2 })).body.data.id;
      await a.post(`/programs/${prog}/generate-terms`);
      const termId = (await a.get(`/terms?programId=${prog}`)).body.data[0].id;
      const sec3 = await mkSection(prog, ids.sessA1, 'P3');
      await a.del(`/programs/${prog}`);
      assert.equal((await enroll({ studentId: s, sectionId: sec3, termId })).status, 400);
      assert.equal(await activeFor(s), 0);
    });

    it('validates the request and refuses fields a client must not set', async () => {
      const s = await newStudent();
      const ok = { studentId: s, sectionId: ids.secMain, termId: ids.t1 };
      const bad = [
        { sectionId: ids.secMain, termId: ids.t1 },
        { studentId: s, termId: ids.t1 },
        { studentId: s, sectionId: ids.secMain },
        { ...ok, studentId: 'nope' },
        { ...ok, rollNumber: 'a b' },
        { ...ok, rollNumber: '' },
        { ...ok, rollNumber: 'x'.repeat(21) },
        { ...ok, enrollmentDate: '2026-13-45' },
        { ...ok, enrollmentDate: '14/03/2026' },
        { ...ok, enrollmentDate: '1900-01-01' },
        { ...ok, status: 'completed' },
        { ...ok, collegeId: ids.beta },
        { ...ok, programId: ids.progA1 },
        { ...ok, academicSessionId: ids.sessA1 },
      ];
      for (const body of bad) assert.equal((await enroll(body)).status, 400, JSON.stringify(body));
      assert.equal(await activeFor(s), 0);
    });

    it('roll numbers are unique in a section among active enrollments', async () => {
      const a = A();
      const [s1, s2, s3, s4] = [await newStudent(), await newStudent(), await newStudent(), await newStudent()];
      assert.equal((await enroll({ studentId: s1, sectionId: ids.secMain, termId: ids.t1, rollNumber: '77' })).status, 201);
      assert.equal((await enroll({ studentId: s2, sectionId: ids.secMain, termId: ids.t1, rollNumber: '77' })).status, 409);
      assert.equal(await activeFor(s2), 0);
      assert.equal((await enroll({ studentId: s3, sectionId: ids.secOther, termId: ids.tY1, rollNumber: '77' })).status, 201, 'another section may reuse it');

      const ok = await enroll({ studentId: s4, sectionId: ids.secMain, termId: ids.t1, rollNumber: '78' });
      const url = `/enrollments/${ok.body.data.id}`;
      assert.equal((await a.patch(url, { rollNumber: '77' })).status, 409);
      const moved = await a.patch(url, { rollNumber: '79' });
      assert.equal(moved.status, 200);
      assert.equal(moved.body.data.rollNumber, '79');
      assert.equal((await a.patch(url, {})).status, 400);
      assert.equal((await a.patch(url, { rollNumber: 'a b' })).status, 400);
      assert.equal((await a.patch(url, { rollNumber: '80', status: 'completed' })).status, 400);
    });
  });

  describe('capacity', () => {
    it('stops at capacity and frees a seat when someone leaves', async () => {
      const sec = await mkSection(ids.progA1, ids.sessA1, 'CAP2', 2);
      const [s1, s2, s3] = [await newStudent(), await newStudent(), await newStudent()];
      const e1 = await enroll({ studentId: s1, sectionId: sec, termId: ids.t1 });
      const e2 = await enroll({ studentId: s2, sectionId: sec, termId: ids.t1 });
      assert.equal(e1.status, 201);
      assert.equal(e2.status, 201);

      const full = await enroll({ studentId: s3, sectionId: sec, termId: ids.t1 });
      assert.equal(full.status, 409);
      assert.match(full.body.message, /full/i);
      assert.equal(await seats('alpha', sec), 2);

      const end = await A().post(`/enrollments/${e1.body.data.id}/end`, { status: 'withdrawn' });
      assert.equal(end.status, 200);
      assert.equal(await seats('alpha', sec), 1);
      assert.equal((await enroll({ studentId: s3, sectionId: sec, termId: ids.t1 })).status, 201);
      assert.equal(await seats('alpha', sec), 2);
      assert.equal(await activeCount('alpha', sec), 2);
    });

    it('never exceeds capacity when many enroll at once', async () => {
      const sec = await mkSection(ids.progA1, ids.sessA1, 'CAP3', 3);
      const students = await Promise.all(Array.from({ length: 8 }, () => newStudent()));
      const results = await Promise.all(students.map((studentId) => enroll({ studentId, sectionId: sec, termId: ids.t1 })));
      assert.deepEqual(results.map((r) => r.status).sort((x, y) => x - y), [201, 201, 201, 409, 409, 409, 409, 409]);
      assert.equal(await activeCount('alpha', sec), 3);
      assert.equal(await seats('alpha', sec), 3);
    });

    it('a roll number clash does not leak a seat', async () => {
      const sec = await mkSection(ids.progA1, ids.sessA1, 'CAP5', 5);
      const [x, y] = [await newStudent(), await newStudent()];
      assert.equal((await enroll({ studentId: x, sectionId: sec, termId: ids.t1, rollNumber: '1' })).status, 201);
      assert.equal((await enroll({ studentId: y, sectionId: sec, termId: ids.t1, rollNumber: '1' })).status, 409);
      assert.equal(await seats('alpha', sec), 1);
      assert.equal(await activeCount('alpha', sec), 1);
    });

    it('the seat counter itself is atomic and separate per college', async () => {
      const ctx = tenantCtx('alpha');
      const results = await Promise.all(Array.from({ length: 6 }, () => counters.claim(ctx, 'direct', 2)));
      assert.equal(results.filter(Boolean).length, 2);
      assert.equal((await db.collection('counters').findOne({ collegeId: oid(ids.alpha), key: 'direct' })).seq, 2);
      await counters.release(ctx, 'direct');
      assert.equal(await counters.claim(ctx, 'direct', 2), true);
      assert.equal(await counters.claim(ctx, 'direct', 2), false);
      assert.equal(await counters.claim(tenantCtx('beta'), 'direct', 2), true, 'College B has its own counter');
    });
  });

  describe('College A vs College B', () => {
    it('College B cannot read, change, promote, transfer or end a College A enrollment', async () => {
      const b = B();
      const url = `/enrollments/${ids.enr1}`;
      assert.equal((await b.get(url)).status, 404);
      assert.equal((await b.patch(url, { rollNumber: '99' })).status, 404);
      assert.equal((await b.post(`${url}/promote`, { termId: ids.tB1 })).status, 404);
      assert.equal((await b.post(`${url}/transfer`, { sectionId: ids.secB, termId: ids.tB1 })).status, 404);
      assert.equal((await b.post(`${url}/end`, { status: 'withdrawn' })).status, 404);

      const still = (await A().get(url)).body.data;
      assert.equal(still.status, 'active');
      assert.equal(still.rollNumber, '12');
      assert.equal(still.term.name, 'Semester 1');
    });

    it('lists and filters only the callers own enrollments', async () => {
      const sb = await newStudent('ownerB', 'beta');
      const own = await enroll({ studentId: sb, sectionId: ids.secB, termId: ids.tB1 }, 'ownerB', 'beta');
      assert.equal(own.status, 201);

      const a = (await A().get('/enrollments?limit=100')).body.data.map((e) => e.id);
      const b = (await B().get('/enrollments?limit=100')).body.data.map((e) => e.id);
      assert.ok(a.includes(ids.enr1) && !a.includes(own.body.data.id));
      assert.ok(b.includes(own.body.data.id) && !b.includes(ids.enr1));

      assert.equal((await B().get(`/enrollments?studentId=${ids.stu1}`)).body.meta.total, 0);
      assert.equal((await B().get(`/enrollments?sectionId=${ids.secMain}`)).body.meta.total, 0);
      assert.ok((await A().get(`/enrollments?studentId=${ids.stu1}`)).body.meta.total >= 1);
      assert.equal((await A().get('/enrollments?status%5B%24ne%5D=active')).status, 400);
      assert.equal((await A().get('/enrollments/not-an-id')).status, 404);
    });

    it('the enrollment repository cannot cross colleges', async () => {
      assert.equal(await enrollmentsRepo.findById(tenantCtx('beta'), ids.enr1), null);
      assert.equal(await enrollmentsRepo.deleteById(tenantCtx('beta'), ids.enr1), false);
      assert.ok(await enrollmentsRepo.findById(tenantCtx('alpha'), ids.enr1));
    });
  });

  describe('promotion', () => {
    it('moves to the next term, keeping history, roll number and the single active enrollment', async () => {
      const studentId = await newStudent();
      const e = await enroll({ studentId, sectionId: ids.secMain, termId: ids.t1, rollNumber: '31' });
      const before = await seats('alpha', ids.secMain);

      const p = await A().post(`/enrollments/${e.body.data.id}/promote`, { termId: ids.t2 });
      assert.equal(p.status, 201, JSON.stringify(p.body));
      const n = p.body.data;
      assert.equal(n.status, 'active');
      assert.equal(n.term.name, 'Semester 2');
      assert.equal(n.rollNumber, '31');
      assert.equal(n.section.name, 'MAIN');
      assert.equal(n.previousEnrollmentId, e.body.data.id);

      const old = (await A().get(`/enrollments/${e.body.data.id}`)).body.data;
      assert.equal(old.status, 'completed');
      assert.equal(old.endDate, today());

      const history = await A().get(`/enrollments?studentId=${studentId}`);
      assert.equal(history.body.meta.total, 2);
      assert.equal(history.body.data[0].id, n.id, 'newest first');
      assert.equal(await activeFor(studentId), 1);
      assert.equal(await seats('alpha', ids.secMain), before, 'the seat moves with the student');
    });

    it('rejects going backwards, sideways or into another program', async () => {
      const studentId = await newStudent();
      const e = await enroll({ studentId, sectionId: ids.secMain, termId: ids.t2 });
      const url = `/enrollments/${e.body.data.id}/promote`;
      assert.equal((await A().post(url, { termId: ids.t1 })).status, 400, 'earlier term');
      assert.equal((await A().post(url, { termId: ids.t2 })).status, 400, 'same term');
      assert.equal((await A().post(url, { termId: ids.tY1 })).status, 400, 'term of another program');
      assert.equal((await A().post(url, { termId: ids.t3, sectionId: ids.secOther })).status, 400, 'section of another program');
      assert.equal((await A().post(url, { termId: ids.tY1, sectionId: ids.secOther })).status, 400, 'program change needs a transfer');
      assert.equal((await A().post(url, { termId: ids.t3, status: 'completed' })).status, 400, 'unknown field');
      const still = (await A().get(`/enrollments/${e.body.data.id}`)).body.data;
      assert.equal(still.status, 'active');
      assert.equal(still.term.name, 'Semester 2');
    });

    it('a double submit promotes once', async () => {
      const studentId = await newStudent();
      const e = await enroll({ studentId, sectionId: ids.secMain, termId: ids.t1 });
      const url = `/enrollments/${e.body.data.id}/promote`;
      const results = await Promise.all([A().post(url, { termId: ids.t2 }), A().post(url, { termId: ids.t2 })]);
      assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
      assert.equal((await A().get(`/enrollments?studentId=${studentId}`)).body.meta.total, 2);
      assert.equal(await activeFor(studentId), 1);
    });

    it('a promotion into a full section rolls back', async () => {
      const full = await mkSection(ids.progA1, ids.sessA1, 'FULL1', 1);
      assert.equal((await enroll({ studentId: await newStudent(), sectionId: full, termId: ids.t1 })).status, 201);

      const studentId = await newStudent();
      const e = await enroll({ studentId, sectionId: ids.secMain, termId: ids.t1, rollNumber: '35' });
      const before = await seats('alpha', ids.secMain);

      const r = await A().post(`/enrollments/${e.body.data.id}/promote`, { termId: ids.t2, sectionId: full });
      assert.equal(r.status, 409);
      const still = (await A().get(`/enrollments/${e.body.data.id}`)).body.data;
      assert.equal(still.status, 'active');
      assert.equal(still.endDate, undefined, 'the end date must be removed again');
      assert.equal(still.rollNumber, '35');
      assert.equal(await activeFor(studentId), 1);
      assert.equal(await seats('alpha', ids.secMain), before);
      assert.equal(await seats('alpha', full), 1);
    });

    it('a roll number clash rolls back, and the old roll number carries over otherwise', async () => {
      const x = await newStudent();
      const y = await newStudent();
      const ex = await enroll({ studentId: x, sectionId: ids.secMain, termId: ids.t1, rollNumber: '41' });
      await enroll({ studentId: y, sectionId: ids.secMain, termId: ids.t1, rollNumber: '42' });

      const clash = await A().post(`/enrollments/${ex.body.data.id}/promote`, { termId: ids.t2, rollNumber: '42' });
      assert.equal(clash.status, 409);
      const still = (await A().get(`/enrollments/${ex.body.data.id}`)).body.data;
      assert.equal(still.status, 'active');
      assert.equal(still.rollNumber, '41');
      assert.equal(await activeFor(x), 1);

      const ok = await A().post(`/enrollments/${ex.body.data.id}/promote`, { termId: ids.t2 });
      assert.equal(ok.status, 201);
      assert.equal(ok.body.data.rollNumber, '41');
    });

    it('checks the dates', async () => {
      const studentId = await newStudent();
      const e = await enroll({ studentId, sectionId: ids.secMain, termId: ids.t1, enrollmentDate: '2026-05-01' });
      const url = `/enrollments/${e.body.data.id}/promote`;
      assert.equal((await A().post(url, { termId: ids.t2, date: '2026-04-30' })).status, 400, 'before the start');
      assert.equal((await A().post(url, { termId: ids.t2, date: '2026-02-30' })).status, 400, 'not a real date');
      assert.equal((await A().post(url, { termId: ids.t2, date: '30-04-2026' })).status, 400, 'wrong format');
      const ok = await A().post(url, { termId: ids.t2, date: '2026-05-01' });
      assert.equal(ok.status, 201, 'the same day is fine');
      assert.equal(ok.body.data.enrollmentDate, '2026-05-01');
      assert.equal((await A().get(`/enrollments/${e.body.data.id}`)).body.data.endDate, '2026-05-01');
    });
  });

  describe('transfer', () => {
    it('moves to another section and program, keeping history and fixing the seats', async () => {
      const studentId = await newStudent();
      const e = await enroll({ studentId, sectionId: ids.secMain, termId: ids.t1, rollNumber: '51' });
      const mainBefore = await seats('alpha', ids.secMain);
      const otherBefore = await seats('alpha', ids.secOther);

      const r = await A().post(`/enrollments/${e.body.data.id}/transfer`, {
        sectionId: ids.secOther,
        termId: ids.tY1,
        reason: 'Changed program',
      });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      assert.equal(r.body.data.program.code, 'BBA');
      assert.equal(r.body.data.section.name, 'OTHER');
      assert.equal(r.body.data.rollNumber, undefined, 'a roll number is not carried to another section');
      assert.equal(r.body.data.previousEnrollmentId, e.body.data.id);

      const old = (await A().get(`/enrollments/${e.body.data.id}`)).body.data;
      assert.equal(old.status, 'transferred');
      assert.equal(old.endReason, 'Changed program');
      assert.equal(old.endDate, today());
      assert.equal(await seats('alpha', ids.secMain), mainBefore - 1);
      assert.equal(await seats('alpha', ids.secOther), otherBefore + 1);
      assert.equal(await activeFor(studentId), 1);
    });

    it('a change of term inside one section keeps the seat', async () => {
      const studentId = await newStudent();
      const e = await enroll({ studentId, sectionId: ids.secMain, termId: ids.t1 });
      const before = await seats('alpha', ids.secMain);
      const r = await A().post(`/enrollments/${e.body.data.id}/transfer`, { sectionId: ids.secMain, termId: ids.t3 });
      assert.equal(r.status, 201);
      assert.equal(r.body.data.term.name, 'Semester 3');
      assert.equal(await seats('alpha', ids.secMain), before);
    });

    it('rejects a transfer that changes nothing, or into a full section, and keeps the old enrollment', async () => {
      const studentId = await newStudent();
      const e = await enroll({ studentId, sectionId: ids.secMain, termId: ids.t1 });
      const url = `/enrollments/${e.body.data.id}/transfer`;
      assert.equal((await A().post(url, { sectionId: ids.secMain, termId: ids.t1 })).status, 400);

      const full = await mkSection(ids.progA1, ids.sessA1, 'FULL2', 1);
      await enroll({ studentId: await newStudent(), sectionId: full, termId: ids.t1 });
      const before = await seats('alpha', ids.secMain);
      assert.equal((await A().post(url, { sectionId: full, termId: ids.t1 })).status, 409);
      const still = (await A().get(`/enrollments/${e.body.data.id}`)).body.data;
      assert.equal(still.status, 'active');
      assert.equal(await activeFor(studentId), 1);
      assert.equal(await seats('alpha', ids.secMain), before);
    });

    it('rejects a section or term of another college', async () => {
      const studentId = await newStudent();
      const e = await enroll({ studentId, sectionId: ids.secMain, termId: ids.t1 });
      const url = `/enrollments/${e.body.data.id}/transfer`;
      assert.equal((await A().post(url, { sectionId: ids.secB, termId: ids.tB1 })).status, 400);
      assert.equal((await A().post(url, { sectionId: ids.secMain, termId: ids.tB1 })).status, 400);
      assert.equal((await A().get(`/enrollments/${e.body.data.id}`)).body.data.status, 'active');
    });
  });

  describe('ending an enrollment', () => {
    it('completes or withdraws, frees the seat and the roll number, and cannot be changed afterwards', async () => {
      const studentId = await newStudent();
      const e = await enroll({ studentId, sectionId: ids.secMain, termId: ids.t1, rollNumber: '90', enrollmentDate: '2026-05-01' });
      const url = `/enrollments/${e.body.data.id}`;
      const before = await seats('alpha', ids.secMain);

      assert.equal((await A().post(`${url}/end`, { status: 'completed', date: '2026-04-30' })).status, 400, 'before the start');
      assert.equal((await A().post(`${url}/end`, { status: 'transferred' })).status, 400);
      assert.equal((await A().post(`${url}/end`, { status: 'active' })).status, 400);

      const end = await A().post(`${url}/end`, { status: 'withdrawn', reason: 'Moved abroad' });
      assert.equal(end.status, 200);
      assert.equal(end.body.data.status, 'withdrawn');
      assert.equal(end.body.data.endReason, 'Moved abroad');
      assert.equal(end.body.data.endDate, today());
      assert.equal(await seats('alpha', ids.secMain), before - 1);

      assert.equal((await A().post(`${url}/promote`, { termId: ids.t2 })).status, 409);
      assert.equal((await A().post(`${url}/transfer`, { sectionId: ids.secOther, termId: ids.tY1 })).status, 409);
      assert.equal((await A().post(`${url}/end`, { status: 'completed' })).status, 409);
      assert.equal((await A().patch(url, { rollNumber: '91' })).status, 409);

      const again = await enroll({ studentId, sectionId: ids.secMain, termId: ids.t1, rollNumber: '90' });
      assert.equal(again.status, 201, 'the student can enrol again and reuse the roll number');
      assert.equal(await activeFor(studentId), 1);
    });
  });

  describe('students and permissions', () => {
    it('a student with an active enrollment cannot graduate, withdraw or be archived', async () => {
      const studentId = await newStudent();
      const e = await enroll({ studentId, sectionId: ids.secMain, termId: ids.t1 });
      const a = A();
      assert.equal((await a.del(`/students/${studentId}`)).status, 409);
      assert.equal((await a.patch(`/students/${studentId}/status`, { status: 'graduated' })).status, 409);
      assert.equal((await a.patch(`/students/${studentId}/status`, { status: 'withdrawn' })).status, 409);
      assert.equal((await a.patch(`/students/${studentId}/status`, { status: 'active' })).status, 200);

      assert.equal((await a.post(`/enrollments/${e.body.data.id}/end`, { status: 'completed' })).status, 200);
      assert.equal((await a.patch(`/students/${studentId}/status`, { status: 'graduated' })).status, 200);
      assert.equal((await a.del(`/students/${studentId}`)).status, 200);
    });

    it('teachers and roles without the permission get nothing', async () => {
      const studentId = await newStudent();
      const teacherList = await as('teacherA', 'alpha').get('/enrollments');
      assert.equal(teacherList.status, 200, 'assigned-only teachers may call it');
      assert.equal(teacherList.body.meta.total, 0, 'but see nothing without an assignment');
      assert.equal((await as('teacherA', 'alpha').post('/enrollments', { studentId, sectionId: ids.secMain, termId: ids.t1 })).status, 403);
      assert.equal(await activeFor(studentId), 0);
    });

    it('a viewer can read but not change anything', async () => {
      const v = as('viewerA', 'alpha');
      assert.equal((await v.get('/enrollments')).status, 200);
      assert.equal((await v.get(`/enrollments/${ids.enr1}`)).status, 200);
      const studentId = await newStudent();
      assert.equal((await v.post('/enrollments', { studentId, sectionId: ids.secMain, termId: ids.t1 })).status, 403);
      assert.equal((await v.patch(`/enrollments/${ids.enr1}`, { rollNumber: '13' })).status, 403);
      assert.equal((await v.post(`/enrollments/${ids.enr1}/promote`, { termId: ids.t2 })).status, 403);
      assert.equal((await v.post(`/enrollments/${ids.enr1}/transfer`, { sectionId: ids.secOther, termId: ids.tY1 })).status, 403);
      assert.equal((await v.post(`/enrollments/${ids.enr1}/end`, { status: 'withdrawn' })).status, 403);
      assert.equal((await A().get(`/enrollments/${ids.enr1}`)).body.data.status, 'active');
    });
  });

  describe('consistency', () => {
    it('every seat counter matches the active enrollments, and nobody has two active enrollments', async () => {
      const sections = await db.collection('sections').find({}).toArray();
      assert.ok(sections.length >= 8);
      for (const s of sections) {
        const active = await db.collection('enrollments').countDocuments({ sectionId: s._id, status: 'active' });
        const doc = await db.collection('counters').findOne({ collegeId: s.collegeId, key: `seats:${s._id}` });
        assert.equal(doc ? doc.seq : 0, active, `section ${s.name}`);
      }
      const doubles = await db
        .collection('enrollments')
        .aggregate([{ $match: { status: 'active' } }, { $group: { _id: '$studentId', n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }])
        .toArray();
      assert.equal(doubles.length, 0);
    });
  });
});