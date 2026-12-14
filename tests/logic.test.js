const assert = require('node:assert/strict');
const L = require('../app/logic.js');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log('  ok  ' + name);
}

test('金额算式支持加减和优先级', () => {
  assert.equal(L.evalMoneyExpression('30+8-2').cents, 3600);
  assert.equal(L.evalMoneyExpression('30＋5－2').cents, 3300);
  assert.equal(L.evalMoneyExpression('(10+5)*2').cents, 3000);
  assert.equal(L.evalMoneyExpression('10+5*2').cents, 2000);
  assert.equal(L.evalMoneyExpression('100/4').cents, 2500);
  assert.equal(L.evalMoneyExpression('5.').cents, 500);
});

test('金额算式会拒绝危险或不完整输入', () => {
  assert.equal(L.evalMoneyExpression('').empty, true);
  assert.equal(L.evalMoneyExpression('abc').ok, false);
  assert.equal(L.evalMoneyExpression('1/0').ok, false);
  assert.equal(L.evalMoneyExpression('30+').ok, false);
  assert.equal(L.evalMoneyExpression('(3+2').ok, false);
  assert.equal(L.evalMoneyExpression('1e9').ok, false);
});

test('金额格式化', () => {
  assert.equal(L.money(123456), '¥1,234.56');
  assert.equal(L.money(-500), '-¥5.00');
  assert.equal(L.moneyShort(500), '¥5');
  assert.equal(L.moneyShort(550), '¥5.50');
  assert.equal(L.centsToInput(3550), '35.5');
  assert.equal(L.priceRange(1000, 2500, '星'), '¥10–25 /星');
});

test('优惠券只抵扣手续费且不找零', () => {
  const record = {
    amountCents: 5000, feeCents: 500,
    couponDeductionCents: 600, couponId: 'c1', couponName: '券'
  };
  assert.equal(L.recordNetCents(record), 5000);
  assert.equal(L.recordFeeAfterCents(record), 0);
  assert.equal(L.recordNetCents({ amountCents: 5000, feeCents: 500, couponDeductionCents: 200 }), 4700);
  const sum = L.summarize([record]);
  assert.deepEqual(
    { gross: sum.grossCents, fee: sum.feeCents, coupon: sum.couponCents, feeAfter: sum.feeAfterCents, net: sum.netCents },
    { gross: 5000, fee: 500, coupon: 500, feeAfter: 0, net: 5000 }
  );
});

test('接单渠道保留，旧数据默认未标注，版本比较正确', () => {
  const record = L.normalizeRecord({
    id: 'r1', userId: 'u1', date: '2026-01-01', amountCents: 100,
    channel: '代练妈妈', channelType: '内部频道'
  }, 1, L.makeDefaultUsers());
  assert.equal(record.channel, '代练妈妈');
  assert.equal(record.channelType, '内部频道');
  const old = L.normalizeRecord({
    id: 'r2', userId: 'u1', date: '2026-01-01', amountCents: 100
  }, 1, L.makeDefaultUsers());
  assert.equal(old.channel, '');
  assert.equal(old.channelType, '');
  const bad = L.normalizeRecord({
    id: 'r3', userId: 'u1', date: '2026-01-01', amountCents: 100,
    channelType: '不存在的频道'
  }, 1, L.makeDefaultUsers());
  assert.equal(bad.channelType, '');
  assert.ok(L.CHANNELS.includes('代练通'));
  assert.equal(L.compareVersions('v1.2.0', '1.2.0'), 0);
  assert.equal(L.compareVersions('v1.10.0', '1.9.9'), 1);
  assert.equal(L.compareVersions('1.1.9', '1.2.0'), -1);
  assert.equal(L.parseVersion('最新'), null);
});

