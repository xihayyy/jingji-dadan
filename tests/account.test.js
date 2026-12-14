const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const L = require('../app/logic.js');

const ROOT = path.resolve(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'app/index.html'), 'utf8')
  .replace(/<script src="[^"]+"><\/script>/g, '');
const LOGIC = fs.readFileSync(path.join(ROOT, 'app/logic.js'), 'utf8');
const APP = fs.readFileSync(path.join(ROOT, 'app/app.js'), 'utf8');
const STORAGE_KEY = 'jingji.dadan.v1';
const AUTH_KEY = 'jingji.auth.v1';

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log('  ok  ' + name);
}

function seedRecord(overrides) {
  return Object.assign({
    id: 'r_' + Math.random().toString(36).slice(2, 8),
    userId: 'u1',
    date: L.todayYmd(),
    createdAt: 100,
    updatedAt: 100,
    title: '',
    channel: '',
    rank: '',
    service: '',
    unit: '星',
    priceRefId: '',
    qty: 1,
    amountCents: 1000,
    amountExpr: '10',
    feeCents: 0,
    feeExpr: '',
    couponId: '',
    couponName: '',
    couponAmountCents: 0,
    couponDeductionCents: 0,
    note: ''
  }, overrides || {});
}

function makeMock(options) {
  const mock = {
    username: options.username || 'tester',
    token: 'T'.repeat(43),
    version: options.version || 0,
    data: options.data || null,
    dlId: options.dlId || 'DL-123456',
    wechatId: options.wechatId != null ? options.wechatId : 'wx_tester',
    emails: options.emails || ['tester@example.com'],
    calls: []
  };
  mock.fetch = function (url, init) {
    init = init || {};
    const method = String(init.method || 'GET').toUpperCase();
    let body = null;
    if (init.body) {
      try { body = JSON.parse(init.body); } catch (err) { body = null; }
    }
    mock.calls.push({ url: url, method: method, body: body });
    const authHeader = (init.headers && (init.headers.Authorization || init.headers['Authorization'])) || '';
    const authed = authHeader === 'Bearer ' + mock.token;
    const respond = function (status, obj) {
      return Promise.resolve({
        ok: status >= 200 && status < 300,
        status: status,
        text: function () { return Promise.resolve(JSON.stringify(obj)); }
      });
    };

    if (method === 'POST' && url === '/api/register') {
      if (!body || !body.email) {
        return respond(400, { error: '请填写有效的邮箱地址' });
      }
      mock.username = body.username;
      mock.registeredEmail = body.email;
      mock.registeredWechat = body.wechatId || '';
      mock.version = 0;
      mock.data = null;
      return respond(200, { ok: true, token: mock.token, username: mock.username });
    }
    if (method === 'POST' && url === '/api/login') {
      return respond(200, { ok: true, token: mock.token, username: mock.username });
    }
    if (method === 'POST' && url === '/api/logout') {
      return respond(200, { ok: true });
    }
    if (method === 'POST' && url === '/api/forgot') {
      const newPassOk = !!(body && typeof body.newPassword === 'string' && body.newPassword.length >= 6);
      if (body && (body.username !== undefined || body.dlId !== undefined)) {
        if (newPassOk && body.username === mock.username && body.dlId === mock.dlId) {
          return respond(200, { ok: true });
        }
        return respond(400, { error: '用户名或代练通ID不匹配，或账号还未绑定代练通ID' });
      }
      const email = String(body && body.email || '').toLowerCase();
      if (newPassOk && body && body.wechatId === mock.wechatId && mock.emails.indexOf(email) >= 0) {
        return respond(200, { ok: true });
      }
      return respond(400, { error: '微信号或邮箱不匹配，或账号还未绑定微信号和渠道邮箱' });
    }
    if (!authed && url.indexOf('/api/') === 0) {
      return respond(401, { error: '登录已过期，请重新登录' });
    }
    if (method === 'GET' && url.indexOf('/api/me') === 0) {
      const parsed = new URL(url, 'https://dadan.local');
      const since = parsed.searchParams.get('since');
      const base = { ok: true, username: mock.username, version: mock.version, updatedAt: '2026-12-14T00:00:00Z' };
      if (since !== null && Number(since) === mock.version) {
        base.unchanged = true;
      } else {
        base.data = mock.data;
      }
      return respond(200, base);
    }
    if (method === 'PUT' && url === '/api/data') {
      mock.data = body.data;
      mock.version += 1;
      return respond(200, { ok: true, version: mock.version, updatedAt: '2026-12-14T00:00:00Z' });
    }
    return respond(404, { error: '接口不存在' });
  };
  return mock;
}

