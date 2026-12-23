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
const { RolesRepository, MembershipsRepository } = require('../dist/tenancy/roles.repository');

const PASSWORD = 'TestPassword123';

let app;
let base;
let db;
let memberships;
let rolesRepo;
let membersRepo;
const ids = {};
const cookies = {};
const userIds = {};
const sysA = {};
const sysB = {};
const memberIds = {};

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
  membershipId: 'test',
  roles: [],
  permissions: [],
});

const roleNames = async (who, slug) => (await as(who, slug).get('/tenant/me')).body.data.roles.map((r) => r.name);
const dbCollege = (subdomain) => db.collection('colleges').findOne({ subdomain });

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
  memberships = app.get(MembershipsService, { strict: false });
  rolesRepo = app.get(RolesRepository, { strict: false });
  membersRepo = app.get(MembershipsRepository, { strict: false });

  const alpha = await colleges.create({ name: 'Alpha College', subdomain: 'alpha', email: 'info@alpha.test' });
  const beta = await colleges.create({ name: 'Beta College', subdomain: 'beta', email: 'info@beta.test' });
  ids.alpha = String(alpha._id);
  ids.beta = String(beta._id);
  await roles.ensureDefaultRoles(ids.alpha);
  await roles.ensureDefaultRoles(ids.beta);

  const passwordHash = await passwords.hash(PASSWORD);
  const person = async (key, email, fullName) => {
    userIds[key] = String((await users.create({ fullName, email, passwordHash }))._id);
  };
  const join = async (key, collegeKey, roleKey) => {
    const role = await roles.findByKey(ids[collegeKey], roleKey);
    await memberships.add(ids[collegeKey], userIds[key], [role._id]);
  };

  await person('ownerA', 'ownera@alpha.test', 'Owner A');
  await person('adminA', 'admina@alpha.test', 'Admin A');
  await person('teacherA', 'teachera@alpha.test', 'Teacher A');
  await person('tempA', 'tempa@alpha.test', 'Temp A');
  await person('tempB', 'tempb@alpha.test', 'Temp B');
  await person('managerA', 'managera@alpha.test', 'Manager A');
  await person('principalA', 'principala@alpha.test', 'Principal A');
  await person('ownerB', 'ownerb@beta.test', 'Owner B');
  await person('teacherB', 'teacherb@beta.test', 'Teacher B');

  await join('ownerA', 'alpha', 'college_owner');
  await join('adminA', 'alpha', 'college_admin');
  await join('teacherA', 'alpha', 'teacher');
  await join('tempA', 'alpha', 'teacher');
  await join('tempB', 'alpha', 'teacher');
  await join('ownerB', 'beta', 'college_owner');
  await join('teacherB', 'beta', 'teacher');

  for (const key of Object.keys(userIds)) {
    const email = {
      ownerA: 'ownera@alpha.test', adminA: 'admina@alpha.test', teacherA: 'teachera@alpha.test',
      tempA: 'tempa@alpha.test', tempB: 'tempb@alpha.test', managerA: 'managera@alpha.test',
      principalA: 'principala@alpha.test', ownerB: 'ownerb@beta.test', teacherB: 'teacherb@beta.test',
    }[key];
    cookies[key] = await login(email);
  }

  const keyed = (list) => Object.fromEntries(list.filter((r) => r.key).map((r) => [r.key, r.id]));
  Object.assign(sysA, keyed((await as('ownerA', 'alpha').get('/tenant/roles')).body.data));
  Object.assign(sysB, keyed((await as('ownerB', 'beta').get('/tenant/roles')).body.data));

  const list = (await as('ownerA', 'alpha').get('/tenant/members?limit=100')).body.data;
  for (const m of list) memberIds[m.email] = m.id;
}

