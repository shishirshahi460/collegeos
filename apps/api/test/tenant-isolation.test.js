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
const { MailService } = require('../dist/mail/mail.service');
const { DepartmentsRepository } = require('../dist/departments/departments.repository');

const PASSWORD = 'TestPassword123';
const DENIED = 'You do not have access to this college';

let app;
let base;
let db;
let colleges;
let repo;
const mails = [];
const ids = {};
const cookies = {};

// ---------- helpers ----------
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

function tokenFor(email) {
  const mail = [...mails].reverse().find((m) => m.to === email);
  assert.ok(mail, `no invitation mail captured for ${email}`);
  return /token=([A-Za-z0-9_-]+)/.exec(mail.text)[1];
}

const tenantCtx = (key) => ({
  collegeId: ids[key],
  slug: key,
  collegeName: key,
  membershipId: 'test',
  roles: [],
  permissions: [],
});

const countIn = (collegeKey) =>
  db.collection('departments').countDocuments({ collegeId: new Types.ObjectId(ids[collegeKey]) });

// ---------- setup ----------
async function setup() {
  app = await NestFactory.create(AppModule, { logger: ['error'] });
  configureApp(app);
  await app.listen(0);
  base = `http://127.0.0.1:${app.getHttpServer().address().port}`;

  db = app.get(getConnectionToken(), { strict: false });
  assert.match(db.name, /_test$/, 'tests must run on a *_test database');

  // Purano test data saaf (indexes rahanchhan).
  await Promise.all(
    Object.values(db.models).map(async (model) => {
      await model.init();
      await model.deleteMany({});
    }),
  );

  colleges = app.get(getModelToken(College.name), { strict: false });
  repo = app.get(DepartmentsRepository, { strict: false });
  const users = app.get(UsersService, { strict: false });
  const passwords = app.get(PasswordService, { strict: false });
  const roles = app.get(RolesService, { strict: false });
  const memberships = app.get(MembershipsService, { strict: false });

  // Email asal ma pathaudaina; token capture garne.
  app.get(MailService, { strict: false }).send = async (to, subject, text) => {
    mails.push({ to, subject, text });
  };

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

  const ownerA = await person('ownera@alpha.test', 'Owner A');
  const adminA = await person('admina@alpha.test', 'Admin A');
  const teacherA = await person('teachera@alpha.test', 'Teacher A');
  const ownerB = await person('ownerb@beta.test', 'Owner B');
  const both = await person('both@multi.test', 'Both');
  await person('outsider@nowhere.test', 'Outsider');

  await join(ownerA, 'alpha', 'college_owner');
  await join(adminA, 'alpha', 'college_admin');
  await join(teacherA, 'alpha', 'teacher');
  await join(ownerB, 'beta', 'college_owner');
  await join(both, 'alpha', 'college_owner');
  await join(both, 'beta', 'teacher');

  cookies.ownerA = await login('ownera@alpha.test');
  cookies.adminA = await login('admina@alpha.test');
  cookies.teacherA = await login('teachera@alpha.test');
  cookies.ownerB = await login('ownerb@beta.test');
  cookies.both = await login('both@multi.test');
  cookies.outsider = await login('outsider@nowhere.test');
}

