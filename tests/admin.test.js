const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const L = require('../app/logic.js');

const ROOT = path.resolve(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'admin/index.html'), 'utf8')
  .replace(/<script src="[^"]+"><\/script>/g, '');
const LOGIC = fs.readFileSync(path.join(ROOT, 'app/logic.js'), 'utf8');
const PAYQR = fs.readFileSync(path.join(ROOT, 'admin/payqr.js'), 'utf8');
const ADMIN = fs.readFileSync(path.join(ROOT, 'admin/admin.js'), 'utf8');

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log('  ok  ' + name);
}

function waitFor(check, timeout) {
  const limit = Date.now() + (timeout || 1500);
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

function createMock() {
  const now = new Date().toISOString();
  const profile = { nickname: '阿凯', dlId: 'DL-998877', bio: '只打算位', avatar: 'data:image/jpeg;base64,AAAA' };
  const data = {
    version: 3,
    users: [{ id: 'u1', name: '接单人A' }, { id: 'u2', name: '接单人B' }],
    coupons: [{ id: 'c1', name: '50-3', amountCents: 300, createdAt: 1 }],
    prices: [{ id: 'p1', service: '排位上星', rank: '星耀', unit: '星', minCents: 1000, maxCents: 2500 }],
    records: [
      {
        id: 'r1', userId: 'u1', date: L.todayYmd(), createdAt: 100,
        service: '排位上星', rank: '星耀', title: '老板号', qty: 3, unit: '星',
        channel: '代练妈妈', channelType: '公共频道',
        amountCents: 3600, feeCents: 400, couponDeductionCents: 0, note: '测试备注'
      },
      {
        id: 'r2', userId: 'u2', date: L.todayYmd(), createdAt: 200,
        service: '陪练', rank: '娱乐', amountCents: 5000, feeCents: 0, couponDeductionCents: 0, voided: true
      }
    ],
    profile
  };
  const summary = {
    id: 2, username: '阿凯', role: 'user', dlId: 'DL-998877', nickname: '阿凯', bio: '只打算位',
    hasAvatar: true, createdAt: now, updatedAt: now, version: 3,
    isFormal: true, accountClass: 'formal', isBanned: false,
    recordCount: 1, voidedCount: 1, amountCents: 3600, feeCents: 400,
    couponDeductionCents: 0, netCents: 3200, couponCount: 1, priceCount: 1, memberCount: 2
  };
  const adminUser = {
    id: 1, username: 'admin', role: 'admin', dlId: '', nickname: '', bio: '',
    hasAvatar: false, createdAt: now, updatedAt: now, version: 0,
    isFormal: false, accountClass: 'guest', isBanned: false,
    recordCount: 0, voidedCount: 0, amountCents: 0, feeCents: 0,
    couponDeductionCents: 0, netCents: 0, couponCount: 0, priceCount: 0, memberCount: 0
  };
  const guestUser = {
    id: 3, username: '游客甲', role: 'user', dlId: '', nickname: '游客甲', bio: '',
    hasAvatar: false, createdAt: now, updatedAt: now, version: 0,
    isFormal: false, accountClass: 'guest', isBanned: false,
    recordCount: 0, voidedCount: 0, amountCents: 0, feeCents: 0,
    couponDeductionCents: 0, netCents: 0, couponCount: 0, priceCount: 0, memberCount: 0,
    deviceBonus: 0, effectiveDeviceRegistrationLimit: 2
  };
  const mock = {
    calls: [], data, profile, users: [adminUser, summary, guestUser], unread: 1, token: 'A'.repeat(43),
    deviceLimit: 2,
    feedback: [{
      id: 31, userId: 2, category: '功能建议', content: '希望增加批量导出功能',
      contact: 'wx-kai-2026', appVersion: '1.6.0', status: 'open', replies: [],
      createdAt: now, updatedAt: now, archived: false, resolvedAt: '', expiresAt: '',
      user: summary
    }],
    feedbackArchive: [],
    welfareLog: [],
    mallApps: [{
      id: 11, name: '阿凯工作室', contact: 'wx-kai-2026', kind: '工作室合作', note: '可以长期供货',
      status: 'pending', adminNote: '', createdAt: now, handledAt: '',
      user: { id: 2, username: '阿凯', role: 'user', badge: 'gold', badgeLabel: '黄金打手' }
    }],
    mallOrders: [{
      id: 21, userId: 2, product: '超凡先锋商城预约单', quantity: 2, contact: 'wx-kai-2026',
      note: '晚上联系', status: 'pending', createdAt: now, handledAt: '',
      user: { id: 2, username: '阿凯', role: 'user', badge: 'gold', badgeLabel: '黄金打手' }
    }],
    ownerToken: 'B'.repeat(43),
    supportSettings: {
      ok: true, aiEnabled: true, aiConfigured: false, humanWaitSeconds: 600, humanOnline: true,
      contact: {
        expedite: '人工客服：企业微信扫码并发送订单号',
        humanContact: '人工客服：企业微信扫码并发送订单号',
        humanOnline: true,
        level2: '',
        level2Online: false,
        qrPath: '/support-contact-qr.png'
      }
    },
    supportThreads: [{
      id: 41, status: 'human', statusLabel: '人工客服处理中', guest: true,
      clientHash: 'abcdef1234', level2Only: false,
      createdAt: now, updatedAt: now, humanRequestedAt: now, level2At: '',
      user: null,
      lastMessage: { role: 'user', content: '问题一直没解决', createdAt: now },
      messages: [
        { id: 1, role: 'user', content: '问题一直没解决', createdAt: now },
        { id: 2, role: 'system', content: '已收到人工客服请求，正在等待人工客服接入。', createdAt: now }
      ]
    }],
    stores: [{
      id: 5, name: '星耀工作室', grade: 'official', gradeLabel: '官方自营',
      description: '官方认证店铺', active: true, productCount: 2, orderCount: 1,
      merchantCount: 1, sortOrder: 10, status: 'normal', statusLabel: '正常营业',
      statusReason: '', recommendWeight: 0, effectiveSortOrder: 10, catalogVisible: true
    }],
    merchants: [{
      id: 61, username: 'shop', storeId: 5, storeName: '星耀工作室', publicId: '99887766',
      status: 'active', user: { id: 61, username: 'shop', publicId: '99887766', isBanned: false }
    }],
    displayLimit: 0,
    shopOrders: [{
      id: 51, orderNo: 'DD51', product: '星耀上分', storeId: 5, storeName: '星耀工作室',
      userId: 2, userPublicId: '87654321', status: 'unpaid', statusLabel: '未付款',
      quantity: 1, priceCents: 5000, totalCents: 5000, contact: 'wx-kai-2026', createdAt: now
    }, {
      id: 52, orderNo: 'DD52', product: '陪练一小时', storeId: 5, storeName: '星耀工作室',
      userId: 2, userPublicId: '87654321', status: 'awaiting_ship', statusLabel: '等待商家发货',
      quantity: 1, priceCents: 3000, totalCents: 3000, contact: 'wx-kai-2026', createdAt: now
    }],
    riskUsers: [{
      id: 71, publicId: '87654321', status: 'open', level: 'warn', levelLabel: '中风险',
      riskScore: 3, eventCount: 2, lastAt: now, lastMessage: 'TypeError: 测试异常',
      reasons: ['runtime: TypeError: 测试异常'],
      recentEvents: [{ id: 1, kind: 'runtime', message: 'TypeError: 测试异常', createdAt: now }]
    }],
    riskEvents: [{
      id: 1, kind: 'runtime', message: 'TypeError: 测试异常',
      detail: 'at app.js:10:2', page: '/mall', appVersion: '1.7.0', createdAt: now
    }],
    disputes: [{
      id: 81, status: 'open', reason: '商品与描述不符', detail: '约定上五颗星，实际只上了三颗星',
      slaLabel: '预计 1-3 个工作日处理', largeAmount: false, createdAt: now,
      orderId: 101, userPublicId: '87654321',
      order: { id: 101, product: '星耀上分', orderNo: 'DD101', totalCents: 5000, userPublicId: '87654321' },
      store: { id: 5, name: '星耀工作室' },
      evidence: [{ id: 11, authorRole: 'user', content: '付款凭证', createdAt: now }]
    }],
    merchantToken: 'C'.repeat(43)
  };
  mock.operationLogs = [{
    id: 2, createdAt: now, level: 'info', levelLabel: '信息', category: '管理员操作',
    action: '保存系统设置', actor: 'admin', actorId: 1, target: '/api/admin/settings',
    detail: 'PUT /api/admin/settings', ip: '127.0.0.1', userAgent: 'AdminTest/1.0', statusCode: 200
  }, {
    id: 1, createdAt: now, level: 'warn', levelLabel: '警告', category: '安全',
    action: '管理员登录失败', actor: 'admin', actorId: null, target: '/api/login',
    detail: '用户名或密码错误', ip: '127.0.0.1', userAgent: 'AdminTest/1.0', statusCode: 0
  }];
  summary.deviceBonus = 0;
  summary.effectiveDeviceRegistrationLimit = mock.deviceLimit;
  mock.guests = [{
    id: 1, publicId: '12345678', createdAt: now, lastSeenAt: now,
    feedbackCount: 1, supportCount: 1
  }];
  mock.inventory = {
    products: [{
      id: 1, name: '王者陪练券', sku: 'INV-001', category: '服务券', unit: '张',
      spec: '规格X', costCents: 1000, priceCents: 2000, stock: 5, lowStock: 2, note: '测试库存',
      accounts: [{ account: '号A', quantity: 3 }, { account: '号B', quantity: 2 }],
      accountCount: 2, accountStock: 5,
      createdAt: now, updatedAt: now
    }],
    documents: [{
      id: 1, kind: 'in', docDate: now, docNo: 'RK-TEST-001', partner: '号A',
      partyFrom: '号A', note: '', totalCents: 5000, void: false,
      source: 'initial', createdAt: now,
      items: [{ productId: 1, productName: '王者陪练券', unit: '张', quantity: 5, unitCents: 1000, amountCents: 5000 }]
    }]
  };
  mock.products = [{
    id: 7, storeId: 5, storeName: '星耀工作室', name: '星耀上分', category: '排位上分',
    priceCents: 5000, unit: '单', stock: 10, trackStock: true, soldUnits: 1,
    totalOrders: 1, salesOrders: 1, sortOrder: 1, active: true, description: '测试商品',
    imageUrl: '', qrAvailable: false
  }];

  mock.fetch = function (url, init) {
    init = init || {};
    const method = String(init.method || 'GET').toUpperCase();
    let body = null;
    if (init.body) {
      try { body = JSON.parse(init.body); } catch (err) { body = null; }
    }
    mock.calls.push({ url, method, body });
    const respond = (status, obj) => Promise.resolve({
      ok: status >= 200 && status < 300,
      status,
      text: () => Promise.resolve(JSON.stringify(obj))
    });
    const parsed = new URL(url, 'https://dadan.local');
    const pathname = parsed.pathname;

    if (method === 'POST' && pathname === '/api/login') {
      if (body && body.username === 'admin' && body.password === 'admin123') {
        return respond(200, { ok: true, token: mock.token, username: 'admin', role: 'admin' });
      }
      if (body && body.username === 'norm' && body.password === 'norm123') {
        return respond(200, { ok: true, token: mock.token, username: 'norm', role: 'user' });
      }
      if (body && body.username === 'shop' && body.password === 'shop123') {
        if (body.portal && body.portal !== 'merchant') {
          return respond(403, { error: '请选择商家登录' });
        }
        return respond(200, {
          ok: true, token: mock.merchantToken, username: 'shop', role: 'merchant',
          publicId: '99887766', storeId: 5, storeName: '星耀工作室'
        });
      }
      if (body && body.username === 'owner_test' && body.password === 'admin123'
          && body.wechat === 'owner_wechat_test' && body.qqEmail === 'owner_test@example.com'
          && body.phoneLast4 === '2468') {
        return respond(200, {
          ok: true, token: mock.ownerToken, username: 'owner_test', role: 'admin'
        });
      }
      return respond(401, { error: '用户名或密码不对' });
    }
    if (method === 'POST' && pathname === '/api/logout') return respond(200, { ok: true });
    if (method === 'GET' && pathname === '/api/admin/overview') {
      return respond(200, {
        ok: true, serverTime: now,
        totals: {
          accountCount: mock.users.length, adminCount: 1, boundDlIdCount: 1, avatarCount: 1,
          recordCount: 1, voidedCount: 1, amountCents: 3600, feeCents: 400,
          couponDeductionCents: 0, netCents: 3200
        },
        storage: {
          limitBytes: 2147483648, dataDirBytes: 104857600, dbBytes: 65536,
          storedDataBytes: 20000, diskFreeBytes: 100000000000, diskTotalBytes: 200000000000,
          percent: 12.3, level: 'ok'
        },
        load: {
          cpuPercent: 42.5, memoryPercent: 55.1, diskPercent: 66.2, percent: 66.2,
          cpuCount: 4, load1: 1.2, memoryUsedBytes: 4294967296, memoryTotalBytes: 8589934592,
          diskUsedBytes: 100000000000, diskTotalBytes: 200000000000, level: 'ok', sampledAt: now
        },
        banPresets: [
          { key: 'risk_10m', label: '风险管控 10分钟', seconds: 600, reason: '风险管控' },
          { key: 'risk_1h', label: '风险管控 1小时', seconds: 3600, reason: '风险管控' },
          { key: 'risk_24h', label: '风险预警 24小时', seconds: 86400, reason: '风险预警' },
          { key: 'maintenance_1h', label: '服务器维护 1小时', seconds: 3600, reason: '服务器维护' },
          { key: 'violation_warning', label: '违规词警告', seconds: 600, reason: '违规词警告' }
        ],
        maxBanSeconds: 315360000,
        deviceRegistrationLimit: mock.deviceLimit,
        feedbackRetentionHours: 168,
        guestTrialDays: 3,
        mailConfigured: false,
        alerts: [{
          id: 1, kind: 'storage', level: 'warn', message: '服务器存储空间接近上限，请检查。',
          createdAt: now, seen: mock.unread === 0
        }],
        unreadAlertCount: mock.unread
      });
    }
    if (method === 'GET' && pathname === '/api/admin/operation-logs') {
      const category = parsed.searchParams.get('category') || '';
      const level = parsed.searchParams.get('level') || '';
      const q = (parsed.searchParams.get('q') || '').toLowerCase();
      const items = mock.operationLogs.filter((item) => {
        if (category && item.category !== category) return false;
        if (level && item.level !== level) return false;
        if (q && ![item.action, item.actor, item.detail, item.ip].join(' ').toLowerCase().includes(q)) return false;
        return true;
      });
      return respond(200, {
        ok: true, items, total: items.length, limit: 150,
        categories: [{ id: '管理员操作', count: 1 }, { id: '安全', count: 1 }],
        levels: [{ id: 'info', label: '信息', count: 1 }, { id: 'warn', label: '警告', count: 1 }],
        serverTime: now
      });
    }
    if (method === 'POST' && pathname === '/api/admin/alerts/read') {
      mock.unread = 0;
      return respond(200, { ok: true });
    }
    if (method === 'GET' && pathname === '/api/admin/users') {
      const q = String(parsed.searchParams.get('q') || '').toLowerCase();
      const offset = Number(parsed.searchParams.get('offset')) || 0;
      const limit = Number(parsed.searchParams.get('limit')) || 50;
      const allItems = mock.users.filter((u) => u.role === 'user').map((u) => Object.assign({}, u, {
        deviceBonus: Number(u.deviceBonus) || 0,
        effectiveDeviceRegistrationLimit: mock.deviceLimit + (Number(u.deviceBonus) || 0)
      }));
      const classes = {
        all: allItems.length,
        formal: allItems.filter((u) => u.isFormal).length,
        guest: allItems.filter((u) => !u.isFormal).length,
        banned: allItems.filter((u) => u.isBanned).length
      };
      const accountClass = String(parsed.searchParams.get('class') || 'all');
      let items = allItems.filter((u) => !q ||
        u.username.toLowerCase().includes(q) ||
        (u.nickname || '').toLowerCase().includes(q) ||
        (u.dlId || '').toLowerCase().includes(q));
      if (accountClass === 'formal') items = items.filter((u) => u.isFormal);
      if (accountClass === 'guest') items = items.filter((u) => !u.isFormal);
      if (accountClass === 'banned') items = items.filter((u) => u.isBanned);
      const total = items.length;
      items = items.slice(offset, offset + limit);
      return respond(200, {
        ok: true, total, limit, offset, users: items, viewer: { id: 1, username: 'admin' },
        classes, onlyRegularUsers: true,
        class: ['formal', 'guest', 'banned'].includes(accountClass) ? accountClass : 'all'
      });
    }
    if (method === 'POST' && pathname === '/api/admin/device-registration-grants') {
      const target = mock.users.find((u) => u.id === Number(body && body.userId));
      if (!target) return respond(404, { error: '这个用户不存在' });
      const delta = Number(body && body.delta);
      if (!Number.isInteger(delta) || delta < 1 || delta > 10) {
        return respond(400, { error: '增加次数需在 1–10 次之间' });
      }
      target.deviceBonus = (Number(target.deviceBonus) || 0) + delta;
      return respond(200, {
        ok: true, userId: target.id, username: target.username, delta,
        deviceBonus: target.deviceBonus, baseLimit: mock.deviceLimit,
        effectiveDeviceRegistrationLimit: mock.deviceLimit + target.deviceBonus
      });
    }
    if (method === 'GET' && pathname === '/api/admin/guests') {
      const q = String(parsed.searchParams.get('q') || '').toLowerCase();
      const items = mock.guests.filter((g) => !q || g.publicId.includes(q));
      return respond(200, {
        ok: true, guests: items, total: items.length, guestTotal: mock.guests.length,
        feedbackTotal: mock.guests.reduce((sum, g) => sum + (Number(g.feedbackCount) || 0), 0),
        supportTotal: mock.guests.reduce((sum, g) => sum + (Number(g.supportCount) || 0), 0)
      });
    }
    if (method === 'GET' && pathname === '/api/admin/inventory') {
      const products = mock.inventory.products.filter((p) => p.active !== false);
      const documents = mock.inventory.documents;
      const lowStockProducts = products.filter((p) => p.lowStock > 0 && p.stock <= p.lowStock);
      const month = now.slice(0, 7);
      const monthlyIn = documents.filter((d) => d.kind === 'in' && String(d.docDate).slice(0, 7) === month);
      const monthlyOut = documents.filter((d) => d.kind === 'out' && String(d.docDate).slice(0, 7) === month);
      return respond(200, {
        ok: true, ownerOnly: true, products, documents,
        stats: {
          productCount: products.length,
          totalStock: products.reduce((sum, p) => sum + p.stock, 0),
          costValueCents: products.reduce((sum, p) => sum + p.stock * p.costCents, 0),
          priceValueCents: products.reduce((sum, p) => sum + p.stock * p.priceCents, 0),
          lowStockCount: lowStockProducts.length,
          monthInboundCents: monthlyIn.reduce((sum, d) => sum + d.totalCents, 0),
          monthInboundDocs: monthlyIn.length,
          monthOutboundCents: monthlyOut.reduce((sum, d) => sum + d.totalCents, 0),
          monthOutboundDocs: monthlyOut.length
        },
        reports: {
          categories: [{ name: '服务券', productCount: products.length, stock: 5, costValueCents: 5000, priceValueCents: 10000 }],
          topProducts: products.slice().sort((a, b) => b.stock * b.priceCents - a.stock * a.priceCents),
          monthly: [{ label: month, inboundCents: 5000, outboundCents: 0, inboundDocs: 1, outboundDocs: 0 }]
        },
        lowStockProducts, recentDocuments: documents.slice(0, 6)
      });
    }
    if (method === 'GET' && pathname === '/api/admin/inventory/export') {
      return respond(200, {
        ok: true, format: 'jingji-inventory', version: 1, exportedAt: now,
        products: mock.inventory.products, documents: mock.inventory.documents
      });
    }
    if (method === 'POST' && pathname === '/api/admin/inventory/products') {
      const product = {
        id: 100 + mock.inventory.products.length, name: body.name, sku: body.sku || '',
        category: body.category || '默认', unit: body.unit || '件',
        costCents: Number(body.costCents) || 0, priceCents: Number(body.priceCents) || 0,
        stock: Number(body.initialStock) || 0, lowStock: Number(body.lowStock) || 0,
        note: body.note || '', createdAt: now, updatedAt: now
      };
      mock.inventory.products.push(product);
      return respond(200, { ok: true, product });
    }
    if (method === 'POST' && pathname === '/api/admin/inventory/documents') {
      const items = (body.items || []).map((line) => {
        const product = mock.inventory.products.find((p) => p.id === Number(line.productId));
        const quantity = Number(line.quantity);
        const unitCents = Number(line.unitCents) || (product ? product.costCents : 0);
        if (product && body.kind === 'in') product.stock += quantity;
        if (product && body.kind === 'out') product.stock -= quantity;
        return {
          productId: Number(line.productId), productName: product ? product.name : '',
          unit: product ? product.unit : '', quantity, unitCents, amountCents: quantity * unitCents
        };
      });
      const doc = {
        id: 100 + mock.inventory.documents.length, kind: body.kind, docDate: body.date || now,
        partner: body.partner || '', note: body.note || '',
        totalCents: items.reduce((sum, item) => sum + item.amountCents, 0),
        source: 'manual', createdAt: now, items
      };
      mock.inventory.documents.push(doc);
      return respond(200, { ok: true, document: doc });
    }
    if (method === 'POST' && pathname === '/api/admin/inventory/import') {
      return respond(200, { ok: true, productCount: 1, documentCount: 1, replaced: !!body.replace });
    }
    if (method === 'GET' && pathname === '/api/admin/mall-products') {
      return respond(200, {
        ok: true, items: mock.products, accounts: [], totals: {},
        displayLimit: Number(mock.displayLimit) || 0,
        service: { status: 'open', label: '正常营业', note: '' }
      });
    }
    if (method === 'POST' && pathname === '/api/admin/mall-products/layout') {
      const order = Array.isArray(body && body.order) ? body.order.map(Number) : [];
      mock.products.sort((a, b) => {
        const ai = order.indexOf(Number(a.id));
        const bi = order.indexOf(Number(b.id));
        return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi);
      });
      mock.displayLimit = Math.max(0, Number(body && body.displayLimit) || 0);
      return respond(200, {
        ok: true, count: order.length, displayLimit: mock.displayLimit
      });
    }
    if (method === 'POST' && pathname === '/api/admin/mall-products') {
      const created = {
        id: 200 + mock.products.length, storeId: body.storeId || 5, storeName: '星耀工作室',
        name: body.name, category: body.category || '', priceCents: body.priceCents || 0,
        unit: body.unit || '件', stock: (body.stockDistribution || []).reduce((sum, row) => sum + Number(row.quantity || 0), 0),
        trackStock: !!body.trackStock, soldUnits: 0, totalOrders: 0, salesOrders: 0,
        sortOrder: body.sortOrder || 0, active: !!body.active, description: body.description || '',
        imageUrl: '', qrAvailable: false
      };
      mock.products.push(created);
      return respond(200, { ok: true, item: created });
    }
    if (method === 'GET' && (/^\/api\/admin\/users\/\d+$/).test(pathname)) {
      const id = Number(pathname.split('/').pop());
      const user = mock.users.find((u) => u.id === id);
      return respond(200, { ok: true, user, data: id === 2 ? mock.data : { users: [], coupons: [], prices: [], records: [] } });
    }
    if (method === 'POST' && (/^\/api\/admin\/users\/\d+\/reset-password$/).test(pathname)) {
      return respond(200, { ok: true });
    }
    if (method === 'DELETE' && (/^\/api\/admin\/users\/\d+$/).test(pathname)) {
      const id = Number(pathname.split('/').pop());
      mock.users = mock.users.filter((u) => u.id !== id);
      return respond(200, { ok: true });
    }
    if (method === 'POST' && pathname === '/api/account/password') {
      if (body && body.oldPassword === 'admin123') return respond(200, { ok: true });
      return respond(400, { error: '原密码不对' });
    }
    if (method === 'PUT' && pathname === '/api/admin/settings') {
      const limit = Number(body && body.deviceRegistrationLimit);
      if (!Number.isInteger(limit) || limit < 1 || limit > 10) {
        return respond(400, { error: '设备注册上限需在 1–10 次之间' });
      }
      mock.deviceLimit = limit;
      return respond(200, { ok: true, deviceRegistrationLimit: limit, maxDeviceRegistrationLimit: 10 });
    }
    if (method === 'GET' && pathname === '/api/admin/feedback') {
      const status = String(parsed.searchParams.get('status') || 'open');
      const q = String(parsed.searchParams.get('q') || '').toLowerCase();
      let items = status === 'resolved' ? mock.feedbackArchive : mock.feedback.filter((item) => !item.archived);
      if (q) {
        items = items.filter((item) => String(item.content || '').toLowerCase().includes(q) ||
          String(item.contact || '').toLowerCase().includes(q));
      }
      return respond(200, {
        ok: true, items: items.slice(), status,
        openCount: mock.feedback.length, resolvedCount: mock.feedbackArchive.length,
        retentionHours: 168, mailConfigured: false
      });
    }
    if (method === 'POST' && (/^\/api\/admin\/feedback\/\d+\/reply$/).test(pathname)) {
      const id = Number(pathname.split('/')[4]);
      const item = mock.feedback.find((entry) => entry.id === id);
      if (!item) return respond(409, { error: '这条反馈已完成并压缩归档，不能再回复' });
      item.replies.push({ text: body.reply, by: 'admin', at: now });
      item.status = 'replied';
      if (body && body.resolve) {
        item.archived = true;
        item.status = 'resolved';
        item.resolvedAt = now;
        item.expiresAt = new Date(Date.now() + 168 * 3600 * 1000).toISOString();
        mock.feedback = mock.feedback.filter((entry) => entry.id !== id);
        mock.feedbackArchive.push(item);
      }
      return respond(200, {
        ok: true, archived: !!(body && body.resolve),
        resolvedAt: item.resolvedAt, expiresAt: item.expiresAt, retentionHours: 168
      });
    }
    if (method === 'GET' && pathname === '/api/admin/welfare') {
      return respond(200, { ok: true, items: mock.welfareLog.slice().reverse(), mailConfigured: false });
    }
    if (method === 'POST' && pathname === '/api/admin/welfare') {
      const target = mock.users.find((entry) => entry.id === Number(body && body.userId));
      mock.welfareLog.push({
        id: 101 + mock.welfareLog.length, userId: Number(body.userId), username: target ? target.username : '',
        title: body.title, content: body.content, vipDays: Number(body.vipDays) || 0,
        createdAt: now, read: false, emailTo: '', emailStatus: 'none'
      });
      return respond(200, {
        ok: true, broadcast: false, recipientCount: 1, vipDays: Number(body.vipDays) || 0,
        delivery: 'inApp', sendEmail: false, mailConfigured: false,
        emailCounts: { queued: 0, unconfigured: 0, skipped: 0, none: 1 }
      });
    }
    if (method === 'POST' && (/^\/api\/admin\/users\/\d+\/ban$/).test(pathname)) {
      const id = Number(pathname.split('/')[4]);
      const target = mock.users.find((entry) => entry.id === id);
      if (!target) return respond(404, { error: '这个账号不存在' });
      const seconds = Number(body && body.durationSeconds) || 0;
      target.isBanned = seconds > 0;
      target.banReason = seconds > 0 ? String(body.reason || '') : '';
      target.bannedUntil = seconds > 0 ? new Date(Date.now() + seconds * 1000).toISOString() : '';
      return respond(200, { ok: true, user: target, bannedUntil: target.bannedUntil });
    }
    if (method === 'GET' && pathname === '/api/admin/mall-applications') {
      const counts = { pending: 0, handled: 0 };
      mock.mallApps.forEach((item) => { counts[item.status] = (counts[item.status] || 0) + 1; });
      return respond(200, { ok: true, items: mock.mallApps, counts });
    }
    if (method === 'GET' && pathname === '/api/admin/mall-orders') {
      if (parsed.searchParams.get('status')) {
        return respond(200, { ok: true, items: mock.shopOrders });
      }
      return respond(200, { ok: true, items: mock.mallOrders });
    }
    if (method === 'POST' && (/^\/api\/admin\/mall-orders\/\d+\/action$/).test(pathname)) {
      const id = Number(pathname.split('/')[4]);
      const item = mock.shopOrders.find((order) => order.id === id);
      if (!item) return respond(404, { error: '订单不存在' });
      const action = String(body && body.action || '');
      const next = { confirm_payment: 'awaiting_ship', ship: 'shipped', complete: 'completed', cancel: 'canceled' }[action];
      if (!next) return respond(400, { error: '无效订单操作' });
      item.status = next;
      item.statusLabel = {
        unpaid: '未付款', awaiting_ship: '等待商家发货', shipped: '发货成功',
        completed: '已完成', canceled: '已取消'
      }[next];
      if (body && body.adminNote) item.adminNote = body.adminNote;
      if (body && body.trackingInfo) item.trackingInfo = body.trackingInfo;
      return respond(200, { ok: true, item });
    }
    if (method === 'GET' && pathname === '/api/admin/mall-stores') {
      return respond(200, { ok: true, items: mock.stores });
    }
    if (method === 'POST' && pathname === '/api/admin/mall-stores') {
      const store = {
        id: 500 + mock.stores.length, name: body.name, grade: body.grade || 'new',
        gradeLabel: ({ official: '官方自营', recommended: '高评推荐', new: '新店初到' })[body.grade] || '新店初到',
        description: body.description || '', active: body.active !== false,
        sortOrder: Number(body.sortOrder) || 0, productCount: 0, orderCount: 0, merchantCount: 0
      };
      mock.stores.push(store);
      return respond(200, { ok: true, item: store });
    }
    if (method === 'PUT' && (/^\/api\/admin\/mall-stores\/\d+$/).test(pathname)) {
      const id = Number(pathname.split('/').pop());
      const store = mock.stores.find((item) => item.id === id);
      if (!store) return respond(404, { error: '店铺不存在' });
      Object.assign(store, body || {});
      return respond(200, { ok: true, item: store });
    }
    if (method === 'DELETE' && (/^\/api\/admin\/mall-stores\/\d+$/).test(pathname)) {
      const id = Number(pathname.split('/').pop());
      mock.stores = mock.stores.filter((item) => item.id !== id);
      return respond(200, { ok: true });
    }
    if (method === 'POST' && (/^\/api\/admin\/mall-stores\/\d+\/moderation$/.test(pathname))) {
      const id = Number(pathname.split('/')[4]);
      const store = mock.stores.find((item) => item.id === id);
      if (!store) return respond(404, { error: '店铺不存在' });
      const action = body && body.action;
      if (action === 'ban') {
        store.status = 'banned'; store.statusLabel = '已封禁'; store.statusReason = body.reason || '';
      } else if (action === 'limit') {
        store.status = 'limited'; store.statusLabel = '限制下架'; store.statusReason = body.reason || '';
      } else if (action === 'restore') {
        store.status = 'normal'; store.statusLabel = '正常营业'; store.statusReason = '';
      } else if (action === 'demote') {
        store.recommendWeight = Math.max(-999, Number(store.recommendWeight || 0) - 50);
      } else if (action === 'reset_rank') {
        store.recommendWeight = 0;
      }
      store.effectiveSortOrder = Number(store.sortOrder || 0) + Number(store.recommendWeight || 0);
      store.catalogVisible = !!(store.active && store.status === 'normal');
      return respond(200, { ok: true, item: store });
    }
    if (method === 'GET' && pathname === '/api/admin/merchants') {
      return respond(200, { ok: true, items: mock.merchants });
    }
    if (method === 'POST' && pathname === '/api/admin/merchants') {
      const store = mock.stores.find((item) => item.id === Number(body.storeId)) ||
        mock.stores.find((item) => item.name === body.storeName);
      const merchant = {
        id: 600 + mock.merchants.length, username: body.username,
        storeId: store ? store.id : 0, storeName: store ? store.name : (body.storeName || ''),
        publicId: '6655' + String(mock.merchants.length).padStart(4, '0'), status: 'active',
        user: { id: 600 + mock.merchants.length, username: body.username, isBanned: false }
      };
      mock.merchants.push(merchant);
      return respond(200, { ok: true, user: merchant.user, merchant });
    }
    if (method === 'POST' && pathname === '/api/admin/users') {
      const user = Object.assign({}, adminUser, {
        id: 300 + mock.users.length, username: body.username, role: 'user', publicId: '11223344',
        accountClass: 'formal', isFormal: true
      });
      mock.users.push(user);
      return respond(200, { ok: true, user });
    }
    if (method === 'GET' && pathname === '/api/admin/risk-users') {
      const status = String(parsed.searchParams.get('status') || 'open');
      const q = String(parsed.searchParams.get('q') || '').toLowerCase();
      const items = mock.riskUsers.filter((item) => {
        const statusOk = status === 'all' || item.status === status;
        const qOk = !q || String(item.publicId || '').includes(q) ||
          String(item.lastMessage || '').toLowerCase().includes(q);
        return statusOk && qOk;
      });
      return respond(200, {
        ok: true, items,
        counts: {
          open: mock.riskUsers.filter((item) => item.status === 'open').length,
          cleared: mock.riskUsers.filter((item) => item.status === 'cleared').length
        }
      });
    }
    if (method === 'GET' && (/^\/api\/admin\/risk-users\/\d+\/events$/).test(pathname)) {
      return respond(200, { ok: true, events: mock.riskEvents });
    }
    if (method === 'POST' && (/^\/api\/admin\/risk-users\/\d+\/clear$/).test(pathname)) {
      const id = Number(pathname.split('/')[4]);
      const item = mock.riskUsers.find((risk) => risk.id === id);
      if (!item) return respond(404, { error: '风险用户不存在' });
      item.status = body && body.action === 'reopen' ? 'open' : 'cleared';
      return respond(200, { ok: true });
    }
    if (method === 'GET' && pathname === '/api/admin/disputes') {
      const status = String(parsed.searchParams.get('status') || 'open');
      const items = mock.disputes.filter((item) => status === 'all' || item.status === status);
      return respond(200, { ok: true, items, counts: {} });
    }
    if (method === 'POST' && (/^\/api\/admin\/disputes\/\d+\/evidence$/).test(pathname)) {
      const id = Number(pathname.split('/')[4]);
      const item = mock.disputes.find((dispute) => dispute.id === id);
      if (!item) return respond(404, { error: '争议不存在' });
      item.evidence.push({ id: 100 + item.evidence.length, authorRole: 'admin', content: body.content, createdAt: now });
      return respond(200, { ok: true, item });
    }
    if (method === 'POST' && (/^\/api\/admin\/disputes\/\d+\/resolve$/).test(pathname)) {
      const id = Number(pathname.split('/')[4]);
      const item = mock.disputes.find((dispute) => dispute.id === id);
      if (!item) return respond(404, { error: '争议不存在' });
      item.status = 'resolved';
      item.resolutionAction = body.action;
      item.resolution = body.resolution;
      return respond(200, { ok: true, item });
    }
    if (method === 'POST' && (/^\/api\/admin\/mall-applications\/\d+\/handle$/).test(pathname)) {
      const id = Number(pathname.split('/')[4]);
      mock.mallApps.forEach((item) => {
        if (item.id === id) {
          item.status = body && body.status === 'handled' ? 'handled' : 'pending';
          item.handledAt = item.status === 'handled' ? now : '';
        }
      });
      return respond(200, { ok: true });
    }
    if (method === 'POST' && (/^\/api\/admin\/mall-orders\/\d+\/handle$/).test(pathname)) {
      const id = Number(pathname.split('/')[4]);
      mock.mallOrders.forEach((item) => {
        if (item.id === id) {
          item.status = body && body.status ? String(body.status) : 'pending';
          item.statusLabel = {
            pending: '待处理', paid: '已付款', processing: '处理中',
            completed: '已完成', canceled: '已取消'
          }[item.status] || item.status;
          item.handledAt = item.status === 'completed' ? now : '';
        }
      });
      return respond(200, { ok: true });
    }
    if (pathname === '/api/admin/support/settings') {
      if (method === 'GET') {
        return respond(200, Object.assign({}, mock.supportSettings, { canManageLevel2: false }));
      }
      if (method === 'POST') {
        if (body && Object.prototype.hasOwnProperty.call(body, 'expediteContact')) {
          mock.supportSettings.contact.expedite = String(body.expediteContact || '');
          mock.supportSettings.contact.humanContact = String(body.expediteContact || '');
        }
        if (body && Object.prototype.hasOwnProperty.call(body, 'aiEnabled')) {
          mock.supportSettings.aiEnabled = !!body.aiEnabled;
        }
        if (body && Object.prototype.hasOwnProperty.call(body, 'humanOnline')) {
          mock.supportSettings.humanOnline = !!body.humanOnline;
          mock.supportSettings.contact.humanOnline = !!body.humanOnline;
        }
        if (body && Object.prototype.hasOwnProperty.call(body, 'level2Online')) {
          mock.supportSettings.humanOnline = !!body.level2Online;
          mock.supportSettings.contact.humanOnline = !!body.level2Online;
        }
        return respond(200, Object.assign({}, mock.supportSettings, { canManageLevel2: false }));
      }
    }
    if (method === 'GET' && pathname === '/api/admin/support/threads') {
      return respond(200, {
        ok: true, items: mock.supportThreads, counts: { waiting: 0, human: 1, ai: 0, closed: 0 },
        aiEnabled: true, aiConfigured: false, humanWaitSeconds: 600, canManageLevel2: false
      });
    }
    if (method === 'GET' && pathname === '/api/admin/support/threads/41') {
      return respond(200, Object.assign({}, mock.supportThreads[0], {
        level2Only: false, canReply: true
      }));
    }
    if (method === 'POST' && pathname === '/api/admin/support/threads/41/reply') {
      mock.supportThreads[0].messages.push({
        id: 3 + mock.supportThreads[0].messages.length, role: 'admin',
        content: String(body && body.content || ''), createdAt: now
      });
      mock.supportThreads[0].status = 'human';
      return respond(200, { ok: true });
    }
    if (method === 'POST' && pathname === '/api/admin/support/threads/41/close') {
      mock.supportThreads[0].status = 'closed';
      return respond(200, { ok: true });
    }
    return respond(404, { error: '接口不存在' });
  };
  return mock;
}