function createApp(seed, mock) {
  const dom = new JSDOM(HTML, {
    url: 'https://dadan.local/index.html',
    runScripts: 'outside-only',
    pretendToBeVisual: true
  });
  const w = dom.window;
  const d = w.document;
  w.HTMLElement.prototype.scrollIntoView = function () {};
  w.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed || L.createDefaultState()));
  w.localStorage.setItem('jingji.autoUpdate', '0');
  w.localStorage.setItem('jingji.lastUpdateCheck', String(Date.now()));
  w.fetch = mock.fetch;
  w.eval(LOGIC);
  w.eval(APP);
  return { dom: dom, w: w, d: d };
}

function el(d, selector) {
  const node = d.querySelector(selector);
  assert.ok(node, '找不到元素: ' + selector);
  return node;
}

function click(d, target) {
  const node = typeof target === 'string' ? el(d, target) : target;
  node.click();
  return node;
}

function setInput(w, selector, value) {
  const node = el(w.document, selector);
  node.value = value;
  node.dispatchEvent(new w.Event('input', { bubbles: true }));
}

function stored(w) {
  return JSON.parse(w.localStorage.getItem(STORAGE_KEY));
}

function waitFor(check, timeout) {
  const limit = Date.now() + (timeout || 1500);
  return new Promise(function (resolve, reject) {
    function tick() {
      try {
        if (check()) return resolve();
      } catch (err) {
        return reject(err);
      }
      if (Date.now() > limit) return reject(new Error('等待超时'));
      setTimeout(tick, 10);
    }
    tick();
  });
}