describe('College administration', () => {
  before(setup);
  after(async () => {
    if (app) await app.close();
  });

  describe('College profile and settings', () => {

  it('any member can read their own college profile', async () => {
    const r = await as('teacherA', 'alpha').get('/college/profile');
    assert.equal(r.status, 200);
    assert.equal(r.body.data.name, 'Alpha College');
    assert.equal(r.body.data.subdomain, 'alpha');
    assert.equal(r.body.data.timezone, 'Asia/Kathmandu');
    assert.equal(r.body.data.currency, 'NPR');
    assert.equal(r.body.data.dateDisplay, 'BOTH');
    assert.equal('suspendedReason' in r.body.data, false);
  });

  it('only people with college.update can change it', async () => {
    const body = { phone: '+977 9800000001' };
    assert.equal((await as('teacherA', 'alpha').patch('/college/profile', body)).status, 403);
    const ok = await as('adminA', 'alpha').patch('/college/profile', body);
    assert.equal(ok.status, 200);
    assert.equal(ok.body.data.phone, '+977 9800000001');
  });

  it('merges address fields instead of replacing the address', async () => {
    const a = as('adminA', 'alpha');
    assert.equal((await a.patch('/college/profile', { address: { province: 'Bagmati' } })).status, 200);
    assert.equal((await a.patch('/college/profile', { address: { district: 'Lalitpur' } })).status, 200);
    const r = await a.get('/college/profile');
    assert.equal(r.body.data.address.province, 'Bagmati');
    assert.equal(r.body.data.address.district, 'Lalitpur');
  });

  it('does not change another college', async () => {
    const r = await as('ownerB', 'beta').get('/college/profile');
    assert.equal(r.body.data.name, 'Beta College');
    assert.equal(r.body.data.phone, undefined);
    assert.equal(r.body.data.address.province, undefined);
    const raw = await dbCollege('beta');
    assert.equal(raw.phone, undefined);
  });

  it('cannot see or change another colleges profile', async () => {
    assert.equal((await as('ownerB', 'alpha').get('/college/profile')).status, 403);
    assert.equal((await as('ownerB', 'alpha').patch('/college/profile', { name: 'HACKED' })).status, 403);
    assert.equal((await as('ownerA', 'beta').patch('/college/profile', { name: 'HACKED' })).status, 403);
    assert.equal((await dbCollege('alpha')).name, 'Alpha College');
    assert.equal((await dbCollege('beta')).name, 'Beta College');
  });

  it('rejects fields a college must not change', async () => {
    const a = as('ownerA', 'alpha');
    for (const body of [
      { subdomain: 'hacked' },
      { status: 'suspended' },
      { enabledModules: ['finance'] },
      { collegeId: ids.beta },
      { _id: ids.beta },
    ]) {
      assert.equal((await a.patch('/college/profile', body)).status, 400, JSON.stringify(body));
    }
    const raw = await dbCollege('alpha');
    assert.equal(raw.subdomain, 'alpha');
    assert.equal(raw.status, 'active');
    assert.deepEqual(raw.enabledModules, []);
  });

  it('validates timezone, currency and date display', async () => {
    const a = as('ownerA', 'alpha');
    assert.equal((await a.patch('/college/profile', { timezone: 'Mars/Phobos' })).status, 400);
    assert.equal((await a.patch('/college/profile', { currency: 'ABC' })).status, 400);
    assert.equal((await a.patch('/college/profile', { currency: 'RUPEE' })).status, 400);
    assert.equal((await a.patch('/college/profile', { dateDisplay: 'JULIAN' })).status, 400);

    const usd = await a.patch('/college/profile', { currency: 'usd', timezone: 'Asia/Kolkata', dateDisplay: 'BS' });
    assert.equal(usd.status, 200);
    assert.equal(usd.body.data.currency, 'USD');
    assert.equal(usd.body.data.timezone, 'Asia/Kolkata');
    assert.equal(usd.body.data.dateDisplay, 'BS');
    const back = await a.patch('/college/profile', { currency: 'NPR', timezone: 'Asia/Kathmandu', dateDisplay: 'BOTH' });
    assert.equal(back.status, 200);
  });

  it('rejects an empty update', async () => {
    assert.equal((await as('ownerA', 'alpha').patch('/college/profile', {})).status, 400);
  });
});

describe('Custom roles', () => {
  it('an owner creates a custom role', async () => {
    const r = await as('ownerA', 'alpha').post('/tenant/roles', {
      name: 'Registrar',
      description: 'Student records',
      permissions: ['college.view', 'students.view', 'students.create', 'students.update'],
    });
    assert.equal(r.status, 201);
    assert.equal(r.body.data.isSystem, false);
    assert.equal(r.body.data.key, undefined);
    ids.registrarA = r.body.data.id;
  });

  it('names are unique per college (ignoring case) but reusable in another college', async () => {
    const a = as('ownerA', 'alpha');
    assert.equal((await a.post('/tenant/roles', { name: 'registrar', permissions: ['college.view'] })).status, 409);
    assert.equal((await a.post('/tenant/roles', { name: 'TEACHER', permissions: ['college.view'] })).status, 409, 'system role name');
    const b = await as('ownerB', 'beta').post('/tenant/roles', {
      name: 'Registrar',
      permissions: ['college.view', 'students.view'],
    });
    assert.equal(b.status, 201);
    ids.registrarB = b.body.data.id;
  });

  it('validates permissions and fields', async () => {
    const a = as('ownerA', 'alpha');
    const bad = (over) => a.post('/tenant/roles', { name: 'Bad Role', permissions: ['college.view'], ...over });
    assert.equal((await bad({ permissions: ['students.fly'] })).status, 400, 'unknown permission');
    assert.equal((await bad({ permissions: ['colleges.manage'] })).status, 400, 'platform permission');
    assert.equal((await bad({ permissions: [] })).status, 400, 'empty');
    assert.equal((await bad({ permissions: ['students.view', 'students.view'] })).status, 400, 'duplicates');
    assert.equal((await bad({ name: '' })).status, 400, 'no name');
    assert.equal((await bad({ isSystem: true })).status, 400, 'isSystem is not accepted');
    assert.equal((await bad({ collegeId: ids.beta })).status, 400, 'collegeId is not accepted');
  });

  it('College B cannot see, edit or delete a College A role', async () => {
    const b = as('ownerB', 'beta');
    const list = (await b.get('/tenant/roles')).body.data.map((r) => r.id);
    assert.ok(!list.includes(ids.registrarA) && list.includes(ids.registrarB));
    assert.equal((await b.patch(`/tenant/roles/${ids.registrarA}`, { name: 'HACKED' })).status, 404);
    assert.equal((await b.del(`/tenant/roles/${ids.registrarA}`)).status, 404);
    const mine = (await as('ownerA', 'alpha').get('/tenant/roles')).body.data.find((r) => r.id === ids.registrarA);
    assert.equal(mine.name, 'Registrar');
  });

  it('system roles cannot be changed or deleted', async () => {
    const a = as('ownerA', 'alpha');
    for (const key of ['college_owner', 'teacher']) {
      assert.equal((await a.patch(`/tenant/roles/${sysA[key]}`, { name: 'HACKED' })).status, 403);
      assert.equal((await a.del(`/tenant/roles/${sysA[key]}`)).status, 403);
    }
    const owner = (await a.get('/tenant/roles')).body.data.find((r) => r.key === 'college_owner');
    assert.equal(owner.name, 'College Owner');
  });

  it('only roles.manage holders can manage roles, and only within their own permissions', async () => {
    assert.equal((await as('adminA', 'alpha').post('/tenant/roles', { name: 'X', permissions: ['college.view'] })).status, 403);
    assert.equal((await as('teacherA', 'alpha').post('/tenant/roles', { name: 'X', permissions: ['college.view'] })).status, 403);

    const manager = await as('ownerA', 'alpha').post('/tenant/roles', {
      name: 'Role Manager',
      permissions: ['college.view', 'roles.view', 'roles.manage', 'members.view'],
    });
    assert.equal(manager.status, 201);
    await memberships.add(ids.alpha, userIds.managerA, [new Types.ObjectId(manager.body.data.id)]);

    const m = as('managerA', 'alpha');
    assert.equal((await m.post('/tenant/roles', { name: 'Finance Boss', permissions: ['students.create'] })).status, 403, 'not in own permissions');
    const mine = await m.post('/tenant/roles', { name: 'View Roles', permissions: ['roles.view'] });
    assert.equal(mine.status, 201);
    assert.equal((await m.patch(`/tenant/roles/${ids.registrarA}`, { name: 'HACKED' })).status, 403, 'bigger than own');
    assert.equal((await m.del(`/tenant/roles/${ids.registrarA}`)).status, 403, 'bigger than own');
    assert.equal((await m.patch(`/tenant/roles/${mine.body.data.id}`, { permissions: ['roles.view', 'students.view'] })).status, 403);
    const renamed = await m.patch(`/tenant/roles/${mine.body.data.id}`, { name: 'Role Viewer' });
    assert.equal(renamed.status, 200);
    assert.equal((await m.del(`/tenant/roles/${mine.body.data.id}`)).status, 200);
  });

  it('the permission list shows what you can grant', async () => {
    const flat = (r) => r.body.data.flatMap((g) => g.permissions);
    const owner = flat(await as('ownerA', 'alpha').get('/tenant/permissions'));
    assert.equal(owner.find((p) => p.permission === 'students.create').grantable, true);
    assert.equal(owner.some((p) => p.permission === 'colleges.manage'), false);
    ids.allPermissions = owner.map((p) => p.permission);

    const manager = flat(await as('managerA', 'alpha').get('/tenant/permissions'));
    assert.equal(manager.find((p) => p.permission === 'students.create').grantable, false);
    assert.equal(manager.find((p) => p.permission === 'roles.manage').grantable, true);
    assert.equal((await as('teacherA', 'alpha').get('/tenant/permissions')).status, 403);
  });

  it('the repositories cannot cross colleges', async () => {
    assert.equal(await rolesRepo.findById(tenantCtx('beta'), ids.registrarA), null);
    assert.equal(await rolesRepo.deleteById(tenantCtx('beta'), ids.registrarA), false);
    assert.equal(await membersRepo.findById(tenantCtx('beta'), memberIds['teachera@alpha.test']), null);
    assert.ok(await rolesRepo.findById(tenantCtx('alpha'), ids.registrarA), 'record must still exist');
  });
});

describe('Member management', () => {
  const teacherMember = () => memberIds['teachera@alpha.test'];

  it('a teacher cannot change or remove members', async () => {
    const t = as('teacherA', 'alpha');
    assert.equal((await t.patch(`/tenant/members/${memberIds['tempa@alpha.test']}`, { roleIds: [sysA.accountant] })).status, 403);
    assert.equal((await t.del(`/tenant/members/${memberIds['tempa@alpha.test']}`)).status, 403);
  });

  it('an admin can change roles and it takes effect immediately', async () => {
    const a = as('adminA', 'alpha');
    const r = await a.patch(`/tenant/members/${teacherMember()}`, { roleIds: [sysA.accountant] });
    assert.equal(r.status, 200);
    assert.deepEqual(await roleNames('teacherA', 'alpha'), ['Accountant']);
    const me = await as('teacherA', 'alpha').get('/tenant/me');
    assert.ok(me.body.data.permissions.includes('finance.view'));

    assert.equal((await a.patch(`/tenant/members/${teacherMember()}`, { roleIds: [sysA.teacher] })).status, 200);
    assert.deepEqual(await roleNames('teacherA', 'alpha'), ['Teacher']);
  });

  it('you cannot give a role with more permissions than your own', async () => {
    const r = await as('adminA', 'alpha').patch(`/tenant/members/${memberIds['tempa@alpha.test']}`, { roleIds: [sysA.college_owner] });
    assert.equal(r.status, 403);
    assert.deepEqual(await roleNames('tempA', 'alpha'), ['Teacher']);
  });

  it('you cannot change or remove someone with more access than you', async () => {
    const a = as('adminA', 'alpha');
    const owner = memberIds['ownera@alpha.test'];
    assert.equal((await a.patch(`/tenant/members/${owner}`, { roleIds: [sysA.teacher] })).status, 403);
    assert.equal((await a.del(`/tenant/members/${owner}`)).status, 403);
    assert.deepEqual(await roleNames('ownerA', 'alpha'), ['College Owner']);
  });

  it('you cannot change or remove your own membership', async () => {
    const a = as('adminA', 'alpha');
    const own = memberIds['admina@alpha.test'];
    assert.equal((await a.patch(`/tenant/members/${own}`, { roleIds: [sysA.teacher] })).status, 403);
    assert.equal((await a.del(`/tenant/members/${own}`)).status, 403);
    assert.equal((await as('ownerA', 'alpha').patch(`/tenant/members/${memberIds['ownera@alpha.test']}`, { roleIds: [sysA.teacher] })).status, 403);
  });

  it('roles from another college are rejected', async () => {
    const r = await as('ownerA', 'alpha').patch(`/tenant/members/${memberIds['tempa@alpha.test']}`, { roleIds: [sysB.teacher] });
    assert.equal(r.status, 400);
    assert.deepEqual(await roleNames('tempA', 'alpha'), ['Teacher']);
  });

  it('College B cannot see or change College A members', async () => {
    const b = as('ownerB', 'beta');
    assert.equal((await b.patch(`/tenant/members/${teacherMember()}`, { roleIds: [sysB.teacher] })).status, 404);
    assert.equal((await b.del(`/tenant/members/${teacherMember()}`)).status, 404);
    assert.equal((await as('teacherA', 'alpha').get('/tenant/me')).status, 200, 'the member must still be in College A');
    const betaList = (await b.get('/tenant/members?limit=100')).body.data.map((m) => m.email);
    assert.ok(!betaList.includes('teachera@alpha.test'));
  });

  it('validates the request body and the member id', async () => {
    const a = as('ownerA', 'alpha');
    const id = memberIds['tempa@alpha.test'];
    assert.equal((await a.patch(`/tenant/members/${id}`, { roleIds: [] })).status, 400);
    assert.equal((await a.patch(`/tenant/members/${id}`, { roleIds: ['nope'] })).status, 400);
    assert.equal((await a.patch(`/tenant/members/${id}`, { roleIds: [sysA.teacher, sysA.teacher] })).status, 400);
    assert.equal((await a.patch(`/tenant/members/${id}`, { roleIds: [sysA.teacher], collegeId: ids.beta })).status, 400);
    assert.equal((await a.patch('/tenant/members/not-an-id', { roleIds: [sysA.teacher] })).status, 404);
  });

  it('the last owner is protected', async () => {
    const principal = await as('ownerA', 'alpha').post('/tenant/roles', {
      name: 'Principal',
      permissions: ids.allPermissions,
    });
    assert.equal(principal.status, 201, 'an owner may create a role with every permission');
    await memberships.add(ids.alpha, userIds.principalA, [new Types.ObjectId(principal.body.data.id)]);

    const p = as('principalA', 'alpha');
    const owner = memberIds['ownera@alpha.test'];
    assert.equal((await p.patch(`/tenant/members/${owner}`, { roleIds: [sysA.teacher] })).status, 409);
    assert.equal((await p.del(`/tenant/members/${owner}`)).status, 409);
    assert.deepEqual(await roleNames('ownerA', 'alpha'), ['College Owner']);
  });

  it('a role that is in use cannot be deleted', async () => {
    const a = as('adminA', 'alpha');
    const id = memberIds['tempa@alpha.test'];
    assert.equal((await a.patch(`/tenant/members/${id}`, { roleIds: [ids.registrarA] })).status, 200);
    assert.deepEqual(await roleNames('tempA', 'alpha'), ['Registrar']);

    const owner = as('ownerA', 'alpha');
    assert.equal((await owner.del(`/tenant/roles/${ids.registrarA}`)).status, 409);
    assert.equal((await a.patch(`/tenant/members/${id}`, { roleIds: [sysA.teacher] })).status, 200);
    assert.equal((await owner.del(`/tenant/roles/${ids.registrarA}`)).status, 200);
    const list = (await owner.get('/tenant/roles')).body.data.map((r) => r.id);
    assert.ok(!list.includes(ids.registrarA));
  });

  it('removing a member ends their access to that college only', async () => {
    const a = as('adminA', 'alpha');
    assert.equal((await a.del(`/tenant/members/${memberIds['tempb@alpha.test']}`)).status, 200);
    assert.equal((await as('tempB', 'alpha').get('/tenant/me')).status, 403);
    const list = (await as('ownerA', 'alpha').get('/tenant/members?limit=100')).body.data.map((m) => m.email);
    assert.ok(!list.includes('tempb@alpha.test'));
    assert.equal((await as('ownerB', 'beta').get('/tenant/me')).status, 200, 'other colleges are unaffected');
  });
});
});