// ---------- tests ----------
describe('Tenant isolation', () => {
  before(setup);
  after(async () => {
    if (app) await app.close();
  });

  describe('entering a college', () => {
    it('lets a member in', async () => {
      const r = await as('ownerA', 'alpha').get('/tenant/me');
      assert.equal(r.status, 200);
      assert.equal(r.body.data.college.subdomain, 'alpha');
      assert.equal(r.body.data.college.dateDisplay, 'BOTH');
    });

    it('gives the same 403 for a college you are not in and one that does not exist', async () => {
      const inAlpha = await as('outsider', 'alpha').get('/tenant/me');
      const inBeta = await as('outsider', 'beta').get('/tenant/me');
      const ghost = await as('outsider', 'ghost').get('/tenant/me');
      for (const r of [inAlpha, inBeta, ghost]) {
        assert.equal(r.status, 403);
        assert.equal(r.body.errorCode, 'FORBIDDEN');
        assert.equal(r.body.message, DENIED);
      }
      assert.deepEqual(inAlpha.body, ghost.body);
    });

    it('does not let an owner of one college into another', async () => {
      assert.equal((await as('ownerB', 'alpha').get('/tenant/me')).status, 403);
      assert.equal((await as('ownerA', 'beta').get('/tenant/me')).status, 403);
    });

    it('rejects a missing or malformed college header', async () => {
      assert.equal((await as('ownerA').get('/tenant/me')).status, 400);
      assert.equal((await as('ownerA', 'bad slug!').get('/tenant/me')).status, 400);
    });

    it('blocks members of a suspended college and hides it publicly', async () => {
      await colleges.updateOne({ _id: ids.alpha }, { $set: { status: 'suspended' } });
      try {
        const r = await as('ownerA', 'alpha').get('/tenant/me');
        assert.equal(r.status, 403);
        assert.equal(r.body.errorCode, 'TENANT_SUSPENDED');
        const pub = await req('GET', '/tenants/resolve?slug=alpha');
        const ghost = await req('GET', '/tenants/resolve?slug=ghost');
        assert.equal(pub.status, 404);
        assert.deepEqual(pub.body, ghost.body);
      } finally {
        await colleges.updateOne({ _id: ids.alpha }, { $set: { status: 'active' } });
      }
      assert.equal((await as('ownerA', 'alpha').get('/tenant/me')).status, 200);
    });
  });

  describe('departments: College A vs College B', () => {
    it('each college can create its own, even with the same code', async () => {
      const a = await as('ownerA', 'alpha').post('/departments', { name: 'Computer Science', code: 'cs' });
      const b = await as('ownerB', 'beta').post('/departments', { name: 'Computer Science', code: 'CS' });
      assert.equal(a.status, 201);
      assert.equal(b.status, 201);
      assert.equal(a.body.data.code, 'CS');
      assert.equal('collegeId' in a.body.data, false, 'collegeId must never be exposed');
      ids.deptA = a.body.data.id;
      ids.deptB = b.body.data.id;
    });

    it('rejects a duplicate code inside the same college', async () => {
      const r = await as('ownerA', 'alpha').post('/departments', { name: 'Other', code: 'CS' });
      assert.equal(r.status, 409);
    });

    it('College B cannot read, edit or delete College A department', async () => {
      const b = as('ownerB', 'beta');
      assert.equal((await b.get(`/departments/${ids.deptA}`)).status, 404);
      assert.equal((await b.patch(`/departments/${ids.deptA}`, { name: 'HACKED' })).status, 404);
      assert.equal((await b.del(`/departments/${ids.deptA}`)).status, 404);

      const still = await as('ownerA', 'alpha').get(`/departments/${ids.deptA}`);
      assert.equal(still.status, 200);
      assert.equal(still.body.data.name, 'Computer Science');
      assert.equal(still.body.data.status, 'active');
    });

    it('College A cannot touch College B department either', async () => {
      const a = as('ownerA', 'alpha');
      assert.equal((await a.get(`/departments/${ids.deptB}`)).status, 404);
      assert.equal((await a.patch(`/departments/${ids.deptB}`, { name: 'HACKED' })).status, 404);
      assert.equal((await a.del(`/departments/${ids.deptB}`)).status, 404);
    });

    it('lists only the callers own departments', async () => {
      const a = await as('ownerA', 'alpha').get('/departments');
      const b = await as('ownerB', 'beta').get('/departments');
      const aIds = a.body.data.map((d) => d.id);
      const bIds = b.body.data.map((d) => d.id);
      assert.ok(aIds.includes(ids.deptA) && !aIds.includes(ids.deptB));
      assert.ok(bIds.includes(ids.deptB) && !bIds.includes(ids.deptA));
    });

    it('treats search text literally (no regex injection)', async () => {
      await as('ownerA', 'alpha').post('/departments', { name: 'Physics', code: 'PHY' });
      const wild = await as('ownerA', 'alpha').get(`/departments?search=${encodeURIComponent('.*')}`);
      assert.equal(wild.status, 200);
      assert.equal(wild.body.meta.total, 0);
      const real = await as('ownerA', 'alpha').get('/departments?search=Phys');
      assert.equal(real.body.meta.total, 1);
    });

    it('rejects operator injection in query and a collegeId in the body', async () => {
      const a = as('ownerA', 'alpha');
      assert.equal((await a.get('/departments?status%5B%24ne%5D=archived')).status, 400);
      assert.equal((await a.post('/departments', { name: 'Evil', code: 'EV', collegeId: ids.beta })).status, 400);
      assert.equal((await a.patch(`/departments/${ids.deptA}`, { name: 'X', collegeId: ids.beta })).status, 400);
      assert.equal(await countIn('beta'), 1, 'nothing may be written into College B');
    });

    it('returns 404 for a malformed id', async () => {
      assert.equal((await as('ownerA', 'alpha').get('/departments/not-an-id')).status, 404);
    });
  });

  describe('permissions stay inside each college', () => {
    it('a teacher can view but not create', async () => {
      const t = as('teacherA', 'alpha');
      assert.equal((await t.get('/departments')).status, 200);
      const r = await t.post('/departments', { name: 'Teacher Dept', code: 'TD' });
      assert.equal(r.status, 403);
      assert.equal(r.body.errorCode, 'FORBIDDEN');
    });

    it('a role in one college does not carry into another', async () => {
      const inAlpha = await as('both', 'alpha').post('/departments', { name: 'Mathematics', code: 'MATH' });
      assert.equal(inAlpha.status, 201, 'owner in Alpha can create');
      const inBeta = await as('both', 'beta').post('/departments', { name: 'Mathematics', code: 'MATH' });
      assert.equal(inBeta.status, 403, 'teacher in Beta must not create');
      const list = await as('both', 'beta').get('/departments');
      assert.equal(list.status, 200);
      assert.ok(!list.body.data.some((d) => d.id === ids.deptA), 'Beta view must not show Alpha data');
    });

    it('a college user can never use platform routes', async () => {
      assert.equal((await req('GET', '/platform/colleges', { cookie: cookies.ownerA })).status, 401);
      assert.equal((await req('GET', '/platform/colleges')).status, 401);
      assert.equal(
        (await req('POST', `/platform/colleges/${ids.alpha}/invitations`, {
          cookie: cookies.ownerA,
          body: { email: 'x@test.com', roleKey: 'teacher' },
        })).status,
        401,
      );
    });
  });

  describe('members, roles and invitations', () => {
    it('members lists contain only that college', async () => {
      const a = (await as('ownerA', 'alpha').get('/tenant/members')).body.data.map((m) => m.email);
      const b = (await as('ownerB', 'beta').get('/tenant/members')).body.data.map((m) => m.email);
      assert.ok(a.includes('ownera@alpha.test') && !a.includes('ownerb@beta.test'));
      assert.ok(b.includes('ownerb@beta.test') && !b.includes('ownera@alpha.test'));
      assert.ok(!a.includes('outsider@nowhere.test') && !b.includes('outsider@nowhere.test'));
    });

    it('each college has its own separate role records', async () => {
      const a = (await as('ownerA', 'alpha').get('/tenant/roles')).body.data;
      const b = (await as('ownerB', 'beta').get('/tenant/roles')).body.data;
      assert.equal(a.length, 5);
      assert.equal(b.length, 5);
      const aIds = new Set(a.map((r) => r.id));
      assert.ok(b.every((r) => !aIds.has(r.id)));
    });

    it('invitations of one college are invisible and untouchable from another', async () => {
      const made = await as('ownerB', 'beta').post('/tenant/invitations', { email: 'newb@beta.test', roleKey: 'teacher' });
      assert.equal(made.status, 201);
      const inviteId = made.body.data.id;

      const aList = await as('ownerA', 'alpha').get('/tenant/invitations');
      assert.ok(!aList.body.data.some((i) => i.email === 'newb@beta.test'));
      assert.equal((await as('ownerA', 'alpha').del(`/tenant/invitations/${inviteId}`)).status, 404);

      const bList = await as('ownerB', 'beta').get('/tenant/invitations');
      assert.ok(bList.body.data.some((i) => i.id === inviteId), 'Beta invitation must still exist');

      // Alpha ko owner le Beta ko naam ma invite garna sakdaina.
      assert.equal(
        (await as('ownerA', 'beta').post('/tenant/invitations', { email: 'sneaky@x.test', roleKey: 'teacher' })).status,
        403,
      );
    });

    it('a College Admin cannot hand out a bigger role than their own', async () => {
      const r = await as('adminA', 'alpha').post('/tenant/invitations', { email: 'boss@alpha.test', roleKey: 'college_owner' });
      assert.equal(r.status, 403);
      const ok = await as('adminA', 'alpha').post('/tenant/invitations', { email: 'helper@alpha.test', roleKey: 'teacher' });
      assert.equal(ok.status, 201);
    });

    it('a teacher cannot invite', async () => {
      const r = await as('teacherA', 'alpha').post('/tenant/invitations', { email: 'x@alpha.test', roleKey: 'teacher' });
      assert.equal(r.status, 403);
    });

    it('a new person accepts an invitation once and only joins that college', async () => {
      const made = await as('ownerA', 'alpha').post('/tenant/invitations', { email: 'fresh@alpha.test', roleKey: 'teacher' });
      assert.equal(made.status, 201);
      const token = tokenFor('fresh@alpha.test');

      const preview = await req('GET', `/invitations/preview?token=${token}`);
      assert.equal(preview.status, 200);
      assert.equal(preview.body.data.hasAccount, false);
      assert.equal(preview.body.data.college.name, 'Alpha College');

      const noName = await req('POST', '/invitations/accept', { body: { token, password: PASSWORD } });
      assert.equal(noName.status, 400);

      const done = await req('POST', '/invitations/accept', { body: { token, password: PASSWORD, fullName: 'Fresh Teacher' } });
      assert.equal(done.status, 200);
      assert.equal(done.body.data.createdAccount, true);

      const reuse = await req('POST', '/invitations/accept', { body: { token, password: PASSWORD, fullName: 'Fresh Teacher' } });
      assert.equal(reuse.status, 400);

      cookies.fresh = await login('fresh@alpha.test');
      assert.equal((await as('fresh', 'alpha').get('/tenant/me')).status, 200);
      assert.equal((await as('fresh', 'beta').get('/tenant/me')).status, 403);
    });

    it('an existing user needs the right password and only gets the invited college and role', async () => {
      const made = await as('ownerB', 'beta').post('/tenant/invitations', { email: 'teachera@alpha.test', roleKey: 'teacher' });
      assert.equal(made.status, 201);
      const token = tokenFor('teachera@alpha.test');

      const preview = await req('GET', `/invitations/preview?token=${token}`);
      assert.equal(preview.body.data.hasAccount, true);

      const wrong = await req('POST', '/invitations/accept', { body: { token, password: 'WrongPassword999' } });
      assert.equal(wrong.status, 401);

      const done = await req('POST', '/invitations/accept', { body: { token, password: PASSWORD } });
      assert.equal(done.status, 200, 'the token must still work after a wrong password');
      assert.equal(done.body.data.createdAccount, false);

      const me = await as('teacherA', 'beta').get('/tenant/me');
      assert.equal(me.status, 200);
      assert.deepEqual(me.body.data.roles.map((r) => r.key), ['teacher']);
      assert.equal((await as('teacherA', 'beta').post('/departments', { name: 'Nope', code: 'NO' })).status, 403);
    });

    it('rejects bad invitation tokens', async () => {
      assert.equal((await req('GET', '/invitations/preview?token=short')).status, 400);
      assert.equal((await req('GET', `/invitations/preview?token=${'a'.repeat(43)}`)).status, 404);
    });
  });

  describe('public tenant lookup', () => {
    it('shows only the name and subdomain of an active college', async () => {
      const r = await req('GET', '/tenants/resolve?slug=alpha');
      assert.equal(r.status, 200);
      assert.deepEqual(Object.keys(r.body.data).sort(), ['name', 'subdomain']);
      assert.equal((await req('GET', '/tenants/resolve?slug=ghost')).status, 404);
    });
  });

  describe('TenantRepository (direct)', () => {
    it('ignores a collegeId passed inside a filter', async () => {
      const docs = await repo.find(tenantCtx('alpha'), { collegeId: new Types.ObjectId(ids.beta) });
      assert.ok(docs.length > 0);
      assert.ok(docs.every((d) => String(d.collegeId) === ids.alpha));
    });

    it('findById and deleteById cannot cross colleges', async () => {
      assert.equal(await repo.findById(tenantCtx('beta'), ids.deptA), null);
      assert.equal(await repo.deleteById(tenantCtx('beta'), ids.deptA), false);
      assert.ok(await repo.findById(tenantCtx('alpha'), ids.deptA), 'record must still exist');
    });

    it('refuses to change collegeId or _id, or to use operator keys', async () => {
      await assert.rejects(async () => repo.updateById(tenantCtx('alpha'), ids.deptA, { collegeId: ids.beta }));
      await assert.rejects(async () => repo.updateById(tenantCtx('alpha'), ids.deptA, { _id: new Types.ObjectId() }));
      await assert.rejects(async () => repo.updateById(tenantCtx('alpha'), ids.deptA, { $set: { name: 'x' } }));
    });

    it('create always uses the tenant collegeId', async () => {
      const doc = await repo.create(tenantCtx('alpha'), { name: 'Forced', code: 'FRC', collegeId: new Types.ObjectId(ids.beta) });
      assert.equal(String(doc.collegeId), ids.alpha);
    });

    it('blocks JavaScript operators and cross-collection pipeline stages', async () => {
      await assert.rejects(async () => repo.find(tenantCtx('alpha'), { $where: 'true' }));
      await assert.rejects(async () => repo.count(tenantCtx('alpha'), { $where: 'true' }));
      await assert.rejects(async () =>
        repo.aggregate(tenantCtx('alpha'), [{ $lookup: { from: 'departments', pipeline: [], as: 'x' } }]),
      );
      await assert.rejects(async () => repo.aggregate(tenantCtx('alpha'), [{ $out: 'stolen' }]));
    });

    it('aggregate is always limited to one college', async () => {
      const result = await repo.aggregate(tenantCtx('beta'), [{ $count: 'n' }]);
      assert.equal(result[0].n, await countIn('beta'));
      assert.equal(result[0].n, await repo.count(tenantCtx('beta')));
    });
  });
});