async function main() {
  await test('未登录时显示账号与同步的登录/注册入口', async () => {
    const mock = makeMock({});
    const { dom, d } = createApp(L.createDefaultState(), mock);
    click(d, '[data-tab="me"]');
    const text = el(d, '#meContent').textContent;
    assert.match(text, /账号与同步/);
    assert.match(text, /注册新账号/);
    assert.ok(el(d, '#acctUser'));
    assert.ok(el(d, '#acctPass'));
    assert.ok(el(d, '#acctEmail'));
    assert.ok(el(d, '#acctWechat'));
    assert.match(el(d, '#meContent').textContent, /v1\.6\.2/);
    assert.equal(d.querySelectorAll('#meContent [data-action="account-login"]').length, 1);
    dom.window.close();
  });

  await test('注册后上传本机数据，之后的修改会自动同步', async () => {
    const local = L.createDefaultState();
    local.records = [seedRecord({ id: 'r_local', amountCents: 1200 })];
    const mock = makeMock({ version: 0, data: null });
    const { dom, d, w } = createApp(local, mock);
    click(d, '[data-tab="me"]');
    setInput(w, '#acctUser', 'newuser');
    setInput(w, '#acctPass', 'secret123');
    setInput(w, '#acctEmail', 'NewUser@Example.com');
    setInput(w, '#acctWechat', 'wx_newuser');
    click(d, '#meContent [data-action="account-register"]');

    await waitFor(function () {
      return mock.calls.filter(function (call) { return call.method === 'PUT'; }).length === 1;
    });
    const auth = JSON.parse(w.localStorage.getItem(AUTH_KEY));
    assert.equal(auth.username, 'newuser');
    assert.equal(auth.token, mock.token);
    const registerCall = mock.calls.filter(function (call) { return call.method === 'POST' && call.url === '/api/register'; })[0];
    assert.ok(registerCall);
    assert.equal(registerCall.body.email, 'newuser@example.com');
    assert.equal(registerCall.body.wechatId, 'wx_newuser');
    assert.deepEqual(stored(w).profile.emails, ['newuser@example.com']);
    assert.equal(stored(w).profile.wechatId, 'wx_newuser');
    const firstPut = mock.calls.filter(function (call) { return call.method === 'PUT'; })[0];
    assert.equal(firstPut.url, '/api/data');
    assert.equal(firstPut.body.data.records[0].id, 'r_local');
    assert.equal(firstPut.body.data.records[0].amountCents, 1200);
    assert.deepEqual(firstPut.body.data.profile.emails, ['newuser@example.com']);
    assert.equal(firstPut.body.data.profile.wechatId, 'wx_newuser');
    assert.equal(mock.version, 1);
    await waitFor(function () {
      return /已同步/.test(el(d, '#syncStatus').textContent);
    });
    assert.match(el(d, '#meContent').textContent, /newuser/);

    // 修改接单人名称：saveState 会带动自动上传
    click(d, '#meContent [data-edit-user="u1"]');
    setInput(w, '#userNameInput', '新名字');
    click(d, '#userSave');
    await waitFor(function () {
      return mock.calls.filter(function (call) { return call.method === 'PUT'; }).length === 2;
    });
    const secondPut = mock.calls.filter(function (call) { return call.method === 'PUT'; })[1];
    assert.equal(secondPut.body.data.users[0].name, '新名字');
    assert.equal(mock.version, 2);
    assert.equal(stored(w).users[0].name, '新名字');
    dom.window.close();
  });

  await test('注册新账号必须填写邮箱', async () => {
    const mock = makeMock({});
    const { dom, d, w } = createApp(L.createDefaultState(), mock);
    click(d, '[data-tab="me"]');
    setInput(w, '#acctUser', 'noemailuser');
    setInput(w, '#acctPass', 'secret123');
    click(d, '#meContent [data-action="account-register"]');
    await waitFor(function () { return !el(d, '#acctError').hidden; });
    assert.match(el(d, '#acctError').textContent, /邮箱/);
    assert.equal(mock.calls.filter(function (call) {
      return call.method === 'POST' && call.url === '/api/register';
    }).length, 0);
    dom.window.close();
  });

  await test('注册失败会显示重复邮箱、微信号和设备上限提示', async () => {
    const mock = makeMock({});
    let registerError = null;
    let lastRegister = null;
    const originalFetch = mock.fetch;
    mock.fetch = function (url, init) {
      if (url === '/api/register' && registerError) {
        lastRegister = JSON.parse(String(init && init.body || '{}'));
        return Promise.resolve({
          ok: false,
          status: 409,
          text: function () { return Promise.resolve(JSON.stringify(registerError)); }
        });
      }
      return originalFetch(url, init);
    };
    const { dom, d, w } = createApp(L.createDefaultState(), mock);
    click(d, '[data-tab="me"]');
    setInput(w, '#acctUser', 'newuser');
    setInput(w, '#acctPass', 'secret123');
    setInput(w, '#acctEmail', 'newuser@example.com');
    setInput(w, '#acctWechat', 'wx_newuser');

    registerError = {
      error: '该邮箱已被注册，请登录；有问题请反馈，我们将在 3 个工作日内处理',
      code: 'email_taken'
    };
    click(d, '#meContent [data-action="account-register"]');
    await waitFor(function () { return /邮箱已被注册/.test(el(d, '#acctError').textContent); });
    assert.ok(String(lastRegister.deviceId || '').length >= 8);
    assert.equal(w.localStorage.getItem(AUTH_KEY), null);
    await waitFor(function () {
      return !el(d, '#meContent [data-action="account-register"]').disabled;
    });

    registerError = {
      error: '该微信号已被注册，请登录；有问题请反馈，我们将在 3 个工作日内处理',
      code: 'wechat_taken'
    };
    click(d, '#meContent [data-action="account-register"]');
    await waitFor(function () { return /微信号已被注册/.test(el(d, '#acctError').textContent); });
    assert.equal(w.localStorage.getItem(AUTH_KEY), null);
    await waitFor(function () {
      return !el(d, '#meContent [data-action="account-register"]').disabled;
    });

    registerError = {
      error: '注册失败：当前设备注册次数已达上限（2 次），请登录已有账号',
      code: 'device_limit',
      deviceRegistrationLimit: 2
    };
    click(d, '#meContent [data-action="account-register"]');
    await waitFor(function () { return /当前设备注册次数已达上限（2 次）/.test(el(d, '#acctError').textContent); });
    assert.equal(w.localStorage.getItem(AUTH_KEY), null);
    dom.window.close();
  });

  await test('登录后使用云端数据，并自动拉取其他设备的更新', async () => {
    const cloud = L.createDefaultState();
    cloud.records = [seedRecord({ id: 'r_cloud', amountCents: 8800 })];
    const mock = makeMock({ username: '云用户', version: 4, data: cloud });
    const { dom, d, w } = createApp(L.createDefaultState(), mock);
    click(d, '[data-tab="me"]');
    setInput(w, '#acctUser', '云用户');
    setInput(w, '#acctPass', 'secret123');
    click(d, '#meContent [data-action="account-login"]');

    await waitFor(function () { return stored(w).records.length === 1; });
    assert.equal(stored(w).records[0].id, 'r_cloud');
    assert.equal(stored(w).records[0].amountCents, 8800);
    assert.equal(JSON.parse(w.localStorage.getItem(AUTH_KEY)).username, '云用户');
    assert.equal(mock.calls.filter(function (call) { return call.method === 'PUT'; }).length, 0);
    assert.equal(d.querySelector('#confirmOverlay').classList.contains('open'), false);

    // 模拟另一台设备保存了一笔新记录，然后回到页面触发一次拉取
    mock.data = JSON.parse(JSON.stringify(mock.data));
    mock.data.records.push(seedRecord({ id: 'r_other_device', amountCents: 5000 }));
    mock.version = 5;
    d.dispatchEvent(new w.Event('visibilitychange'));
    await waitFor(function () { return stored(w).records.length === 2; });
    assert.equal(stored(w).records[1].id, 'r_other_device');
    assert.ok(mock.calls.some(function (call) {
      return call.method === 'GET' && call.url.indexOf('/api/me?since=4') === 0;
    }));
    dom.window.close();
  });

  await test('登录时云端和本机都有数据：取消保留本机并退出，确认则采用云端', async () => {
    const local = L.createDefaultState();
    local.records = [seedRecord({ id: 'r_local_keep', amountCents: 1000 })];
    const cloud = L.createDefaultState();
    cloud.records = [seedRecord({ id: 'r_cloud_win', amountCents: 9900 })];
    const mock = makeMock({ username: '冲突用户', version: 2, data: cloud });
    const { dom, d, w } = createApp(local, mock);
    click(d, '[data-tab="me"]');
    setInput(w, '#acctUser', '冲突用户');
    setInput(w, '#acctPass', 'secret123');
    click(d, '#meContent [data-action="account-login"]');

    await waitFor(function () { return d.querySelector('#confirmOverlay').classList.contains('open'); });
    assert.match(el(d, '#confirmTitle').textContent, /云端已有数据/);
    assert.match(el(d, '#confirmText').textContent, /本机有 1 笔/);

    click(d, '#confirmCancel');
    await waitFor(function () { return w.localStorage.getItem(AUTH_KEY) === null; });
    assert.equal(stored(w).records[0].id, 'r_local_keep');
    assert.equal(mock.calls.filter(function (call) { return call.method === 'PUT'; }).length, 0);
    assert.equal(el(d, '#confirmOverlay').classList.contains('open'), false);
    assert.ok(el(d, '#acctUser'), '取消后应回到登录表单');

    // 再登录一次，这次使用云端数据
    setInput(w, '#acctUser', '冲突用户');
    setInput(w, '#acctPass', 'secret123');
    click(d, '#meContent [data-action="account-login"]');
    await waitFor(function () { return d.querySelector('#confirmOverlay').classList.contains('open'); });
    click(d, '#confirmOk');
    await waitFor(function () { return stored(w).records.length === 1 && stored(w).records[0].id === 'r_cloud_win'; });
    assert.ok(JSON.parse(w.localStorage.getItem(AUTH_KEY)).token);
    assert.equal(mock.calls.filter(function (call) { return call.method === 'PUT'; }).length, 0);
    assert.match(el(d, '#syncStatus').textContent, /已同步/);
    dom.window.close();
  });

  await test('忘记密码：用用户名和代练通 ID 验证后重置', async () => {
    const mock = makeMock({ username: 'forgotuser', dlId: 'DL-998877' });
    const { dom, d, w } = createApp(L.createDefaultState(), mock);
    click(d, '[data-tab="me"]');
    assert.match(el(d, '#meContent').textContent, /忘记密码/);
    click(d, '#meContent [data-action="open-forgot"]');
    assert.ok(el(d, '#forgotOverlay').classList.contains('open'));

    setInput(w, '#forgotUser', 'forgotuser');
    setInput(w, '#forgotDlId', 'DL-WRONG');
    setInput(w, '#forgotPass', 'newpass123');
    setInput(w, '#forgotPass2', 'newpass123');
    click(d, '#forgotSubmit');
    await waitFor(function () { return !el(d, '#forgotError').hidden; });
    assert.match(el(d, '#forgotError').textContent, /不匹配/);
    assert.ok(el(d, '#forgotOverlay').classList.contains('open'));

    setInput(w, '#forgotDlId', 'DL-998877');
    click(d, '#forgotSubmit');
    await waitFor(function () { return !el(d, '#forgotOverlay').classList.contains('open'); });
    const forgotCalls = mock.calls.filter(function (item) { return item.method === 'POST' && item.url === '/api/forgot'; });
    const call = forgotCalls[forgotCalls.length - 1];
    assert.ok(call);
    assert.equal(call.body.username, 'forgotuser');
    assert.equal(call.body.dlId, 'DL-998877');
    assert.equal(call.body.newPassword, 'newpass123');
    assert.equal(el(d, '#acctUser').value, 'forgotuser');
    assert.equal(el(d, '#acctPass').value, '');
    assert.match(el(d, '#toast').textContent, /密码已重置/);
    dom.window.close();
  });

  await test('忘记密码：用微信号和任意一个渠道邮箱验证后重置', async () => {
    const mock = makeMock({
      username: 'forgotuser',
      dlId: 'DL-998877',
      wechatId: 'wx_forgot',
      emails: ['first@example.com', 'forgot@example.com']
    });
    const { dom, d, w } = createApp(L.createDefaultState(), mock);
    click(d, '[data-tab="me"]');
    click(d, '#meContent [data-action="open-forgot"]');
    click(d, '#forgotOverlay [data-forgot-method="wechat"]');
    assert.equal(el(d, '#forgotWechatFields').hidden, false);
    assert.equal(el(d, '#forgotDlFields').hidden, true);
    setInput(w, '#forgotWechat', 'wx_forgot');
    setInput(w, '#forgotEmail', 'wrong@example.com');
    setInput(w, '#forgotPass', 'newpass123');
    setInput(w, '#forgotPass2', 'newpass123');
    click(d, '#forgotSubmit');
    await waitFor(function () { return !el(d, '#forgotError').hidden; });
    assert.match(el(d, '#forgotError').textContent, /不匹配/);
    assert.ok(el(d, '#forgotOverlay').classList.contains('open'));

    setInput(w, '#forgotEmail', 'FORGOT@EXAMPLE.COM');
    click(d, '#forgotSubmit');
    await waitFor(function () { return !el(d, '#forgotOverlay').classList.contains('open'); });
    const forgotCalls = mock.calls.filter(function (item) { return item.method === 'POST' && item.url === '/api/forgot'; });
    const call = forgotCalls[forgotCalls.length - 1];
    assert.ok(call);
    assert.equal(call.body.wechatId, 'wx_forgot');
    assert.equal(call.body.email, 'forgot@example.com');
    assert.equal(call.body.username, undefined);
    assert.equal(call.body.dlId, undefined);
    assert.equal(call.body.newPassword, 'newpass123');
    assert.equal(el(d, '#acctUser').value, '');
    assert.match(el(d, '#toast').textContent, /密码已重置/);
    dom.window.close();
  });

  console.log('\n' + passed + ' account tests passed');
}

main().catch(function (err) {
  console.error(err);
  process.exit(1);
});
