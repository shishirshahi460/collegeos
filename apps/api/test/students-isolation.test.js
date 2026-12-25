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
const { RolesSyncService } = require('../dist/tenancy/roles-sync.service');
const { MembershipsService } = require('../dist/tenancy/memberships.service');
const { CountersRepository } = require('../dist/counters/counters.repository');
const { StudentsRepository } = require('../dist/students/students.repository');
const { patternProblem, renderCode, counterKey } = require('../dist/common/utils/student-code');

const PASSWORD = 'TestPassword123';
const PERSONAL_KEYS = ['dateOfBirth', 'gender', 'phone', 'email', 'permanentAddress', 'temporaryAddress', 'guardians'];

let app;
let base;
let db;
let counters;
let studentsRepo;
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

const countIn = (collegeKey) =>
  db.collection('students').countDocuments({ collegeId: new Types.ObjectId(ids[collegeKey]) });

const student = (over = {}) => ({ firstName: 'Ram', lastName: 'Sharma', admissionDate: '2026-05-01', ...over });
const personal = () => ({
  dateOfBirth: '2005-03-14',
  gender: 'male',
  phone: '+977 9801234567',
  email: 'priya@example.test',
  permanentAddress: { province: 'Bagmati', district: 'Kathmandu', municipality: 'Kathmandu', ward: '10' },
  temporaryAddress: { province: 'Bagmati', district: 'Lalitpur', municipality: 'Lalitpur', ward: '3' },
});
const guardian = (over = {}) => ({ fullName: 'Hari Sharma', relation: 'father', phone: '+977 9801111111', ...over });
const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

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
  studentsRepo = app.get(StudentsRepository, { strict: false });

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
    accountantA: await person('accountantA', 'accounta@alpha.test', 'Accountant A'),
    registrarA: await person('registrarA', 'registrara@alpha.test', 'Registrar A'),
    ownerB: await person('ownerB', 'ownerb@beta.test', 'Owner B'),
  };
  await join('ownerA', 'alpha', 'college_owner');
  await join('teacherA', 'alpha', 'teacher');
  await join('accountantA', 'alpha', 'accountant');
  await join('ownerB', 'beta', 'college_owner');

  cookies.ownerA = await login(emails.ownerA);
  cookies.ownerB = await login(emails.ownerB);

  // Personal data dekhna nadine custom role
  const registrar = await as('ownerA', 'alpha').post('/tenant/roles', {
    name: 'Registrar',
    permissions: ['college.view', 'students.view', 'students.create', 'students.update'],
  });
  assert.equal(registrar.status, 201);
  await memberships.add(ids.alpha, userIds.registrarA, [new Types.ObjectId(registrar.body.data.id)]);

  cookies.teacherA = await login(emails.teacherA);
  cookies.accountantA = await login(emails.accountantA);
  cookies.registrarA = await login(emails.registrarA);
}