test('代练区服务费按渠道和金额区间自动计算', () => {
  assert.deepEqual(L.CHANNEL_TYPES, ['公共频道', '优选频道', '内部频道']);
  assert.equal(L.calcServiceFeeCents(0, '公共频道'), 0);
  assert.equal(L.calcServiceFeeCents(100, '公共频道'), 100);
  assert.equal(L.calcServiceFeeCents(1999, '公共频道'), 100);
  assert.equal(L.calcServiceFeeCents(2000, '公共频道'), 400);
  assert.equal(L.calcServiceFeeCents(2000, '内部频道'), 100);
  assert.equal(L.calcServiceFeeCents(4999, '公共频道'), 400);
  assert.equal(L.calcServiceFeeCents(4999, '内部频道'), 100);
  assert.equal(L.calcServiceFeeCents(5000, '公共频道'), 500);
  assert.equal(L.calcServiceFeeCents(5000, '优选频道'), 500);
  assert.equal(L.calcServiceFeeCents(5000, '内部频道'), 200);
  assert.equal(L.calcServiceFeeCents(9999, '公共频道'), 500);
  assert.equal(L.calcServiceFeeCents(9999, '内部频道'), 200);
  assert.equal(L.calcServiceFeeCents(10000, '公共频道'), 600);
  assert.equal(L.calcServiceFeeCents(10000, '内部频道'), 300);
  assert.equal(L.calcServiceFeeCents(15000, '公共频道'), 700);
  assert.equal(L.calcServiceFeeCents(15000, '内部频道'), 400);
  assert.equal(L.calcServiceFeeCents(30000, '公共频道'), 1000);
  assert.equal(L.calcServiceFeeCents(30000, '内部频道'), 700);
  assert.equal(L.calcServiceFeeCents(80000, '公共频道'), 2000);
  assert.equal(L.calcServiceFeeCents(80000, '内部频道'), 1700);
  assert.equal(L.calcServiceFeeCents(95000, '公共频道'), 2000);
  assert.equal(L.calcServiceFeeCents(95000, '内部频道'), 2000);
  assert.equal(L.calcServiceFeeCents(100000, '内部频道'), 2000);
  assert.equal(L.calcServiceFeeCents(10000000, '内部频道'), 2000);
  assert.equal(L.calcServiceFeeCents(5000, '未知频道'), 500);
  assert.equal(L.calcServiceFeeCents(5000, ''), 500);
});

test('王者标类服务费按 5% 最低 5 元不封顶', () => {
  assert.equal(L.calcServiceFeeCents(100, '公共频道', '标类'), 500);
  assert.equal(L.calcServiceFeeCents(10000, '内部频道', '标类'), 500);
  assert.equal(L.calcServiceFeeCents(20000, '公共频道', '标类'), 1000);
  assert.equal(L.calcServiceFeeCents(1000000, '公共频道', '标类'), 50000);
  assert.equal(L.calcServiceFeeCents(20000, '内部频道', '排位上星'), 500);
  assert.equal(L.calcServiceFeeCents(0, '公共频道', '标类'), 0);
});

test('默认市场价合法且覆盖多个区间', () => {
  const prices = L.makeDefaultPrices();
  assert.ok(prices.length >= 10);
  for (const price of prices) {
    assert.ok(price.service && price.rank && price.unit);
    assert.ok(price.minCents >= 0 && price.maxCents >= price.minCents && price.maxCents > 0);
  }
  assert.ok(prices.some((p) => p.service === '排位上星'));
  assert.ok(prices.some((p) => p.service === '巅峰赛'));
});

test('默认市场价包含万战与标类预设', () => {
  const prices = L.makeDefaultPrices();
  assert.equal(prices.length, 14);
  assert.ok(prices.some((p) => p.service === '万战' && p.rank === '单英雄'));
  const biao = prices.filter((p) => p.service === '标类').map((p) => p.rank);
  assert.deepEqual(biao, ['铜标 / 区标', '银标 / 市标', '金标 / 省标', '国标']);
});

test('周报按周一到周日汇总，并跳过作废记录', () => {
  assert.equal(L.startOfWeekYmd('2026-12-16'), '2026-12-14');
  assert.deepEqual(L.weekRange('2026-12-16'), { start: '2026-12-14', end: '2026-12-20' });
  assert.equal(L.shiftWeek('2026-12-16', -1), '2026-12-07');
  const records = [
    { id: 'a', userId: 'u1', date: '2026-12-14', amountCents: 1000, feeCents: 0, couponDeductionCents: 0 },
    { id: 'b', userId: 'u1', date: '2026-12-15', amountCents: 9000, feeCents: 0, couponDeductionCents: 0, voided: true },
    { id: 'c', userId: 'u1', date: '2026-12-20', amountCents: 2000, feeCents: 0, couponDeductionCents: 0 },
    { id: 'd', userId: 'u1', date: '2026-12-13', amountCents: 3000, feeCents: 0, couponDeductionCents: 0 }
  ];
  const range = L.weekRange('2026-12-16');
  const inWeek = L.recordsInRange(records, range.start, range.end);
  assert.equal(inWeek.length, 3);
  const days = L.dailyTotals(inWeek, '2026-12-16');
  assert.equal(days.length, 7);
  assert.equal(days[0].label, '周一');
  assert.equal(days[0].netCents, 1000);
  assert.equal(days[1].netCents, 0);
  assert.equal(days[6].label, '周日');
  assert.equal(days[6].netCents, 2000);
  assert.equal(L.summarize(inWeek).count, 2);
});

