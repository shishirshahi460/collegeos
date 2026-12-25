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
const { TeacherScopeService } = require('../dist/scope/teacher-scope.service');

const PASSWORD = 'TestPassword123';
const oid = (value) => new Types.ObjectId(value);
const STAFF_PERSONAL = ['dateOfBirth', 'gender', 'phone', 'email', 'address'];
const STUDENT_PERSONAL = ['dateOfBirth', 'gender', 'phone', 'email', 'permanentAddress', 'temporaryAddress', 'guardians'];

let app;
let base;
let db;
let scopeService;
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
  put: (path, body) => req('PUT', path, { cookie: cookies[who], slug, body }),
  patch: (path, body) => req('PATCH', path, { cookie: cookies[who], slug, body }),
  del: (path) => req('DELETE', path, { cookie: cookies[who], slug }),
});
const A = () => as('ownerA', 'alpha');
const B = () => as('ownerB', 'beta');
const T = () => as('teacherA', 'alpha');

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
const staff = (over = {}) => ({ firstName: 'Sam', lastName: 'Staff', kind: 'teaching', ...over });
const personal = () => ({
  dateOfBirth: '1985-06-01',
  gender: 'female',
  phone: '+977 9801000001',
  email: 'tara@example.test',
  address: { province: 'Bagmati', district: 'Kathmandu' },
});