describe('Students', () => {
  before(setup);
  after(async () => {
    if (app) await app.close();
  });

  describe('student codes', () => {
    it('numbers each college on its own, and never exposes collegeId', async () => {
      const a1 = await as('ownerA', 'alpha').post('/students', student());
      const a2 = await as('ownerA', 'alpha').post('/students', student({ firstName: 'Sita' }));
      const b1 = await as('ownerB', 'beta').post('/students', student());
      assert.equal(a1.status, 201);
      assert.equal(a1.body.data.studentCode, 'ALPHA-2026-0001');
      assert.equal(a2.body.data.studentCode, 'ALPHA-2026-0002');
      assert.equal(b1.body.data.studentCode, 'BETA-2026-0001', 'College B starts at 1 on its own');
      assert.equal('collegeId' in a1.body.data, false);
      assert.equal(a1.body.data.status, 'active');
      ids.stA = a1.body.data.id;
      ids.stB = b1.body.data.id;
    });

    it('uses the college prefix and pattern, with a separate sequence per year', async () => {
      const a = as('ownerA', 'alpha');
      const set = await a.patch('/college/profile', { studentCodePrefix: 'tex', studentCodePattern: '{PREFIX}-{BS}-{SEQ:5}' });
      assert.equal(set.status, 200);
      assert.equal(set.body.data.studentCodePrefix, 'TEX');
      assert.equal(set.body.data.studentCodePattern, '{PREFIX}-{BS}-{SEQ:5}');

      const s1 = await a.post('/students', student({ firstName: 'Hari' }));
      const s2 = await a.post('/students', student({ firstName: 'Gita' }));
      const old = await a.post('/students', student({ firstName: 'Mina', admissionDate: '2026-02-01' }));
      assert.equal(s1.body.data.studentCode, 'TEX-2083-00001', '2026-05-01 is BS 2083');
      assert.equal(s2.body.data.studentCode, 'TEX-2083-00002');
      assert.equal(old.body.data.studentCode, 'TEX-2082-00001', '2026-02-01 is BS 2082, a new sequence');
    });

    it('never repeats a code when many students are created at once', async () => {
      const a = as('ownerA', 'alpha');
      const results = await Promise.all(
        Array.from({ length: 8 }, (_, i) => a.post('/students', student({ firstName: `Parallel${i}`, admissionDate: '2031-01-01' }))),
      );
      for (const r of results) assert.equal(r.status, 201);
      const codes = results.map((r) => r.body.data.studentCode);
      assert.equal(new Set(codes).size, 8, 'all codes unique');
      const seqs = codes.map((c) => Number(c.split('-').pop())).sort((x, y) => x - y);
      assert.deepEqual(seqs, [1, 2, 3, 4, 5, 6, 7, 8]);
    });

    it('rejects broken patterns and prefixes, and keeps the old setting', async () => {
      const a = as('ownerA', 'alpha');
      for (const pattern of ['{PREFIX}-{YYYY}', '{SEQ}{SEQ}', '{FOO}-{SEQ}', 'x'.repeat(41), 'ab cd {SEQ}', '{SEQ:9}', '{seq}', '']) {
        assert.equal((await a.patch('/college/profile', { studentCodePattern: pattern })).status, 400, `pattern "${pattern}"`);
      }
      for (const prefix of ['bad prefix!', 'toolongprefix1', '']) {
        assert.equal((await a.patch('/college/profile', { studentCodePrefix: prefix })).status, 400, `prefix "${prefix}"`);
      }
      const profile = await a.get('/college/profile');
      assert.equal(profile.body.data.studentCodePattern, '{PREFIX}-{BS}-{SEQ:5}');
    });

    it('renders codes as documented (pure logic)', () => {
      const ctx = { prefix: 'TEX', adYear: 2026, bsYear: 2083 };
      assert.equal(renderCode('{PREFIX}-{YYYY}-{SEQ}', ctx, 7), 'TEX-2026-0007');
      assert.equal(renderCode('{PREFIX}/{BS}/{SEQ:3}', ctx, 12), 'TEX/2083/012');
      assert.equal(counterKey('{PREFIX}-{BS}-{SEQ:5}', ctx), 'TEX-2083-#');
      assert.equal(patternProblem('{PREFIX}-{YYYY}-{SEQ:4}'), null);
      assert.ok(patternProblem('{PREFIX}-{YYYY}'));
      assert.ok(patternProblem('{SEQ:4}{SEQ:4}'));
    });
  });

  describe('input checks', () => {
    it('rejects bad fields and writes nothing', async () => {
      const a = as('ownerA', 'alpha');
      const before = await countIn('alpha');
      const today = todayInTimezone('Asia/Kathmandu');
      const bad = [
        { lastName: 'Sharma', admissionDate: '2026-05-01' },
        student({ firstName: '' }),
        student({ lastName: '' }),
        student({ middleName: 'x'.repeat(61) }),
        student({ dateOfBirth: addDays(today, 1) }),
        student({ dateOfBirth: '1850-01-01' }),
        student({ dateOfBirth: '2005-02-30' }),
        student({ dateOfBirth: '14/03/2005' }),
        student({ admissionDate: '2026-13-01' }),
        student({ admissionDate: '1900-01-01' }),
        student({ gender: 'x' }),
        student({ phone: 'abc' }),
        student({ email: 'nope' }),
        student({ studentCode: 'HACK-1' }),
        student({ collegeId: ids.beta }),
        student({ status: 'archived' }),
        student({ guardians: [] }),
      ];
      for (const body of bad) assert.equal((await a.post('/students', body)).status, 400, JSON.stringify(body));
      assert.equal(await countIn('alpha'), before);
    });

    it('uses today in the college timezone when no admission date is given', async () => {
      const r = await as('ownerA', 'alpha').post('/students', { firstName: 'Today', lastName: 'Student' });
      assert.equal(r.status, 201);
      assert.equal(r.body.data.admissionDate, todayInTimezone('Asia/Kathmandu'));
    });

    it('stores dates as plain date strings', async () => {
      const r = await as('ownerA', 'alpha').post('/students', student({ firstName: 'Dated', ...personal() }));
      assert.equal(r.body.data.dateOfBirth, '2005-03-14');
      const raw = await db.collection('students').findOne({ _id: new Types.ObjectId(r.body.data.id) });
      assert.equal(raw.dateOfBirth, '2005-03-14');
      assert.equal(raw.admissionDate, '2026-05-01');
    });
  });

  describe('College A vs College B', () => {
    it('College B cannot read, edit, change status, archive or add guardians to a College A student', async () => {
      const b = as('ownerB', 'beta');
      assert.equal((await b.get(`/students/${ids.stA}`)).status, 404);
      assert.equal((await b.patch(`/students/${ids.stA}`, { firstName: 'HACKED' })).status, 404);
      assert.equal((await b.patch(`/students/${ids.stA}/status`, { status: 'withdrawn' })).status, 404);
      assert.equal((await b.del(`/students/${ids.stA}`)).status, 404);
      assert.equal((await b.post(`/students/${ids.stA}/guardians`, guardian())).status, 404);

      const still = await as('ownerA', 'alpha').get(`/students/${ids.stA}`);
      assert.equal(still.body.data.firstName, 'Ram');
      assert.equal(still.body.data.status, 'active');
      assert.equal(still.body.data.guardians.length, 0);
    });

    it('College A cannot touch a College B student either', async () => {
      const a = as('ownerA', 'alpha');
      assert.equal((await a.get(`/students/${ids.stB}`)).status, 404);
      assert.equal((await a.patch(`/students/${ids.stB}`, { firstName: 'HACKED' })).status, 404);
      assert.equal((await a.del(`/students/${ids.stB}`)).status, 404);
    });

    it('lists and searches only the callers own students', async () => {
      await as('ownerA', 'alpha').post('/students', student({ firstName: 'Unique', lastName: 'Aardvark' }));
      const a = (await as('ownerA', 'alpha').get('/students?limit=100')).body.data.map((s) => s.id);
      const b = (await as('ownerB', 'beta').get('/students?limit=100')).body.data.map((s) => s.id);
      assert.ok(a.includes(ids.stA) && !a.includes(ids.stB));
      assert.ok(b.includes(ids.stB) && !b.includes(ids.stA));

      const leak = await as('ownerB', 'beta').get('/students?search=Aardvark');
      assert.equal(leak.status, 200);
      assert.equal(leak.body.meta.total, 0);
      const own = await as('ownerA', 'alpha').get('/students?search=Unique%20Aard');
      assert.equal(own.body.meta.total, 1, 'several words must all match');
    });

    it('treats search text literally and rejects operators', async () => {
      const a = as('ownerA', 'alpha');
      assert.equal((await a.get(`/students?search=${encodeURIComponent('.*')}`)).body.meta.total, 0);
      assert.equal((await a.get('/students?status%5B%24ne%5D=archived')).status, 400);
      assert.equal((await a.get('/students/not-an-id')).status, 404);
    });

    it('the same code in two colleges is fine', async () => {
      assert.equal((await as('ownerB', 'beta').get(`/students/${ids.stB}`)).body.data.studentCode, 'BETA-2026-0001');
      const raw = await db.collection('students').countDocuments({ studentCode: /-0001$/ });
      assert.ok(raw >= 2);
    });
  });

  describe('personal data', () => {
    it('shows personal details only to people with students.personal.view', async () => {
      const made = await as('ownerA', 'alpha').post('/students', student({ firstName: 'Priya', ...personal() }));
      assert.equal(made.status, 201);
      ids.stP = made.body.data.id;
      for (const key of PERSONAL_KEYS) assert.ok(key in made.body.data, `owner sees ${key}`);
      assert.equal(made.body.data.phone, '+977 9801234567');

      for (const who of ['accountantA', 'registrarA']) {
        const r = await as(who, 'alpha').get(`/students/${ids.stP}`);
        assert.equal(r.status, 200, who);
        assert.equal(r.body.data.firstName, 'Priya');
        for (const key of PERSONAL_KEYS) assert.equal(key in r.body.data, false, `${who} must not see ${key}`);
      }
    });

    it('never puts personal data in a list, even for an owner', async () => {
      const r = await as('ownerA', 'alpha').get('/students?limit=100');
      for (const item of r.body.data) for (const key of PERSONAL_KEYS) assert.equal(key in item, false);
    });

    it('does not let people search by hidden details', async () => {
      const phone = '9801234567';
      const email = 'priya@example';
      assert.equal((await as('teacherA', 'alpha').get(`/students?search=${phone}`)).body.meta.total, 0);
      assert.equal((await as('teacherA', 'alpha').get(`/students?search=${email}`)).body.meta.total, 0);
      assert.equal((await as('registrarA', 'alpha').get(`/students?search=${phone}`)).body.meta.total, 0);
      assert.ok((await as('ownerA', 'alpha').get(`/students?search=${phone}`)).body.meta.total >= 1);
      assert.ok((await as('ownerA', 'alpha').get(`/students?search=${email}`)).body.meta.total >= 1);
    });

    it('a role without personal access can manage names but not personal details', async () => {
      const r = as('registrarA', 'alpha');
      const ok = await r.post('/students', student({ firstName: 'Basic' }));
      assert.equal(ok.status, 201);
      assert.equal((await r.post('/students', student({ firstName: 'WithPhone', phone: '+977 9800000000' }))).status, 403);
      assert.equal((await r.patch(`/students/${ok.body.data.id}`, { firstName: 'Renamed' })).body.data.firstName, 'Renamed');
      assert.equal((await r.patch(`/students/${ok.body.data.id}`, { phone: '+977 9800000000' })).status, 403);
      assert.equal((await r.patch(`/students/${ok.body.data.id}`, { dateOfBirth: '2005-01-01' })).status, 403);
      assert.equal((await r.patch(`/students/${ok.body.data.id}`, { gender: 'male' })).status, 403);
      assert.equal((await r.post(`/students/${ids.stP}/guardians`, guardian())).status, 403);
      assert.equal((await r.del(`/students/${ok.body.data.id}`)).status, 403, 'no students.archive');
      const raw = await db.collection('students').findOne({ _id: new Types.ObjectId(ok.body.data.id) });
      assert.equal(raw.phone, undefined, 'nothing personal may have been saved');
    });

    it('teachers and accountants can view but not change anything', async () => {
      for (const who of ['teacherA', 'accountantA']) {
        const x = as(who, 'alpha');
        assert.equal((await x.get('/students')).status, 200);
        assert.equal((await x.post('/students', student())).status, 403, who);
        assert.equal((await x.patch(`/students/${ids.stP}`, { firstName: 'X' })).status, 403, who);
        assert.equal((await x.patch(`/students/${ids.stP}/status`, { status: 'withdrawn' })).status, 403, who);
        assert.equal((await x.del(`/students/${ids.stP}`)).status, 403, who);
      }
    });

    it('updates personal details with the right permission, replacing only what is sent', async () => {
      const a = as('ownerA', 'alpha');
      const r = await a.patch(`/students/${ids.stP}`, { phone: '+977 9802222222', gender: 'female' });
      assert.equal(r.status, 200);
      assert.equal(r.body.data.phone, '+977 9802222222');
      assert.equal(r.body.data.email, 'priya@example.test', 'untouched');
      assert.equal(r.body.data.permanentAddress.district, 'Kathmandu');
      assert.equal((await a.patch(`/students/${ids.stP}`, {})).status, 400);
      assert.equal((await a.patch(`/students/${ids.stP}`, { studentCode: 'X' })).status, 400);
      assert.equal((await a.patch(`/students/${ids.stP}`, { collegeId: ids.beta })).status, 400);
    });
  });

  describe('guardians', () => {
    it('the first guardian becomes primary, and a new primary replaces it', async () => {
      const a = as('ownerA', 'alpha');
      const first = await a.post(`/students/${ids.stP}/guardians`, guardian());
      assert.equal(first.status, 201);
      assert.equal(first.body.data.guardians.length, 1);
      assert.equal(first.body.data.guardians[0].isPrimary, true);

      const second = await a.post(`/students/${ids.stP}/guardians`, guardian({ fullName: 'Gita Sharma', relation: 'mother', isPrimary: true }));
      const list = second.body.data.guardians;
      assert.equal(list.length, 2);
      assert.equal(list.filter((g) => g.isPrimary).length, 1);
      assert.equal(list.find((g) => g.isPrimary).fullName, 'Gita Sharma');
      assert.notEqual(list[0].id, list[1].id);
      ids.guardianFather = list.find((g) => g.relation === 'father').id;
      ids.guardianMother = list.find((g) => g.relation === 'mother').id;
    });

    it('needs a way to contact the guardian, and a valid relation', async () => {
      const a = as('ownerA', 'alpha');
      const url = `/students/${ids.stP}/guardians`;
      assert.equal((await a.post(url, { fullName: 'No Contact', relation: 'other' })).status, 400);
      assert.equal((await a.post(url, guardian({ relation: 'cousin' }))).status, 400);
      assert.equal((await a.post(url, guardian({ phone: 'abc' }))).status, 400);
      assert.equal((await a.post(url, guardian({ extra: 'x' }))).status, 400);
      assert.equal((await a.post(url, { fullName: 'Email Only', relation: 'relative', email: 'Uncle@Example.test' })).status, 201);
    });

    it('allows at most four guardians', async () => {
      const a = as('ownerA', 'alpha');
      const url = `/students/${ids.stP}/guardians`;
      assert.equal((await a.post(url, guardian({ fullName: 'Fourth', relation: 'guardian' }))).status, 201);
      assert.equal((await a.post(url, guardian({ fullName: 'Fifth', relation: 'guardian' }))).status, 409);
      const now = await a.get(`/students/${ids.stP}`);
      assert.equal(now.body.data.guardians.length, 4);
    });

    it('updates a guardian and keeps one primary', async () => {
      const a = as('ownerA', 'alpha');
      const url = `/students/${ids.stP}/guardians/${ids.guardianFather}`;
      const r = await a.patch(url, { phone: '+977 9803333333', isPrimary: true });
      assert.equal(r.status, 200);
      const list = r.body.data.guardians;
      assert.equal(list.find((g) => g.id === ids.guardianFather).phone, '+977 9803333333');
      assert.equal(list.filter((g) => g.isPrimary).length, 1);
      assert.equal(list.find((g) => g.isPrimary).id, ids.guardianFather);
      assert.equal((await a.patch(url, {})).status, 400);
      assert.equal((await a.patch(`/students/${ids.stP}/guardians/000000000000000000000000`, { phone: '+977 9803333333' })).status, 404);
    });

    it('removing the primary guardian promotes another', async () => {
      const a = as('ownerA', 'alpha');
      const r = await a.del(`/students/${ids.stP}/guardians/${ids.guardianFather}`);
      assert.equal(r.status, 200);
      assert.equal(r.body.data.guardians.length, 3);
      assert.equal(r.body.data.guardians.filter((g) => g.isPrimary).length, 1);
      assert.equal((await a.del(`/students/${ids.stP}/guardians/${ids.guardianFather}`)).status, 404, 'already gone');
    });

    it('another college cannot see or change these guardians', async () => {
      const b = as('ownerB', 'beta');
      assert.equal((await b.patch(`/students/${ids.stP}/guardians/${ids.guardianMother}`, { phone: '+977 9809999999' })).status, 404);
      assert.equal((await b.del(`/students/${ids.stP}/guardians/${ids.guardianMother}`)).status, 404);
      const mother = (await as('ownerA', 'alpha').get(`/students/${ids.stP}`)).body.data.guardians.find((g) => g.id === ids.guardianMother);
      assert.ok(mother, 'mother must still be there');
      assert.notEqual(mother.phone, '+977 9809999999');
    });
  });

  describe('status and archive', () => {
    it('changes status, but not to archived through the status route', async () => {
      const a = as('ownerA', 'alpha');
      const made = await a.post('/students', student({ firstName: 'Status' }));
      const id = made.body.data.id;
      assert.equal((await a.patch(`/students/${id}/status`, { status: 'graduated' })).body.data.status, 'graduated');
      assert.equal((await a.patch(`/students/${id}/status`, { status: 'active' })).body.data.status, 'active');
      assert.equal((await a.patch(`/students/${id}/status`, { status: 'archived' })).status, 400);
      assert.equal((await a.patch(`/students/${id}/status`, { status: 'dead' })).status, 400);
      ids.stS = id;
    });

    it('archives once, then blocks further status changes', async () => {
      const a = as('ownerA', 'alpha');
      const archived = await a.del(`/students/${ids.stS}`);
      assert.equal(archived.status, 200);
      assert.equal(archived.body.data.status, 'archived');
      assert.equal((await a.del(`/students/${ids.stS}`)).status, 409);
      assert.equal((await a.patch(`/students/${ids.stS}/status`, { status: 'active' })).status, 409);
    });

    it('can filter by status', async () => {
      const a = as('ownerA', 'alpha');
      const archived = (await a.get('/students?status=archived&limit=100')).body.data.map((s) => s.id);
      const active = (await a.get('/students?status=active&limit=100')).body.data.map((s) => s.id);
      assert.ok(archived.includes(ids.stS));
      assert.ok(!active.includes(ids.stS));
    });
  });

  describe('repositories and roles', () => {
    it('counters are separate per college and never repeat', async () => {
      assert.equal(await counters.next(tenantCtx('alpha'), 'k1'), 1);
      assert.equal(await counters.next(tenantCtx('alpha'), 'k1'), 2);
      assert.equal(await counters.next(tenantCtx('beta'), 'k1'), 1, 'College B has its own k1');
      const many = await Promise.all(Array.from({ length: 6 }, () => counters.next(tenantCtx('alpha'), 'k2')));
      assert.deepEqual([...many].sort((x, y) => x - y), [1, 2, 3, 4, 5, 6]);
    });

    it('the student repository cannot cross colleges', async () => {
      assert.equal(await studentsRepo.findById(tenantCtx('beta'), ids.stA), null);
      assert.equal(await studentsRepo.deleteById(tenantCtx('beta'), ids.stA), false);
      assert.ok(await studentsRepo.findById(tenantCtx('alpha'), ids.stA));
    });

    it('syncing system roles repairs a role that lost a permission', async () => {
      const filter = { collegeId: new Types.ObjectId(ids.alpha), key: 'college_admin' };
      await db.collection('roles').updateOne(filter, { $set: { permissions: [] } });
      const count = await app.get(RolesSyncService, { strict: false }).syncAll();
      assert.ok(count >= 2);
      const role = await db.collection('roles').findOne(filter);
      assert.ok(role.permissions.includes('students.personal.view'));
      assert.ok(role.permissions.includes('students.create'));
    });

    it('owners have the personal permission, teachers and accountants do not', async () => {
      const perms = async (who) => (await as(who, 'alpha').get('/tenant/me')).body.data.permissions;
      assert.ok((await perms('ownerA')).includes('students.personal.view'));
      for (const who of ['teacherA', 'accountantA']) {
        const p = await perms(who);
        assert.ok(p.includes('students.view') || p.includes('students.view.assigned'), who);
        assert.equal(p.includes('students.personal.view'), false, who);
      }
    });
  });
});