test('作废记录保留展示、红叉标记且不计入任何合计', () => {
  const records = [
    { id: 'a', userId: 'u1', date: '2026-12-14', createdAt: 1, service: '排位上星', rank: '星耀', amountCents: 1000, feeCents: 100, couponId: 'c1', couponName: '券', couponDeductionCents: 100 },
    { id: 'b', userId: 'u2', date: '2026-12-14', createdAt: 2, service: '陪练', rank: '娱乐', amountCents: 9999, feeCents: 0, couponId: 'c1', couponName: '券', couponDeductionCents: 0, voided: true }
  ];
  assert.equal(L.summarize(records).netCents, 1000);
  assert.equal(L.summarize(records).count, 1);
  const groups = L.groupByDate(records);
  assert.equal(groups[0].records.length, 2);
  assert.equal(groups[0].netCents, 1000);
  assert.equal(groups[0].records[0].id, 'a');
  assert.equal(groups[0].records[1].id, 'b');
  assert.equal(L.groupByProject(records)[0].label, '排位上星 · 星耀');
  assert.equal(L.couponUsage(records).c1, 1);
  assert.equal(L.weeklyTotals(records, { y: 2026, m: 12 }).reduce((sum, w) => sum + w.netCents, 0), 1000);
  assert.equal(L.isVoided(L.normalizeRecord({ id: 'x', userId: 'u1', date: '2026-12-14', voided: true })), true);
});

test('接单人可自由添加，重名会自动区分', () => {
  const users = L.normalizeUsers([
    { name: '阿凯' }, { id: 'u2', name: '小北' }, { name: '阿凯' },
    { name: '新人' }, { name: '新人' }, { id: 'u2', name: '重复编号' }
  ]);
  assert.equal(users.length, 6);
  assert.equal(users[0].id, 'u1');
  assert.equal(users[1].id, 'u2');
  assert.equal(users[2].name, '阿凯 2');
  assert.equal(users[3].name, '新人');
  assert.equal(users[4].name, '新人 2');
  assert.equal(new Set(users.map((u) => u.id)).size, 6);
});

test('旧版数据升级会补上万战与标类预设', () => {
  const old = L.createDefaultState();
  old.version = 1;
  old.prices = old.prices.filter((p) => /^p_default_(?:[1-9]|1[0-2])$/.test(p.id));
  const migrated = L.normalizeState(old);
  assert.equal(migrated.version, 3);
  assert.equal(migrated.prices.length, 14);
  assert.ok(migrated.prices.some((p) => p.service === '万战'));
  assert.ok(migrated.prices.some((p) => p.service === '标类'));
});

test('月份筛选、日期分组与周汇总', () => {
  const records = [
    { id: 'a', userId: 'u1', date: '2026-12-01', createdAt: 1, amountCents: 1000, feeCents: 0, couponDeductionCents: 0 },
    { id: 'b', userId: 'u2', date: '2026-12-01', createdAt: 2, amountCents: 2000, feeCents: 100, couponDeductionCents: 100 },
    { id: 'c', userId: 'u1', date: '2026-12-09', createdAt: 3, amountCents: 3000, feeCents: 0, couponDeductionCents: 0 },
    { id: 'd', userId: 'u1', date: '2026-11-30', createdAt: 4, amountCents: 4000, feeCents: 0, couponDeductionCents: 0 }
  ];
  const dec = L.recordsInMonth(records, { y: 2026, m: 12 });
  assert.equal(dec.length, 3);
  const groups = L.groupByDate(dec);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].date, '2026-12-09');
  assert.equal(groups[1].netCents, 3000);
  const weeks = L.weeklyTotals(dec, { y: 2026, m: 12 });
  assert.equal(weeks.length, 5);
  assert.equal(weeks[0].netCents, 3000);
  assert.equal(weeks[1].netCents, 3000);
  assert.equal(L.summarize(L.recordsForUser(dec, 'u2')).netCents, 2000);
});

test('项目分组按净收入排序', () => {
  const groups = L.groupByProject([
    { service: '排位上星', rank: '星耀', amountCents: 1000, feeCents: 0, couponDeductionCents: 0 },
    { service: '陪练', rank: '娱乐', amountCents: 3000, feeCents: 0, couponDeductionCents: 0 },
    { service: '排位上星', rank: '星耀', amountCents: 1500, feeCents: 0, couponDeductionCents: 0 }
  ]);
  assert.equal(groups[0].label, '陪练 · 娱乐');
  assert.equal(groups[1].netCents, 2500);
});