async function newStudent(api, lastName) {
  const r = await api.post('/students', { firstName: 'Stu', lastName, admissionDate: '2026-05-01' });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.data.id;
}
async function enrollIn(api, studentId, sectionId, termId) {
  const r = await api.post('/enrollments', { studentId, sectionId, termId });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.data.id;
}
const names = (r) => r.body.data.map((s) => s.lastName).sort();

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
  scopeService = app.get(TeacherScopeService, { strict: false });

  const alpha = await colleges.create({ name: 'Alpha College', subdomain: 'alpha', email: 'info@alpha.test' });
  const beta = await colleges.create({ name: 'Beta College', subdomain: 'beta', email: 'info@beta.test' });
  ids.alpha = String(alpha._id);
  ids.beta = String(beta._id);
  await roles.ensureDefaultRoles(ids.alpha);
  await roles.ensureDefaultRoles(ids.beta);

  const passwordHash = await passwords.hash(PASSWORD);
  const emails = {};
  const person = async (key, email, fullName) => {
    userIds[key] = String((await users.create({ fullName, email, passwordHash }))._id);
    emails[key] = email;
  };
  const join = async (key, collegeKey, roleKey) => {
    const role = await roles.findByKey(ids[collegeKey], roleKey);
    await memberships.add(ids[collegeKey], userIds[key], [role._id]);
  };

  await person('ownerA', 'ownera@alpha.test', 'Owner A');
  await person('teacherA', 'teachera@alpha.test', 'Teacher A');
  await person('teacher2A', 'teacher2a@alpha.test', 'Teacher Two A');
  await person('accountantA', 'accounta@alpha.test', 'Accountant A');
  await person('viewerA', 'viewera@alpha.test', 'Viewer A');
  await person('managerA', 'managera@alpha.test', 'Manager A');
  await person('noneA', 'nonea@alpha.test', 'None A');
  await person('ownerB', 'ownerb@beta.test', 'Owner B');
  await person('teacherB', 'teacherb@beta.test', 'Teacher B');
  await join('ownerA', 'alpha', 'college_owner');
  await join('teacherA', 'alpha', 'teacher');
  await join('teacher2A', 'alpha', 'teacher');
  await join('accountantA', 'alpha', 'accountant');
  await join('ownerB', 'beta', 'college_owner');
  await join('teacherB', 'beta', 'teacher');
  for (const key of ['ownerA', 'teacherA', 'teacher2A', 'accountantA', 'ownerB', 'teacherB']) {
    cookies[key] = await login(emails[key]);
  }

  const customRole = async (name, permissions, userKey) => {
    const r = await A().post('/tenant/roles', { name, permissions });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    await memberships.add(ids.alpha, userIds[userKey], [oid(r.body.data.id)]);
    cookies[userKey] = await login(emails[userKey]);
  };
  await customRole('Staff Viewer', ['college.view', 'staff.view'], 'viewerA');
  await customRole('Staff Manager', ['college.view', 'staff.view', 'staff.manage'], 'managerA');
  await customRole('No Access', ['college.view'], 'noneA');

  // ---- Alpha: academic structure ----
  ids.deptA = (await A().post('/departments', { name: 'Computing', code: 'CMP' })).body.data.id;
  const program = (departmentId, over) => ({ name: 'Bachelor of IT', code: 'BIT', departmentId, structureType: 'semester', periodCount: 8, ...over });
  ids.progBit = (await A().post('/programs', program(ids.deptA))).body.data.id;
  ids.progBba = (await A().post('/programs', program(ids.deptA, { name: 'BBA', code: 'BBA', structureType: 'annual', periodCount: 4 }))).body.data.id;
  await A().post(`/programs/${ids.progBit}/generate-terms`);
  await A().post(`/programs/${ids.progBba}/generate-terms`);
  [ids.t1, ids.t2] = (await A().get(`/terms?programId=${ids.progBit}`)).body.data.map((t) => t.id);
  ids.tY1 = (await A().get(`/terms?programId=${ids.progBba}`)).body.data[0].id;
  ids.sessA = (await A().post('/academic-sessions', { name: '2026 Batch', code: '2026', startDate: '2026-01-15', endDate: '2026-12-15' })).body.data.id;
  const section = (programId, name) => A().post('/sections', { programId, academicSessionId: ids.sessA, name });
  ids.secMain = (await section(ids.progBit, 'MAIN')).body.data.id;
  ids.secSide = (await section(ids.progBit, 'SIDE')).body.data.id;
  ids.secBba = (await section(ids.progBba, 'A')).body.data.id;
  const subject = (programId, termId, code) => A().post('/subjects', { programId, termId, code, name: `Subject ${code}` });
  ids.sub101 = (await subject(ids.progBit, ids.t1, 'CSC101')).body.data.id;
  ids.sub102 = (await subject(ids.progBit, ids.t1, 'CSC102')).body.data.id;
  ids.subBba = (await subject(ids.progBba, ids.tY1, 'BBA101')).body.data.id;

  // ---- Beta ----
  ids.deptB = (await B().post('/departments', { name: 'Computing', code: 'CMP' })).body.data.id;
  ids.progB = (await B().post('/programs', program(ids.deptB))).body.data.id;
  await B().post(`/programs/${ids.progB}/generate-terms`);
  ids.tB1 = (await B().get(`/terms?programId=${ids.progB}`)).body.data[0].id;
  ids.sessB = (await B().post('/academic-sessions', { name: '2026 Batch', code: '2026', startDate: '2026-01-15', endDate: '2026-12-15' })).body.data.id;
  ids.secB = (await B().post('/sections', { programId: ids.progB, academicSessionId: ids.sessB, name: 'A' })).body.data.id;
  ids.subB = (await B().post('/subjects', { programId: ids.progB, termId: ids.tB1, code: 'CSC101', name: 'Beta subject' })).body.data.id;

  // ---- students ----
  ids.s1 = await newStudent(A(), 'Mainone');
  ids.s2 = await newStudent(A(), 'Maintwo');
  ids.s3 = await newStudent(A(), 'Sidewalker');
  ids.s4 = await newStudent(A(), 'Unenrolled');
  ids.sB = await newStudent(B(), 'Betastudent');
  ids.enrS1 = await enrollIn(A(), ids.s1, ids.secMain, ids.t1);
  ids.enrS2 = await enrollIn(A(), ids.s2, ids.secMain, ids.t1);
  ids.enrS3 = await enrollIn(A(), ids.s3, ids.secSide, ids.t1);
  ids.enrB = await enrollIn(B(), ids.sB, ids.secB, ids.tB1);
}

