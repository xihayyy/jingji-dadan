/* 鲸记·打单 —— 纯数据逻辑（浏览器与 Node 测试共用） */
(function (root) {
  'use strict';

  var APP_VERSION = 3;
  var STORAGE_KEY = 'jingji.dadan.v1';
  var WEEK_LABELS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  var CHANNELS = ['代练通', '私人单', '代练妈妈', '其他渠道'];
  var CHANNEL_TYPES = ['公共频道', '优选频道', '内部频道'];
  var SERVICE_FEE_CAP_CENTS = 2000;
  var SYSTEM_COUPON_TS = 1735689600000;
  var SYSTEM_COUPONS = [
    { id: 'sys_c50_3', name: '50-3', amountCents: 300 },
    { id: 'sys_c100_5', name: '100-5', amountCents: 500 },
    { id: 'sys_c20_2', name: '20-2', amountCents: 200 },
    { id: 'sys_c100_4', name: '100-4', amountCents: 400 },
    { id: 'sys_c_vip_5', name: '会员无门槛-5', amountCents: 500 },
    { id: 'sys_c10_1', name: '10-1', amountCents: 100 },
    { id: 'sys_c50_5', name: '50-5', amountCents: 500 }
  ];

  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function pad2(n) {
    return n < 10 ? '0' + n : '' + n;
  }

  function todayYmd() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function parseYmd(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    var dt = new Date(y, mo - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
    return dt;
  }

  function isValidYmd(s) {
    return !!parseYmd(s);
  }

  function monthKey(y, m) {
    return y + '-' + pad2(m);
  }

  function currentMonth() {
    var d = new Date();
    return { y: d.getFullYear(), m: d.getMonth() + 1 };
  }

  function shiftMonth(ym, delta) {
    var d = new Date(ym.y, ym.m - 1 + delta, 1);
    return { y: d.getFullYear(), m: d.getMonth() + 1 };
  }

  function monthLabel(ym) {
    return ym.y + '年' + ym.m + '月';
  }

  function dateLabel(ymd) {
    var d = parseYmd(ymd);
    if (!d) return ymd;
    return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + WEEK_LABELS[d.getDay()];
  }

  function ymdToTime(ymd) {
    var d = parseYmd(ymd);
    return d ? d.getTime() : 0;
  }

  function dateToYmd(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function addDaysYmd(ymd, days) {
    var d = parseYmd(ymd);
    if (!d) return ymd;
    d.setDate(d.getDate() + Number(days || 0));
    return dateToYmd(d);
  }

  function startOfWeekYmd(ymd) {
    var d = parseYmd(ymd) || new Date();
    var offset = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - offset);
    return dateToYmd(d);
  }

  function weekRange(ymd) {
    var start = startOfWeekYmd(ymd || todayYmd());
    return { start: start, end: addDaysYmd(start, 6) };
  }

  function shiftWeek(ymd, delta) {
    return addDaysYmd(startOfWeekYmd(ymd || todayYmd()), Number(delta || 0) * 7);
  }

  function weekLabel(ymd) {
    var range = weekRange(ymd || todayYmd());
    var start = parseYmd(range.start);
    var end = parseYmd(range.end);
    if (!start || !end) return '';
    if (start.getFullYear() !== end.getFullYear()) {
      return start.getFullYear() + '年' + (start.getMonth() + 1) + '月' + start.getDate() + '日 - ' +
        end.getFullYear() + '年' + (end.getMonth() + 1) + '月' + end.getDate() + '日';
    }
    return (start.getMonth() + 1) + '月' + start.getDate() + '日 - ' +
      (end.getMonth() + 1) + '月' + end.getDate() + '日';
  }

  function monthRange(ym) {
    var year = ym.y;
    var month = ym.m;
    var lastDay = new Date(year, month, 0).getDate();
    return {
      start: year + '-' + pad2(month) + '-01',
      end: year + '-' + pad2(month) + '-' + pad2(lastDay)
    };
  }

  /* ---------- 版本比较（用于检查更新） ---------- */
  function parseVersion(value) {
    var s = String(value == null ? '' : value).trim().replace(/^v/i, '');
    var m = /^(\d+)(?:\.(\d+))?(?:\.(\d+))?/.exec(s);
    if (!m) return null;
    return [Number(m[1]), Number(m[2] || 0), Number(m[3] || 0)];
  }

  function compareVersions(a, b) {
    var pa = parseVersion(a);
    var pb = parseVersion(b);
    if (!pa || !pb) return 0;
    for (var i = 0; i < 3; i++) {
      if (pa[i] > pb[i]) return 1;
      if (pa[i] < pb[i]) return -1;
    }
    return 0;
  }

  /* ---------- 金额格式 ---------- */
  function numberWithCommas(n) {
    var s = String(n);
    var parts = s.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return parts.join('.');
  }

  function money(cents) {
    var n = Number(cents) || 0;
    var sign = n < 0 ? '-' : '';
    n = Math.abs(n);
    var whole = Math.floor(n / 100);
    var dec = n % 100;
    return sign + '¥' + numberWithCommas(whole) + '.' + pad2(dec);
  }

  function yuanShort(cents) {
    var n = Math.round(Number(cents) || 0);
    if (n % 100 === 0) return numberWithCommas(n / 100);
    var s = (n / 100).toFixed(2);
    return numberWithCommas(s.replace(/0+$/, '').replace(/\.$/, ''));
  }

  function moneyShort(cents) {
    var n = Math.round(Number(cents) || 0);
    if (n % 100 === 0) return '¥' + numberWithCommas(n / 100);
    return money(n);
  }

  /* 供金额输入框/计算器使用，不带千分位，去掉多余 0 */
  function centsToInput(cents) {
    var n = Math.round(Number(cents) || 0);
    var abs = Math.abs(n) / 100;
    var s = abs.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
    return (n < 0 ? '-' : '') + s;
  }

  function priceRange(minCents, maxCents, unit) {
    return '¥' + yuanShort(minCents) + '–' + yuanShort(maxCents) + (unit ? ' /' + unit : '');
  }

  /* ---------- 安全算式：支持 + - × ÷ 和括号 ---------- */
  var NORMALIZE_MAP = {
    '＋': '+', '－': '-', '−': '-', '—': '-', '–': '-',
    '×': '*', '✕': '*', '＊': '*', '÷': '/', '／': '/',
    '（': '(', '）': ')', '．': '.', '　': ' '
  };

  function normalizeExpression(input) {
    var s = String(input == null ? '' : input);
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      out += (NORMALIZE_MAP[ch] !== undefined ? NORMALIZE_MAP[ch] : ch);
    }
    return out.replace(/,/g, '').trim();
  }

  function evaluateExpression(source) {
    var s = normalizeExpression(source);
    if (!s) throw new Error('请输入金额');
    if (s.length > 200) throw new Error('算式太长了');
    if (!/^[0-9+\-*/().\s]+$/.test(s)) throw new Error('只能使用数字和 + - × ÷ ( )');
    var pos = 0;
    var len = s.length;

    function peek() {
      return pos < len ? s[pos] : '';
    }
    function skipSpace() {
      while (pos < len && /\s/.test(s[pos])) pos++;
    }
    function parseNumber() {
      skipSpace();
      var start = pos;
      var dotSeen = false;
      while (pos < len) {
        var ch = s[pos];
        if (ch >= '0' && ch <= '9') { pos++; continue; }
        if (ch === '.') {
          if (dotSeen) throw new Error('小数格式不正确');
          dotSeen = true; pos++; continue;
        }
        break;
      }
      if (start === pos) throw new Error('算式不完整');
      var token = s.slice(start, pos);
      if (token === '.') throw new Error('小数格式不正确');
      var n = Number(token);
      if (!isFinite(n)) throw new Error('数字无效');
      return n;
    }
    function parseFactor() {
      skipSpace();
      if (peek() === '+') { pos++; return parseFactor(); }
      if (peek() === '-') { pos++; return -parseFactor(); }
      if (peek() === '(') {
        pos++;
        var v = parseExpression();
        skipSpace();
        if (peek() !== ')') throw new Error('括号没有闭合');
        pos++;
        return v;
      }
      return parseNumber();
    }
    function parseTerm() {
      var v = parseFactor();
      while (true) {
        skipSpace();
        var ch = peek();
        if (ch === '*' || ch === '/') {
          pos++;
          var rhs = parseFactor();
          if (ch === '/') {
            if (rhs === 0) throw new Error('不能除以 0');
            v = v / rhs;
          } else {
            v = v * rhs;
          }
        } else {
          return v;
        }
      }
    }
    function parseExpression() {
      var v = parseTerm();
      while (true) {
        skipSpace();
        var ch = peek();
        if (ch === '+' || ch === '-') {
          pos++;
          var rhs = parseTerm();
          v = ch === '+' ? v + rhs : v - rhs;
        } else {
          return v;
        }
      }
    }

    var result = parseExpression();
    skipSpace();
    if (pos < len) throw new Error('算式格式不正确');
    if (!isFinite(result)) throw new Error('计算结果无效');
    return result;
  }

  function evalMoneyExpression(input) {
    var raw = normalizeExpression(input);
    if (!raw) return { ok: true, empty: true, value: 0, cents: 0 };
    try {
      var value = evaluateExpression(raw);
      var magnitude = Math.abs(value);
      if (magnitude > 100000000) return { ok: false, error: '金额太大，请检查输入' };
      return { ok: true, empty: false, value: value, cents: Math.round(value * 100) };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : '算式不正确' };
    }
  }

  /* ---------- 默认市场价 ---------- */
  function makeDefaultPrices() {
    var now = Date.now();
    var rows = [
      ['排位上星', '青铜-黄金', '星', 200, 600, '低段位上星，按星计费'],
      ['排位上星', '铂金', '星', 400, 1000, ''],
      ['排位上星', '钻石', '星', 600, 1500, ''],
      ['排位上星', '星耀', '星', 1000, 2500, ''],
      ['排位上星', '王者 1-20星', '星', 1500, 3000, ''],
      ['排位上星', '王者 20-50星', '星', 2500, 4500, ''],
      ['巅峰赛', '1200-1500', '分', 50, 150, '按巅峰积分计费'],
      ['巅峰赛', '1500-1800', '分', 100, 300, ''],
      ['巅峰赛', '1800-2100', '分', 200, 500, ''],
      ['陪练', '娱乐/排位', '小时', 1500, 5000, '按小时计费'],
      ['定位赛', '新号', '单', 3000, 8000, '按单计费'],
      ['日常托管', '战令/活跃', '天', 1000, 3000, '按天计费'],
      ['万战', '单英雄', '单', 20000, 100000, '荣耀战力冲到 1 万，按英雄和当前战力调整'],
      ['标类', '铜标 / 区标', '单', 3000, 15000, '初级荣耀，按英雄和战区调整'],
      ['标类', '银标 / 市标', '单', 5000, 30000, '中级荣耀，按英雄和战区调整'],
      ['标类', '金标 / 省标', '单', 10000, 60000, '高级荣耀，按英雄和战区调整'],
      ['标类', '国标', '单', 30000, 200000, '国服最强，价格波动较大']
    ];
    return rows.map(function (r, i) {
      return {
        id: 'p_default_' + (i + 1),
        service: r[0],
        rank: r[1],
        unit: r[2],
        minCents: r[3],
        maxCents: r[4],
        note: r[5],
        createdAt: now + i
      };
    });
  }

  function makeDefaultUsers() {
    return [
      { id: 'u1', name: '接单人A' },
      { id: 'u2', name: '接单人B' }
    ];
  }

  function normalizeUsers(rawUsers) {
    var users = [];
    var usedIds = {};
    var usedNames = {};
    if (Array.isArray(rawUsers)) {
      rawUsers.forEach(function (rawUser, index) {
        if (!rawUser || typeof rawUser !== 'object') return;
        var rawName = asString(rawUser.name, 16);
        var fallbackName = index === 0 ? '接单人A' : (index === 1 ? '接单人B' : '接单人' + (index + 1));
        var baseName = rawName || fallbackName;
        var name = baseName;
        var suffix = 2;
        while (usedNames[name]) {
          var tail = ' ' + suffix;
          name = baseName.slice(0, Math.max(1, 16 - tail.length)) + tail;
          suffix += 1;
        }
        var id = asString(rawUser.id, 80);
        if (!id) id = index < 2 ? 'u' + (index + 1) : uid('u');
        while (usedIds[id]) id = uid('u');
        usedIds[id] = true;
        usedNames[name] = true;
        users.push({ id: id, name: name });
      });
    }
    return users.length ? users : makeDefaultUsers();
  }

  function hasLegacyDefaultPrice(prices) {
    for (var i = 0; i < prices.length; i++) {
      if (/^p_default_(?:[1-9]|1[0-2])$/.test(prices[i].id)) return true;
    }
    return false;
  }

  function appendNewPresetGroups(prices) {
    var existingServices = {};
    prices.forEach(function (price) { existingServices[price.service] = true; });
    makeDefaultPrices().forEach(function (price) {
      var index = Number(String(price.id).replace('p_default_', ''));
      if (!(index > 12) || existingServices[price.service]) return;
      prices.push(price);
    });
  }

  function makeSystemCoupons() {
    return SYSTEM_COUPONS.map(function (coupon) {
      return {
        id: coupon.id,
        name: coupon.name,
        amountCents: coupon.amountCents,
        createdAt: SYSTEM_COUPON_TS
      };
    });
  }

  function createDefaultState() {
    return {
      version: APP_VERSION,
      users: makeDefaultUsers(),
      coupons: makeSystemCoupons(),
      prices: makeDefaultPrices(),
      records: [],
      profile: normalizeProfile(null)
    };
  }

  function asString(v, max) {
    var s = String(v == null ? '' : v).trim();
    if (max && s.length > max) s = s.slice(0, max);
    return s;
  }

  function toCents(v) {
    var n = Number(v);
    if (!isFinite(n)) return 0;
    return Math.round(n);
  }

  function normalizeCoupon(raw, fallbackNow) {
    if (!raw || typeof raw !== 'object') return null;
    var name = asString(raw.name, 24);
    var amountCents = toCents(raw.amountCents);
    if (!name || amountCents <= 0) return null;
    return {
      id: asString(raw.id, 80) || uid('c'),
      name: name,
      amountCents: amountCents,
      createdAt: Number(raw.createdAt) || fallbackNow
    };
  }

  function normalizePrice(raw, fallbackNow) {
    if (!raw || typeof raw !== 'object') return null;
    var service = asString(raw.service, 20);
    var rank = asString(raw.rank, 24);
    var unit = asString(raw.unit, 8);
    var minCents = toCents(raw.minCents);
    var maxCents = toCents(raw.maxCents);
    if (!service || !rank || !unit) return null;
    if (minCents < 0 || maxCents < 0) return null;
    if (minCents > maxCents) { var tmp = minCents; minCents = maxCents; maxCents = tmp; }
    if (maxCents === 0) return null;
    return {
      id: asString(raw.id, 80) || uid('p'),
      service: service,
      rank: rank,
      unit: unit,
      minCents: minCents,
      maxCents: maxCents,
      note: asString(raw.note, 80),
      createdAt: Number(raw.createdAt) || fallbackNow
    };
  }

  var EMAIL_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
  var MAX_EMAILS = 5;

  function normalizeEmail(value) {
    var text = String(value == null ? '' : value).trim().toLowerCase();
    if (!text || text.length > 120 || !EMAIL_RE.test(text)) return '';
    return text;
  }

  function isValidEmail(value) {
    return !!normalizeEmail(value);
  }

  function normalizeEmails(value) {
    var list = Array.isArray(value) ? value : (typeof value === 'string' ? [value] : []);
    var out = [];
    for (var i = 0; i < list.length && out.length < MAX_EMAILS; i += 1) {
      var email = normalizeEmail(list[i]);
      if (email && out.indexOf(email) < 0) out.push(email);
    }
    return out;
  }

  function normalizeWechatId(value) {
    var text = String(value == null ? '' : value).trim();
    if (!text || text.length > 64 || /\s/.test(text)) return '';
    return text;
  }

  function isValidWechatId(value) {
    return !!normalizeWechatId(value);
  }

  function normalizeProfile(raw) {
    var src = raw && typeof raw === 'object' ? raw : {};
    var avatar = String(src.avatar == null ? '' : src.avatar).trim();
    if (avatar.length > 250000 ||
        !/^data:image\/(?:png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(avatar)) {
      avatar = '';
    }
    return {
      nickname: asString(src.nickname, 16),
      dlId: asString(src.dlId, 32),
      bio: asString(src.bio, 60),
      avatar: avatar,
      wechatId: normalizeWechatId(src.wechatId),
      emails: normalizeEmails(src.emails)
    };
  }

  function normalizeRecord(raw, fallbackNow, users) {
    if (!raw || typeof raw !== 'object') return null;
    var userId = asString(raw.userId, 20);
    if (!userId || (users && users.every(function (u) { return u.id !== userId; }))) {
      userId = users && users[0] ? users[0].id : 'u1';
    }
    var date = asString(raw.date, 10);
    if (!isValidYmd(date)) date = todayYmd();
    var amountCents = Math.max(0, toCents(raw.amountCents));
    var feeCents = Math.max(0, toCents(raw.feeCents));
    var couponDeductionCents = Math.max(0, toCents(raw.couponDeductionCents));
    if (couponDeductionCents > feeCents) couponDeductionCents = feeCents;
    var couponAmountCents = Math.max(0, toCents(raw.couponAmountCents));
    var channel = asString(raw.channel, 20);
    var channelType = asString(raw.channelType, 20);
    if (CHANNEL_TYPES.indexOf(channelType) < 0) channelType = '';
    var couponId = asString(raw.couponId, 80);
    var couponName = asString(raw.couponName, 24);
    if (!couponId || !couponName || couponDeductionCents === 0) {
      couponId = '';
      couponName = '';
      couponAmountCents = 0;
      couponDeductionCents = 0;
    }
    return {
      id: asString(raw.id, 80) || uid('r'),
      userId: userId,
      date: date,
      createdAt: Number(raw.createdAt) || fallbackNow,
      updatedAt: Number(raw.updatedAt) || Number(raw.createdAt) || fallbackNow,
      title: asString(raw.title, 60),
      channel: channel,
      channelType: channelType,
      rank: asString(raw.rank, 24),
      service: asString(raw.service, 20),
      unit: asString(raw.unit, 8) || '星',
      priceRefId: asString(raw.priceRefId, 80),
      qty: Math.max(1, Math.min(99999, Math.round(Number(raw.qty) || 1))),
      amountCents: amountCents,
      amountExpr: asString(raw.amountExpr, 200),
      feeCents: feeCents,
      feeExpr: asString(raw.feeExpr, 200),
      couponId: couponId,
      couponName: couponName,
      couponAmountCents: couponAmountCents,
      couponDeductionCents: couponDeductionCents,
      note: asString(raw.note, 200),
      voided: !!raw.voided
    };
  }

  /*
   * 代练通「英雄联盟、王者、云顶代练区」服务费：
   * 金额 < 20 元：1 元；20–50 元：公共/优选 4 元、内部 1 元；
   * 50 元起按 50 元区间递增，单笔封顶 20 元。
   * 公共频道与优选频道在该表内费率一致。
   */
  function calcServiceFeeCents(amountCents, channelType, service) {
    var amount = Math.max(0, Math.round(Number(amountCents) || 0));
    if (amount === 0) return 0;
    if (service === '标类') {
      return Math.max(500, Math.round(amount * 0.05));
    }
    var type = CHANNEL_TYPES.indexOf(channelType) >= 0 ? channelType : '公共频道';
    if (amount < 2000) return 100;
    if (amount < 5000) return type === '内部频道' ? 100 : 400;
    var feeCents;
    if (type === '内部频道') {
      feeCents = (Math.floor(amount / 5000) + 1) * 100;
    } else {
      feeCents = (Math.floor((amount - 5000) / 5000) + 5) * 100;
    }
    return Math.min(SERVICE_FEE_CAP_CENTS, feeCents);
  }

  function normalizeState(raw) {
    var now = Date.now();
    var state = raw && typeof raw === 'object' ? raw : {};
    var previousVersion = Number(state.version) || 0;
    var users = normalizeUsers(state.users);

    var coupons = [];
    if (Array.isArray(state.coupons)) {
      state.coupons.forEach(function (c) {
        var item = normalizeCoupon(c, now);
        if (item) coupons.push(item);
      });
    }
    if (previousVersion < 3) {
      var existingCoupons = {};
      coupons.forEach(function (coupon) {
        existingCoupons[coupon.name + '\u0000' + coupon.amountCents] = true;
      });
      makeSystemCoupons().forEach(function (coupon) {
        if (!existingCoupons[coupon.name + '\u0000' + coupon.amountCents]) {
          coupons.push(coupon);
        }
      });
    }

    var prices = [];
    if (Array.isArray(state.prices)) {
      state.prices.forEach(function (p) {
        var item = normalizePrice(p, now);
        if (item) prices.push(item);
      });
    }
    if (!prices.length) prices = makeDefaultPrices();
    else if (Number(state.version) === 1 && hasLegacyDefaultPrice(prices)) {
      appendNewPresetGroups(prices);
    }

    var records = [];
    if (Array.isArray(state.records)) {
      state.records.forEach(function (r) {
        var item = normalizeRecord(r, now, users);
        if (item) records.push(item);
      });
    }

    return {
      version: APP_VERSION,
      users: users,
      coupons: coupons,
      prices: prices,
      records: records,
      profile: normalizeProfile(state.profile)
    };
  }

  /* ---------- 记录计算 ---------- */
  function isVoided(record) {
    return !!(record && record.voided);
  }

  function recordNetCents(record) {
    if (!record) return 0;
    var amount = Math.max(0, Number(record.amountCents) || 0);
    var fee = Math.max(0, Number(record.feeCents) || 0);
    var coupon = Math.max(0, Math.min(Number(record.couponDeductionCents) || 0, fee));
    return amount - fee + coupon;
  }

  function recordFeeAfterCents(record) {
    if (!record) return 0;
    var fee = Math.max(0, Number(record.feeCents) || 0);
    var coupon = Math.max(0, Math.min(Number(record.couponDeductionCents) || 0, fee));
    return fee - coupon;
  }

  function recordProjectLabel(record) {
    if (!record) return '王者代练';
    var service = asString(record.service, 20);
    var rank = asString(record.rank, 24);
    if (service && rank) return service + ' · ' + rank;
    return service || rank || '王者代练';
  }

  function recordsInMonth(records, ym) {
    var prefix = ym.y + '-' + pad2(ym.m) + '-';
    return (records || []).filter(function (r) {
      return typeof r.date === 'string' && r.date.indexOf(prefix) === 0;
    });
  }

  function recordsInRange(records, start, end) {
    return (records || []).filter(function (r) {
      if (typeof r.date !== 'string') return false;
      if (start && r.date < start) return false;
      if (end && r.date > end) return false;
      return true;
    });
  }

  function recordsForUser(records, userId) {
    if (!userId) return records || [];
    return (records || []).filter(function (r) { return r.userId === userId; });
  }

  function sortRecords(records) {
    return (records || []).slice().sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      if (isVoided(a) !== isVoided(b)) return isVoided(a) ? 1 : -1;
      var at = Number(a.createdAt) || 0, bt = Number(b.createdAt) || 0;
      if (at !== bt) return bt - at;
      return String(b.id).localeCompare(String(a.id));
    });
  }

  function summarize(records) {
    var gross = 0, fees = 0, coupons = 0, net = 0;
    var count = 0;
    var list = records || [];
    list.forEach(function (r) {
      if (isVoided(r)) return;
      count += 1;
      gross += Math.max(0, Number(r.amountCents) || 0);
      fees += Math.max(0, Number(r.feeCents) || 0);
      coupons += Math.max(0, Math.min(Number(r.couponDeductionCents) || 0, Number(r.feeCents) || 0));
      net += recordNetCents(r);
    });
    return {
      count: count,
      grossCents: gross,
      feeCents: fees,
      couponCents: coupons,
      feeAfterCents: fees - coupons,
      netCents: net,
      avgCents: count ? Math.round(net / count) : 0
    };
  }

  function groupByDate(records) {
    var groups = [];
    var map = {};
    sortRecords(records).forEach(function (r) {
      if (!map[r.date]) {
        map[r.date] = { date: r.date, records: [], netCents: 0 };
        groups.push(map[r.date]);
      }
      map[r.date].records.push(r);
      if (!isVoided(r)) map[r.date].netCents += recordNetCents(r);
    });
    return groups;
  }

  function groupByProject(records) {
    var map = {};
    var groups = [];
    (records || []).forEach(function (r) {
      if (isVoided(r)) return;
      var label = recordProjectLabel(r);
      if (!map[label]) {
        map[label] = { label: label, netCents: 0, count: 0 };
        groups.push(map[label]);
      }
      map[label].netCents += recordNetCents(r);
      map[label].count += 1;
    });
    groups.sort(function (a, b) {
      if (b.netCents !== a.netCents) return b.netCents - a.netCents;
      return b.count - a.count;
    });
    return groups;
  }

  function weeklyTotals(records, ym) {
    var days = new Date(ym.y, ym.m, 0).getDate();
    var weeks = [];
    var start = 1;
    while (start <= days) {
      var end = Math.min(7, days - start + 1) + start - 1;
      weeks.push({ start: start, end: end, label: start + '-' + end, netCents: 0 });
      start = end + 1;
    }
    (records || []).forEach(function (r) {
      if (isVoided(r)) return;
      if (!isValidYmd(r.date)) return;
      var d = parseYmd(r.date).getDate();
      for (var i = 0; i < weeks.length; i++) {
        if (d >= weeks[i].start && d <= weeks[i].end) {
          weeks[i].netCents += recordNetCents(r);
          break;
        }
      }
    });
    return weeks;
  }

  function dailyTotals(records, weekStart) {
    var start = startOfWeekYmd(weekStart || todayYmd());
    var days = [];
    for (var i = 0; i < 7; i++) {
      var ymd = addDaysYmd(start, i);
      var d = parseYmd(ymd);
      days.push({ date: ymd, label: WEEK_LABELS[d.getDay()], netCents: 0 });
    }
    (records || []).forEach(function (r) {
      if (isVoided(r) || !isValidYmd(r.date)) return;
      for (var i = 0; i < days.length; i++) {
        if (days[i].date === r.date) {
          days[i].netCents += recordNetCents(r);
          break;
        }
      }
    });
    return days;
  }

  function couponUsage(records) {
    var out = {};
    (records || []).forEach(function (r) {
      if (isVoided(r)) return;
      if (r.couponId && (Number(r.couponDeductionCents) || 0) > 0) {
        out[r.couponId] = (out[r.couponId] || 0) + 1;
      }
    });
    return out;
  }

  function userBadge(user, index) {
    var name = asString(user && user.name, 16);
    if (!name) return index < 26 ? String.fromCharCode(65 + index) : String(index + 1);
    var m = /^接单人([A-Za-z0-9])$/.exec(name);
    if (m) return m[1];
    return name.charAt(0).toUpperCase();
  }

  function cloneState(state) {
    return JSON.parse(JSON.stringify(state));
  }

  var api = {
    APP_VERSION: APP_VERSION,
    STORAGE_KEY: STORAGE_KEY,
    WEEK_LABELS: WEEK_LABELS,
    uid: uid,
    pad2: pad2,
    todayYmd: todayYmd,
    parseYmd: parseYmd,
    isValidYmd: isValidYmd,
    monthKey: monthKey,
    currentMonth: currentMonth,
    shiftMonth: shiftMonth,
    monthLabel: monthLabel,
    dateLabel: dateLabel,
    ymdToTime: ymdToTime,
    addDaysYmd: addDaysYmd,
    startOfWeekYmd: startOfWeekYmd,
    weekRange: weekRange,
    shiftWeek: shiftWeek,
    weekLabel: weekLabel,
    monthRange: monthRange,
    money: money,
    yuanShort: yuanShort,
    moneyShort: moneyShort,
    centsToInput: centsToInput,
    priceRange: priceRange,
    normalizeExpression: normalizeExpression,
    evaluateExpression: evaluateExpression,
    evalMoneyExpression: evalMoneyExpression,
    makeDefaultPrices: makeDefaultPrices,
    makeSystemCoupons: makeSystemCoupons,
    makeDefaultUsers: makeDefaultUsers,
    normalizeUsers: normalizeUsers,
    normalizeProfile: normalizeProfile,
    normalizeEmail: normalizeEmail,
    isValidEmail: isValidEmail,
    normalizeEmails: normalizeEmails,
    normalizeWechatId: normalizeWechatId,
    isValidWechatId: isValidWechatId,
    MAX_EMAILS: MAX_EMAILS,
    createDefaultState: createDefaultState,
    normalizeState: normalizeState,
    normalizeRecord: normalizeRecord,
    CHANNELS: CHANNELS,
    CHANNEL_TYPES: CHANNEL_TYPES,
    SERVICE_FEE_CAP_CENTS: SERVICE_FEE_CAP_CENTS,
    calcServiceFeeCents: calcServiceFeeCents,
    parseVersion: parseVersion,
    compareVersions: compareVersions,
    recordNetCents: recordNetCents,
    recordFeeAfterCents: recordFeeAfterCents,
    recordProjectLabel: recordProjectLabel,
    isVoided: isVoided,
    recordsInMonth: recordsInMonth,
    recordsInRange: recordsInRange,
    recordsForUser: recordsForUser,
    sortRecords: sortRecords,
    summarize: summarize,
    groupByDate: groupByDate,
    groupByProject: groupByProject,
    weeklyTotals: weeklyTotals,
    dailyTotals: dailyTotals,
    couponUsage: couponUsage,
    userBadge: userBadge,
    cloneState: cloneState
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.LedgerLogic = api;
})(typeof window !== 'undefined' ? window : globalThis);