test('导入数据会归一化并保护历史优惠券抵扣', () => {
  const raw = {
    users: [{ name: '阿凯' }, { name: '小北' }],
    coupons: [{ id: 'c1', name: '平台券', amountCents: 500 }],
    prices: [{ service: '排位上星', rank: '星耀', unit: '星', minCents: 1000, maxCents: 2500 }],
    records: [{
      id: 'r1', userId: 'missing', date: 'bad-date', title: '老板号',
      rank: '星耀', service: '排位上星', unit: '星', qty: 3,
      amountCents: 6000, feeCents: 500,
      couponId: 'c1', couponName: '平台券', couponAmountCents: 800, couponDeductionCents: 9999
    }]
  };
  const state = L.normalizeState(raw);
  assert.equal(state.users[0].name, '阿凯');
  assert.equal(state.records.length, 1);
  assert.equal(state.records[0].userId, 'u1');
  assert.ok(L.isValidYmd(state.records[0].date));
  assert.equal(state.records[0].couponDeductionCents, 500);
  assert.equal(state.records[0].qty, 3);
  assert.ok(state.prices.some((p) => p.service === '排位上星' && p.rank === '星耀' && p.minCents === 1000));
  assert.equal(L.recordNetCents(state.records[0]), 6000);
});

test('默认内置 7 张系统优惠券', () => {
  const state = L.createDefaultState();
  const names = state.coupons.map((c) => c.name).sort();
  assert.deepEqual(names, ['10-1', '100-4', '100-5', '20-2', '50-3', '50-5', '会员无门槛-5'].sort());
  assert.equal(state.coupons.find((c) => c.name === '会员无门槛-5').amountCents, 500);
  assert.equal(state.coupons.find((c) => c.name === '10-1').amountCents, 100);
  assert.equal(state.version, 3);
  assert.ok(state.profile && typeof state.profile === 'object');
});

test('旧版升级会补齐缺失的系统优惠券，新版本不再自动补回删除的券', () => {
  const old = L.createDefaultState();
  old.version = 2;
  old.coupons = [{ id: 'c1', name: '50-3', amountCents: 300 }];
  const migrated = L.normalizeState(old);
  assert.equal(migrated.coupons.length, 7);
  assert.equal(migrated.coupons.filter((c) => c.name === '50-3').length, 1);

  const current = L.createDefaultState();
  current.coupons = current.coupons.filter((c) => c.name !== '10-1');
  const kept = L.normalizeState(current);
  assert.equal(kept.coupons.length, 6);
  assert.ok(!kept.coupons.some((c) => c.name === '10-1'));
});

test('个人资料归一化，头像只接受合法 dataURL', () => {
  const p = L.normalizeProfile({
    nickname: '  阿凯  ',
    dlId: ' 123456 ',
    bio: '只打算位',
    avatar: 'data:image/jpeg;base64,AAAA'
  });
  assert.equal(p.nickname, '阿凯');
  assert.equal(p.dlId, '123456');
  assert.equal(p.bio, '只打算位');
  assert.equal(p.avatar, 'data:image/jpeg;base64,AAAA');

  const bad = L.normalizeProfile({ avatar: 'javascript:alert(1)', nickname: 'x'.repeat(30) });
  assert.equal(bad.avatar, '');
  assert.equal(bad.nickname.length, 16);
  assert.deepEqual(L.normalizeProfile(null), {
    nickname: '', dlId: '', bio: '', avatar: '', wechatId: '', emails: []
  });
});

test('邮箱与微信号归一化：小写、去重、最多 5 个', () => {
  assert.equal(L.normalizeEmail('  Foo@Bar.COM '), 'foo@bar.com');
  assert.equal(L.isValidEmail('not-an-email'), false);
  assert.equal(L.isValidEmail('a@b'), false);
  assert.equal(L.normalizeWechatId('  wx_Abc  '), 'wx_Abc');
  assert.equal(L.isValidWechatId('wx test'), false);
  assert.equal(L.isValidWechatId('   '), false);
  assert.equal(L.MAX_EMAILS, 5);
  const p = L.normalizeProfile({
    wechatId: '  wx_Abc  ',
    emails: [' A@B.COM ', 'a@b.com', 'bad', 'c@d.cn', 'e@f.cn', 'g@h.cn', 'i@j.cn']
  });
  assert.equal(p.wechatId, 'wx_Abc');
  assert.deepEqual(p.emails, ['a@b.com', 'c@d.cn', 'e@f.cn', 'g@h.cn', 'i@j.cn']);
});

test('用户徽标和日期标签', () => {
  assert.equal(L.userBadge({ name: '接单人A' }, 0), 'A');
  assert.equal(L.userBadge({ name: '接单人B' }, 1), 'B');
  assert.equal(L.userBadge({ name: '阿凯' }, 0), '阿');
  assert.equal(L.dateLabel('2026-12-14'), '12月14日 周一');
});

console.log('\n' + passed + ' logic tests passed');