describe('Staff, assignments and teacher scope', () => {
  before(setup);
  after(async () => {
    if (app) await app.close();
  });

  describe('staff profiles', () => {
    it('numbers staff per college, and never exposes collegeId', async () => {
      const a1 = await A().post('/staff', staff({ firstName: 'Tara', lastName: 'Teacher', designation: 'Lecturer', ...personal() }));
      const a2 = await A().post('/staff', staff({ firstName: 'Nima', lastName: 'Clerk', kind: 'non_teaching' }));
      const a3 = await A().post('/staff', staff({ firstName: 'Hari', lastName: 'Second' }));
      const b1 = await B().post('/staff', staff({ firstName: 'Bela', lastName: 'Beta' }));
      assert.equal(a1.status, 201, JSON.stringify(a1.body));
      assert.equal(a1.body.data.staffCode, 'ALPHA-S0001');
      assert.equal(a2.body.data.staffCode, 'ALPHA-S0002');
      assert.equal(a3.body.data.staffCode, 'ALPHA-S0003');
      assert.equal(b1.body.data.staffCode, 'BETA-S0001', 'College B counts on its own');
      assert.equal('collegeId' in a1.body.data, false);
      assert.equal(a1.body.data.status, 'active');
      assert.equal(a1.body.data.hasLogin, false);
      assert.equal(a1.body.data.phone, '+977 9801000001', 'an owner sees personal details');
      ids.staffT = a1.body.data.id;
      ids.staffClerk = a2.body.data.id;
      ids.staffT3 = a3.body.data.id;
      ids.staffBeta = b1.body.data.id;
    });

    it('shows personal details only with staff.personal.view, and never in a list', async () => {
      const v = as('viewerA', 'alpha');
      const one = await v.get(`/staff/${ids.staffT}`);
      assert.equal(one.status, 200);
      assert.equal(one.body.data.firstName, 'Tara');
      for (const key of STAFF_PERSONAL) assert.equal(key in one.body.data, false, `viewer must not see ${key}`);

      const list = await A().get('/staff?limit=100');
      for (const item of list.body.data) for (const key of STAFF_PERSONAL) assert.equal(key in item, false);
      assert.equal((await v.get('/staff?search=9801000001')).body.meta.total, 0, 'cannot search by a hidden phone');
      assert.equal((await v.get('/staff?search=tara@example')).body.meta.total, 0, 'cannot search by a hidden email');
      assert.ok((await A().get('/staff?search=9801000001')).body.meta.total >= 1);
    });

    it('a manager without the personal permission cannot read or write personal details', async () => {
      const m = as('managerA', 'alpha');
      assert.equal((await m.post('/staff', staff({ firstName: 'WithPhone', phone: '+977 9800000000' }))).status, 403);
      const ok = await m.post('/staff', staff({ firstName: 'Plain', lastName: 'Person', kind: 'non_teaching' }));
      assert.equal(ok.status, 201);
      assert.equal((await m.patch(`/staff/${ok.body.data.id}`, { phone: '+977 9800000000' })).status, 403);
      assert.equal((await m.patch(`/staff/${ok.body.data.id}`, { designation: 'Peon' })).body.data.designation, 'Peon');
      const raw = await db.collection('staff').findOne({ _id: oid(ok.body.data.id) });
      assert.equal(raw.phone, undefined);
    });

    it('rejects bad input and writes nothing', async () => {
      const a = A();
      const before = await countIn('staff', 'alpha');
      const future = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
      const bad = [
        { lastName: 'X', kind: 'teaching' },
        staff({ firstName: '' }),
        { firstName: 'X', lastName: 'Y' },
        staff({ kind: 'robot' }),
        staff({ joiningDate: '2026-02-30' }),
        staff({ joiningDate: '1900-01-01' }),
        staff({ dateOfBirth: future }),
        staff({ dateOfBirth: '1850-01-01' }),
        staff({ phone: 'abc' }),
        staff({ email: 'nope' }),
        staff({ gender: 'x' }),
        staff({ departmentId: 'nope' }),
        staff({ staffCode: 'HACK' }),
        staff({ collegeId: ids.beta }),
        staff({ userId: userIds.teacherA }),
        staff({ status: 'archived' }),
      ];
      for (const body of bad) assert.equal((await a.post('/staff', body)).status, 400, JSON.stringify(body));
      assert.equal(await countIn('staff', 'alpha'), before);
    });

    it('a department must be active and in this college', async () => {
      const a = A();
      assert.equal((await a.post('/staff', staff({ departmentId: ids.deptB }))).status, 400);
      const old = (await a.post('/departments', { name: 'Old', code: 'OLD' })).body.data.id;
      await a.del(`/departments/${old}`);
      assert.equal((await a.post('/staff', staff({ departmentId: old }))).status, 400);
      const ok = await a.post('/staff', staff({ firstName: 'Dept', lastName: 'Member', departmentId: ids.deptA }));
      assert.equal(ok.status, 201);
      assert.equal(ok.body.data.departmentId, ids.deptA);
      assert.equal((await a.patch(`/staff/${ok.body.data.id}`, { departmentId: ids.deptB })).status, 400);
      const byDept = await a.get(`/staff?departmentId=${ids.deptA}`);
      assert.equal(byDept.body.meta.total, 1);
      assert.equal((await B().get(`/staff?departmentId=${ids.deptA}`)).body.meta.total, 0);
    });

    it('College B cannot read, change, archive or link a College A staff member', async () => {
      const b = B();
      const url = `/staff/${ids.staffT}`;
      assert.equal((await b.get(url)).status, 404);
      assert.equal((await b.patch(url, { firstName: 'HACKED' })).status, 404);
      assert.equal((await b.patch(`${url}/status`, { status: 'resigned' })).status, 404);
      assert.equal((await b.del(url)).status, 404);
      assert.equal((await b.put(`${url}/user`, { email: 'ownerb@beta.test' })).status, 404);
      assert.equal((await b.del(`${url}/user`)).status, 404);
      const still = (await A().get(url)).body.data;
      assert.equal(still.firstName, 'Tara');
      assert.equal(still.status, 'active');

      const aList = (await A().get('/staff?limit=100')).body.data.map((s) => s.id);
      const bList = (await b.get('/staff?limit=100')).body.data.map((s) => s.id);
      assert.ok(aList.includes(ids.staffT) && !aList.includes(ids.staffBeta));
      assert.ok(bList.includes(ids.staffBeta) && !bList.includes(ids.staffT));
    });

    it('can archive a staff member who has no assignments, once', async () => {
      const tmp = (await A().post('/staff', staff({ firstName: 'Temp', lastName: 'Worker', kind: 'non_teaching' }))).body.data.id;
      assert.equal((await A().patch(`/staff/${tmp}/status`, { status: 'archived' })).status, 400);
      assert.equal((await A().patch(`/staff/${tmp}/status`, { status: 'dead' })).status, 400);
      assert.equal((await A().del(`/staff/${tmp}`)).body.data.status, 'archived');
      assert.equal((await A().del(`/staff/${tmp}`)).status, 409);
      assert.equal((await A().patch(`/staff/${tmp}/status`, { status: 'active' })).status, 409);
    });
  });

  describe('linking a login', () => {
    it('links only a member of this college, and gives the same answer for everyone else', async () => {
      const a = A();
      const url = `/staff/${ids.staffT}/user`;
      const otherCollege = await a.put(url, { email: 'ownerb@beta.test' });
      const unknown = await a.put(url, { email: 'nobody@nowhere.test' });
      const notMember = await a.put(url, { email: 'viewera@alpha.test' });
      assert.equal(otherCollege.status, 404);
      assert.equal(unknown.status, 404);
      assert.deepEqual(otherCollege.body, unknown.body, 'an account in another college must look like no account');
      assert.equal(notMember.status, 200, 'viewerA is a member, so this one links');
      await a.del(url);

      const ok = await a.put(url, { email: 'teachera@alpha.test' });
      assert.equal(ok.status, 200);
      assert.equal(ok.body.data.hasLogin, true);
      assert.equal('userId' in ok.body.data, false, 'the user id is never exposed');
    });

    it('needs members.view as well as staff.manage', async () => {
      const r = await as('managerA', 'alpha').put(`/staff/${ids.staffClerk}/user`, { email: 'teacher2a@alpha.test' });
      assert.equal(r.status, 403);
      assert.equal((await as('managerA', 'alpha').del(`/staff/${ids.staffT}/user`)).status, 403);
      assert.equal((await A().get(`/staff/${ids.staffClerk}`)).body.data.hasLogin, false);
    });

    it('one login per staff member and one staff member per login', async () => {
      const a = A();
      assert.equal((await a.put(`/staff/${ids.staffClerk}/user`, { email: 'teachera@alpha.test' })).status, 409, 'already linked elsewhere');
      assert.equal((await a.put(`/staff/${ids.staffT}/user`, { email: 'teacher2a@alpha.test' })).status, 409, 'staff already has a login');
      assert.equal((await a.put(`/staff/${ids.staffT}/user`, { email: 'bad' })).status, 400);
      assert.equal((await a.put(`/staff/${ids.staffT}/user`, {})).status, 400);
      assert.equal((await a.put(`/staff/${ids.staffT}/user`, { email: 'teachera@alpha.test', userId: 'x' })).status, 400);

      assert.equal((await a.del(`/staff/${ids.staffT}/user`)).body.data.hasLogin, false);
      assert.equal((await a.del(`/staff/${ids.staffT}/user`)).status, 409, 'nothing left to unlink');
      assert.equal((await a.put(`/staff/${ids.staffT}/user`, { email: 'teachera@alpha.test' })).status, 200);
    });

    it('College B links its own members only', async () => {
      const r = await B().put(`/staff/${ids.staffBeta}/user`, { email: 'teacherb@beta.test' });
      assert.equal(r.status, 200);
      assert.equal((await B().put(`/staff/${ids.staffBeta}/user`, { email: 'teachera@alpha.test' })).status, 409);
    });
  });

  describe('teacher assignments', () => {
    it('assigns a teacher to a subject in a section, deriving program and session', async () => {
      const r = await A().post('/teacher-assignments', { staffId: ids.staffT, subjectId: ids.sub101, sectionId: ids.secMain });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      const d = r.body.data;
      assert.equal(d.status, 'active');
      assert.equal(d.assignedDate, today());
      assert.equal(d.program.code, 'BIT');
      assert.equal(d.academicSession.code, '2026');
      assert.equal(d.subject.code, 'CSC101');
      assert.equal(d.section.name, 'MAIN');
      assert.equal(d.staff.staffCode, 'ALPHA-S0001');
      assert.deepEqual(Object.keys(d.staff).sort(), ['fullName', 'id', 'staffCode'], 'no personal staff data');
      assert.equal('collegeId' in d, false);
      ids.asg1 = d.id;
    });

    it('rejects what does not belong together, and writes nothing', async () => {
      const a = A();
      const before = await countIn('teacher_assignments', 'alpha');
      const ok = { staffId: ids.staffT3, subjectId: ids.sub102, sectionId: ids.secMain };
      const archivedSection = (await a.post('/sections', { programId: ids.progBit, academicSessionId: ids.sessA, name: 'ARCH' })).body.data.id;
      await a.del(`/sections/${archivedSection}`);
      const bad = [
        { ...ok, staffId: ids.staffClerk },
        { ...ok, subjectId: ids.subBba },
        { ...ok, sectionId: ids.secBba },
        { ...ok, subjectId: ids.subB },
        { ...ok, sectionId: ids.secB },
        { ...ok, staffId: ids.staffBeta },
        { ...ok, sectionId: archivedSection },
        { ...ok, staffId: 'nope' },
        { staffId: ok.staffId, sectionId: ok.sectionId },
        { ...ok, programId: ids.progBit },
        { ...ok, academicSessionId: ids.sessA },
        { ...ok, status: 'ended' },
        { ...ok, collegeId: ids.beta },
      ];
      for (const body of bad) assert.equal((await a.post('/teacher-assignments', body)).status, 400, JSON.stringify(body));
      assert.equal(await countIn('teacher_assignments', 'alpha'), before);
    });

    it('one teacher per subject and section', async () => {
      const r = await A().post('/teacher-assignments', { staffId: ids.staffT3, subjectId: ids.sub101, sectionId: ids.secMain });
      assert.equal(r.status, 409);
      const other = await A().post('/teacher-assignments', { staffId: ids.staffT3, subjectId: ids.sub101, sectionId: ids.secSide });
      assert.equal(other.status, 201, 'the same subject in another section is fine');
      ids.asgSide = other.body.data.id;
    });

    it('ending frees the slot, and can only be done once', async () => {
      const a = A();
      const first = await a.post('/teacher-assignments', { staffId: ids.staffT3, subjectId: ids.sub102, sectionId: ids.secMain });
      assert.equal(first.status, 201);
      const end = await a.post(`/teacher-assignments/${first.body.data.id}/end`);
      assert.equal(end.status, 200);
      assert.equal(end.body.data.status, 'ended');
      assert.equal(end.body.data.endedDate, today());
      assert.equal((await a.post(`/teacher-assignments/${first.body.data.id}/end`)).status, 409);

      const second = await a.post('/teacher-assignments', { staffId: ids.staffT, subjectId: ids.sub102, sectionId: ids.secMain });
      assert.equal(second.status, 201, 'another teacher can take over');
      ids.asg3 = second.body.data.id;
    });

    it('College B cannot see or end a College A assignment', async () => {
      const b = B();
      assert.equal((await b.get(`/teacher-assignments/${ids.asg1}`)).status, 404);
      assert.equal((await b.post(`/teacher-assignments/${ids.asg1}/end`)).status, 404);
      assert.equal((await b.get('/teacher-assignments/not-an-id')).status, 404);
      const mine = await b.get('/teacher-assignments?limit=100');
      assert.ok(!mine.body.data.some((x) => x.id === ids.asg1));
      assert.equal((await b.get(`/teacher-assignments?staffId=${ids.staffT}`)).body.meta.total, 0);
      assert.equal((await b.get(`/teacher-assignments?sectionId=${ids.secMain}`)).body.meta.total, 0);
      assert.equal((await A().get(`/teacher-assignments/${ids.asg1}`)).body.data.status, 'active');

      const ownB = await b.post('/teacher-assignments', { staffId: ids.staffBeta, subjectId: ids.subB, sectionId: ids.secB });
      assert.equal(ownB.status, 201, JSON.stringify(ownB.body));
    });

    it('filters work, and operators are refused', async () => {
      const a = A();
      const byStaff = await a.get(`/teacher-assignments?staffId=${ids.staffT}&status=active`);
      assert.equal(byStaff.body.meta.total, 2);
      assert.equal((await a.get('/teacher-assignments?status=ended')).body.meta.total, 1);
      assert.equal((await a.get('/teacher-assignments?status%5B%24ne%5D=active')).status, 400);
    });

    it('blocks resigning, archiving or making non-teaching while assignments are active', async () => {
      const a = A();
      assert.equal((await a.patch(`/staff/${ids.staffT}/status`, { status: 'resigned' })).status, 409);
      assert.equal((await a.del(`/staff/${ids.staffT}`)).status, 409);
      assert.equal((await a.patch(`/staff/${ids.staffT}`, { kind: 'non_teaching' })).status, 409);
      assert.equal((await a.get(`/staff/${ids.staffT}`)).body.data.status, 'active');
    });

    it('only people with the permission can see or manage assignments', async () => {
      assert.equal((await T().get('/teacher-assignments')).status, 403);
      assert.equal((await T().post('/teacher-assignments', { staffId: ids.staffT, subjectId: ids.sub101, sectionId: ids.secSide })).status, 403);
      assert.equal((await as('viewerA', 'alpha').get('/teacher-assignments')).status, 403);
      assert.equal((await as('accountantA', 'alpha').post('/staff', staff())).status, 403);
      assert.equal((await T().get('/staff')).status, 403);
      assert.equal((await as('viewerA', 'alpha').post('/staff', staff())).status, 403);
    });
  });

  describe('teachers see only their own sections', () => {
    it('lists only the students of the sections they teach, without personal data', async () => {
      const r = await T().get('/students?limit=100');
      assert.equal(r.status, 200);
      assert.deepEqual(names(r), ['Mainone', 'Maintwo']);
      assert.equal(r.body.meta.total, 2);
      for (const item of r.body.data) for (const key of STUDENT_PERSONAL) assert.equal(key in item, false);
      assert.equal(names(await A().get('/students?limit=100')).length >= 4, true, 'an owner still sees everyone');
    });

    it('opens only students in their sections, and says "not found" for the rest', async () => {
      const own = await T().get(`/students/${ids.s1}`);
      assert.equal(own.status, 200);
      assert.equal(own.body.data.firstName, 'Stu');
      for (const key of STUDENT_PERSONAL) assert.equal(key in own.body.data, false);
      assert.equal((await T().get(`/students/${ids.s3}`)).status, 404, 'a student of another section');
      assert.equal((await T().get(`/students/${ids.s4}`)).status, 404, 'a student with no enrollment');
      assert.equal((await T().get(`/students/${ids.sB}`)).status, 404, 'a student of another college');
      assert.equal((await T().get('/students/not-an-id')).status, 404);
    });

    it('search cannot reveal students outside their sections', async () => {
      assert.equal((await T().get('/students?search=Sidewalker')).body.meta.total, 0);
      assert.equal((await T().get('/students?search=Unenrolled')).body.meta.total, 0);
      assert.equal((await T().get('/students?search=Mainone')).body.meta.total, 1);
      assert.equal((await A().get('/students?search=Sidewalker')).body.meta.total, 1);
      assert.equal((await T().get('/students?status%5B%24ne%5D=archived')).status, 400);
    });

    it('lists only enrollments of their sections', async () => {
      const all = (await T().get('/enrollments?limit=100')).body.data.map((e) => e.id).sort();
      assert.deepEqual(all, [ids.enrS1, ids.enrS2].sort());
      assert.equal((await T().get(`/enrollments?sectionId=${ids.secSide}`)).body.meta.total, 0);
      assert.equal((await T().get(`/enrollments?sectionId=${ids.secMain}`)).body.meta.total, 2);
      assert.equal((await T().get(`/enrollments?studentId=${ids.s3}`)).body.meta.total, 0);
      assert.equal((await T().get(`/enrollments/${ids.enrS3}`)).status, 404);
      assert.equal((await T().get(`/enrollments/${ids.enrB}`)).status, 404);
      const own = await T().get(`/enrollments/${ids.enrS1}`);
      assert.equal(own.status, 200);
      assert.deepEqual(Object.keys(own.body.data.student).sort(), ['fullName', 'id', 'studentCode']);
    });

    it('cannot change students or enrollments', async () => {
      assert.equal((await T().post('/students', { firstName: 'X', lastName: 'Y' })).status, 403);
      assert.equal((await T().patch(`/students/${ids.s1}`, { firstName: 'X' })).status, 403);
      assert.equal((await T().del(`/students/${ids.s1}`)).status, 403);
      assert.equal((await T().post('/enrollments', { studentId: ids.s4, sectionId: ids.secMain, termId: ids.t1 })).status, 403);
      assert.equal((await T().post(`/enrollments/${ids.enrS1}/end`, { status: 'withdrawn' })).status, 403);
      assert.equal((await A().get(`/students/${ids.s1}`)).body.data.firstName, 'Stu');
    });

    it('a teacher with no linked staff record or no assignment sees nothing', async () => {
      const t2 = as('teacher2A', 'alpha');
      const students = await t2.get('/students');
      assert.equal(students.status, 200);
      assert.equal(students.body.meta.total, 0);
      assert.equal((await t2.get('/enrollments')).body.meta.total, 0);
      assert.equal((await t2.get(`/students/${ids.s1}`)).status, 404);
    });

    it('a person with neither "all" nor "assigned" permission is refused', async () => {
      const n = as('noneA', 'alpha');
      assert.equal((await n.get('/students')).status, 403);
      assert.equal((await n.get(`/students/${ids.s1}`)).status, 403);
      assert.equal((await n.get('/enrollments')).status, 403);
    });

    it('access follows the staff status', async () => {
      const a = A();
      assert.equal((await a.patch(`/staff/${ids.staffT}/status`, { status: 'on_leave' })).status, 200);
      assert.equal((await T().get('/students')).body.meta.total, 0, 'on leave: nothing');
      assert.equal((await T().get('/enrollments')).body.meta.total, 0);
      assert.equal((await T().get('/my/assignments')).body.data.length, 0);
      assert.equal((await a.patch(`/staff/${ids.staffT}/status`, { status: 'active' })).status, 200);
      assert.equal((await T().get('/students')).body.meta.total, 2, 'active again');
    });

    it('access ends with the assignment and returns with a new one', async () => {
      const a = A();
      assert.equal((await a.post(`/teacher-assignments/${ids.asg1}/end`)).status, 200);
      assert.equal((await T().get('/students')).body.meta.total, 2, 'still teaches CSC102 in the same section');
      assert.equal((await a.post(`/teacher-assignments/${ids.asg3}/end`)).status, 200);
      assert.equal((await T().get('/students')).body.meta.total, 0, 'no active assignment left');
      assert.equal((await T().get(`/students/${ids.s1}`)).status, 404);

      const again = await a.post('/teacher-assignments', { staffId: ids.staffT, subjectId: ids.sub101, sectionId: ids.secMain });
      assert.equal(again.status, 201);
      ids.asgMain = again.body.data.id;
      assert.equal((await T().get('/students')).body.meta.total, 2);
    });

    it('a student who changes section leaves the teacher, one who is promoted in the section stays', async () => {
      const a = A();
      const promoted = await a.post(`/enrollments/${ids.enrS1}/promote`, { termId: ids.t2 });
      assert.equal(promoted.status, 201, JSON.stringify(promoted.body));
      assert.equal((await T().get(`/students/${ids.s1}`)).status, 200, 'same section, next term');
      assert.equal((await T().get('/students')).body.meta.total, 2);

      const moved = await a.post(`/enrollments/${promoted.body.data.id}/transfer`, { sectionId: ids.secSide, termId: ids.t2 });
      assert.equal(moved.status, 201, JSON.stringify(moved.body));
      assert.equal((await T().get(`/students/${ids.s1}`)).status, 404, 'moved to another section');
      assert.deepEqual(names(await T().get('/students')), ['Maintwo']);
      assert.equal((await T().get(`/enrollments?studentId=${ids.s1}`)).body.meta.total, 1, 'only the old MAIN records stay visible');
    });

    it('the other college has its own teachers and scope', async () => {
      const b = as('teacherB', 'beta');
      assert.equal((await b.get('/students')).body.meta.total, 0, 'no assignment yet');
      const own = await B().post('/teacher-assignments', { staffId: ids.staffBeta, subjectId: ids.subB, sectionId: ids.secB });
      assert.ok([201, 409].includes(own.status));
      const list = await b.get('/students');
      assert.deepEqual(names(list), ['Betastudent']);
      assert.equal((await b.get(`/students/${ids.s2}`)).status, 404);
      assert.equal((await b.get(`/enrollments/${ids.enrS2}`)).status, 404);
      assert.deepEqual(
        (await T().get('/students?limit=100')).body.data.map((s) => s.lastName).filter((n) => n === 'Betastudent'),
        [],
      );
    });
  });

  describe('my assignments and the role presets', () => {
    it('shows a teacher only their own active assignments, with the student count', async () => {
      const mine = await T().get('/my/assignments');
      assert.equal(mine.status, 200);
      assert.equal(mine.body.data.length, 1);
      const row = mine.body.data[0];
      assert.equal(row.id, ids.asgMain);
      assert.equal(row.subject.code, 'CSC101');
      assert.equal(row.section.name, 'MAIN');
      assert.equal(row.program.code, 'BIT');
      assert.equal(row.studentCount, await db.collection('enrollments').countDocuments({ sectionId: oid(ids.secMain), status: 'active' }));
      assert.equal('staff' in row, false);

      assert.equal((await as('teacher2A', 'alpha').get('/my/assignments')).body.data.length, 0);
      assert.equal((await A().get('/my/assignments')).body.data.length, 0, 'an owner with no staff record has none');
      assert.equal((await as('noneA', 'alpha').get('/my/assignments')).status, 200);
      const beta = await as('teacherB', 'beta').get('/my/assignments');
      assert.equal(beta.body.data.length, 1);
      assert.equal(beta.body.data[0].subject.code, 'CSC101');
      assert.notEqual(beta.body.data[0].id, ids.asgMain);
    });

    it('the teacher role is limited to "assigned" permissions', async () => {
      const perms = async (who, slug = 'alpha') => (await as(who, slug).get('/tenant/me')).body.data.permissions;
      const teacher = await perms('teacherA');
      assert.ok(teacher.includes('students.view.assigned') && teacher.includes('enrollments.view.assigned'));
      assert.equal(teacher.includes('students.view'), false);
      assert.equal(teacher.includes('enrollments.view'), false);
      assert.equal(teacher.includes('students.personal.view'), false);
      const owner = await perms('ownerA');
      for (const p of ['students.view', 'students.view.assigned', 'staff.view', 'staff.manage', 'staff.personal.view', 'assignments.manage']) {
        assert.ok(owner.includes(p), p);
      }
    });

    it('the scope service only returns sections of the right college and user', async () => {
      const sections = await scopeService.sectionIds(tenantCtx('alpha'), userIds.teacherA);
      assert.deepEqual(sections.map(String), [ids.secMain]);
      assert.deepEqual(await scopeService.sectionIds(tenantCtx('beta'), userIds.teacherA), []);
      assert.deepEqual(await scopeService.sectionIds(tenantCtx('alpha'), userIds.teacher2A), []);
      assert.deepEqual(await scopeService.sectionIds(tenantCtx('alpha'), ''), []);
      assert.deepEqual(await scopeService.sectionIds(tenantCtx('alpha'), 'not-an-id'), []);
      assert.deepEqual(await scopeService.studentIds(tenantCtx('alpha'), 'not-an-id'), []);
    });
  });
});