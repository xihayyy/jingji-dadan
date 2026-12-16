/* 玉城 管理端 v1.46 */
(function () {
  'use strict';

  var L = window.LedgerLogic;
  var AUTH_KEY = 'jingji.admin.auth.v1';
  var PAGE_SIZE = 50;
  var POLL_MS = 20000;
  var ADMIN_ORDER_NOTIFY_KEY = 'jingji.admin.orderNotifyId.v1';
  var adminNotificationAsked = false;
  var orderNotifyTimer = null;

  var auth = { token: '', username: '', role: '', publicId: '', storeId: 0, storeName: '' };
  var overview = null;
  var usersState = { items: [], total: 0, limit: PAGE_SIZE, offset: 0, viewer: null, classes: { all: 0, formal: 0, guest: 0, banned: 0 }, classFilter: 'all' };
  var feedbackState = { status: 'open', q: '', items: [], openCount: 0, resolvedCount: 0, retentionHours: 168, mailConfigured: false, seq: 0 };
  var verificationState = { status: 'pending', items: [], counts: {}, seq: 0 };
  var welfareState = { selected: null, results: [], items: [], mailConfigured: false, seq: 0 };
  var announcementState = { items: [], seq: 0 };
  var mallState = { tab: 'applications', apps: [], orders: [], counts: {}, seq: 0 };
  var ordersState = { status: 'all', items: [], seq: 0 };
  var riskState = { status: 'open', q: '', items: [], openCount: 0, clearedCount: 0, seq: 0 };
  var logState = { category: '', level: '', q: '', items: [], total: 0, seq: 0, searchTimer: null };
  var alertExpanded = false;
  var disputeState = { status: 'open', items: [], seq: 0 };
  var storeState = { stores: [], merchants: [], seq: 0 };
  var storeRenameState = { data: null, seq: 0 };
  var loginRole = 'admin';
  var productState = {
    items: [], accounts: [], totals: {}, tab: 'products',
    service: { status: 'open', label: '正常营业', note: '', acceptOrders: true },
    displayLimit: 0, seq: 0
  };
  var productLayoutState = { items: [], previewed: false, displayLimit: 0 };
  var ADMIN_MERCHANT_VIEWS = ['orders', 'products', 'support', 'store-settings'];
  var ADMIN_TABS = [
    { id: 'overview', label: '概览', defaultView: 'dashboard',
      views: [['dashboard', '概览']] },
    { id: 'orders', label: '订单', defaultView: 'orders',
      views: [['orders', '订单'], ['disputes', '争议处理'], ['feedback', '反馈'], ['support', '客服']] },
    { id: 'mall', label: '商城', defaultView: 'mall',
      views: [['mall', '商城'], ['products', '商品管理'], ['store-settings', '店铺设置']] },
    { id: 'users', label: '用户', defaultView: 'guests',
      views: [['guests', '游客'], ['verifications', '认证'], ['welfare', '福利'], ['announcements', '公告']] },
    { id: 'system', label: '系统', defaultView: 'risk',
      views: [['risk', '风险预警'], ['bans', '黑名单'], ['inventory', '库存本'], ['logs', '操作日志']] }
  ];
  var productEditor = { id: null, imageData: '', qrData: '', removeImage: false, removeQr: false, busy: false };
  var banState = { status: 'active', items: [], counts: {}, seq: 0 };
  var supportAdminState = {
    tab: 'threads', status: 'active', items: [], counts: {}, currentId: null,
    current: null, settings: {}, keywords: [], keywordEditingId: null,
    keywordDraft: null, replyDraft: '', replyBusy: false, threadSeq: 0
  };
  var guestsState = { q: '', items: [], total: 0, guestTotal: 0, feedbackTotal: 0, supportTotal: 0, seq: 0, searched: false };
  var guestsTimer = null;
  var inventoryState = {
    tab: 'overview', data: null, loading: false, error: '', seq: 0,
    productQuery: '', kindFilter: 'all', docDraft: null
  };
  var deviceGrantNotice = '';
  var view = 'dashboard';
  var currentUserId = null;
  var currentUser = null;
  var currentData = null;
  var listQuery = '';
  var listSeq = 0;
  var detailSeq = 0;
  var searchTimer = null;
  var proofObjectUrl = '';
  var pollTimer = null;
  var toastTimer = null;
  var loginBusy = false;
  var modalState = null;
  var lastUnread = null;
  var feedbackSearchTimer = null;
  var welfareSearchTimer = null;

  function $(selector, root) {
    return (root || document).querySelector(selector);
  }

  function blockLongPressSelectionMenu() {
    function editableTarget(target) {
      var node = target && target.nodeType === 1 ? target : target && target.parentElement;
      if (!node || !node.closest) return false;
      return !!node.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]');
    }
    function imageTarget(target) {
      var node = target && target.nodeType === 1 ? target : target && target.parentElement;
      return !!(node && node.closest && node.closest('img'));
    }
    function clearSelection() {
      try {
        var selection = window.getSelection && window.getSelection();
        if (selection && selection.removeAllRanges) selection.removeAllRanges();
      } catch (err) {
        /* 忽略旧 WebView 不支持选区 API 的情况 */
      }
    }
    function block(event) {
      if (editableTarget(event.target)) return;
      /* 保留图片长按，供保存二维码图片使用。 */
      if (event.type === 'contextmenu' && imageTarget(event.target)) return;
      event.preventDefault();
      clearSelection();
    }
    ['contextmenu', 'selectstart', 'longpress'].forEach(function (name) {
      document.addEventListener(name, block, true);
    });
  }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function money(cents) {
    if (L && typeof L.money === 'function') return L.money(cents);
    var n = Number(cents) || 0;
    return '¥' + (n / 100).toFixed(2);
  }

  function setError(el, message) {
    if (!el) return;
    if (message) {
      el.textContent = message;
      el.hidden = false;
    } else {
      el.textContent = '';
      el.hidden = true;
    }
  }

  function toast(message) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      el.classList.remove('show');
    }, 3000);
  }

  function copyText(text) {
    text = String(text || '');
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).catch(function () { return fallbackCopyText(text); });
    }
    return Promise.resolve(fallbackCopyText(text));
  }

  function fallbackCopyText(text) {
    try {
      var area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', 'readonly');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      var ok = document.execCommand && document.execCommand('copy');
      document.body.removeChild(area);
      return !!ok;
    } catch (err) {
      return false;
    }
  }

  /* ---------- 新订单通知 ---------- */
  function requestAdminNotificationPermission() {
    if (adminNotificationAsked) return;
    adminNotificationAsked = true;
    try {
      if (window.__native && typeof window.__native.requestNotificationPermission === 'function') {
        window.__native.requestNotificationPermission();
        return;
      }
    } catch (err) { /* fall through */ }
    try {
      if (window.Notification && window.Notification.permission === 'default' &&
          typeof window.Notification.requestPermission === 'function') {
        var pending = window.Notification.requestPermission();
        if (pending && typeof pending.catch === 'function') pending.catch(function () {});
      }
    } catch (err) { /* ignore */ }
  }

  function notifyAdminLocal(title, body, tag) {
    var delivered = false;
    try {
      if (window.__native && typeof window.__native.notifyUser === 'function') {
        window.__native.notifyUser(String(title || ''), String(body || ''), String(tag || ''));
        delivered = true;
      }
    } catch (err) { /* fall through */ }
    if (delivered) return true;
    try {
      if (window.Notification && window.Notification.permission === 'granted') {
        new window.Notification(String(title || '玉城管理端'), {
          body: String(body || ''),
          tag: tag ? String(tag) : undefined
        });
        return true;
      }
    } catch (err) { /* fall through */ }
    toast((title ? title + '：' : '') + String(body || ''));
    return false;
  }

  function clockText() {
    var now = new Date();
    function p2(n) { return n < 10 ? '0' + n : String(n); }
    return p2(now.getHours()) + ':' + p2(now.getMinutes()) + ':' + p2(now.getSeconds());
  }

  function fmtTime(iso) {
    if (!iso) return '—';
    var date = new Date(iso);
    if (isNaN(date.getTime())) return String(iso);
    try {
      return date.toLocaleString('zh-CN', { hour12: false });
    } catch (err) {
      return date.toISOString().replace('T', ' ').slice(0, 19);
    }
  }

  function formatDuration(seconds) {
    var total = Math.max(0, Math.floor(Number(seconds) || 0));
    if (total <= 0) return '0 分钟';
    var days = Math.floor(total / 86400);
    var hours = Math.floor((total % 86400) / 3600);
    var minutes = Math.floor((total % 3600) / 60);
    var secs = total % 60;
    var parts = [];
    if (days) parts.push(days + ' 天');
    if (hours) parts.push(hours + ' 小时');
    if (minutes) parts.push(minutes + ' 分钟');
    if (!days && !hours && !minutes) parts.push(secs + ' 秒');
    return parts.slice(0, 2).join(' ');
  }

  function formatBytes(bytes) {
    var n = Number(bytes) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    if (n < 1024 * 1024 * 1024) return (n / 1048576).toFixed(1) + ' MB';
    return (n / 1073741824).toFixed(2) + ' GB';
  }

  function safeAvatar(url) {
    if (typeof url !== 'string') return '';
    if (url.length > 250000) return '';
    if (!/^data:image\/(?:png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(url)) return '';
    return url;
  }

  function initialOf(name) {
    var text = String(name || '?').trim();
    return text ? text.slice(0, 1).toUpperCase() : '?';
  }

  function badgeClass(badge) {
    if (badge === 'admin') return 'badge-admin';
    if (badge === 'god') return 'badge-god';
    if (badge === 'gold') return 'badge-gold';
    if (badge === 'booster') return 'badge-booster';
    return 'badge-user';
  }

  function badgeHtml(user) {
    var badge = (user && user.badge) || ((user && user.role === 'admin') ? 'admin' : 'user');
    var label = (user && user.badgeLabel) || ({ admin: '管理员', god: '战神打手', gold: '黄金打手', booster: '打手', user: '普通用户' }[badge]) || '普通用户';
    return '<span class="role-badge ' + badgeClass(badge) + '">' + esc(label) + '</span>';
  }

  function formalChip(user) {
    if (user && user.isFormal) return '<span class="chip brand">已绑邮箱</span>';
    return '<span class="chip gold">未绑定邮箱</span>';
  }

  function vipChip(user) {
    if (!user || !user.vipUntil) return '';
    if (user.vipActive) return '<span class="chip gold">VIP 至 ' + esc(fmtTime(user.vipUntil).slice(0, 10)) + '</span>';
    return '<span class="chip muted">VIP 已到期</span>';
  }

  function banChip(user) {
    if (!user || !user.isBanned) return '';
    return '<span class="chip danger-chip">封禁至 ' + esc(fmtTime(user.bannedUntil)) + '</span>';
  }

  function adminRoleAllowsView(viewName) {
    if (auth.role === 'merchant') return ADMIN_MERCHANT_VIEWS.indexOf(viewName) >= 0;
    return viewName !== 'store-settings';
  }

  function adminTabById(tabId) {
    for (var i = 0; i < ADMIN_TABS.length; i += 1) {
      if (ADMIN_TABS[i].id === tabId) return ADMIN_TABS[i];
    }
    return null;
  }

  function adminTabForView(viewName) {
    for (var i = 0; i < ADMIN_TABS.length; i += 1) {
      var tab = ADMIN_TABS[i];
      for (var j = 0; j < tab.views.length; j += 1) {
        if (tab.views[j][0] === viewName) return tab;
      }
    }
    return null;
  }

  function renderAdminSubnav(activeView) {
    var host = $('#adminSubnav');
    if (!host) return;
    var tab = adminTabForView(activeView);
    if (!tab) {
      host.innerHTML = '';
      return;
    }
    var buttons = tab.views.filter(function (pair) {
      return adminRoleAllowsView(pair[0]);
    }).map(function (pair) {
      var isActive = pair[0] === activeView;
      return '<button class="subnav-btn' + (isActive ? ' active' : '') +
        '" type="button" role="tab" aria-selected="' + (isActive ? 'true' : 'false') +
        '" data-action="switch-view" data-view="' + esc(pair[0]) + '">' + esc(pair[1]) + '</button>';
    });
    host.innerHTML = buttons.join('');
  }

  function setNavActive() {
    var nav = $('#adminNav');
    var active = view === 'detail' ? 'dashboard' : view;
    if (nav) {
      Array.prototype.forEach.call(nav.querySelectorAll('[data-view]'), function (button) {
        var isActive = button.getAttribute('data-view') === active;
        button.classList.toggle('active', isActive);
        if (isActive) button.setAttribute('aria-current', 'page');
        else button.removeAttribute('aria-current');
      });
    }
    renderAdminSubnav(active);
    var currentTab = adminTabForView(active);
    var bottom = $('#adminBottomNav');
    if (bottom) {
      Array.prototype.forEach.call(bottom.querySelectorAll('[data-tab]'), function (button) {
        var isActive = !!(currentTab && button.getAttribute('data-tab') === currentTab.id);
        button.classList.toggle('active', isActive);
        if (isActive) button.setAttribute('aria-current', 'page');
        else button.removeAttribute('aria-current');
      });
    }
  }

  function setNavOpen(open) {
    var nav = $('#adminNav');
    var toggle = $('#navToggle');
    if (!nav) return;
    nav.hidden = !open;
    if (toggle) {
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      toggle.textContent = open ? '✕ 收起' : '☰ 功能';
    }
  }

  function toggleNav() {
    var nav = $('#adminNav');
    if (!nav) return;
    setNavOpen(nav.hidden);
  }

  function switchAdminTab(tabId) {
    var tab = adminTabById(tabId);
    if (!tab) return;
    var allowedViews = tab.views.filter(function (pair) {
      return adminRoleAllowsView(pair[0]);
    });
    if (!allowedViews.length) return;
    var target = tab.defaultView;
    if (!adminRoleAllowsView(target)) target = allowedViews[0][0];
    switchView(target);
  }

  function switchView(next) {
    setNavOpen(false);
    if (!adminRoleAllowsView(next)) {
      next = auth.role === 'merchant' ? 'orders' : 'dashboard';
    }
    if (next === 'dashboard') { showDashboard(); return; }
    if (next === 'guests') { showGuests(); return; }
    if (next === 'inventory') { showInventory(); return; }
    if (next === 'feedback') { showFeedback(); return; }
    if (next === 'verifications') { showVerifications(); return; }
    if (next === 'welfare') { showWelfare(); return; }
    if (next === 'announcements') { showAnnouncements(); return; }
    if (next === 'mall') { showMall(); return; }
    if (next === 'products') { showProducts(); return; }
    if (next === 'store-settings') { showStoreSettings(); return; }
    if (next === 'bans') { showBans(); return; }
    if (next === 'support') { showSupport(); return; }
    if (next === 'orders') { showOrders(); return; }
    if (next === 'risk') { showRisk(); return; }
    if (next === 'logs') { showLogs(); return; }
    if (next === 'disputes') { showDisputes(); return; }
    showDashboard();
  }

  function dateLabelOf(value) {
    if (L && typeof L.isValidYmd === 'function' && L.isValidYmd(value)) {
      if (typeof L.dateLabel === 'function') return L.dateLabel(value);
    }
    return String(value || '—');
  }

  function recordNet(record) {
    if (L && typeof L.recordNetCents === 'function') return L.recordNetCents(record);
    var amount = Math.max(0, Number(record.amountCents) || 0);
    var fee = Math.max(0, Number(record.feeCents) || 0);
    var coupon = Math.min(Math.max(0, Number(record.couponDeductionCents) || 0), fee);
    return amount - fee + coupon;
  }

  /* ---------- 登录态 ---------- */
  function readAuth() {
    try {
      var raw = window.localStorage.getItem(AUTH_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (err) {
      return null;
    }
  }

  function writeAuth() {
    try {
      window.localStorage.setItem(AUTH_KEY, JSON.stringify({
        token: auth.token,
        username: auth.username,
        role: auth.role,
        publicId: auth.publicId,
        storeId: auth.storeId,
        storeName: auth.storeName
      }));
    } catch (err) { /* ignore */ }
  }

  function clearAuth() {
    try { window.localStorage.removeItem(AUTH_KEY); } catch (err) { /* ignore */ }
  }

  function applyAdminSignature(method, path, bodyText, headers) {
    if (!window.__native || typeof window.__native.signRequest !== 'function') return;
    try {
      var packed = String(window.__native.signRequest(method, path, bodyText || '') || '');
      if (!packed) return;
      var parts = packed.split('|');
      if (parts.length !== 4) return;
      headers['X-Jingji-Admin-Client'] = 'JingjiDadanAdmin';
      headers['X-Jingji-Admin'] = parts[0];
      headers['X-Jingji-Admin-Ts'] = parts[1];
      headers['X-Jingji-Admin-Nonce'] = parts[2];
      headers['X-Jingji-Admin-Sign'] = parts[3];
    } catch (err) { /* 网页版没有原生桥，继续普通请求 */ }
  }

  function api(method, path, body) {
    var headers = { 'Accept': 'application/json' };
    if (auth.token) headers['Authorization'] = 'Bearer ' + auth.token;
    var init = { method: method, headers: headers, cache: 'no-store' };
    var bodyText = '';
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      bodyText = JSON.stringify(body);
      init.body = bodyText;
    }
    applyAdminSignature(method, path, bodyText, headers);
    return fetch(path, init).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (err) { data = null; }
        if (!res.ok) {
          var error = new Error((data && data.error) || ('请求失败（' + res.status + '）'));
          error.status = res.status;
          if (res.status === 401 && auth.token && path !== '/api/login') expireSession();
          throw error;
        }
        return data || {};
      });
    }, function () {
      var offline = new Error('无法连接服务器，请检查网络');
      offline.offline = true;
      throw offline;
    });
  }

  function apiBlob(path) {
    var headers = { 'Accept': 'image/*' };
    if (auth.token) headers['Authorization'] = 'Bearer ' + auth.token;
    applyAdminSignature('GET', path, '', headers);
    return fetch(path, { headers: headers, cache: 'no-store' }).then(function (res) {
      if (!res.ok) {
        return res.text().then(function (text) {
          var data = null;
          try { data = text ? JSON.parse(text) : null; } catch (err) { data = null; }
          var error = new Error((data && data.error) || ('图片加载失败（' + res.status + '）'));
          error.status = res.status;
          if (res.status === 401 && auth.token) expireSession();
          throw error;
        });
      }
      return res.blob();
    }, function () {
      var offline = new Error('无法连接服务器，请检查网络');
      offline.offline = true;
      throw offline;
    });
  }

  function errorText(err) {
    if (err && err.offline) return '无法连接服务器，请检查网络';
    if (err && err.message) return err.message;
    return '操作失败，请稍后再试';
  }

  function showLogin(message) {
    window.clearTimeout(pollTimer);
    pollTimer = null;
    stopOrderNotifyPoll();
    $('#loginView').hidden = false;
    $('#appView').hidden = true;
    setError($('#loginError'), message || '');
    var pass = $('#loginPass');
    if (pass) pass.value = '';
    window.setTimeout(function () { refreshDeviceTrust(false); }, 500);
    window.setTimeout(function () {
      var target = $('#loginUser').value ? $('#loginPass') : $('#loginUser');
      if (target) {
        try { target.focus(); } catch (err) { /* ignore */ }
      }
    }, 40);
  }

  function setLoginRole(role) {
    loginRole = role === 'merchant' ? 'merchant' : 'admin';
    var tabs = $('#loginRoleTabs');
    if (tabs) {
      Array.prototype.forEach.call(tabs.querySelectorAll('[data-login-role]'), function (button) {
        var active = button.getAttribute('data-login-role') === loginRole;
        button.classList.toggle('active', active);
        if (active) button.setAttribute('aria-current', 'page');
        else button.removeAttribute('aria-current');
      });
    }
    var title = $('#loginTitle');
    if (title) title.textContent = loginRole === 'merchant' ? '商家登录' : '管理员登录';
    var lead = $('#loginLead');
    if (lead) lead.textContent = loginRole === 'merchant'
      ? '商家登录后只能管理自己店铺的商品、库存、订单和客服，不能进入平台管理功能。'
      : '登录后可查看服务器上所有用户的打单数据，并重置密码或删除普通账号。';
    var button = $('#loginBtn');
    if (button && !loginBusy) button.textContent = loginRole === 'merchant' ? '登录商家端' : '登录管理端';
  }

  function adminDevicePayload() {
    if (!window.__adminDevice || typeof window.__adminDevice !== 'object') return null;
    return {
      imei1: String(window.__adminDevice.imei1 || ''),
      imei2: String(window.__adminDevice.imei2 || ''),
      deviceId: String(window.__adminDevice.deviceId || ''),
      model: String(window.__adminDevice.model || '')
    };
  }

  var deviceTrustKey = '';
  var deviceTrustRequest = 0;

  function showDeviceTrust(trusted) {
    var hint = $('#loginTrust');
    var guard = $('#loginGuard');
    if (hint) {
      hint.hidden = false;
      hint.textContent = trusted
        ? '本机设备已受服务器信任，无需填写安全验证。'
        : '未识别到本机的免验证设备，请填写下方安全验证；也可允许电话权限后重新打开管理端。';
    }
    if (guard) {
      guard.hidden = trusted;
      if (trusted) guard.open = false;
    }
    if (trusted) {
      ['#loginWechat', '#loginEmail', '#loginPhone4'].forEach(function (selector) {
        var field = $(selector);
        if (field) field.value = '';
      });
    }
  }

  function refreshDeviceTrust(force) {
    var device = adminDevicePayload();
    if (!device || !device.deviceId) return;
    var key = [device.deviceId, device.imei1, device.imei2, device.model].join('|');
    if (!force && key === deviceTrustKey) return;
    deviceTrustKey = key;
    deviceTrustRequest += 1;
    var requestId = deviceTrustRequest;
    api('POST', '/api/admin/owner-device-check', { device: device }).then(function (res) {
      if (requestId !== deviceTrustRequest) return;
      showDeviceTrust(!!(res && res.trusted));
    }).catch(function () {
      if (requestId !== deviceTrustRequest) return;
      /* 网页版或网络异常时保持验证资料可见，避免误跳过。 */
    });
  }

  window.__adminDeviceReady = function () {
    refreshDeviceTrust(true);
  };

  function showApp() {
    $('#loginView').hidden = true;
    $('#appView').hidden = false;
    updateWho();
  }

  function updateWho() {
    var el = $('#whoami');
    if (el) {
      var who = auth.role === 'merchant'
        ? '商家 · ' + (auth.storeName || '店铺') + (auth.publicId ? ' · ' + auth.publicId : '')
        : '管理员 · ' + (auth.username || '') + (auth.publicId ? ' · ' + auth.publicId : '');
      el.textContent = auth.username ? who : '';
    }
    applyNavForRole();
  }

  function applyNavForRole() {
    var nav = $('#adminNav');
    if (!nav) return;
    Array.prototype.forEach.call(nav.querySelectorAll('[data-view]'), function (button) {
      var target = button.getAttribute('data-view');
      var hide = !adminRoleAllowsView(target);
      button.hidden = hide;
      if (hide) button.style.display = 'none';
      else button.style.display = '';
    });
    Array.prototype.forEach.call(nav.querySelectorAll('.nav-group'), function (group) {
      var visible = Array.prototype.some.call(group.querySelectorAll('[data-view]'), function (button) {
        return !button.hidden && button.style.display !== 'none';
      });
      group.hidden = !visible;
    });
    var bottom = $('#adminBottomNav');
    if (bottom) {
      Array.prototype.forEach.call(bottom.querySelectorAll('[data-tab]'), function (button) {
        var tab = adminTabById(button.getAttribute('data-tab'));
        var visible = !!(tab && tab.views.some(function (pair) {
          return adminRoleAllowsView(pair[0]);
        }));
        button.hidden = !visible;
        button.style.display = visible ? '' : 'none';
      });
    }
    renderAdminSubnav(view === 'detail' ? 'dashboard' : view);
  }

  function setLive(text) {
    var el = $('#liveStatus');
    if (el) el.textContent = text;
  }

  function expireSession() {
    auth = { token: '', username: '', role: '', publicId: '', storeId: 0, storeName: '' };
    clearAuth();
    closeModal(true);
    resetState();
    showLogin('登录已过期，请重新登录');
  }

  function resetState() {
    overview = null;
    usersState = { items: [], total: 0, limit: PAGE_SIZE, offset: 0, viewer: null, classes: { all: 0, formal: 0, guest: 0, banned: 0 }, classFilter: 'all' };
    feedbackState = { status: 'open', q: '', items: [], openCount: 0, resolvedCount: 0, retentionHours: 168, mailConfigured: false, seq: 0 };
    verificationState = { status: 'pending', items: [], counts: {}, seq: 0 };
    welfareState = { selected: null, results: [], items: [], mailConfigured: false, seq: 0 };
    announcementState = { items: [], seq: 0 };
    mallState = { tab: 'applications', apps: [], orders: [], counts: {}, seq: 0 };
    ordersState = { status: 'all', items: [], seq: 0 };
    riskState = { status: 'open', q: '', items: [], openCount: 0, clearedCount: 0, seq: 0 };
    window.clearTimeout(logState.searchTimer);
    logState = { category: '', level: '', q: '', items: [], total: 0, seq: 0, searchTimer: null };
    disputeState = { status: 'open', items: [], seq: 0 };
    storeState = { stores: [], merchants: [], seq: 0 };
    productState = {
      items: [], accounts: [], totals: {}, tab: 'products',
      service: { status: 'open', label: '正常营业', note: '', acceptOrders: true }, seq: 0
    };
    productEditor = { id: null, imageData: '', qrData: '', removeImage: false, removeQr: false, busy: false };
    banState = { status: 'active', items: [], counts: {}, seq: 0 };
    supportAdminState = {
      tab: 'threads', status: 'active', items: [], counts: {}, currentId: null,
      current: null, settings: {}, keywords: [], keywordEditingId: null,
      keywordDraft: null, replyDraft: '', replyBusy: false, threadSeq: 0
    };
    guestsState = { q: '', items: [], total: 0, guestTotal: 0, feedbackTotal: 0, supportTotal: 0, seq: 0, searched: false };
    inventoryState = {
      tab: 'overview', data: null, loading: false, error: '', seq: 0,
      productQuery: '', kindFilter: 'all', docDraft: null
    };
    deviceGrantNotice = '';
    view = 'dashboard';
    currentUserId = null;
    currentUser = null;
    currentData = null;
    listQuery = '';
    listSeq += 1;
    detailSeq += 1;
    lastUnread = null;
    window.clearTimeout(feedbackSearchTimer);
    window.clearTimeout(welfareSearchTimer);
    window.clearTimeout(guestsTimer);
    setNavOpen(false);
  }

  function doLogout() {
    var token = auth.token;
    if (token) {
      var headers = { 'Authorization': 'Bearer ' + token, 'Accept': 'application/json' };
      applyAdminSignature('POST', '/api/logout', '', headers);
      fetch('/api/logout', {
        method: 'POST',
        headers: headers
      }).catch(function () {});
    }
    auth = { token: '', username: '', role: '', publicId: '', storeId: 0, storeName: '' };
    clearAuth();
    resetState();
    showLogin('');
  }

  function submitLogin() {
    if (loginBusy) return;
    requestAdminNotificationPermission();
    var username = String(($('#loginUser') || {}).value || '').trim();
    var password = String(($('#loginPass') || {}).value || '');
    var wechat = String(($('#loginWechat') || {}).value || '').trim();
    var qqEmail = String(($('#loginEmail') || {}).value || '').trim();
    var phoneLast4 = String(($('#loginPhone4') || {}).value || '').trim();
    var device = adminDevicePayload();
    var errorEl = $('#loginError');
    setError(errorEl, '');
    if (!username || !password) {
      setError(errorEl, '请输入管理员账号和密码');
      return;
    }
    if (qqEmail && qqEmail.indexOf('@') < 0) {
      setError(errorEl, 'QQ 邮箱需要包含 @');
      return;
    }
    if (phoneLast4 && !/^\d{4}$/.test(phoneLast4)) {
      setError(errorEl, '手机号后四位需要是 4 位数字');
      return;
    }
    loginBusy = true;
    var button = $('#loginBtn');
    if (button) {
      button.disabled = true;
      button.textContent = '正在登录…';
    }
    var payload = { username: username, password: password, portal: loginRole };
    if (wechat) payload.wechat = wechat;
    if (qqEmail) payload.qqEmail = qqEmail;
    if (phoneLast4) payload.phoneLast4 = phoneLast4;
    if (device) payload.device = device;
    api('POST', '/api/login', payload).then(function (res) {
      if (!res || !res.token) throw new Error('服务器返回异常');
      if (res.role !== 'admin' && res.role !== 'merchant') {
        throw new Error('不是管理员，不能登录管理端');
      }
      if (loginRole === 'admin' && res.role !== 'admin') throw new Error('请选择商家登录');
      if (loginRole === 'merchant' && res.role !== 'merchant') throw new Error('请选择管理员登录');
      auth = {
        token: String(res.token), username: String(res.username || username), role: String(res.role),
        publicId: String(res.publicId || ''), storeId: Number(res.storeId || res.merchantStoreId) || 0,
        storeName: String(res.storeName || '')
      };
      writeAuth();
      var pass = $('#loginPass');
      if (pass) pass.value = '';
      var guardFields = ['#loginWechat', '#loginEmail', '#loginPhone4'];
      guardFields.forEach(function (selector) {
        var field = $(selector);
        if (field) field.value = '';
      });
      resetState();
      showApp();
      startOrderNotifyPoll();
      if (auth.role === 'merchant') showOrders(); else showDashboard();
    }).catch(function (err) {
      setError(errorEl, errorText(err));
    }).then(function () {
      var guardFields = ['#loginWechat', '#loginEmail', '#loginPhone4'];
      guardFields.forEach(function (selector) {
        var field = $(selector);
        if (field) field.value = '';
      });
      loginBusy = false;
      if (button) {
        button.disabled = false;
        button.textContent = loginRole === 'merchant' ? '登录商家端' : '登录管理端';
      }
    });
  }

  /* ---------- 弹窗 ---------- */
  function openModal(options) {
    modalState = {
      onConfirm: options.onConfirm,
      busy: false
    };
    var root = $('#modalRoot');
    $('#modalTitle').textContent = options.title || '';
    $('#modalBody').innerHTML = options.bodyHtml || '';
    setError($('#modalError'), '');
    var confirm = $('#modalConfirm');
    confirm.textContent = options.confirmLabel || '确定';
    confirm.className = options.danger ? 'primary-btn danger' : 'primary-btn';
    confirm.disabled = false;
    root.hidden = false;
    window.setTimeout(function () {
      var input = $('#modalBody input');
      if (input) {
        try { input.focus(); } catch (err) { /* ignore */ }
      }
    }, 40);
  }

  function closeModal(force) {
    if (modalState && modalState.busy && !force) return;
    modalState = null;
    var root = $('#modalRoot');
    if (root) root.hidden = true;
    if (proofObjectUrl) {
      try { URL.revokeObjectURL(proofObjectUrl); } catch (err) { /* ignore */ }
      proofObjectUrl = '';
    }
    var body = $('#modalBody');
    if (body) body.innerHTML = '';
    setError($('#modalError'), '');
  }

  function setModalBusy(busy) {
    if (!modalState) return;
    modalState.busy = busy;
    var button = $('#modalConfirm');
    if (button) button.disabled = busy;
  }

  function confirmModal() {
    if (!modalState || modalState.busy) return;
    if (typeof modalState.onConfirm === 'function') modalState.onConfirm();
  }

  function passwordFields(prefix, firstLabel, secondLabel) {
    return '<label class="field-block"><span class="field-label">' + esc(firstLabel) + '</span>' +
        '<input class="field-input" id="' + prefix + '1" type="password" maxlength="128" autocomplete="new-password" placeholder="至少 6 位"></label>' +
      '<label class="field-block"><span class="field-label">' + esc(secondLabel) + '</span>' +
        '<input class="field-input" id="' + prefix + '2" type="password" maxlength="128" autocomplete="new-password" placeholder="再输入一次"></label>';
  }

  function openResetModal(user) {
    openModal({
      title: '重置密码',
      bodyHtml: '<p>为账号 <strong>' + esc(user.username) + '</strong> 设置一个新密码。重置后，对方所有已登录设备会被强制退出。</p>' +
        passwordFields('resetPass', '新密码', '确认新密码'),
      confirmLabel: '重置密码',
      danger: true,
      onConfirm: function () {
        var p1 = String(($('#resetPass1') || {}).value || '');
        var p2 = String(($('#resetPass2') || {}).value || '');
        if (p1.length < 6) {
          setError($('#modalError'), '新密码至少 6 位');
          return;
        }
        if (p1.length > 128) {
          setError($('#modalError'), '新密码太长了');
          return;
        }
        if (p1 !== p2) {
          setError($('#modalError'), '两次输入的新密码不一样');
          return;
        }
        setModalBusy(true);
        api('POST', '/api/admin/users/' + encodeURIComponent(String(user.id)) + '/reset-password', {
          newPassword: p1
        }).then(function () {
          closeModal(true);
          toast('已重置 ' + user.username + ' 的密码');
        }).catch(function (err) {
          if (!auth.token) return;
          setModalBusy(false);
          setError($('#modalError'), errorText(err));
        });
      }
    });
  }

  function openDeleteModal(user) {
    openModal({
      title: '删除账号',
      bodyHtml: '<p>确定删除账号 <strong>' + esc(user.username) + '</strong> 吗？</p>' +
        '<p class="danger-note">服务器上的全部数据都会删除，包括账单记录、优惠券、市场价和个人资料，无法恢复。</p>',
      confirmLabel: '删除账号',
      danger: true,
      onConfirm: function () {
        setModalBusy(true);
        api('DELETE', '/api/admin/users/' + encodeURIComponent(String(user.id))).then(function () {
          closeModal(true);
          toast('已删除账号 ' + user.username);
          if (view === 'detail' && String(currentUserId) === String(user.id)) {
            view = 'dashboard';
            currentUserId = null;
            currentUser = null;
            currentData = null;
            showDashboard();
          } else {
            loadUsers();
          }
        }).catch(function (err) {
          if (!auth.token) return;
          setModalBusy(false);
          setError($('#modalError'), errorText(err));
        });
      }
    });
  }

  function openChangePasswordModal() {
    openModal({
      title: '修改管理员密码',
      bodyHtml: '<p>修改管理员登录密码。当前设备会保持登录，其他设备上的管理员会话会失效。</p>' +
        '<label class="field-block"><span class="field-label">原密码</span>' +
          '<input class="field-input" id="adminOldPass" type="password" maxlength="128" autocomplete="current-password"></label>' +
        passwordFields('adminNewPass', '新密码', '确认新密码'),
      confirmLabel: '保存新密码',
      onConfirm: function () {
        var oldPassword = String(($('#adminOldPass') || {}).value || '');
        var p1 = String(($('#adminNewPass1') || {}).value || '');
        var p2 = String(($('#adminNewPass2') || {}).value || '');
        if (!oldPassword) {
          setError($('#modalError'), '请输入原密码');
          return;
        }
        if (p1.length < 6) {
          setError($('#modalError'), '新密码至少 6 位');
          return;
        }
        if (p1.length > 128) {
          setError($('#modalError'), '新密码太长了');
          return;
        }
        if (p1 !== p2) {
          setError($('#modalError'), '两次输入的新密码不一样');
          return;
        }
        setModalBusy(true);
        api('POST', '/api/account/password', {
          oldPassword: oldPassword,
          newPassword: p1
        }).then(function () {
          closeModal(true);
          toast('管理员密码已修改');
        }).catch(function (err) {
          if (!auth.token) return;
          setModalBusy(false);
          setError($('#modalError'), errorText(err));
        });
      }
    });
  }

  function openFeedbackReplyModal(item, resolve) {
    if (!item) return;
    var user = item.user || null;
    var who = user
      ? ((user.nickname || user.username) + ' @' + user.username)
      : '游客 / 未登录用户';
    openModal({
      title: resolve ? '回复并完成反馈' : '回复反馈',
      bodyHtml: '<p>反馈来自 <strong>' + esc(who) + '</strong>（' + esc(item.category || '其他') + '）：</p>' +
        '<p class="feedback-quote">' + esc(item.content || '') + '</p>' +
        '<label class="field-block"><span class="field-label">回复内容</span>' +
          '<textarea class="field-textarea" id="feedbackReplyText" rows="5" maxlength="2000" placeholder="填写给用户的回复…"></textarea></label>' +
        '<label class="check-row"><input type="checkbox" id="feedbackResolve"' + (resolve ? ' checked' : '') + '> 同时标记为处理完成并压缩归档（保留 ' + esc(feedbackState.retentionHours || 168) + ' 小时）</label>',
      confirmLabel: '发送',
      onConfirm: function () {
        var reply = String(($('#feedbackReplyText') || {}).value || '').trim();
        var shouldResolve = !!($('#feedbackResolve') || {}).checked;
        if (!reply && !shouldResolve) {
          setError($('#modalError'), '请填写回复内容');
          return;
        }
        if (shouldResolve && !reply) {
          setError($('#modalError'), '请先填写回复，再标记完成');
          return;
        }
        setModalBusy(true);
        api('POST', '/api/admin/feedback/' + encodeURIComponent(String(item.id)) + '/reply', {
          reply: reply,
          resolve: shouldResolve
        }).then(function () {
          closeModal(true);
          toast(shouldResolve ? '已回复并归档处理' : '回复已发送');
          loadFeedback();
          loadOverview().catch(function () {});
        }).catch(function (err) {
          if (!auth.token) return;
          setModalBusy(false);
          setError($('#modalError'), errorText(err));
        });
      }
    });
  }

  function openBanModal(user) {
    if (!user) return;
    var presets = overview && Array.isArray(overview.banPresets) ? overview.banPresets : [];
    var options = '<option value="">自定义封禁</option>' + presets.map(function (preset) {
      return '<option value="' + esc(preset.key) + '" data-seconds="' + esc(preset.seconds) + '" data-reason="' + esc(preset.reason) + '">' +
        esc(preset.label) + '</option>';
    }).join('');
    openModal({
      title: '封禁账号',
      bodyHtml: '<p>封禁 <strong>' + esc(user.nickname || user.username) + '</strong>（@' + esc(user.username) + '），最长 3650 天。封禁后该账号无法登录正式服。</p>' +
        '<label class="field-block"><span class="field-label">预设理由</span>' +
          '<select class="field-input" id="banPreset">' + options + '</select></label>' +
        '<div class="field-grid-2">' +
          '<label class="field-block"><span class="field-label">封禁时长</span><input class="field-input" id="banAmount" type="number" min="1" step="1" value="1"></label>' +
          '<label class="field-block"><span class="field-label">单位</span>' +
            '<select class="field-input" id="banUnit"><option value="1">秒</option><option value="60">分钟</option><option value="3600">小时</option><option value="86400" selected>天</option></select></label>' +
        '</div>' +
        '<label class="field-block"><span class="field-label">封禁理由</span>' +
          '<input class="field-input" id="banReason" type="text" maxlength="120" placeholder="填写理由或选择预设"></label>',
      confirmLabel: '确认封禁',
      danger: true,
      onConfirm: function () {
        var preset = String(($('#banPreset') || {}).value || '');
        var amount = Number(($('#banAmount') || {}).value);
        var unit = Number(($('#banUnit') || {}).value);
        var reason = String(($('#banReason') || {}).value || '').trim();
        if (!preset && (!isFinite(amount) || amount <= 0)) {
          setError($('#modalError'), '请输入大于 0 的封禁时长');
          return;
        }
        var seconds;
        if (preset) {
          var option = null;
          var select = $('#banPreset');
          for (var i = 0; i < (select ? select.options.length : 0); i += 1) {
            if (select.options[i].value === preset) { option = select.options[i]; break; }
          }
          seconds = Number(option && option.getAttribute('data-seconds')) || 0;
          if (!reason && option) reason = option.getAttribute('data-reason') || '';
        } else {
          seconds = Math.round(amount * unit);
        }
        if (!isFinite(seconds) || seconds < 60) {
          setError($('#modalError'), '封禁时间至少 60 秒');
          return;
        }
        if (seconds > 3650 * 86400) {
          setError($('#modalError'), '最长只能封禁 3650 天');
          return;
        }
        if (!reason) {
          setError($('#modalError'), '请填写封禁理由');
          return;
        }
        setModalBusy(true);
        api('POST', '/api/admin/users/' + encodeURIComponent(String(user.id)) + '/ban', {
          durationSeconds: seconds,
          reason: reason,
          preset: preset
        }).then(function () {
          closeModal(true);
          toast('已封禁 ' + (user.nickname || user.username));
          loadOverview().catch(function () {});
          if (view === 'detail' && String(currentUserId) === String(user.id)) refreshDetail();
        }).catch(function (err) {
          if (!auth.token) return;
          setModalBusy(false);
          setError($('#modalError'), errorText(err));
        });
      }
    });
  }

  function openUnbanModal(user) {
    if (!user) return;
    openModal({
      title: '解除封禁',
      bodyHtml: '<p>确定解除 <strong>' + esc(user.nickname || user.username) + '</strong> 的封禁吗？解除后可以立即登录。</p>',
      confirmLabel: '解除封禁',
      onConfirm: function () {
        setModalBusy(true);
        api('POST', '/api/admin/users/' + encodeURIComponent(String(user.id)) + '/ban', {
          durationSeconds: 0
        }).then(function () {
          closeModal(true);
          toast('已解除封禁');
          loadOverview().catch(function () {});
          if (view === 'detail' && String(currentUserId) === String(user.id)) refreshDetail();
        }).catch(function (err) {
          if (!auth.token) return;
          setModalBusy(false);
          setError($('#modalError'), errorText(err));
        });
      }
    });
  }

  function openVerificationModal(item, approve) {
    if (!item) return;
    var user = item.user || {};
    openModal({
      title: approve ? '通过认证申请' : '拒绝认证申请',
      bodyHtml: '<p>将 <strong>' + esc(user.nickname || user.username || '用户') + '</strong>（@' + esc(user.username || '') + '）的认证申请' +
        (approve ? ' <strong>通过</strong>' : ' 拒绝') + '。</p>' +
        '<p class="panel-sub">申请等级：' + esc(item.badgeLabel || item.badge) + ' · 巅峰赛 ' + esc(item.peakScore) + ' 分</p>' +
        (item.note ? '<p class="feedback-quote">' + esc(item.note) + '</p>' : '') +
        '<label class="field-block"><span class="field-label">管理员备注（可选）</span>' +
          '<input class="field-input" id="verificationNote" type="text" maxlength="300" placeholder="将出现在用户的消息通知里"></label>',
      confirmLabel: approve ? '通过认证' : '拒绝申请',
      danger: !approve,
      onConfirm: function () {
        var note = String(($('#verificationNote') || {}).value || '').trim();
        setModalBusy(true);
        api('POST', '/api/admin/verifications/' + encodeURIComponent(String(item.id)) + '/review', {
          approve: !!approve,
          note: note
        }).then(function () {
          closeModal(true);
          toast(approve ? '已通过认证' : '已拒绝认证申请');
          loadVerifications();
          loadOverview().catch(function () {});
        }).catch(function (err) {
          if (!auth.token) return;
          setModalBusy(false);
          setError($('#modalError'), errorText(err));
        });
      }
    });
  }

  function openVerificationProof(item) {
    if (!item) return;
    var user = item.user || {};
    apiBlob('/api/admin/verifications/' + encodeURIComponent(String(item.id)) + '/proof').then(function (blob) {
      if (proofObjectUrl) URL.revokeObjectURL(proofObjectUrl);
      proofObjectUrl = URL.createObjectURL(blob);
      openModal({
        title: '认证证明图片 · ' + (user.nickname || user.username || '用户'),
        bodyHtml: '<p class="panel-sub">申请等级：' + esc(item.badgeLabel || item.badge) +
          ' · 巅峰赛 ' + esc(item.peakScore) + ' 分 · 联系方式：' + esc(item.contact || '未填写') + '</p>' +
          '<div class="proof-view"><img src="' + esc(proofObjectUrl) + '" alt="认证证明图片"></div>',
        confirmLabel: '关闭',
        onConfirm: function () { closeModal(true); }
      });
    }).catch(function (err) {
      if (!auth.token) return;
      toast(errorText(err));
    });
  }

  function openAnnouncementDeleteModal(item) {
    if (!item) return;
    openModal({
      title: '删除公告',
      bodyHtml: '<p>确定删除公告「<strong>' + esc(item.title) + '</strong>」吗？删除后用户端不再显示。</p>',
      confirmLabel: '删除公告',
      danger: true,
      onConfirm: function () {
        setModalBusy(true);
        api('DELETE', '/api/admin/announcements/' + encodeURIComponent(String(item.id))).then(function () {
          closeModal(true);
          toast('公告已删除');
          loadAnnouncements();
        }).catch(function (err) {
          if (!auth.token) return;
          setModalBusy(false);
          setError($('#modalError'), errorText(err));
        });
      }
    });
  }

  /* ---------- 概览 ---------- */
  function alertKindLabel(kind) {
    if (kind === 'storage') return '存储空间';
    if (kind === 'unknown_requests') return '异常请求';
    return '系统';
  }

  function alertAreaHtml() {
    if (!overview) return '<div class="loading-card">正在加载管理员预警…</div>';
    var alerts = Array.isArray(overview.alerts) ? overview.alerts : [];
    if (!alerts.length) {
      return '<section class="alert-panel alert-panel-collapsed">' +
        '<div class="alert-summary"><h2>管理员预警</h2>' +
          '<span class="alert-summary-note"><span class="dot ok"></span>暂无预警</span>' +
        '</div>' +
      '</section>';
    }
    var unread = Number(overview.unreadAlertCount) || 0;
    var rows = alerts.slice(0, 8).map(function (alert) {
      var level = alert.level === 'critical' ? 'critical' : '';
      return '<div class="alert-item ' + level + (alert.seen ? '' : ' unread') + '">' +
        '<span class="alert-dot"></span>' +
        '<div>' +
          '<span class="tag ' + (alert.level === 'critical' ? 'danger' : 'gold') + '">' + esc(alertKindLabel(alert.kind)) + '</span>' +
          '<p>' + esc(alert.message) + '</p>' +
          '<time>' + esc(fmtTime(alert.createdAt)) + '</time>' +
        '</div>' +
      '</div>';
    }).join('');
    return '<section class="alert-panel' + (alertExpanded ? ' expanded' : '') + '">' +
      '<button class="alert-toggle" type="button" data-action="toggle-alerts" aria-expanded="' + (alertExpanded ? 'true' : 'false') + '">' +
        '<span class="alert-toggle-title">管理员预警' +
          (unread > 0 ? ' <span class="tag danger">' + unread + ' 条未读</span>' : '') +
        '</span>' +
        '<span class="alert-toggle-side">' + (alertExpanded ? '收起' : '展开') +
          '<span class="alert-chevron' + (alertExpanded ? ' up' : '') + '" aria-hidden="true"></span>' +
        '</span>' +
      '</button>' +
      '<div class="alert-body"' + (alertExpanded ? '' : ' hidden') + '>' +
        '<div class="alert-list">' + rows + '</div>' +
        (unread > 0 ? '<div class="alert-actions"><button class="ghost-btn sm" type="button" data-action="read-alerts">全部标为已读</button></div>' : '') +
      '</div>' +
    '</section>';
  }

  function storagePanelHtml() {
    var storage = overview && overview.storage ? overview.storage : null;
    if (!storage) return '';
    var pct = Number(storage.percent) || 0;
    var safePct = Math.max(0, Math.min(100, pct));
    var level = storage.level === 'critical' ? 'critical' : (storage.level === 'warn' ? 'warn' : 'ok');
    var levelLabel = level === 'critical' ? '告急' : (level === 'warn' ? '偏高' : '正常');
    var levelClass = level === 'critical' ? 'danger' : (level === 'warn' ? 'warn' : '');
    var barPct = safePct > 0 ? Math.max(safePct, 2) : 0;
    return '<section class="panel">' +
      '<div class="storage-head">' +
        '<h2>服务器存储空间</h2>' +
        '<span class="tag ' + levelClass + '">' + esc(levelLabel) + ' · ' + pct.toFixed(1) + '%</span>' +
      '</div>' +
      '<div class="storage-meter"><div class="storage-fill ' + (level === 'ok' ? '' : level) + '" style="width:' + barPct + '%"></div></div>' +
      '<div class="storage-meta">' +
        '<div><span>数据目录已用</span><strong>' + esc(formatBytes(storage.dataDirBytes)) + '</strong></div>' +
        '<div><span>数据库文件</span><strong>' + esc(formatBytes(storage.dbBytes)) + '</strong></div>' +
        '<div><span>用户数据（压缩后）</span><strong>' + esc(formatBytes(storage.storedDataBytes)) + '</strong></div>' +
      '</div>' +
      '<p class="storage-note">存储预算 ' + esc(formatBytes(storage.limitBytes)) + '（可用环境变量 STORAGE_LIMIT_MB 调整）。用户上传的数据会先在服务器上用 zlib 压缩再存入数据库，以节省空间；达到 75% 会预警，达到 90% 会告急。</p>' +
    '</section>';
  }

  function loadPanelHtml() {
    var load = overview && overview.load ? overview.load : null;
    if (!load) return '';
    var pct = Math.max(0, Math.min(100, Number(load.percent) || 0));
    var level = pct >= 90 ? 'danger' : (pct >= 75 ? 'warn' : 'ok');
    var levelLabel = pct >= 90 ? '告急' : (pct >= 75 ? '偏高' : '正常');
    function meter(label, value, detail) {
      var safe = Math.max(0, Math.min(100, Number(value) || 0));
      return '<div class="load-row">' +
        '<div class="load-row-head"><span>' + esc(label) + '</span><strong>' + safe.toFixed(1) + '%</strong></div>' +
        '<div class="load-bar"><div class="load-bar-fill ' + (safe >= 90 ? 'danger' : (safe >= 75 ? 'warn' : '')) + '" style="width:' + Math.max(safe, safe > 0 ? 2 : 0) + '%"></div></div>' +
        '<div class="load-row-detail">' + esc(detail) + '</div>' +
      '</div>';
    }
    var memoryDetail = formatBytes(load.memoryUsedBytes) + ' / ' + formatBytes(load.memoryTotalBytes);
    var diskDetail = formatBytes(load.diskUsedBytes) + ' / ' + formatBytes(load.diskTotalBytes);
    return '<section class="panel load-panel">' +
      '<div class="load-head">' +
        '<div class="load-ring" style="--load-pct:' + pct + '">' +
          '<span><strong>' + pct.toFixed(1) + '%</strong><small>综合负荷</small></span>' +
        '</div>' +
        '<div class="load-copy">' +
          '<div class="storage-head"><h2>服务器当前负荷</h2><span class="tag ' + (level === 'danger' ? 'danger' : (level === 'warn' ? 'warn' : '')) + '">' + esc(levelLabel) + '</span></div>' +
          '<p class="panel-sub">取 CPU、内存、磁盘三项中的最高占用；CPU ' + esc(load.cpuCount || '—') + ' 核，负载 ' + esc(load.load1 == null ? '—' : load.load1) + '。</p>' +
          '<p class="panel-sub">采样时间 ' + esc(fmtTime(load.sampledAt)) + '</p>' +
        '</div>' +
      '</div>' +
      '<div class="load-grid">' +
        meter('CPU', load.cpuPercent, '短期采样') +
        meter('内存', load.memoryPercent, memoryDetail) +
        meter('磁盘', load.diskPercent, diskDetail) +
      '</div>' +
    '</section>';
  }

  function dataManagementHtml() {
    var limit = overview && overview.deviceRegistrationLimit ? overview.deviceRegistrationLimit : 2;
    var retention = overview && overview.feedbackRetentionHours ? overview.feedbackRetentionHours : 168;
    var trial = overview && overview.guestTrialDays ? overview.guestTrialDays : 3;
    return '<section class="panel data-panel" id="dataManagement">' +
      '<div class="panel-head">' +
        '<h2>数据管理</h2>' +
        '<span class="tag neutral">按用户增加设备次数</span>' +
      '</div>' +
      '<p class="panel-sub">默认每台手机允许注册 <strong>' + esc(limit) + '</strong> 次（只读，不再全局修改）。需要给某位用户当前绑定的手机增加注册次数时，填写用户 ID 和增加次数；只影响该设备，其他用户不变。</p>' +
      '<div class="data-limit-row">' +
        '<label for="deviceGrantUser">用户 ID（账号列表里的数字 ID）</label>' +
        '<div class="data-limit-control">' +
          '<input class="field-input" id="deviceGrantUser" type="number" min="1" inputmode="numeric" placeholder="例如 12">' +
          '<select class="field-input" id="deviceGrantDelta" aria-label="增加次数">' +
            '<option value="1">+1 次</option><option value="2">+2 次</option><option value="3">+3 次</option>' +
            '<option value="5">+5 次</option><option value="10">+10 次</option>' +
          '</select>' +
          '<button class="primary-btn sm" type="button" data-action="grant-device-registration">增加该设备次数</button>' +
        '</div>' +
      '</div>' +
      (deviceGrantNotice ? '<div class="notice-inline good" id="deviceGrantResult">' + esc(deviceGrantNotice) + '</div>' : '<div id="deviceGrantResult"></div>') +
      '<p class="panel-sub">提示：这里增加的是该用户当前绑定设备的注册额度，不会改变默认上限；其他设备仍按默认 ' + esc(limit) + ' 次执行。</p>' +
      '<p class="panel-sub">已处理反馈会压缩归档，' + esc(retention) + ' 小时后自动清除；游客体验期为 ' + esc(trial) + ' 天。</p>' +
    '</section>';
  }

  function statsAreaHtml() {
    if (!overview) return '<div class="loading-card">正在加载服务器概览…</div>';
    var totals = overview.totals || {};
    function card(label, value, caption, tone) {
      return '<div class="stat-card' + (tone ? ' ' + tone : '') + '">' +
        '<span class="stat-label">' + esc(label) + '</span>' +
        '<span class="stat-value">' + esc(value) + '</span>' +
        '<span class="stat-caption">' + esc(caption) + '</span>' +
      '</div>';
    }
    var cards = [
      card('账号总数', String(Number(totals.accountCount) || 0), '其中管理员 ' + (Number(totals.adminCount) || 0) + ' 位', ''),
      card('已绑邮箱账号', String(Number(totals.formalUserCount) || 0), '普通用户中已绑定邮箱的账号', ''),
      card('未绑定邮箱账号', String(Number(totals.guestUnboundCount) || 0), '普通用户中未绑定邮箱的账号', 'warn'),
      card('已封禁账号', String(Number(totals.bannedCount) || 0), '封禁中的正式服账号', 'bad'),
      card('VIP 生效中', String(Number(totals.vipActiveCount) || 0), '新用户自动赠送 7 天', 'good'),
      card('已绑代练通', String(Number(totals.boundDlIdCount) || 0), '微信 ' + (Number(totals.boundWechatCount) || 0) + ' · 邮箱 ' + (Number(totals.boundEmailCount) || 0) + ' · 头像 ' + (Number(totals.avatarCount) || 0) + ' 位', ''),
      card('有效记录', String(Number(totals.recordCount) || 0), '作废记录 ' + (Number(totals.voidedCount) || 0) + ' 条', ''),
      card('净收入合计', money(totals.netCents), '订单收入 − 手续费 + 券抵扣', 'good'),
      card('订单收入合计', money(totals.amountCents), '所有有效记录', ''),
      card('手续费合计', money(totals.feeCents), '所有有效记录', ''),
      card('优惠券抵扣合计', money(totals.couponDeductionCents), '只抵扣手续费', 'warn'),
      card('累计使用时长', formatDuration(totals.usageSeconds), '已登录账号的前台活跃时间', ''),
      card('作废记录', String(Number(totals.voidedCount) || 0), '保留展示但不计入合计', '')
    ].join('');
    return loadPanelHtml() + '<section class="stats-grid">' + cards + '</section>' + storagePanelHtml();
  }

  function applyOverview() {
    updateWho();
    var alertArea = $('#alertArea');
    if (alertArea) alertArea.innerHTML = alertAreaHtml();
    var statsArea = $('#statsArea');
    if (statsArea) statsArea.innerHTML = statsAreaHtml();
    var dataArea = $('#dataArea');
    if (dataArea) dataArea.innerHTML = dataManagementHtml();
  }

  function dashboardShellHtml() {
    return '<section class="hero">' +
        '<p class="hero-eyebrow">玉城 · 管理端 1.46</p>' +
        '<h1>服务器数据总览</h1>' +
        '<p>查看服务器负荷、普通用户账号、反馈、认证、福利和公告。游客身份已移到独立的「游客」页面；页面每 20 秒自动刷新预警和概览。</p>' +
      '</section>' +
      '<div id="alertArea"><div class="loading-card">正在加载管理员预警…</div></div>' +
      '<div id="statsArea"><div class="loading-card">正在加载服务器概览…</div></div>' +
      '<div id="dataArea"><div class="loading-card">正在加载数据管理信息…</div></div>' +
      '<section class="panel">' +
        '<div class="panel-head">' +
          '<h2>账号列表</h2>' +
          '<div class="feedback-actions">' +
            '<button class="primary-btn sm" type="button" data-action="add-user">添加用户</button>' +
            '<button class="ghost-btn sm" type="button" data-action="refresh-all">刷新</button>' +
          '</div>' +
        '</div>' +
        '<div class="search-row">' +
          '<input class="field-input" id="usersSearch" type="search" maxlength="64" placeholder="搜索用户名、昵称、认证、代练通 ID、微信号或邮箱" autocomplete="off" spellcheck="false" value="' + esc(listQuery) + '">' +
        '</div>' +
        '<div id="usersArea"><div class="loading-card">正在加载账号…</div></div>' +
      '</section>';
  }

  function usersAreaHtml() {
    var items = usersState.items || [];
    var total = Number(usersState.total) || 0;
    var offset = Number(usersState.offset) || 0;
    var limit = Number(usersState.limit) || PAGE_SIZE;
    var classes = usersState.classes || {};
    var currentClass = usersState.classFilter || 'all';
    var classLabels = { all: '全部普通用户', formal: '已绑邮箱', guest: '未绑定邮箱', banned: '已封禁' };
    var classTabs = '<div class="class-tabs" role="tablist" aria-label="账号分类">';
    ['all', 'formal', 'guest', 'banned'].forEach(function (key) {
      classTabs += '<button type="button" class="class-tab' + (currentClass === key ? ' active' : '') + '" data-action="user-class" data-class="' + key + '">' +
        esc(classLabels[key]) + ' <span>' + esc(Number(classes[key]) || 0) + '</span></button>';
    });
    classTabs += '</div>';
    var html = classTabs + '<div class="list-summary">' +
      '<span>共 ' + total + ' 个普通用户 · ' + esc(classLabels[currentClass] || '全部') + (listQuery ? ' · 搜索「' + esc(listQuery) + '」' : '') + '</span>' +
      '<span>按最近更新时间排序</span>' +
    '</div>';
    if (!items.length) {
      return html + '<div class="empty-card">没有找到匹配的账号。</div>';
    }
    html += '<div class="user-grid">';
    items.forEach(function (user) {
      var displayName = user.nickname || user.username || '未命名';
      var initial = initialOf(displayName);
      var dlChip = user.dlId
        ? '<span class="chip brand">代练通 ' + esc(user.dlId) + '</span>'
        : '<span class="chip gold">代练通未绑定</span>';
      var boundEmails = Array.isArray(user.emails) ? user.emails : [];
      var wechatChip = user.wechatId
        ? '<span class="chip brand">微信 ' + esc(user.wechatId) + '</span>'
        : '<span class="chip gold">微信未绑定</span>';
      var emailChip = boundEmails.length
        ? '<span class="chip">邮箱 ' + esc(boundEmails[0]) + (boundEmails.length > 1 ? ' 等 ' + boundEmails.length + ' 个' : '') + '</span>'
        : '<span class="chip gold">邮箱未绑定</span>';
      var avatarChip = user.hasAvatar ? '<span class="chip gold">已设置头像</span>' : '';
      html += '<details class="user-card compact">' +
        '<summary class="user-card-head compact-summary">' +
          '<span class="user-avatar">' + esc(initial) + '</span>' +
          '<span class="user-name-block">' +
            '<span class="user-name-line"><strong>' + esc(displayName) + '</strong>' + badgeHtml(user) + formalChip(user) + '</span>' +
            '<span class="user-username">@' + esc(user.username) + ' · ID ' + esc(user.id) + '</span>' +
          '</span>' +
          '<span class="compact-side">' +
            '<button class="link-btn" type="button" data-action="open-user" data-user-id="' + esc(user.id) + '">详情 →</button>' +
          '</span>' +
        '</summary>' +
        '<div class="compact-body">' +
          '<div class="chip-row">' + formalChip(user) + dlChip + wechatChip + emailChip + avatarChip + vipChip(user) + banChip(user) +
            (Number(user.deviceBonus) > 0 ? '<span class="chip brand">本机额外注册 +' + esc(user.deviceBonus) + ' 次</span>' : '') +
            '<span class="chip">使用 ' + esc(formatDuration(user.usageSeconds)) + '</span>' +
            '<span class="chip">数据版本 ' + esc(user.version) + '</span>' +
          '</div>' +
          '<div class="user-metrics">' +
            '<div class="user-metric"><span>有效记录</span><strong>' + esc(user.recordCount) + ' 笔</strong></div>' +
            '<div class="user-metric"><span>净收入</span><strong>' + esc(money(user.netCents)) + '</strong></div>' +
            '<div class="user-metric"><span>使用时长</span><strong>' + esc(formatDuration(user.usageSeconds)) + '</strong></div>' +
          '</div>' +
          '<div class="user-card-foot">' +
            '<span>更新 ' + esc(fmtTime(user.updatedAt)) + '</span>' +
            '<button class="link-btn" type="button" data-action="open-user" data-user-id="' + esc(user.id) + '">查看详情 →</button>' +
          '</div>' +
        '</div>' +
      '</details>';
    });
    html += '</div>';
    if (total > limit) {
      var page = Math.floor(offset / limit) + 1;
      var pages = Math.ceil(total / limit);
      html += '<div class="pager">' +
        '<button class="ghost-btn sm" type="button" data-action="page-prev"' + (offset <= 0 ? ' disabled' : '') + '>上一页</button>' +
        '<span class="pager-info">第 ' + page + ' / ' + pages + ' 页</span>' +
        '<button class="ghost-btn sm" type="button" data-action="page-next"' + (offset + limit >= total ? ' disabled' : '') + '>下一页</button>' +
      '</div>';
    }
    return html;
  }

  function applyUsers() {
    var area = $('#usersArea');
    if (area) area.innerHTML = usersAreaHtml();
  }

  function loadOverview() {
    return api('GET', '/api/admin/overview').then(function (data) {
      var previous = overview;
      overview = data;
      lastUnread = Number(data.unreadAlertCount) || 0;
      applyOverview();
      if (previous && Number(data.unreadAlertCount) > Number(previous.unreadAlertCount)) {
        toast('有新的管理员预警，请查看');
      }
      return data;
    });
  }

  function loadUsers() {
    var seq = ++listSeq;
    var url = '/api/admin/users?limit=' + PAGE_SIZE + '&offset=' + (Number(usersState.offset) || 0);
    if (listQuery) url += '&q=' + encodeURIComponent(listQuery);
    if (usersState.classFilter && usersState.classFilter !== 'all') url += '&class=' + encodeURIComponent(usersState.classFilter);
    return api('GET', url).then(function (data) {
      if (seq !== listSeq) return;
      var classes = data.classes && typeof data.classes === 'object' ? data.classes : usersState.classes;
      usersState = {
        items: Array.isArray(data.users) ? data.users : [],
        total: Number(data.total) || 0,
        limit: Number(data.limit) || PAGE_SIZE,
        offset: Number(data.offset) || 0,
        viewer: data.viewer || usersState.viewer || null,
        classes: {
          all: Number((classes || {}).all) || 0,
          formal: Number((classes || {}).formal) || 0,
          guest: Number((classes || {}).guest) || 0,
          banned: Number((classes || {}).banned) || 0
        },
        classFilter: data.class && data.class !== 'all' ? data.class : (usersState.classFilter || 'all')
      };
      applyUsers();
      return data;
    });
  }

  function showDashboard() {
    view = 'dashboard';
    setNavActive();
    currentUserId = null;
    currentUser = null;
    currentData = null;
    var main = $('#main');
    main.innerHTML = dashboardShellHtml();
    setLive('正在刷新…');
    var pending = 2;
    function done() {
      pending -= 1;
      if (pending === 0) {
        setLive('已更新 ' + clockText());
        schedulePoll();
      }
    }
    loadOverview().catch(function (err) {
      if (!auth.token) return;
      var alertArea = $('#alertArea');
      if (alertArea) alertArea.innerHTML = '<div class="error-card">' + esc(errorText(err)) + '</div>';
      var statsArea = $('#statsArea');
      if (statsArea) statsArea.innerHTML = '';
      setLive('刷新失败');
    }).then(done);
    loadUsers().catch(function (err) {
      if (!auth.token) return;
      var area = $('#usersArea');
      if (area) area.innerHTML = '<div class="error-card">' + esc(errorText(err)) + '</div>';
    }).then(done);
  }

  function searchNow() {
    usersState.offset = 0;
    loadUsers().catch(function (err) {
      if (!auth.token) return;
      var area = $('#usersArea');
      if (area) area.innerHTML = '<div class="error-card">' + esc(errorText(err)) + '</div>';
    });
  }

  function scheduleSearch() {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(searchNow, 350);
  }

  /* ---------- 游客用户（独立 UI） ---------- */
  function guestsShellHtml() {
    return '<section class="hero">' +
        '<p class="hero-eyebrow">玉城 · 管理端 1.46</p>' +
        '<h1>游客用户</h1>' +
        '<p>游客不注册正式账号，只生成游客 ID。这里只查看服务器保存的游客身份、反馈次数和客服会话次数；游客本机账单不会上传，也不会显示在普通用户列表中。</p>' +
      '</section>' +
      '<section class="panel">' +
        '<div class="panel-head"><h2>游客身份</h2><button class="ghost-btn sm" type="button" data-action="refresh-guests">刷新</button></div>' +
        '<div class="search-row">' +
          '<input class="field-input" id="guestsSearch" type="search" maxlength="64" placeholder="搜索游客 ID" autocomplete="off" spellcheck="false" value="' + esc(guestsState.q) + '">' +
        '</div>' +
        '<div id="guestsSummary" class="list-summary"></div>' +
        '<div id="guestsArea"><div class="loading-card">正在加载游客…</div></div>' +
      '</section>';
  }

  function guestsSummaryHtml() {
    return '<div class="stats-grid guest-stats">' +
      '<div class="stat-card"><span class="stat-label">游客身份</span><span class="stat-value">' + esc(guestsState.guestTotal) + '</span><span class="stat-caption">已生成的游客 ID</span></div>' +
      '<div class="stat-card"><span class="stat-label">游客反馈</span><span class="stat-value">' + esc(guestsState.feedbackTotal) + '</span><span class="stat-caption">带游客 ID 的反馈</span></div>' +
      '<div class="stat-card"><span class="stat-label">游客客服</span><span class="stat-value">' + esc(guestsState.supportTotal) + '</span><span class="stat-caption">带游客 ID 的客服会话</span></div>' +
    '</div>';
  }

  function guestsAreaHtml() {
    var items = guestsState.items || [];
    if (!items.length) {
      return '<div class="empty-card">' + (guestsState.q ? '没有找到匹配的游客 ID。' : '还没有游客记录。') + '</div>';
    }
    return '<div class="guest-list">' + items.map(function (item) {
      return '<article class="guest-card">' +
        '<div class="guest-main">' +
          '<div class="product-title"><strong>游客 ' + esc(item.publicId) + '</strong>' +
            '<span class="chip muted">游客 ID</span></div>' +
          '<div class="product-meta">' +
            '<span>首次出现 ' + esc(fmtTime(item.createdAt)) + '</span>' +
            '<span>最近活跃 ' + esc(fmtTime(item.lastSeenAt)) + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="guest-metrics">' +
          '<span class="chip' + (Number(item.feedbackCount) ? ' brand' : ' muted') + '">反馈 ' + esc(Number(item.feedbackCount) || 0) + '</span>' +
          '<span class="chip' + (Number(item.supportCount) ? ' brand' : ' muted') + '">客服会话 ' + esc(Number(item.supportCount) || 0) + '</span>' +
        '</div>' +
      '</article>';
    }).join('') + '</div>';
  }

  function applyGuests() {
    var summary = $('#guestsSummary');
    if (summary) summary.innerHTML = guestsSummaryHtml();
    var area = $('#guestsArea');
    if (area) area.innerHTML = guestsAreaHtml();
  }

  function loadGuests() {
    var seq = ++guestsState.seq;
    var url = '/api/admin/guests?limit=200';
    if (guestsState.q) url += '&q=' + encodeURIComponent(guestsState.q);
    return api('GET', url).then(function (data) {
      if (seq !== guestsState.seq || view !== 'guests') return;
      guestsState.items = Array.isArray(data.guests) ? data.guests : [];
      guestsState.total = Number(data.total) || 0;
      guestsState.guestTotal = Number(data.guestTotal) || 0;
      guestsState.feedbackTotal = Number(data.feedbackTotal) || 0;
      guestsState.supportTotal = Number(data.supportTotal) || 0;
      guestsState.searched = true;
      applyGuests();
    }).catch(function (err) {
      if (!auth.token || seq !== guestsState.seq || view !== 'guests') return;
      var area = $('#guestsArea');
      if (area) area.innerHTML = '<div class="error-card">' + esc(errorText(err)) + '</div>';
    });
  }

  function showGuests() {
    view = 'guests';
    setNavActive();
    currentUserId = null;
    currentUser = null;
    currentData = null;
    guestsState.items = [];
    guestsState.q = '';
    $('#main').innerHTML = guestsShellHtml();
    try { window.scrollTo(0, 0); } catch (err) { /* ignore */ }
    loadGuests();
  }

  function scheduleGuestsSearch() {
    window.clearTimeout(guestsTimer);
    guestsTimer = window.setTimeout(loadGuests, 350);
  }

  /* ---------- 反馈 / 认证 / 福利 / 公告 ---------- */
  function remainingText(iso) {
    if (!iso) return '';
    var ms = new Date(iso).getTime() - Date.now();
    if (!isFinite(ms) || ms <= 0) return '即将清除';
    var hours = Math.ceil(ms / 3600000);
    if (hours >= 24) return Math.ceil(hours / 24) + ' 天';
    return Math.max(1, hours) + ' 小时';
  }

  function feedbackTabsHtml() {
    return '<div class="view-tabs">' +
      '<button type="button" class="view-tab' + (feedbackState.status === 'open' ? ' active' : '') + '" data-action="feedback-status" data-status="open">待处理 / 已回复 <span>' + esc(feedbackState.openCount) + '</span></button>' +
      '<button type="button" class="view-tab' + (feedbackState.status === 'resolved' ? ' active' : '') + '" data-action="feedback-status" data-status="resolved">已归档 <span>' + esc(feedbackState.resolvedCount) + '</span></button>' +
    '</div>';
  }

  function feedbackShellHtml() {
    return '<section class="hero">' +
        '<p class="hero-eyebrow">玉城 · 管理端 1.46</p>' +
        '<h1>反馈处理</h1>' +
        '<p>回复用户反馈；处理完成后会压缩归档，保留 ' + esc(feedbackState.retentionHours || 168) + ' 小时后自动清除。游客反馈没有账号，可通过用户留下的联系方式跟进。</p>' +
      '</section>' +
      '<div id="dataArea"><div class="loading-card">正在加载数据管理信息…</div></div>' +
      '<section class="panel">' +
        '<div class="panel-head"><h2>用户反馈</h2><div id="feedbackTabs">' + feedbackTabsHtml() + '</div></div>' +
        '<div class="search-row">' +
          '<input class="field-input" id="feedbackSearch" type="search" maxlength="100" placeholder="搜索反馈内容、联系方式或用户名" autocomplete="off" spellcheck="false" value="' + esc(feedbackState.q) + '">' +
        '</div>' +
        '<div id="feedbackArea"><div class="loading-card">正在加载反馈…</div></div>' +
      '</section>';
  }

  function feedbackAreaHtml() {
    var items = feedbackState.items || [];
    if (!items.length) return '<div class="empty-card">这个分类下暂时没有反馈。</div>';
    var html = '<div class="feedback-list">';
    items.forEach(function (item) {
      var user = item.user || null;
      var who = user
        ? '<strong>' + esc(user.nickname || user.username || '用户') + '</strong> ' + badgeHtml(user) +
          ' <span class="user-username">@' + esc(user.username || '') + '</span>'
        : '<strong>游客 / 未登录用户</strong>';
      var replies = Array.isArray(item.replies) ? item.replies : [];
      var statusText = item.archived ? '已归档' : (item.status === 'replied' ? '已回复' : '待处理');
      var statusClass = item.archived ? 'neutral' : (item.status === 'replied' ? 'gold' : 'warn');
      var status = '<span class="tag ' + statusClass + '">' + esc(statusText) + '</span>';
      var replyHtml = replies.length
        ? '<div class="feedback-replies">' + replies.map(function (reply) {
            return '<div class="feedback-reply"><strong>' + esc((reply && reply.by) || '管理员') + '</strong>' +
              ' <time>' + esc(fmtTime(reply && reply.at)) + '</time>' +
              '<p>' + esc((reply && reply.text) || '') + '</p></div>';
          }).join('') + '</div>'
        : '';
      var actions = '';
      if (!item.archived) {
        actions = '<div class="feedback-actions">' +
          '<button class="ghost-btn sm" type="button" data-action="reply-feedback" data-id="' + esc(item.id) + '">回复</button>' +
          '<button class="primary-btn sm" type="button" data-action="reply-feedback" data-id="' + esc(item.id) + '" data-resolve="1">回复并完成</button>' +
        '</div>';
      } else {
        actions = '<div class="feedback-actions archived-note">归档后 ' + esc(remainingText(item.expiresAt)) + ' 自动清除（' + esc(fmtTime(item.expiresAt)) + '）</div>';
      }
      html += '<article class="feedback-card">' +
        '<div class="feedback-head"><div class="feedback-who">' + who + ' ' + status + '</div>' +
          '<time>' + esc(fmtTime(item.createdAt)) + '</time></div>' +
        '<div class="chip-row">' +
          '<span class="chip">' + esc(item.category || '其他') + '</span>' +
          '<span class="chip">反馈 ID ' + esc(item.id) + '</span>' +
          (item.appVersion ? '<span class="chip">版本 ' + esc(item.appVersion) + '</span>' : '') +
          (item.contact ? '<span class="chip brand">联系 ' + esc(item.contact) + '</span>' : '<span class="chip muted">未留联系方式</span>') +
        '</div>' +
        '<p class="feedback-content">' + esc(item.content || '') + '</p>' +
        replyHtml +
        actions +
      '</article>';
    });
    html += '</div>';
    return html;
  }

  function applyFeedback() {
    var tabs = $('#feedbackTabs');
    if (tabs) tabs.innerHTML = feedbackTabsHtml();
    var area = $('#feedbackArea');
    if (area) area.innerHTML = feedbackAreaHtml();
  }

  function loadFeedback() {
    var seq = ++feedbackState.seq;
    var url = '/api/admin/feedback?status=' + encodeURIComponent(feedbackState.status);
    if (feedbackState.q) url += '&q=' + encodeURIComponent(feedbackState.q);
    return api('GET', url).then(function (data) {
      if (seq !== feedbackState.seq || view !== 'feedback') return;
      feedbackState.items = Array.isArray(data.items) ? data.items : [];
      feedbackState.openCount = Number(data.openCount) || 0;
      feedbackState.resolvedCount = Number(data.resolvedCount) || 0;
      feedbackState.retentionHours = Number(data.retentionHours) || 168;
      feedbackState.mailConfigured = !!data.mailConfigured;
      applyFeedback();
    }).catch(function (err) {
      if (!auth.token || seq !== feedbackState.seq || view !== 'feedback') return;
      var area = $('#feedbackArea');
      if (area) area.innerHTML = '<div class="error-card">' + esc(errorText(err)) + '</div>';
    });
  }

  function scheduleFeedbackSearch() {
    window.clearTimeout(feedbackSearchTimer);
    feedbackSearchTimer = window.setTimeout(loadFeedback, 350);
  }

  function showFeedback() {
    view = 'feedback';
    setNavActive();
    currentUserId = null;
    currentUser = null;
    currentData = null;
    $('#main').innerHTML = feedbackShellHtml();
    try { window.scrollTo(0, 0); } catch (err) { /* ignore */ }
    loadOverview().catch(function (err) {
      var area = $('#dataArea');
      if (area) area.innerHTML = '<div class="error-card">' + esc(errorText(err)) + '</div>';
    });
    loadFeedback();
  }

  function verificationTabsHtml() {
    var counts = verificationState.counts || {};
    function tab(key, label) {
      return '<button type="button" class="view-tab' + (verificationState.status === key ? ' active' : '') + '" data-action="verification-status" data-status="' + key + '">' +
        esc(label) + ' <span>' + esc(Number(counts[key]) || 0) + '</span></button>';
    }
    return '<div class="view-tabs">' + tab('pending', '待审核') + tab('approved', '已通过') + tab('rejected', '已拒绝') + tab('all', '全部') + '</div>';
  }

  function verificationsShellHtml() {
    return '<section class="hero">' +
        '<p class="hero-eyebrow">玉城 · 管理端 1.46</p>' +
        '<h1>认证审核</h1>' +
        '<p>普通用户注册后自动获得；打手、黄金打手、战神打手和管理员需要管理员审核授权。战神 2100+，黄金 1800+，打手 1200+。</p>' +
      '</section>' +
      '<section class="panel">' +
        '<div class="panel-head"><h2>认证申请</h2><div id="verificationTabs">' + verificationTabsHtml() + '</div></div>' +
        '<div id="verificationArea"><div class="loading-card">正在加载认证申请…</div></div>' +
      '</section>';
  }

  function verificationStatusLabel(status) {
    if (status === 'approved') return '已通过';
    if (status === 'rejected') return '已拒绝';
    return '待审核';
  }

  function verificationAreaHtml() {
    var items = verificationState.items || [];
    if (!items.length) return '<div class="empty-card">这个分类下暂时没有认证申请。</div>';
    var html = '<div class="feedback-list">';
    items.forEach(function (item) {
      var user = item.user || {};
      var statusText = verificationStatusLabel(item.status);
      var statusClass = item.status === 'approved' ? '' : (item.status === 'rejected' ? 'danger' : 'warn');
      var actions = '';
      if (item.status === 'pending') {
        actions = '<div class="feedback-actions">' +
          '<button class="primary-btn sm" type="button" data-action="review-verification" data-id="' + esc(item.id) + '" data-approve="1">通过</button>' +
          '<button class="ghost-btn sm" type="button" data-action="review-verification" data-id="' + esc(item.id) + '" data-approve="0">拒绝</button>' +
        '</div>';
      }
      var proofAction = item.proofAvailable
        ? '<div class="feedback-actions"><button class="ghost-btn sm" type="button" data-action="view-verification-proof" data-id="' +
          esc(item.id) + '">查看证明图片</button></div>'
        : '';
      html += '<article class="feedback-card">' +
        '<div class="feedback-head"><div class="feedback-who">' +
          '<strong>' + esc(user.nickname || user.username || '未知用户') + '</strong> ' + badgeHtml(user) +
          ' <span class="user-username">@' + esc(user.username || '') + ' · ID ' + esc(user.id || '') + '</span>' +
          ' <span class="tag ' + statusClass + '">' + esc(statusText) + '</span>' +
        '</div><time>' + esc(fmtTime(item.createdAt)) + '</time></div>' +
        '<div class="chip-row">' +
          '<span class="chip gold">申请 ' + esc(item.badgeLabel || item.badge) + '</span>' +
          '<span class="chip brand">巅峰赛 ' + esc(item.peakScore) + ' 分</span>' +
          (user.isBanned ? '<span class="chip danger-chip">账号封禁中</span>' : '') +
        '</div>' +
        (item.note ? '<p class="feedback-content">' + esc(item.note) + '</p>' : '') +
        (item.contact ? '<p class="panel-sub">联系方式：' + esc(item.contact) + '</p>' : '') +
        (item.adminNote ? '<p class="panel-sub">管理员备注：' + esc(item.adminNote) + '</p>' : '') +
        proofAction +
        actions +
      '</article>';
    });
    html += '</div>';
    return html;
  }

  function applyVerifications() {
    var tabs = $('#verificationTabs');
    if (tabs) tabs.innerHTML = verificationTabsHtml();
    var area = $('#verificationArea');
    if (area) area.innerHTML = verificationAreaHtml();
  }

  function loadVerifications() {
    var seq = ++verificationState.seq;
    var url = '/api/admin/verifications?status=' + encodeURIComponent(verificationState.status);
    return api('GET', url).then(function (data) {
      if (seq !== verificationState.seq || view !== 'verifications') return;
      verificationState.items = Array.isArray(data.items) ? data.items : [];
      verificationState.counts = data.counts || {};
      applyVerifications();
    }).catch(function (err) {
      if (!auth.token || seq !== verificationState.seq || view !== 'verifications') return;
      var area = $('#verificationArea');
      if (area) area.innerHTML = '<div class="error-card">' + esc(errorText(err)) + '</div>';
    });
  }

  function showVerifications() {
    view = 'verifications';
    setNavActive();
    currentUserId = null;
    currentUser = null;
    currentData = null;
    $('#main').innerHTML = verificationsShellHtml();
    try { window.scrollTo(0, 0); } catch (err) { /* ignore */ }
    loadVerifications();
  }

  function welfareSelectedHtml() {
    var user = welfareState.selected;
    if (!user) return '<span class="panel-sub">尚未选择用户；可以在上面搜索并点击用户，或从账号详情页点击「发送福利」。</span>';
    return '<span class="chip brand">已选择：' + esc(user.nickname || user.username) + ' @' + esc(user.username) + '</span>' +
      '<button class="link-btn" type="button" data-action="clear-welfare-user">更换</button>';
  }

  function applyWelfareSelected() {
    var area = $('#welfareSelected');
    if (area) area.innerHTML = welfareSelectedHtml();
  }

  function welfareUsersHtml() {
    var results = welfareState.results || [];
    if (!results.length) return '<span class="panel-sub">没有找到用户，请换个关键词。</span>';
    return results.map(function (user) {
      return '<button type="button" class="user-pick" data-action="pick-welfare-user" data-user-id="' + esc(user.id) + '">' +
        '<strong>' + esc(user.nickname || user.username) + '</strong>' +
        '<span>@' + esc(user.username) + ' · ' + esc(user.badgeLabel || '普通用户') + '</span>' +
      '</button>';
    }).join('');
  }

  function applyWelfareUsers() {
    var area = $('#welfareUsersArea');
    if (area) area.innerHTML = welfareUsersHtml();
  }

  function loadWelfareUsers() {
    var input = $('#welfareUserSearch');
    var keyword = String(input ? input.value : '').trim();
    var seq = ++welfareState.seq;
    var url = '/api/admin/users?limit=20&offset=0' + (keyword ? '&q=' + encodeURIComponent(keyword) : '');
    return api('GET', url).then(function (data) {
      if (seq !== welfareState.seq || view !== 'welfare') return;
      welfareState.results = Array.isArray(data.users) ? data.users : [];
      applyWelfareUsers();
    }).catch(function (err) {
      if (!auth.token || seq !== welfareState.seq || view !== 'welfare') return;
      var area = $('#welfareUsersArea');
      if (area) area.innerHTML = '<div class="error-card">' + esc(errorText(err)) + '</div>';
    });
  }

  function scheduleWelfareSearch() {
    window.clearTimeout(welfareSearchTimer);
    welfareSearchTimer = window.setTimeout(loadWelfareUsers, 350);
  }

  function welfareLogHtml() {
    var items = welfareState.items || [];
    if (!items.length) return '<div class="section-empty">还没有发送过福利。</div>';
    return '<div class="welfare-log">' + items.map(function (item) {
      return '<div class="welfare-log-row">' +
        '<div><strong>' + esc(item.title || '福利') + '</strong>' +
          '<span>@' + esc(item.username || '未知') + ' · ' + esc(fmtTime(item.createdAt)) + '</span></div>' +
        '<div class="welfare-log-tags">' +
          (Number(item.vipDays) > 0 ? '<span class="chip gold">VIP +' + esc(item.vipDays) + ' 天</span>' : '') +
          '<span class="chip brand">站内消息</span>' +
          '<span class="chip' + (item.read ? ' brand' : ' muted') + '">' + (item.read ? '用户已读' : '未读') + '</span>' +
        '</div>' +
      '</div>';
    }).join('') + '</div>';
  }

  function applyWelfareLog() {
    var area = $('#welfareLogArea');
    if (area) area.innerHTML = welfareLogHtml();
  }

  function loadWelfareLog() {
    return api('GET', '/api/admin/welfare?limit=30').then(function (data) {
      if (view !== 'welfare') return;
      welfareState.items = Array.isArray(data.items) ? data.items : [];
      welfareState.mailConfigured = !!data.mailConfigured;
      applyWelfareLog();
    }).catch(function (err) {
      if (!auth.token || view !== 'welfare') return;
      var area = $('#welfareLogArea');
      if (area) area.innerHTML = '<div class="error-card">' + esc(errorText(err)) + '</div>';
    });
  }

  function welfareMailNote() {
    return '<div class="callout good">福利只发送到用户 App 内的「消息通知」，不会发送 QQ、163 或其他邮件，也不会使用短信。</div>';
  }

  function welfareShellHtml() {
    var selected = welfareState.selected;
    return '<section class="hero">' +
        '<p class="hero-eyebrow">玉城 · 管理端 1.46</p>' +
        '<h1>发送福利</h1>' +
        '<p>可以搜索用户并选择，或从账号详情页点击「发送福利」；也可以向全服务器广播。福利只进入用户 App 内的消息中心，VIP 天数会直接累加。</p>' +
      '</section>' +
      '<section class="panel">' +
        '<div class="panel-head"><h2>福利内容</h2><span class="tag gold">福利 / 奖励</span></div>' +
        '<div id="welfareMailNote">' + welfareMailNote() + '</div>' +
        '<label class="check-row"><input type="checkbox" id="welfareBroadcast"> 全服务器广播（所有账号，包括管理员）</label>' +
        '<div id="welfareTargetBox">' +
          '<div class="search-row">' +
            '<input class="field-input" id="welfareUserSearch" type="search" maxlength="64" placeholder="搜索用户名、昵称、代练通 ID、微信号或邮箱" autocomplete="off" spellcheck="false">' +
            '<button class="ghost-btn sm" type="button" data-action="search-welfare-users">搜索</button>' +
          '</div>' +
          '<div id="welfareSelected" class="selected-box">' + welfareSelectedHtml() + '</div>' +
          '<div id="welfareUsersArea" class="user-picks">' + (selected ? '' : '<div class="loading-card">正在加载用户…</div>') + '</div>' +
        '</div>' +
        '<div class="field-grid-2">' +
          '<label class="field-block"><span class="field-label">福利标题</span><input class="field-input" id="welfareTitle" type="text" maxlength="80" placeholder="例如：新版本福利"></label>' +
          '<label class="field-block"><span class="field-label">赠送 VIP 天数（0–365）</span><input class="field-input" id="welfareVipDays" type="number" min="0" max="365" step="1" value="0"></label>' +
        '</div>' +
        '<label class="field-block"><span class="field-label">福利内容</span>' +
          '<textarea class="field-textarea" id="welfareContent" rows="4" maxlength="2000" placeholder="写在用户消息里的内容…"></textarea></label>' +
        '<div class="form-actions"><button class="primary-btn" type="button" data-action="send-welfare">发送福利</button></div>' +
      '</section>' +
      '<section class="panel">' +
        '<div class="panel-head"><h2>最近发送记录</h2><button class="ghost-btn sm" type="button" data-action="refresh-welfare-log">刷新</button></div>' +
        '<div id="welfareLogArea"><div class="loading-card">正在加载福利记录…</div></div>' +
      '</section>';
  }

  function showWelfare(prefillUser) {
    view = 'welfare';
    setNavActive();
    currentUserId = null;
    currentUser = null;
    currentData = null;
    welfareState.selected = prefillUser || null;
    welfareState.results = [];
    welfareState.items = [];
    welfareState.seq += 1;
    $('#main').innerHTML = welfareShellHtml();
    try { window.scrollTo(0, 0); } catch (err) { /* ignore */ }
    loadWelfareUsers();
    loadWelfareLog();
  }

  function sendWelfare() {
    var broadcastEl = $('#welfareBroadcast');
    var broadcast = !!(broadcastEl && broadcastEl.checked);
    var title = String(($('#welfareTitle') || {}).value || '').trim();
    var content = String(($('#welfareContent') || {}).value || '').trim();
    var vipDays = Number(($('#welfareVipDays') || {}).value || 0);
    if (!title) { toast('请填写福利标题'); return; }
    if (!content) { toast('请填写福利内容'); return; }
    if (!isFinite(vipDays) || vipDays < 0 || vipDays > 365) { toast('VIP 天数需在 0–365 天之间'); return; }
    if (!broadcast && !welfareState.selected) { toast('请先选择一个用户'); return; }
    var payload = {
      broadcast: broadcast,
      title: title,
      content: content,
      vipDays: Math.floor(vipDays)
    };
    if (!broadcast) payload.userId = welfareState.selected.id;
    api('POST', '/api/admin/welfare', payload).then(function (res) {
      toast('已发送站内消息给 ' + res.recipientCount + ' 个账号（不发邮件）');
      loadWelfareLog();
      loadOverview().catch(function () {});
    }).catch(function (err) {
      toast(errorText(err));
    });
  }

  function announcementsShellHtml() {
    return '<section class="hero">' +
        '<p class="hero-eyebrow">玉城 · 管理端 1.46</p>' +
        '<h1>公告管理</h1>' +
        '<p>公告只在 App 内以顶部横幅和消息中心显示，不发邮件、短信或 QQ；设置有效期后到期自动隐藏。</p>' +
      '</section>' +
      '<section class="panel">' +
        '<div class="panel-head"><h2>发布新公告</h2><span class="tag gold">公告</span></div>' +
        '<div class="field-grid-2">' +
          '<label class="field-block"><span class="field-label">标题</span><input class="field-input" id="announcementTitle" type="text" maxlength="80" placeholder="公告标题"></label>' +
          '<label class="field-block"><span class="field-label">级别</span>' +
            '<select class="field-input" id="announcementLevel"><option value="info">普通</option><option value="warn">提醒</option><option value="important">重要</option></select></label>' +
        '</div>' +
        '<label class="field-block"><span class="field-label">内容</span><textarea class="field-textarea" id="announcementContent" rows="3" maxlength="2000" placeholder="公告内容…"></textarea></label>' +
        '<label class="field-block"><span class="field-label">有效期（小时，0 = 永久）</span><input class="field-input" id="announcementHours" type="number" min="0" max="8760" step="1" value="0"></label>' +
        '<div class="form-actions"><button class="primary-btn" type="button" data-action="create-announcement">发布公告</button></div>' +
      '</section>' +
      '<section class="panel">' +
        '<div class="panel-head"><h2>公告列表</h2><button class="ghost-btn sm" type="button" data-action="refresh-announcements">刷新</button></div>' +
        '<div id="announcementArea"><div class="loading-card">正在加载公告…</div></div>' +
      '</section>';
  }

  function announcementAreaHtml() {
    var items = announcementState.items || [];
    if (!items.length) return '<div class="empty-card">还没有发布过公告。</div>';
    return '<div class="announcement-admin-list">' + items.map(function (item) {
      var levelLabel = item.level === 'important' ? '重要' : (item.level === 'warn' ? '提醒' : '普通');
      var stateChip = item.expired ? '<span class="chip danger-chip">已过期</span>' : (item.active ? '<span class="chip brand">生效中</span>' : '<span class="chip muted">已停用</span>');
      return '<article class="announcement-admin-card">' +
        '<div class="feedback-head"><div class="feedback-who"><strong>' + esc(item.title) + '</strong> ' +
          '<span class="chip gold">' + esc(levelLabel) + '</span> ' + stateChip + '</div>' +
          '<button class="link-btn" type="button" data-action="delete-announcement" data-id="' + esc(item.id) + '">删除</button></div>' +
        '<p class="feedback-content">' + esc(item.content) + '</p>' +
        '<p class="panel-sub">发布 ' + esc(fmtTime(item.createdAt)) + ' · 有效期 ' + esc(item.expiresAt ? fmtTime(item.expiresAt) : '永久') + '</p>' +
      '</article>';
    }).join('') + '</div>';
  }

  function loadAnnouncements() {
    var seq = ++announcementState.seq;
    return api('GET', '/api/admin/announcements').then(function (data) {
      if (seq !== announcementState.seq || view !== 'announcements') return;
      announcementState.items = Array.isArray(data.items) ? data.items : [];
      var area = $('#announcementArea');
      if (area) area.innerHTML = announcementAreaHtml();
    }).catch(function (err) {
      if (!auth.token || seq !== announcementState.seq || view !== 'announcements') return;
      var area = $('#announcementArea');
      if (area) area.innerHTML = '<div class="error-card">' + esc(errorText(err)) + '</div>';
    });
  }

  function showAnnouncements() {
    view = 'announcements';
    setNavActive();
    currentUserId = null;
    currentUser = null;
    currentData = null;
    $('#main').innerHTML = announcementsShellHtml();
    try { window.scrollTo(0, 0); } catch (err) { /* ignore */ }
    loadAnnouncements();
  }

  function createAnnouncement() {
    var title = String(($('#announcementTitle') || {}).value || '').trim();
    var content = String(($('#announcementContent') || {}).value || '').trim();
    var level = String(($('#announcementLevel') || {}).value || 'info');
    var hours = Number(($('#announcementHours') || {}).value || 0);
    if (!title) { toast('请填写公告标题'); return; }
    if (!content) { toast('请填写公告内容'); return; }
    if (!isFinite(hours) || hours < 0 || hours > 8760) { toast('有效期需在 0–8760 小时之间'); return; }
    api('POST', '/api/admin/announcements', {
      title: title, content: content, level: level, expiresInHours: Math.floor(hours)
    }).then(function () {
      toast('公告已发布');
      var t = $('#announcementTitle'); if (t) t.value = '';
      var c = $('#announcementContent'); if (c) c.value = '';
      loadAnnouncements();
    }).catch(function (err) { toast(errorText(err)); });
  }

  /* ---------- 商城：合作入驻申请与预约订单 ---------- */
  function mallTabsHtml() {
    var counts = mallState.counts || {};
    var appCount = Number(counts.pending) || 0;
    var orderCount = (mallState.orders || []).filter(function (o) {
      return o.status !== 'handled' && o.status !== 'completed' && o.status !== 'canceled';
    }).length;
    return '<button type="button" class="view-tab' + (mallState.tab === 'applications' ? ' active' : '') + '" data-action="mall-tab" data-tab="applications">合作入驻申请 <span>' + appCount + '</span></button>' +
      '<button type="button" class="view-tab' + (mallState.tab === 'orders' ? ' active' : '') + '" data-action="mall-tab" data-tab="orders">商城订单 <span>' + (mallState.orders || []).length + (orderCount ? ' · 进行中 ' + orderCount : '') + '</span></button>' +
      '<button type="button" class="view-tab' + (mallState.tab === 'stores' ? ' active' : '') + '" data-action="mall-tab" data-tab="stores">店铺 <span>' + (storeState.stores || []).length + '</span></button>' +
      '<button type="button" class="view-tab' + (mallState.tab === 'merchants' ? ' active' : '') + '" data-action="mall-tab" data-tab="merchants">商家 <span>' + (storeState.merchants || []).length + '</span></button>' +
    '';
  }

  function mallApplicationsHtml() {
    var items = mallState.apps || [];
    if (!items.length) return '<div class="empty-card">还没有合作入驻申请。用户可在用户端「商城 → 合作入驻申请」留下联系方式。</div>';
    return '<div class="feedback-list">' + items.map(function (item) {
      var isRename = item.kind === 'store_rename';
      var user = item.user ? ('@' + esc(item.user.username) + ' ' + badgeHtml(item.user)) : '游客提交';
      var actions = isRename && item.status !== 'handled'
        ? '<button class="primary-btn sm" type="button" data-action="mall-rename-approve" data-id="' + esc(item.id) + '">通过改名</button>' +
          '<button class="ghost-btn sm" type="button" data-action="mall-rename-reject" data-id="' + esc(item.id) + '">驳回</button>'
        : '<button class="' + (item.status === 'handled' ? 'ghost-btn sm' : 'primary-btn sm') + '" type="button" data-action="mall-apply-handle" data-id="' + esc(item.id) + '" data-status="' + (item.status === 'handled' ? 'pending' : 'handled') + '">' +
          (item.status === 'handled' ? '恢复待处理' : '标记已处理') + '</button>';
      return '<article class="feedback-card">' +
        '<div class="feedback-head"><div class="feedback-who"><strong>' + esc(item.name || '未填写名称') + '</strong> ' +
          '<span class="chip gold">' + esc(isRename ? '店铺改名' : (item.kind || '合作入驻')) + '</span> ' +
          (item.status === 'handled' ? '<span class="chip brand">已处理</span>' : '<span class="chip danger-chip">待处理</span>') +
        '</div><div class="feedback-actions">' +
          actions + '</div></div>' +
        '<p class="feedback-content"><b>' + (isRename ? '当前店铺名称：' : '联系方式：') + '</b>' + esc(item.contact || '未填写') + '</p>' +
        (item.note ? '<p class="feedback-content"><b>' + (isRename ? '改名原因：' : '合作说明：') + '</b>' + esc(item.note) + '</p>' : '') +
        (item.adminNote ? '<p class="feedback-content"><b>管理员备注：</b>' + esc(item.adminNote) + '</p>' : '') +
        '<p class="panel-sub">提交账号：' + (item.user ? user : '游客') + ' · 提交时间：' + esc(fmtTime(item.createdAt)) +
          (item.handledAt ? ' · 处理时间：' + esc(fmtTime(item.handledAt)) : '') + '</p>' +
      '</article>';
    }).join('') + '</div>';
  }

  function mallOrdersHtml() {
    var items = mallState.orders || [];
    if (!items.length) return '<div class="empty-card">还没有商城订单。商城下单必须注册账号，订单不会写入代练账本。</div>';
    var statuses = [['pending', '待处理'], ['paid', '已付款'], ['processing', '处理中'], ['completed', '已完成'], ['canceled', '已取消']];
    return '<div class="feedback-list">' + items.map(function (item) {
      var user = item.user ? ('@' + esc(item.user.username)) : ('用户 #' + esc(item.userId));
      var options = statuses.map(function (pair) {
        return '<option value="' + pair[0] + '"' + (item.status === pair[0] ? ' selected' : '') + '>' + pair[1] + '</option>';
      }).join('');
      return '<article class="feedback-card">' +
        '<div class="feedback-head"><div class="feedback-who"><strong>' + esc(item.product || '商城商品') + '</strong> ' +
          (item.orderNo ? '<span class="chip gold">' + esc(item.orderNo) + '</span>' : '') +
          '<span class="chip">数量 ' + esc(item.quantity || 0) + '</span> ' +
          '<span class="chip brand">' + esc(item.statusLabel || item.status) + '</span>' +
        '</div><div class="feedback-actions">' +
          '<select class="field-input order-status-select" data-order-status="' + esc(item.id) + '" aria-label="订单状态">' + options + '</select>' +
        '</div></div>' +
        '<p class="feedback-content"><b>金额：</b>' + esc(money(item.totalCents || 0)) + ' · <b>下单账号：</b>' + user +
          ' · <b>联系方式：</b>' + esc(item.contact || '未填写') + '</p>' +
        (item.note ? '<p class="feedback-content"><b>备注：</b>' + esc(item.note) + '</p>' : '') +
        (item.adminNote ? '<p class="feedback-content"><b>管理员备注：</b>' + esc(item.adminNote) + '</p>' : '') +
        '<p class="panel-sub">订单号：' + esc(item.orderNo || '—') + ' · 下单时间：' + esc(fmtTime(item.createdAt)) +
          (item.handledAt ? ' · 完成时间：' + esc(fmtTime(item.handledAt)) : '') + '</p>' +
      '</article>';
    }).join('') + '</div>';
  }

  function mallAreaHtml() {
    if (mallState.tab === 'stores') return showMallStoresTab();
    if (mallState.tab === 'merchants') return showMerchantsTab();
    return mallState.tab === 'orders' ? mallOrdersHtml() : mallApplicationsHtml();
  }

  function mallShellHtml() {
    return '<section class="page-head"><div><h1>商城管理</h1>' +
      '<p>查看用户提交的合作入驻申请和注册用户预约订单；联系方式只在这里展示，处理后可恢复待处理。</p></div>' +
      '<button class="primary-btn" type="button" data-action="refresh-mall">刷新</button></section>' +
      '<section class="panel mall-entry-panel">' +
        '<div class="panel-head"><div><h2>微信扫码进入商城</h2>' +
        '<p class="panel-sub">游客可以直接浏览商品；预约下单需要先登录账号。</p></div>' +
        '<span class="chip brand">长期入口</span></div>' +
        '<div class="mall-entry-body">' +
          '<img class="mall-entry-qr" src="/mall-qr.png?v=1.9.0" alt="微信扫码进入超凡先锋商城" width="180" height="180">' +
          '<div class="mall-entry-info">' +
            '<p>把二维码发给客户、打印张贴或发到微信群，用微信扫一扫即可进入「超凡先锋商城」。</p>' +
            '<label class="mall-entry-link"><span>商城入口链接</span>' +
            '<input class="field-input" type="text" readonly value="https://jingji-dadan.go.altare.global/mall" aria-label="商城入口链接"></label>' +
            '<div class="mall-entry-actions">' +
              '<a class="primary-btn" href="/?tab=mall&amp;preview=1" target="_blank" rel="noopener" id="openMallPreview">打开商城</a>' +
              '<a class="ghost-btn" href="/mall-qr.png?v=1.9.0" download="jingji-dadan-mall-qr.png">下载二维码</a>' +
            '</div>' +
            '<p class="panel-sub">手机上也可以长按二维码保存图片。</p>' +
          '</div>' +
        '</div>' +
      '</section>' +
      '<section class="panel"><div class="role-tabs" id="mallTabs">' + mallTabsHtml() + '</div><div id="mallArea"><div class="loading-card">正在加载商城数据…</div></div></section>';
  }

  function loadMall() {
    var seq = ++mallState.seq;
    return api('GET', '/api/admin/mall-applications?status=all').then(function (apps) {
      if (seq !== mallState.seq || view !== 'mall') return;
      mallState.apps = Array.isArray(apps.items) ? apps.items : [];
      mallState.counts = apps.counts || {};
      return api('GET', '/api/admin/mall-orders');
    }).then(function (orders) {
      if ((seq !== mallState.seq || view !== 'mall') || !orders) return;
      mallState.orders = Array.isArray(orders.items) ? orders.items : [];
      var tabs = $('#mallTabs'); if (tabs) tabs.innerHTML = mallTabsHtml();
      var area = $('#mallArea'); if (area) area.innerHTML = mallAreaHtml();
      loadStoresAdmin().then(function () {
        var tabs2 = $('#mallTabs'); if (tabs2) tabs2.innerHTML = mallTabsHtml();
        var area2 = $('#mallArea'); if (area2 && view === 'mall') area2.innerHTML = mallAreaHtml();
      });
    }).catch(function (err) {
      if (!auth.token || seq !== mallState.seq || view !== 'mall') return;
      var area = $('#mallArea');
      if (area) area.innerHTML = '<div class="error-card">' + esc(errorText(err)) + '</div>';
    });
  }

  function showMall() {
    view = 'mall';
    setNavActive();
    currentUserId = null;
    currentUser = null;
    currentData = null;
    $('#main').innerHTML = mallShellHtml();
    try { window.scrollTo(0, 0); } catch (err) { /* ignore */ }
    loadMall();
  }

  function handleMallItem(kind, id, status) {
    var base = kind === 'order' ? '/api/admin/mall-orders/' : '/api/admin/mall-applications/';
    api('POST', base + encodeURIComponent(String(id)) + '/handle', { status: status }).then(function () {
      toast(status === 'handled' ? '已标记为已处理' : '已恢复为待处理');
      loadMall();
    }).catch(function (err) { toast(errorText(err)); });
  }

  /* ---------- 商品与商城服务状态 ---------- */
  function serviceLabel(status) {
    return ({ open: '正常营业', busy: '订单较多', paused: '暂停接单' })[status] || '正常营业';
  }

  function productImageHtml(item) {
    if (item && item.imagePath) {
      return '<img class="product-thumb" src="' + esc(item.imagePath) + '" alt="' + esc(item.name || '商品图片') + '" loading="lazy">';
    }
    return '<span class="product-thumb product-thumb-empty">无图</span>';
  }

  function stockBadgeHtml(item) {
    if (!item || !item.trackStock) return '<span class="chip muted">不限库存</span>';
    if (Number(item.stock) <= 0) return '<span class="chip danger-chip">已售罄</span>';
    return '<span class="chip brand">库存 ' + esc(item.stock) + '</span>';
  }

  function categoryOf(item) {
    return String(item && item.category || '').trim() || '未分类';
  }

  function productTabsHtml() {
    var items = productState.items || [];
    var accounts = productState.accounts || [];
    var tabs = [
      ['products', '商品', items.length],
      ['inventory', '库存总览', items.filter(function (item) { return item.trackStock; }).length],
      ['sales', '销售', ''],
      ['accounts', '库存账号', accounts.length]
    ];
    return tabs.map(function (tab) {
      return '<button type="button" class="view-tab' + (productState.tab === tab[0] ? ' active' : '') +
        '" data-action="product-tab" data-tab="' + tab[0] + '">' + esc(tab[1]) +
        (tab[2] !== '' ? ' <span>' + esc(tab[2]) + '</span>' : '') + '</button>';
    }).join('');
  }

  function stockStatCard(label, value, caption, tone) {
    return '<div class="stat-card' + (tone ? ' ' + tone : '') + '">' +
      '<span class="stat-label">' + esc(label) + '</span>' +
      '<span class="stat-value">' + esc(value) + '</span>' +
      '<span class="stat-caption">' + esc(caption) + '</span></div>';
  }

  function servicePanelHtml() {
    var service = productState.service || {};
    var statusOptions = ['open', 'busy', 'paused'].map(function (key) {
      return '<option value="' + key + '"' + (service.status === key ? ' selected' : '') + '>' + serviceLabel(key) + '</option>';
    }).join('');
    return '<section class="panel service-panel"><div class="panel-head"><h2>商城服务状态</h2>' +
      '<span class="live-dot' + (service.status === 'paused' ? ' paused' : '') + '">' + esc(service.label || serviceLabel(service.status)) + '</span></div>' +
      '<div class="service-form"><label class="field-block compact"><span class="field-label">当前状态</span>' +
      '<select class="field-input" id="mallServiceStatus">' + statusOptions + '</select></label>' +
      '<label class="field-block compact grow"><span class="field-label">状态说明（显示在用户端商城顶部）</span>' +
      '<input class="field-input" id="mallServiceNote" type="text" maxlength="200" value="' + esc(service.note || '') + '" placeholder="例如：晚上 10 点后暂停接单"></label>' +
      '<button class="primary-btn sm-btn" type="button" data-action="save-mall-service">保存状态</button></div>' +
      '<p class="panel-sub">暂停接单后用户仍可浏览商品，但下单按钮会提示暂停。状态说明最长 200 字。</p></section>';
  }

  function productsListHtml() {
    var items = productState.items || [];
    var html = servicePanelHtml();
    html += '<section class="panel"><div class="panel-head"><h2>全部商品（' + items.length + '）</h2>' +
      '<div class="feedback-actions">' +
        (auth.role === 'admin'
          ? '<button class="ghost-btn sm" type="button" data-action="open-product-layout">商品排版</button>'
          : '') +
        '<button class="primary-btn sm-btn" type="button" data-action="add-product">＋ 添加商品</button>' +
      '</div></div>';
    if (!items.length) {
      html += '<div class="empty-card">还没有商品。添加商品、设置分类并录入各库存账号后即可在用户端商城展示。</div>';
    } else {
      html += '<div class="product-list">' + items.map(function (item) {
        return '<article class="product-row">' +
          productImageHtml(item) +
          '<div class="product-info"><div class="product-title"><strong>' + esc(item.name) + '</strong>' +
            (item.active ? '<span class="chip brand">上架中</span>' : '<span class="chip muted">已下架</span>') +
            '<span class="chip muted">' + esc(categoryOf(item)) + '</span>' +
            stockBadgeHtml(item) +
            (item.qrAvailable ? '<span class="chip gold">有收款码</span>' : '') +
          '</div>' +
          '<div class="product-meta">' +
            '<span class="product-original-price">原价 ' +
              (Number(item.originalPriceCents) > 0 ? esc(money(item.originalPriceCents)) : '未设置') +
            '</span>' +
            '<span class="product-price">折扣价 ' + esc(money(item.priceCents)) + ' / ' + esc(item.unit || '件') + '</span>' +
            '<span>已售 ' + esc(Number(item.soldUnits) || 0) + ' ' + esc(item.unit || '件') + '</span>' +
            '<span>待处理订单 ' + esc(Number(item.totalOrders || 0) - Number(item.salesOrders || 0)) + '</span>' +
            '<span>排序 ' + esc(item.sortOrder) + '</span></div>' +
          (item.description ? '<p class="product-desc">' + esc(item.description) + '</p>' : '') + '</div>' +
          '<div class="product-actions">' +
            '<button class="ghost-btn sm" type="button" data-action="inventory-detail" data-id="' + esc(item.id) + '">各号库存</button>' +
            '<button class="ghost-btn sm" type="button" data-action="product-order-link" data-id="' + esc(item.id) + '">下单链接</button>' +
            '<button class="ghost-btn sm" type="button" data-action="edit-product" data-id="' + esc(item.id) + '">编辑</button>' +
            (item.qrAvailable ? '<button class="ghost-btn sm" type="button" data-action="view-product-qr" data-id="' + esc(item.id) + '">收款码</button>' : '') +
            '<button class="ghost-btn sm danger-text" type="button" data-action="delete-product" data-id="' + esc(item.id) + '">删除</button>' +
          '</div></article>';
      }).join('') + '</div>';
    }
    html += '</section>';
    return html;
  }

  function productOrderLink(item) {
    var origin = '';
    try { origin = window.location.origin || ''; } catch (err) { origin = ''; }
    if (!origin || origin === 'null') origin = 'https://jingji-dadan.go.altare.global';
    var link = origin + '/?tab=mall&product=' + encodeURIComponent(String(item.id));
    var storeId = Number(item.storeId || item.store_id || 0);
    if (storeId > 0) link += '&store=' + encodeURIComponent(String(storeId));
    return link;
  }

  function openProductOrderLinkModal(item) {
    var link = productOrderLink(item);
    openModal({
      title: '生成下单链接',
      bodyHtml: '<p class="panel-sub">站内下单链接 · <strong>手续费 0%</strong> · 支付仍由商家收款码或付款链接完成，本系统不收取额外手续费。</p>' +
        '<label class="field-block compact"><span class="field-label">商品下单链接</span>' +
        '<input class="field-input" id="productOrderLinkInput" type="text" readonly value="' + esc(link) + '"></label>' +
        '<p class="field-hint">用户打开链接会直接进入「' + esc(item.name) + '」的下单页；未登录时会先跳到登录。</p>',
      confirmLabel: '复制链接',
      onConfirm: function () {
        copyText(link).then(function (ok) {
          closeModal(true);
          toast(ok ? '下单链接已复制（手续费 0%）' : '复制失败，请长按链接手动复制');
        });
      }
    });
  }

  function productStockAreaHtml() {
    var items = productState.items || [];
    var totals = productState.totals || {};
    var tracked = items.filter(function (item) { return item.trackStock; });
    var soldOut = tracked.filter(function (item) { return Number(item.stock) <= 0; });
    var groups = {};
    items.forEach(function (item) {
      var category = categoryOf(item);
      if (!groups[category]) groups[category] = { items: [], stock: 0 };
      groups[category].items.push(item);
      groups[category].stock += Number(item.stock) || 0;
    });
    var names = Object.keys(groups).sort(function (a, b) {
      if (a === '未分类' && b !== '未分类') return 1;
      if (b === '未分类' && a !== '未分类') return -1;
      return a.localeCompare(b, 'zh-Hans-CN');
    });
    var html = '<section class="stats-grid">' +
      stockStatCard('库存总量', String(Number(totals.stockUnits) || 0), '全部商品的所有账号库存', 'good') +
      stockStatCard('启用库存', String(tracked.length), '按库存限制下单的商品', '') +
      stockStatCard('售罄商品', String(soldOut.length), '库存为 0 且启用库存', soldOut.length ? 'bad' : '') +
      stockStatCard('库存账号', String(Number(totals.accounts) || 0), '存放库存的账号数量', '') +
      '</section>' +
      '<section class="panel"><div class="panel-head"><h2>不同分类库存</h2>' +
      '<button class="primary-btn sm-btn" type="button" data-action="open-stock-import">批量入库</button></div>' +
      '<p class="panel-sub">下单会按库存账号顺序自动扣减；取消订单自动回补。点击商品可查看每个库存账号的数量。</p>';
    if (!items.length) {
      html += '<div class="empty-card">还没有商品或库存。添加商品时可以同时选择库存账号并填写初始库存。</div>';
    } else {
      html += names.map(function (name) {
        var group = groups[name];
        return '<div class="inv-group"><div class="inv-group-head"><h3>' + esc(name) + '</h3>' +
          '<span>' + group.items.length + ' 个商品 · 库存 ' + group.stock + '</span></div>' +
          '<div class="inv-list">' + group.items.map(function (item) {
            return '<article class="inv-row"><div class="inv-main">' +
              '<div class="product-title"><strong>' + esc(item.name) + '</strong>' + stockBadgeHtml(item) +
              (item.active ? '' : '<span class="chip muted">已下架</span>') + '</div>' +
              '<div class="product-meta"><span>' + esc(money(item.priceCents)) + ' / ' + esc(item.unit || '件') + '</span>' +
              '<span>库存 ' + esc(Number(item.stock) || 0) + '</span>' +
              '<span>已售 ' + esc(Number(item.soldUnits) || 0) + '</span>' +
              '<span>' + (item.trackStock ? '启用库存' : '不限库存') + '</span></div>' +
              '</div><button class="ghost-btn sm" type="button" data-action="inventory-detail" data-id="' + esc(item.id) + '">查看各号库存</button></article>';
          }).join('') + '</div></div>';
      }).join('');
    }
    html += '</section>';
    return html;
  }

  function salesAreaHtml() {
    var items = (productState.items || []).slice();
    var totals = productState.totals || {};
    items.sort(function (a, b) {
      return (Number(b.salesCents) || 0) - (Number(a.salesCents) || 0) ||
        (Number(b.soldUnits) || 0) - (Number(a.soldUnits) || 0);
    });
    var pending = 0;
    items.forEach(function (item) {
      pending += Math.max(0, Number(item.totalOrders || 0) - Number(item.salesOrders || 0));
    });
    var html = '<section class="stats-grid">' +
      stockStatCard('销售订单', String(Number(totals.salesOrders) || 0), '已付款、处理中、已完成', '') +
      stockStatCard('售出数量', String(Number(totals.soldUnits) || 0), '已付款及之后的订单件数', 'good') +
      stockStatCard('销售额', money(totals.salesCents || 0), '已付款及之后的订单金额', '') +
      stockStatCard('待处理订单', String(pending), '待处理、占用了库存', pending ? 'warn' : '') +
      '</section>' +
      '<section class="panel"><div class="panel-head"><h2>商品销售排行</h2>' +
      '<button class="ghost-btn sm" type="button" data-action="refresh-products">刷新</button></div>' +
      '<p class="panel-sub">销售统计包含已付款、处理中、已完成；待处理订单已占用库存但不计入销售额，已取消订单不计入。</p>';
    if (!items.length) {
      html += '<div class="empty-card">还没有商品。添加商品并产生订单后，这里会显示销售统计。</div>';
    } else {
      html += '<div class="sales-list">' + items.map(function (item) {
        var pendingCount = Math.max(0, Number(item.totalOrders || 0) - Number(item.salesOrders || 0));
        return '<article class="sales-row"><div class="sales-main"><strong>' + esc(item.name) + '</strong>' +
          '<span class="field-hint">' + esc(categoryOf(item)) + ' · ' + stockBadgeHtml(item) + '</span></div>' +
          '<div class="sales-metrics"><span>销售订单 <b>' + esc(Number(item.salesOrders) || 0) + '</b></span>' +
          '<span>售出 <b>' + esc(Number(item.soldUnits) || 0) + '</b> ' + esc(item.unit || '件') + '</span>' +
          '<span>销售额 <b>' + esc(money(item.salesCents || 0)) + '</b></span>' +
          '<span>待处理 <b>' + esc(pendingCount) + '</b></span></div></article>';
      }).join('') + '</div>';
    }
    html += '</section>';
    return html;
  }

  function accountsAreaHtml() {
    var accounts = productState.accounts || [];
    var totals = productState.totals || {};
    var activeCount = accounts.filter(function (account) { return account.active; }).length;
    var html = '<section class="stats-grid">' +
      stockStatCard('库存账号', String(accounts.length), '存放库存的账号', '') +
      stockStatCard('启用账号', String(activeCount), '可用于库存管理', 'good') +
      stockStatCard('账号库存总量', String(Number(totals.stockUnits) || 0), '全部商品合计', '') +
      stockStatCard('库存商品', String(Number(totals.trackedProducts) || 0), '启用库存管理的商品', '') +
      '</section>' +
      '<section class="panel"><div class="panel-head"><h2>添加库存账号</h2></div>' +
      '<div class="field-row"><label class="field-block compact"><span class="field-label">账号名称（1–30 字）</span>' +
      '<input class="field-input" id="stockAccountNameInput" type="text" maxlength="30" placeholder="例如：号 A / 工作室 1 号"></label>' +
      '<label class="field-block compact grow"><span class="field-label">备注（选填）</span>' +
      '<input class="field-input" id="stockAccountNoteInput" type="text" maxlength="200" placeholder="例如：主号，仅库存排位单"></label>' +
      '<button class="primary-btn sm-btn" type="button" data-action="add-stock-account">添加账号</button></div>' +
      '<p class="panel-sub">库存账号只在管理端显示。添加商品或批量入库时也可以直接使用新账号名称，系统会自动创建。</p></section>' +
      '<section class="panel"><div class="panel-head"><h2>全部库存账号（' + accounts.length + '）</h2></div>';
    if (!accounts.length) {
      html += '<div class="empty-card">还没有库存账号。先添加一个账号，再在商品中添加初始库存或在库存总览中入库。</div>';
    } else {
      html += '<div class="account-list">' + accounts.map(function (account) {
        return '<article class="account-row"><div class="account-main"><div class="product-title"><strong>' + esc(account.name) + '</strong>' +
          (account.active ? '<span class="chip brand">启用</span>' : '<span class="chip muted">停用</span>') + '</div>' +
          (account.note ? '<p class="product-desc">' + esc(account.note) + '</p>' : '') +
          '<div class="product-meta"><span>库存 ' + esc(Number(account.stock) || 0) + '</span>' +
          '<span>有库存商品 ' + esc(Number(account.productCount) || 0) + '</span></div></div>' +
          '<div class="product-actions"><button class="ghost-btn sm" type="button" data-action="edit-stock-account" data-id="' + esc(account.id) + '">编辑</button>' +
          '<button class="ghost-btn sm danger-text" type="button" data-action="delete-stock-account" data-id="' + esc(account.id) + '">删除</button></div></article>';
      }).join('') + '</div>';
    }
    html += '</section>';
    return html;
  }

  function productsAreaHtml() {
    if (productState.tab === 'inventory') return productStockAreaHtml();
    if (productState.tab === 'sales') return salesAreaHtml();
    if (productState.tab === 'accounts') return accountsAreaHtml();
    return productsListHtml();
  }

  function productLayoutSort(items) {
    return items.slice().sort(function (a, b) {
      var layoutA = Number(a.layoutOrder) || 0;
      var layoutB = Number(b.layoutOrder) || 0;
      if (layoutA !== layoutB) return layoutB - layoutA;
      var priorityA = Number(a.storePriority) || 0;
      var priorityB = Number(b.storePriority) || 0;
      if (priorityA !== priorityB) return priorityB - priorityA;
      var storeA = Number(a.storeId) || 0;
      var storeB = Number(b.storeId) || 0;
      if (storeA !== storeB) return storeA - storeB;
      var sortA = Number(a.sortOrder) || 0;
      var sortB = Number(b.sortOrder) || 0;
      if (sortA !== sortB) return sortB - sortA;
      return (Number(b.id) || 0) - (Number(a.id) || 0);
    });
  }

  function productLayoutPreviewHtml() {
    var allItems = productLayoutState.items;
    var displayLimit = Math.max(0, Math.min(500, Number(productLayoutState.displayLimit) || 0));
    var items = displayLimit > 0 ? allItems.slice(0, displayLimit) : allItems;
    if (!items.length) return '';
    return '<section class="layout-preview"><div class="layout-preview-head"><h3>用户端商城预览</h3>' +
      '<span class="chip gold">' +
        (displayLimit > 0
          ? '展示前 ' + items.length + ' 个（上限 ' + displayLimit + '）'
          : '展示数量不限制（全部 ' + items.length + ' 个）') +
      '</span></div>' +
      '<p class="panel-sub">这是按当前顺序生成的首页热销商品预览；可点击左上角序号输入想移动到的位置。点击店铺会展示该店全部已上架商品（未上架不展示）。商品排版只改变展示优先级，不会修改上架状态、库存或价格。</p>' +
      '<div class="layout-preview-grid">' + items.map(function (item, index) {
        var image = item.imagePath
          ? '<img src="' + esc(item.imagePath) + '" alt="' + esc(item.name) + '">'
          : '<span class="layout-preview-placeholder">' + esc(initialOf(item.name)) + '</span>';
        return '<article class="layout-preview-card">' +
          '<span class="layout-preview-rank"><input class="layout-rank-input" type="number" min="1" max="' +
            esc(allItems.length) + '" inputmode="numeric" value="' + esc(index + 1) +
            '" aria-label="移动到第几位" data-layout-position="1" data-layout-id="' + esc(item.id) + '"></span>' +
          '<span class="layout-preview-image">' + image + '</span>' +
          '<div class="layout-preview-name">' + esc(item.name) + '</div>' +
          '<div class="layout-preview-store">' + esc(item.storeName || '未设置店铺') + '</div>' +
          '<div class="layout-preview-price">' + esc(money(item.priceCents)) + ' / ' + esc(item.unit || '件') + '</div>' +
          (item.active ? '' : '<span class="chip muted">已下架</span>') +
        '</article>';
      }).join('') + '</div></section>';
  }

  function productLayoutBodyHtml() {
    var items = productLayoutState.items;
    var html = '<p class="panel-sub">可点击序号输入数字，把商品直接移动到想展示的靠前位置，也可用「上移 / 下移」。调整后先点「预览排版」，确认效果无误再点底部「确认使用此排版」；保存后立即生效。</p>' +
      '<div class="layout-controls">' +
        '<label class="layout-count-field"><span>首页热销商品展示数量</span>' +
          '<input id="layoutDisplayLimit" type="number" min="0" max="500" inputmode="numeric" ' +
            'value="' + esc(productLayoutState.displayLimit || 0) + '"></label>' +
        '<span class="field-hint">填 0 表示不限制；填 N 后首页热销商品只展示排在前 N 个。点击店铺仍会展示该店全部已上架商品（未上架不展示）。</span>' +
      '</div>';
    if (!items.length) {
      html += '<div class="empty-card">还没有可排版的商品。</div>';
    } else {
      html += '<div class="layout-list">' + items.map(function (item, index) {
        return '<article class="layout-row">' +
          '<span class="layout-index"><input class="layout-rank-input" type="number" min="1" max="' +
            esc(items.length) + '" inputmode="numeric" value="' + esc(index + 1) +
            '" aria-label="移动到第几位" data-layout-position="1" data-layout-id="' + esc(item.id) + '"></span>' +
          '<div class="layout-row-main"><strong>' + esc(item.name) + '</strong>' +
            '<span class="field-hint">' + esc(item.storeName || '未设置店铺') + ' · ' +
              esc(categoryOf(item)) + ' · ' + esc(money(item.priceCents)) + '</span></div>' +
          '<div class="layout-row-actions">' +
            '<button class="ghost-btn sm" type="button" data-action="layout-up" data-id="' + esc(item.id) + '"' +
              (index === 0 ? ' disabled' : '') + '>↑ 上移</button>' +
            '<button class="ghost-btn sm" type="button" data-action="layout-down" data-id="' + esc(item.id) + '"' +
              (index === items.length - 1 ? ' disabled' : '') + '>↓ 下移</button>' +
          '</div></article>';
      }).join('') + '</div>';
    }
    html += '<div class="layout-preview-actions">' +
      '<button class="primary-btn sm-btn" type="button" data-action="layout-preview">' +
        (productLayoutState.previewed ? '重新预览排版' : '预览排版') + '</button>' +
      '<span class="field-hint">' + (productLayoutState.previewed ? '已生成预览，请查看下方效果后确认。' : '预览后才能确认使用。') + '</span>' +
    '</div><div id="layoutPreviewArea">' + (productLayoutState.previewed ? productLayoutPreviewHtml() : '') + '</div>';
    return html;
  }

  function refreshProductLayoutModal() {
    var body = $('#modalBody');
    if (body) body.innerHTML = productLayoutBodyHtml();
    var confirm = $('#modalConfirm');
    if (confirm) confirm.disabled = !productLayoutState.previewed;
  }

  function openProductLayoutModal() {
    if (!productState.items.length) {
      toast('还没有商品，无法排版');
      return;
    }
    productLayoutState = {
      items: productLayoutSort(productState.items), previewed: false,
      displayLimit: Math.max(0, Math.min(500, Number(productState.displayLimit) || 0))
    };
    openModal({
      title: '商品排版',
      bodyHtml: productLayoutBodyHtml(),
      confirmLabel: '确认使用此排版',
      onConfirm: function () {
        if (!productLayoutState.previewed) {
          setError($('#modalError'), '请先点击「预览排版」查看效果，再确认使用');
          return;
        }
        setModalBusy(true);
        setError($('#modalError'), '');
        var order = productLayoutState.items.map(function (item) { return Number(item.id); });
        api('POST', '/api/admin/mall-products/layout', {
          order: order, displayLimit: Number(productLayoutState.displayLimit) || 0
        }).then(function (res) {
          closeModal(true);
          productState.displayLimit = Number(res && res.displayLimit) || 0;
          toast('商品排版已生效');
          loadProducts();
        }).catch(function (err) {
          setModalBusy(false);
          setError($('#modalError'), errorText(err));
        });
      }
    });
    refreshProductLayoutModal();
  }

  function moveProductLayoutItem(id, direction) {
    var items = productLayoutState.items;
    var index = -1;
    items.forEach(function (item, i) { if (String(item.id) === String(id)) index = i; });
    var next = index + direction;
    if (index < 0 || next < 0 || next >= items.length) return;
    var moved = items[index];
    items[index] = items[next];
    items[next] = moved;
    refreshProductLayoutModal();
  }

  function moveProductLayoutItemToPosition(id, position) {
    var items = productLayoutState.items;
    var index = -1;
    items.forEach(function (item, i) { if (String(item.id) === String(id)) index = i; });
    if (index < 0) return;
    var desired = Math.floor(Number(position) || 0);
    if (!isFinite(desired) || desired < 1) desired = 1;
    if (desired > items.length) desired = items.length;
    var next = desired - 1;
    if (next !== index) {
      var moved = items.splice(index, 1)[0];
      items.splice(next, 0, moved);
    }
    refreshProductLayoutModal();
  }

  function setProductLayoutDisplayLimit(value) {
    var limit = Math.floor(Number(value) || 0);
    if (!isFinite(limit) || limit < 0) limit = 0;
    if (limit > 500) limit = 500;
    productLayoutState.displayLimit = limit;
    var preview = $('#layoutPreviewArea');
    if (preview) preview.innerHTML = productLayoutState.previewed ? productLayoutPreviewHtml() : '';
  }

  function showProducts() {
    view = 'products';
    setNavActive();
    currentUserId = null;
    currentUser = null;
    currentData = null;
    $('#main').innerHTML = '<section class="page-head"><div><h1>商品管理器</h1>' +
      '<p>管理商品、不同分类的库存、每个库存账号的数量和销售统计；图片会自动压缩后上传。</p></div>' +
      '<button class="ghost-btn sm" type="button" data-action="refresh-products">刷新</button></section>' +
      '<div class="role-tabs product-manager-tabs" id="productTabs">' + productTabsHtml() + '</div>' +
      '<div id="productsArea"><div class="loading-card">正在加载商品管理器…</div></div>';
    try { window.scrollTo(0, 0); } catch (err) { /* ignore */ }
    if (auth.role === 'admin') loadStoresAdmin();
    loadProducts();
  }

  function loadProducts() {
    var seq = ++productState.seq;
    return api('GET', '/api/admin/mall-products').then(function (res) {
      if (seq !== productState.seq || view !== 'products') return;
      productState.items = Array.isArray(res.items) ? res.items : [];
      productState.accounts = Array.isArray(res.accounts) ? res.accounts : [];
      productState.totals = res.totals || {};
      productState.service = res.service || productState.service;
      productState.displayLimit = Number(res.displayLimit) || 0;
      var tabs = $('#productTabs');
      if (tabs) tabs.innerHTML = productTabsHtml();
      var area = $('#productsArea');
      if (area) area.innerHTML = productsAreaHtml();
    }).catch(function (err) {
      if (!auth.token || seq !== productState.seq || view !== 'products') return;
      var area = $('#productsArea');
      if (area) area.innerHTML = '<div class="error-card">' + esc(errorText(err)) + '</div>';
    });
  }

  function saveMallService() {
    var statusEl = $('#mallServiceStatus');
    var noteEl = $('#mallServiceNote');
    var status = String(statusEl && statusEl.value || 'open');
    var note = String(noteEl && noteEl.value || '').trim();
    api('POST', '/api/admin/mall-service', { status: status, note: note }).then(function (res) {
      productState.service = res.service || productState.service;
      var area = $('#productsArea');
      if (area) area.innerHTML = productsAreaHtml();
      toast('商城服务状态已保存');
    }).catch(function (err) { toast(errorText(err)); });
  }

  function productById(id) {
    var text = String(id || '');
    for (var i = 0; i < productState.items.length; i += 1) {
      if (String(productState.items[i].id) === text) return productState.items[i];
    }
    return null;
  }

  function productFileStatus(kind, text) {
    var target = kind === 'image' ? $('#productImageNotice') : $('#productQrNotice');
    if (target) target.textContent = text || '';
  }

  function setProductImagePreview(previewHtml) {
    var el = $('#productImagePreview');
    if (el) el.innerHTML = previewHtml;
  }

  function setProductQrPreview(previewHtml) {
    var el = $('#productQrPreview');
    if (el) el.innerHTML = previewHtml;
  }

  function compressImageFile(file, maxSide, maxBytes) {
    return new Promise(function (resolve, reject) {
      if (!file || (!/^image\//.test(file.type || '') && !/\.(jpe?g|png|webp)$/i.test(String(file.name || '')))) {
        reject(new Error('请选择 JPG、PNG 或 WebP 图片'));
        return;
      }
      if (file.size > 12 * 1024 * 1024) {
        reject(new Error('图片超过 12MB，请先压缩'));
        return;
      }
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('图片读取失败')); };
      reader.onload = function () {
        var image = new Image();
        image.onerror = function () { reject(new Error('图片格式无法识别')); };
        image.onload = function () {
          var scale = Math.min(1, maxSide / Math.max(image.width || 1, image.height || 1));
          var canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round((image.width || 1) * scale));
          canvas.height = Math.max(1, Math.round((image.height || 1) * scale));
          var context = canvas.getContext('2d');
          if (!context) { reject(new Error('当前设备无法处理图片')); return; }
          context.fillStyle = '#ffffff';
          context.fillRect(0, 0, canvas.width, canvas.height);
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          var quality = 0.84;
          var data = canvas.toDataURL('image/jpeg', quality);
          while (data.length * 0.75 > maxBytes && quality > 0.46) {
            quality -= 0.08;
            data = canvas.toDataURL('image/jpeg', quality);
          }
          while (data.length * 0.75 > maxBytes && Math.max(canvas.width, canvas.height) > 420) {
            canvas.width = Math.max(1, Math.round(canvas.width * 0.8));
            canvas.height = Math.max(1, Math.round(canvas.height * 0.8));
            context = canvas.getContext('2d');
            context.fillStyle = '#ffffff';
            context.fillRect(0, 0, canvas.width, canvas.height);
            context.drawImage(image, 0, 0, canvas.width, canvas.height);
            data = canvas.toDataURL('image/jpeg', 0.72);
          }
          if (data.length * 0.75 > maxBytes) {
            reject(new Error('压缩后仍超过 1MB，请换一张更小的图片'));
            return;
          }
          resolve(data);
        };
        image.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  function productFileChosen(kind, file) {
    if (!file || productEditor.busy) return;
    var editor = productEditor;
    editor.busy = true;
    setModalBusy(true);
    productFileStatus(kind, '正在压缩…');
    compressImageFile(file, kind === 'image' ? 1280 : 900, 1024 * 1024).then(function (dataUrl) {
      if (editor !== productEditor) return;
      editor.busy = false;
      setModalBusy(false);
      if (kind === 'image') {
        editor.imageData = dataUrl;
        editor.removeImage = false;
        productFileStatus(kind, '已压缩并选择');
        setProductImagePreview('<img class="modal-image-preview" src="' + esc(dataUrl) + '" alt="商品图片预览">' +
          '<button class="ghost-btn sm" type="button" data-action="remove-product-image">移除</button>');
      } else {
        editor.qrData = dataUrl;
        editor.removeQr = false;
        clearPayQrMergeSources();
        productFileStatus(kind, '已压缩并选择');
        setProductQrPreview('<img class="modal-image-preview" src="' + esc(dataUrl) + '" alt="收款码预览">' +
          '<button class="ghost-btn sm" type="button" data-action="remove-product-qr">移除</button>');
      }
    }).catch(function (err) {
      if (editor !== productEditor) return;
      editor.busy = false;
      setModalBusy(false);
      productFileStatus(kind, '');
      setError($('#modalError'), errorText(err));
    });
  }

  function setPayQrMergeNotice(text) {
    var notice = $('#productPayQrNotice');
    if (notice) notice.textContent = text || '';
  }

  function clearPayQrMergeSources() {
    if (productEditor) {
      productEditor.payQrWechat = '';
      productEditor.payQrAlipay = '';
    }
    ['#productWechatQrFile', '#productAlipayQrFile'].forEach(function (selector) {
      var input = $(selector);
      if (input) input.value = '';
    });
    setPayQrMergeNotice('生成后请分别用微信、支付宝扫码核对收款方；非官方方案，平台更新可能失效，建议先小额测试。');
  }

  function productMergeQrChosen(kind, file) {
    if (!file || !productEditor || productEditor.busy) return;
    var helper = window.PayQrMerge;
    if (!helper || typeof helper.mergeDataUrls !== 'function') {
      setError($('#modalError'), '二合一收款码组件未加载，请刷新页面后重试');
      return;
    }
    var editor = productEditor;
    var label = kind === 'wechat' ? '微信' : '支付宝';
    editor.busy = true;
    setModalBusy(true);
    setError($('#modalError'), '');
    setPayQrMergeNotice('正在识别' + label + '收款码…');
    helper.readFileAsDataUrl(file).then(function (dataUrl) {
      return helper.decodeDataUrl(dataUrl).then(function (text) {
        var actual = helper.detectKind(text);
        if (actual !== kind) {
          throw new Error('这张图片识别到的不是' + label + '收款码，请上传' + label + '个人收款码原图');
        }
        if (editor !== productEditor) return;
        if (kind === 'wechat') editor.payQrWechat = dataUrl;
        else editor.payQrAlipay = dataUrl;
        var otherLabel = kind === 'wechat' ? '支付宝' : '微信';
        if (!editor.payQrWechat || !editor.payQrAlipay) {
          setPayQrMergeNotice('已识别' + label + '收款码，请继续上传' + otherLabel + '收款码完成合并。');
          return;
        }
        setPayQrMergeNotice('正在合并二合一收款码…');
        return helper.mergeDataUrls(editor.payQrWechat, editor.payQrAlipay).then(function (merged) {
          if (editor !== productEditor) return;
          editor.qrData = merged;
          editor.removeQr = false;
          productFileStatus('qr', '已生成二合一收款码（微信 + 支付宝）');
          setProductQrPreview('<img class="modal-image-preview" src="' + esc(merged) +
            '" alt="二合一收款码预览"><button class="ghost-btn sm" type="button" data-action="remove-product-qr">移除</button>');
          setPayQrMergeNotice('已生成。请务必分别用微信、支付宝扫码核对收款方后再保存；平台更新可能影响识别。');
          toast('二合一收款码已生成');
        });
      });
    }).then(function () {
      if (editor !== productEditor) return;
      editor.busy = false;
      setModalBusy(false);
    }).catch(function (err) {
      if (editor !== productEditor) return;
      editor.busy = false;
      setModalBusy(false);
      if (editor.payQrWechat && editor.payQrAlipay) {
        var notice = $('#productPayQrNotice');
        if (notice) notice.textContent = '合并没有完成，请重新选择两张清晰的收款码原图。';
      } else {
        setPayQrMergeNotice('识别失败，请重新选择' + label + '收款码原图；生成后需分别用微信、支付宝扫码核对。');
      }
      setError($('#modalError'), errorText(err));
    });
  }

  function productCategoryNames() {
    var names = [];
    var seen = {};
    (productState.items || []).forEach(function (row) {
      var category = String(row && row.category || '').trim();
      if (!category || seen[category]) return;
      seen[category] = true;
      names.push(category);
    });
    return names.sort(function (a, b) { return a.localeCompare(b, 'zh-CN'); });
  }

  function productCategoryFieldHtml(item) {
    var current = String(item && item.category || '').trim();
    var names = productCategoryNames();
    var existing = !!current && names.indexOf(current) >= 0;
    var mode = current ? (existing ? current : '__new__') : '';
    var options = '<option value="">不设置分类</option>' +
      names.map(function (name) {
        return '<option value="' + esc(name) + '"' + (mode === name ? ' selected' : '') + '>' +
          esc(name) + '</option>';
      }).join('') +
      '<option value="__new__"' + (mode === '__new__' ? ' selected' : '') + '>＋ 新添分类</option>';
    return '<div class="field-block compact"><span class="field-label">商品分类（可选历史分类，也可新添）</span>' +
      '<select class="field-input" id="productCategorySelect">' + options + '</select>' +
      '<div id="productCategoryNewWrap"' + (mode === '__new__' ? '' : ' hidden') + '>' +
        '<input class="field-input" id="productCategory" type="text" maxlength="30" value="' +
          esc(current) + '" placeholder="输入新分类名称，例如：排位上星 / 巅峰赛 / 陪练">' +
      '</div></div>';
  }

  function setProductCategoryValue(value) {
    var category = String(value || '').trim().slice(0, 30);
    var names = productCategoryNames();
    var select = $('#productCategorySelect');
    var input = $('#productCategory');
    var wrap = $('#productCategoryNewWrap');
    var isNew = !!category && names.indexOf(category) < 0;
    if (select) select.value = isNew ? '__new__' : category;
    if (input) input.value = category;
    if (wrap) wrap.hidden = !isNew;
  }

  function openProductModal(item) {
    if (!item && auth.role === 'admin') {
      api('GET', '/api/admin/inventory').then(function (data) {
        inventoryState.data = data;
        renderProductModal(item);
      }).catch(function () {
        renderProductModal(item);
      });
      return;
    }
    renderProductModal(item);
  }

  function renderProductModal(item) {
    var editing = !!item;
    productEditor = {
      id: editing ? item.id : null, imageData: '', qrData: '',
      removeImage: false, removeQr: false, busy: false, inventorySource: null,
      payQrWechat: '', payQrAlipay: ''
    };
    var accounts = (productState.accounts || []).filter(function (account) { return account.active; });
    var accountSelectHtml = accounts.map(function (account, index) {
      return '<option value="' + esc(account.id) + '"' + (index === 0 ? ' selected' : '') + '>' +
        esc(account.name) + (account.active ? '' : '（停用）') + '</option>';
    }).join('') +
      '<option value="__new__"' + (accounts.length ? '' : ' selected') + '>＋ 新建库存账号</option>';
    var currentStock = editing
      ? '<div class="product-stock-summary">当前库存 <strong>' + esc(Number(item.stock) || 0) + '</strong> · 已售 ' +
        esc(Number(item.soldUnits) || 0) + ' · 各号明细在“库存总览”中查看。</div>'
      : '<div class="product-stock-summary">新商品可以直接录入初始库存，也可以稍后在“库存总览”中入库。</div>';
    var newAccountHidden = accounts.length ? ' hidden' : '';
    var currentImage = editing && item.imagePath
      ? '<img class="modal-image-preview" src="' + esc(item.imagePath) + '" alt="当前商品图片">' +
        '<button class="ghost-btn sm" type="button" data-action="remove-product-image">移除</button>'
      : '<span class="field-hint">未上传商品图片</span>';
    var currentQr = editing && item.qrAvailable
      ? '<span class="field-hint" id="productQrCurrent">正在读取当前收款码…</span>'
      : '<span class="field-hint" id="productQrCurrent">未上传收款码</span>';
    var storeField = '';
    if (auth.role === 'admin') {
      var stores = storeState.stores || [];
      var currentStore = String(item && (item.storeId || (item.store && item.store.id)) || (stores[0] && stores[0].id) || '');
      storeField = '<label class="field-block compact"><span class="field-label">所属店铺</span>' +
        '<select class="field-input" id="productStore">' +
        (stores.length ? stores.map(function (s) {
          return '<option value="' + esc(s.id) + '"' + (String(s.id) === currentStore ? ' selected' : '') + '>' +
            esc(s.name) + '（' + esc(s.gradeLabel || ({ official: '官方自营', recommended: '高评推荐', new: '新店初到' })[s.grade] || '新店初到') + '）</option>';
        }).join('') : '<option value="">默认店铺</option>') +
        '</select></label>';
    }
    var inventorySourceField = '';
    if (!editing && auth.role === 'admin') {
      var invProducts = (inventoryState.data && inventoryState.data.products) || [];
      inventorySourceField = '<label class="field-block compact"><span class="field-label">从库存本选择上架（可选）</span>' +
        '<select class="field-input" id="productInventorySource"><option value="">不选择，手动填写</option>' +
        invProducts.map(function (inv) {
          var accountCount = Number(inv.accountCount != null ? inv.accountCount : (inv.accounts || []).length) || 0;
          return '<option value="' + esc(inv.id) + '">' + esc(inv.name) +
            ' · 库存 ' + esc(inv.stock) + ' ' + esc(inv.unit || '件') +
            ' · ' + accountCount + ' 个账号</option>';
        }).join('') + '</select></label>' +
        '<p class="field-hint" id="productInventoryHint">选择后会带入名称、分类、单位、售价，并把该库存本商品当前各账号库存复制为商城库存。</p>';
    }
    openModal({
      title: editing ? '编辑商品' : '添加商品',
      bodyHtml:
        '<p class="modal-lead">商品图片和收款码会在本机压缩到 1MB 内再上传；库存可以选择已有账号或新建账号。</p>' +
        inventorySourceField +
        '<label class="field-block compact"><span class="field-label">商品名称</span>' +
          '<input class="field-input" id="productName" type="text" maxlength="60" value="' + esc(item ? item.name : '') + '" placeholder="例如：排位上星 1 星"></label>' +
        productCategoryFieldHtml(item) +
        storeField +
        '<label class="field-block compact"><span class="field-label">商品说明（选填）</span>' +
          '<textarea class="field-textarea compact" id="productDescription" rows="2" maxlength="1000" placeholder="服务内容、时长、注意事项">' + esc(item ? item.description || '' : '') + '</textarea></label>' +
        '<div class="field-row">' +
          '<label class="field-block compact"><span class="field-label">原价（元，选填，划线价）</span>' +
            '<input class="field-input" id="productOriginalPrice" type="text" inputmode="decimal" maxlength="16" value="' + esc(item && Number(item.originalPriceCents) > 0 ? (Number(item.originalPriceCents) / 100).toFixed(2) : '') + '" placeholder="例如 20.00"></label>' +
          '<label class="field-block compact"><span class="field-label">折扣价（现在多少钱，元）</span>' +
            '<input class="field-input" id="productPrice" type="text" inputmode="decimal" maxlength="16" value="' + esc(item && item.priceCents ? (Number(item.priceCents) / 100).toFixed(2) : '0') + '" placeholder="0.00"></label>' +
        '</div>' +
        '<div class="field-row">' +
          '<label class="field-block compact"><span class="field-label">单位</span>' +
            '<input class="field-input" id="productUnit" type="text" maxlength="8" value="' + esc(item && item.unit ? item.unit : '件') + '"></label>' +
          '<label class="field-block compact"><span class="field-label">排序（大的在前）</span>' +
            '<input class="field-input" id="productSort" type="number" min="0" max="9999" step="1" value="' + esc(item ? item.sortOrder : 0) + '"></label>' +
        '</div>' +
        '<label class="field-block compact"><span class="field-label">官方下单链接（https，选填）</span>' +
          '<input class="field-input" id="productOrderUrl" type="url" maxlength="600" value="' + esc(item ? item.orderUrl || '' : '') + '" placeholder="https://..."></label>' +
        '<label class="field-block compact"><span class="field-label">个人付款链接（https，选填）</span>' +
          '<input class="field-input" id="productPayUrl" type="url" maxlength="600" value="' + esc(item ? item.payUrl || '' : '') + '" placeholder="https://..."></label>' +
        '<label class="check-line"><input id="productActive" type="checkbox"' + (!editing || item.active ? ' checked' : '') + '><span>上架展示</span></label>' +
        '<div class="product-stock-editor"><div class="product-stock-head"><strong>库存与账号</strong>' +
          '<label class="check-line"><input id="productTrackStock" type="checkbox"' + (editing && item.trackStock ? ' checked' : '') + '><span>启用库存管理（库存为 0 自动售罄；不启用则不限制库存）</span></label></div>' +
          currentStock +
          '<div id="productManualStock"><div class="field-row"><label class="field-block compact grow"><span class="field-label">库存账号</span>' +
            '<select class="field-input" id="productStockAccount">' + accountSelectHtml + '</select></label>' +
            '<label class="field-block compact grow" id="productStockNewAccountWrap"' + newAccountHidden + '><span class="field-label">新库存账号名称</span>' +
            '<input class="field-input" id="productStockAccountName" type="text" maxlength="30" placeholder="例如：号 A / 工作室 1 号"></label>' +
            '<label class="field-block compact"><span class="field-label">本次入库数量</span>' +
            '<input class="field-input" id="productStockQuantity" type="number" min="0" max="999999" step="1" inputmode="numeric" value="0"></label>' +
          '</div>' +
          '<p class="panel-sub">填写数量后会入库到所选账号；新账号会自动创建。不填写数量时只保存商品和库存设置。</p></div>' +
          '<div class="panel-sub" id="productInventoryStockInfo" hidden></div></div>' +
        '<div class="payqr-merge" id="payQrMergeBox">' +
          '<div class="payqr-merge-head"><strong>二合一收款码（微信 + 支付宝）</strong>' +
            '<span class="field-hint">上传两张原始个人收款码，本机离线合并成一张；原图不会上传。单张收款码仍可用上方入口。</span></div>' +
          '<div class="field-row">' +
            '<label class="field-block compact grow"><span class="field-label">微信收款码原图</span>' +
              '<input class="file-input" id="productWechatQrFile" type="file" accept="image/*"></label>' +
            '<label class="field-block compact grow"><span class="field-label">支付宝收款码原图</span>' +
              '<input class="file-input" id="productAlipayQrFile" type="file" accept="image/*"></label>' +
          '</div>' +
          '<p class="field-hint" id="productPayQrNotice">生成后请分别用微信、支付宝扫码核对收款方；非官方方案，平台更新可能失效，建议先小额测试。</p>' +
        '</div>' +
        '<div class="field-grid">' +
          '<div class="field-block compact"><span class="field-label">商品图片（自动压缩）</span>' +
            '<input class="file-input" id="productImageFile" type="file" accept="image/jpeg,image/png,image/webp">' +
            '<span class="field-hint" id="productImageNotice"></span><div id="productImagePreview">' + currentImage + '</div></div>' +
          '<div class="field-block compact"><span class="field-label">单张收款码（微信或支付宝，自动压缩）</span>' +
            '<input class="file-input" id="productQrFile" type="file" accept="image/jpeg,image/png,image/webp">' +
            '<span class="field-hint" id="productQrNotice"></span><div id="productQrPreview">' + currentQr + '</div></div>' +
        '</div>',
      confirmLabel: editing ? '保存修改' : '添加商品',
      onConfirm: saveProductFromModal
    });
    var imgInput = $('#productImageFile');
    if (imgInput) imgInput.addEventListener('change', function () { var file = this.files && this.files[0]; productFileChosen('image', file); this.value = ''; });
    var qrInput = $('#productQrFile');
    if (qrInput) qrInput.addEventListener('change', function () { var file = this.files && this.files[0]; productFileChosen('qr', file); this.value = ''; });
    var wechatQrInput = $('#productWechatQrFile');
    if (wechatQrInput) wechatQrInput.addEventListener('change', function () {
      var file = this.files && this.files[0];
      productMergeQrChosen('wechat', file);
      this.value = '';
    });
    var alipayQrInput = $('#productAlipayQrFile');
    if (alipayQrInput) alipayQrInput.addEventListener('change', function () {
      var file = this.files && this.files[0];
      productMergeQrChosen('alipay', file);
      this.value = '';
    });
    var stockAccount = $('#productStockAccount');
    if (stockAccount) {
      stockAccount.addEventListener('change', function () {
        var wrap = $('#productStockNewAccountWrap');
        if (wrap) wrap.hidden = stockAccount.value !== '__new__';
      });
    }
    var stockQuantity = $('#productStockQuantity');
    if (stockQuantity) {
      stockQuantity.addEventListener('input', function () {
        var track = $('#productTrackStock');
        if (track && Number(stockQuantity.value) > 0) track.checked = true;
      });
    }
    var inventorySource = $('#productInventorySource');
    if (inventorySource) {
      inventorySource.addEventListener('change', function () {
        applyProductInventorySource(inventorySource.value);
      });
    }
    var categorySelect = $('#productCategorySelect');
    if (categorySelect) {
      categorySelect.addEventListener('change', function () {
        var wrap = $('#productCategoryNewWrap');
        var input = $('#productCategory');
        var isNew = categorySelect.value === '__new__';
        if (wrap) wrap.hidden = !isNew;
        if (input) {
          if (isNew) {
            input.value = '';
            try { input.focus(); } catch (err) { /* ignore */ }
          } else {
            input.value = categorySelect.value || '';
          }
        }
      });
    }
    if (editing && item.qrAvailable) {
      apiBlob('/api/admin/mall-products/' + encodeURIComponent(String(item.id)) + '/qr').then(function (blob) {
        if (!modalState || productEditor.id !== item.id || productEditor.qrData) return;
        if (proofObjectUrl) { try { URL.revokeObjectURL(proofObjectUrl); } catch (err) { /* ignore */ } }
        proofObjectUrl = URL.createObjectURL(blob);
        setProductQrPreview('<img class="modal-image-preview" src="' + esc(proofObjectUrl) + '" alt="当前收款码">' +
          '<button class="ghost-btn sm" type="button" data-action="remove-product-qr">移除</button>');
      }).catch(function () {
        var el = $('#productQrCurrent');
        if (el) el.textContent = '收款码读取失败';
      });
    }
  }

  function applyProductInventorySource(sourceId) {
    var inv = null;
    var products = (inventoryState.data && inventoryState.data.products) || [];
    products.forEach(function (row) {
      if (String(row.id) === String(sourceId)) inv = row;
    });
    if (productEditor) productEditor.inventorySource = inv;
    var manual = $('#productManualStock');
    var info = $('#productInventoryStockInfo');
    var hint = $('#productInventoryHint');
    if (!inv) {
      if (manual) manual.hidden = false;
      if (info) { info.hidden = true; info.textContent = ''; }
      if (hint) hint.textContent = '选择后会带入名称、分类、单位、售价，并把该库存本商品当前各账号库存复制为商城库存。';
      return;
    }
    var nameEl = $('#productName');
    var unitEl = $('#productUnit');
    var priceEl = $('#productPrice');
    if (nameEl) nameEl.value = String(inv.name || '').slice(0, 60);
    setProductCategoryValue(inv.category || '');
    if (unitEl) unitEl.value = String(inv.unit || '件').slice(0, 8);
    if (priceEl) priceEl.value = ((Number(inv.priceCents) || 0) / 100).toFixed(2);
    var originalPriceEl = $('#productOriginalPrice');
    if (originalPriceEl) originalPriceEl.value = '';
    var track = $('#productTrackStock');
    if (track) track.checked = true;
    if (manual) manual.hidden = true;
    var accounts = inv.accounts || [];
    if (info) {
      info.hidden = false;
      info.textContent = accounts.length
        ? '将按账号复制库存：' + accounts.map(function (row) {
            return row.account + ' ' + row.quantity + (inv.unit || '件');
          }).join('、') + '；共 ' + accounts.reduce(function (sum, row) {
            return sum + (Number(row.quantity) || 0);
          }, 0) + ' ' + (inv.unit || '件') + '。'
        : ('该商品库存本中暂无可分配的账号库存；保存后仍可在库存总览中添加入库。');
    }
    if (hint) hint.textContent = '已带入库存本商品信息；名称、分类、单位、售价仍可在保存前修改。';
  }

  function saveProductFromModal() {
    if (productEditor.busy) {
      setError($('#modalError'), '图片仍在上传处理，请稍等');
      return;
    }
    var name = String(($('#productName') || {}).value || '').trim();
    var description = String(($('#productDescription') || {}).value || '').trim();
    var categoryMode = String(($('#productCategorySelect') || {}).value || '');
    var category = categoryMode === '__new__'
      ? String(($('#productCategory') || {}).value || '').trim()
      : categoryMode.trim();
    var originalPriceText = String(($('#productOriginalPrice') || {}).value || '').trim();
    var priceText = String(($('#productPrice') || {}).value || '').trim();
    var unit = String(($('#productUnit') || {}).value || '件').trim() || '件';
    var sortOrder = Number(($('#productSort') || {}).value || 0);
    var orderUrl = String(($('#productOrderUrl') || {}).value || '').trim();
    var payUrl = String(($('#productPayUrl') || {}).value || '').trim();
    var active = !!($('#productActive') && $('#productActive').checked);
    var storeIdText = String(($('#productStore') || {}).value || '').trim();
    var trackStock = !!($('#productTrackStock') && $('#productTrackStock').checked);
    var stockQuantity = Number(($('#productStockQuantity') || {}).value || 0);
    var stockAccountValue = String(($('#productStockAccount') || {}).value || '__new__');
    var stockAccountName = String(($('#productStockAccountName') || {}).value || '').trim();
    if (!name) { setError($('#modalError'), '请填写商品名称'); return; }
    if (category.length > 30) { setError($('#modalError'), '商品分类最多 30 个字'); return; }
    if (description.length > 1000) { setError($('#modalError'), '商品说明最多 1000 个字'); return; }
    if (!/^(?:0|[1-9]\d{0,8})(?:\.\d{1,2})?$/.test(priceText)) {
      setError($('#modalError'), '价格格式不对，最多两位小数');
      return;
    }
    if (originalPriceText && !/^(?:0|[1-9]\d{0,8})(?:\.\d{1,2})?$/.test(originalPriceText)) {
      setError($('#modalError'), '原价格式不对，最多两位小数');
      return;
    }
    var priceCents = Math.round(Number(priceText) * 100);
    var originalPriceCents = originalPriceText ? Math.round(Number(originalPriceText) * 100) : 0;
    if (!isFinite(priceCents) || priceCents < 0 || priceCents > 100000000) {
      setError($('#modalError'), '价格超出允许范围'); return;
    }
    if (!isFinite(originalPriceCents) || originalPriceCents < 0 || originalPriceCents > 100000000) {
      setError($('#modalError'), '原价超出允许范围'); return;
    }
    if (originalPriceCents && originalPriceCents < priceCents) {
      setError($('#modalError'), '原价不能低于折扣价'); return;
    }
    if (!isFinite(sortOrder) || Math.floor(sortOrder) !== sortOrder || sortOrder < 0 || sortOrder > 9999) {
      setError($('#modalError'), '排序需为 0–9999 的整数'); return;
    }
    if (orderUrl && !/^https?:\/\//i.test(orderUrl)) { setError($('#modalError'), '官方下单链接需以 http(s):// 开头'); return; }
    if (payUrl && !/^https?:\/\//i.test(payUrl)) { setError($('#modalError'), '个人付款链接需以 http(s):// 开头'); return; }
    if (!isFinite(stockQuantity) || Math.floor(stockQuantity) !== stockQuantity || stockQuantity < 0 || stockQuantity > 999999) {
      setError($('#modalError'), '库存数量需为 0–999999 的整数'); return;
    }
    if (stockQuantity > 0) {
      if (stockAccountValue === '__new__' || !stockAccountValue) {
        if (!stockAccountName) { setError($('#modalError'), '请填写新库存账号名称'); return; }
        if (stockAccountName.length > 30) { setError($('#modalError'), '库存账号名称最多 30 个字'); return; }
      }
    }
    var payload = {
      name: name, description: description, priceCents: priceCents,
      originalPriceCents: originalPriceCents, unit: unit,
      category: category, sortOrder: sortOrder, orderUrl: orderUrl, payUrl: payUrl,
      active: active, trackStock: trackStock
    };
    if (auth.role === 'admin' && storeIdText) payload.storeId = Number(storeIdText);
    if (!productEditor.id && productEditor.inventorySource) {
      var sourceAccounts = (productEditor.inventorySource.accounts || []).filter(function (row) {
        return Number(row.quantity) > 0;
      }).map(function (row) {
        return { name: String(row.account || '').trim(), quantity: Number(row.quantity) };
      }).filter(function (row) {
        return row.name && isFinite(row.quantity) && row.quantity > 0;
      });
      payload.trackStock = true;
      if (sourceAccounts.length) payload.stockDistribution = sourceAccounts;
    } else if (stockQuantity > 0) {
      payload.stockQuantity = stockQuantity;
      if (stockAccountValue === '__new__' || !stockAccountValue) payload.stockAccountName = stockAccountName;
      else payload.stockAccountId = Number(stockAccountValue);
    }
    if (productEditor.imageData) payload.imageData = productEditor.imageData;
    if (productEditor.qrData) payload.qrData = productEditor.qrData;
    if (productEditor.removeImage) payload.removeImage = true;
    if (productEditor.removeQr) payload.removeQr = true;
    var editingId = productEditor.id;
    setModalBusy(true);
    api(editingId ? 'PUT' : 'POST', '/api/admin/mall-products' + (editingId ? '/' + encodeURIComponent(String(editingId)) : ''), payload).then(function () {
      closeModal(true);
      toast(editingId ? '商品已更新' : '商品已添加');
      loadProducts();
    }).catch(function (err) {
      if (!auth.token) return;
      setModalBusy(false);
      setError($('#modalError'), errorText(err));
    });
  }

  function removeProductImageFromModal() {
    productEditor.imageData = '';
    productEditor.removeImage = true;
    productFileStatus('image', '保存后移除商品图片');
    setProductImagePreview('<span class="field-hint">保存后将移除商品图片</span>');
  }

  function removeProductQrFromModal() {
    productEditor.qrData = '';
    productEditor.removeQr = true;
    clearPayQrMergeSources();
    productFileStatus('qr', '保存后移除收款码');
    setProductQrPreview('<span class="field-hint">保存后将移除收款码</span>');
  }

  function openProductQr(item) {
    apiBlob('/api/admin/mall-products/' + encodeURIComponent(String(item.id)) + '/qr').then(function (blob) {
      if (proofObjectUrl) { try { URL.revokeObjectURL(proofObjectUrl); } catch (err) { /* ignore */ } }
      proofObjectUrl = URL.createObjectURL(blob);
      openModal({
        title: '收款码 · ' + item.name,
        bodyHtml: '<div class="proof-view"><img src="' + esc(proofObjectUrl) + '" alt="收款码"></div>',
        confirmLabel: '关闭',
        onConfirm: function () { closeModal(true); }
      });
    }).catch(function (err) { toast(errorText(err)); });
  }

  function openProductDelete(item) {
    openModal({
      title: '删除商品',
      bodyHtml: '<p>确定删除商品 <strong>' + esc(item.name) + '</strong> 吗？</p>' +
        '<p class="danger-note">商品图片、收款码、各账号库存和订单占用记录会一并删除。' +
        '历史订单仍保留当时的商品名称和价格。</p>',
      confirmLabel: '删除商品',
      danger: true,
      onConfirm: function () {
        setModalBusy(true);
        api('DELETE', '/api/admin/mall-products/' + encodeURIComponent(String(item.id))).then(function () {
          closeModal(true);
          toast('商品已删除');
          loadProducts();
        }).catch(function (err) {
          if (!auth.token) return;
          setModalBusy(false);
          setError($('#modalError'), errorText(err));
        });
      }
    });
  }

  /* ---------- 商品管理器：库存明细、入库、批量导入与库存账号 ---------- */
  function stockAccountById(id) {
    var text = String(id || '');
    var accounts = productState.accounts || [];
    for (var i = 0; i < accounts.length; i += 1) {
      if (String(accounts[i].id) === text) return accounts[i];
    }
    return null;
  }

  function refreshAfterStockChange(productId, reopenDetail) {
    return loadProducts().then(function () {
      if (!reopenDetail || !productId) return;
      var item = productById(productId);
      if (item) openInventoryDetail(item);
    });
  }

  function inventoryDetailBodyHtml(item) {
    var lines = Array.isArray(item.stockByAccount) ? item.stockByAccount : [];
    var accounts = (productState.accounts || []).filter(function (account) { return account.active; });
    var accountOptions = accounts.map(function (account) {
      return '<option value="' + esc(account.id) + '">' + esc(account.name) +
        (account.active ? '' : '（停用）') + '</option>';
    }).join('');
    var html = '<div class="stock-detail-summary">' +
      '<div><span>商品库存</span><strong>' + esc(Number(item.stock) || 0) + '</strong></div>' +
      '<div><span>已售</span><strong>' + esc(Number(item.soldUnits) || 0) + '</strong></div>' +
      '<div><span>待处理占用</span><strong>' + esc(Number(item.reservedUnits) || 0) + '</strong></div>' +
      '<div><span>销售额</span><strong>' + esc(money(item.salesCents || 0)) + '</strong></div></div>' +
      '<p class="panel-sub">' + (item.trackStock
        ? '已启用库存管理：下单按库存账号顺序自动扣减，取消订单自动回补。'
        : '未启用库存管理：库存仅用于记录；在商品编辑中勾选“启用库存管理”后才会限制下单。') + '</p>';
    if (!lines.length) {
      html += '<div class="empty-card">这个商品还没有任何账号库存。可以在下方选择账号入库，或先到“库存账号”添加账号。</div>';
    } else {
      html += '<div class="stock-account-lines"><div class="stock-account-line stock-account-line-head">' +
        '<span>库存账号</span><span>备注</span><span>库存</span><span>更新时间</span><span>操作</span></div>' +
        lines.map(function (line) {
          return '<div class="stock-account-line"><strong>' + esc(line.accountName || '已删除账号') + '</strong>' +
            '<span>' + esc(line.accountNote || '—') + '</span>' +
            '<b>' + esc(Number(line.quantity) || 0) + '</b>' +
            '<span class="field-hint">' + esc(fmtTime(line.updatedAt).replace(/\s\d{2}:\d{2}:\d{2}$/, '')) + '</span>' +
            '<button class="ghost-btn sm" type="button" data-action="stock-adjust" data-product-id="' + esc(item.id) + '" data-account-id="' + esc(line.accountId) + '">调整</button></div>';
        }).join('') + '</div>';
    }
    if (!accounts.length) {
      html += '<p class="panel-sub">没有可用的启用库存账号，请先在“库存账号”页添加或启用。</p>';
    } else {
      html += '<div class="stock-detail-add"><div class="field-row">' +
        '<label class="field-block compact grow"><span class="field-label">入库账号</span>' +
        '<select class="field-input" id="inventoryAccountSelect">' + accountOptions + '</select></label>' +
        '<label class="field-block compact"><span class="field-label">入库数量</span>' +
        '<input class="field-input" id="inventoryAddQuantity" type="number" min="1" max="999999" step="1" inputmode="numeric" value="1"></label>' +
        '<button class="primary-btn sm-btn" type="button" data-action="stock-detail-add" data-product-id="' + esc(item.id) + '">确认入库</button>' +
        '</div></div>';
    }
    return html;
  }

  function openInventoryDetail(item) {
    if (!item) return;
    openModal({
      title: '各号库存 · ' + item.name,
      bodyHtml: inventoryDetailBodyHtml(item),
      confirmLabel: '关闭',
      onConfirm: function () { closeModal(true); }
    });
  }

  function openStockAdjustModal(productId, accountId) {
    var item = productById(productId);
    if (!item) return;
    var lines = Array.isArray(item.stockByAccount) ? item.stockByAccount : [];
    var current = 0;
    for (var i = 0; i < lines.length; i += 1) {
      if (String(lines[i].accountId) === String(accountId)) current = Number(lines[i].quantity) || 0;
    }
    var account = stockAccountById(accountId);
    openModal({
      title: '调整库存 · ' + (account ? account.name : '库存账号'),
      bodyHtml: '<p class="modal-lead">' + esc(item.name) + ' · 当前账号库存 <strong>' + esc(current) + '</strong></p>' +
        '<div class="field-row"><label class="field-block compact grow"><span class="field-label">调整方式</span>' +
          '<select class="field-input" id="stockAdjustMode"><option value="add">入库（增加）</option>' +
          '<option value="set">盘点设置（直接设为）</option><option value="subtract">出库（减少）</option></select></label>' +
        '<label class="field-block compact grow"><span class="field-label">数量</span>' +
          '<input class="field-input" id="stockAdjustQuantity" type="number" min="0" max="999999" step="1" inputmode="numeric" value="1"></label></div>' +
        '<p class="panel-sub">出库不能超过当前账号库存；盘点设置可以直接修正为实际数量。</p>',
      confirmLabel: '保存库存',
      onConfirm: function () {
        var mode = String(($('#stockAdjustMode') || {}).value || 'add');
        var quantity = Number(($('#stockAdjustQuantity') || {}).value);
        if (!isFinite(quantity) || Math.floor(quantity) !== quantity || quantity < 0 || quantity > 999999) {
          setError($('#modalError'), '数量需为 0–999999 的整数');
          return;
        }
        if (mode !== 'set' && quantity < 1) {
          setError($('#modalError'), '入库/出库数量至少为 1');
          return;
        }
        setModalBusy(true);
        api('POST', '/api/admin/mall-stock/adjust', {
          productId: item.id, accountId: accountId, mode: mode, quantity: quantity
        }).then(function (res) {
          closeModal(true);
          toast('库存已更新，当前合计 ' + ((res && res.stock) || 0));
          refreshAfterStockChange(item.id, true);
        }).catch(function (err) {
          if (!auth.token) return;
          setModalBusy(false);
          setError($('#modalError'), errorText(err));
        });
      }
    });
  }

  function addStockFromDetail(productId) {
    var select = $('#inventoryAccountSelect');
    var quantityInput = $('#inventoryAddQuantity');
    var accountId = select ? select.value : '';
    var quantity = Number(quantityInput ? quantityInput.value : NaN);
    if (!accountId) { toast('请先选择库存账号'); return; }
    if (!isFinite(quantity) || Math.floor(quantity) !== quantity || quantity < 1 || quantity > 999999) {
      toast('入库数量需为 1–999999 的整数');
      return;
    }
    api('POST', '/api/admin/mall-stock/adjust', {
      productId: productId, accountId: accountId, mode: 'add', quantity: quantity
    }).then(function (res) {
      closeModal(true);
      toast('已入库 ' + quantity + '，当前合计 ' + ((res && res.stock) || 0));
      refreshAfterStockChange(productId, true);
    }).catch(function (err) { toast(errorText(err)); });
  }

  function openStockImportModal() {
    openModal({
      title: '批量入库',
      bodyHtml: '<p class="modal-lead">每行一条：<strong>库存账号 | 商品名称 | 数量</strong>。也支持英文逗号、中文逗号或 Tab 分隔。</p>' +
        '<textarea class="field-textarea stock-import-text" id="stockImportText" rows="9" maxlength="60000" placeholder="号 A|排位上星 1 星|10&#10;号 B|排位上星 1 星|5&#10;号 A|陪练 1 小时|2"></textarea>' +
        '<p class="panel-sub">账号不存在会自动创建；商品必须已存在且名称唯一。所有行校验通过后才写入，数量会按行累加，最多 500 行。</p>',
      confirmLabel: '开始入库',
      onConfirm: function () {
        var text = String(($('#stockImportText') || {}).value || '').trim();
        if (!text) { setError($('#modalError'), '请粘贴要导入的库存'); return; }
        setModalBusy(true);
        api('POST', '/api/admin/mall-stock/import', { text: text }).then(function (res) {
          closeModal(true);
          productState.tab = 'inventory';
          toast('已导入 ' + ((res && res.rows) || 0) + ' 行，新增库存 ' + ((res && res.addedQuantity) || 0));
          loadProducts();
        }).catch(function (err) {
          if (!auth.token) return;
          setModalBusy(false);
          setError($('#modalError'), errorText(err));
        });
      }
    });
  }

  function addStockAccount() {
    var name = String(($('#stockAccountNameInput') || {}).value || '').trim();
    var note = String(($('#stockAccountNoteInput') || {}).value || '').trim();
    if (!name) { toast('请填写库存账号名称'); return; }
    if (name.length > 30) { toast('库存账号名称最多 30 个字'); return; }
    api('POST', '/api/admin/mall-stock/accounts', { name: name, note: note }).then(function () {
      toast('库存账号已添加');
      loadProducts();
    }).catch(function (err) { toast(errorText(err)); });
  }

  function openStockAccountModal(account) {
    openModal({
      title: '编辑库存账号',
      bodyHtml: '<label class="field-block compact"><span class="field-label">账号名称（1–30 字）</span>' +
          '<input class="field-input" id="stockAccountEditName" type="text" maxlength="30" value="' + esc(account.name) + '"></label>' +
        '<label class="field-block compact"><span class="field-label">备注（选填）</span>' +
          '<input class="field-input" id="stockAccountEditNote" type="text" maxlength="200" value="' + esc(account.note || '') + '"></label>' +
        '<label class="check-line"><input id="stockAccountEditActive" type="checkbox"' + (account.active ? ' checked' : '') + '><span>启用这个库存账号</span></label>' +
        '<p class="panel-sub">停用账号不会删除已有库存，但不能在新建库存时选择；改名会同步显示在所有商品库存中。</p>',
      confirmLabel: '保存账号',
      onConfirm: function () {
        var name = String(($('#stockAccountEditName') || {}).value || '').trim();
        if (!name) { setError($('#modalError'), '请填写库存账号名称'); return; }
        setModalBusy(true);
        api('PUT', '/api/admin/mall-stock/accounts/' + encodeURIComponent(String(account.id)), {
          name: name,
          note: String(($('#stockAccountEditNote') || {}).value || '').trim(),
          active: !!($('#stockAccountEditActive') && $('#stockAccountEditActive').checked)
        }).then(function () {
          closeModal(true);
          toast('库存账号已更新');
          loadProducts();
        }).catch(function (err) {
          if (!auth.token) return;
          setModalBusy(false);
          setError($('#modalError'), errorText(err));
        });
      }
    });
  }

  function openStockAccountDelete(account) {
    openModal({
      title: '删除库存账号',
      bodyHtml: '<p>确定删除库存账号 <strong>' + esc(account.name) + '</strong> 吗？</p>' +
        '<p class="danger-note">账号仍有库存或有订单库存记录时不能删除；可以改为停用。删除前请先把库存清零。</p>',
      confirmLabel: '删除账号',
      danger: true,
      onConfirm: function () {
        setModalBusy(true);
        api('DELETE', '/api/admin/mall-stock/accounts/' + encodeURIComponent(String(account.id))).then(function () {
          closeModal(true);
          toast('库存账号已删除');
          loadProducts();
        }).catch(function (err) {
          if (!auth.token) return;
          setModalBusy(false);
          setError($('#modalError'), errorText(err));
        });
      }
    });
  }

  /* ---------- 设备封禁与解除申请 ---------- */
  function banTabsHtml() {
    var counts = banState.counts || {};
    var tabs = [
      ['active', '生效中', counts.active], ['appealed', '解除申请', counts.appealed],
      ['released', '已解除', counts.released], ['all', '全部', '']
    ];
    return tabs.map(function (tab) {
      return '<button type="button" class="view-tab' + (banState.status === tab[0] ? ' active' : '') + '" data-action="ban-status" data-status="' + tab[0] + '">' +
        tab[1] + (tab[2] !== undefined && tab[2] !== '' ? ' <span>' + esc(tab[2]) + '</span>' : '') + '</button>';
    }).join('');
  }

  function bansAreaHtml() {
    var items = banState.items || [];
    if (!items.length) return '<div class="empty-card">当前分类没有设备封禁记录。校验失败的设备会自动进入这里，便于查看原因与处理解除申请。</div>';
    return '<div class="ban-list">' + items.map(function (item) {
      var appeal = item.appealStatus && item.appealStatus !== 'none';
      return '<article class="ban-item">' +
        '<div class="ban-head"><strong>设备 ' + esc(item.deviceHash || '—') + '…</strong>' +
          '<span class="chip ' + (item.active ? 'danger-chip' : 'brand') + '">' + (item.active ? '封禁中' : '已解除') + '</span>' +
          (item.appealStatus === 'pending' ? '<span class="chip gold">解除申请待处理</span>' : '') +
          (item.appealStatus === 'rejected' ? '<span class="chip danger-chip">申请被驳回</span>' : '') +
          (item.appealStatus === 'accepted' ? '<span class="chip brand">申请已通过</span>' : '') +
        '</div>' +
        '<div class="ban-meta"><span>原因：' + esc(item.reason || '未填写') + '</span><span>版本：' + esc(item.appVersion || '未知') + '</span>' +
          '<span>IP：' + esc(item.ip || '未知') + '</span><span>封禁至：' + esc(fmtTime(item.bannedUntil)) + '</span></div>' +
        (appeal ? '<div class="ban-appeal"><div><b>申请联系方式</b> ' + esc(item.appealContact || '未填写') + '</div>' +
          '<div><b>解除说明</b> ' + esc(item.appealNote || '未填写') + '</div>' +
          '<div><b>提交时间</b> ' + esc(fmtTime(item.appealAt)) + '</div></div>' : '') +
        '<div class="ban-actions">' +
          (item.active ? '<button class="primary-btn sm" type="button" data-action="ban-release" data-id="' + esc(item.id) + '">解除封禁</button>' +
            (item.appealStatus === 'pending' ? '<button class="ghost-btn sm" type="button" data-action="ban-reject" data-id="' + esc(item.id) + '">驳回申请</button>' : '') : '') +
          (item.releaseNote ? '<span class="panel-sub">处理备注：' + esc(item.releaseNote) + '</span>' : '') +
        '</div></article>';
    }).join('') + '</div>';
  }

  function showBans() {
    view = 'bans';
    setNavActive();
    currentUserId = null;
    currentUser = null;
    currentData = null;
    banState = { status: 'active', items: [], counts: {}, seq: banState.seq + 1 };
    $('#main').innerHTML = '<section class="page-head"><div><h1>服务器黑名单</h1>' +
      '<p>安装包被篡改、签名错误或版本异常的设备会自动加入服务器黑名单；普通校验失败按 24 小时处理，篡改类封禁 30 天。用户可在 App 拦截页提交解除申请。</p></div>' +
      '<button class="ghost-btn sm" type="button" data-action="refresh-bans">刷新</button></section>' +
      '<section class="panel"><div class="role-tabs" id="banTabs">' + banTabsHtml() + '</div><div id="bansArea"><div class="loading-card">正在加载封禁记录…</div></div></section>';
    try { window.scrollTo(0, 0); } catch (err) { /* ignore */ }
    loadBans();
  }

  function loadBans() {
    var seq = ++banState.seq;
    return api('GET', '/api/admin/app-bans?status=' + encodeURIComponent(banState.status)).then(function (res) {
      if (seq !== banState.seq || view !== 'bans') return;
      banState.items = Array.isArray(res.items) ? res.items : [];
      banState.counts = res.counts || {};
      var tabs = $('#banTabs'); if (tabs) tabs.innerHTML = banTabsHtml();
      var area = $('#bansArea'); if (area) area.innerHTML = bansAreaHtml();
    }).catch(function (err) {
      if (!auth.token || seq !== banState.seq || view !== 'bans') return;
      var area = $('#bansArea');
      if (area) area.innerHTML = '<div class="error-card">' + esc(errorText(err)) + '</div>';
    });
  }

  function openBanActionModal(item, action) {
    var releasing = action === 'release';
    openModal({
      title: releasing ? '解除设备封禁' : '驳回解除申请',
      bodyHtml: '<p>' + (releasing ? '解除后该设备可以重新尝试验证并进入 App。' : '驳回后设备仍保持封禁，用户可补充说明重新提交。') + '</p>' +
        '<p class="panel-sub">设备：' + esc(item.deviceHash) + '… · 原因：' + esc(item.reason || '未填写') + '</p>' +
        '<label class="field-block compact"><span class="field-label">处理备注（选填）</span>' +
        '<input class="field-input" id="banActionNote" type="text" maxlength="300" placeholder="' + (releasing ? '例如：已核实为官方包' : '例如：仍有篡改迹象') + '"></label>',
      confirmLabel: releasing ? '解除封禁' : '驳回申请',
      danger: !releasing,
      onConfirm: function () {
        var note = String(($('#banActionNote') || {}).value || '').trim();
        setModalBusy(true);
        api('POST', '/api/admin/app-bans/' + encodeURIComponent(String(item.id)) + '/action', {
          action: action, note: note
        }).then(function () {
          closeModal(true);
          toast(releasing ? '设备封禁已解除' : '解除申请已驳回');
          loadBans();
        }).catch(function (err) {
          if (!auth.token) return;
          setModalBusy(false);
          setError($('#modalError'), errorText(err));
        });
      }
    });
  }

  /* ---------- 客服 ---------- */
  function supportTabsHtml() {
    if (auth.role === 'merchant') {
      return '<button type="button" class="view-tab active" data-action="support-tab" data-tab="threads">会话</button>';
    }
    var tabs = [['threads', '会话'], ['keywords', '关键词回复'], ['contacts', '人工客服'], ['settings', 'AI 设置']];
    return tabs.map(function (tab) {
      return '<button type="button" class="view-tab' + (supportAdminState.tab === tab[0] ? ' active' : '') + '" data-action="support-tab" data-tab="' + tab[0] + '">' + tab[1] + '</button>';
    }).join('');
  }

  function supportMsgHtml(message) {
    var role = message.role || 'ai';
    var who = ({ user: '用户', admin: '管理员', merchant: '商家', ai: 'AI 客服', system: '系统' })[role] || role;
    return '<div class="support-msg ' + esc(role) + '"><div class="support-msg-head">' + esc(who) +
      '<time>' + esc(shortTime(message.createdAt)) + '</time></div><p>' + esc(message.content || '') + '</p></div>';
  }

  function shortTime(iso) {
    if (!iso) return '';
    var text = fmtTime(iso);
    return text.length > 16 ? text.slice(5, 16) : text;
  }

  function supportThreadListHtml() {
    var items = supportAdminState.items || [];
    if (!items.length) return '<div class="empty-card">' + (supportAdminState.status === 'active' ? '当前没有进行中的客服会话。' : '这个状态没有会话。') + '</div>';
    return '<div class="support-thread-list">' + items.map(function (item) {
      var who = item.user
        ? ('用户ID ' + esc(item.user.publicId || item.user.id || ''))
        : ('游客ID ' + esc(item.guestPublicId || item.clientHash || ''));
      return '<button type="button" class="support-thread-item" data-action="support-open-thread" data-id="' + esc(item.id) + '">' +
        '<div class="support-thread-top"><strong>' + who + '</strong><span class="chip support-chip-' + esc(item.status) + '">' + esc(item.statusLabel || item.status) + '</span></div>' +
        '<p>' + esc(item.lastMessage && item.lastMessage.content ? item.lastMessage.content : '还没有消息') + '</p>' +
        '<time>' + esc(shortTime(item.updatedAt)) + '</time></button>';
    }).join('') + '</div>';
  }

  function supportThreadDetailHtml() {
    var thread = supportAdminState.current;
    if (!thread) return '<div class="loading-card">正在加载会话…</div>';
    var messages = thread.messages || [];
    var user = thread.user
      ? ('用户ID ' + esc(thread.user.publicId || thread.user.id || ''))
      : ('游客ID ' + esc(thread.guestPublicId || thread.clientHash || ''));
    return '<div class="support-detail-head"><button type="button" class="ghost-btn sm" data-action="support-back">← 会话列表</button>' +
      '<strong>' + user + '</strong><span class="chip support-chip-' + esc(thread.status) + '">' + esc(thread.statusLabel || thread.status) + '</span>' +
      '<button type="button" class="ghost-btn sm" data-action="support-close-thread" data-id="' + esc(thread.id) + '">关闭会话</button>' +
      '</div>' +
      '<div class="support-chat" id="supportChat">' + (messages.length ? messages.map(supportMsgHtml).join('') : '<div class="empty-card">还没有消息。</div>') + '</div>' +
      '<div class="support-compose"><textarea class="field-textarea compact" id="supportReply" rows="2" maxlength="2000" placeholder="回复用户，发送后状态变为人工处理中">' + esc(supportAdminState.replyDraft || '') + '</textarea>' +
        '<button class="primary-btn sm-btn" type="button" data-action="support-reply"' + (supportAdminState.replyBusy ? ' disabled' : '') + '>' +
        (supportAdminState.replyBusy ? '正在发送…' : '发送回复') + '</button></div>';
  }

  function supportContactsHtml() {
    var settings = supportAdminState.settings || {};
    var contact = settings.contact;
    if (!contact) return '<div class="loading-card">正在加载人工客服设置…</div>';
    var humanOnline = settings.humanOnline !== false;
    return '<div class="support-settings">' +
      '<div class="support-online-row">' +
        '<div><strong>人工客服状态</strong>' +
          '<p class="panel-sub">下线后，用户点击“转人工客服”会看到 AI 客服 / 提交反馈二选一；不影响 AI 自动回复。</p></div>' +
        '<div class="support-online-actions">' +
          '<button class="' + (humanOnline ? 'primary-btn' : 'ghost-btn') + ' sm-btn" type="button" data-action="support-human-online" data-online="1">上线</button>' +
          '<button class="' + (humanOnline ? 'ghost-btn' : 'primary-btn') + ' sm-btn" type="button" data-action="support-human-online" data-online="0">下班</button>' +
        '</div>' +
      '</div>' +
      '<div class="panel-head"><h2>人工客服联系方式</h2>' +
        '<span class="chip ' + (humanOnline ? 'brand' : 'muted') + '">' + (humanOnline ? '人工客服已上线' : '人工客服已下班') + '</span></div>' +
      '<p class="panel-sub">人工客服已统一，不再区分二级处理；所有管理员都能回复人工会话。内置企业微信二维码会随联系方式一起展示。</p>' +
      '<div class="support-contact-admin-grid">' +
        '<div class="support-contact-admin-preview">' +
          '<img src="/support-contact-qr.png?v=1.09.0" alt="内置企业微信二维码">' +
          '<span class="field-hint">内置企业微信二维码</span>' +
        '</div>' +
        '<div class="support-contact-admin-fields">' +
          '<label class="field-block compact"><span class="field-label">人工客服联系方式</span>' +
            '<textarea class="field-textarea compact" id="supportExpediteContact" rows="3" maxlength="300" placeholder="用户端人工客服卡片展示的联系方式">' + esc(contact.humanContact || contact.expedite || '') + '</textarea></label>' +
        '</div>' +
      '</div>' +
      '<button class="primary-btn sm-btn" type="button" data-action="support-save-contacts">保存联系方式</button>' +
    '</div>';
  }

  function supportAreaHtml() {
    if (supportAdminState.tab === 'contacts') return supportContactsHtml();
    if (supportAdminState.tab === 'keywords') {
      var editing = supportAdminState.keywordEditingId;
      var draft = supportAdminState.keywordDraft || { keyword: '', reply: '', active: true };
      var keywords = supportAdminState.keywords || [];
      return '<div class="support-keyword-form panel-subpanel"><div class="panel-head"><h2>' + (editing ? '编辑关键词回复' : '添加关键词回复') + '</h2></div>' +
        '<label class="field-block compact"><span class="field-label">关键词（用户消息包含该词即匹配）</span>' +
          '<input class="field-input" id="supportKeywordInput" type="text" maxlength="40" value="' + esc(draft.keyword || '') + '" placeholder="例如：发货时间"></label>' +
        '<label class="field-block compact"><span class="field-label">回复内容</span>' +
          '<textarea class="field-textarea compact" id="supportKeywordReply" rows="3" maxlength="1000" placeholder="管理员预设的回复">' + esc(draft.reply || '') + '</textarea></label>' +
        '<label class="check-line"><input id="supportKeywordActive" type="checkbox"' + (draft.active !== false ? ' checked' : '') + '><span>启用</span></label>' +
        '<div class="support-keyword-actions"><button class="primary-btn sm-btn" type="button" data-action="support-keyword-save">' + (editing ? '保存修改' : '添加') + '</button>' +
        (editing ? '<button class="ghost-btn sm" type="button" data-action="support-keyword-new">取消编辑</button>' : '') + '</div></div>' +
        '<div class="support-keyword-list">' + (keywords.length ? keywords.map(function (item) {
          return '<article class="support-keyword-item"><div><strong>' + esc(item.keyword) + '</strong>' +
            (item.active ? '' : '<span class="chip muted">停用</span>') +
            '<p>' + esc(item.reply) + '</p></div><div class="product-actions">' +
            '<button class="ghost-btn sm" type="button" data-action="support-keyword-edit" data-id="' + esc(item.id) + '">编辑</button>' +
            '<button class="ghost-btn sm danger-text" type="button" data-action="support-keyword-delete" data-id="' + esc(item.id) + '">删除</button></div></article>';
        }).join('') : '<div class="empty-card">还没有关键词回复。AI 未配置或关闭时，关键词回复也可用。</div>') + '</div>';
    }
    if (supportAdminState.tab === 'settings') {
      var settings = supportAdminState.settings || {};
      return '<div class="support-settings"><div class="panel-head"><h2>AI 客服设置</h2>' +
        '<span class="chip ' + (settings.aiConfigured ? 'brand' : 'danger-chip') + '">' + (settings.aiConfigured ? '服务端已配置 AI' : '服务端未配置 AI') + '</span></div>' +
        '<p class="panel-sub">DeepSeek API Key 只保存在服务器的受限文件中，不会返回管理端、不会出现在日志或页面。未配置或关闭时，用户可点击「转人工客服」。</p>' +
        '<label class="check-line"><input id="supportAiEnabled" type="checkbox"' + (settings.aiEnabled !== false ? ' checked' : '') + '><span>启用 AI 客服</span></label>' +
        '<p class="panel-sub">人工请求进入统一人工客服队列，所有管理员都可以回复；不再单独区分二级处理。</p>' +
        '<button class="primary-btn sm-btn" type="button" data-action="support-save-settings">保存 AI 开关</button></div>';
    }
    if (supportAdminState.currentId) return supportThreadDetailHtml();
    var counts = supportAdminState.counts || {};
    var statusTabs = [['active', '全部进行中'], ['waiting', '等待人工'], ['human', '人工处理中'], ['closed', '已关闭']];
    return '<div class="role-tabs support-status-tabs">' + statusTabs.map(function (tab) {
      return '<button type="button" class="view-tab' + (supportAdminState.status === tab[0] ? ' active' : '') + '" data-action="support-status" data-status="' + tab[0] + '">' +
        tab[1] + (counts[tab[0]] ? ' <span>' + esc(counts[tab[0]]) + '</span>' : '') + '</button>';
    }).join('') + '</div>' +
      '<div id="supportThreadList">' + supportThreadListHtml() + '</div>';
  }

  function showSupport() {
    view = 'support';
    setNavActive();
    currentUserId = null;
    currentUser = null;
    currentData = null;
    supportAdminState.tab = 'threads';
    supportAdminState.currentId = null;
    supportAdminState.current = null;
    supportAdminState.items = [];
    supportAdminState.counts = {};
    var merchant = auth.role === 'merchant';
    $('#main').innerHTML = '<section class="page-head"><div><h1>' + (merchant ? '店铺客服' : '客服') + '</h1>' +
      '<p>' + (merchant
        ? '这里是本店铺独立客服，用户来自本店商品的订单咨询；只显示本店会话。'
        : 'AI 客服先接待；用户请求人工后在这里回复。人工客服已统一为一个队列，所有管理员都能处理。') + '</p></div>' +
      '<button class="ghost-btn sm" type="button" data-action="support-refresh">刷新</button></section>' +
      '<section class="panel"><div class="role-tabs" id="supportTabs">' + supportTabsHtml() + '</div>' +
      '<div id="supportArea"><div class="loading-card">正在加载客服数据…</div></div></section>';
    try { window.scrollTo(0, 0); } catch (err) { /* ignore */ }
    loadSupportThreads();
  }

  function renderSupportArea() {
    if (view !== 'support') return;
    var tabs = $('#supportTabs'); if (tabs) tabs.innerHTML = supportTabsHtml();
    var area = $('#supportArea');
    if (area) {
      area.innerHTML = supportAreaHtml();
      var chat = $('#supportChat');
      if (chat) chat.scrollTop = chat.scrollHeight;
    }
  }

  function loadSupportThreads(quiet) {
    var status = supportAdminState.status || 'active';
    return api('GET', '/api/admin/support/threads?status=' + encodeURIComponent(status)).then(function (res) {
      if (view !== 'support' || supportAdminState.tab !== 'threads') return;
      supportAdminState.items = Array.isArray(res.items) ? res.items : [];
      supportAdminState.counts = res.counts || {};
      if (!supportAdminState.currentId && !quiet) renderSupportArea();
    }).catch(function (err) {
      if (!auth.token) return;
      if (!quiet) {
        var area = $('#supportArea');
        if (area) area.innerHTML = '<div class="error-card">' + esc(errorText(err)) + '</div>';
      }
    });
  }

  function loadSupportThreadDetail(id, quiet) {
    var seq = ++supportAdminState.threadSeq;
    return api('GET', '/api/admin/support/threads/' + encodeURIComponent(String(id))).then(function (res) {
      if (seq !== supportAdminState.threadSeq || view !== 'support' || String(supportAdminState.currentId) !== String(id)) return;
      supportAdminState.current = res;
      if (!quiet) {
        supportAdminState.replyDraft = '';
        supportAdminState.replyBusy = false;
        renderSupportArea();
      } else {
        var replyEl = $('#supportReply');
        if (replyEl && (document.activeElement === replyEl || String(replyEl.value || '').length > 0)) return;
        renderSupportArea();
      }
    }).catch(function (err) {
      if (!auth.token || quiet) return;
      var area = $('#supportArea');
      if (area) area.innerHTML = '<div class="error-card">' + esc(errorText(err)) + '</div>';
    });
  }

  function openSupportThread(id) {
    supportAdminState.currentId = id;
    supportAdminState.current = null;
    supportAdminState.replyDraft = '';
    renderSupportArea();
    loadSupportThreadDetail(id, false);
  }

  function backSupportThreads() {
    supportAdminState.currentId = null;
    supportAdminState.current = null;
    supportAdminState.replyDraft = '';
    supportAdminState.replyBusy = false;
    renderSupportArea();
    loadSupportThreads();
  }

  function sendSupportReply() {
    if (supportAdminState.replyBusy || !supportAdminState.currentId) return;
    var input = $('#supportReply');
    var content = String(input ? input.value : '').trim();
    if (!content) { toast('请填写回复内容'); return; }
    if (content.length > 2000) { toast('回复最多 2000 个字'); return; }
    supportAdminState.replyBusy = true;
    supportAdminState.replyDraft = content;
    renderSupportArea();
    api('POST', '/api/admin/support/threads/' + encodeURIComponent(String(supportAdminState.currentId)) + '/reply', {
      content: content
    }).then(function () {
      supportAdminState.replyBusy = false;
      supportAdminState.replyDraft = '';
      toast('已发送');
      loadSupportThreadDetail(supportAdminState.currentId, false);
      loadSupportThreads(true);
    }).catch(function (err) {
      supportAdminState.replyBusy = false;
      toast(errorText(err));
      renderSupportArea();
    });
  }

  function closeSupportThread(id) {
    openModal({
      title: '关闭会话',
      bodyHtml: '<p>确定关闭这个客服会话吗？用户再次发送消息会重新打开 AI 接待。</p>',
      confirmLabel: '关闭会话',
      danger: true,
      onConfirm: function () {
        setModalBusy(true);
        api('POST', '/api/admin/support/threads/' + encodeURIComponent(String(id)) + '/close', {}).then(function () {
          closeModal(true);
          toast('会话已关闭');
          loadSupportThreadDetail(id, false);
          loadSupportThreads(true);
        }).catch(function (err) {
          if (!auth.token) return;
          setModalBusy(false);
          setError($('#modalError'), errorText(err));
        });
      }
    });
  }

  function loadSupportKeywords() {
    api('GET', '/api/admin/support/keywords').then(function (res) {
      if (view !== 'support' || supportAdminState.tab !== 'keywords') return;
      supportAdminState.keywords = Array.isArray(res.items) ? res.items : [];
      renderSupportArea();
    }).catch(function (err) {
      if (!auth.token) return;
      supportAdminState.keywords = [];
      renderSupportArea();
      toast(errorText(err));
    });
  }

  function editSupportKeyword(id) {
    var text = String(id || '');
    var found = null;
    for (var i = 0; i < (supportAdminState.keywords || []).length; i += 1) {
      if (String(supportAdminState.keywords[i].id) === text) { found = supportAdminState.keywords[i]; break; }
    }
    if (!found) return;
    supportAdminState.keywordEditingId = found.id;
    supportAdminState.keywordDraft = { keyword: found.keyword, reply: found.reply, active: found.active !== false };
    renderSupportArea();
    try { window.scrollTo(0, 0); } catch (err) { /* ignore */ }
  }

  function saveSupportKeyword() {
    var keyword = String(($('#supportKeywordInput') || {}).value || '').trim();
    var reply = String(($('#supportKeywordReply') || {}).value || '').trim();
    var active = !!($('#supportKeywordActive') && $('#supportKeywordActive').checked);
    if (!keyword) { toast('请填写关键词'); return; }
    if (!reply) { toast('请填写回复内容'); return; }
    api('POST', '/api/admin/support/keywords', {
      id: supportAdminState.keywordEditingId || 0,
      keyword: keyword, reply: reply, active: active
    }).then(function () {
      supportAdminState.keywordEditingId = null;
      supportAdminState.keywordDraft = null;
      toast('关键词回复已保存');
      loadSupportKeywords();
    }).catch(function (err) { toast(errorText(err)); });
  }

  function deleteSupportKeyword(id) {
    openModal({
      title: '删除关键词回复',
      bodyHtml: '<p>确定删除这条关键词回复吗？</p>',
      confirmLabel: '删除',
      danger: true,
      onConfirm: function () {
        setModalBusy(true);
        api('DELETE', '/api/admin/support/keywords/' + encodeURIComponent(String(id))).then(function () {
          closeModal(true);
          toast('关键词回复已删除');
          if (String(supportAdminState.keywordEditingId) === String(id)) {
            supportAdminState.keywordEditingId = null;
            supportAdminState.keywordDraft = null;
          }
          loadSupportKeywords();
        }).catch(function (err) {
          if (!auth.token) return;
          setModalBusy(false);
          setError($('#modalError'), errorText(err));
        });
      }
    });
  }

  function loadSupportSettings() {
    api('GET', '/api/admin/support/settings').then(function (res) {
      if (view !== 'support' ||
          (supportAdminState.tab !== 'settings' && supportAdminState.tab !== 'contacts')) return;
      supportAdminState.settings = res || {};
      renderSupportArea();
    }).catch(function (err) {
      if (!auth.token) return;
      toast(errorText(err));
    });
  }

  function saveSupportSettings() {
    var enabled = !!($('#supportAiEnabled') && $('#supportAiEnabled').checked);
    api('POST', '/api/admin/support/settings', { aiEnabled: enabled }).then(function (res) {
      supportAdminState.settings = res || {};
      toast('AI 客服开关已保存');
      renderSupportArea();
    }).catch(function (err) { toast(errorText(err)); });
  }

  function saveSupportContacts() {
    var expedite = String(($('#supportExpediteContact') || {}).value || '').trim();
    if (!expedite) { toast('请填写人工客服联系方式'); return; }
    if (expedite.length > 300) { toast('人工客服联系方式最多 300 个字'); return; }
    api('POST', '/api/admin/support/settings', {
      expediteContact: expedite
    }).then(function (res) {
      supportAdminState.settings = res || {};
      toast('人工客服联系方式已保存');
      renderSupportArea();
    }).catch(function (err) { toast(errorText(err)); });
  }


  function setSupportHumanOnline(online) {
    api('POST', '/api/admin/support/settings', { humanOnline: !!online }).then(function (res) {
      supportAdminState.settings = res || {};
      toast(online ? '平台人工客服已上线' : '平台人工客服已下班');
      renderSupportArea();
    }).catch(function (err) { toast(errorText(err)); });
  }

  function supportRefresh() {
    if (supportAdminState.tab === 'threads') {
      if (supportAdminState.currentId) loadSupportThreadDetail(supportAdminState.currentId, false);
      else loadSupportThreads();
    } else if (supportAdminState.tab === 'keywords') {
      loadSupportKeywords();
    } else {
      loadSupportSettings();
    }
  }

  function switchSupportTab(tab) {
    if (auth.role === 'merchant') tab = 'threads';
    supportAdminState.tab = tab === 'keywords' ? 'keywords' :
      (tab === 'contacts' ? 'contacts' : (tab === 'settings' ? 'settings' : 'threads'));
    supportAdminState.currentId = null;
    supportAdminState.current = null;
    if (supportAdminState.tab === 'threads') {
      loadSupportThreads();
    } else if (supportAdminState.tab === 'keywords') {
      supportAdminState.keywordEditingId = null;
      supportAdminState.keywordDraft = null;
      loadSupportKeywords();
    } else {
      loadSupportSettings();
    }
    renderSupportArea();
  }

  function pollSupport() {
    if (!auth.token || view !== 'support' || document.hidden) return;
    if (supportAdminState.tab !== 'threads') return;
    loadSupportThreads(true);
    if (supportAdminState.currentId) loadSupportThreadDetail(supportAdminState.currentId, true);
  }

  /* ---------- 账号详情 ---------- */
  function recordTitle(record) {
    var service = typeof record.service === 'string' ? record.service.trim() : '';
    var rank = typeof record.rank === 'string' ? record.rank.trim() : '';
    var title = typeof record.title === 'string' ? record.title.trim() : '';
    if (service && rank) return service + ' · ' + rank;
    if (service) return service;
    if (rank) return rank;
    if (title) return title;
    return '未命名订单';
  }

  function sortedRecords(records) {
    return records.slice().sort(function (a, b) {
      var da = String(a && a.date || '');
      var db = String(b && b.date || '');
      if (da < db) return 1;
      if (da > db) return -1;
      return (Number(b && b.createdAt) || 0) - (Number(a && a.createdAt) || 0);
    });
  }

  function recordCardHtml(record, userMap) {
    var amount = Math.max(0, Number(record.amountCents) || 0);
    var fee = Math.max(0, Number(record.feeCents) || 0);
    var coupon = Math.max(0, Number(record.couponDeductionCents) || 0);
    var label = recordTitle(record);
    var title = typeof record.title === 'string' ? record.title.trim() : '';
    var voided = !!record.voided;
    var tags = [];
    tags.push('<span class="tag neutral">' + esc(dateLabelOf(record.date)) + '</span>');
    if (title && title !== label) tags.push('<span class="chip">' + esc(title) + '</span>');
    var member = userMap[String(record.userId || '')];
    if (member || record.userId) tags.push('<span class="chip">接单人 ' + esc(member || record.userId) + '</span>');
    if (record.channel || record.channelType) {
      tags.push('<span class="chip">' + esc([record.channel || '未标注', record.channelType || ''].filter(Boolean).join(' · ')) + '</span>');
    }
    if (record.qty) tags.push('<span class="chip">' + esc(record.qty + (record.unit ? ' ' + record.unit : '')) + '</span>');
    if (voided) tags.push('<span class="tag danger">已作废</span>');
    var moneyBits = ['<span>订单 ' + esc(money(amount)) + '</span>'];
    if (fee > 0 || coupon > 0) moneyBits.push('<span>手续费 −' + esc(money(fee)) + '</span>');
    if (coupon > 0) {
      moneyBits.push('<span>券' + (record.couponName ? '「' + esc(record.couponName) + '」' : '') + ' −' + esc(money(coupon)) + '</span>');
    }
    if (record.note) moneyBits.push('<span>备注：' + esc(record.note) + '</span>');
    return '<article class="record-card' + (voided ? ' voided' : '') + '">' +
      '<div class="record-head">' +
        '<h3 class="record-title">' + esc(label) + '</h3>' +
        '<span class="record-net">' + esc(money(recordNet(record))) + '</span>' +
      '</div>' +
      '<div class="record-tags">' + tags.join('') + '</div>' +
      '<div class="record-money">' + moneyBits.join('') + '</div>' +
    '</article>';
  }

  function detailHtml() {
    var user = currentUser;
    var data = currentData || {};
    if (!user) return '<div class="empty-card">账号不存在。</div>';
    var profile = data.profile && typeof data.profile === 'object' ? data.profile : {};
    var avatarUrl = safeAvatar(profile.avatar);
    var displayName = user.nickname || profile.nickname || user.username || '未命名';
    var avatar = avatarUrl
      ? '<span class="profile-avatar-lg"><img src="' + esc(avatarUrl) + '" alt="头像"></span>'
      : '<span class="profile-avatar-lg">' + esc(initialOf(displayName)) + '</span>';
    var isSelf = usersState.viewer && String(usersState.viewer.id) === String(user.id);
    var badgeTag = badgeHtml(user);
    var dlId = user.dlId || profile.dlId || '';
    var wechatId = user.wechatId || profile.wechatId || '';
    var boundEmails = Array.isArray(user.emails) && user.emails.length
      ? user.emails
      : (Array.isArray(profile.emails) ? profile.emails : []);
    var chips = [];
    chips.push(formalChip(user));
    if (user.vipUntil) chips.push(vipChip(user));
    if (user.isBanned) chips.push(banChip(user));
    if (user.isBanned && user.banReason) chips.push('<span class="chip danger-chip">理由：' + esc(user.banReason) + '</span>');
    chips.push(dlId ? '<span class="chip brand">代练通 ID：' + esc(dlId) + '</span>' : '<span class="chip gold">代练通 ID 未绑定</span>');
    chips.push(wechatId ? '<span class="chip brand">微信号：' + esc(wechatId) + '</span>' : '<span class="chip gold">微信号未绑定</span>');
    chips.push(boundEmails.length
      ? '<span class="chip">渠道邮箱：' + esc(boundEmails[0]) + (boundEmails.length > 1 ? ' 等 ' + boundEmails.length + ' 个' : '') + '</span>'
      : '<span class="chip gold">渠道邮箱未绑定</span>');
    if (user.hasAvatar) chips.push('<span class="chip gold">已设置头像</span>');
    chips.push('<span class="chip">数据版本 ' + esc(user.version) + '</span>');
    var records = Array.isArray(data.records) ? data.records : [];
    var coupons = Array.isArray(data.coupons) ? data.coupons : [];
    var prices = Array.isArray(data.prices) ? data.prices : [];
    var members = Array.isArray(data.users) ? data.users : [];
    var userMap = {};
    members.forEach(function (member) {
      if (member && member.id) userMap[String(member.id)] = String(member.name || member.id);
    });
    var sorted = sortedRecords(records);
    var shown = sorted.slice(0, 200);
    var usage = {};
    records.forEach(function (record) {
      if (record && !record.voided && record.couponId && (Number(record.couponDeductionCents) || 0) > 0) {
        usage[record.couponId] = (usage[record.couponId] || 0) + 1;
      }
    });

    var actions = '';
    if (isSelf) {
      actions += '<span class="chip gold">这是当前登录的管理员账号，请在右上角修改密码</span>';
    } else {
      actions += '<button class="primary-btn sm" type="button" data-action="open-reset">重置密码</button>';
      actions += '<button class="ghost-btn sm" type="button" data-action="send-welfare-to-user">发送福利</button>';
    }
    if (user.role !== 'admin') {
      if (user.isBanned) {
        actions += '<button class="ghost-btn sm" type="button" data-action="unban-user">解除封禁</button>';
      } else {
        actions += '<button class="danger-btn sm" type="button" data-action="ban-user">封禁账号</button>';
      }
      actions += '<button class="danger-btn sm" type="button" data-action="delete-user">删除账号</button>';
    }

    var html = '<div class="detail-top">' +
      '<button class="ghost-btn sm" type="button" data-action="back-dashboard">← 返回账号列表</button>' +
      '<button class="ghost-btn sm" type="button" data-action="refresh-detail">刷新</button>' +
    '</div>' +
    '<section class="profile-summary">' +
      avatar +
      '<div class="profile-main">' +
        '<h1>' + esc(displayName) + badgeTag + '</h1>' +
        '<p class="profile-handle">@' + esc(user.username) + ' · 账号 ID ' + esc(user.id) + '</p>' +
        (profile.bio ? '<p class="profile-bio">' + esc(profile.bio) + '</p>' : '<p class="profile-bio">' + (profile.nickname ? '' : '还没有设置昵称和签名') + '</p>') +
        '<div class="chip-row profile-chips">' + chips.join('') + '</div>' +
      '</div>' +
    '</section>' +
    '<div class="metric-grid">' +
      '<div class="metric good"><span>净收入</span><strong>' + esc(money(user.netCents)) + '</strong></div>' +
      '<div class="metric"><span>有效记录</span><strong>' + esc(user.recordCount) + ' 笔</strong></div>' +
      '<div class="metric"><span>订单收入</span><strong>' + esc(money(user.amountCents)) + '</strong></div>' +
      '<div class="metric"><span>作废记录</span><strong>' + esc(user.voidedCount) + ' 条</strong></div>' +
      '<div class="metric"><span>手续费</span><strong>' + esc(money(user.feeCents)) + '</strong></div>' +
      '<div class="metric"><span>券抵扣</span><strong>' + esc(money(user.couponDeductionCents)) + '</strong></div>' +
      '<div class="metric"><span>优惠券</span><strong>' + esc(user.couponCount) + ' 张</strong></div>' +
      '<div class="metric"><span>市场价参考</span><strong>' + esc(user.priceCount) + ' 条</strong></div>' +
      '<div class="metric"><span>累计使用时长</span><strong>' + esc(formatDuration(user.usageSeconds)) + '</strong></div>' +
    '</div>' +
    '<div class="detail-actions">' + actions + '</div>' +
    '<section class="section-card">' +
      '<div class="section-head"><h2>账单记录（' + sorted.length + '）</h2>' +
        (sorted.length > 200 ? '<span class="panel-sub">只显示最近 200 条</span>' : '') +
      '</div>' +
      (shown.length
        ? '<div class="record-list">' + shown.map(function (record) { return recordCardHtml(record, userMap); }).join('') + '</div>'
        : '<div class="section-empty">这个账号还没有云端账单记录。</div>') +
    '</section>' +
    '<section class="section-card">' +
      '<div class="section-head"><h2>优惠券（' + coupons.length + '）</h2></div>' +
      (coupons.length
        ? '<div class="coupon-list">' + coupons.map(function (coupon) {
            var used = usage[coupon.id] || 0;
            return '<div class="coupon-row">' +
              '<span class="coupon-face">券 ' + esc(money(coupon.amountCents)) + '</span>' +
              '<span>' + esc(coupon.name || '未命名优惠券') + '</span>' +
              '<span class="coupon-meta">' + (used > 0 ? '用过 ' + used + ' 次' : '未使用') + '</span>' +
            '</div>';
          }).join('') + '</div>'
        : '<div class="section-empty">没有优惠券。</div>') +
    '</section>' +
    '<section class="section-card">' +
      '<div class="section-head"><h2>接单人（' + members.length + '）</h2></div>' +
      (members.length
        ? '<div class="chip-row">' + members.map(function (member) {
            return '<span class="chip">' + esc(member.name || member.id) + '</span>';
          }).join('') + '</div>'
        : '<div class="section-empty">还没有设置接单人。</div>') +
      '<div class="info-rows" style="margin-top:12px">' +
        '<div class="info-row"><span>昵称</span><strong>' + esc(profile.nickname || '—') + '</strong></div>' +
        '<div class="info-row"><span>认证身份</span><strong>' + esc(user.badgeLabel || (user.role === 'admin' ? '管理员' : '普通用户')) + '</strong></div>' +
        '<div class="info-row"><span>账号类型</span><strong>' + esc(user.isFormal ? '正式用户（已绑定邮箱）' : '游客未绑定（未绑定邮箱）') + '</strong></div>' +
        '<div class="info-row"><span>VIP</span><strong>' + esc(user.vipUntil ? ((user.vipActive ? '生效中，至 ' : '已到期，止于 ') + fmtTime(user.vipUntil)) : '未开通') + '</strong></div>' +
        (user.isBanned ? '<div class="info-row"><span>封禁</span><strong>至 ' + esc(fmtTime(user.bannedUntil)) + ' · ' + esc(user.banReason || '未填写理由') + '</strong></div>' : '') +
        '<div class="info-row"><span>代练通 ID</span><strong>' + esc(dlId || '未绑定') + '</strong></div>' +
        '<div class="info-row"><span>微信号</span><strong>' + esc(wechatId || '未绑定') + '</strong></div>' +
        '<div class="info-row"><span>渠道邮箱</span><strong>' + esc(boundEmails.length ? boundEmails.join('、') : '未绑定') + '</strong></div>' +
        '<div class="info-row"><span>注册时间</span><strong>' + esc(fmtTime(user.createdAt)) + '</strong></div>' +
        '<div class="info-row"><span>最近活跃</span><strong>' + esc(user.lastActiveAt ? fmtTime(user.lastActiveAt) : '暂无记录') + '</strong></div>' +
        '<div class="info-row"><span>最近更新</span><strong>' + esc(fmtTime(user.updatedAt)) + '</strong></div>' +
      '</div>' +
    '</section>' +
    '<section class="section-card">' +
      '<div class="section-head"><h2>市场价参考（' + prices.length + '）</h2></div>' +
      (prices.length
        ? '<details class="market-details"><summary>展开查看 ' + prices.length + ' 条区间</summary><div class="price-list">' +
            prices.map(function (price) {
              var label = [price.service, price.rank].filter(Boolean).join(' · ') || '未命名项目';
              var unit = price.unit ? ' /' + price.unit : '';
              return '<div class="price-row"><span class="price-name">' + esc(label) + '</span>' +
                '<span class="price-range">' + esc(money(price.minCents) + '–' + money(price.maxCents) + unit) + '</span></div>';
            }).join('') + '</div></details>'
        : '<div class="section-empty">没有自定义市场价。</div>') +
    '</section>';
    return html;
  }

  function renderDetail() {
    var main = $('#main');
    if (!main || view !== 'detail') return;
    main.innerHTML = detailHtml();
    try { window.scrollTo(0, 0); } catch (err) { /* ignore */ }
  }

  function openUser(id) {
    view = 'detail';
    setNavActive();
    currentUserId = id;
    currentUser = null;
    currentData = null;
    var seq = ++detailSeq;
    $('#main').innerHTML = '<div class="detail-top">' +
      '<button class="ghost-btn sm" type="button" data-action="back-dashboard">← 返回账号列表</button>' +
      '<button class="ghost-btn sm" type="button" data-action="refresh-detail">刷新</button>' +
      '</div><div class="loading-card">正在加载账号详情…</div>';
    try { window.scrollTo(0, 0); } catch (err) { /* ignore */ }
    api('GET', '/api/admin/users/' + encodeURIComponent(String(id))).then(function (data) {
      if (seq !== detailSeq || view !== 'detail' || String(currentUserId) !== String(id)) return;
      currentUser = data.user || null;
      currentData = data.data || {};
      if (!currentUser) {
        $('#main').innerHTML = '<div class="detail-top"><button class="ghost-btn sm" type="button" data-action="back-dashboard">← 返回账号列表</button></div>' +
          '<div class="error-card">没有找到这个账号。</div>';
        return;
      }
      renderDetail();
    }).catch(function (err) {
      if (!auth.token) return;
      if (seq !== detailSeq || view !== 'detail' || String(currentUserId) !== String(id)) return;
      $('#main').innerHTML = '<div class="detail-top">' +
        '<button class="ghost-btn sm" type="button" data-action="back-dashboard">← 返回账号列表</button>' +
        '<button class="ghost-btn sm" type="button" data-action="refresh-detail">重试</button>' +
        '</div><div class="error-card">' + esc(errorText(err)) + '</div>';
    });
  }

  function refreshDetail() {
    if (!currentUserId) return;
    openUser(currentUserId);
  }

  /* ---------- 轮询与事件 ---------- */
  function schedulePoll() {
    window.clearTimeout(pollTimer);
    if (!auth.token) return;
    pollTimer = window.setTimeout(function () {
      pollTimer = null;
      if (!auth.token) return;
      if (document.hidden || modalState) {
        schedulePoll();
        return;
      }
      api('GET', '/api/admin/overview').then(function (data) {
        if (!auth.token) return;
        var previousUnread = overview ? Number(overview.unreadAlertCount) || 0 : null;
        overview = data;
        lastUnread = Number(data.unreadAlertCount) || 0;
        if (view === 'dashboard') {
          applyOverview();
        }
        pollSupport();
        setLive('已更新 ' + clockText());
        if (previousUnread !== null && lastUnread > previousUnread) {
          toast('有新的管理员预警，请查看');
        }
        schedulePoll();
      }).catch(function (err) {
        if (!auth.token) return;
        setLive('自动刷新失败，稍后重试');
        schedulePoll();
      });
    }, POLL_MS);
  }

  /* ---------- v1.7.0 订单、风险预警、争议、店铺与商家 ---------- */
  function orderStatusText(status) {
    return ({ unpaid: '未付款', awaiting_ship: '等待商家发货', shipped: '发货成功', completed: '已完成', canceled: '已取消' })[status] || status || '未付款';
  }

  function orderProgressHtml(item) {
    var step = Number(item.progressStep) || ({ unpaid: 1, awaiting_ship: 2, shipped: 3, completed: 4 })[item.status] || 1;
    if (item.status === 'canceled') return '<div class="chip danger-chip">订单已取消</div>';
    var labels = ['未付款', '等待商家发货', '发货成功', '已完成'];
    return '<div class="admin-progress">' + labels.map(function (label, index) {
      var n = index + 1;
      return '<span class="admin-progress-step ' + (n < step ? 'done' : (n === step ? 'current' : 'todo')) + '">' +
        '<i>' + n + '</i><b>' + label + '</b></span>';
    }).join('') + '</div>';
  }

  function ordersTabsHtml() {
    var tabs = [['all', '全部'], ['unpaid', '未付款'], ['awaiting_ship', '等待商家发货'], ['shipped', '发货成功'], ['completed', '已完成'], ['canceled', '已取消']];
    return tabs.map(function (tab) {
      return '<button type="button" class="view-tab' + (ordersState.status === tab[0] ? ' active' : '') + '" data-action="orders-status" data-status="' + tab[0] + '">' + tab[1] + '</button>';
    }).join('');
  }

  function orderNotifyStorageKey() {
    return ADMIN_ORDER_NOTIFY_KEY + '.' + (auth.role || 'admin') + '.' + (Number(auth.storeId) || 0);
  }

  function pollNewOrdersForNotify() {
    if (!auth.token) return Promise.resolve();
    return api('GET', '/api/admin/mall-orders?status=all').then(function (res) {
      if (!auth.token) return;
      var items = Array.isArray(res && res.items) ? res.items : [];
      var maxId = 0;
      items.forEach(function (item) {
        var id = Number(item && item.id) || 0;
        if (id > maxId) maxId = id;
      });
      var key = orderNotifyStorageKey();
      var saved = null;
      try { saved = window.localStorage.getItem(key); } catch (err) { saved = null; }
      if (saved === null) {
        try { window.localStorage.setItem(key, String(maxId)); } catch (err) { /* ignore */ }
        return;
      }
      var lastId = Number(saved) || 0;
      var fresh = items.filter(function (item) {
        return (Number(item && item.id) || 0) > lastId;
      }).sort(function (a, b) {
        return (Number(a.id) || 0) - (Number(b.id) || 0);
      });
      if (fresh.length) {
        var latest = fresh[fresh.length - 1];
        if (fresh.length === 1) {
          notifyAdminLocal('新订单通知',
            '订单 ' + (latest.orderNo || latest.id) + ' · ' + (latest.product || '商城商品') +
            ' · 数量 ' + (latest.quantity || 0) + ' · ' + money(latest.totalCents || 0),
            'new-order-' + latest.id);
        } else {
          notifyAdminLocal('新订单通知', '收到 ' + fresh.length + ' 个新订单，请尽快查看处理。',
            'new-orders-' + latest.id);
        }
        try { window.localStorage.setItem(key, String(maxId)); } catch (err) { /* ignore */ }
      } else if (maxId > lastId) {
        try { window.localStorage.setItem(key, String(maxId)); } catch (err) { /* ignore */ }
      }
    }).catch(function () { /* 轮询失败时下次继续 */ });
  }

  function scheduleOrderNotifyPoll(delay) {
    if (!auth.token) return;
    window.clearTimeout(orderNotifyTimer);
    orderNotifyTimer = window.setTimeout(function () {
      orderNotifyTimer = null;
      if (!auth.token) return;
      pollNewOrdersForNotify();
      scheduleOrderNotifyPoll(POLL_MS);
    }, delay);
  }

  function startOrderNotifyPoll() {
    if (!auth.token) return;
    scheduleOrderNotifyPoll(1500);
  }

  function stopOrderNotifyPoll() {
    window.clearTimeout(orderNotifyTimer);
    orderNotifyTimer = null;
  }

  function showOrders() {
    view = 'orders';
    setNavActive();
    currentUserId = null;
    currentUser = null;
    currentData = null;
    $('#main').innerHTML = '<section class="page-head"><div><h1>' + (auth.role === 'merchant' ? '店铺订单' : '订单管理') + '</h1>' +
      '<p>订单进度：未付款 → 等待商家发货 → 发货成功 → 已完成。发货成功后 48 小时自动收货；有异常转争议处理。</p></div>' +
      '<button class="ghost-btn sm" type="button" data-action="orders-refresh">刷新</button></section>' +
      '<section class="panel"><div class="role-tabs" id="orderTabs">' + ordersTabsHtml() + '</div>' +
      '<div id="ordersArea"><div class="loading-card">正在加载订单…</div></div></section>';
    try { window.scrollTo(0, 0); } catch (err) { /* ignore */ }
    loadOrders();
  }

  function loadOrders() {
    var seq = ++ordersState.seq;
    return api('GET', '/api/admin/mall-orders?status=' + encodeURIComponent(ordersState.status || 'all')).then(function (res) {
      if (seq !== ordersState.seq || view !== 'orders') return;
      ordersState.items = Array.isArray(res && res.items) ? res.items : [];
      var tabs = $('#orderTabs'); if (tabs) tabs.innerHTML = ordersTabsHtml();
      var area = $('#ordersArea'); if (area) area.innerHTML = ordersAreaHtml();
    }).catch(function (err) {
      if (!auth.token || seq !== ordersState.seq || view !== 'orders') return;
      var area = $('#ordersArea');
      if (area) area.innerHTML = '<div class="error-card">' + esc(errorText(err)) + '</div>';
    });
  }

  function ordersAreaHtml() {
    var items = ordersState.items || [];
    if (!items.length) return '<div class="empty-card">这个状态下暂时没有订单。</div>';
    return '<div class="feedback-list">' + items.map(function (item) {
      var publicId = item.userPublicId || (item.user && item.user.publicId) || ('用户 #' + (item.userId || ''));
      var canConfirm = item.status === 'unpaid';
      var canShip = item.status === 'awaiting_ship';
      var canComplete = item.status === 'shipped' || item.status === 'awaiting_ship';
      var canCancel = item.status === 'unpaid' || item.status === 'awaiting_ship';
      var actions = '';
      if (canConfirm) actions += '<button class="primary-btn sm" type="button" data-action="order-op" data-op="confirm_payment" data-id="' + esc(item.id) + '">确认收款</button>';
      if (canShip) actions += '<button class="primary-btn sm" type="button" data-action="order-op" data-op="ship" data-id="' + esc(item.id) + '">发货</button>';
      if (item.status === 'shipped') actions += '<button class="ghost-btn sm" type="button" data-action="order-op" data-op="ship" data-id="' + esc(item.id) + '">修改发货信息</button>';
      if (canComplete) actions += '<button class="ghost-btn sm" type="button" data-action="order-op" data-op="complete" data-id="' + esc(item.id) + '">标记完成</button>';
      if (canCancel) actions += '<button class="ghost-btn sm danger-text" type="button" data-action="order-op" data-op="cancel" data-id="' + esc(item.id) + '">取消订单</button>';
      if (item.disputeId) actions += '<button class="ghost-btn sm" type="button" data-action="switch-view" data-view="disputes">查看争议</button>';
      return '<article class="feedback-card">' +
        '<div class="feedback-head"><div class="feedback-who"><strong>' + esc(item.product || '商城商品') + '</strong> ' +
          (item.orderNo ? '<span class="chip gold">' + esc(item.orderNo) + '</span>' : '') +
          '<span class="chip brand">' + esc(item.statusLabel || orderStatusText(item.status)) + '</span>' +
          (item.storeName ? '<span class="chip">' + esc(item.storeName) + '</span>' : '') +
        '</div><div class="feedback-actions">' + actions + '</div></div>' +
        orderProgressHtml(item) +
        '<div class="chip-row"><span class="chip">用户ID ' + esc(publicId) + '</span>' +
          '<span class="chip">数量 ' + esc(item.quantity || 0) + '</span>' +
          '<span class="chip">合计 ' + esc(money(item.totalCents || 0)) + '</span></div>' +
        '<p class="feedback-content"><b>联系方式：</b>' + esc(item.contact || '未填写') +
          (item.note ? ' · <b>备注：</b>' + esc(item.note) : '') + '</p>' +
        (item.cancelReason ? '<p class="feedback-content"><b>取消原因：</b>' + esc(item.cancelReason) + '</p>' : '') +
        (item.adminNote ? '<p class="feedback-content"><b>商家备注：</b>' + esc(item.adminNote) + '</p>' : '') +
        (item.trackingInfo ? '<p class="feedback-content"><b>发货信息：</b>' + esc(item.trackingInfo) + '</p>' : '') +
        '<p class="panel-sub">下单 ' + esc(fmtTime(item.createdAt)) +
          (item.paymentSubmittedAt ? ' · 用户已提交付款 ' + esc(fmtTime(item.paymentSubmittedAt)) : '') +
          (item.paidAt ? ' · 确认收款 ' + esc(fmtTime(item.paidAt)) : '') +
          (item.shippedAt ? ' · 发货 ' + esc(fmtTime(item.shippedAt)) : '') +
          (item.autoCompleteAt && item.status === 'shipped' ? ' · 预计自动收货 ' + esc(fmtTime(item.autoCompleteAt)) : '') +
          (item.canceledAt ? ' · 取消 ' + esc(fmtTime(item.canceledAt)) : '') +
          (item.completedAt ? ' · 完成 ' + esc(fmtTime(item.completedAt)) : '') + '</p>' +
      '</article>';
    }).join('') + '</div>';
  }

  function findOrder(id) {
    var target = String(id || '');
    for (var i = 0; i < (ordersState.items || []).length; i += 1) {
      if (String(ordersState.items[i].id) === target) return ordersState.items[i];
    }
    return null;
  }

  function openOrderActionModal(item, op) {
    if (!item) return;
    var ship = op === 'ship';
    var cancel = op === 'cancel';
    openModal({
      title: ship ? '订单发货' : (cancel ? '取消订单' : '标记订单完成'),
      bodyHtml: (ship
        ? '<p class="panel-sub">确认后将进入“发货成功”，从此刻起 48 小时自动收货。</p>' +
          '<label class="field-block compact"><span class="field-label">发货信息（选填）</span>' +
          '<input class="field-input" id="orderTrackingInput" type="text" maxlength="300" placeholder="例如：账号密码已通过聊天发送 / 已安排代练" value="' + esc(item.trackingInfo || '') + '"></label>'
        : (cancel
          ? '<p class="panel-sub">仅未付款或等待发货的订单可以取消，取消后自动回补库存。</p>'
          : '<p class="panel-sub">确认后订单标记为已完成。</p>')) +
        '<label class="field-block compact"><span class="field-label">内部备注（选填）</span>' +
        '<input class="field-input" id="orderAdminNoteInput" type="text" maxlength="300" placeholder="仅商家/管理员可见" value="' + esc(item.adminNote || '') + '"></label>',
      confirmLabel: ship ? '确认发货' : (cancel ? '取消订单' : '标记完成'),
      danger: cancel,
      onConfirm: function () {
        var payload = { action: op };
        if (ship) payload.trackingInfo = String(($('#orderTrackingInput') || {}).value || '').trim();
        payload.adminNote = String(($('#orderAdminNoteInput') || {}).value || '').trim();
        setModalBusy(true);
        api('POST', '/api/admin/mall-orders/' + encodeURIComponent(String(item.id)) + '/action', payload).then(function () {
          closeModal(true);
          toast('订单已更新');
          loadOrders();
        }).catch(function (err) {
          if (!auth.token) return;
          setModalBusy(false);
          setError($('#modalError'), errorText(err));
        });
      }
    });
  }

  function runSimpleOrderAction(id, op) {
    api('POST', '/api/admin/mall-orders/' + encodeURIComponent(String(id)) + '/action', { action: op }).then(function () {
      toast(op === 'confirm_payment' ? '已确认收款' : '订单已完成');
      loadOrders();
    }).catch(function (err) { toast(errorText(err)); });
  }

  function showRisk() {
    if (auth.role === 'merchant') { showOrders(); return; }
    view = 'risk';
    setNavActive();
    $('#main').innerHTML = '<section class="page-head"><div><h1>风险预警</h1>' +
      '<p>用户端运行异常上报汇总：同一用户/游客出现异常会累计风险分，达到阈值自动产生管理员预警。</p></div>' +
      '<button class="ghost-btn sm" type="button" data-action="risk-refresh">刷新</button></section>' +
      '<section class="panel"><div class="role-tabs" id="riskTabs">' + riskTabsHtml() + '</div>' +
      '<div class="search-row"><input class="field-input" id="riskSearch" type="search" maxlength="100" placeholder="搜索数字 ID、名称或异常内容" value="' + esc(riskState.q || '') + '"></div>' +
      '<div id="riskArea"><div class="loading-card">正在加载风险名单…</div></div></section>';
    try { window.scrollTo(0, 0); } catch (err) { /* ignore */ }
    loadRisk();
  }

  function riskTabsHtml() {
    return [['open', '待处理'], ['cleared', '已处理'], ['all', '全部']].map(function (tab) {
      var count = tab[0] === 'open' ? riskState.openCount : (tab[0] === 'cleared' ? riskState.clearedCount : (Number(riskState.openCount) + Number(riskState.clearedCount)));
      return '<button type="button" class="view-tab' + (riskState.status === tab[0] ? ' active' : '') + '" data-action="risk-status" data-status="' + tab[0] + '">' + tab[1] + ' <span>' + esc(count || 0) + '</span></button>';
    }).join('');
  }

  function loadRisk() {
    if (auth.role === 'merchant') return;
    var seq = ++riskState.seq;
    var url = '/api/admin/risk-users?status=' + encodeURIComponent(riskState.status || 'open');
    if (riskState.q) url += '&q=' + encodeURIComponent(riskState.q);
    return api('GET', url).then(function (res) {
      if (seq !== riskState.seq || view !== 'risk') return;
      riskState.items = Array.isArray(res && res.items) ? res.items : [];
      var counts = res && res.counts || {};
      riskState.openCount = Number(counts.open) || 0;
      riskState.clearedCount = Number(counts.cleared) || 0;
      var tabs = $('#riskTabs'); if (tabs) tabs.innerHTML = riskTabsHtml();
      var area = $('#riskArea'); if (area) area.innerHTML = riskAreaHtml();
    }).catch(function (err) {
      if (!auth.token || seq !== riskState.seq || view !== 'risk') return;
      var area = $('#riskArea'); if (area) area.innerHTML = '<div class="error-card">' + esc(errorText(err)) + '</div>';
    });
  }

  function riskAreaHtml() {
    var items = riskState.items || [];
    if (!items.length) return '<div class="empty-card">当前没有符合条件的风险用户。</div>';
    return '<div class="feedback-list">' + items.map(function (item) {
      var publicId = item.publicId || item.guestPublicId || item.subjectKey || '';
      var events = Array.isArray(item.recentEvents) ? item.recentEvents : [];
      var reasons = Array.isArray(item.reasons) ? item.reasons : [];
      return '<article class="feedback-card risk-card">' +
        '<div class="feedback-head"><div class="feedback-who"><strong>ID ' + esc(publicId || '未知') + '</strong> ' +
          '<span class="chip ' + (item.level === 'high' ? 'danger-chip' : (item.level === 'warn' ? 'gold' : '')) + '">' + esc(item.levelLabel || item.level || '低风险') + '</span> ' +
          '<span class="chip">' + (item.status === 'cleared' ? '已处理' : '待处理') + '</span>' +
        '</div><div class="feedback-actions">' +
          '<button class="ghost-btn sm" type="button" data-action="risk-events" data-id="' + esc(item.id) + '">全部日志</button>' +
          (item.status === 'cleared'
            ? '<button class="ghost-btn sm" type="button" data-action="risk-clear" data-action-name="reopen" data-id="' + esc(item.id) + '">恢复待处理</button>'
            : '<button class="primary-btn sm" type="button" data-action="risk-clear" data-action-name="clear" data-id="' + esc(item.id) + '">标记已处理</button>') +
        '</div></div>' +
        '<div class="chip-row"><span class="chip">风险分 ' + esc(item.riskScore || 0) + '</span>' +
          '<span class="chip">异常次数 ' + esc(item.eventCount || 0) + '</span>' +
          '<span class="chip">最后上报 ' + esc(fmtTime(item.lastAt)) + '</span>' +
          (item.displayName ? '<span class="chip">' + esc(item.displayName) + '</span>' : '') + '</div>' +
        (item.lastMessage ? '<p class="feedback-content"><b>最近异常：</b>' + esc(item.lastMessage) + '</p>' : '') +
        (reasons.length ? '<p class="panel-sub"><b>原因：</b>' + reasons.slice(0, 5).map(function (r) { return esc(typeof r === 'string' ? r : (r.message || JSON.stringify(r))); }).join('；') + '</p>' : '') +
        (events.length ? '<div class="risk-events">' + events.map(function (ev) {
          return '<div class="risk-event-row"><span class="tag">' + esc(ev.kind || '异常') + '</span> ' +
            '<span>' + esc(ev.message || '') + '</span><time>' + esc(fmtTime(ev.createdAt)) + '</time></div>';
        }).join('') + '</div>' : '') +
      '</article>';
    }).join('') + '</div>';
  }

  function openRiskEvents(item) {
    api('GET', '/api/admin/risk-users/' + encodeURIComponent(String(item.id)) + '/events').then(function (res) {
      var events = Array.isArray(res && res.events) ? res.events : [];
      openModal({
        title: '运行异常日志 · ID ' + (item.publicId || item.guestPublicId || ''),
        bodyHtml: '<div class="risk-events">' + (events.length ? events.map(function (ev) {
          return '<div class="risk-event-row"><span class="tag">' + esc(ev.kind || '异常') + '</span> ' +
            '<div><strong>' + esc(ev.message || '') + '</strong>' +
            (ev.detail ? '<pre class="risk-detail">' + esc(ev.detail) + '</pre>' : '') +
            '<span class="panel-sub">' + esc(fmtTime(ev.createdAt)) + ' · ' + esc(ev.page || '') + ' · v' + esc(ev.appVersion || '') + '</span></div></div>';
        }).join('') : '<div class="empty-card">暂无日志。</div>') + '</div>',
        confirmLabel: '关闭',
        onConfirm: function () { closeModal(true); }
      });
    }).catch(function (err) { toast(errorText(err)); });
  }

  function logCategoryOptionsHtml() {
    return [['', '全部分类'], ['管理员操作', '管理员操作'], ['登录', '登录'],
      ['安全', '安全'], ['系统', '系统'], ['服务器', '服务器']].map(function (pair) {
      return '<option value="' + esc(pair[0]) + '"' +
        (logState.category === pair[0] ? ' selected' : '') + '>' + esc(pair[1]) + '</option>';
    }).join('');
  }

  function logLevelOptionsHtml() {
    return [['', '全部级别'], ['info', '信息'], ['warn', '警告'], ['error', '错误']].map(function (pair) {
      return '<option value="' + esc(pair[0]) + '"' +
        (logState.level === pair[0] ? ' selected' : '') + '>' + esc(pair[1]) + '</option>';
    }).join('');
  }

  function showLogs() {
    if (auth.role === 'merchant') { showOrders(); return; }
    view = 'logs';
    setNavActive();
    $('#main').innerHTML = '<section class="page-head"><div><h1>操作日志</h1>' +
      '<p>服务器记录的管理员操作、登录事件与接口异常；只保留最近 5000 条，不保存密码和请求正文。</p></div>' +
      '<button class="ghost-btn sm" type="button" data-action="logs-refresh">刷新</button></section>' +
      '<section class="panel">' +
      '<div class="log-filters">' +
      '<select class="field-input" id="logCategoryFilter" aria-label="日志分类">' + logCategoryOptionsHtml() + '</select>' +
      '<select class="field-input" id="logLevelFilter" aria-label="日志级别">' + logLevelOptionsHtml() + '</select>' +
      '<input class="field-input" id="logSearch" type="search" maxlength="100" placeholder="搜索操作、操作人、路径或 IP" value="' + esc(logState.q || '') + '">' +
      '</div><div class="list-summary" id="logSummary">正在加载…</div>' +
      '<div id="logsArea"><div class="loading-card">正在加载操作日志…</div></div></section>';
    try { window.scrollTo(0, 0); } catch (err) { /* ignore */ }
    loadLogs();
  }

  function loadLogs() {
    if (auth.role === 'merchant') return;
    var seq = ++logState.seq;
    var url = '/api/admin/operation-logs?limit=150';
    if (logState.category) url += '&category=' + encodeURIComponent(logState.category);
    if (logState.level) url += '&level=' + encodeURIComponent(logState.level);
    if (logState.q) url += '&q=' + encodeURIComponent(logState.q);
    return api('GET', url).then(function (res) {
      if (seq !== logState.seq || view !== 'logs') return;
      logState.items = Array.isArray(res && res.items) ? res.items : [];
      logState.total = Number(res && res.total) || 0;
      var summary = $('#logSummary');
      if (summary) {
        summary.textContent = '共 ' + logState.total + ' 条 · 显示最近 ' + logState.items.length +
          ' 条 · 更新于 ' + fmtTime(res && res.serverTime);
      }
      var area = $('#logsArea');
      if (area) area.innerHTML = logsAreaHtml();
    }).catch(function (err) {
      if (!auth.token || seq !== logState.seq || view !== 'logs') return;
      var area = $('#logsArea');
      if (area) area.innerHTML = '<div class="error-card">' + esc(errorText(err)) + '</div>';
    });
  }

  function logsAreaHtml() {
    var items = logState.items || [];
    if (!items.length) return '<div class="empty-card">当前没有符合条件的操作日志。</div>';
    return '<div class="log-list">' + items.map(function (item) {
      var levelClass = item.level === 'error' ? 'danger-chip' :
        (item.level === 'warn' ? 'gold' : 'brand');
      var meta = [];
      if (item.actor) meta.push('操作人：' + item.actor);
      if (item.ip) meta.push('IP：' + item.ip);
      if (Number(item.statusCode) > 0) meta.push('HTTP ' + item.statusCode);
      return '<article class="log-row">' +
        '<div class="log-head"><div class="chip-row">' +
          '<span class="chip ' + levelClass + '">' + esc(item.levelLabel || item.level || '信息') + '</span>' +
          '<span class="chip">' + esc(item.category || '系统') + '</span>' +
          '<strong>' + esc(item.action || '') + '</strong>' +
        '</div><time>' + esc(fmtTime(item.createdAt)) + '</time></div>' +
        (meta.length ? '<div class="log-meta">' + esc(meta.join(' · ')) + '</div>' : '') +
        (item.detail ? '<p class="log-detail">' + esc(item.detail) + '</p>' : '') +
        (item.userAgent ? '<p class="log-agent">' + esc(item.userAgent) + '</p>' : '') +
      '</article>';
    }).join('') + '</div>';
  }

  function showDisputes() {
    view = 'disputes';
    setNavActive();
    currentUserId = null;
    currentUser = null;
    currentData = null;
    $('#main').innerHTML = '<section class="page-head"><div><h1>争议处理</h1>' +
      '<p>订单异常由客服介入：双方提供证据，普通订单 1–3 个工作日、大额订单 3–7 个工作日处理，周末处理周期顺延。处理结果仅管理员可提交。</p></div>' +
      '<button class="ghost-btn sm" type="button" data-action="disputes-refresh">刷新</button></section>' +
      '<section class="panel"><div class="role-tabs" id="disputeTabs">' + disputeTabsHtml() + '</div>' +
      '<div id="disputesArea"><div class="loading-card">正在加载争议…</div></div></section>';
    try { window.scrollTo(0, 0); } catch (err) { /* ignore */ }
    loadDisputes();
  }

  function disputeTabsHtml() {
    return [['open', '处理中'], ['resolved', '已处理'], ['all', '全部']].map(function (tab) {
      return '<button type="button" class="view-tab' + (disputeState.status === tab[0] ? ' active' : '') + '" data-action="dispute-status" data-status="' + tab[0] + '">' + tab[1] + '</button>';
    }).join('');
  }

  function loadDisputes() {
    var seq = ++disputeState.seq;
    disputeState.evidenceImages = disputeState.evidenceImages || {};
    return api('GET', '/api/admin/disputes?status=' + encodeURIComponent(disputeState.status || 'open')).then(function (res) {
      if (seq !== disputeState.seq || view !== 'disputes') return;
      disputeState.items = Array.isArray(res && res.items) ? res.items : [];
      var tabs = $('#disputeTabs'); if (tabs) tabs.innerHTML = disputeTabsHtml();
      var area = $('#disputesArea'); if (area) area.innerHTML = disputesAreaHtml();
    }).catch(function (err) {
      if (!auth.token || seq !== disputeState.seq || view !== 'disputes') return;
      var area = $('#disputesArea'); if (area) area.innerHTML = '<div class="error-card">' + esc(errorText(err)) + '</div>';
    });
  }

  function disputesAreaHtml() {
    var items = disputeState.items || [];
    if (!items.length) return '<div class="empty-card">当前没有争议记录。</div>';
    return '<div class="feedback-list">' + items.map(function (d) {
      var order = d.order || {};
      var roleLabels = { user: '用户', merchant: '商家', admin: '平台客服' };
      var evidence = Array.isArray(d.evidence) ? d.evidence : [];
      var evidenceHtml = evidence.map(function (ev) {
        return '<div class="dispute-evidence-item"><div class="dispute-evidence-head"><strong>' +
          esc(roleLabels[ev.authorRole] || ev.authorRole || '用户') + '</strong><span>' + esc(fmtTime(ev.createdAt)) + '</span></div>' +
          (ev.content ? '<p>' + esc(ev.content) + '</p>' : '') +
          (ev.imagePath ? '<img class="dispute-evidence-image" src="' + esc(ev.imagePath) + '" alt="证据图片" loading="lazy">' : '') +
        '</div>';
      }).join('');
      var form = '';
      if (d.status === 'open') {
        var img = (disputeState.evidenceImages || {})[String(d.id)] || '';
        form = '<div class="dispute-admin-form">' +
          '<label class="field-block compact"><span class="field-label">补充证据说明（' + (auth.role === 'merchant' ? '商家' : '管理员') + '）</span>' +
          '<textarea class="field-textarea compact" id="adminEvidence-' + esc(d.id) + '" rows="2" maxlength="2000" placeholder="说明情况或补充证据"></textarea></label>' +
          '<label class="field-block compact"><span class="field-label">证据图片（选填）</span>' +
          '<input class="file-input" type="file" accept="image/jpeg,image/png" data-admin-dispute-image="' + esc(d.id) + '"></label>' +
          (img ? '<div class="dispute-image-preview"><img src="' + esc(img) + '" alt="证据预览"></div>' : '') +
          '<button class="ghost-btn sm" type="button" data-action="dispute-add-evidence" data-id="' + esc(d.id) + '">提交补充证据</button>';
        if (auth.role !== 'merchant') {
          form += '<div class="dispute-resolve-row">' +
            '<label class="field-block compact"><span class="field-label">处理结果</span>' +
            '<select class="field-input" id="adminResolveAction-' + esc(d.id) + '">' +
              '<option value="complete">完成订单</option><option value="continue">继续履约</option><option value="cancel">取消订单并回补库存</option></select></label>' +
            '<label class="field-block compact"><span class="field-label">处理说明</span>' +
            '<textarea class="field-textarea compact" id="adminResolveNote-' + esc(d.id) + '" rows="2" maxlength="2000" placeholder="说明核查结果与处理决定"></textarea></label>' +
            '<button class="primary-btn sm" type="button" data-action="dispute-resolve" data-id="' + esc(d.id) + '">提交处理结果</button></div>';
        } else {
          form += '<p class="panel-sub">处理结果由平台管理员提交。</p>';
        }
        form += '</div>';
      } else {
        form = '<div class="notice-inline good"><strong>处理结果：</strong>' + esc(d.resolution || '已处理') +
          (d.resolutionAction ? '（' + esc(({ continue: '继续履约', complete: '完成订单', cancel: '取消订单' })[d.resolutionAction] || d.resolutionAction) + '）' : '') + '</div>';
      }
      return '<article class="feedback-card">' +
        '<div class="feedback-head"><div class="feedback-who"><strong>' + esc(order.product || '订单') + '</strong> ' +
          '<span class="chip gold">' + esc(order.orderNo || ('#' + (d.orderId || ''))) + '</span> ' +
          '<span class="chip ' + (d.status === 'open' ? 'danger-chip' : 'brand') + '">' + (d.status === 'open' ? '处理中' : '已处理') + '</span>' +
        '</div></div>' +
        '<div class="chip-row"><span class="chip">用户ID ' + esc(d.userPublicId || (order.userPublicId || '')) + '</span>' +
          '<span class="chip">店铺 ' + esc((d.store && d.store.name) || d.storeName || '—') + '</span>' +
          '<span class="chip">金额 ' + esc(money(order.totalCents || 0)) + '</span>' +
          (d.largeAmount ? '<span class="chip danger-chip">大额争议</span>' : '<span class="chip">普通争议</span>') + '</div>' +
        '<p class="feedback-content"><b>原因：</b>' + esc(d.reason || '') + '</p>' +
        '<p class="feedback-content">' + esc(d.detail || '') + '</p>' +
        '<p class="panel-sub">' + esc(d.slaLabel || '预计 1-3 个工作日处理') + (d.dueAt ? ' · 截止 ' + esc(fmtTime(d.dueAt)) : '') +
          ' · 发起 ' + esc(fmtTime(d.createdAt)) + '</p>' +
        '<div class="dispute-evidence-list">' + (evidenceHtml || '<div class="mini-empty">暂无证据</div>') + '</div>' + form +
      '</article>';
    }).join('') + '</div>';
  }

  function submitDisputeEvidence(disputeId) {
    if (disputeState.evidenceBusy) return;
    var input = $('#adminEvidence-' + disputeId);
    var content = String(input ? input.value : '').trim();
    var image = (disputeState.evidenceImages || {})[String(disputeId)] || '';
    if (!content && !image) { toast('请填写补充说明或上传证据图片'); return; }
    disputeState.evidenceBusy = true;
    var payload = { content: content };
    if (image) payload.imageData = image;
    api('POST', '/api/admin/disputes/' + encodeURIComponent(String(disputeId)) + '/evidence', payload).then(function () {
      disputeState.evidenceBusy = false;
      delete disputeState.evidenceImages[String(disputeId)];
      toast('补充证据已提交');
      loadDisputes();
    }).catch(function (err) {
      disputeState.evidenceBusy = false;
      toast(errorText(err));
    });
  }

  function resolveDispute(disputeId) {
    if (auth.role !== 'admin') { toast('只有管理员可以提交处理结果'); return; }
    var actionEl = $('#adminResolveAction-' + disputeId);
    var noteEl = $('#adminResolveNote-' + disputeId);
    var action = String(actionEl ? actionEl.value : 'complete');
    var resolution = String(noteEl ? noteEl.value : '').trim();
    if (resolution.length < 2) { toast('请填写处理说明'); return; }
    api('POST', '/api/admin/disputes/' + encodeURIComponent(String(disputeId)) + '/resolve', {
      action: action, resolution: resolution
    }).then(function () {
      toast('处理结果已提交');
      loadDisputes();
      loadOrders();
    }).catch(function (err) { toast(errorText(err)); });
  }

  function showMallStoresTab() {
    if (auth.role !== 'admin') return '<div class="error-card">仅管理员可管理店铺。</div>';
    return '<div class="panel-head"><h2>店铺管理</h2><button class="primary-btn sm" type="button" data-action="store-add">添加店铺</button></div>' +
      '<p class="panel-sub">店铺品级：官方自营 / 高评推荐 / 新店初到。管理员可对店铺执行限制下架、封禁或降低推荐位；封禁后商家不能登录和操作，店铺及商品不会出现在用户商城。</p>' +
      ((storeState.stores || []).length ? '<div class="feedback-list">' + storeState.stores.map(function (store) {
        var status = store.status || 'normal';
        var statusChip = status === 'banned'
          ? '<span class="chip danger-chip">已封禁</span>'
          : (status === 'limited'
            ? '<span class="chip danger-chip">限制下架</span>'
            : (store.active ? '<span class="chip brand">正常营业</span>' : '<span class="chip muted">停用</span>'));
        return '<article class="feedback-card"><div class="feedback-head"><div class="feedback-who"><strong>' + esc(store.name) + '</strong> ' +
          '<span class="mall-grade ' + esc(store.grade || 'new') + '">' + esc(store.gradeLabel || ({ official: '官方自营', recommended: '高评推荐', new: '新店初到' })[store.grade] || '新店初到') + '</span> ' +
          statusChip +
        '</div><div class="feedback-actions">' +
          '<button class="ghost-btn sm" type="button" data-action="store-edit" data-id="' + esc(store.id) + '">编辑</button>' +
          (status !== 'limited' && status !== 'banned'
            ? '<button class="ghost-btn sm danger-text" type="button" data-action="store-moderate" data-op="limit" data-id="' + esc(store.id) + '">限制下架</button>'
            : '') +
          (status !== 'banned'
            ? '<button class="ghost-btn sm danger-text" type="button" data-action="store-moderate" data-op="ban" data-id="' + esc(store.id) + '">封禁</button>'
            : '') +
          (status !== 'normal'
            ? '<button class="ghost-btn sm" type="button" data-action="store-moderate" data-op="restore" data-id="' + esc(store.id) + '">恢复营业</button>'
            : '') +
          '<button class="ghost-btn sm" type="button" data-action="store-moderate" data-op="demote" data-id="' + esc(store.id) + '">降低推荐位</button>' +
          (Number(store.recommendWeight || 0) !== 0
            ? '<button class="ghost-btn sm" type="button" data-action="store-moderate" data-op="reset_rank" data-id="' + esc(store.id) + '">恢复推荐位</button>'
            : '') +
          '<button class="ghost-btn sm danger-text" type="button" data-action="store-delete" data-id="' + esc(store.id) + '">删除</button>' +
        '</div></div>' +
        (store.description ? '<p class="feedback-content">' + esc(store.description) + '</p>' : '') +
        (store.statusReason ? '<p class="feedback-content">限制原因：' + esc(store.statusReason) + '</p>' : '') +
        '<div class="chip-row"><span class="chip">商品 ' + esc(store.productCount || 0) + '</span>' +
          '<span class="chip">订单 ' + esc(store.orderCount || 0) + '</span>' +
          '<span class="chip">商家 ' + esc(store.merchantCount || 0) + '</span>' +
          '<span class="chip">排序 ' + esc(store.sortOrder || 0) + '</span>' +
          '<span class="chip">推荐权重 ' + esc(store.recommendWeight || 0) + '</span>' +
          '<span class="chip">展示排序 ' + esc(store.effectiveSortOrder != null ? store.effectiveSortOrder : (store.sortOrder || 0)) + '</span>' +
          (store.catalogVisible === false ? '<span class="chip muted">前台不可见</span>' : '<span class="chip brand">前台上架</span>') +
          '</div></article>';
      }).join('') + '</div>' : '<div class="empty-card">还没有店铺。</div>');
  }

  function showMerchantsTab() {
    if (auth.role !== 'admin') return '<div class="error-card">仅管理员可管理商家。</div>';
    return '<div class="panel-head"><h2>商家管理</h2><button class="primary-btn sm" type="button" data-action="merchant-add">添加商家</button></div>' +
      '<p class="panel-sub">商家只能管理自己店铺的商品、库存、订单与客服，不能进入平台管理端其他功能。</p>' +
      ((storeState.merchants || []).length ? '<div class="feedback-list">' + storeState.merchants.map(function (m) {
        var user = m.user || m;
        return '<article class="feedback-card"><div class="feedback-head"><div class="feedback-who"><strong>' + esc(m.storeName || m.store && m.store.name || '未绑定店铺') + '</strong> ' +
          '<span class="chip">ID ' + esc(m.publicId || user.publicId || '—') + '</span> ' +
          '<span class="chip">登录名 ' + esc(m.username || user.username || '—') + '</span> ' +
          (m.status === 'banned' || user.isBanned ? '<span class="chip danger-chip">已封禁</span>' : '<span class="chip brand">正常</span>') +
        '</div></div>' +
        '<p class="panel-sub">商家账号可登录商家端；密码重置请在“用户/账号详情”或登录后修改。</p></article>';
      }).join('') + '</div>' : '<div class="empty-card">还没有商家账号。</div>');
  }

  function loadStoresAdmin() {
    if (auth.role !== 'admin') return Promise.resolve();
    var seq = ++storeState.seq;
    return Promise.all([
      api('GET', '/api/admin/mall-stores'),
      api('GET', '/api/admin/merchants')
    ]).then(function (results) {
      if (seq !== storeState.seq) return;
      storeState.stores = Array.isArray(results[0] && results[0].items) ? results[0].items : [];
      storeState.merchants = Array.isArray(results[1] && results[1].items) ? results[1].items : [];
      var area = $('#mallArea');
      if (area && view === 'mall') area.innerHTML = mallAreaHtml();
    }).catch(function () {});
  }

  function storeRenameStatusLabel(status) {
    return ({ pending: '待管理员审批', handled: '已处理' })[status] || status || '待处理';
  }

  function storeRenameHtml(data) {
    var store = (data && data.store) || {};
    var items = (data && data.items) || [];
    var pending = null;
    items.forEach(function (item) { if (!pending && item.status === 'pending') pending = item; });
    var history = items.length ? '<div class="feedback-list">' + items.map(function (item) {
      return '<article class="feedback-card"><div class="feedback-head"><div class="feedback-who">' +
        '<strong>' + esc(item.name || '未填写') + '</strong> ' +
        '<span class="chip gold">' + esc(storeRenameStatusLabel(item.status)) + '</span>' +
        '</div></div>' +
        (item.note ? '<p class="feedback-content"><b>申请说明：</b>' + esc(item.note) + '</p>' : '') +
        (item.adminNote ? '<p class="feedback-content"><b>管理员备注：</b>' + esc(item.adminNote) + '</p>' : '') +
        '<p class="panel-sub">提交时间：' + esc(fmtTime(item.createdAt)) +
        (item.handledAt ? ' · 处理时间：' + esc(fmtTime(item.handledAt)) : '') + '</p>' +
      '</article>';
    }).join('') + '</div>' : '<div class="empty-card">还没有提交过店铺改名申请。</div>';
    var form = pending
      ? '<div class="panel"><p class="panel-sub">当前有待审批的改名申请：</p><p class="feedback-content"><b>' +
        esc(store.name || '') + ' → ' + esc(pending.name || '') + '</b></p>' +
        '<p class="panel-sub">审批通过后新名称才会生效，请耐心等待管理员处理。</p></div>'
      : '<div class="panel"><div class="section-head"><h2>申请修改店铺名称</h2></div>' +
        '<label class="field-block compact"><span class="field-label">当前店铺名称</span>' +
        '<input class="field-input" type="text" value="' + esc(store.name || '') + '" disabled></label>' +
        '<label class="field-block compact"><span class="field-label">新店铺名称（2–30 字）</span>' +
        '<input class="field-input" id="storeRenewNameInput" type="text" maxlength="30" placeholder="请输入新的店铺名称"></label>' +
        '<label class="field-block compact"><span class="field-label">申请说明（选填）</span>' +
        '<textarea class="field-textarea compact" id="storeRenewReasonInput" maxlength="200" rows="2" placeholder="说明改名原因，便于管理员审核"></textarea></label>' +
        '<button class="primary-btn sm" type="button" data-action="store-rename-submit">提交改名申请</button></div>';
    return '<div class="panel"><div class="section-head"><h2>当前店铺</h2></div>' +
      '<p class="feedback-content"><b>' + esc(store.name || '未绑定店铺') + '</b></p>' +
      '<p class="panel-sub">店铺名称修改需要管理员审批通过后生效。</p></div>' + form +
      '<div class="panel"><div class="section-head"><h2>申请记录</h2></div>' + history + '</div>';
  }

  function loadStoreRename() {
    var seq = ++storeRenameState.seq;
    return api('GET', '/api/merchant/store-rename').then(function (res) {
      if (seq !== storeRenameState.seq || view !== 'store-settings') return;
      storeRenameState.data = res;
      if (res && res.store && res.store.name && auth.role === 'merchant' && res.store.name !== auth.storeName) {
        auth.storeName = res.store.name;
        writeAuth();
        updateWho();
      }
      var area = $('#storeRenameArea');
      if (area) area.innerHTML = storeRenameHtml(res);
    }).catch(function (err) {
      if (seq !== storeRenameState.seq || view !== 'store-settings') return;
      var area = $('#storeRenameArea');
      if (area) area.innerHTML = '<div class="error-card">' + esc(errorText(err)) + '</div>';
    });
  }

  function showStoreSettings() {
    if (auth.role !== 'merchant') {
      showDashboard();
      return;
    }
    view = 'store-settings';
    setNavActive();
    currentUserId = null;
    currentUser = null;
    currentData = null;
    storeRenameState.data = null;
    $('#main').innerHTML = '<section class="page-head"><div><h1>店铺设置</h1>' +
      '<p>店铺名称修改需要提交申请，管理员审批通过后生效。</p></div>' +
      '<button class="ghost-btn sm" type="button" data-action="refresh-store-rename">刷新</button></section>' +
      '<div id="storeRenameArea"><div class="loading-card">正在加载店铺信息…</div></div>';
    try { window.scrollTo(0, 0); } catch (err) { /* ignore */ }
    loadStoreRename();
  }

  function submitStoreRename() {
    var name = String(($('#storeRenewNameInput') || {}).value || '').trim();
    var reason = String(($('#storeRenewReasonInput') || {}).value || '').trim();
    if (name.length < 2 || name.length > 30) {
      toast('新店铺名称需为 2–30 个字');
      return;
    }
    api('POST', '/api/merchant/store-rename', { newName: name, reason: reason }).then(function () {
      toast('改名申请已提交，等待管理员审批');
      loadStoreRename();
    }).catch(function (err) { toast(errorText(err)); });
  }

  function openStoreModal(store) {
    var editing = !!store;
    openModal({
      title: editing ? '编辑店铺' : '添加店铺',
      bodyHtml: '<label class="field-block compact"><span class="field-label">店铺名称</span>' +
          '<input class="field-input" id="storeNameInput" type="text" maxlength="60" value="' + esc(store ? store.name : '') + '" placeholder="例如：玉城官方自营"></label>' +
        '<label class="field-block compact"><span class="field-label">店铺品级</span>' +
          '<select class="field-input" id="storeGradeInput">' +
            [['official', '官方自营'], ['recommended', '高评推荐'], ['new', '新店初到']].map(function (pair) {
              return '<option value="' + pair[0] + '"' + ((store && store.grade === pair[0]) ? ' selected' : '') + '>' + pair[1] + '</option>';
            }).join('') + '</select></label>' +
        '<label class="field-block compact"><span class="field-label">店铺简介（选填）</span>' +
          '<textarea class="field-textarea compact" id="storeDescInput" rows="2" maxlength="300">' + esc(store ? store.description || '' : '') + '</textarea></label>' +
        '<div class="field-row"><label class="field-block compact"><span class="field-label">排序（大的在前）</span>' +
          '<input class="field-input" id="storeSortInput" type="number" min="0" max="9999" value="' + esc(store ? store.sortOrder : 0) + '"></label>' +
          '<label class="check-line"><input id="storeActiveInput" type="checkbox"' + (!editing || store.active !== false ? ' checked' : '') + '><span>启用店铺</span></label></div>',
      confirmLabel: editing ? '保存修改' : '添加店铺',
      onConfirm: function () {
        var name = String(($('#storeNameInput') || {}).value || '').trim();
        if (!name) { setError($('#modalError'), '请填写店铺名称'); return; }
        var payload = {
          name: name,
          grade: String(($('#storeGradeInput') || {}).value || 'new'),
          description: String(($('#storeDescInput') || {}).value || '').trim(),
          sortOrder: Number(($('#storeSortInput') || {}).value || 0),
          active: !!($('#storeActiveInput') && $('#storeActiveInput').checked)
        };
        setModalBusy(true);
        api(editing ? 'PUT' : 'POST', '/api/admin/mall-stores' + (editing ? '/' + encodeURIComponent(String(store.id)) : ''), payload).then(function () {
          closeModal(true);
          toast(editing ? '店铺已更新' : '店铺已添加');
          loadStoresAdmin();
          loadMall();
        }).catch(function (err) {
          if (!auth.token) return;
          setModalBusy(false);
          setError($('#modalError'), errorText(err));
        });
      }
    });
  }

  function openMerchantModal() {
    var options = (storeState.stores || []).map(function (store) {
      return '<option value="' + esc(store.id) + '">' + esc(store.name) + '</option>';
    }).join('') + '<option value="__new__"' + ((storeState.stores || []).length ? '' : ' selected') + '>＋ 新建店铺并绑定</option>';
    openModal({
      title: '添加商家',
      bodyHtml: '<label class="field-block compact"><span class="field-label">商家登录名（3–24 位）</span>' +
          '<input class="field-input" id="merchantUsername" type="text" maxlength="24" autocomplete="off" placeholder="登录商家端使用"></label>' +
        '<label class="field-block compact"><span class="field-label">登录密码（6–128 位）</span>' +
          '<input class="field-input" id="merchantPassword" type="password" maxlength="128" autocomplete="new-password" placeholder="至少 6 位"></label>' +
        '<label class="field-block compact"><span class="field-label">绑定店铺</span>' +
          '<select class="field-input" id="merchantStoreSelect">' + options + '</select></label>' +
        '<div id="merchantNewStoreFields"' + ((storeState.stores || []).length ? ' hidden' : '') + '>' +
          '<label class="field-block compact"><span class="field-label">新店铺名称</span>' +
            '<input class="field-input" id="merchantStoreName" type="text" maxlength="60" placeholder="例如：星耀工作室"></label>' +
          '<label class="field-block compact"><span class="field-label">新店铺品级</span>' +
            '<select class="field-input" id="merchantStoreGrade"><option value="new">新店初到</option><option value="recommended">高评推荐</option><option value="official">官方自营</option></select></label>' +
          '<label class="field-block compact"><span class="field-label">新店铺简介（选填）</span>' +
            '<textarea class="field-textarea compact" id="merchantStoreDesc" rows="2" maxlength="300"></textarea></label>' +
        '</div>',
      confirmLabel: '添加商家',
      onConfirm: function () {
        var username = String(($('#merchantUsername') || {}).value || '').trim();
        var password = String(($('#merchantPassword') || {}).value || '');
        if (username.length < 3 || password.length < 6) {
          setError($('#modalError'), '请填写正确的商家登录名和至少 6 位密码'); return;
        }
        var storeValue = String(($('#merchantStoreSelect') || {}).value || '__new__');
        var payload = { username: username, password: password };
        if (storeValue === '__new__' || !storeValue) {
          var storeName = String(($('#merchantStoreName') || {}).value || '').trim();
          if (!storeName) { setError($('#modalError'), '请填写新店铺名称'); return; }
          payload.storeName = storeName;
          payload.grade = String(($('#merchantStoreGrade') || {}).value || 'new');
          payload.description = String(($('#merchantStoreDesc') || {}).value || '').trim();
        } else {
          payload.storeId = Number(storeValue);
        }
        setModalBusy(true);
        api('POST', '/api/admin/merchants', payload).then(function () {
          closeModal(true);
          toast('商家已添加');
          loadStoresAdmin();
          loadMall();
        }).catch(function (err) {
          if (!auth.token) return;
          setModalBusy(false);
          setError($('#modalError'), errorText(err));
        });
      }
    });
    var select = $('#merchantStoreSelect');
    if (select) select.addEventListener('change', function () {
      var fields = $('#merchantNewStoreFields');
      if (fields) fields.hidden = select.value !== '__new__';
    });
  }

  function openUserCreateModal() {
    openModal({
      title: '添加普通用户',
      bodyHtml: '<label class="field-block compact"><span class="field-label">用户名（3–24 位中文、字母、数字或下划线）</span>' +
          '<input class="field-input" id="newUserName" type="text" maxlength="24" autocomplete="off"></label>' +
        '<label class="field-block compact"><span class="field-label">初始密码（6–128 位）</span>' +
          '<input class="field-input" id="newUserPass" type="password" maxlength="128" autocomplete="new-password"></label>' +
        '<label class="field-block compact"><span class="field-label">邮箱（选填）</span>' +
          '<input class="field-input" id="newUserEmail" type="email" maxlength="120" autocomplete="off"></label>',
      confirmLabel: '添加用户',
      onConfirm: function () {
        var payload = {
          username: String(($('#newUserName') || {}).value || '').trim(),
          password: String(($('#newUserPass') || {}).value || ''),
          email: String(($('#newUserEmail') || {}).value || '').trim()
        };
        setModalBusy(true);
        api('POST', '/api/admin/users', payload).then(function (res) {
          closeModal(true);
          toast('用户已添加，数字 ID：' + ((res && res.user && res.user.publicId) || '已生成'));
          loadUsers();
        }).catch(function (err) {
          if (!auth.token) return;
          setModalBusy(false);
          setError($('#modalError'), errorText(err));
        });
      }
    });
  }

  /* ---------- 库存本（每个管理员独立） ---------- */
  function inventoryProductById(id) {
    var target = String(id || '');
    var items = (inventoryState.data && inventoryState.data.products) || [];
    for (var i = 0; i < items.length; i += 1) {
      if (String(items[i].id) === target) return items[i];
    }
    return null;
  }

  function inventoryYuan(cents) {
    return (Number(cents) || 0) / 100;
  }

  function inventoryCents(yuan) {
    var value = Number(yuan);
    return isFinite(value) ? Math.max(0, Math.round(value * 100)) : 0;
  }

  function inventoryInputMoney(cents) {
    return (Math.max(0, Number(cents) || 0) / 100).toFixed(2);
  }

  function inventoryTabsHtml() {
    var tabs = [
      ['overview', '概览'], ['products', '商品'], ['documents', '单据'], ['reports', '报表']
    ];
    return tabs.map(function (tab) {
      return '<button type="button" class="view-tab' + (inventoryState.tab === tab[0] ? ' active' : '') +
        '" data-action="inventory-tab" data-tab="' + tab[0] + '">' + tab[1] + '</button>';
    }).join('');
  }

  function inventoryShellHtml() {
    return '<section class="hero">' +
        '<p class="hero-eyebrow">玉城 · 管理端 1.46</p>' +
        '<h1>库存本</h1>' +
        '<p>个人库存与出入库记录，按管理员账号隔离保存，所有管理员初始为空。支持导入超凡库存/库存本导出的 JSON 数据。</p>' +
        '<div class="form-actions inventory-hero-actions">' +
          '<button class="primary-btn sm" type="button" data-action="inventory-import">导入库存本数据</button>' +
          '<button class="ghost-btn sm" type="button" data-action="inventory-export">导出备份</button>' +
          '<button class="ghost-btn sm" type="button" data-action="refresh-inventory">刷新</button>' +
        '</div>' +
      '</section>' +
      '<div class="view-tabs inventory-tabs" id="inventoryTabs">' + inventoryTabsHtml() + '</div>' +
      '<div id="inventoryArea"><div class="loading-card">正在加载库存本…</div></div>';
  }

  function inventoryStatCard(label, value, caption, tone) {
    return '<div class="stat-card' + (tone ? ' ' + tone : '') + '">' +
      '<span class="stat-label">' + esc(label) + '</span>' +
      '<span class="stat-value">' + esc(value) + '</span>' +
      '<span class="stat-caption">' + esc(caption) + '</span>' +
    '</div>';
  }

  function inventoryDocumentHtml(doc, allowDelete) {
    var kind = doc.kind === 'out' ? 'out' : 'in';
    var items = doc.items || [];
    var itemText = items.map(function (item) {
      return esc(item.productName || '商品') + ' × ' + esc(item.quantity);
    }).join('，');
    var title = (doc.docNo ? esc(doc.docNo) + ' · ' : '') +
      (kind === 'out' ? '出库' : '入库') + ' · ' +
      esc(doc.partner || (doc.source === 'import' ? '导入' : '未填写往来单位'));
    return '<article class="inventory-doc-card ' + kind + '">' +
      '<div class="inventory-doc-main">' +
        '<div class="product-title"><strong>' + title + '</strong>' +
          '<span class="chip ' + (kind === 'out' ? 'gold' : 'brand') + '">' + esc(money(doc.totalCents)) + '</span>' +
          (doc.void ? '<span class="chip danger-chip">已作废</span>' : '') +
          (doc.source === 'import' ? '<span class="chip muted">导入</span>' : '') +
        '</div>' +
        '<div class="product-meta"><span>' + esc(fmtTime(doc.docDate)) + '</span>' +
          (doc.partyFrom ? '<span>来源：' + esc(doc.partyFrom) + '</span>' : '') +
          '<span>' + esc(itemText || '无明细') + '</span></div>' +
        (doc.note ? '<p class="product-desc">' + esc(doc.note) + '</p>' : '') +
      '</div>' +
      (allowDelete ? '<div class="product-actions"><button class="ghost-btn sm danger-text" type="button" data-action="inventory-doc-delete" data-id="' + esc(doc.id) + '">删除</button></div>' : '') +
    '</article>';
  }

  function inventoryOverviewHtml(data) {
    var stats = data.stats || {};
    var lowStock = data.lowStockProducts || [];
    var recent = data.recentDocuments || [];
    var html = '<section class="stats-grid">' +
      inventoryStatCard('品种数', String(Number(stats.productCount) || 0), '当前库存本商品', '') +
      inventoryStatCard('库存总量', String(Number(stats.totalStock) || 0), '所有商品库存合计', 'good') +
      inventoryStatCard('成本货值', money(stats.costValueCents), '按成本价计算', '') +
      inventoryStatCard('售价货值', money(stats.priceValueCents), '按售价计算', 'good') +
      inventoryStatCard('低库存', String(Number(stats.lowStockCount) || 0), '达到预警值的商品', Number(stats.lowStockCount) ? 'warn' : '') +
      inventoryStatCard('本月入库', money(stats.monthInboundCents), (Number(stats.monthInboundDocs) || 0) + ' 张入库单', '') +
      inventoryStatCard('本月出库', money(stats.monthOutboundCents), (Number(stats.monthOutboundDocs) || 0) + ' 张出库单', '') +
    '</section>';
    if (lowStock.length) {
      html += '<section class="panel"><div class="panel-head"><h2>低库存提醒</h2><span class="tag gold">' + lowStock.length + ' 种</span></div>' +
        '<div class="inventory-low-list">' + lowStock.map(function (item) {
          return '<div class="inventory-low-row"><strong>' + esc(item.name) + '</strong>' +
            '<span>库存 ' + esc(item.stock) + ' ' + esc(item.unit) + ' · 预警值 ' + esc(item.lowStock) + '</span></div>';
        }).join('') + '</div></section>';
    }
    html += '<section class="panel"><div class="panel-head"><h2>最近单据</h2>' +
      '<button class="ghost-btn sm" type="button" data-action="inventory-tab" data-tab="documents">全部单据 →</button></div>';
    if (!recent.length) {
      html += '<div class="empty-card">还没有入库或出库单据。先添加商品，再记录入库/出库。</div>';
    } else {
      html += '<div class="inventory-doc-list">' + recent.map(function (doc) {
        return inventoryDocumentHtml(doc, false);
      }).join('') + '</div>';
    }
    html += '</section>';
    return html;
  }

  function inventoryProductsHtml(data) {
    var query = String(inventoryState.productQuery || '').trim().toLowerCase();
    var items = (data.products || []).filter(function (item) {
      if (!query) return true;
      return String(item.name || '').toLowerCase().indexOf(query) >= 0 ||
        String(item.sku || '').toLowerCase().indexOf(query) >= 0 ||
        String(item.category || '').toLowerCase().indexOf(query) >= 0;
    });
    var html = '<section class="panel"><div class="panel-head"><h2>库存商品（' + (data.products || []).length + '）</h2>' +
      '<button class="primary-btn sm-btn" type="button" data-action="inventory-product-add">＋ 添加商品</button></div>' +
      '<div class="search-row"><input class="field-input" id="inventoryProductSearch" type="search" maxlength="60" placeholder="搜索名称、SKU 或分类" value="' + esc(inventoryState.productQuery) + '"></div>';
    if (!items.length) {
      html += '<div class="empty-card">' + ((data.products || []).length ? '没有匹配的商品。' : '还没有库存商品。添加商品或导入库存本数据后会显示在这里。') + '</div>';
    } else {
      html += '<div class="inventory-product-list">' + items.map(function (item) {
        var low = item.lowStock > 0 && item.stock <= item.lowStock;
        return '<article class="inventory-product-card">' +
          '<div class="inventory-product-main">' +
            '<div class="product-title"><strong>' + esc(item.name) + '</strong>' +
              '<span class="chip muted">' + esc(item.category || '默认') + '</span>' +
              (low ? '<span class="chip danger-chip">低库存</span>' : '') +
            '</div>' +
            '<div class="product-meta"><span>SKU ' + esc(item.sku || '—') + '</span>' +
              (item.spec ? '<span>规格 ' + esc(item.spec) + '</span>' : '') +
              '<span>库存 ' + esc(item.stock) + ' ' + esc(item.unit || '件') + '</span>' +
              '<span>成本 ' + esc(money(item.costCents)) + '</span>' +
              '<span>售价 ' + esc(money(item.priceCents)) + '</span></div>' +
            '<p class="panel-sub">成本货值 ' + esc(money(item.stock * item.costCents)) +
              ' · 售价货值 ' + esc(money(item.stock * item.priceCents)) +
              (item.lowStock > 0 ? ' · 预警值 ' + esc(item.lowStock) : '') +
              (item.note ? ' · ' + esc(item.note) : '') + '</p>' +
          '</div>' +
          '<div class="product-actions">' +
            '<button class="ghost-btn sm" type="button" data-action="inventory-product-accounts" data-id="' + esc(item.id) + '">各账号库存</button>' +
            '<button class="ghost-btn sm" type="button" data-action="inventory-product-edit" data-id="' + esc(item.id) + '">编辑</button>' +
            '<button class="ghost-btn sm danger-text" type="button" data-action="inventory-product-delete" data-id="' + esc(item.id) + '">删除</button>' +
          '</div>' +
        '</article>';
      }).join('') + '</div>';
    }
    html += '</section>';
    return html;
  }

  function inventoryDocumentsHtml(data) {
    var documents = (data.documents || []).filter(function (doc) {
      return inventoryState.kindFilter === 'all' || doc.kind === inventoryState.kindFilter;
    });
    var voidCount = (data.documents || []).filter(function (doc) { return !!doc.void; }).length;
    var html = '<section class="panel"><div class="panel-head"><h2>出入库单据（' + (data.documents || []).length +
      (voidCount ? '，含作废 ' + voidCount : '') + '）</h2>' +
      '<div class="feedback-actions">' +
        '<button class="primary-btn sm" type="button" data-action="inventory-doc-add" data-kind="in">＋ 入库</button>' +
        '<button class="ghost-btn sm" type="button" data-action="inventory-doc-add" data-kind="out">＋ 出库</button>' +
      '</div></div>' +
      '<div class="view-tabs inventory-kind-tabs">' +
        '<button type="button" class="view-tab' + (inventoryState.kindFilter === 'all' ? ' active' : '') + '" data-action="inventory-kind" data-kind="all">全部</button>' +
        '<button type="button" class="view-tab' + (inventoryState.kindFilter === 'in' ? ' active' : '') + '" data-action="inventory-kind" data-kind="in">入库</button>' +
        '<button type="button" class="view-tab' + (inventoryState.kindFilter === 'out' ? ' active' : '') + '" data-action="inventory-kind" data-kind="out">出库</button>' +
      '</div>';
    if (!documents.length) {
      html += '<div class="empty-card">没有符合条件的单据。</div>';
    } else {
      html += '<div class="inventory-doc-list">' + documents.map(function (doc) {
        return inventoryDocumentHtml(doc, true);
      }).join('') + '</div>';
    }
    html += '</section>';
    return html;
  }

  function inventoryReportsHtml(data) {
    var reports = data.reports || {};
    var categories = reports.categories || [];
    var topProducts = reports.topProducts || [];
    var monthly = reports.monthly || [];
    var maxCategory = 0;
    categories.forEach(function (item) {
      maxCategory = Math.max(maxCategory, Number(item.priceValueCents) || 0);
    });
    var html = '<section class="panel"><div class="panel-head"><h2>分类货值占比</h2><span class="tag neutral">按售价</span></div>';
    if (!categories.length) {
      html += '<div class="empty-card">暂无商品分类数据。</div>';
    } else {
      html += '<div class="inventory-report-bars">' + categories.map(function (item) {
        var width = maxCategory > 0 ? Math.round((Number(item.priceValueCents) || 0) / maxCategory * 100) : 0;
        return '<div class="inventory-report-row"><span class="inventory-report-label">' + esc(item.name) + '</span>' +
          '<span class="inventory-report-track"><i style="width:' + width + '%"></i></span>' +
          '<span class="inventory-report-value">' + esc(money(item.priceValueCents)) + ' · ' + esc(item.productCount) + ' 种</span></div>';
      }).join('') + '</div>';
    }
    html += '</section><section class="panel"><div class="panel-head"><h2>商品货值排行</h2><span class="tag neutral">Top 8</span></div>';
    if (!topProducts.length) {
      html += '<div class="empty-card">暂无商品排行数据。</div>';
    } else {
      html += '<div class="inventory-simple-list">' + topProducts.map(function (item, index) {
        return '<div class="inventory-simple-row" role="button" tabindex="0" data-action="inventory-product-accounts" data-id="' + esc(item.id) + '"><span class="inventory-rank">' + (index + 1) + '</span>' +
          '<strong>' + esc(item.name) + '</strong>' +
          '<span>库存 ' + esc(item.stock) + ' · 售价货值 ' + esc(money(item.stock * item.priceCents)) + '</span></div>';
      }).join('') + '</div>';
    }
    html += '</section><section class="panel"><div class="panel-head"><h2>近 6 个月出入库</h2></div>' +
      '<div class="inventory-month-list">' + monthly.map(function (item) {
        return '<div class="inventory-month-row"><strong>' + esc(item.label) + '</strong>' +
          '<span>入库 ' + esc(money(item.inboundCents)) + '（' + esc(item.inboundDocs) + ' 单）</span>' +
          '<span>出库 ' + esc(money(item.outboundCents)) + '（' + esc(item.outboundDocs) + ' 单）</span></div>';
      }).join('') + '</div></section>';
    return html;
  }

  function inventoryAreaHtml() {
    if (inventoryState.loading && !inventoryState.data) return '<div class="loading-card">正在加载库存本…</div>';
    if (inventoryState.error && !inventoryState.data) return '<div class="error-card">' + esc(inventoryState.error) + '</div>';
    var data = inventoryState.data;
    if (!data) return '<div class="loading-card">正在加载库存本…</div>';
    if (inventoryState.tab === 'products') return inventoryProductsHtml(data);
    if (inventoryState.tab === 'documents') return inventoryDocumentsHtml(data);
    if (inventoryState.tab === 'reports') return inventoryReportsHtml(data);
    return inventoryOverviewHtml(data);
  }

  function applyInventory() {
    var tabs = $('#inventoryTabs');
    if (tabs) tabs.innerHTML = inventoryTabsHtml();
    var area = $('#inventoryArea');
    if (area) area.innerHTML = inventoryAreaHtml();
  }

  function loadInventory() {
    var seq = ++inventoryState.seq;
    inventoryState.loading = true;
    inventoryState.error = '';
    if (view === 'inventory') applyInventory();
    return api('GET', '/api/admin/inventory').then(function (data) {
      if (seq !== inventoryState.seq || view !== 'inventory') return;
      inventoryState.loading = false;
      inventoryState.data = data;
      applyInventory();
    }).catch(function (err) {
      if (!auth.token || seq !== inventoryState.seq || view !== 'inventory') return;
      inventoryState.loading = false;
      inventoryState.error = errorText(err);
      applyInventory();
    });
  }

  function showInventory() {
    view = 'inventory';
    setNavActive();
    currentUserId = null;
    currentUser = null;
    currentData = null;
    $('#main').innerHTML = inventoryShellHtml();
    try { window.scrollTo(0, 0); } catch (err) { /* ignore */ }
    loadInventory();
  }

  function openInventoryProductModal(product) {
    var editing = !!product;
    var item = product || {};
    openModal({
      title: editing ? '编辑库存商品' : '添加库存商品',
      bodyHtml: '<div class="field-grid-2">' +
          '<label class="field-block compact"><span class="field-label">商品名称</span>' +
            '<input class="field-input" id="invProductName" type="text" maxlength="120" value="' + esc(item.name || '') + '" placeholder="例如：王者代练券"></label>' +
          '<label class="field-block compact"><span class="field-label">SKU / 编号（选填）</span>' +
            '<input class="field-input" id="invProductSku" type="text" maxlength="80" value="' + esc(item.sku || '') + '"></label>' +
          '<label class="field-block compact"><span class="field-label">规格（选填）</span>' +
            '<input class="field-input" id="invProductSpec" type="text" maxlength="80" value="' + esc(item.spec || '') + '"></label>' +
          '<label class="field-block compact"><span class="field-label">分类</span>' +
            '<input class="field-input" id="invProductCategory" type="text" maxlength="60" value="' + esc(item.category || '默认') + '"></label>' +
          '<label class="field-block compact"><span class="field-label">单位</span>' +
            '<input class="field-input" id="invProductUnit" type="text" maxlength="20" value="' + esc(item.unit || '件') + '"></label>' +
          '<label class="field-block compact"><span class="field-label">成本价（元）</span>' +
            '<input class="field-input" id="invProductCost" type="number" min="0" step="0.01" inputmode="decimal" value="' + esc(inventoryInputMoney(item.costCents)) + '"></label>' +
          '<label class="field-block compact"><span class="field-label">售价（元）</span>' +
            '<input class="field-input" id="invProductPrice" type="number" min="0" step="0.01" inputmode="decimal" value="' + esc(inventoryInputMoney(item.priceCents)) + '"></label>' +
          '<label class="field-block compact"><span class="field-label">低库存预警值</span>' +
            '<input class="field-input" id="invProductLowStock" type="number" min="0" step="1" inputmode="numeric" value="' + esc(Number(item.lowStock) || 0) + '"></label>' +
          (editing ? '' : '<label class="field-block compact"><span class="field-label">初始库存</span>' +
            '<input class="field-input" id="invProductInitialStock" type="number" min="0" step="1" inputmode="numeric" value="0"></label>') +
        '</div>' +
        '<label class="field-block compact"><span class="field-label">备注（选填）</span>' +
          '<input class="field-input" id="invProductNote" type="text" maxlength="300" value="' + esc(item.note || '') + '"></label>' +
        (editing ? '<p class="field-hint">当前库存 ' + esc(item.stock) + ' ' + esc(item.unit || '件') + '，库存数量请通过入库/出库单调整。</p>' : '<p class="field-hint">初始库存会自动生成一张入库单。</p>'),
      confirmLabel: editing ? '保存修改' : '添加商品',
      onConfirm: function () {
        var name = String(($('#invProductName') || {}).value || '').trim();
        if (!name) { setError($('#modalError'), '请填写商品名称'); return; }
        var payload = {
          name: name,
          sku: String(($('#invProductSku') || {}).value || '').trim(),
          spec: String(($('#invProductSpec') || {}).value || '').trim(),
          category: String(($('#invProductCategory') || {}).value || '').trim(),
          unit: String(($('#invProductUnit') || {}).value || '').trim(),
          costCents: inventoryCents(($('#invProductCost') || {}).value),
          priceCents: inventoryCents(($('#invProductPrice') || {}).value),
          lowStock: Math.max(0, Math.floor(Number(($('#invProductLowStock') || {}).value) || 0)),
          note: String(($('#invProductNote') || {}).value || '').trim()
        };
        if (!editing) {
          payload.initialStock = Math.max(0, Math.floor(Number(($('#invProductInitialStock') || {}).value) || 0));
        }
        setModalBusy(true);
        var request = editing
          ? api('PUT', '/api/admin/inventory/products/' + encodeURIComponent(String(item.id)), payload)
          : api('POST', '/api/admin/inventory/products', payload);
        request.then(function () {
          closeModal(true);
          toast(editing ? '商品已保存' : '商品已添加');
          loadInventory();
        }).catch(function (err) {
          if (!auth.token) return;
          setModalBusy(false);
          setError($('#modalError'), errorText(err));
        });
      }
    });
  }

  function openInventoryProductDelete(product) {
    openModal({
      title: '删除库存商品', confirmLabel: '删除', danger: true,
      bodyHtml: '<p>确定删除「' + esc(product.name) + '」吗？历史单据会保留商品名称快照，但该商品不再出现在库存列表中。</p>',
      onConfirm: function () {
        setModalBusy(true);
        api('DELETE', '/api/admin/inventory/products/' + encodeURIComponent(String(product.id))).then(function () {
          closeModal(true);
          toast('商品已删除');
          loadInventory();
        }).catch(function (err) {
          if (!auth.token) return;
          setModalBusy(false);
          setError($('#modalError'), errorText(err));
        });
      }
    });
  }

  function openInventoryAccountsModal(product) {
    var accounts = product.accounts || [];
    var unit = product.unit || '件';
    var accountStock = accounts.reduce(function (sum, row) {
      return sum + (Number(row.quantity) || 0);
    }, 0);
    var html = '<div class="inventory-accounts-summary">' +
      '<div><span class="stat-label">商品</span><strong>' + esc(product.name) + '</strong></div>' +
      '<div><span class="stat-label">库存总量</span><strong>' + esc(product.stock) + ' ' + esc(unit) + '</strong></div>' +
      '<div><span class="stat-label">存在账号</span><strong>' + accounts.length + ' 个</strong></div>' +
    '</div>';
    if (!accounts.length) {
      html += '<div class="empty-card">还没有按账号统计的库存记录。通过入库单填写往来单位/账号、出库单填写发货账号后，这里会显示每个账号持有的库存。</div>';
    } else {
      html += '<div class="inventory-account-list">' + accounts.map(function (row) {
        return '<div class="inventory-account-row"><strong>' + esc(row.account) + '</strong>' +
          '<span>' + esc(row.quantity) + ' ' + esc(unit) + '</span></div>';
      }).join('') + '</div>';
      if (accountStock !== Number(product.stock)) {
        html += '<p class="field-hint">账号合计 ' + esc(accountStock) + ' ' + esc(unit) +
          '，库存总量 ' + esc(product.stock) + ' ' + esc(unit) +
          '；差异可能来自导入时的库存快照或没有填写账号的历史单据。</p>';
      }
    }
    openModal({
      title: product.name + ' · 各账号库存',
      bodyHtml: html,
      confirmLabel: '关闭',
      onConfirm: function () { closeModal(true); }
    });
  }

  function inventoryDocDraftTotal() {
    var draft = inventoryState.docDraft;
    if (!draft) return 0;
    return (draft.lines || []).reduce(function (sum, line) {
      return sum + (Number(line.quantity) || 0) * (Number(line.unitCents) || 0);
    }, 0);
  }

  function inventoryDocLinesHtml() {
    var draft = inventoryState.docDraft;
    if (!draft || !draft.lines.length) {
      return '<div class="section-empty">还没有添加明细。</div>';
    }
    return draft.lines.map(function (line, index) {
      return '<div class="inventory-line-row">' +
        '<span>' + esc(line.productName) + ' × ' + esc(line.quantity) + '</span>' +
        '<span>' + esc(money(line.unitCents)) + ' / ' + esc(line.unit || '件') + ' = ' + esc(money(line.quantity * line.unitCents)) + '</span>' +
        '<button class="link-btn danger-text" type="button" data-action="inventory-doc-remove-line" data-index="' + index + '">移除</button>' +
      '</div>';
    }).join('');
  }

  function refreshInventoryDocLines() {
    var area = $('#invDocLines');
    if (area) area.innerHTML = inventoryDocLinesHtml();
    var total = $('#invDocTotal');
    if (total) total.textContent = money(inventoryDocDraftTotal());
  }

  function inventoryDocDateToday() {
    var now = new Date();
    function p2(n) { return n < 10 ? '0' + n : String(n); }
    return now.getFullYear() + '-' + p2(now.getMonth() + 1) + '-' + p2(now.getDate());
  }

  function openInventoryDocModal(kind) {
    var products = (inventoryState.data && inventoryState.data.products) || [];
    if (!products.length && kind === 'out') {
      toast('还没有商品，无法出库');
      return;
    }
    inventoryState.docDraft = { kind: kind === 'out' ? 'out' : 'in', lines: [] };
    var options = products.map(function (item) {
      return '<option value="' + esc(item.id) + '">' + esc(item.name) +
        '（库存 ' + esc(item.stock) + ' ' + esc(item.unit || '件') + '）</option>';
    }).join('');
    openModal({
      title: kind === 'out' ? '新建出库单' : '新建入库单',
      bodyHtml: '<div class="field-grid-2">' +
          '<label class="field-block compact"><span class="field-label">日期</span>' +
            '<input class="field-input" id="invDocDate" type="date" value="' + inventoryDocDateToday() + '"></label>' +
          '<label class="field-block compact"><span class="field-label">' + (kind === 'out' ? '客户 / 渠道' : '往来单位 / 账号') + '</span>' +
            '<input class="field-input" id="invDocPartner" type="text" maxlength="80" placeholder="选填"></label>' +
          '<label class="field-block compact"><span class="field-label">单号（选填）</span>' +
            '<input class="field-input" id="invDocNo" type="text" maxlength="80" placeholder="例如 RK20261207-001"></label>' +
          '<label class="field-block compact"><span class="field-label">' + (kind === 'out' ? '发货账号' : '来源 / 发货方') + '（选填）</span>' +
            '<input class="field-input" id="invDocPartyFrom" type="text" maxlength="80" placeholder="选填"></label>' +
        '</div>' +
        '<div class="inventory-doc-add-row">' +
          '<label class="field-block compact grow"><span class="field-label">商品</span>' +
            '<select class="field-input" id="invDocProduct">' + (options || '<option value="">暂无商品</option>') + '</select></label>' +
          '<label class="field-block compact"><span class="field-label">数量</span>' +
            '<input class="field-input" id="invDocQty" type="number" min="1" step="1" inputmode="numeric" value="1"></label>' +
          '<label class="field-block compact"><span class="field-label">单价（元）</span>' +
            '<input class="field-input" id="invDocPrice" type="number" min="0" step="0.01" inputmode="decimal" placeholder="默认用' + (kind === 'out' ? '售价' : '成本') + '"></label>' +
          '<button class="ghost-btn sm-btn" type="button" data-action="inventory-doc-add-line">添加明细</button>' +
        '</div>' +
        '<div id="invDocLines" class="inventory-doc-lines">' + inventoryDocLinesHtml() + '</div>' +
        '<div class="mall-order-total"><span>合计</span><strong id="invDocTotal">' + money(0) + '</strong></div>' +
        '<label class="field-block compact"><span class="field-label">备注（选填）</span>' +
          '<input class="field-input" id="invDocNote" type="text" maxlength="300"></label>' +
        '<p class="field-hint">' + (kind === 'out' ? '出库数量不能超过当前库存；提交后会生成出库单并扣减库存。' : '入库会生成入库单并增加库存，同时按本次单价更新加权成本。') + '</p>',
      confirmLabel: kind === 'out' ? '保存出库单' : '保存入库单',
      onConfirm: function () {
        var draft = inventoryState.docDraft;
        if (!draft || !draft.lines.length) {
          setError($('#modalError'), '请至少添加一个商品明细');
          return;
        }
        var payload = {
          kind: draft.kind,
          date: String(($('#invDocDate') || {}).value || ''),
          docNo: String(($('#invDocNo') || {}).value || '').trim(),
          partner: String(($('#invDocPartner') || {}).value || '').trim(),
          partyFrom: String(($('#invDocPartyFrom') || {}).value || '').trim(),
          note: String(($('#invDocNote') || {}).value || '').trim(),
          items: draft.lines.map(function (line) {
            return { productId: line.productId, quantity: line.quantity, unitCents: line.unitCents };
          })
        };
        setModalBusy(true);
        api('POST', '/api/admin/inventory/documents', payload).then(function () {
          closeModal(true);
          toast(draft.kind === 'out' ? '出库单已保存' : '入库单已保存');
          loadInventory();
        }).catch(function (err) {
          if (!auth.token) return;
          setModalBusy(false);
          setError($('#modalError'), errorText(err));
        });
      }
    });
  }

  function inventoryAddDocLine() {
    var draft = inventoryState.docDraft;
    if (!draft) return;
    var select = $('#invDocProduct');
    var productId = select ? select.value : '';
    var product = inventoryProductById(productId);
    if (!product) { setError($('#modalError'), '请选择商品'); return; }
    var quantity = Math.floor(Number(($('#invDocQty') || {}).value) || 0);
    if (!isFinite(quantity) || quantity < 1) { setError($('#modalError'), '数量需为正整数'); return; }
    var priceRaw = String(($('#invDocPrice') || {}).value || '').trim();
    var unitCents = priceRaw === ''
      ? (draft.kind === 'out' ? Number(product.priceCents) : Number(product.costCents)) || 0
      : inventoryCents(priceRaw);
    if (draft.kind === 'out' && quantity > Number(product.stock)) {
      setError($('#modalError'), '库存不足：' + product.name + ' 当前库存 ' + product.stock);
      return;
    }
    draft.lines.push({
      productId: product.id, productName: product.name, unit: product.unit,
      quantity: quantity, unitCents: unitCents
    });
    setError($('#modalError'), '');
    refreshInventoryDocLines();
    var qty = $('#invDocQty'); if (qty) qty.value = '1';
    var price = $('#invDocPrice'); if (price) price.value = '';
  }

  function openInventoryDocDelete(doc) {
    var adjustsStock = !doc.void && (doc.items || []).some(function (item) {
      return item.affectsStock !== false;
    });
    var hint = doc.void
      ? '这张单据已作废，删除后不会调整库存。'
      : (adjustsStock
        ? '删除后会按明细反向调整库存。'
        : '这是导入的历史单据，库存以导入快照为准，删除不会调整当前库存。');
    openModal({
      title: '删除单据', confirmLabel: '删除', danger: true,
      bodyHtml: '<p>确定删除这张' + (doc.kind === 'out' ? '出库' : '入库') + '单吗？' + hint + '</p>',
      onConfirm: function () {
        setModalBusy(true);
        api('DELETE', '/api/admin/inventory/documents/' + encodeURIComponent(String(doc.id))).then(function () {
          closeModal(true);
          toast(adjustsStock ? '单据已删除，库存已调整' : '单据已删除');
          loadInventory();
        }).catch(function (err) {
          if (!auth.token) return;
          setModalBusy(false);
          setError($('#modalError'), errorText(err));
        });
      }
    });
  }

  function openInventoryImportModal() {
    openModal({
      title: '导入库存本数据',
      bodyHtml: '<p class="panel-sub">选择超凡库存/库存本导出的 JSON 文件，或在下方粘贴 JSON。导入只写入当前管理员账号的库存本，不会影响其他管理员和普通用户。</p>' +
        '<label class="field-block compact"><span class="field-label">选择 JSON 文件</span>' +
          '<input class="field-input" id="inventoryImportFile" type="file" accept=".json,application/json,text/plain"></label>' +
        '<label class="field-block compact"><span class="field-label">或粘贴 JSON</span>' +
          '<textarea class="field-textarea" id="inventoryImportText" rows="8" placeholder="粘贴库存本导出的 JSON 内容…"></textarea></label>' +
        '<label class="check-row"><input type="checkbox" id="inventoryImportReplace" checked> 导入前清空当前库存本数据（推荐首次导入）</label>' +
        '<p class="field-hint">支持本系统导出的备份，以及超凡库存导出的 JSON（商品明细 gid、单号、来源、作废状态、规格会保留）。导入后请核对商品数量和库存；作废单据只保留记录，不计入报表和账号库存。</p>',
      confirmLabel: '开始导入',
      onConfirm: function () {
        var text = String(($('#inventoryImportText') || {}).value || '').trim();
        if (!text) { setError($('#modalError'), '请先选择文件或粘贴 JSON'); return; }
        var replace = !!($('#inventoryImportReplace') || {}).checked;
        setModalBusy(true);
        api('POST', '/api/admin/inventory/import', { data: text, replace: replace }).then(function (res) {
          closeModal(true);
          toast('已导入 ' + (res.productCount || 0) + ' 个商品、' + (res.documentCount || 0) +
            ' 张单据' + (res.voidDocumentCount ? '（含作废 ' + res.voidDocumentCount + ' 张）' : '') +
            (res.ignoredItemCount ? '，跳过 ' + res.ignoredItemCount + ' 条未识别明细' : ''));
          loadInventory();
        }).catch(function (err) {
          if (!auth.token) return;
          setModalBusy(false);
          setError($('#modalError'), errorText(err));
        });
      }
    });
  }

  function openInventoryExportModal() {
    api('GET', '/api/admin/inventory/export').then(function (res) {
      var text = JSON.stringify(res, null, 2);
      openModal({
        title: '导出库存本备份',
        bodyHtml: '<p class="panel-sub">这是当前管理员账号的库存本 JSON 备份，只包含你自己的商品和单据。复制后保存为 .json 文件，可在其他管理员账号或个人电脑上留存。</p>' +
          '<label class="field-block compact"><span class="field-label">备份内容</span>' +
            '<textarea class="field-textarea" id="inventoryExportText" rows="12" readonly>' + esc(text) + '</textarea></label>',
        confirmLabel: '复制 JSON',
        onConfirm: function () {
          copyText(text).then(function (ok) {
            closeModal(true);
            toast(ok ? '库存本备份已复制' : '复制失败，请长按内容手动复制');
          });
        }
      });
    }).catch(function (err) { toast(errorText(err)); });
  }

  function handleAction(action, target) {
    if (action === 'switch-view') {
      switchView(target.getAttribute('data-view'));
    } else if (action === 'switch-tab') {
      switchAdminTab(target.getAttribute('data-tab'));
    } else if (action === 'refresh-all') {
      if (view === 'dashboard') showDashboard();
    } else if (action === 'refresh-detail') {
      refreshDetail();
    } else if (action === 'back-dashboard') {
      showDashboard();
    } else if (action === 'open-user') {
      var id = target.getAttribute('data-user-id');
      if (id) openUser(id);
    } else if (action === 'user-class') {
      usersState.classFilter = target.getAttribute('data-class') || 'all';
      usersState.offset = 0;
      loadUsers().catch(function (err) {
        var area = $('#usersArea');
        if (area) area.innerHTML = '<div class="error-card">' + esc(errorText(err)) + '</div>';
      });
    } else if (action === 'page-prev') {
      usersState.offset = Math.max(0, (Number(usersState.offset) || 0) - PAGE_SIZE);
      loadUsers().catch(function (err) { console.error(err); });
    } else if (action === 'page-next') {
      var next = (Number(usersState.offset) || 0) + PAGE_SIZE;
      if (next < (Number(usersState.total) || 0)) {
        usersState.offset = next;
        loadUsers().catch(function (err) { console.error(err); });
      }
    } else if (action === 'read-alerts') {
      api('POST', '/api/admin/alerts/read').then(function () {
        if (!overview) return;
        overview.alerts = (overview.alerts || []).map(function (alert) {
          alert.seen = true;
          return alert;
        });
        overview.unreadAlertCount = 0;
        lastUnread = 0;
        applyOverview();
        toast('已全部标为已读');
      }).catch(function (err) {
        toast(errorText(err));
      });
    } else if (action === 'toggle-alerts') {
      alertExpanded = !alertExpanded;
      var alertArea = $('#alertArea');
      if (alertArea) alertArea.innerHTML = alertAreaHtml();
    } else if (action === 'open-reset') {
      if (currentUser) openResetModal(currentUser);
    } else if (action === 'delete-user') {
      if (currentUser) openDeleteModal(currentUser);
    } else if (action === 'ban-user') {
      if (currentUser) openBanModal(currentUser);
    } else if (action === 'unban-user') {
      if (currentUser) openUnbanModal(currentUser);
    } else if (action === 'send-welfare-to-user') {
      if (currentUser) showWelfare(currentUser);
    } else if (action === 'toggle-nav') {
      toggleNav();
    } else if (action === 'grant-device-registration') {
      var grantUser = $('#deviceGrantUser');
      var grantDelta = $('#deviceGrantDelta');
      var grantUserId = Number(grantUser ? grantUser.value : NaN);
      var grantAdd = Number(grantDelta ? grantDelta.value : NaN);
      if (!isFinite(grantUserId) || Math.floor(grantUserId) !== grantUserId || grantUserId < 1) {
        toast('请填写正确的用户 ID（数字）');
        return;
      }
      if ([1, 2, 3, 5, 10].indexOf(grantAdd) < 0) {
        toast('请选择增加次数');
        return;
      }
      api('POST', '/api/admin/device-registration-grants', {
        userId: grantUserId,
        delta: grantAdd
      }).then(function (res) {
        deviceGrantNotice = '已为用户 ID ' + grantUserId + ' 当前绑定设备增加 ' + grantAdd +
          ' 次注册额度；该设备现在总共可注册 ' + res.effectiveDeviceRegistrationLimit + ' 次（累计额外 ' + res.deviceBonus + ' 次）。';
        applyOverview();
        toast('已增加该设备的注册次数');
      }).catch(function (err) { toast(errorText(err)); });
    } else if (action === 'refresh-guests') {
      loadGuests();
      toast('正在刷新游客用户');
    } else if (action === 'inventory-tab') {
      inventoryState.tab = target.getAttribute('data-tab') || 'overview';
      applyInventory();
    } else if (action === 'inventory-kind') {
      inventoryState.kindFilter = target.getAttribute('data-kind') || 'all';
      applyInventory();
    } else if (action === 'refresh-inventory') {
      loadInventory();
      toast('正在刷新库存本');
    } else if (action === 'inventory-import') {
      openInventoryImportModal();
    } else if (action === 'inventory-export') {
      openInventoryExportModal();
    } else if (action === 'inventory-product-add') {
      openInventoryProductModal(null);
    } else if (action === 'inventory-product-accounts') {
      var accountProduct = inventoryProductById(target.getAttribute('data-id'));
      if (accountProduct) openInventoryAccountsModal(accountProduct);
    } else if (action === 'inventory-product-edit') {
      var invProduct = inventoryProductById(target.getAttribute('data-id'));
      if (invProduct) openInventoryProductModal(invProduct);
    } else if (action === 'inventory-product-delete') {
      var delInvProduct = inventoryProductById(target.getAttribute('data-id'));
      if (delInvProduct) openInventoryProductDelete(delInvProduct);
    } else if (action === 'inventory-doc-add') {
      openInventoryDocModal(target.getAttribute('data-kind') === 'out' ? 'out' : 'in');
    } else if (action === 'inventory-doc-add-line') {
      inventoryAddDocLine();
    } else if (action === 'inventory-doc-remove-line') {
      var lineIndex = Number(target.getAttribute('data-index'));
      if (inventoryState.docDraft && isFinite(lineIndex)) {
        inventoryState.docDraft.lines.splice(lineIndex, 1);
        refreshInventoryDocLines();
      }
    } else if (action === 'inventory-doc-delete') {
      var docId = target.getAttribute('data-id');
      var docItem = null;
      ((inventoryState.data && inventoryState.data.documents) || []).forEach(function (doc) {
        if (String(doc.id) === String(docId)) docItem = doc;
      });
      if (docItem) openInventoryDocDelete(docItem);
    } else if (action === 'feedback-status') {
      feedbackState.status = target.getAttribute('data-status') === 'resolved' ? 'resolved' : 'open';
      loadFeedback();
    } else if (action === 'reply-feedback') {
      var feedbackId = Number(target.getAttribute('data-id'));
      var feedbackItem = null;
      feedbackState.items.forEach(function (item) {
        if (Number(item.id) === feedbackId) feedbackItem = item;
      });
      if (feedbackItem) openFeedbackReplyModal(feedbackItem, target.getAttribute('data-resolve') === '1');
    } else if (action === 'verification-status') {
      verificationState.status = target.getAttribute('data-status') || 'pending';
      loadVerifications();
    } else if (action === 'review-verification') {
      var verificationId = Number(target.getAttribute('data-id'));
      var verificationItem = null;
      verificationState.items.forEach(function (item) {
        if (Number(item.id) === verificationId) verificationItem = item;
      });
      if (verificationItem) openVerificationModal(verificationItem, target.getAttribute('data-approve') === '1');
    } else if (action === 'view-verification-proof') {
      var proofId = Number(target.getAttribute('data-id'));
      var proofItem = null;
      verificationState.items.forEach(function (item) {
        if (Number(item.id) === proofId) proofItem = item;
      });
      if (proofItem) openVerificationProof(proofItem);
    } else if (action === 'search-welfare-users') {
      loadWelfareUsers();
    } else if (action === 'pick-welfare-user') {
      var pickedId = String(target.getAttribute('data-user-id'));
      var picked = null;
      welfareState.results.forEach(function (user) {
        if (String(user.id) === pickedId) picked = user;
      });
      if (picked) {
        welfareState.selected = picked;
        applyWelfareSelected();
      }
    } else if (action === 'clear-welfare-user') {
      welfareState.selected = null;
      applyWelfareSelected();
    } else if (action === 'send-welfare') {
      sendWelfare();
    } else if (action === 'refresh-welfare-log') {
      loadWelfareLog();
    } else if (action === 'create-announcement') {
      createAnnouncement();
    } else if (action === 'refresh-announcements') {
      loadAnnouncements();
    } else if (action === 'delete-announcement') {
      var announcementId = Number(target.getAttribute('data-id'));
      var announcementItem = null;
      announcementState.items.forEach(function (item) {
        if (Number(item.id) === announcementId) announcementItem = item;
      });
      if (announcementItem) openAnnouncementDeleteModal(announcementItem);
    } else if (action === 'mall-tab') {
      var mallTab = target.getAttribute('data-tab');
      mallState.tab = ({ orders: 'orders', stores: 'stores', merchants: 'merchants' })[mallTab] || 'applications';
      var tabs = $('#mallTabs'); if (tabs) tabs.innerHTML = mallTabsHtml();
      var area = $('#mallArea'); if (area) area.innerHTML = mallAreaHtml();
    } else if (action === 'refresh-mall') {
      loadMall();
      toast('正在刷新商城数据');
    } else if (action === 'mall-apply-handle') {
      handleMallItem('application', target.getAttribute('data-id'), target.getAttribute('data-status'));
    } else if (action === 'mall-rename-approve' || action === 'mall-rename-reject') {
      var renameId = target.getAttribute('data-id');
      var renameDecision = action === 'mall-rename-approve' ? 'approve' : 'reject';
      api('POST', '/api/admin/mall-applications/' + encodeURIComponent(String(renameId)) + '/handle', {
        status: 'handled', decision: renameDecision
      }).then(function () {
        toast(renameDecision === 'approve' ? '已通过店铺改名申请' : '已驳回店铺改名申请');
        loadMall();
        loadStoresAdmin();
      }).catch(function (err) { toast(errorText(err)); });
    } else if (action === 'refresh-store-rename') {
      loadStoreRename();
      toast('正在刷新店铺信息');
    } else if (action === 'store-rename-submit') {
      submitStoreRename();
    } else if (action === 'mall-order-handle') {
      handleMallItem('order', target.getAttribute('data-id'), target.getAttribute('data-status'));
    } else if (action === 'store-add') {
      openStoreModal(null);
    } else if (action === 'store-edit') {
      var storeItem = null;
      (storeState.stores || []).forEach(function (s) { if (String(s.id) === String(target.getAttribute('data-id'))) storeItem = s; });
      if (storeItem) openStoreModal(storeItem);
    } else if (action === 'store-delete') {
      var deleteStore = null;
      (storeState.stores || []).forEach(function (s) { if (String(s.id) === String(target.getAttribute('data-id'))) deleteStore = s; });
      if (deleteStore) {
        openModal({
          title: '删除店铺', confirmLabel: '删除', danger: true,
          bodyHtml: '<p>确定删除店铺「' + esc(deleteStore.name) + '」吗？有商品、订单或商家绑定的店铺不能删除。</p>',
          onConfirm: function () {
            setModalBusy(true);
            api('DELETE', '/api/admin/mall-stores/' + encodeURIComponent(String(deleteStore.id))).then(function () {
              closeModal(true); toast('店铺已删除'); loadStoresAdmin(); loadMall();
            }).catch(function (err) {
              if (!auth.token) return;
              setModalBusy(false); setError($('#modalError'), errorText(err));
            });
          }
        });
      }
    } else if (action === 'store-moderate') {
      var moderateStore = null;
      (storeState.stores || []).forEach(function (s) {
        if (String(s.id) === String(target.getAttribute('data-id'))) moderateStore = s;
      });
      var moderateOp = target.getAttribute('data-op') || '';
      if (moderateStore) {
        if (moderateOp === 'ban' || moderateOp === 'limit') {
          openModal({
            title: moderateOp === 'ban' ? '封禁店铺' : '限制下架店铺',
            confirmLabel: moderateOp === 'ban' ? '确认封禁' : '确认下架',
            danger: true,
            bodyHtml: '<p>确定对店铺「' + esc(moderateStore.name) + '」执行' +
              (moderateOp === 'ban' ? '封禁' : '限制下架') + '吗？</p>' +
              '<label class="field-block compact"><span class="field-label">原因（选填）</span>' +
              '<textarea class="field-textarea compact" id="storeModReason" rows="2" maxlength="200" placeholder="将展示给商家"></textarea></label>',
            onConfirm: function () {
              setModalBusy(true);
              api('POST', '/api/admin/mall-stores/' + encodeURIComponent(String(moderateStore.id)) + '/moderation', {
                action: moderateOp,
                reason: String(($('#storeModReason') || {}).value || '').trim()
              }).then(function () {
                closeModal(true);
                toast(moderateOp === 'ban' ? '店铺已封禁' : '店铺已限制下架');
                loadStoresAdmin();
                loadMall();
              }).catch(function (err) {
                if (!auth.token) return;
                setModalBusy(false);
                setError($('#modalError'), errorText(err));
              });
            }
          });
        } else {
          api('POST', '/api/admin/mall-stores/' + encodeURIComponent(String(moderateStore.id)) + '/moderation', {
            action: moderateOp
          }).then(function () {
            toast(moderateOp === 'demote' ? '推荐位已降低' : (moderateOp === 'reset_rank' ? '推荐位已恢复' : '店铺状态已恢复'));
            loadStoresAdmin();
            loadMall();
          }).catch(function (err) { toast(errorText(err)); });
        }
      }
    } else if (action === 'merchant-add') {
      openMerchantModal();
    } else if (action === 'add-user') {
      openUserCreateModal();
    } else if (action === 'orders-refresh') {
      loadOrders(); toast('正在刷新订单');
    } else if (action === 'orders-status') {
      ordersState.status = target.getAttribute('data-status') || 'all';
      loadOrders();
    } else if (action === 'order-op') {
      var orderItem = findOrder(target.getAttribute('data-id'));
      var op = target.getAttribute('data-op') || '';
      if (orderItem && (op === 'ship' || op === 'cancel' || op === 'complete')) openOrderActionModal(orderItem, op);
      else if (orderItem) runSimpleOrderAction(orderItem.id, op);
    } else if (action === 'risk-refresh') {
      loadRisk(); toast('正在刷新风险名单');
    } else if (action === 'risk-status') {
      riskState.status = target.getAttribute('data-status') || 'open';
      loadRisk();
    } else if (action === 'risk-clear') {
      var riskId = target.getAttribute('data-id');
      var clearAction = target.getAttribute('data-action-name') || 'clear';
      api('POST', '/api/admin/risk-users/' + encodeURIComponent(String(riskId)) + '/clear', { action: clearAction }).then(function () {
        toast(clearAction === 'reopen' ? '已恢复待处理' : '已标记为已处理');
        loadRisk();
      }).catch(function (err) { toast(errorText(err)); });
    } else if (action === 'risk-events') {
      var riskItem = null;
      (riskState.items || []).forEach(function (r) { if (String(r.id) === String(target.getAttribute('data-id'))) riskItem = r; });
      if (riskItem) openRiskEvents(riskItem);
    } else if (action === 'logs-refresh') {
      loadLogs(); toast('正在刷新操作日志');
    } else if (action === 'disputes-refresh') {
      loadDisputes(); toast('正在刷新争议');
    } else if (action === 'dispute-status') {
      disputeState.status = target.getAttribute('data-status') || 'open';
      loadDisputes();
    } else if (action === 'dispute-add-evidence') {
      submitDisputeEvidence(target.getAttribute('data-id'));
    } else if (action === 'dispute-resolve') {
      resolveDispute(target.getAttribute('data-id'));
    } else if (action === 'refresh-products') {
      loadProducts();
      toast('正在刷新商品');
    } else if (action === 'open-product-layout') {
      openProductLayoutModal();
    } else if (action === 'layout-up') {
      moveProductLayoutItem(target.getAttribute('data-id'), -1);
    } else if (action === 'layout-down') {
      moveProductLayoutItem(target.getAttribute('data-id'), 1);
    } else if (action === 'layout-preview') {
      productLayoutState.previewed = true;
      refreshProductLayoutModal();
    } else if (action === 'save-mall-service') {
      saveMallService();
    } else if (action === 'add-product') {
      openProductModal(null);
    } else if (action === 'product-order-link') {
      var linkProduct = productById(target.getAttribute('data-id'));
      if (linkProduct) openProductOrderLinkModal(linkProduct);
    } else if (action === 'edit-product') {
      var productItem = productById(target.getAttribute('data-id'));
      if (productItem) openProductModal(productItem);
    } else if (action === 'delete-product') {
      var deleteProductItem = productById(target.getAttribute('data-id'));
      if (deleteProductItem) openProductDelete(deleteProductItem);
    } else if (action === 'view-product-qr') {
      var qrProductItem = productById(target.getAttribute('data-id'));
      if (qrProductItem) openProductQr(qrProductItem);
    } else if (action === 'product-tab') {
      productState.tab = target.getAttribute('data-tab') || 'products';
      var productTabs = $('#productTabs');
      if (productTabs) productTabs.innerHTML = productTabsHtml();
      var productArea = $('#productsArea');
      if (productArea) productArea.innerHTML = productsAreaHtml();
      try { window.scrollTo(0, 0); } catch (err) { /* ignore */ }
    } else if (action === 'inventory-detail') {
      var detailProduct = productById(target.getAttribute('data-id'));
      if (detailProduct) openInventoryDetail(detailProduct);
    } else if (action === 'stock-adjust') {
      openStockAdjustModal(target.getAttribute('data-product-id'), target.getAttribute('data-account-id'));
    } else if (action === 'stock-detail-add') {
      addStockFromDetail(target.getAttribute('data-product-id'));
    } else if (action === 'open-stock-import') {
      openStockImportModal();
    } else if (action === 'add-stock-account') {
      addStockAccount();
    } else if (action === 'edit-stock-account') {
      var editAccount = stockAccountById(target.getAttribute('data-id'));
      if (editAccount) openStockAccountModal(editAccount);
    } else if (action === 'delete-stock-account') {
      var deleteAccount = stockAccountById(target.getAttribute('data-id'));
      if (deleteAccount) openStockAccountDelete(deleteAccount);
    } else if (action === 'remove-product-image') {
      removeProductImageFromModal();
    } else if (action === 'remove-product-qr') {
      removeProductQrFromModal();
    } else if (action === 'refresh-bans') {
      loadBans();
      toast('正在刷新封禁记录');
    } else if (action === 'ban-status') {
      banState.status = target.getAttribute('data-status') || 'active';
      loadBans();
    } else if (action === 'ban-release') {
      var releaseBan = null;
      (banState.items || []).forEach(function (item) {
        if (String(item.id) === String(target.getAttribute('data-id'))) releaseBan = item;
      });
      if (releaseBan) openBanActionModal(releaseBan, 'release');
    } else if (action === 'ban-reject') {
      var rejectBan = null;
      (banState.items || []).forEach(function (item) {
        if (String(item.id) === String(target.getAttribute('data-id'))) rejectBan = item;
      });
      if (rejectBan) openBanActionModal(rejectBan, 'reject');
    } else if (action === 'support-refresh') {
      supportRefresh();
      toast('正在刷新客服数据');
    } else if (action === 'support-tab') {
      switchSupportTab(target.getAttribute('data-tab'));
    } else if (action === 'support-status') {
      supportAdminState.status = target.getAttribute('data-status') || 'active';
      supportAdminState.currentId = null;
      supportAdminState.current = null;
      loadSupportThreads();
    } else if (action === 'support-open-thread') {
      openSupportThread(target.getAttribute('data-id'));
    } else if (action === 'support-back') {
      backSupportThreads();
    } else if (action === 'support-reply') {
      sendSupportReply();
    } else if (action === 'support-close-thread') {
      closeSupportThread(target.getAttribute('data-id'));
    } else if (action === 'support-keyword-new') {
      supportAdminState.keywordEditingId = null;
      supportAdminState.keywordDraft = null;
      renderSupportArea();
    } else if (action === 'support-keyword-save') {
      saveSupportKeyword();
    } else if (action === 'support-keyword-edit') {
      editSupportKeyword(target.getAttribute('data-id'));
    } else if (action === 'support-keyword-delete') {
      deleteSupportKeyword(target.getAttribute('data-id'));
    } else if (action === 'support-save-settings') {
      saveSupportSettings();
    } else if (action === 'support-save-contacts') {
      saveSupportContacts();
    } else if (action === 'support-human-online') {
      setSupportHumanOnline(target.getAttribute('data-online') === '1');
    } else if (action === 'change-my-password') {
      openChangePasswordModal();
    } else if (action === 'logout') {
      doLogout();
    }
  }

  function bind() {
    document.addEventListener('click', function () { requestAdminNotificationPermission(); });
    document.addEventListener('click', function (event) {
      var raw = event.target;
      var link = raw && raw.closest ? raw.closest('#openMallPreview') : null;
      if (!link) return;
      if (!/JingjiDadanAdmin\//.test(navigator.userAgent || '')) return;
      event.preventDefault();
      var previewUrl = window.location.origin + '/?tab=mall&preview=1';
      if (window.__native && typeof window.__native.openUrl === 'function') {
        window.__native.openUrl(previewUrl);
        return;
      }
      copyText(previewUrl).then(function (ok) {
        toast(ok ? '预览链接已复制，请到手机浏览器打开' : '请在手机浏览器打开商城预览');
      });
    });
    document.addEventListener('click', function (event) {
      var raw = event.target;
      var target = raw && raw.closest ? raw : null;
      if (!target) return;
      var close = target.closest('[data-modal-close]');
      if (close) {
        closeModal(false);
        return;
      }
      var actionEl = target.closest('[data-action]');
      var loginRoleEl = target.closest('[data-login-role]');
      if (loginRoleEl) {
        setLoginRole(loginRoleEl.getAttribute('data-login-role'));
        return;
      }
      if (actionEl) handleAction(actionEl.getAttribute('data-action'), actionEl);
    });

    var loginBtn = $('#loginBtn');
    if (loginBtn) loginBtn.addEventListener('click', submitLogin);

    var modalConfirm = $('#modalConfirm');
    if (modalConfirm) modalConfirm.addEventListener('click', confirmModal);

    document.addEventListener('input', function (event) {
      if (event.target && event.target.id === 'usersSearch') {
        listQuery = String(event.target.value || '').trim();
        scheduleSearch();
      } else if (event.target && event.target.id === 'feedbackSearch') {
        feedbackState.q = String(event.target.value || '').trim();
        scheduleFeedbackSearch();
      } else if (event.target && event.target.id === 'welfareUserSearch') {
        scheduleWelfareSearch();
      } else if (event.target && event.target.id === 'riskSearch') {
        riskState.q = String(event.target.value || '').trim();
        if (riskState.searchTimer) clearTimeout(riskState.searchTimer);
        riskState.searchTimer = setTimeout(function () { loadRisk(); }, 350);
      } else if (event.target && event.target.id === 'logSearch') {
        logState.q = String(event.target.value || '').trim();
        if (logState.searchTimer) clearTimeout(logState.searchTimer);
        logState.searchTimer = setTimeout(function () { loadLogs(); }, 350);
      } else if (event.target && event.target.id === 'guestsSearch') {
        guestsState.q = String(event.target.value || '').trim();
        scheduleGuestsSearch();
      } else if (event.target && event.target.id === 'inventoryProductSearch') {
        inventoryState.productQuery = String(event.target.value || '');
        var invArea = $('#inventoryArea');
        if (invArea) {
          invArea.innerHTML = inventoryAreaHtml();
          var invInput = $('#inventoryProductSearch');
          if (invInput) {
            invInput.focus();
            try { invInput.setSelectionRange(invInput.value.length, invInput.value.length); } catch (err) { /* ignore */ }
          }
        }
      }
    });

    document.addEventListener('change', function (event) {
      if (!event.target) return;
      if (event.target.hasAttribute && event.target.hasAttribute('data-layout-position')) {
        moveProductLayoutItemToPosition(
          event.target.getAttribute('data-layout-id'),
          event.target.value
        );
        return;
      }
      if (event.target.id === 'layoutDisplayLimit') {
        setProductLayoutDisplayLimit(event.target.value);
        var normalized = String(productLayoutState.displayLimit || 0);
        if (event.target.value !== normalized) event.target.value = normalized;
        return;
      }
      if (event.target.getAttribute && event.target.getAttribute('data-admin-dispute-image')) {
        var did = event.target.getAttribute('data-admin-dispute-image');
        var file = event.target.files && event.target.files[0];
        if (!file) return;
        compressImageFile(file, 1200, 1024 * 1024).then(function (dataUrl) {
          if (!disputeState.evidenceImages) disputeState.evidenceImages = {};
          disputeState.evidenceImages[String(did)] = dataUrl;
          var area = $('#disputesArea'); if (area) area.innerHTML = disputesAreaHtml();
        }).catch(function (err) { toast(err && err.message ? err.message : '图片处理失败'); });
        return;
      }
      if (event.target.getAttribute && event.target.getAttribute('data-order-status')) {
        var orderId = event.target.getAttribute('data-order-status');
        var nextStatus = String(event.target.value || 'pending');
        api('POST', '/api/admin/mall-orders/' + encodeURIComponent(String(orderId)) + '/handle', {
          status: nextStatus
        }).then(function () {
          toast('订单状态已更新');
          loadMall();
        }).catch(function (err) {
          toast(errorText(err));
          loadMall();
        });
        return;
      }
      if (event.target.id === 'welfareBroadcast') {
        var targetBox = $('#welfareTargetBox');
        if (targetBox) targetBox.hidden = !!event.target.checked;
      } else if (event.target.id === 'logCategoryFilter') {
        logState.category = String(event.target.value || '');
        loadLogs();
      } else if (event.target.id === 'logLevelFilter') {
        logState.level = String(event.target.value || '');
        loadLogs();
      } else if (event.target.id === 'inventoryImportFile') {
        var importFile = event.target.files && event.target.files[0];
        if (!importFile) return;
        var reader = new FileReader();
        reader.onload = function () {
          var textArea = $('#inventoryImportText');
          if (textArea) textArea.value = String(reader.result || '');
        };
        reader.onerror = function () { toast('读取文件失败'); };
        reader.readAsText(importFile);
      } else if (event.target.id === 'invDocProduct') {
        var docProduct = inventoryProductById(event.target.value);
        var draft = inventoryState.docDraft;
        var priceInput = $('#invDocPrice');
        if (docProduct && draft && priceInput) {
          priceInput.value = inventoryInputMoney(draft.kind === 'out' ? docProduct.priceCents : docProduct.costCents);
        }
      } else if (event.target.id === 'banPreset') {
        var select = event.target;
        var option = null;
        for (var i = 0; i < select.options.length; i += 1) {
          if (select.options[i].value === select.value) { option = select.options[i]; break; }
        }
        if (option && select.value) {
          var amount = $('#banAmount');
          var unit = $('#banUnit');
          var reason = $('#banReason');
          var seconds = Number(option.getAttribute('data-seconds')) || 60;
          if (amount) amount.value = seconds;
          if (unit) unit.value = '1';
          if (reason) reason.value = option.getAttribute('data-reason') || '';
        }
      }
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        if (modalState) {
          closeModal(false);
          event.preventDefault();
        }
      }
      if (event.key !== 'Enter' || !event.target) return;
      if (event.target.id === 'loginUser') {
        event.preventDefault();
        var pass = $('#loginPass');
        if (pass) pass.focus();
      } else if (event.target.id === 'loginPass') {
        event.preventDefault();
        submitLogin();
      } else if (event.target.id === 'logout') {
        /* 不会出现，占位避免误处理 */
      }
    });

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && auth.token) {
        api('GET', '/api/admin/overview').then(function (data) {
          if (!auth.token) return;
          overview = data;
          lastUnread = Number(data.unreadAlertCount) || 0;
          if (view === 'dashboard') applyOverview();
          setLive('已更新 ' + clockText());
          schedulePoll();
        }).catch(function () {
          if (auth.token) setLive('自动刷新失败，稍后重试');
        });
      }
    });
  }

  window.__adminPollOrders = pollNewOrdersForNotify;

  function init() {
    blockLongPressSelectionMenu();
    bind();
    setNavOpen(window.innerWidth > 760);
    var saved = readAuth();
    if (saved && typeof saved.token === 'string' && saved.token.length >= 20) {
      auth = {
        token: saved.token,
        username: String(saved.username || ''),
        role: String(saved.role || 'admin'),
        publicId: String(saved.publicId || ''),
        storeId: Number(saved.storeId) || 0,
        storeName: String(saved.storeName || '')
      };
      showApp();
      startOrderNotifyPoll();
      if (auth.role === 'merchant') showOrders(); else showDashboard();
    } else {
      showLogin('');
    }
  }

  window.__adminBack = function () {
    try {
      if (modalState) {
        if (modalState.busy) return true;
        closeModal(false);
        return true;
      }
      if (view === 'detail') {
        showDashboard();
        return true;
      }
      if (view !== 'dashboard') {
        if (auth.role === 'merchant') showOrders(); else showDashboard();
        return true;
      }
      return false;
    } catch (err) {
      return false;
    }
  };

  init();
})();
