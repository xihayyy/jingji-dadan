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

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log('  ok  ' + name);
}

function createApp(seed, beforeApp, url, options) {
  const opts = options || {};
  const dom = new JSDOM(HTML, {
    url: url || 'https://dadan.local/index.html?tab=ledger',
    runScripts: 'outside-only',
    pretendToBeVisual: true
  });
  const w = dom.window;
  const d = w.document;
  w.HTMLElement.prototype.scrollIntoView = function () {};
  if (seed) w.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
  // 有账本种子数据的用例默认以管理员身份运行；游客用例显式传入 { guest: true }。
  if (seed && !opts.guest) {
    w.localStorage.setItem('jingji.auth.v1', JSON.stringify({
      token: 'T'.repeat(43), username: '测试管理员', publicId: 'admin',
      role: 'admin', badge: 'admin', badgeLabel: '管理员'
    }));
    w.localStorage.setItem('jingji.autoUpdate', '0');
  }
  // jsdom 没有 fetch；默认桩保证游客进入商城、已登录同步、心跳等流程不会抛错。
  // 需要特定响应的用例可以在 beforeApp 中重新安装 fetch。
  w.fetch = function (requestUrl) {
    const u = String(requestUrl || '');
    if (u.indexOf('/api/me') === 0) {
      return Promise.resolve(jsonResponse(seed && !opts.guest ? {
        ok: true, unchanged: true, version: 0, username: '测试管理员',
        role: 'admin', badge: 'admin', badgeLabel: '管理员'
      } : { ok: true, version: 0, data: null }));
    }
    if (u === '/api/usage/heartbeat') {
      return Promise.resolve(jsonResponse({ ok: true, usageSeconds: 0 }));
    }
    if (u.indexOf('/api/mall/orders/mine') === 0 || u.indexOf('/api/mall/disputes/mine') === 0) {
      return Promise.resolve(jsonResponse({ ok: true, items: [] }));
    }
    if (u.indexOf('/api/mall/catalog') === 0) {
      return Promise.resolve(jsonResponse({
        ok: true, service: { status: 'open', label: '正常营业', note: '', acceptOrders: true },
        stores: [], items: []
      }));
    }
    return Promise.resolve(jsonResponse({ ok: true }));
  };
  w.eval(LOGIC);
  if (typeof beforeApp === 'function') beforeApp(w);
  w.eval(APP);
  return { dom, w, d };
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

function setInput(w, target, value) {
  const node = typeof target === 'string' ? el(w.document, target) : target;
  node.value = value;
  node.dispatchEvent(new w.Event('input', { bubbles: true }));
}

function setChange(w, target, value) {
  const node = typeof target === 'string' ? el(w.document, target) : target;
  node.value = value;
  node.dispatchEvent(new w.Event('change', { bubbles: true }));
}

function pressCalc(d, keys) {
  keys.forEach((key) => click(d, '#calcKeys [data-key="' + key + '"]'));
}

function stored(w) {
  return JSON.parse(w.localStorage.getItem(STORAGE_KEY));
}

function seedState(custom) {
  const state = L.createDefaultState();
  Object.assign(state, custom || {});
  return state;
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

function waitFor(check, timeout) {
  const limit = Date.now() + (timeout || 1000);
  return new Promise((resolve, reject) => {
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

function jsonResponse(data, status) {
  const text = JSON.stringify(data == null ? {} : data);
  return {
    ok: !status || (status >= 200 && status < 300),
    status: status || 200,
    text: () => Promise.resolve(text)
  };
}

function installFetch(w, handler) {
  const calls = [];
  w.fetch = function (url, init) {
    const method = String((init && init.method) || 'GET').toUpperCase();
    let body = null;
    if (init && init.body) {
      try { body = JSON.parse(init.body); } catch (err) { body = init.body; }
    }
    const call = { url: String(url), method, body };
    calls.push(call);
    const result = handler ? handler(call) : {};
    return Promise.resolve(jsonResponse(result));
  };
  return calls;
}

function mallDeepLinkHandler(username) {
  return function (call) {
    if (call.method === 'GET' && call.url === '/api/mall/catalog') {
      return {
        ok: true,
        service: { status: 'open', label: '正常营业', note: '', acceptOrders: true },
        stores: [],
        items: [{
          id: 7, name: '星耀上分', description: '', priceCents: 5000, unit: '单',
          imagePath: '', orderUrl: '', payUrl: '', qrAvailable: false, active: true,
          trackStock: false, stock: 0, stockStatus: 'unlimited', category: '', storeId: 5
        }]
      };
    }
    if (call.method === 'POST' && call.url === '/api/login') {
      return { ok: true, token: 'T'.repeat(43), username: username || '深链用户' };
    }
    if (call.method === 'GET' && call.url.indexOf('/api/me') === 0) {
      return {
        ok: true, username: username || '深链用户', version: 0,
        updatedAt: '2026-12-14T00:00:00Z', data: null
      };
    }
    if (call.method === 'GET' && call.url === '/api/mall/orders/mine') {
      return { ok: true, items: [], service: { status: 'open', label: '正常营业', note: '', acceptOrders: true } };
    }
    if (call.method === 'GET' && call.url === '/api/mall/disputes/mine') {
      return { ok: true, items: [] };
    }
    if (call.method === 'PUT' && call.url === '/api/data') {
      return { ok: true, version: 1, updatedAt: '2026-12-14T00:00:00Z' };
    }
    return {};
  };
}

async function main() {
  await test('游客默认首页是商城，只显示商城/社区/我的三个底部入口', () => {
    const { dom, d } = createApp(null, (win) => {
      installFetch(win, () => ({}));
    }, 'https://dadan.local/index.html');
    const tabs = Array.from(d.querySelectorAll('.tab-btn')).map((node) => node.getAttribute('data-tab'));
    assert.deepEqual(tabs, ['mall', 'ledger', 'stats', 'community', 'me']);
    const visibleTabs = Array.from(d.querySelectorAll('.tab-btn')).filter((node) => !node.hidden)
      .map((node) => node.getAttribute('data-tab'));
    assert.deepEqual(visibleTabs, ['mall', 'community', 'me']);
    assert.equal(el(d, '[data-tab="ledger"]').hidden, true);
    assert.equal(el(d, '[data-tab="stats"]').hidden, true);
    assert.equal(el(d, '#fabAdd').hidden, true);
    assert.equal(el(d, '.screen.active').getAttribute('data-screen'), 'mall');
    click(d, '[data-tab="ledger"]');
    assert.equal(el(d, '.screen.active').getAttribute('data-screen'), 'mall');
    assert.equal(dom.window.__onBack(), false);
    dom.window.close();
  });

  await test('认证打手登录后可见账单/统计并播放解锁动画，普通用户仍保持隐藏', async () => {
    function setup(badgeLabel, role) {
      return createApp(seedState(), (win) => {
        win.localStorage.removeItem('jingji.auth.v1');
        installFetch(win, (call) => {
          if (call.method === 'POST' && call.url === '/api/login') {
            return { ok: true, token: 'T'.repeat(43), username: '测试用户', role, badge: role === 'admin' ? 'admin' : 'user', badgeLabel };
          }
          if (call.method === 'GET' && call.url.indexOf('/api/me') === 0) {
            return { ok: true, version: 0, data: null, username: '测试用户', role, badge: role === 'admin' ? 'admin' : 'user', badgeLabel };
          }
          if (call.url === '/api/usage/heartbeat') return { ok: true, usageSeconds: 0 };
          return { ok: true };
        });
      });
    }
    const first = setup('认证打手', 'user');
    click(first.d, '[data-tab="me"]');
    setInput(first.w, '#acctUser', '测试用户');
    setInput(first.w, '#acctPass', '123456');
    click(first.d, '[data-action="account-login"]');
    await waitFor(() => !el(first.d, '[data-tab="ledger"]').hidden);
    assert.equal(el(first.d, '[data-tab="stats"]').hidden, false);
    assert.equal(el(first.d, '#accessUnlock').classList.contains('show'), true);
    assert.equal(el(first.d, '#accessUnlock').hidden, false);
    first.dom.window.close();

    const second = setup('普通用户', 'user');
    click(second.d, '[data-tab="me"]');
    setInput(second.w, '#acctUser', '测试用户');
    setInput(second.w, '#acctPass', '123456');
    click(second.d, '[data-action="account-login"]');
    await waitFor(() => !!second.w.localStorage.getItem('jingji.auth.v1'));
    assert.equal(el(second.d, '[data-tab="ledger"]').hidden, true);
    assert.equal(el(second.d, '[data-tab="stats"]').hidden, true);
    assert.equal(el(second.d, '#fabAdd').hidden, true);
    second.dom.window.close();
  });

  await test('初始首页为空，两位接单人默认可用，市场价入口已折叠隐藏', () => {
    const { dom, d, w } = createApp(seedState());
    assert.equal(el(d, '.screen.active').getAttribute('data-screen'), 'ledger');
    assert.match(el(d, '#ledgerContent').textContent, /本月还没有打单记录/);
    assert.equal(d.querySelectorAll('#ledgerContent .filter-chip').length, 3);
    assert.equal(d.querySelector('[data-tab="market"]'), null);
    assert.equal(el(d, '.screen[data-screen="market"]').hidden, true);
    click(d, '[data-tab="me"]');
    assert.equal(d.querySelectorAll('.user-card').length, 2);
    assert.equal(d.querySelectorAll('#meContent .coupon-row').length, 7);
    assert.match(el(d, '#meContent').textContent, /会员无门槛-5/);
    assert.match(el(d, '#meContent').textContent, /代练通 ID 未绑定/);
    click(d, '[data-tab="stats"]');
    assert.match(el(d, '#statsContent').textContent, /本月还没有可统计的收入/);
    assert.equal(d.querySelectorAll('.compare-row').length, 2);
    dom.window.close();
  });

  await test('记一笔：选人、市场价、+-计算、渠道自动手续费、优惠券和保存', () => {
    const { dom, d, w } = createApp(seedState({ coupons: [] }));
    click(d, '#fabAdd');
    assert.ok(el(d, '#recordOverlay').classList.contains('open'));
    click(d, '#recUsers [data-user-id="u2"]');
    click(d, '#recProjectBtn');
    assert.ok(el(d, '#marketPickerOverlay').classList.contains('open'));
    click(d, '#marketPickerBody [data-pick-price="p_std2_4"]');
    assert.equal(el(d, '#recProjectLabel').textContent, '排位上星 · 星耀');
    assert.match(el(d, '#recRefCard').textContent, /¥1\.5–2 \/星/);
    setInput(w, '#recQty', '5');
    assert.match(el(d, '#recRefCard').textContent, /¥8\.75/);

    click(d, '#recAmountBtn');
    pressCalc(d, ['3', '0', '+', '6']);
    assert.equal(el(d, '#calcResult').textContent, '= ¥36.00');
    pressCalc(d, ['ok']);
    assert.equal(el(d, '#recAmountExpr').textContent, '30+6');
    assert.equal(el(d, '#recAmountResult').textContent, '¥36.00');

    assert.equal(el(d, '#recChannelType').value, '公共频道');
    assert.equal(el(d, '#recFeeAuto').textContent, '¥4.00');
    setChange(w, '#recChannelType', '内部频道');
    assert.equal(el(d, '#recFeeAuto').textContent, '¥1.00');
    setChange(w, '#recChannelType', '公共频道');
    assert.equal(el(d, '#recFeeAuto').textContent, '¥4.00');

    click(d, '#recCouponToggle');
    assert.equal(el(d, '#recCouponBox').hidden, false);
    assert.match(el(d, '#recCouponList').textContent, /还没有优惠券/);
    click(d, '#recCouponList [data-action="open-coupon-picker"]');
    assert.ok(el(d, '#couponPickerOverlay').classList.contains('open'));
    click(d, '#couponPickerBody [data-action="add-coupon"]');
    assert.ok(el(d, '#couponOverlay').classList.contains('open'));
    setInput(w, '#cpName', '平台券');
    click(d, '#cpAmountBtn');
    pressCalc(d, ['5']);
    pressCalc(d, ['ok']);
    assert.equal(el(d, '#cpAmountResult').textContent, '¥5.00');
    click(d, '#cpSave');
    assert.ok(!el(d, '#couponOverlay').classList.contains('open'));
    assert.ok(!el(d, '#couponPickerOverlay').classList.contains('open'));
    assert.ok(el(d, '#recordOverlay').classList.contains('open'));
    assert.match(el(d, '#recCouponList').textContent, /平台券/);
    assert.match(el(d, '#recSummary').textContent, /优惠券抵扣\+¥4\.00/);
    assert.match(el(d, '#recSummary').textContent, /到账收入¥36\.00/);

    setInput(w, '#recNote', '五颗星');
    click(d, '#recordSave');
    assert.equal(el(d, '.screen.active').getAttribute('data-screen'), 'ledger');
    const state = stored(w);
    assert.equal(state.records.length, 1);
    const r = state.records[0];
    assert.equal(r.userId, 'u2');
    assert.equal(r.service, '排位上星');
    assert.equal(r.rank, '星耀');
    assert.equal(r.qty, 5);
    assert.equal(r.amountCents, 3600);
    assert.equal(r.amountExpr, '30+6');
    assert.equal(r.channelType, '公共频道');
    assert.equal(r.feeCents, 400);
    assert.equal(r.couponName, '平台券');
    assert.equal(r.couponAmountCents, 500);
    assert.equal(r.couponDeductionCents, 400);
    assert.equal(r.title, '');
    assert.equal(L.recordNetCents(r), 3600);
    assert.match(el(d, '#ledgerContent').textContent, /排位上星 · 星耀/);
    assert.match(el(d, '#ledgerContent').textContent, /平台券|券 -¥4\.00/);
    dom.window.close();
  });

  await test('优惠券只抵手续费，金额不变且不找零', () => {
    const coupons = [{ id: 'c1', name: '大额券', amountCents: 1000, createdAt: 1 }];
    const { dom, d, w } = createApp(seedState({ coupons }));
    click(d, '#fabAdd');
    click(d, '#recAmountBtn');
    pressCalc(d, ['1', '0', '0']);
    pressCalc(d, ['ok']);
    click(d, '#recCouponToggle');
    click(d, '#recCouponList [data-action="open-coupon-picker"]');
    click(d, '#couponPickerBody [data-choose-coupon="c1"]');
    assert.match(el(d, '#recSummary').textContent, /优惠券抵扣\+¥6\.00/);
    assert.match(el(d, '#recSummary').textContent, /到账收入¥100\.00/);
    click(d, '#recordSave');
    const r = stored(w).records[0];
    assert.equal(r.couponDeductionCents, 600);
    assert.equal(r.amountCents, 10000);
    assert.equal(L.recordNetCents(r), 10000);
    dom.window.close();
  });

  await test('账单按接单人筛选，记录可修改和删除', () => {
    const today = L.todayYmd();
    const state = seedState({
      coupons: [{ id: 'c1', name: '平台券', amountCents: 500, createdAt: 1 }],
      records: [
        seedRecord({ id: 'r1', userId: 'u1', date: today, createdAt: 100, title: '第一单', amountCents: 1000 }),
        seedRecord({
          id: 'r2', userId: 'u2', date: today, createdAt: 200, title: '第二单',
          service: '排位上星', rank: '星耀', qty: 2, amountCents: 2000, feeCents: 200,
          couponId: 'c1', couponName: '平台券', couponAmountCents: 500, couponDeductionCents: 200
        })
      ]
    });
    const { dom, d, w } = createApp(state);
    assert.equal(d.querySelectorAll('#ledgerContent .record-card').length, 2);
    click(d, '#ledgerContent [data-filter-user="u2"]');
    assert.equal(d.querySelectorAll('#ledgerContent .record-card').length, 1);
    assert.match(el(d, '#ledgerContent').textContent, /第二单|排位上星 · 星耀/);
    click(d, '#ledgerContent [data-filter-user=""]');
    assert.equal(d.querySelectorAll('#ledgerContent .record-card').length, 2);

    click(d, '#ledgerContent [data-record-id="r1"]');
    assert.ok(el(d, '#recordOverlay').classList.contains('open'));
    assert.equal(el(d, '#recChannelType').value, '公共频道');
    setInput(w, '#recNote', '改过的备注');
    click(d, '#recAmountBtn');
    pressCalc(d, ['clear', '2', '0', '+', '5']);
    pressCalc(d, ['ok']);
    click(d, '#recordSave');
    let after = stored(w);
    const edited = after.records.find((r) => r.id === 'r1');
    assert.equal(edited.title, '第一单');
    assert.equal(edited.channelType, '公共频道');
    assert.equal(edited.note, '改过的备注');
    assert.equal(edited.amountCents, 2500);
    assert.equal(edited.createdAt, 100);
    assert.ok(edited.updatedAt >= 100);

    click(d, '#ledgerContent [data-record-id="r2"]');
    click(d, '#recordDelete');
    assert.ok(el(d, '#confirmOverlay').classList.contains('open'));
    click(d, '#confirmOk');
    after = stored(w);
    assert.equal(after.records.length, 1);
    assert.ok(!el(d, '#recordOverlay').classList.contains('open'));
    dom.window.close();
  });

  await test('统计按筛选显示，月份切换后为空', () => {
    const today = L.todayYmd();
    const state = seedState({
      coupons: [{ id: 'c1', name: '平台券', amountCents: 500, createdAt: 1 }],
      records: [
        seedRecord({ id: 'r1', userId: 'u1', date: today, createdAt: 100, amountCents: 10000, feeCents: 1000, couponId: 'c1', couponName: '平台券', couponAmountCents: 500, couponDeductionCents: 500 }),
        seedRecord({ id: 'r2', userId: 'u2', date: today, createdAt: 200, service: '陪练', rank: '娱乐', amountCents: 5000 })
      ]
    });
    const { dom, d } = createApp(state);
    click(d, '[data-tab="stats"]');
    assert.equal(el(d, '.stats-amount').textContent, '¥145.00');
    assert.match(el(d, '#statsContent').textContent, /订单2 笔/);
    assert.match(el(d, '#statsContent').textContent, /¥1,450\.00|¥145\.00/);
    assert.equal(d.querySelectorAll('.fee-item').length, 3);
    assert.ok(d.querySelectorAll('.week-col').length >= 4);
    click(d, '#statsContent [data-filter-user="u1"]');
    assert.equal(el(d, '.stats-amount').textContent, '¥95.00');
    assert.equal(d.querySelectorAll('.compare-row').length, 1);

    click(d, '#statsContent [data-month="-1"]');
    assert.equal(el(d, '.stats-amount').textContent, '¥0.00');
    click(d, '#statsContent [data-month="1"]');
    assert.equal(el(d, '.stats-amount').textContent, '¥95.00');
    click(d, '[data-tab="ledger"]');
    dom.window.close();
  });

  await test('市场价入口已隐藏，记账时才向服务器请求推荐区间', async () => {
    const calls = [];
    const { dom, d, w } = createApp(seedState(), (win) => {
      installFetch(win, (call) => {
        calls.push(call);
        if (call.url === '/api/market/prices') {
          return {
            ok: true,
            version: 1,
            items: [{
              id: 'server_1', service: '服务器项目', rank: '推荐段位',
              unit: '局', minCents: 1200, maxCents: 1800, note: '服务端推荐'
            }]
          };
        }
        return {};
      });
    });
    assert.equal(d.querySelector('[data-tab="market"]'), null);
    assert.equal(el(d, '.screen[data-screen="market"]').hidden, true);
    assert.ok(!calls.some((call) => call.url === '/api/market/prices'));
    click(d, '#fabAdd');
    await waitFor(() => calls.some((call) => call.url === '/api/market/prices'));
    click(d, '#recProjectBtn');
    await waitFor(() => d.querySelector('#marketPickerBody [data-pick-price="server_1"]'));
    assert.equal(d.querySelector('#marketPickerBody [data-action="add-custom-project"]'), null);
    click(d, '#marketPickerBody [data-pick-price="server_1"]');
    assert.equal(el(d, '#recProjectLabel').textContent, '服务器项目 · 推荐段位');
    assert.match(el(d, '#recRefCard').textContent, /¥12–18 \/局/);
    dom.window.close();
  });

  await test('优惠券可添加、编辑、删除，历史记录保留快照', () => {
    const state = seedState({
      coupons: [{ id: 'c1', name: '旧券', amountCents: 500, createdAt: 1 }],
      records: [
        seedRecord({
          id: 'r1', amountCents: 10000, feeCents: 800, amountExpr: '100', feeExpr: '8',
          couponId: 'c1', couponName: '旧券', couponAmountCents: 500, couponDeductionCents: 500
        })
      ]
    });
    const { dom, d, w } = createApp(state);
    click(d, '[data-tab="me"]');
    assert.match(el(d, '#meContent').textContent, /累计已用 1 次/);
    assert.match(el(d, '#meContent .coupon-heading').textContent, /代练通内部优惠券/);
    click(d, '#meContent [data-coupon-edit="c1"]');
    assert.match(el(d, '#couponOverlay .coupon-source-line').textContent, /代练通内部优惠券/);
    setInput(w, '#cpName', '新券');
    click(d, '#cpAmountBtn');
    pressCalc(d, ['clear', '6']);
    pressCalc(d, ['ok']);
    click(d, '#cpSave');
    let saved = stored(w);
    assert.equal(saved.coupons[0].name, '新券');
    assert.equal(saved.coupons[0].amountCents, 600);
    assert.equal(saved.records[0].couponName, '旧券');
    assert.equal(saved.records[0].couponDeductionCents, 500);

    click(d, '#meContent [data-coupon-edit="c1"]');
    click(d, '#cpDelete');
    const confirmText = el(d, '#confirmText').textContent;
    assert.match(confirmText, /已有 1 笔记录使用过它/);
    click(d, '#confirmOk');
    saved = stored(w);
    assert.equal(saved.coupons.length, 0);
    assert.equal(saved.records[0].couponName, '旧券');
    assert.match(el(d, '#meContent').textContent, /还没有优惠券/);

    click(d, '#meContent [data-action="add-coupon"]');
    setInput(w, '#cpName', '新券2');
    click(d, '#cpAmountBtn');
    pressCalc(d, ['3']);
    pressCalc(d, ['ok']);
    click(d, '#cpSave');
    assert.equal(stored(w).coupons.length, 1);
    dom.window.close();
  });

  await test('选择优惠券时按抵扣金额从高到低排列', () => {
    const { dom, d } = createApp(seedState({
      coupons: [
        { id: 'c1', name: '5元券', amountCents: 500, createdAt: 1 },
        { id: 'c2', name: '20元券', amountCents: 2000, createdAt: 2 },
        { id: 'c3', name: '3元券', amountCents: 300, createdAt: 3 },
        { id: 'c4', name: '10元券', amountCents: 1000, createdAt: 4 },
        { id: 'c5', name: '5元券B', amountCents: 500, createdAt: 5 }
      ]
    }));
    click(d, '#fabAdd');
    click(d, '#recCouponToggle');
    click(d, '#recCouponList [data-action="open-coupon-picker"]');
    const names = Array.from(d.querySelectorAll('#couponPickerBody .coupon-pick-item .picker-item-name'))
      .map((item) => item.textContent);
    assert.deepEqual(names, ['20元券', '10元券', '5元券', '5元券B', '3元券']);
    dom.window.close();
  });

  await test('接单人改名并阻止重名', () => {
    const { dom, d, w } = createApp(seedState());
    click(d, '[data-tab="me"]');
    click(d, '#meContent [data-edit-user="u1"]');
    setInput(w, '#userNameInput', '阿凯');
    click(d, '#userSave');
    assert.equal(stored(w).users[0].name, '阿凯');
    assert.match(el(d, '#meContent').textContent, /阿凯/);
    click(d, '[data-tab="ledger"]');
    assert.match(el(d, '#ledgerContent').textContent, /阿凯/);

    click(d, '[data-tab="me"]');
    click(d, '#meContent [data-edit-user="u2"]');
    setInput(w, '#userNameInput', '阿凯');
    click(d, '#userSave');
    assert.match(el(d, '#userError').textContent, /接单人名称不能重复/);
    assert.equal(stored(w).users[1].name, '接单人B');
    dom.window.close();
  });

  await test('备份导出、导入与清空', async () => {
    const { dom, d, w } = createApp(seedState({
      coupons: [{ id: 'c1', name: '平台券', amountCents: 500, createdAt: 1 }],
      records: [seedRecord({ id: 'r1', amountCents: 1200, amountExpr: '12' })]
    }));
    let exported = null;
    w.__native = {
      exportFile: (name, content) => { exported = { name, content }; }
    };
    click(d, '[data-tab="me"]');
    click(d, '#meContent [data-action="export"]');
    assert.ok(exported);
    assert.match(exported.name, /^玉城-备份-\d{8}-\d{4}\.json$/);
    const payload = JSON.parse(exported.content);
    assert.equal(payload.format, 'jingji-dadan-backup');
    assert.equal(payload.records.length, 1);
    assert.ok(payload.profile && typeof payload.profile === 'object');

    const importState = seedState({
      users: [{ id: 'u1', name: '甲' }, { id: 'u2', name: '乙' }],
      coupons: [],
      records: [seedRecord({ id: 'r9', userId: 'u2', amountCents: 8800, amountExpr: '88' })]
    });
    const file = new w.File([JSON.stringify(importState)], 'backup.json', { type: 'application/json' });
    const input = el(d, '#importFile');
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new w.Event('change', { bubbles: true }));
    await waitFor(() => d.querySelector('#confirmOverlay').classList.contains('open'));
    assert.match(el(d, '#confirmText').textContent, /1 条记录/);
    click(d, '#confirmOk');
    const imported = stored(w);
    assert.equal(imported.records.length, 1);
    assert.equal(imported.records[0].amountCents, 8800);
    assert.equal(imported.users[1].name, '乙');

    click(d, '#meContent [data-action="clear-records"]');
    click(d, '#confirmOk');
    let after = stored(w);
    assert.equal(after.records.length, 0);
    assert.equal(after.users[0].name, '甲');
    click(d, '#meContent [data-action="reset-all"]');
    click(d, '#confirmOk');
    after = stored(w);
    assert.equal(after.users[0].name, '接单人A');
    assert.equal(after.prices.length, 14);
    assert.equal(after.coupons.length, 7);
    assert.equal(after.records.length, 0);
    dom.window.close();
  });

  await test('表单校验与放弃修改确认', () => {
    const { dom, d, w } = createApp(seedState());
    click(d, '#fabAdd');
    click(d, '#recProjectBtn');
    click(d, '#marketPickerBody [data-pick-price="p_std2_14"]');
    click(d, '#recAmountBtn');
    pressCalc(d, ['1']);
    pressCalc(d, ['ok']);
    assert.equal(el(d, '#recFeeAuto').textContent, '¥5.00');
    click(d, '#recordSave');
    assert.ok(el(d, '#recordOverlay').classList.contains('open'));
    assert.match(el(d, '#recError').textContent, /手续费不能高于订单总金额/);

    click(d, '#recAmountBtn');
    pressCalc(d, ['clear', '5', '0']);
    pressCalc(d, ['ok']);
    setInput(w, '#recQty', '1.5');
    click(d, '#recordSave');
    assert.match(el(d, '#recError').textContent, /数量需要是/);
    setInput(w, '#recQty', '2');

    click(d, '[data-close="record"]');
    assert.ok(el(d, '#confirmOverlay').classList.contains('open'));
    click(d, '#confirmCancel');
    assert.ok(el(d, '#recordOverlay').classList.contains('open'));
    click(d, '#recordSave');
    assert.equal(stored(w).records.length, 1);
    assert.equal(stored(w).records[0].qty, 2);
    assert.equal(stored(w).records[0].amountCents, 5000);
    dom.window.close();
  });

  await test('返回键先关闭弹层，再回到商城首页', () => {
    const { dom, d } = createApp(seedState(), (win) => {
      installFetch(win, () => ({}));
    });
    click(d, '#fabAdd');
    click(d, '#recAmountBtn');
    assert.equal(dom.window.__onBack(), true);
    assert.ok(!el(d, '#calcOverlay').classList.contains('open'));
    assert.ok(el(d, '#recordOverlay').classList.contains('open'));
    assert.equal(dom.window.__onBack(), true);
    assert.ok(!el(d, '#recordOverlay').classList.contains('open'));
    click(d, '[data-tab="stats"]');
    assert.equal(dom.window.__onBack(), true);
    assert.equal(el(d, '.screen.active').getAttribute('data-screen'), 'mall');
    assert.equal(dom.window.__onBack(), false);
    dom.window.close();
  });

  await test('记账页项目统一来自服务器推荐，仍可新增接单人并默认公共频道', () => {
    const today = L.todayYmd();
    const state = seedState({
      records: [
        seedRecord({ id: 'old1', userId: 'u1', date: today, title: '老客户', amountCents: 1000, amountExpr: '10' })
      ]
    });
    const { dom, d, w } = createApp(state);
    click(d, '#fabAdd');
    assert.equal(el(d, '#recVoidCard').hidden, true);

    click(d, '#recProjectBtn');
    assert.ok(el(d, '#marketPickerOverlay').classList.contains('open'));
    assert.equal(d.querySelector('#marketPickerBody [data-action="add-custom-project"]'), null);
    click(d, '#marketPickerOverlay [data-close="marketPicker"]');
    assert.ok(!el(d, '#marketPickerOverlay').classList.contains('open'));

    click(d, '#recordOverlay [data-action="add-user"]');
    assert.ok(el(d, '#userOverlay').classList.contains('open'));
    setInput(w, '#userNameInput', '新人');
    click(d, '#userSave');
    assert.ok(!el(d, '#userOverlay').classList.contains('open'));
    assert.ok(el(d, '#recordOverlay').classList.contains('open'));
    assert.equal(stored(w).users.length, 3);
    const newUser = stored(w).users[2];
    assert.equal(newUser.name, '新人');
    assert.match(el(d, '#recUsers .user-option.active').textContent, /新人/);

    assert.equal(el(d, '#recChannelType').value, '公共频道');

    click(d, '#recAmountBtn');
    pressCalc(d, ['8', '8']);
    pressCalc(d, ['ok']);
    click(d, '#recordSave');

    const saved = stored(w);
    assert.equal(saved.records.length, 2);
    assert.equal(saved.prices.length, 14);
    const rec = saved.records.find((r) => r.id !== 'old1');
    assert.equal(rec.userId, newUser.id);
    assert.equal(rec.channelType, '公共频道');
    assert.equal(rec.title, '');
    assert.equal(rec.service, '');
    assert.equal(rec.rank, '');
    assert.equal(rec.unit, '星');
    assert.equal(rec.amountCents, 8800);
    assert.equal(rec.priceRefId, '');
    assert.equal(d.querySelectorAll('#ledgerContent .filter-chip').length, 4);
    assert.ok(d.querySelector('#ledgerContent .record-avatar.u3'));
    dom.window.close();
  });

  await test('统计周报/月报切换与周导航', () => {
    const today = L.todayYmd();
    const thisWeek = L.weekRange(today);
    const prevStart = L.addDaysYmd(thisWeek.start, -7);
    const state = seedState({
      records: [
        seedRecord({ id: 'thisweek', userId: 'u1', date: today, service: '陪练', rank: '娱乐', amountCents: 1000, amountExpr: '10' }),
        seedRecord({ id: 'prevweek', userId: 'u2', date: prevStart, service: '排位上星', rank: '星耀', amountCents: 2000, amountExpr: '20' })
      ]
    });
    const { dom, d } = createApp(state);
    click(d, '[data-tab="stats"]');
    assert.equal(d.querySelector('#statsContent .report-switch button.active').getAttribute('data-report-mode'), 'month');
    assert.ok(d.querySelectorAll('#statsContent .week-col').length >= 4);

    click(d, '#statsContent [data-report-mode="week"]');
    assert.equal(d.querySelector('#statsContent .report-switch button.active').getAttribute('data-report-mode'), 'week');
    assert.equal(d.querySelectorAll('#statsContent .week-col').length, 7);
    assert.equal(el(d, '.stats-amount').textContent, '¥10.00');
    assert.equal(el(d, '#statsContent .month-label').textContent, L.weekLabel(today));

    click(d, '#statsContent [data-week="-1"]');
    assert.equal(el(d, '.stats-amount').textContent, '¥20.00');
    click(d, '#statsContent [data-week="1"]');
    assert.equal(el(d, '.stats-amount').textContent, '¥10.00');

    click(d, '#statsContent [data-report-mode="month"]');
    assert.equal(d.querySelector('#statsContent .report-switch button.active').getAttribute('data-report-mode'), 'month');
    assert.notEqual(d.querySelectorAll('#statsContent .week-col').length, 7);
    dom.window.close();
  });

  await test('查询页按关键词、日期和接单人筛选，并可打开订单', () => {
    const today = L.todayYmd();
    const state = seedState({
      records: [
        seedRecord({ id: 'r1', userId: 'u1', date: today, title: '微信老板', service: '排位上星', rank: '星耀', amountCents: 1000, amountExpr: '10' }),
        seedRecord({ id: 'r2', userId: 'u2', date: '2020-01-15', title: 'QQ客户', service: '陪练', rank: '娱乐', note: '夜间', amountCents: 2000, amountExpr: '20' }),
        seedRecord({ id: 'r3', userId: 'u1', date: today, title: '微信老板', service: '排位上星', rank: '星耀', amountCents: 9000, amountExpr: '90', voided: true })
      ]
    });
    const { dom, d, w } = createApp(state);
    click(d, '#ledgerContent [data-action="open-query"]');
    assert.ok(el(d, '#queryOverlay').classList.contains('open'));
    assert.match(el(d, '#querySummary').textContent, /3 笔/);
    assert.match(el(d, '#querySummary').textContent, /¥30\.00/);
    assert.equal(d.querySelectorAll('#queryResults .record-card').length, 3);
    assert.equal(d.querySelectorAll('#queryResults .record-card.voided').length, 1);

    setInput(w, '#queryKeyword', '微信老板');
    assert.equal(d.querySelectorAll('#queryResults .record-card').length, 2);
    assert.match(el(d, '#querySummary').textContent, /¥10\.00/);
    assert.equal(d.querySelectorAll('#queryResults .record-card.voided').length, 1);

    click(d, '#queryReset');
    setChange(w, '#queryStart', '2020-01-01');
    setChange(w, '#queryEnd', '2020-01-31');
    assert.equal(d.querySelectorAll('#queryResults .record-card').length, 1);
    assert.match(el(d, '#queryResults').textContent, /QQ客户/);

    click(d, '#queryReset');
    click(d, '#queryUsers [data-query-user="u1"]');
    assert.equal(d.querySelectorAll('#queryResults .record-card').length, 2);
    assert.match(el(d, '#querySummary').textContent, /¥10\.00/);

    setChange(w, '#queryStart', '2020-02-01');
    setChange(w, '#queryEnd', '2020-01-01');
    assert.match(el(d, '#querySummary').textContent, /开始日期不能晚于结束日期/);

    click(d, '#queryReset');
    click(d, '#queryResults [data-record-id="r1"]');
    assert.ok(el(d, '#recordOverlay').classList.contains('open'));
    assert.ok(el(d, '#queryOverlay').classList.contains('open'));
    assert.equal(dom.window.__onBack(), true);
    assert.ok(!el(d, '#recordOverlay').classList.contains('open'));
    assert.ok(el(d, '#queryOverlay').classList.contains('open'));
    assert.equal(dom.window.__onBack(), true);
    assert.ok(!el(d, '#queryOverlay').classList.contains('open'));
    dom.window.close();
  });

  await test('作废订单红叉显示、排除统计并可恢复，删除仍可用', () => {
    const today = L.todayYmd();
    const state = seedState({
      coupons: [{ id: 'c1', name: '平台券', amountCents: 1000, createdAt: 1 }],
      records: [
        seedRecord({
          id: 'r1', userId: 'u1', date: today, title: '正常单',
          amountCents: 1000, amountExpr: '10', feeCents: 100, feeExpr: '1',
          couponId: 'c1', couponName: '平台券', couponAmountCents: 1000, couponDeductionCents: 100
        }),
        seedRecord({
          id: 'r2', userId: 'u2', date: today, title: '误记单',
          amountCents: 2000, amountExpr: '20', feeCents: 200, feeExpr: '2',
          couponId: 'c1', couponName: '平台券', couponAmountCents: 1000, couponDeductionCents: 200
        })
      ]
    });
    const { dom, d, w } = createApp(state);

    click(d, '#ledgerContent [data-record-id="r2"]');
    assert.equal(el(d, '#recVoidCard').hidden, false);
    assert.equal(el(d, '#recVoided').checked, false);
    click(d, '#recVoided');
    assert.match(el(d, '#recSummary').textContent, /已标记作废/);
    click(d, '#recordSave');
    let saved = stored(w);
    assert.equal(saved.records.find((r) => r.id === 'r2').voided, true);
    assert.equal(d.querySelectorAll('#ledgerContent .record-card.voided').length, 1);
    assert.match(el(d, '#ledgerContent').textContent, /已作废/);
    assert.equal(el(d, '.hero-amount').textContent, '¥10.00');

    click(d, '[data-tab="stats"]');
    assert.equal(el(d, '.stats-amount').textContent, '¥10.00');
    click(d, '[data-tab="me"]');
    assert.match(el(d, '#meContent').textContent, /累计已用 1 次/);

    click(d, '[data-tab="ledger"]');
    click(d, '#ledgerContent [data-record-id="r2"]');
    assert.equal(el(d, '#recVoided').checked, true);
    click(d, '#recVoided');
    click(d, '#recordSave');
    saved = stored(w).records;
    assert.equal(saved.find((r) => r.id === 'r2').voided, false);
    assert.equal(d.querySelectorAll('#ledgerContent .record-card.voided').length, 0);
    assert.equal(el(d, '.hero-amount').textContent, '¥30.00');
    click(d, '[data-tab="stats"]');
    assert.equal(el(d, '.stats-amount').textContent, '¥30.00');
    click(d, '[data-tab="me"]');
    assert.match(el(d, '#meContent').textContent, /累计已用 2 次/);

    click(d, '[data-tab="ledger"]');
    click(d, '#fabAdd');
    assert.equal(el(d, '#recVoidCard').hidden, true);
    click(d, '#recordOverlay [data-close="record"]');
    assert.ok(!el(d, '#recordOverlay').classList.contains('open'));

    click(d, '#ledgerContent [data-record-id="r2"]');
    click(d, '#recVoided');
    click(d, '#recordSave');
    click(d, '#ledgerContent [data-record-id="r2"]');
    click(d, '#recordDelete');
    assert.ok(el(d, '#confirmOverlay').classList.contains('open'));
    click(d, '#confirmOk');
    assert.equal(stored(w).records.length, 1);
    assert.ok(!stored(w).records.some((r) => r.id === 'r2'));
    dom.window.close();
  });

  await test('渠道默认公共频道，接单来源会记住，并用于账单显示和查询筛选', () => {
    const today = L.todayYmd();
    const state = seedState({
      records: [
        seedRecord({ id: 'r1', date: today, title: '旧单', channel: '', amountCents: 1000, amountExpr: '10' }),
        seedRecord({ id: 'r2', date: today, title: '妈妈单', channel: '代练妈妈', channelType: '内部频道', amountCents: 2000, amountExpr: '20' })
      ]
    });
    const { dom, d, w } = createApp(state);
    assert.match(el(d, '#ledgerContent').textContent, /未标注/);
    assert.match(el(d, '#ledgerContent').textContent, /代练妈妈/);
    assert.match(el(d, '#ledgerContent').textContent, /内部频道/);

    click(d, '#fabAdd');
    assert.equal(el(d, '#recChannel').value, '代练通');
    assert.equal(el(d, '#recChannelType').value, '公共频道');
    setChange(w, '#recChannel', '私人单');
    click(d, '#recAmountBtn');
    pressCalc(d, ['1', '0']);
    pressCalc(d, ['ok']);
    click(d, '#recordSave');
    let saved = stored(w).records.find((r) => r.title === '' && r.channel === '私人单');
    assert.ok(saved, '应保存选择的渠道');
    assert.equal(saved.channelType, '公共频道');
    assert.equal(w.localStorage.getItem('jingji.lastChannel'), '私人单');

    click(d, '#fabAdd');
    assert.equal(el(d, '#recChannel').value, '私人单');
    assert.equal(el(d, '#recChannelType').value, '公共频道');
    click(d, '#recordOverlay [data-close="record"]');

    click(d, '[data-action="open-query"]');
    assert.ok(el(d, '#queryOverlay').classList.contains('open'));
    click(d, '#queryChannels [data-query-channel="代练妈妈"]');
    assert.equal(d.querySelectorAll('#queryResults .record-card').length, 1);
    assert.match(el(d, '#queryResults').textContent, /妈妈单/);
    click(d, '#queryChannels [data-query-channel="未标注"]');
    assert.equal(d.querySelectorAll('#queryResults .record-card').length, 1);
    assert.match(el(d, '#queryResults').textContent, /旧单/);
    click(d, '#queryChannels [data-query-channel=""]');
    assert.equal(d.querySelectorAll('#queryResults .record-card').length, 3);
    click(d, '#queryChannelTypes [data-query-channel-type="内部频道"]');
    assert.equal(d.querySelectorAll('#queryResults .record-card').length, 1);
    assert.match(el(d, '#queryResults').textContent, /妈妈单/);
    click(d, '#queryChannelTypes [data-query-channel-type="公共频道"]');
    assert.equal(d.querySelectorAll('#queryResults .record-card').length, 1);
    click(d, '#queryChannelTypes [data-query-channel-type="未标注"]');
    assert.equal(d.querySelectorAll('#queryResults .record-card').length, 1);
    assert.match(el(d, '#queryResults').textContent, /旧单/);
    dom.window.close();
  });

  await test('个人主页可设置昵称、代练通 ID、微信号和渠道邮箱，邮箱必填', () => {
    const { dom, d, w } = createApp(seedState());
    click(d, '[data-tab="me"]');
    assert.match(el(d, '#meContent').textContent, /代练通 ID 未绑定/);
    click(d, '#meContent [data-action="open-profile"]');
    assert.ok(el(d, '#profileOverlay').classList.contains('open'));
    assert.match(el(d, '#profileBody').textContent, /还没有个性签名/);
    click(d, '#profileBody [data-action="edit-profile"]');
    setInput(w, '#profileNickname', '阿凯');
    setInput(w, '#profileDlId', 'DL-998877');
    setInput(w, '#profileBio', '只打算位，不接急单');
    setInput(w, '#profileWechat', 'wx_kai');
    click(d, '#profileBody [data-action="save-profile"]');
    assert.equal(el(d, '#profileError').hidden, false);
    assert.match(el(d, '#profileError').textContent, /至少添加 1 个有效的渠道邮箱/);
    setInput(w, '#profileBody .profile-email-input', 'Kai@Example.com');
    click(d, '#profileBody [data-profile-email-add]');
    assert.equal(d.querySelectorAll('#profileBody .profile-email-input').length, 2);
    const emailInputs = d.querySelectorAll('#profileBody .profile-email-input');
    setInput(w, emailInputs[1], 'Backup@Example.com');
    click(d, '#profileBody [data-profile-email-add]');
    assert.equal(d.querySelectorAll('#profileBody .profile-email-input').length, 3);
    click(d, '#profileBody [data-profile-email-remove="2"]');
    assert.equal(d.querySelectorAll('#profileBody .profile-email-input').length, 2);
    click(d, '#profileBody [data-action="save-profile"]');
    const saved = stored(w).profile;
    assert.equal(saved.nickname, '阿凯');
    assert.equal(saved.dlId, 'DL-998877');
    assert.equal(saved.bio, '只打算位，不接急单');
    assert.equal(saved.wechatId, 'wx_kai');
    assert.deepEqual(saved.emails, ['kai@example.com', 'backup@example.com']);
    assert.equal(d.querySelector('#profileOverlay').classList.contains('open'), true);
    assert.match(el(d, '#profileBody').textContent, /DL-998877/);
    assert.match(el(d, '#profileBody').textContent, /只打算位，不接急单/);
    assert.match(el(d, '#profileBody').textContent, /微信号：wx_kai/);
    assert.match(el(d, '#profileBody').textContent, /渠道邮箱：kai@example.com/);
    assert.match(el(d, '#profileBody').textContent, /渠道邮箱：backup@example.com/);
    assert.match(el(d, '#meContent').textContent, /代练通 ID：DL-998877/);
    click(d, '#profileOverlay [data-close="profile"]');
    assert.equal(d.querySelector('#profileOverlay').classList.contains('open'), false);
    dom.window.close();
  });

  await test('关于页检查更新、显示下载并调用原生桥接', () => {
    const calls = { check: 0, downloads: [], urls: [] };
    const { dom, d, w } = createApp(null, (win) => {
      win.__native = {
        checkUpdate() { calls.check += 1; },
        openUrl(url) { calls.urls.push(url); },
        downloadApk(url, name) { calls.downloads.push([url, name]); }
      };
    });
    click(d, '[data-tab="me"]');
    assert.match(el(d, '#meContent').textContent, /关于与更新/);
    assert.match(el(d, '#meContent').textContent, /v2\.8/);
    assert.match(el(d, '#meContent').textContent, /开源仓库/);

    click(d, '#meContent [data-action="check-update"]');
    assert.ok(calls.check >= 1);
    const release = {
      tag_name: 'v2.9',
      name: 'v2.9',
      body: '- 新增渠道\n- 修复问题',
      assets: [{
        name: 'jingji-dadan-2.9.apk',
        browser_download_url: 'https://github.com/xihayyy/jingji-dadan/releases/download/v2.9/jingji-dadan-2.9.apk'
      }]
    };
    w.__onUpdateResult(JSON.stringify({ ok: true, status: 200, body: JSON.stringify(release) }));
    assert.match(el(d, '#meContent').textContent, /发现新版本 v2\.9/);
    assert.match(el(d, '#meContent').textContent, /新增渠道/);
    assert.match(el(d, '#meContent').textContent, /下载更新/);

    click(d, '#meContent [data-action="download-update"]');
    assert.equal(calls.downloads.length, 1);
    assert.equal(calls.downloads[0][1], 'jingji-dadan-2.9.apk');
    assert.match(el(d, '#meContent').textContent, /重新下载更新/);

    click(d, '#meContent [data-action="open-github"]');
    assert.equal(calls.urls[0], 'https://github.com/xihayyy/jingji-dadan');

    const toggle = el(d, '#autoUpdateToggle');
    assert.equal(toggle.checked, true);
    click(d, toggle);
    assert.equal(w.localStorage.getItem('jingji.autoUpdate'), '0');
    click(d, '#meContent [data-action="check-update"]');
    w.__onUpdateResult(JSON.stringify({ ok: false, error: '检查更新失败，请检查网络后重试' }));
    assert.match(el(d, '#meContent').textContent, /检查更新失败/);
    dom.window.close();
  });

  await test('启动后自动检查新版', async () => {
    let checks = 0;
    const { dom, d, w } = createApp(null, (win) => {
      win.__native = {
        checkUpdate() { checks += 1; }
      };
    });
    await waitFor(() => checks === 1, 2000);
    assert.equal(checks, 1);
    dom.window.close();
  });

  await test('iPhone / iPad 网页版不提示下载安卓 APK，改为引导添加到主屏幕', () => {
    const { dom, d } = createApp(null, (win) => {
      Object.defineProperty(win.navigator, 'userAgent', {
        configurable: true,
        value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
      });
      Object.defineProperty(win.navigator, 'platform', {
        configurable: true,
        value: 'iPhone'
      });
      Object.defineProperty(win.navigator, 'maxTouchPoints', {
        configurable: true,
        value: 5
      });
    });
    click(d, '[data-tab="me"]');
    assert.match(el(d, '#meContent').textContent, /iPhone \/ iPad 使用网页版，无需安装 APK/);
    assert.match(el(d, '#meContent').textContent, /添加到主屏幕/);
    click(d, '#meContent [data-action="check-update"]');
    assert.match(el(d, '#meContent').textContent, /不需要下载安卓 APK/);
    assert.doesNotMatch(el(d, '#meContent').textContent, /下载更新/);
    dom.window.close();
  });

  await test('性能面板支持 60/120/144/165Hz 与性能模式切换', async () => {
    const calls = { rates: [], modes: [] };
    let currentRate = 120;
    let currentMode = 'balanced';
    const { dom, d, w } = createApp(null, (win) => {
      win.__native = {
        getPerformanceState() {
          return JSON.stringify({
            supported: true, rates: [60, 120, 144, 165], current: currentRate, mode: currentMode
          });
        },
        setRefreshRate(rate) {
          calls.rates.push(rate);
          currentRate = rate;
        },
        setPerformanceMode(mode) {
          calls.modes.push(mode);
          currentMode = mode;
        }
      };
    });
    click(d, '[data-tab="me"]');
    const text = el(d, '#meContent').textContent;
    for (const rate of ['60Hz', '120Hz', '144Hz', '165Hz']) {
      assert.match(text, new RegExp(rate));
    }
    assert.equal(el(d, '#meContent [data-refresh-rate="120"]').classList.contains('active'), true);

    click(d, '#meContent [data-refresh-rate="165"]');
    await waitFor(() => calls.rates.length === 1);
    assert.equal(calls.rates[0], 165);
    await waitFor(() => el(d, '#meContent [data-refresh-rate="165"]').classList.contains('active'));

    click(d, '#meContent [data-perf-mode="performance"]');
    await waitFor(() => calls.modes.length === 1);
    assert.equal(calls.modes[0], 'performance');
    await waitFor(() => el(d, '#meContent [data-perf-mode="performance"]').classList.contains('active'));
    assert.match(el(d, '#meContent').textContent, /性能/);
    dom.window.close();
  });

  await test('五个独立模块：商城在第一位且游客下单会跳转登录', async () => {
    const { dom, d } = createApp(null, (win) => {
      installFetch(win, (call) => {
        if (call.method === 'GET' && call.url === '/api/mall/catalog') {
          return {
            ok: true,
            service: { status: 'open', label: '正常营业', note: '', acceptOrders: true },
            items: [{
              id: 1, name: '测试商品', description: '', priceCents: 100, unit: '件',
              imagePath: '/mall-media/product_test.jpg', orderUrl: 'https://pay.example.com/order', payUrl: 'https://pay.example.com/pay', qrAvailable: true, active: true,
              trackStock: false, stock: 0, stockStatus: 'unlimited', category: ''
            }]
          };
        }
        return {};
      });
    });
    const tabs = Array.from(d.querySelectorAll('.tab-btn')).map((node) => node.getAttribute('data-tab'));
    assert.deepEqual(tabs, ['mall', 'ledger', 'stats', 'community', 'me']);
    click(d, '[data-tab="mall"]');
    assert.equal(el(d, '.screen.active').getAttribute('data-screen'), 'mall');
    assert.match(el(d, '#mallContent').textContent, /订单和账本分开管理/);
    assert.match(el(d, '#mallContent').textContent, /登录后才能下单/);
    assert.match(el(d, '#mallContent').textContent, /合作入驻申请/);
    assert.doesNotMatch(el(d, '#ledgerContent').textContent, /预约下单/);
    await waitFor(() => d.querySelector('#mallContent [data-action="mall-order"]'));
    const cardText = el(d, '#mallContent .mall-product-card').textContent;
    assert.match(cardText, /立即下单/);
    assert.doesNotMatch(cardText, /官方下单|复制官方链接|复制付款链接|收款码/);
    assert.equal(el(d, '#mallContent .mall-product-media img').getAttribute('src'),
      'https://jingji-dadan.go.altare.global/mall-media/product_test.jpg');
    click(d, '#mallContent [data-action="mall-order"]');
    assert.equal(el(d, '.screen.active').getAttribute('data-screen'), 'me');
    assert.match(el(d, '#toast').textContent, /请先登录后下单/);
    click(d, '[data-tab="community"]');
    assert.doesNotMatch(el(d, '#communityContent').textContent, /预约下单/);
    assert.match(el(d, 'header').textContent, /玉城/);
    dom.window.close();
  });

  await test('游客可提交合作入驻申请，不写入代练账本', async () => {
    const calls = [];
    const { dom, d, w } = createApp(null, (win) => {
      installFetch(win, (call) => {
        if (call.method === 'POST' && call.url === '/api/mall/applications') {
          calls.push(call);
          return { ok: true, id: 9, createdAt: '2026-12-15T00:00:00Z' };
        }
        return {};
      });
    });
    click(d, '[data-tab="mall"]');
    click(d, '#mallContent [data-action="toggle-mall-apply"]');
    assert.ok(el(d, '#mallApplyName'));
    setInput(w, '#mallApplyName', '阿凯工作室');
    setInput(w, '#mallApplyContact', 'wx-kai-2026');
    setChange(w, '#mallApplyKind', '工作室合作');
    setInput(w, '#mallApplyNote', '可以长期供货');
    click(d, '#mallContent [data-action="submit-mall-apply"]');
    await waitFor(() => /合作入驻申请已提交/.test(el(d, '#mallContent').textContent));
    assert.equal(calls.length, 1);
    assert.equal(calls[0].body.name, '阿凯工作室');
    assert.equal(calls[0].body.contact, 'wx-kai-2026');
    assert.equal(calls[0].body.kind, '工作室合作');
    assert.equal(calls[0].body.note, '可以长期供货');
    const saved = stored(w);
    assert.equal(saved ? saved.records.length : 0, 0);
    dom.window.close();
  });

  await test('在线客服展示统一人工客服联系方式，转人工后仍只有一个入口', async () => {
    const contact = {
      expedite: '人工客服：请扫码添加企业微信并发送订单号',
      humanContact: '人工客服：请扫码添加企业微信并发送订单号',
      humanOnline: true,
      level2: '',
      level2Online: false,
      qrPath: '/support-contact-qr.png'
    };
    const { dom, d, w } = createApp(null, (win) => {
      installFetch(win, (call) => {
        if (call.url.startsWith('/api/support/thread')) {
          return {
            ok: true, threadId: 0, status: 'ai', statusLabel: 'AI 客服',
            aiEnabled: true, messages: [], contact
          };
        }
        if (call.method === 'POST' && call.url === '/api/support/human') {
          return {
            ok: true, threadId: 7, status: 'waiting', statusLabel: '等待人工客服',
            aiEnabled: true, messages: [{
              id: 1, role: 'system', content: '已收到人工客服请求，正在等待人工客服接入。', createdAt: '2026-12-15T00:00:00Z'
            }],
            contact
          };
        }
        return {};
      });
    });
    click(d, '[data-tab="me"]');
    click(d, '[data-action="open-support"]');
    await waitFor(() => /人工客服/.test(el(d, '#supportContactBox').textContent));
    assert.match(el(d, '#supportContactBox').textContent, /扫码|企业微信/);
    assert.doesNotMatch(el(d, '#supportContactBox').textContent, /二级/);
    assert.equal(d.querySelectorAll('#supportContactBox .support-contact-card').length, 1);
    const qr = el(d, '#supportContactBox .support-contact-qr');
    assert.match(qr.getAttribute('src'),
      /^https:\/\/jingji-dadan\.go\.altare\.global\/support-contact-qr\.png/);

    click(d, '[data-action="support-human"]');
    await waitFor(() => /等待人工客服/.test(el(d, '#supportStatusBox').textContent));
    assert.equal(d.querySelectorAll('#supportContactBox .support-contact-card').length, 1);
    assert.match(el(d, '#supportContactBox').textContent, /人工客服/);
    assert.doesNotMatch(el(d, '#supportContactBox').textContent, /二级/);
    dom.window.close();
  });

  await test('游客体验期结束后仍不能进入记账或统计，只保留三个入口', () => {
    const { dom, d, w } = createApp(null, (win) => {
      win.localStorage.setItem('jingji.guest.firstUse.v1', String(Date.now() - 10 * 24 * 60 * 60 * 1000));
    });
    assert.equal(el(d, '[data-tab="ledger"]').hidden, true);
    assert.equal(el(d, '[data-tab="stats"]').hidden, true);
    assert.equal(el(d, '#fabAdd').hidden, true);
    assert.equal(el(d, '.screen.active').getAttribute('data-screen'), 'mall');
    dom.window.close();
  });

  await test('游客使用超过 24 小时会提示下载安卓 APK', async () => {
    const { dom, d, w } = createApp(null, (win) => {
      win.localStorage.setItem('jingji.guest.firstUse.v1', String(Date.now() - 25 * 60 * 60 * 1000));
    });
    await waitFor(() => el(d, '#confirmOverlay').classList.contains('open'), 4000);
    assert.equal(el(d, '#confirmTitle').textContent, '下载安卓 APK？');
    assert.match(el(d, '#confirmText').textContent, /超过 24 小时/);
    assert.equal(el(d, '#confirmOk').textContent, '下载 APK');
    click(d, '#confirmCancel');
    assert.equal(el(d, '#confirmOverlay').classList.contains('open'), false);
    assert.ok(w.localStorage.getItem('jingji.guest.apkPrompt.v1'));
    dom.window.close();
  });

  await test('已登录用户发帖会携带完整标题和正文', async () => {
    let posts = [];
    const calls = [];
    const { dom, d, w } = createApp(null, (win) => {
      win.localStorage.setItem('jingji.auth.v1', JSON.stringify({
        token: 'test-token-0123456789abcdef0123456789',
        username: 'tester',
        role: 'user',
        badge: 'gold',
        badgeLabel: '黄金打手',
        vipUntil: '',
        vipActive: false,
        unreadMessages: 0
      }));
      installFetch(win, (call) => {
        calls.push(call);
        if (call.url.startsWith('/api/me')) return { version: 0, unchanged: true };
        if (call.url.startsWith('/api/community/posts')) {
          if (call.method === 'POST') {
            posts = [{
              id: 1,
              title: call.body.title,
              content: call.body.content,
              author: { username: 'tester', badge: 'gold', badgeLabel: '黄金打手' },
              replyCount: 0,
              createdAt: '2026-12-15T00:00:00Z'
            }];
            return { ok: true, id: 1 };
          }
          return { posts };
        }
        return {};
      });
    });
    click(d, '[data-tab="community"]');
    await waitFor(() => !/正在加载/.test(el(d, '#communityContent').textContent));
    click(d, '#btnNewPost');
    setInput(w, '#communityTitle', '发帖测试');
    setInput(w, '#communityPostContent', '这是一条完整的社区正文');
    click(d, '#communityContent [data-action="create-post"]');
    await waitFor(() => /发帖测试/.test(el(d, '#communityContent').textContent));
    const posted = calls.find((call) => call.method === 'POST' && call.url === '/api/community/posts');
    assert.ok(posted);
    assert.equal(posted.body.title, '发帖测试');
    assert.equal(posted.body.content, '这是一条完整的社区正文');
    assert.doesNotMatch(el(d, '#communityContent').textContent, /正在加载/);
    dom.window.close();
  });

  await test('反馈弹层提交后保存工单并显示成功提示', async () => {
    const calls = [];
    const { dom, d, w } = createApp(null, (win) => {
      installFetch(win, (call) => {
        calls.push(call);
        if (call.method === 'POST' && call.url === '/api/feedback') {
          return { ticket: 'ticket-0123456789abcdef' };
        }
        if (call.method === 'POST' && call.url === '/api/feedback/list') {
          return { items: [], retentionHours: 168 };
        }
        return {};
      });
    });
    click(d, '[data-tab="me"]');
    click(d, '#meContent [data-action="open-feedback"]');
    assert.equal(el(d, '#feedbackOverlay').classList.contains('open'), true);
    setInput(w, '#feedbackContent', '申请一个合作入驻入口');
    click(d, '#feedbackBody [data-action="submit-feedback"]');
    await waitFor(() => /反馈已提交/.test(el(d, '#feedbackBody').textContent));
    const posted = calls.find((call) => call.method === 'POST' && call.url === '/api/feedback');
    assert.ok(posted);
    assert.equal(posted.body.category, '功能建议');
    assert.equal(posted.body.content, '申请一个合作入驻入口');
    assert.equal(posted.body.appVersion, '2.8');
    assert.ok(String(posted.body.deviceId || '').length >= 8);
    assert.match(w.localStorage.getItem('jingji.feedback.tickets.v1') || '', /ticket-0123456789abcdef/);
    dom.window.close();
  });

  await test('游客使用 6-12 位数字 ID，运行异常会上报到风险预警接口', async () => {
    const calls = [];
    const { dom, d, w } = createApp(null, (win) => {
      win.localStorage.setItem('jingji.guest.id.v1', '12345678');
      installFetch(win, (call) => {
        calls.push(call);
        if (call.url === '/api/guest/id') return { ok: true, publicId: '12345678' };
        if (call.url === '/api/risk/events') return { ok: true };
        if (call.url.startsWith('/api/announcements')) return { items: [] };
        if (call.url === '/api/version') return { version: '1.9.0', versionCode: 13 };
        if (call.url === '/api/mall/catalog') return { stores: [], items: [] };
        return {};
      });
    }, 'https://dadan.local/index.html');
    await waitFor(() => /游客ID：12345678/.test(el(d, '#mallContent').textContent));
    click(d, '[data-tab="me"]');
    assert.match(el(d, '#meContent').textContent, /游客ID：12345678/);
    w.dispatchEvent(new w.ErrorEvent('error', {
      message: '测试脚本异常', filename: 'app.js', lineno: 10, colno: 2,
      error: new w.Error('测试脚本异常')
    }));
    await waitFor(() => calls.some((call) => call.url === '/api/risk/events'), 2500);
    const reported = calls.find((call) => call.url === '/api/risk/events');
    assert.ok(reported.body.clientId);
    assert.match(reported.body.events[0].message, /测试脚本异常/);
    assert.equal(reported.body.events[0].appVersion, '2.8');
    dom.window.close();
  });

  await test('管理端商城预览模式不申请新的游客 ID', async () => {
    const calls = [];
    const { dom, d, w } = createApp(null, (win) => {
      installFetch(win, (call) => {
        calls.push(call);
        if (call.url === '/api/guest/id') return { ok: true, publicId: '99887766' };
        if (call.url === '/api/risk/events') return { ok: true };
        if (call.url.startsWith('/api/announcements')) return { items: [] };
        if (call.url === '/api/version') return { version: '2.8', versionCode: 22 };
        if (call.url === '/api/mall/catalog') return { stores: [], items: [] };
        return {};
      });
    }, 'https://dadan.local/?tab=mall&preview=1');
    await waitFor(() => /预览模式/.test(el(d, '#mallContent').textContent));
    assert.equal(calls.some((call) => call.url === '/api/guest/id'), false);
    click(d, '[data-tab="me"]');
    assert.match(el(d, '#meContent').textContent, /预览模式 · 不生成游客ID/);
    dom.window.close();
  });

  await test('商城展示店铺品级和分类，订单可提交付款、确认收货并申请争议补充证据', async () => {
    const orders = [
      {
        id: 101, orderNo: 'DD101', product: '星耀上分', storeId: 5, storeName: '星耀工作室',
        status: 'unpaid', statusLabel: '未付款', quantity: 1, priceCents: 5000, totalCents: 5000,
        contact: 'wx-test', createdAt: '2026-12-15T00:00:00Z'
      },
      {
        id: 102, orderNo: 'DD102', product: '陪练一小时', storeId: 5, storeName: '星耀工作室',
        status: 'shipped', statusLabel: '发货成功', quantity: 1, priceCents: 3000, totalCents: 3000,
        contact: 'wx-test', createdAt: '2026-12-15T00:00:00Z',
        autoCompleteAt: '2026-12-17T00:00:00Z'
      }
    ];
    const disputes = [];
    const supportCalls = [];
    const calls = [];
    const productA = {
      id: 201, name: '星耀上分', storeId: 5, storeName: '星耀工作室',
      category: '排位', priceCents: 5000, unit: '星', description: '稳定上分', stock: 10,
      trackStock: true, active: true
    };
    const productB = {
      id: 202, name: '陪练一小时', storeId: 5, storeName: '星耀工作室',
      category: '陪练', priceCents: 3000, unit: '小时', description: '娱乐陪练', stock: 5,
      trackStock: true, active: true
    };
    const { dom, d, w } = createApp(null, (win) => {
      win.localStorage.setItem('jingji.auth.v1', JSON.stringify({
        token: 'test-token-0123456789abcdef0123456789',
        username: 'tester', publicId: '87654321', role: 'user'
      }));
      installFetch(win, (call) => {
        calls.push(call);
        if (call.url === '/api/version') return { version: '1.9.0', versionCode: 13 };
        if (call.url.startsWith('/api/announcements')) return { items: [] };
        if (call.url.startsWith('/api/me')) {
          return { version: 0, unchanged: true, username: 'tester', publicId: '87654321' };
        }
        if (call.url === '/api/mall/catalog') {
          return {
            stores: [{
              id: 5, name: '星耀工作室', grade: 'official', gradeLabel: '官方自营',
              description: '官方认证店铺', productCount: 2,
              categories: [{ name: '排位', count: 1 }, { name: '陪练', count: 1 }],
              products: [productA, productB]
            }],
            items: [productA, productB]
          };
        }
        if (call.url === '/api/mall/orders/mine') return { items: orders };
        if (call.url === '/api/mall/disputes/mine') return { items: disputes };
        if (call.method === 'POST' && call.url === '/api/mall/orders/101/payment-submitted') {
          orders[0].status = 'awaiting_ship';
          orders[0].statusLabel = '等待商家发货';
          return { ok: true };
        }
        if (call.method === 'POST' && call.url === '/api/mall/orders/102/receive') {
          orders[1].status = 'completed';
          orders[1].statusLabel = '已完成';
          return { ok: true };
        }
        if (call.method === 'POST' && call.url === '/api/mall/orders/101/disputes') {
          disputes.push({
            id: 7, status: 'open', slaLabel: '预计 1-3 个工作日', reason: call.body.reason,
            detail: call.body.detail, order: { id: 101, product: '星耀上分', orderNo: 'DD101' },
            store: { name: '星耀工作室' }, evidence: []
          });
          return { ok: true };
        }
        if (call.method === 'POST' && call.url === '/api/mall/disputes/7/evidence') {
          disputes[0].evidence.push({
            authorRole: 'user', content: call.body.content, createdAt: '2026-12-15T01:00:00Z'
          });
          return { ok: true };
        }
        if (call.url.indexOf('/api/support/thread') === 0) {
          supportCalls.push(call);
          return { threadId: 3, scope: 'merchant', storeId: 5, status: 'waiting', messages: [] };
        }
        if (call.method === 'POST' && call.url === '/api/support/messages') return { ok: true, threadId: 3, messages: [] };
        return {};
      });
    }, 'https://dadan.local/index.html');
    await waitFor(() => /星耀工作室/.test(el(d, '#mallContent').textContent));
    assert.match(el(d, '#mallContent').textContent, /官方自营/);
    click(d, '#mallContent [data-action="mall-store-open"][data-store-id="5"]');
    assert.match(el(d, '#mallContent').textContent, /排位/);
    assert.match(el(d, '#mallContent').textContent, /陪练/);
    click(d, '#mallContent [data-action="mall-category"][data-category="陪练"]');
    assert.match(el(d, '#mallContent').textContent, /陪练一小时/);
    assert.equal(d.querySelectorAll('.mall-store-products .mall-product-card').length, 1);
    assert.doesNotMatch(el(d, '.mall-store-products').textContent, /星耀上分/);
    await waitFor(() => d.querySelectorAll('.mall-order-row').length === 2);
    const orderStatus = (product) => {
      const row = Array.from(d.querySelectorAll('.mall-order-row'))
        .find((node) => node.textContent.indexOf(product) >= 0);
      return row ? row.querySelector('.mall-order-status').textContent : '';
    };
    assert.match(orderStatus('星耀上分'), /未付款/);
    assert.match(orderStatus('陪练一小时'), /发货成功/);
    assert.match(el(d, '#mallContent').textContent, /48 小时自动收货/);
    click(d, '#mallContent [data-action="mall-payment-submitted"][data-order-id="101"]');
    await waitFor(() => /等待商家发货/.test(orderStatus('星耀上分')));
    assert.ok(calls.some((call) => call.method === 'POST' && call.url === '/api/mall/orders/101/payment-submitted'));
    click(d, '#mallContent [data-action="mall-order-receive"][data-order-id="102"]');
    await waitFor(() => /已完成/.test(orderStatus('陪练一小时')));
    assert.ok(calls.some((call) => call.method === 'POST' && call.url === '/api/mall/orders/102/receive'));

    click(d, '#mallContent [data-action="mall-dispute-open"][data-order-id="101"]');
    assert.equal(el(d, '#disputeOverlay').classList.contains('open'), true);
    setInput(w, '#disputeReason', '商品与描述不符');
    setInput(w, '#disputeDetail', '约定上五颗星，实际只上了三颗星');
    click(d, '#disputeBody [data-action="submit-dispute"]');
    await waitFor(() => /争议已提交/.test(el(d, '#disputeBody').textContent));
    await waitFor(() => d.querySelector('#disputeEvidence-7'));
    setInput(w, '#disputeEvidence-7', '补充聊天记录截图说明');
    click(d, '#disputeBody [data-action="submit-dispute-evidence"][data-dispute-id="7"]');
    await waitFor(() => /补充聊天记录截图说明/.test(el(d, '#disputeBody').textContent));
    const posted = calls.find((call) => call.method === 'POST' && call.url === '/api/mall/orders/101/disputes');
    assert.equal(posted.body.reason, '商品与描述不符');

    click(d, '#disputeOverlay [data-close="dispute"]');
    click(d, '#mallContent [data-action="mall-contact-store"][data-store-id="5"]');
    await waitFor(() => supportCalls.length > 0);
    assert.match(supportCalls[0].url, /scope=merchant/);
    assert.match(supportCalls[0].url, /storeId=5/);
    assert.match(el(d, '#supportTitle').textContent, /联系商家客服/);
    await waitFor(() => /店铺客服/.test(el(d, '#supportBody').textContent));
    assert.equal(d.querySelector('#supportBody [data-action="support-human"]'), null);
    dom.window.close();
  });

  await test('商城首页显示“热销商品”并按实际展示商品数量计数', async () => {
    const products = [
      { id: 301, name: '热销上星', storeId: 6, storeName: '测试店铺', priceCents: 1000, unit: '星', stock: 8, trackStock: true, active: true },
      { id: 302, name: '热销陪练', storeId: 6, storeName: '测试店铺', priceCents: 2000, unit: '小时', stock: 4, trackStock: true, active: true },
      { id: 303, name: '热销万战', storeId: 6, storeName: '测试店铺', priceCents: 3000, unit: '单', stock: 1, trackStock: true, active: true }
    ];
    const { dom, d } = createApp(null, (win) => {
      installFetch(win, (call) => {
        if (call.url === '/api/version') return { version: '2.8', versionCode: 22 };
        if (call.url.startsWith('/api/announcements')) return { items: [] };
        if (call.url === '/api/mall/catalog') {
          return {
            displayLimit: 2,
            stores: [{
              id: 6, name: '测试店铺', grade: 'official', gradeLabel: '官方自营',
              description: '测试', productCount: 3, categories: [], products
            }],
            items: products.slice(0, 2)
          };
        }
        return {};
      });
    }, 'https://dadan.local/index.html');
    await waitFor(() => /热销上星/.test(el(d, '#mallContent').textContent));
    const head = Array.from(d.querySelectorAll('#mallContent .mall-sub-head'))
      .find((node) => /热销商品/.test(node.textContent));
    assert.ok(head);
    assert.match(head.textContent, /热销商品/);
    assert.match(head.textContent, /2 件/);
    assert.doesNotMatch(head.textContent, /全部商品/);
    assert.equal(d.querySelectorAll('#mallContent .mall-product-card').length, 2);
    click(d, '#mallContent [data-action="mall-store-open"][data-store-id="6"]');
    await waitFor(() => d.querySelectorAll('#mallContent .mall-store-products .mall-product-card').length === 3);
    assert.match(el(d, '.mall-store-products').textContent, /热销万战/);
    dom.window.close();
  });

  await test('商城商品卡片可打开完整详情，正式服用户按原因取消未发货订单', async () => {
    const calls = [];
    const longDescription = '第一行：详细说明。\n' + '稳定上分不掉星，'.repeat(30) + '完整说明最后一句';
    const product = {
      id: 301, name: '完整详情测试商品', storeId: 5, storeName: '星耀工作室',
      category: '排位', priceCents: 6600, originalPriceCents: 8800, unit: '单',
      description: longDescription, stock: 6, trackStock: true, active: true,
      reviewAvg: 4.8, reviewCount: 12
    };
    const orders = [
      {
        id: 101, orderNo: 'DD101', product: '未付款测试单', storeId: 5, storeName: '星耀工作室',
        status: 'unpaid', statusLabel: '未付款', quantity: 1, priceCents: 6600, totalCents: 6600,
        contact: 'wx-test', createdAt: '2026-12-15T00:00:00Z'
      },
      {
        id: 102, orderNo: 'DD102', product: '待发货测试单', storeId: 5, storeName: '星耀工作室',
        status: 'awaiting_ship', statusLabel: '等待商家发货', quantity: 1, priceCents: 6600, totalCents: 6600,
        contact: 'wx-test', createdAt: '2026-12-15T00:00:00Z'
      },
      {
        id: 103, orderNo: 'DD103', product: '已发货测试单', storeId: 5, storeName: '星耀工作室',
        status: 'shipped', statusLabel: '发货成功', quantity: 1, priceCents: 6600, totalCents: 6600,
        contact: 'wx-test', createdAt: '2026-12-15T00:00:00Z'
      },
      {
        id: 104, orderNo: 'DD104', product: '已完成测试单', storeId: 5, storeName: '星耀工作室',
        status: 'completed', statusLabel: '已完成', quantity: 1, priceCents: 6600, totalCents: 6600,
        contact: 'wx-test', createdAt: '2026-12-15T00:00:00Z', completedAt: '2026-12-16T00:00:00Z'
      },
      {
        id: 105, orderNo: 'DD105', product: '已取消测试单', storeId: 5, storeName: '星耀工作室',
        status: 'canceled', statusLabel: '已取消', quantity: 1, priceCents: 6600, totalCents: 6600,
        contact: 'wx-test', createdAt: '2026-12-15T00:00:00Z',
        cancelReason: '不想要了', canceledAt: '2026-12-15T01:00:00Z'
      }
    ];
    const { dom, d, w } = createApp(null, (win) => {
      win.localStorage.setItem('jingji.auth.v1', JSON.stringify({
        token: 'test-token-0123456789abcdef0123456789',
        username: 'tester', publicId: '87654321', role: 'user'
      }));
      installFetch(win, (call) => {
        calls.push(call);
        if (call.url === '/api/version') return { version: '2.8', versionCode: 22 };
        if (call.url.startsWith('/api/announcements')) return { items: [] };
        if (call.url.startsWith('/api/me')) {
          return { version: 0, unchanged: true, username: 'tester', publicId: '87654321' };
        }
        if (call.url === '/api/mall/catalog') {
          return {
            stores: [{
              id: 5, name: '星耀工作室', grade: 'official', gradeLabel: '官方自营',
              description: '官方认证店铺', productCount: 1,
              categories: [{ name: '排位', count: 1 }], products: [product]
            }],
            items: [product]
          };
        }
        if (call.url === '/api/mall/orders/mine') return { items: orders };
        if (call.url === '/api/mall/disputes/mine') return { items: [] };
        const cancelMatch = call.url.match(/^\/api\/mall\/orders\/(\d+)\/cancel$/);
        if (call.method === 'POST' && cancelMatch) {
          const target = orders.find((row) => String(row.id) === cancelMatch[1]);
          target.status = 'canceled';
          target.statusLabel = '已取消';
          target.cancelReason = call.body.reason === '其他'
            ? '其他：' + call.body.detail
            : call.body.reason;
          target.canceledAt = '2026-12-15T02:00:00Z';
          return { ok: true, item: Object.assign({}, target) };
        }
        return {};
      });
    }, 'https://dadan.local/index.html');
    await waitFor(() => /完整详情测试商品/.test(el(d, '#mallContent').textContent));

    // 点击整张商品卡片进入详情，展示完整说明而不是截断文案。
    click(d, '.mall-product-card');
    assert.equal(el(d, '#mallProductOverlay').classList.contains('open'), true);
    assert.match(el(d, '#mallProductBody').textContent, /完整说明最后一句/);
    assert.match(el(d, '#mallProductBody').textContent, /4\.8 分 · 12 条评价/);
    click(d, '#mallProductOverlay [data-close="mallProduct"]');
    assert.equal(el(d, '#mallProductOverlay').classList.contains('open'), false);

    click(d, '#mallContent [data-action="mall-product-view"][data-id="301"]');
    assert.equal(el(d, '#mallProductOverlay').classList.contains('open'), true);
    assert.match(el(d, '#mallProductBody').textContent, /库存 6 单/);
    click(d, '#mallProductOverlay [data-close="mallProduct"]');

    // 只有未付款 / 等待商家发货的订单显示取消入口。
    await waitFor(() => d.querySelectorAll('.mall-order-row').length === 5);
    assert.equal(d.querySelectorAll('[data-action="mall-cancel-open"]').length, 2);
    assert.match(el(d, '#mallContent').textContent, /取消原因：不想要了/);

    click(d, '#mallContent [data-action="mall-cancel-open"][data-order-id="101"]');
    assert.equal(el(d, '#mallCancelOverlay').classList.contains('open'), true);
    assert.equal(d.querySelectorAll('#mallCancelBody input[name="mallCancelReason"]').length, 4);
    assert.match(el(d, '#mallCancelBody').textContent, /买错\/多买\/拍错/);
    assert.match(el(d, '#mallCancelBody').textContent, /不想要了/);
    assert.match(el(d, '#mallCancelBody').textContent, /价格有疑问/);
    assert.match(el(d, '#mallCancelBody').textContent, /其他/);

    // 未选择原因或选择“其他”却没有写说明时都不能提交。
    click(d, '#mallCancelBody [data-action="mall-cancel-submit"]');
    assert.match(el(d, '#mallCancelBody').textContent, /请选择取消订单的原因/);
    assert.equal(calls.some((call) => /\/cancel$/.test(call.url)), false);
    const otherRadio = d.querySelector('#mallCancelBody input[name="mallCancelReason"][value="其他"]');
    setChange(w, otherRadio, '其他');
    assert.ok(d.querySelector('#mallCancelDetail'));
    click(d, '#mallCancelBody [data-action="mall-cancel-submit"]');
    assert.match(el(d, '#mallCancelBody').textContent, /请填写具体的取消原因/);
    assert.equal(calls.some((call) => /\/cancel$/.test(call.url)), false);

    setInput(w, '#mallCancelDetail', '时间安排有变化');
    click(d, '#mallCancelBody [data-action="mall-cancel-submit"]');
    await waitFor(() => calls.some((call) => call.url === '/api/mall/orders/101/cancel'));
    const cancel101 = calls.find((call) => call.url === '/api/mall/orders/101/cancel');
    assert.deepEqual(cancel101.body, { reason: '其他', detail: '时间安排有变化' });
    await waitFor(() => !el(d, '#mallCancelOverlay').classList.contains('open'));
    await waitFor(() => /订单已取消/.test(el(d, '#toast').textContent));
    await waitFor(() => /取消原因：其他：时间安排有变化/.test(el(d, '#mallContent').textContent));

    // 已确认收款未发货的订单也能取消，原因直接使用内置选项。
    click(d, '#mallContent [data-action="mall-cancel-open"][data-order-id="102"]');
    const reasonRadio = d.querySelector('#mallCancelBody input[name="mallCancelReason"][value="价格有疑问"]');
    setChange(w, reasonRadio, '价格有疑问');
    click(d, '#mallCancelBody [data-action="mall-cancel-submit"]');
    await waitFor(() => calls.some((call) => call.url === '/api/mall/orders/102/cancel'));
    const cancel102 = calls.find((call) => call.url === '/api/mall/orders/102/cancel');
    assert.deepEqual(cancel102.body, { reason: '价格有疑问', detail: '' });
    await waitFor(() => !el(d, '#mallCancelOverlay').classList.contains('open'));
    await waitFor(() => /取消原因：价格有疑问/.test(el(d, '#mallContent').textContent));
    dom.window.close();
  });

  await test('用户下单成功会请求通知权限、发送本地通知，并在订单状态变化时提醒', async () => {
    const orders = [];
    const nativeCalls = [];
    const product = {
      id: 301, name: '星耀上分', storeId: 5, storeName: '星耀工作室',
      category: '排位', priceCents: 5000, unit: '星', description: '稳定上分', stock: 10,
      trackStock: true, active: true
    };
    const { dom, d, w } = createApp(null, (win) => {
      win.localStorage.setItem('jingji.auth.v1', JSON.stringify({
        token: 'test-token-0123456789abcdef0123456789',
        username: 'tester', publicId: '87654321', role: 'user'
      }));
      win.__native = {
        notifyUser: function (title, body, tag) { nativeCalls.push({ title, body, tag }); },
        requestNotificationPermission: function () { nativeCalls.push({ permission: true }); }
      };
      installFetch(win, (call) => {
        if (call.url === '/api/version') return { version: '1.9.0', versionCode: 13 };
        if (call.url.startsWith('/api/announcements')) return { items: [] };
        if (call.url.startsWith('/api/me')) {
          return { version: 0, unchanged: true, username: 'tester', publicId: '87654321' };
        }
        if (call.url === '/api/mall/catalog') {
          return {
            stores: [{
              id: 5, name: '星耀工作室', grade: 'official', gradeLabel: '官方自营',
              description: '官方认证店铺', productCount: 1,
              categories: [{ name: '排位', count: 1 }], products: [product]
            }],
            items: [product]
          };
        }
        if (call.url === '/api/mall/orders/mine') return { items: orders };
        if (call.url === '/api/mall/disputes/mine') return { items: [] };
        if (call.method === 'POST' && call.url === '/api/mall/orders') {
          const created = {
            id: 301, orderNo: 'DD301', product: '星耀上分', quantity: 1, totalCents: 5000,
            status: 'unpaid', statusLabel: '未付款', contact: call.body.contact,
            createdAt: '2026-12-15T00:00:00Z'
          };
          orders.push(created);
          return Object.assign({ ok: true }, created);
        }
        return {};
      });
    }, 'https://dadan.local/index.html');
    await waitFor(() => /星耀工作室/.test(el(d, '#mallContent').textContent));
    click(d, '#mallContent [data-action="mall-store-open"][data-store-id="5"]');
    await waitFor(() => d.querySelector('#mallContent [data-action="mall-order"][data-id="301"]'));
    click(d, '#mallContent [data-action="mall-order"][data-id="301"]');
    await waitFor(() => d.querySelector('#mallOrderContact'));
    setInput(w, '#mallOrderContact', 'wx-test');
    click(d, '#mallOrderOverlay [data-action="submit-mall-order"]');
    await waitFor(() => nativeCalls.some((entry) => /下单成功/.test(entry.title || '')));
    assert.ok(nativeCalls.some((entry) => entry.permission === true));
    const createdCall = nativeCalls.find((entry) => /下单成功/.test(entry.title || ''));
    assert.match(createdCall.body, /DD301/);
    assert.equal(createdCall.tag, 'order-created-301');

    orders[0].status = 'shipped';
    orders[0].statusLabel = '发货成功';
    click(d, '#mallContent [data-action="refresh-mall-orders"]');
    await waitFor(() => nativeCalls.some((entry) => /订单状态更新/.test(entry.title || '')));
    const statusCall = nativeCalls.find((entry) => /订单状态更新/.test(entry.title || ''));
    assert.match(statusCall.body, /DD301/);
    assert.match(statusCall.body, /商家已发货/);
    dom.window.close();
  });

  await test('人工客服下班时让用户选择转 AI 客服或提交反馈', async () => {
    const calls = [];
    const { dom, d, w } = createApp(null, (win) => {
      win.localStorage.setItem('jingji.guest.id.v1', '87654321');
      installFetch(win, (call) => {
        calls.push(call);
        if (call.url === '/api/version') return { version: '1.9.0', versionCode: 13 };
        if (call.url.startsWith('/api/announcements')) return { items: [] };
        if (call.url === '/api/guest/id') return { ok: true, publicId: '87654321' };
        if (call.url === '/api/mall/catalog') return { stores: [], items: [] };
        if (call.url.indexOf('/api/support/thread') === 0) {
          return { threadId: 1, status: 'ai', messages: [], humanOnline: false };
        }
        if (call.method === 'POST' && call.url === '/api/support/human') {
          return { ok: true, threadId: 1, status: 'ai', messages: [], humanOnline: false, humanAvailable: false };
        }
        if (call.url === '/api/feedback/list') return { items: [], retentionHours: 168 };
        return {};
      });
    });
    click(d, '[data-tab="me"]');
    click(d, '#meContent [data-action="open-support"]');
    await waitFor(() => d.querySelector('#supportBody [data-action="support-human"]'));
    click(d, '#supportBody [data-action="support-human"]');
    await waitFor(() => d.querySelector('#supportOfflineChoice'));
    assert.match(el(d, '#supportOfflineChoice').textContent, /人工客服已下班/);
    assert.ok(d.querySelector('#supportBody [data-action="support-choose-ai"]'));
    assert.ok(d.querySelector('#supportBody [data-action="support-choose-feedback"]'));
    click(d, '#supportBody [data-action="support-choose-ai"]');
    assert.equal(d.querySelector('#supportOfflineChoice'), null);
    assert.match(el(d, '#supportBody').textContent, /AI 客服/);
    dom.window.close();
  });

  await test('站内下单深链：已登录用户自动进入商品下单弹层并显示 0% 手续费', async () => {
    const { dom, d, w } = createApp(seedState(), (win) => {
      win.localStorage.setItem('jingji.auth.v1', JSON.stringify({
        token: 'T'.repeat(43), username: '深链用户', role: 'user',
        badge: 'user', badgeLabel: '普通用户'
      }));
      win.localStorage.setItem('jingji.autoUpdate', '0');
      installFetch(win, mallDeepLinkHandler('深链用户'));
    }, 'https://dadan.local/index.html?tab=mall&product=7&store=5');
    await waitFor(() => d.querySelector('#mallOrderBody') &&
      el(d, '#mallOrderOverlay').classList.contains('open'));
    await waitFor(() => /星耀上分/.test(el(d, '#mallOrderBody').textContent));
    assert.equal(el(d, '.screen.active').getAttribute('data-screen'), 'mall');
    assert.match(el(d, '#mallOrderBody').textContent, /站内下单链接/);
    assert.match(el(d, '#mallOrderBody').textContent, /手续费 0%/);
    assert.match(el(d, '#mallOrderBody').textContent, /支付由商家收款码\/付款链接完成/);
    assert.match(el(d, '#mallOrderBody').textContent, /50\.00|￥50|¥50/);
    dom.window.close();
  });

  await test('站内下单深链：未登录先跳登录，登录成功后继续打开下单弹层', async () => {
    const { dom, d, w } = createApp(seedState(), (win) => {
      win.localStorage.setItem('jingji.autoUpdate', '0');
      installFetch(win, mallDeepLinkHandler('深链用户'));
    }, 'https://dadan.local/index.html?tab=mall&product=7&store=5', { guest: true });
    await waitFor(() => d.querySelector('#acctUser'));
    assert.equal(el(d, '.screen.active').getAttribute('data-screen'), 'me');
    assert.equal(el(d, '#mallOrderOverlay').classList.contains('open'), false);
    setInput(w, '#acctUser', '深链用户');
    setInput(w, '#acctPass', '123456');
    click(d, '[data-action="account-login"]');
    await waitFor(() => el(d, '#mallOrderOverlay').classList.contains('open'));
    await waitFor(() => /星耀上分/.test(el(d, '#mallOrderBody').textContent));
    assert.match(el(d, '#mallOrderBody').textContent, /手续费 0%/);
    assert.match(el(d, '#mallOrderBody').textContent, /下单账号 @深链用户/);
    dom.window.close();
  });

  await test('站内下单深链：商品不存在时提示且不打开下单弹层', async () => {
    const { dom, d, w } = createApp(seedState(), (win) => {
      win.localStorage.setItem('jingji.auth.v1', JSON.stringify({
        token: 'T'.repeat(43), username: '深链用户', role: 'user',
        badge: 'user', badgeLabel: '普通用户'
      }));
      win.localStorage.setItem('jingji.autoUpdate', '0');
      installFetch(win, mallDeepLinkHandler('深链用户'));
    }, 'https://dadan.local/index.html?tab=mall&product=999&store=5');
    await waitFor(() => /下单链接里的商品不存在或已下架/.test(el(d, '#toast').textContent));
    assert.equal(el(d, '#mallOrderOverlay').classList.contains('open'), false);
    assert.equal(el(d, '.screen.active').getAttribute('data-screen'), 'mall');
    dom.window.close();
  });

  await test('“我的”页订单小格子与独立订单 UI 可按状态筛选并返回', async () => {
    const orders = [
      {
        id: 401, orderNo: 'DD401', product: '星耀上分', storeId: 5, storeName: '星耀工作室',
        quantity: 1, priceCents: 5000, totalCents: 5000, status: 'unpaid', statusLabel: '未付款',
        contact: 'wx-demo', createdAt: '2026-12-15T08:00:00Z'
      },
      {
        id: 402, orderNo: 'DD402', product: '陪练上分', storeId: 5, storeName: '星耀工作室',
        quantity: 1, priceCents: 1000, totalCents: 1000, status: 'completed', statusLabel: '已完成',
        contact: 'wx-demo', createdAt: '2026-12-14T08:00:00Z'
      }
    ];
    const { dom, d, w } = createApp(null, (win) => {
      win.localStorage.setItem('jingji.auth.v1', JSON.stringify({
        token: 'T'.repeat(43), username: '订单用户', publicId: '87654321', role: 'user'
      }));
      win.localStorage.setItem('jingji.autoUpdate', '0');
      installFetch(win, (call) => {
        if (call.url === '/api/announcements') return { items: [] };
        if (call.url.startsWith('/api/me')) {
          return { version: 0, unchanged: true, username: '订单用户', publicId: '87654321' };
        }
        if (call.url === '/api/mall/orders/mine') return { items: orders };
        if (call.url === '/api/mall/disputes/mine') return { items: [] };
        if (call.url === '/api/mall/catalog') return { stores: [], items: [] };
        return {};
      });
    }, 'https://dadan.local/index.html');

    click(d, '[data-tab="me"]');
    await waitFor(() => d.querySelector('.order-tile-grid'));
    assert.equal(d.querySelectorAll('.order-tile').length, 4);
    await waitFor(() => el(d, '[data-order-count="all"]').textContent === '2');
    assert.equal(el(d, '[data-order-count="unpaid"]').textContent, '1');
    assert.equal(el(d, '[data-order-count="completed"]').textContent, '1');

    click(d, '[data-action="orders-open"][data-filter="all"]');
    await waitFor(() => el(d, '.screen.active').getAttribute('data-screen') === 'orders');
    assert.equal(d.querySelector('.screen[data-screen="orders"]').hidden, false);
    await waitFor(() => /星耀上分/.test(el(d, '#ordersContent').textContent));
    assert.match(el(d, '#ordersContent').textContent, /陪练上分/);
    assert.match(el(d, '#ordersContent').textContent, /全部订单|我的订单/);

    click(d, '[data-action="orders-filter"][data-filter="unpaid"]');
    await waitFor(() => d.querySelector('[data-action="orders-filter"][data-filter="unpaid"]').classList.contains('active'));
    assert.match(el(d, '#ordersContent').textContent, /星耀上分/);
    assert.doesNotMatch(el(d, '#ordersContent').textContent, /陪练上分/);

    click(d, '[data-action="orders-back"]');
    await waitFor(() => el(d, '.screen.active').getAttribute('data-screen') === 'me');
    assert.equal(d.querySelector('.screen[data-screen="orders"]').hidden, true);
    dom.window.close();
  });

  await test('微信分享元信息覆盖首页、下载页和商城入口，且都带分享封面', async () => {
    ['index.html', 'open.html', 'mall.html'].forEach((name) => {
      const html = fs.readFileSync(path.join(ROOT, 'app', name), 'utf8');
      assert.match(html, /property="og:image" content="https:\/\/jingji-dadan\.go\.altare\.global\/share-cover\.jpg\?v=2\.8"/, name);
      assert.match(html, /property="og:image:type" content="image\/jpeg"/, name);
      assert.match(html, /property="og:image:width" content="300"/, name);
      assert.match(html, /property="og:image:height" content="300"/, name);
      assert.match(html, /property="og:title" content="玉城/, name);
      assert.match(html, /<meta name="description" content="玉城/, name);
    });
    const cover = fs.readFileSync(path.join(ROOT, 'app', 'share-cover.jpg'));
    assert.ok(cover.length <= 32 * 1024, '微信分享缩略图需不超过 32KB');
  });

  await test('正式服长按文字不弹出系统选择菜单，输入框仍可编辑和复制', () => {
    const { dom, w, d } = createApp(null);
    const card = el(d, '#mallContent');
    const context = new w.Event('contextmenu', { bubbles: true, cancelable: true });
    card.dispatchEvent(context);
    assert.equal(context.defaultPrevented, true);
    const select = new w.Event('selectstart', { bubbles: true, cancelable: true });
    card.dispatchEvent(select);
    assert.equal(select.defaultPrevented, true);

    const input = d.createElement('input');
    d.body.appendChild(input);
    const inputContext = new w.Event('contextmenu', { bubbles: true, cancelable: true });
    input.dispatchEvent(inputContext);
    assert.equal(inputContext.defaultPrevented, false);
    const inputSelect = new w.Event('selectstart', { bubbles: true, cancelable: true });
    input.dispatchEvent(inputSelect);
    assert.equal(inputSelect.defaultPrevented, false);

    const image = d.createElement('img');
    d.body.appendChild(image);
    const imageContext = new w.Event('contextmenu', { bubbles: true, cancelable: true });
    image.dispatchEvent(imageContext);
    assert.equal(imageContext.defaultPrevented, false);

    const css = fs.readFileSync(path.join(ROOT, 'app/style.css'), 'utf8');
    assert.match(css, /body \*[\s\S]*?-webkit-user-select:\s*none/);
    assert.match(css, /input,[\s\S]*?-webkit-user-select:\s*text/);
    dom.window.close();
  });

  console.log('\n' + passed + ' DOM tests passed');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
