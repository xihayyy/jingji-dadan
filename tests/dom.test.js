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

function createApp(seed, beforeApp) {
  const dom = new JSDOM(HTML, {
    url: 'https://dadan.local/index.html',
    runScripts: 'outside-only',
    pretendToBeVisual: true
  });
  const w = dom.window;
  const d = w.document;
  w.HTMLElement.prototype.scrollIntoView = function () {};
  if (seed) w.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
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

async function main() {
  await test('初始首页为空，市场价和两位接单人默认可用', () => {
    const { dom, d, w } = createApp();
    assert.equal(el(d, '.screen.active').getAttribute('data-screen'), 'ledger');
    assert.match(el(d, '#ledgerContent').textContent, /本月还没有打单记录/);
    assert.equal(d.querySelectorAll('#ledgerContent .filter-chip').length, 3);
    click(d, '[data-tab="market"]');
    assert.equal(d.querySelectorAll('.price-item').length, 17);
    assert.match(el(d, '#marketContent').textContent, /万战/);
    assert.match(el(d, '#marketContent').textContent, /标类/);
    click(d, '[data-tab="me"]');
    assert.equal(d.querySelectorAll('.user-card').length, 2);
    assert.match(el(d, '#meContent').textContent, /还没有优惠券/);
    click(d, '[data-tab="stats"]');
    assert.match(el(d, '#statsContent').textContent, /本月还没有可统计的收入/);
    assert.equal(d.querySelectorAll('.compare-row').length, 2);
    dom.window.close();
  });

  await test('记一笔：选人、市场价、+-计算、渠道自动手续费、优惠券和保存', () => {
    const { dom, d, w } = createApp();
    click(d, '#fabAdd');
    assert.ok(el(d, '#recordOverlay').classList.contains('open'));
    click(d, '#recUsers [data-user-id="u2"]');
    click(d, '#recProjectBtn');
    assert.ok(el(d, '#marketPickerOverlay').classList.contains('open'));
    click(d, '#marketPickerBody [data-pick-price="p_default_4"]');
    assert.equal(el(d, '#recProjectLabel').textContent, '排位上星 · 星耀');
    assert.match(el(d, '#recRefCard').textContent, /¥10–25 \/星/);
    setInput(w, '#recQty', '5');
    assert.match(el(d, '#recRefCard').textContent, /¥87\.50/);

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

  await test('市场价可自定义添加、修改和删除', () => {
    const { dom, d, w } = createApp(seedState());
    click(d, '[data-tab="market"]');
    assert.equal(d.querySelectorAll('.price-item').length, 17);
    click(d, '#btnAddPrice');
    setInput(w, '#pmService', '自定义项目');
    setInput(w, '#pmRank', '自定义段位');
    setInput(w, '#pmUnit', '局');
    setInput(w, '#pmNote', '测试备注');
    click(d, '#pmMinBtn');
    pressCalc(d, ['1', '2']);
    pressCalc(d, ['ok']);
    click(d, '#pmMaxBtn');
    pressCalc(d, ['1', '8']);
    pressCalc(d, ['ok']);
    assert.equal(el(d, '#pmMinResult').textContent, '¥12.00');
    assert.equal(el(d, '#pmMaxResult').textContent, '¥18.00');
    click(d, '#pmSave');
    let state = stored(w);
    assert.equal(state.prices.length, 18);
    const added = state.prices[state.prices.length - 1];
    assert.equal(added.service, '自定义项目');
    assert.equal(added.rank, '自定义段位');
    assert.equal(added.unit, '局');
    assert.equal(added.minCents, 1200);
    assert.equal(added.maxCents, 1800);
    assert.ok(d.querySelector('[data-price-id="' + added.id + '"]'));

    click(d, '#marketContent [data-price-id="' + added.id + '"]');
    setInput(w, '#pmNote', '已改备注');
    click(d, '#pmSave');
    state = stored(w);
    assert.equal(state.prices.find((p) => p.id === added.id).note, '已改备注');

    click(d, '#marketContent [data-price-id="' + added.id + '"]');
    click(d, '#pmDelete');
    click(d, '#confirmOk');
    state = stored(w);
    assert.equal(state.prices.length, 17);
    assert.ok(!state.prices.some((p) => p.id === added.id));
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
    click(d, '#meContent [data-coupon-edit="c1"]');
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
    assert.match(exported.name, /^鲸记打单-备份-\d{8}-\d{4}\.json$/);
    const payload = JSON.parse(exported.content);
    assert.equal(payload.format, 'jingji-dadan-backup');
    assert.equal(payload.records.length, 1);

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
    assert.equal(after.prices.length, 17);
    assert.equal(after.coupons.length, 0);
    assert.equal(after.records.length, 0);
    dom.window.close();
  });

  await test('表单校验与放弃修改确认', () => {
    const { dom, d, w } = createApp(seedState());
    click(d, '#fabAdd');
    click(d, '#recProjectBtn');
    click(d, '#marketPickerBody [data-pick-price="p_default_14"]');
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

  await test('返回键先关闭弹层，再回到账单页', () => {
    const { dom, d } = createApp(seedState());
    click(d, '#fabAdd');
    click(d, '#recAmountBtn');
    assert.equal(dom.window.__onBack(), true);
    assert.ok(!el(d, '#calcOverlay').classList.contains('open'));
    assert.ok(el(d, '#recordOverlay').classList.contains('open'));
    assert.equal(dom.window.__onBack(), true);
    assert.ok(!el(d, '#recordOverlay').classList.contains('open'));
    click(d, '[data-tab="stats"]');
    assert.equal(dom.window.__onBack(), true);
    assert.equal(el(d, '.screen.active').getAttribute('data-screen'), 'ledger');
    assert.equal(dom.window.__onBack(), false);
    dom.window.close();
  });

  await test('记账页可添加自定义项目、自由新增接单人并默认公共频道', () => {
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
    click(d, '#marketPickerBody [data-action="add-custom-project"]');
    assert.ok(el(d, '#marketOverlay').classList.contains('open'));
    assert.equal(el(d, '#pmService').value, '其他');
    assert.equal(el(d, '#pmUnit').value, '单');
    setInput(w, '#pmRank', '自选项目');
    setInput(w, '#pmUnit', '局');
    click(d, '#pmMinBtn');
    pressCalc(d, ['1', '5']);
    pressCalc(d, ['ok']);
    click(d, '#pmMaxBtn');
    pressCalc(d, ['2', '5']);
    pressCalc(d, ['ok']);
    click(d, '#pmSave');
    assert.ok(!el(d, '#marketOverlay').classList.contains('open'));
    assert.ok(!el(d, '#marketPickerOverlay').classList.contains('open'));
    assert.equal(el(d, '#recProjectLabel').textContent, '其他 · 自选项目');
    assert.equal(el(d, '#recQtyUnit').textContent, '局');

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
    assert.equal(saved.prices.length, 18);
    const rec = saved.records.find((r) => r.id !== 'old1');
    assert.equal(rec.userId, newUser.id);
    assert.equal(rec.channelType, '公共频道');
    assert.equal(rec.title, '');
    assert.equal(rec.service, '其他');
    assert.equal(rec.rank, '自选项目');
    assert.equal(rec.unit, '局');
    assert.equal(rec.amountCents, 8800);
    assert.ok(saved.prices.some((p) => p.id === rec.priceRefId));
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
    assert.match(el(d, '#meContent').textContent, /v1\.2\.1/);
    assert.match(el(d, '#meContent').textContent, /开源仓库/);

    click(d, '#meContent [data-action="check-update"]');
    assert.ok(calls.check >= 1);
    const release = {
      tag_name: 'v1.3.0',
      name: 'v1.3.0',
      body: '- 新增渠道\n- 修复问题',
      assets: [{
        name: 'jingji-dadan-1.3.0.apk',
        browser_download_url: 'https://github.com/xihayyy/jingji-dadan/releases/download/v1.3.0/jingji-dadan-1.3.0.apk'
      }]
    };
    w.__onUpdateResult(JSON.stringify({ ok: true, status: 200, body: JSON.stringify(release) }));
    assert.match(el(d, '#meContent').textContent, /发现新版本 v1\.3\.0/);
    assert.match(el(d, '#meContent').textContent, /新增渠道/);
    assert.match(el(d, '#meContent').textContent, /下载更新/);

    click(d, '#meContent [data-action="download-update"]');
    assert.equal(calls.downloads.length, 1);
    assert.equal(calls.downloads[0][1], 'jingji-dadan-1.3.0.apk');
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

  console.log('\n' + passed + ' DOM tests passed');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