function createApp(mock) {
  const dom = new JSDOM(HTML, {
    url: 'https://dadan.local/admin/',
    runScripts: 'outside-only',
    pretendToBeVisual: true
  });
  const w = dom.window;
  w.scrollTo = function () {};
  w.localStorage.setItem('jingji.autoUpdate', '0');
  w.fetch = mock.fetch;
  w.eval(LOGIC);
  w.eval(PAYQR);
  w.eval(ADMIN);
  return { dom, w, d: w.document };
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

async function main() {
  await test('管理端登录：普通账号被拒绝，管理员进入仪表盘', async () => {
    const mock = createMock();
    const { dom, w, d } = createApp(mock);
    assert.match(el(d, '#loginView').textContent, /管理员登录/);
    assert.equal(el(d, '#appView').hidden, true);

    setInput(w, '#loginUser', 'norm');
    setInput(w, '#loginPass', 'norm123');
    click(d, '#loginBtn');
    await waitFor(() => /不是管理员/.test(el(d, '#loginError').textContent));
    assert.equal(el(d, '#appView').hidden, true);

    setInput(w, '#loginUser', 'admin');
    setInput(w, '#loginPass', 'admin123');
    click(d, '#loginBtn');
    await waitFor(() => !el(d, '#appView').hidden && d.querySelectorAll('#usersArea .user-card').length === 2);
    assert.match(el(d, '#main').textContent, /服务器数据总览/);
    assert.match(el(d, '#alertArea').textContent, /管理员预警/);
    assert.match(el(d, '#statsArea').textContent, /服务器存储空间/);
    assert.match(el(d, '#statsArea').textContent, /净收入合计/);
    assert.match(el(d, '#whoami').textContent, /管理员 · admin/);
    dom.window.close();
  });

  await test('管理端显示服务器负荷、折叠账号并支持正式/游客筛选', async () => {
    const mock = createMock();
    const { dom, w, d } = createApp(mock);
    setInput(w, '#loginUser', 'admin');
    setInput(w, '#loginPass', 'admin123');
    click(d, '#loginBtn');
    await waitFor(() => d.querySelectorAll('#usersArea .user-card').length === 2);

    assert.match(el(d, '#statsArea').textContent, /服务器当前负荷/);
    assert.match(el(d, '#statsArea').textContent, /综合负荷/);
    assert.match(el(d, '#statsArea').textContent, /CPU/);
    assert.match(el(d, '#statsArea').textContent, /采样时间/);
    assert.match(el(d, '#dataArea').textContent, /按用户增加设备次数/);
    assert.match(el(d, '#dataArea').textContent, /默认每台手机允许注册 2 次/);
    assert.equal(d.querySelector('#deviceLimitInput'), null);
    assert.ok(el(d, '#deviceGrantUser'));
    assert.ok(el(d, '#deviceGrantDelta'));
    assert.match(el(d, '#dataArea').textContent, /168 小时后自动清除/);

    const cards = d.querySelectorAll('#usersArea details.user-card.compact');
    assert.equal(cards.length, 2);
    assert.equal(cards[0].open, false);
    const classTabs = Array.from(d.querySelectorAll('#usersArea .class-tab')).map((node) => node.textContent);
    assert.equal(classTabs.length, 4);
    assert.ok(classTabs.some((text) => /全部普通用户/.test(text)));
    assert.ok(classTabs.some((text) => /已绑邮箱/.test(text)));
    assert.ok(classTabs.some((text) => /未绑定邮箱/.test(text)));

    click(d, '#usersArea [data-action="user-class"][data-class="formal"]');
    await waitFor(() => d.querySelectorAll('#usersArea .user-card').length === 1 &&
      /@阿凯/.test(el(d, '#usersArea').textContent));
    const formalCall = mock.calls.filter((call) => call.method === 'GET' &&
      call.url.indexOf('/api/admin/users?') === 0).pop();
    assert.match(formalCall.url, /class=formal/);
    assert.doesNotMatch(el(d, '#usersArea').textContent, /@admin/);

    click(d, '#usersArea [data-action="user-class"][data-class="guest"]');
    await waitFor(() => d.querySelectorAll('#usersArea .user-card').length === 1 &&
      /@游客甲/.test(el(d, '#usersArea').textContent));
    assert.match(el(d, '#usersArea').textContent, /未绑定邮箱/);
    assert.doesNotMatch(el(d, '#usersArea').textContent, /@admin/);

    setInput(w, '#deviceGrantUser', '2');
    el(d, '#deviceGrantDelta').value = '3';
    click(d, '[data-action="grant-device-registration"]');
    await waitFor(() => mock.users.find((user) => user.id === 2).deviceBonus === 3);
    const grantCall = mock.calls.filter((call) => call.method === 'POST' &&
      call.url === '/api/admin/device-registration-grants').pop();
    assert.ok(grantCall);
    assert.equal(grantCall.body.userId, 2);
    assert.equal(grantCall.body.delta, 3);
    await waitFor(() => /增加 3 次注册额度/.test(el(d, '#dataArea').textContent));
    assert.match(el(d, '#dataArea').textContent, /总共可注册 5 次/);
    assert.match(el(d, '#toast').textContent, /已增加该设备的注册次数/);
    dom.window.close();
  });

  await test('管理端搜索、查看账号详情、重置密码和删除账号', async () => {
    const mock = createMock();
    const { dom, w, d } = createApp(mock);
    setInput(w, '#loginUser', 'admin');
    setInput(w, '#loginPass', 'admin123');
    click(d, '#loginBtn');
    await waitFor(() => d.querySelectorAll('#usersArea .user-card').length === 2);

    setInput(w, '#usersSearch', '阿凯');
    await waitFor(() => d.querySelectorAll('#usersArea .user-card').length === 1);
    const searchCall = mock.calls.filter((call) => call.method === 'GET' && call.url.indexOf('/api/admin/users?') === 0).pop();
    assert.match(searchCall.url, /q=/);

    click(d, '#usersArea [data-action="open-user"][data-user-id="2"]');
    await waitFor(() => /只打算位/.test(el(d, '#main').textContent));
    assert.match(el(d, '#main').textContent, /账单记录（2）/);
    assert.match(el(d, '#main').textContent, /测试备注/);
    assert.match(el(d, '#main').textContent, /DL-998877/);
    assert.match(el(d, '#main').textContent, /已作废/);

    click(d, '#main [data-action="open-reset"]');
    await waitFor(() => !el(d, '#modalRoot').hidden);
    setInput(w, '#resetPass1', 'newpass123');
    setInput(w, '#resetPass2', 'newpass123');
    click(d, '#modalConfirm');
    await waitFor(() => el(d, '#modalRoot').hidden);
    assert.ok(mock.calls.some((call) => call.method === 'POST' && /\/api\/admin\/users\/2\/reset-password$/.test(call.url)));

    click(d, '#main [data-action="delete-user"]');
    await waitFor(() => !el(d, '#modalRoot').hidden);
    assert.match(el(d, '#modalBody').textContent, /无法恢复/);
    click(d, '#modalConfirm');
    await waitFor(() => el(d, '#modalRoot').hidden);
    assert.ok(mock.calls.some((call) => call.method === 'DELETE' && /\/api\/admin\/users\/2$/.test(call.url)));

    assert.equal(d.querySelector('.alert-body').hidden, true);
    click(d, '[data-action="toggle-alerts"]');
    await waitFor(() => !d.querySelector('.alert-body').hidden);
    click(d, '[data-action="read-alerts"]');
    await waitFor(() => mock.unread === 0);
    dom.window.close();
  });

  await test('管理端回复反馈并可完成压缩归档', async () => {
    const mock = createMock();
    const { dom, w, d } = createApp(mock);
    setInput(w, '#loginUser', 'admin');
    setInput(w, '#loginPass', 'admin123');
    click(d, '#loginBtn');
    await waitFor(() => d.querySelectorAll('#usersArea .user-card').length === 2);

    click(d, '[data-action="switch-view"][data-view="feedback"]');
    await waitFor(() => /希望增加批量导出功能/.test(el(d, '#feedbackArea').textContent));
    assert.match(el(d, '#main').textContent, /保留 168 小时后自动清除/);
    assert.match(el(d, '#feedbackArea').textContent, /wx-kai-2026/);
    assert.match(el(d, '#feedbackArea').textContent, /功能建议/);
    assert.match(el(d, '#feedbackArea').textContent, /@阿凯/);

    click(d, '#feedbackArea [data-action="reply-feedback"][data-resolve="1"]');
    await waitFor(() => !el(d, '#modalRoot').hidden);
    assert.match(el(d, '#modalTitle').textContent, /回复并完成反馈/);
    setInput(w, '#feedbackReplyText', '已记录，会尽快安排');
    click(d, '#modalConfirm');
    await waitFor(() => mock.feedbackArchive.length === 1);
    await waitFor(() => el(d, '#modalRoot').hidden && mock.feedback.length === 0);
    const call = mock.calls.filter((entry) => entry.method === 'POST' &&
      /\/api\/admin\/feedback\/31\/reply$/.test(entry.url)).pop();
    assert.ok(call);
    assert.equal(call.body.reply, '已记录，会尽快安排');
    assert.equal(call.body.resolve, true);
    await waitFor(() => /暂时没有反馈/.test(el(d, '#feedbackArea').textContent));

    click(d, '#feedbackTabs [data-action="feedback-status"][data-status="resolved"]');
    await waitFor(() => /希望增加批量导出功能/.test(el(d, '#feedbackArea').textContent));
    assert.match(el(d, '#feedbackArea').textContent, /已归档/);
    assert.match(el(d, '#feedbackArea').textContent, /自动清除/);
    assert.match(el(d, '#feedbackArea').textContent, /已记录，会尽快安排/);
    dom.window.close();
  });

  await test('管理端可发送站内福利且不再发送邮件', async () => {
    const mock = createMock();
    const { dom, w, d } = createApp(mock);
    setInput(w, '#loginUser', 'admin');
    setInput(w, '#loginPass', 'admin123');
    click(d, '#loginBtn');
    await waitFor(() => d.querySelectorAll('#usersArea .user-card').length === 2);

    click(d, '[data-action="switch-view"][data-view="welfare"]');
    await waitFor(() => d.querySelectorAll('#welfareUsersArea .user-pick').length === 2);
    assert.match(el(d, '#welfareMailNote').textContent, /只发送到用户 App 内的「消息通知」/);
    assert.match(el(d, '#welfareMailNote').textContent, /不会发送 QQ、163 或其他邮件/);
    assert.equal(d.querySelector('#welfareSendEmail'), null);
    click(d, '#welfareUsersArea [data-action="pick-welfare-user"][data-user-id="2"]');
    await waitFor(() => /阿凯/.test(el(d, '#welfareSelected').textContent));

    setInput(w, '#welfareTitle', '版本福利');
    setInput(w, '#welfareContent', '感谢使用，赠送 7 天 VIP');
    setInput(w, '#welfareVipDays', '7');
    click(d, '[data-action="send-welfare"]');
    await waitFor(() => mock.welfareLog.length === 1);
    await waitFor(() => /已发送站内消息给 1 个账号/.test(el(d, '#toast').textContent));
    const call = mock.calls.filter((entry) => entry.method === 'POST' &&
      entry.url === '/api/admin/welfare').pop();
    assert.ok(call);
    assert.equal(call.body.userId, 2);
    assert.equal(call.body.title, '版本福利');
    assert.equal(call.body.vipDays, 7);
    assert.equal(call.body.sendEmail, undefined);
    assert.match(el(d, '#toast').textContent, /不发邮件/);
    await waitFor(() => /版本福利/.test(el(d, '#welfareLogArea').textContent));
    assert.match(el(d, '#welfareLogArea').textContent, /站内消息/);
    assert.match(el(d, '#welfareLogArea').textContent, /未读/);
    dom.window.close();
  });

  await test('管理端封禁弹窗包含预设并自动填充时长', async () => {
    const mock = createMock();
    const { dom, w, d } = createApp(mock);
    setInput(w, '#loginUser', 'admin');
    setInput(w, '#loginPass', 'admin123');
    click(d, '#loginBtn');
    await waitFor(() => d.querySelectorAll('#usersArea .user-card').length === 2);

    click(d, '#usersArea [data-action="open-user"][data-user-id="2"]');
    await waitFor(() => d.querySelector('#main [data-action="ban-user"]'));
    click(d, '#main [data-action="ban-user"]');
    await waitFor(() => !el(d, '#modalRoot').hidden);
    assert.match(el(d, '#modalBody').textContent, /最长 3650 天/);
    const preset = el(d, '#banPreset');
    assert.equal(preset.options.length, 6);
    preset.value = 'risk_24h';
    preset.dispatchEvent(new w.Event('change', { bubbles: true }));
    assert.equal(el(d, '#banAmount').value, '86400');
    assert.equal(el(d, '#banUnit').value, '1');
    assert.equal(el(d, '#banReason').value, '风险预警');

    click(d, '#modalConfirm');
    await waitFor(() => mock.users.find((user) => user.id === 2).isBanned === true);
    await waitFor(() => el(d, '#modalRoot').hidden);
    const call = mock.calls.filter((entry) => entry.method === 'POST' &&
      /\/api\/admin\/users\/2\/ban$/.test(entry.url)).pop();
    assert.ok(call);
    assert.equal(call.body.durationSeconds, 86400);
    assert.equal(call.body.preset, 'risk_24h');
    assert.equal(call.body.reason, '风险预警');
    await waitFor(() => d.querySelector('#main [data-action="unban-user"]'));
    assert.match(el(d, '#main').textContent, /封禁至/);
    dom.window.close();
  });

  await test('管理端可修改自己的密码', async () => {
    const mock = createMock();
    const { dom, w, d } = createApp(mock);
    setInput(w, '#loginUser', 'admin');
    setInput(w, '#loginPass', 'admin123');
    click(d, '#loginBtn');
    await waitFor(() => d.querySelectorAll('#usersArea .user-card').length === 2);
    click(d, '[data-action="change-my-password"]');
    await waitFor(() => !el(d, '#modalRoot').hidden);
    setInput(w, '#adminOldPass', 'admin123');
    setInput(w, '#adminNewPass1', 'newadmin456');
    setInput(w, '#adminNewPass2', 'newadmin456');
    click(d, '#modalConfirm');
    await waitFor(() => el(d, '#modalRoot').hidden);
    const call = mock.calls.filter((c) => c.method === 'POST' && c.url === '/api/account/password').pop();
    assert.ok(call);
    assert.equal(call.body.oldPassword, 'admin123');
    assert.equal(call.body.newPassword, 'newadmin456');
    assert.match(el(d, '#toast').textContent, /管理员密码已修改/);
    dom.window.close();
  });

  await test('登录过期会自动回到登录页', async () => {
    const mock = createMock();
    const { dom, w, d } = createApp(mock);
    setInput(w, '#loginUser', 'admin');
    setInput(w, '#loginPass', 'admin123');
    click(d, '#loginBtn');
    await waitFor(() => !el(d, '#appView').hidden);
    mock.fetch = function () {
      return Promise.resolve({
        ok: false,
        status: 401,
        text: () => Promise.resolve(JSON.stringify({ error: '登录已过期，请重新登录' }))
      });
    };
    w.fetch = mock.fetch;
    click(d, '[data-action="refresh-all"]');
    await waitFor(() => !el(d, '#loginView').hidden);
    assert.match(el(d, '#loginError').textContent, /登录已过期/);
    dom.window.close();
  });

  await test('管理端可查看合作入驻申请和商城预约订单并处理', async () => {
    const mock = createMock();
    const { dom, w, d } = createApp(mock);
    setInput(w, '#loginUser', 'admin');
    setInput(w, '#loginPass', 'admin123');
    click(d, '#loginBtn');
    await waitFor(() => d.querySelectorAll('#usersArea .user-card').length === 2);
    click(d, '[data-action="switch-view"][data-view="mall"]');
    await waitFor(() => /阿凯工作室/.test(el(d, '#main').textContent));
    assert.equal(d.querySelectorAll('#mallTabs').length, 1);
    assert.match(el(d, '#main').textContent, /合作入驻申请/);
    assert.match(el(d, '#main').textContent, /微信扫码进入商城/);
    const mallQr = d.querySelector('.mall-entry-panel .mall-entry-qr');
    assert.ok(mallQr);
    assert.equal(mallQr.getAttribute('src'), '/mall-qr.png?v=1.9.0');
    assert.equal(mallQr.getAttribute('alt'), '微信扫码进入超凡先锋商城');
    assert.ok(d.querySelector('.mall-entry-panel #openMallPreview[href="/?tab=mall&preview=1"]'));
    assert.ok(d.querySelector('.mall-entry-panel a[download]'));
    assert.equal(
      d.querySelector('.mall-entry-link input').value,
      'https://jingji-dadan.go.altare.global/mall'
    );
    assert.match(el(d, '#main').textContent, /联系方式：wx-kai-2026/);
    assert.match(el(d, '#main').textContent, /合作说明：可以长期供货/);
    assert.match(el(d, '#main').textContent, /@阿凯/);

    click(d, '#main [data-action="mall-apply-handle"][data-id="11"]');
    await waitFor(() => mock.mallApps[0].status === 'handled');
    await waitFor(() => /恢复待处理/.test(el(d, '#main').textContent));
    const appCall = mock.calls.filter((call) => call.method === 'POST' && /mall-applications\/11\/handle$/.test(call.url)).pop();
    assert.ok(appCall);
    assert.equal(appCall.body.status, 'handled');

    click(d, '#mallTabs [data-action="mall-tab"][data-tab="orders"]');
    await waitFor(() => /超凡先锋商城预约单/.test(el(d, '#mallArea').textContent));
    assert.match(el(d, '#mallArea').textContent, /数量 2/);
    assert.match(el(d, '#mallArea').textContent, /晚上联系/);
    assert.match(el(d, '#mallArea').textContent, /下单账号：.*@阿凯/);
    const orderSelect = d.querySelector('#mallArea [data-order-status="21"]');
    assert.ok(orderSelect);
    orderSelect.value = 'completed';
    orderSelect.dispatchEvent(new w.Event('change', { bubbles: true }));
    await waitFor(() => mock.mallOrders[0].status === 'completed');
    await waitFor(() => /已完成/.test(el(d, '#mallArea').textContent));
    const orderCall = mock.calls.filter((call) => call.method === 'POST' && /mall-orders\/21\/handle$/.test(call.url)).pop();
    assert.ok(orderCall);
    assert.equal(orderCall.body.status, 'completed');
    dom.window.close();
  });

  await test('管理端人工客服：普通管理员可保存联系方式并切换人工客服上线/下班', async () => {
    const mock = createMock();
    const { dom, w, d } = createApp(mock);
    setInput(w, '#loginUser', 'admin');
    setInput(w, '#loginPass', 'admin123');
    click(d, '#loginBtn');
    await waitFor(() => d.querySelectorAll('#usersArea .user-card').length === 2);
    click(d, '[data-action="switch-view"][data-view="support"]');
    await waitFor(() => d.querySelector('#supportArea') && /问题一直没解决/.test(el(d, '#supportArea').textContent));

    click(d, '#supportTabs [data-action="support-tab"][data-tab="contacts"]');
    await waitFor(() => d.querySelector('#supportExpediteContact'));
    assert.match(el(d, '#supportArea').textContent, /人工客服联系方式/);
    assert.match(el(d, '#supportArea').textContent, /所有管理员都能回复/);
    assert.doesNotMatch(el(d, '#supportArea').textContent, /二级人工客服|二级专用|仅限指定负责人/);
    assert.equal(el(d, '#supportExpediteContact').disabled, false);
    assert.equal(d.querySelector('#supportLevel2Contact'), null);
    assert.equal(d.querySelector('[data-action="support-level2-online"]'), null);
    assert.ok(d.querySelector('[data-action="support-human-online"][data-online="0"]'));

    setInput(w, '#supportExpediteContact', '人工客服：请扫码添加企业微信');
    click(d, '[data-action="support-save-contacts"]');
    await waitFor(() => mock.supportSettings.contact.humanContact === '人工客服：请扫码添加企业微信');
    await waitFor(() => /人工客服联系方式已保存/.test(el(d, '#toast').textContent));

    click(d, '[data-action="support-human-online"][data-online="0"]');
    await waitFor(() => mock.supportSettings.humanOnline === false);
    await waitFor(() => /人工客服已下班/.test(el(d, '#supportArea').textContent));
    click(d, '[data-action="support-human-online"][data-online="1"]');
    await waitFor(() => mock.supportSettings.humanOnline === true);
    await waitFor(() => /人工客服已上线/.test(el(d, '#supportArea').textContent));
    dom.window.close();
  });

  await test('管理端人工客服：普通管理员可回复并关闭统一人工会话', async () => {
    const mock = createMock();
    const { dom, w, d } = createApp(mock);
    setInput(w, '#loginUser', 'admin');
    setInput(w, '#loginPass', 'admin123');
    click(d, '#loginBtn');
    await waitFor(() => d.querySelectorAll('#usersArea .user-card').length === 2);
    click(d, '[data-action="switch-view"][data-view="support"]');
    await waitFor(() => d.querySelector('#supportArea [data-action="support-open-thread"]'));
    click(d, '#supportArea [data-action="support-open-thread"]');
    await waitFor(() => d.querySelector('#supportReply'));
    assert.ok(d.querySelector('[data-action="support-close-thread"]'));
    assert.doesNotMatch(el(d, '#supportArea').textContent, /仅限指定负责人账号|二级/);
    setInput(w, '#supportReply', '人工客服已接入，请稍等。');
    click(d, '[data-action="support-reply"]');
    await waitFor(() => mock.supportThreads[0].messages.some((m) => m.content === '人工客服已接入，请稍等。'));
    click(d, '[data-action="support-close-thread"]');
    await waitFor(() => d.querySelector('#modalConfirm'));
    click(d, '#modalConfirm');
    await waitFor(() => mock.supportThreads[0].status === 'closed');
    dom.window.close();
  });

  await test('管理端请求通知权限，并在轮询到新订单时通知管理员/商家', async () => {
    const mock = createMock();
    const { dom, w, d } = createApp(mock);
    const nativeCalls = [];
    w.__native = {
      notifyUser: function (title, body, tag) { nativeCalls.push({ title, body, tag }); },
      requestNotificationPermission: function () { nativeCalls.push({ permission: true }); }
    };
    setInput(w, '#loginUser', 'admin');
    setInput(w, '#loginPass', 'admin123');
    click(d, '#loginBtn');
    await waitFor(() => !el(d, '#appView').hidden);
    assert.ok(nativeCalls.some((entry) => entry.permission === true));
    await w.__adminPollOrders();
    mock.shopOrders.push({
      id: 53, orderNo: 'DD53', product: '新订单测试', storeId: 5, storeName: '星耀工作室',
      userId: 2, userPublicId: '87654321', status: 'unpaid', statusLabel: '未付款',
      quantity: 2, priceCents: 2500, totalCents: 5000, contact: 'wx-kai-2026', createdAt: new Date().toISOString()
    });
    await w.__adminPollOrders();
    await waitFor(() => nativeCalls.some((entry) => entry.title === '新订单通知'));
    const notice = nativeCalls.find((entry) => entry.title === '新订单通知');
    assert.match(notice.body, /DD53/);
    assert.match(notice.body, /新订单测试/);
    assert.match(notice.body, /数量 2/);
    assert.equal(notice.tag, 'new-order-53');
    dom.window.close();
  });

  await test('管理端登录双选择：商家只能进入受限导航并完成订单确认与发货', async () => {
    const mock = createMock();
    const { dom, w, d } = createApp(mock);
    assert.ok(d.querySelector('[data-login-role="admin"]'));
    assert.ok(d.querySelector('[data-login-role="merchant"]'));
    click(d, '[data-login-role="merchant"]');
    assert.match(el(d, '#loginTitle').textContent, /商家登录/);
    setInput(w, '#loginUser', 'shop');
    setInput(w, '#loginPass', 'shop123');
    click(d, '#loginBtn');
    await waitFor(() => !el(d, '#appView').hidden);
    await waitFor(() => /店铺订单/.test(el(d, '#main').textContent));
    await waitFor(() => d.querySelectorAll('#ordersArea .feedback-card').length === 2);
    const visibleNav = Array.from(d.querySelectorAll('#adminNav [data-view]'))
      .filter((button) => !button.hidden)
      .map((button) => button.getAttribute('data-view'));
    assert.deepEqual(visibleNav, ['orders', 'support', 'products', 'store-settings']);
    assert.equal(d.querySelector('#adminNav [data-view="disputes"]').hidden, true);
    assert.equal(d.querySelector('#adminNav [data-view="risk"]').hidden, true);
    assert.match(el(d, '#ordersArea').textContent, /未付款/);
    assert.match(el(d, '#ordersArea').textContent, /等待商家发货/);
    assert.match(el(d, '#ordersArea').textContent, /确认收款/);
    assert.match(el(d, '#ordersArea').textContent, /发货/);

    click(d, '#ordersArea [data-action="order-op"][data-op="confirm_payment"][data-id="51"]');
    await waitFor(() => mock.shopOrders[0].status === 'awaiting_ship');
    await waitFor(() => d.querySelector('#ordersArea [data-action="order-op"][data-op="ship"][data-id="51"]'));
    click(d, '#ordersArea [data-action="order-op"][data-op="ship"][data-id="51"]');
    await waitFor(() => d.querySelector('#orderTrackingInput'));
    setInput(w, '#orderTrackingInput', '已安排打手发货');
    click(d, '#modalConfirm');
    await waitFor(() => mock.shopOrders[0].status === 'shipped');
    await waitFor(() => /发货成功/.test(el(d, '#ordersArea').textContent));
    const shipCall = mock.calls.filter((call) =>
      call.method === 'POST' && call.url === '/api/admin/mall-orders/51/action').pop();
    assert.ok(shipCall);
    assert.equal(shipCall.body.action, 'ship');
    assert.equal(shipCall.body.trackingInfo, '已安排打手发货');
    const merchantLogin = mock.calls.find((call) => call.method === 'POST' &&
      call.url === '/api/login' && call.body.username === 'shop');
    assert.equal(merchantLogin.body.portal, 'merchant');
    dom.window.close();
  });

  await test('管理端可添加用户、处理风险预警与争议、管理店铺和商家', async () => {
    const mock = createMock();
    const { dom, w, d } = createApp(mock);
    setInput(w, '#loginUser', 'admin');
    setInput(w, '#loginPass', 'admin123');
    click(d, '#loginBtn');
    await waitFor(() => d.querySelectorAll('#usersArea .user-card').length === 2);
    click(d, '#main [data-action="add-user"]');
    await waitFor(() => d.querySelector('#newUserName'));
    setInput(w, '#newUserName', 'newuser');
    setInput(w, '#newUserPass', 'newpass123');
    setInput(w, '#newUserEmail', 'new@example.com');
    click(d, '#modalConfirm');
    await waitFor(() => mock.users.some((user) => user.username === 'newuser'));
    const userCall = mock.calls.find((call) => call.method === 'POST' && call.url === '/api/admin/users');
    assert.equal(userCall.body.username, 'newuser');
    assert.equal(userCall.body.email, 'new@example.com');

    click(d, '[data-view="risk"]');
    await waitFor(() => /ID 87654321/.test(el(d, '#riskArea').textContent));
    assert.match(el(d, '#riskArea').textContent, /TypeError: 测试异常/);
    click(d, '#riskArea [data-action="risk-events"][data-id="71"]');
    await waitFor(() => /at app\.js:10:2/.test(el(d, '#modalBody').textContent));
    click(d, '#modalConfirm');
    click(d, '#riskArea [data-action="risk-clear"][data-id="71"]');
    await waitFor(() => mock.riskUsers[0].status === 'cleared');
    const clearCall = mock.calls.find((call) =>
      call.method === 'POST' && call.url === '/api/admin/risk-users/71/clear');
    assert.equal(clearCall.body.action, 'clear');

    click(d, '[data-view="disputes"]');
    await waitFor(() => /商品与描述不符/.test(el(d, '#disputesArea').textContent));
    assert.match(el(d, '#disputesArea').textContent, /付款凭证/);
    setInput(w, '#adminEvidence-81', '平台已核对聊天记录');
    click(d, '#disputesArea [data-action="dispute-add-evidence"][data-id="81"]');
    await waitFor(() => /平台已核对聊天记录/.test(el(d, '#disputesArea').textContent));
    setInput(w, '#adminResolveNote-81', '证据属实，订单继续履约');
    const resolveSelect = el(d, '#adminResolveAction-81');
    resolveSelect.value = 'complete';
    click(d, '#disputesArea [data-action="dispute-resolve"][data-id="81"]');
    await waitFor(() => mock.disputes[0].status === 'resolved');
    const resolveCall = mock.calls.filter((call) =>
      call.method === 'POST' && call.url === '/api/admin/disputes/81/resolve').pop();
    assert.equal(resolveCall.body.action, 'complete');
    assert.equal(resolveCall.body.resolution, '证据属实，订单继续履约');

    click(d, '[data-view="mall"]');
    await waitFor(() => d.querySelector('#mallTabs'));
    click(d, '#mallTabs [data-action="mall-tab"][data-tab="stores"]');
    await waitFor(() => /星耀工作室/.test(el(d, '#mallArea').textContent));
    assert.match(el(d, '#mallArea').textContent, /官方自营/);
    click(d, '#mallArea [data-action="store-add"]');
    await waitFor(() => d.querySelector('#storeNameInput'));
    setInput(w, '#storeNameInput', '新星工作室');
    el(d, '#storeGradeInput').value = 'recommended';
    setInput(w, '#storeDescInput', '高评分新店');
    click(d, '#modalConfirm');
    await waitFor(() => mock.stores.some((store) => store.name === '新星工作室'));
    await waitFor(() => /新星工作室/.test(el(d, '#mallArea').textContent));
    assert.match(el(d, '#mallArea').textContent, /高评推荐/);

    click(d, '#mallTabs [data-action="mall-tab"][data-tab="merchants"]');
    await waitFor(() => /商家管理/.test(el(d, '#mallArea').textContent));
    click(d, '#mallArea [data-action="merchant-add"]');
    await waitFor(() => d.querySelector('#merchantUsername'));
    setInput(w, '#merchantUsername', 'shop2');
    setInput(w, '#merchantPassword', 'shop123');
    el(d, '#merchantStoreSelect').value = '5';
    click(d, '#modalConfirm');
    await waitFor(() => mock.merchants.some((merchant) => merchant.username === 'shop2'));
    const merchantCall = mock.calls.filter((call) =>
      call.method === 'POST' && call.url === '/api/admin/merchants').pop();
    assert.equal(merchantCall.body.storeId, 5);
    await waitFor(() => /星耀工作室/.test(el(d, '#mallArea').textContent));
    dom.window.close();
  });

  await test('管理端可限制下架、封禁店铺并降低推荐位', async () => {
    const mock = createMock();
    const { dom, w, d } = createApp(mock);
    setInput(w, '#loginUser', 'admin');
    setInput(w, '#loginPass', 'admin123');
    click(d, '#loginBtn');
    await waitFor(() => d.querySelectorAll('#usersArea .user-card').length === 2);
    click(d, '[data-view="mall"]');
    await waitFor(() => d.querySelector('#mallTabs'));
    click(d, '#mallTabs [data-action="mall-tab"][data-tab="stores"]');
    await waitFor(() => /星耀工作室/.test(el(d, '#mallArea').textContent));
    assert.match(el(d, '#mallArea').textContent, /推荐权重 0/);
    assert.ok(d.querySelector('#mallArea [data-action="store-moderate"][data-op="limit"]'));
    assert.ok(d.querySelector('#mallArea [data-action="store-moderate"][data-op="ban"]'));

    click(d, '#mallArea [data-action="store-moderate"][data-op="demote"]');
    await waitFor(() => mock.calls.some((call) =>
      call.method === 'POST' && /mall-stores\/5\/moderation$/.test(call.url) &&
      call.body.action === 'demote'));
    await waitFor(() => /推荐权重 -50/.test(el(d, '#mallArea').textContent));

    click(d, '#mallArea [data-action="store-moderate"][data-op="limit"]');
    await waitFor(() => d.querySelector('#storeModReason'));
    setInput(w, '#storeModReason', '违规经营限制下架');
    click(d, '#modalConfirm');
    await waitFor(() => mock.stores[0].status === 'limited');
    await waitFor(() => /限制原因：违规经营限制下架/.test(el(d, '#mallArea').textContent));
    const limitCall = mock.calls.filter((call) =>
      call.method === 'POST' && /mall-stores\/5\/moderation$/.test(call.url)).pop();
    assert.equal(limitCall.body.action, 'limit');
    assert.equal(limitCall.body.reason, '违规经营限制下架');

    click(d, '#mallArea [data-action="store-moderate"][data-op="restore"]');
    await waitFor(() => mock.stores[0].status === 'normal');
    await waitFor(() => /正常营业/.test(el(d, '#mallArea').textContent));

    click(d, '#mallArea [data-action="store-moderate"][data-op="ban"]');
    await waitFor(() => d.querySelector('#storeModReason'));
    setInput(w, '#storeModReason', '严重违规封禁');
    click(d, '#modalConfirm');
    await waitFor(() => mock.stores[0].status === 'banned');
    await waitFor(() => /已封禁/.test(el(d, '#mallArea').textContent));
    assert.match(el(d, '#mallArea').textContent, /前台不可见/);

    click(d, '#mallArea [data-action="store-moderate"][data-op="restore"]');
    await waitFor(() => mock.stores[0].status === 'normal');
    dom.window.close();
  });

  await test('管理端人工客服可切换平台上线与下班状态', async () => {
    const mock = createMock();
    const { dom, w, d } = createApp(mock);
    setInput(w, '#loginUser', 'admin');
    setInput(w, '#loginPass', 'admin123');
    click(d, '#loginBtn');
    await waitFor(() => d.querySelectorAll('#usersArea .user-card').length === 2);
    click(d, '[data-view="support"]');
    await waitFor(() => d.querySelector('#supportArea'));
    click(d, '#supportTabs [data-action="support-tab"][data-tab="contacts"]');
    await waitFor(() => d.querySelector('#supportArea [data-action="support-human-online"][data-online="0"]'));
    click(d, '#supportArea [data-action="support-human-online"][data-online="0"]');
    await waitFor(() => mock.supportSettings.humanOnline === false);
    await waitFor(() => d.querySelector('#supportArea [data-action="support-human-online"][data-online="1"]'));
    click(d, '#supportArea [data-action="support-human-online"][data-online="1"]');
    await waitFor(() => mock.supportSettings.humanOnline === true);
    const calls = mock.calls.filter((call) =>
      call.method === 'POST' && call.url === '/api/admin/support/settings');
    assert.ok(calls.some((call) => call.body.humanOnline === false));
    assert.ok(calls.some((call) => call.body.humanOnline === true));
    dom.window.close();
  });

  await test('管理端折叠导航可展开并进入游客独立页面', async () => {
    const mock = createMock();
    const { dom, w, d } = createApp(mock);
    setInput(w, '#loginUser', 'admin');
    setInput(w, '#loginPass', 'admin123');
    click(d, '#loginBtn');
    await waitFor(() => d.querySelectorAll('#usersArea .user-card').length === 2);
    assert.ok(el(d, '#navToggle'));
    assert.equal(el(d, '#adminNav').hidden, true);
    click(d, '#navToggle');
    assert.equal(el(d, '#adminNav').hidden, false);
    assert.ok(d.querySelector('#adminNav [data-view="guests"]'));
    assert.ok(d.querySelector('#adminNav [data-view="inventory"]'));
    click(d, '#adminNav [data-view="guests"]');
    await waitFor(() => d.querySelector('#guestsArea') && /游客 12345678/.test(el(d, '#guestsArea').textContent));
    assert.equal(el(d, '#adminNav').hidden, true);
    assert.match(el(d, '#guestsSummary').textContent, /游客身份/);
    assert.match(el(d, '#guestsArea').textContent, /反馈 1/);
    assert.match(el(d, '#guestsArea').textContent, /客服会话 1/);
    setInput(w, '#guestsSearch', '99999999');
    await waitFor(() => mock.calls.filter((call) => call.method === 'GET' &&
      /\/api\/admin\/guests\?limit=200&q=99999999/.test(call.url)).length === 1);
    await waitFor(() => /没有找到匹配的游客 ID/.test(el(d, '#guestsArea').textContent));
    dom.window.close();
  });

  await test('管理端库存本支持添加商品、导入与导出', async () => {
    const mock = createMock();
    const { dom, w, d } = createApp(mock);
    setInput(w, '#loginUser', 'admin');
    setInput(w, '#loginPass', 'admin123');
    click(d, '#loginBtn');
    await waitFor(() => d.querySelectorAll('#usersArea .user-card').length === 2);
    click(d, '[data-view="inventory"]');
    await waitFor(() => d.querySelector('#inventoryArea'));
    await waitFor(() => /RK-TEST-001/.test(el(d, '#inventoryArea').textContent));

    click(d, '#inventoryTabs [data-action="inventory-tab"][data-tab="products"]');
    await waitFor(() => /王者陪练券/.test(el(d, '#inventoryArea').textContent));
    assert.match(el(d, '#inventoryArea').textContent, /规格X/);
    click(d, '#inventoryArea [data-action="inventory-product-accounts"]');
    await waitFor(() => /各账号库存/.test(el(d, '#modalTitle').textContent));
    assert.match(el(d, '#modalBody').textContent, /号A/);
    assert.match(el(d, '#modalBody').textContent, /3 张/);
    click(d, '#modalConfirm');
    await waitFor(() => d.querySelector('#modalRoot').hidden === true);

    click(d, '[data-action="inventory-product-add"]');
    await waitFor(() => d.querySelector('#invProductName'));
    setInput(w, '#invProductName', '测试新商品');
    setInput(w, '#invProductUnit', '个');
    setInput(w, '#invProductCost', '3.50');
    setInput(w, '#invProductPrice', '8.00');
    setInput(w, '#invProductLowStock', '2');
    setInput(w, '#invProductInitialStock', '4');
    click(d, '#modalConfirm');
    await waitFor(() => mock.inventory.products.length === 2);
    const addCall = mock.calls.filter((call) => call.method === 'POST' &&
      call.url === '/api/admin/inventory/products').pop();
    assert.ok(addCall);
    assert.equal(addCall.body.name, '测试新商品');
    assert.equal(addCall.body.costCents, 350);
    assert.equal(addCall.body.priceCents, 800);
    assert.equal(addCall.body.initialStock, 4);
    await waitFor(() => /测试新商品/.test(el(d, '#inventoryArea').textContent));

    click(d, '[data-action="inventory-import"]');
    await waitFor(() => d.querySelector('#inventoryImportText'));
    setInput(w, '#inventoryImportText', '{"products":[{"name":"A"}]}');
    click(d, '#modalConfirm');
    await waitFor(() => mock.calls.some((call) => call.method === 'POST' &&
      call.url === '/api/admin/inventory/import'));
    const importCall = mock.calls.filter((call) => call.method === 'POST' &&
      call.url === '/api/admin/inventory/import').pop();
    assert.equal(importCall.body.replace, true);
    assert.match(importCall.body.data, /"products"/);
    await waitFor(() => /已导入 1 个商品、1 张单据/.test(el(d, '#toast').textContent));

    click(d, '[data-action="inventory-export"]');
    await waitFor(() => d.querySelector('#inventoryExportText'));
    assert.match(el(d, '#inventoryExportText').value, /jingji-inventory/);
    assert.ok(mock.calls.some((call) => call.method === 'GET' &&
      call.url === '/api/admin/inventory/export'));
    dom.window.close();
  });

  await test('管理端添加商品可选择历史分类或新添分类', async () => {
    const mock = createMock();
    const { dom, w, d } = createApp(mock);
    setInput(w, '#loginUser', 'admin');
    setInput(w, '#loginPass', 'admin123');
    click(d, '#loginBtn');
    await waitFor(() => d.querySelectorAll('#usersArea .user-card').length === 2);
    click(d, '[data-view="products"]');
    await waitFor(() => d.querySelector('#productsArea [data-action="add-product"]'));
    click(d, '#productsArea [data-action="add-product"]');
    await waitFor(() => d.querySelector('#productCategorySelect'));

    const select = el(d, '#productCategorySelect');
    const optionValues = Array.from(select.options).map((option) => option.value);
    assert.ok(optionValues.includes('排位上分'));
    assert.ok(optionValues.includes('__new__'));
    assert.equal(el(d, '#productCategoryNewWrap').hidden, true);

    setInput(w, '#productName', '历史分类测试商品');
    setInput(w, '#productPrice', '12.50');
    select.value = '排位上分';
    select.dispatchEvent(new w.Event('change', { bubbles: true }));
    assert.equal(el(d, '#productCategory').value, '排位上分');
    assert.equal(el(d, '#productCategoryNewWrap').hidden, true);
    click(d, '#modalConfirm');
    await waitFor(() => mock.calls.some((call) => call.method === 'POST' &&
      call.url === '/api/admin/mall-products'));
    const savedHistory = mock.calls.filter((call) => call.method === 'POST' &&
      call.url === '/api/admin/mall-products').pop();
    assert.equal(savedHistory.body.category, '排位上分');
    await waitFor(() => /商品已添加/.test(el(d, '#toast').textContent));

    click(d, '#productsArea [data-action="add-product"]');
    await waitFor(() => d.querySelector('#productCategorySelect'));
    const nextSelect = el(d, '#productCategorySelect');
    assert.ok(Array.from(nextSelect.options).some((option) => option.value === '排位上分'));
    nextSelect.value = '__new__';
    nextSelect.dispatchEvent(new w.Event('change', { bubbles: true }));
    assert.equal(el(d, '#productCategoryNewWrap').hidden, false);
    assert.equal(el(d, '#productCategory').value, '');
    setInput(w, '#productName', '新分类测试商品');
    setInput(w, '#productPrice', '8.00');
    setInput(w, '#productCategory', '新添分类测试');
    click(d, '#modalConfirm');
    await waitFor(() => mock.calls.filter((call) => call.method === 'POST' &&
      call.url === '/api/admin/mall-products').length === 2);
    const savedNew = mock.calls.filter((call) => call.method === 'POST' &&
      call.url === '/api/admin/mall-products').pop();
    assert.equal(savedNew.body.category, '新添分类测试');
    dom.window.close();
  });

  await test('管理端取消订单卡片显示取消原因', async () => {
    const mock = createMock();
    mock.shopOrders[0].status = 'canceled';
    mock.shopOrders[0].statusLabel = '已取消';
    mock.shopOrders[0].cancelReason = '其他：时间安排有变化';
    mock.shopOrders[0].canceledAt = new Date().toISOString();
    const { dom, w, d } = createApp(mock);
    setInput(w, '#loginUser', 'admin');
    setInput(w, '#loginPass', 'admin123');
    click(d, '#loginBtn');
    await waitFor(() => d.querySelectorAll('#usersArea .user-card').length === 2);
    click(d, '[data-view="orders"]');
    await waitFor(() => d.querySelectorAll('#ordersArea .feedback-card').length === 2);
    assert.match(el(d, '#ordersArea').textContent, /取消原因：其他：时间安排有变化/);
    assert.match(el(d, '#ordersArea').textContent, /取消 /);
    dom.window.close();
  });

  await test('管理端商品表单提供二合一收款码入口，并正确叠合微信和支付宝码', async () => {
    const mock = createMock();
    const { dom, w, d } = createApp(mock);
    const helper = w.PayQrMerge;
    assert.equal(helper.detectKind('wxp://f2f0abcdef'), 'wechat');
    assert.equal(helper.detectKind('https://weixin.qq.com/r/abc'), 'wechat');
    assert.equal(helper.detectKind('https://qr.alipay.com/fkx12345'), 'alipay');
    assert.equal(helper.detectKind('https://alipay.com.evil.example/pay'), '');
    assert.equal(helper.detectKind('https://example.com/pay'), '');

    setInput(w, '#loginUser', 'admin');
    setInput(w, '#loginPass', 'admin123');
    click(d, '#loginBtn');
    await waitFor(() => d.querySelectorAll('#usersArea .user-card').length === 2);
    click(d, '[data-view="products"]');
    await waitFor(() => d.querySelector('#productsArea [data-action="add-product"]'));
    click(d, '#productsArea [data-action="add-product"]');
    await waitFor(() => d.querySelector('#productWechatQrFile'));
    assert.ok(d.querySelector('#productAlipayQrFile'));
    assert.match(el(d, '#productPayQrNotice').textContent, /微信、支付宝扫码核对收款方/);

    // 模拟画布，验证叠合算法：支付宝码右下角清空后旋转 180° 叠到右下象限。
    const calls = { clear: [], draw: [], translate: [], rotate: [] };
    const originalCreate = d.createElement.bind(d);
    const fakeCanvas = () => ({
      width: 0,
      height: 0,
      getContext() {
        return {
          fillStyle: '',
          fillRect() {},
          save() {},
          restore() {},
          drawImage(image, ...args) { calls.draw.push(args); },
          translate(x, y) { calls.translate.push([x, y]); },
          rotate(angle) { calls.rotate.push(angle); },
          clearRect(x, y, width, height) { calls.clear.push([x, y, width, height]); }
        };
      }
    });
    d.createElement = (tag) => tag === 'canvas' ? fakeCanvas() : originalCreate(tag);
    try {
      const merged = helper.compose({ width: 600, height: 600 }, { width: 600, height: 600 }, 720);
      assert.equal(merged.width, 720);
      assert.equal(merged.height, 720);
      assert.deepEqual(calls.clear[0], [300, 450, 300, 150]);
      assert.deepEqual(calls.translate[0], [720, 720]);
      assert.equal(calls.rotate[0], Math.PI);
      assert.deepEqual(calls.draw[calls.draw.length - 1], [0, 0, 360, 360]);
    } finally {
      d.createElement = originalCreate;
    }
    dom.window.close();
  });

  await test('管理端上架商品可从库存本选择并带入各账号库存', async () => {
    const mock = createMock();
    const { dom, w, d } = createApp(mock);
    setInput(w, '#loginUser', 'admin');
    setInput(w, '#loginPass', 'admin123');
    click(d, '#loginBtn');
    await waitFor(() => d.querySelectorAll('#usersArea .user-card').length === 2);
    click(d, '[data-view="products"]');
    await waitFor(() => d.querySelector('#productsArea [data-action="add-product"]'));
    click(d, '#productsArea [data-action="add-product"]');
    await waitFor(() => d.querySelector('#productInventorySource'));

    const source = d.querySelector('#productInventorySource');
    source.value = '1';
    source.dispatchEvent(new w.Event('change', { bubbles: true }));
    assert.equal(el(d, '#productName').value, '王者陪练券');
    assert.equal(el(d, '#productPrice').value, '20.00');
    assert.equal(el(d, '#productUnit').value, '张');
    assert.equal(el(d, '#productCategory').value, '服务券');
    assert.equal(el(d, '#productTrackStock').checked, true);
    assert.match(el(d, '#productInventoryStockInfo').textContent, /号A 3\s*张/);
    assert.match(el(d, '#productInventoryStockInfo').textContent, /号B 2\s*张/);

    click(d, '#modalConfirm');
    await waitFor(() => mock.calls.some((call) => call.method === 'POST' &&
      call.url === '/api/admin/mall-products'));
    const listed = mock.calls.filter((call) => call.method === 'POST' &&
      call.url === '/api/admin/mall-products').pop();
    assert.equal(listed.body.name, '王者陪练券');
    assert.equal(listed.body.priceCents, 2000);
    assert.equal(listed.body.category, '服务券');
    assert.equal(listed.body.unit, '张');
    assert.equal(listed.body.trackStock, true);
    assert.deepEqual(listed.body.stockDistribution, [
      { name: '号A', quantity: 3 },
      { name: '号B', quantity: 2 }
    ]);
    await waitFor(() => /商品已添加/.test(el(d, '#toast').textContent));
    dom.window.close();
  });

  await test('管理端商品列表可生成 0% 手续费站内下单链接', async () => {
    const mock = createMock();
    const { dom, w, d } = createApp(mock);
    setInput(w, '#loginUser', 'admin');
    setInput(w, '#loginPass', 'admin123');
    click(d, '#loginBtn');
    await waitFor(() => d.querySelectorAll('#usersArea .user-card').length === 2);
    click(d, '[data-view="products"]');
    await waitFor(() => d.querySelector('#productsArea'));
    await waitFor(() => /星耀上分/.test(el(d, '#productsArea').textContent));
    click(d, '#productsArea [data-action="product-order-link"]');
    await waitFor(() => d.querySelector('#productOrderLinkInput'));
    const link = el(d, '#productOrderLinkInput').value;
    assert.match(link, /\/\?tab=mall&product=7&store=5$/);
    assert.match(el(d, '#modalBody').textContent, /站内下单链接/);
    assert.match(el(d, '#modalBody').textContent, /手续费 0%/);
    assert.match(el(d, '#modalBody').textContent, /支付仍由商家收款码或付款链接完成/);
    dom.window.close();
  });

  await test('管理端商品管理器的库存总览正常渲染，不卡在库存本加载中', async () => {
    const mock = createMock();
    const { dom, w, d } = createApp(mock);
    setInput(w, '#loginUser', 'admin');
    setInput(w, '#loginPass', 'admin123');
    click(d, '#loginBtn');
    await waitFor(() => d.querySelectorAll('#usersArea .user-card').length === 2);
    click(d, '[data-view="products"]');
    await waitFor(() => d.querySelector('#productsArea'));
    await waitFor(() => /星耀上分/.test(el(d, '#productsArea').textContent));
    click(d, '#productTabs [data-action="product-tab"][data-tab="inventory"]');
    await waitFor(() => /库存总量/.test(el(d, '#productsArea').textContent));
    assert.doesNotMatch(el(d, '#productsArea').textContent, /正在加载库存本/);
    dom.window.close();
  });

  await test('管理端商品排版支持设置展示数量和输入数字直达靠前位置', async () => {
    const mock = createMock();
    mock.products.push({
      id: 8, storeId: 5, storeName: '星耀工作室', name: '星耀陪练', category: '陪练',
      priceCents: 3000, unit: '小时', stock: 10, trackStock: true, soldUnits: 0,
      totalOrders: 0, salesOrders: 0, sortOrder: 0, active: true, description: '第二个商品',
      imageUrl: '', qrAvailable: false
    });
    const { dom, w, d } = createApp(mock);
    setInput(w, '#loginUser', 'admin');
    setInput(w, '#loginPass', 'admin123');
    click(d, '#loginBtn');
    await waitFor(() => d.querySelectorAll('#usersArea .user-card').length === 2);
    click(d, '[data-view="products"]');
    await waitFor(() => d.querySelector('#productsArea [data-action="open-product-layout"]'));
    click(d, '#productsArea [data-action="open-product-layout"]');
    await waitFor(() => d.querySelector('#layoutDisplayLimit'));
    assert.match(el(d, '#modalBody').textContent, /首页热销商品展示数量/);
    assert.match(el(d, '#modalBody').textContent, /点击店铺仍会展示该店全部已上架商品/);

    const limitInput = el(d, '#layoutDisplayLimit');
    limitInput.value = '1';
    limitInput.dispatchEvent(new w.Event('change', { bubbles: true }));
    click(d, '[data-action="layout-preview"]');
    await waitFor(() => d.querySelectorAll('.layout-preview-card').length === 1);
    assert.match(el(d, '.layout-preview-head').textContent, /展示前 1 个/);

    // 点击第 2 个商品的序号，输入 1 直接移动到最前面。
    const positionInputs = d.querySelectorAll('#modalBody .layout-list [data-layout-position]');
    assert.equal(positionInputs.length, 2);
    positionInputs[1].value = '1';
    positionInputs[1].dispatchEvent(new w.Event('change', { bubbles: true }));
    await waitFor(() => /星耀陪练/.test(el(d, '#modalBody .layout-row strong').textContent));
    assert.equal(d.querySelectorAll('.layout-preview-card').length, 1);
    assert.match(el(d, '.layout-preview-card').textContent, /星耀陪练/);

    click(d, '#modalConfirm');
    await waitFor(() => mock.calls.some((call) => call.method === 'POST' &&
      call.url === '/api/admin/mall-products/layout'));
    const layoutCall = mock.calls.filter((call) => call.method === 'POST' &&
      call.url === '/api/admin/mall-products/layout').pop();
    assert.deepEqual(layoutCall.body.order, [8, 7]);
    assert.equal(layoutCall.body.displayLimit, 1);
    await waitFor(() => /商品排版已生效/.test(el(d, '#toast').textContent));
    dom.window.close();
  });

  await test('管理端底部 5 栏导航与子功能栏可切换，商家只看到订单和商城', async () => {
    const mock = createMock();
    const { dom, w, d } = createApp(mock);
    setInput(w, '#loginUser', 'admin');
    setInput(w, '#loginPass', 'admin123');
    click(d, '#loginBtn');
    await waitFor(() => d.querySelectorAll('#usersArea .user-card').length === 2);
    assert.equal(d.querySelectorAll('#adminBottomNav [data-tab]').length, 5);
    assert.ok(d.querySelector('#adminBottomNav [data-tab="overview"]').classList.contains('active'));
    assert.match(el(d, '#adminSubnav').textContent, /概览/);

    click(d, '#adminBottomNav [data-tab="orders"]');
    await waitFor(() => d.querySelector('#orderTabs'));
    assert.match(el(d, '#main h1').textContent, /订单管理/);
    assert.match(el(d, '#adminSubnav').textContent, /争议处理/);
    assert.ok(d.querySelector('#adminBottomNav [data-tab="orders"]').classList.contains('active'));

    click(d, '#adminSubnav [data-view="disputes"]');
    await waitFor(() => /争议处理/.test(el(d, '#main h1').textContent));
    assert.ok(d.querySelector('#adminSubnav [data-view="disputes"]').classList.contains('active'));

    click(d, '#adminBottomNav [data-tab="mall"]');
    await waitFor(() => /商城管理/.test(el(d, '#main h1').textContent));
    click(d, '#adminSubnav [data-view="products"]');
    await waitFor(() => /商品管理器/.test(el(d, '#main h1').textContent));
    dom.window.close();

    const merchantApp = createApp(createMock());
    click(merchantApp.d, '[data-login-role="merchant"]');
    setInput(merchantApp.w, '#loginUser', 'shop');
    setInput(merchantApp.w, '#loginPass', 'shop123');
    click(merchantApp.d, '#loginBtn');
    await waitFor(() => merchantApp.d.querySelector('#orderTabs'));
    assert.match(el(merchantApp.d, '#main h1').textContent, /店铺订单/);
    const visibleTabs = Array.from(merchantApp.d.querySelectorAll('#adminBottomNav [data-tab]'))
      .filter((button) => !button.hidden)
      .map((button) => button.getAttribute('data-tab'));
    assert.deepEqual(visibleTabs, ['orders', 'mall']);
    assert.match(el(merchantApp.d, '#adminSubnav').textContent, /订单/);
    assert.doesNotMatch(el(merchantApp.d, '#adminSubnav').textContent, /争议处理/);
    merchantApp.dom.window.close();
  });

  await test('管理端系统页可查看服务器操作日志并筛选', async () => {
    const mock = createMock();
    const { dom, w, d } = createApp(mock);
    setInput(w, '#loginUser', 'admin');
    setInput(w, '#loginPass', 'admin123');
    click(d, '#loginBtn');
    await waitFor(() => d.querySelectorAll('#usersArea .user-card').length === 2);

    click(d, '#adminBottomNav [data-tab="system"]');
    await waitFor(() => d.querySelector('#adminSubnav [data-view="logs"]'));
    assert.match(el(d, '#adminSubnav').textContent, /操作日志/);
    click(d, '#adminSubnav [data-view="logs"]');
    await waitFor(() => d.querySelectorAll('#logsArea .log-row').length === 2);
    assert.match(el(d, '#main h1').textContent, /操作日志/);
    assert.match(el(d, '#logSummary').textContent, /共 2 条/);
    assert.match(el(d, '#logsArea').textContent, /保存系统设置/);
    assert.match(el(d, '#logsArea').textContent, /管理员登录失败/);
    assert.match(el(d, '#logsArea').textContent, /操作人：admin/);
    assert.match(el(d, '#logsArea').textContent, /IP：127\.0\.0\.1/);
    assert.match(el(d, '#logsArea').textContent, /警告/);

    const category = el(d, '#logCategoryFilter');
    category.value = '安全';
    category.dispatchEvent(new w.Event('change', { bubbles: true }));
    await waitFor(() => d.querySelectorAll('#logsArea .log-row').length === 1);
    assert.match(el(d, '#logsArea').textContent, /管理员登录失败/);
    assert.doesNotMatch(el(d, '#logsArea').textContent, /保存系统设置/);
    assert.ok(mock.calls.some((call) => call.method === 'GET' &&
      call.url.indexOf('/api/admin/operation-logs') === 0 &&
      call.url.indexOf('category=' + encodeURIComponent('安全')) > -1));
    dom.window.close();
  });

  await test('管理端长按文字不弹出系统选择菜单，输入框和二维码图片保留长按', () => {
    const mock = createMock();
    const { dom, w, d } = createApp(mock);
    const price = d.createElement('div');
    price.textContent = '¥1.00-¥5.00 /星';
    d.body.appendChild(price);
    const context = new w.Event('contextmenu', { bubbles: true, cancelable: true });
    price.dispatchEvent(context);
    assert.equal(context.defaultPrevented, true);
    const select = new w.Event('selectstart', { bubbles: true, cancelable: true });
    price.dispatchEvent(select);
    assert.equal(select.defaultPrevented, true);

    const input = el(d, '#loginUser');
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

    const css = fs.readFileSync(path.join(ROOT, 'admin/admin.css'), 'utf8');
    assert.match(css, /body \*[\s\S]*?-webkit-user-select:\s*none/);
    assert.match(css, /input,[\s\S]*?-webkit-user-select:\s*text/);
    dom.window.close();
  });

  console.log('\n' + passed + ' admin tests passed');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
