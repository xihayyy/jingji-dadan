/* 鲸记·打单 —— 页面交互 */
(function () {
  'use strict';

  var L = window.LedgerLogic;
  var APP_VERSION = '1.6.0';
  var GITHUB_OWNER = 'xihayyy';
  var GITHUB_REPO = 'jingji-dadan';
  var GITHUB_REPO_URL = 'https://github.com/' + GITHUB_OWNER + '/' + GITHUB_REPO;
  var RELEASES_URL = GITHUB_REPO_URL + '/releases';
  var PUBLIC_BASE_URL = 'https://jingji-dadan.go.altare.global';
  var OPEN_URL = PUBLIC_BASE_URL + '/open';
  var DEVICE_ID_KEY = 'jingji.device.v1';
  var GUEST_FIRST_USE_KEY = 'jingji.guest.firstUse.v1';
  var FEEDBACK_TICKETS_KEY = 'jingji.feedback.tickets.v1';
  var ANNOUNCEMENT_DISMISS_KEY = 'jingji.announcements.dismissed.v1';
  var BADGE_LABELS = { user: '普通用户', booster: '打手', gold: '黄金打手', god: '战神打手', admin: '管理员' };
  var BADGE_ORDER = ['booster', 'gold', 'god', 'admin'];
  var LATEST_RELEASE_API = 'https://api.github.com/repos/' + GITHUB_OWNER + '/' + GITHUB_REPO + '/releases/latest';
  var LICENSE_URL = GITHUB_REPO_URL + '/blob/main/LICENSE';
  var AUTO_UPDATE_KEY = 'jingji.autoUpdate';
  var LAST_UPDATE_CHECK_KEY = 'jingji.lastUpdateCheck';
  var LAST_CHANNEL_KEY = 'jingji.lastChannel';
  var UPDATE_INTERVAL = 24 * 60 * 60 * 1000;
  var AUTH_KEY = 'jingji.auth.v1';
  var SYNC_KEY = 'jingji.sync.v1';
  var SYNC_POLL_MS = 5000;
  var API_BASE = '';
  try {
    if (window.__native && typeof window.__native.apiBase === 'function') {
      API_BASE = String(window.__native.apiBase() || '').replace(/\/+$/, '');
    }
  } catch (err) {
    API_BASE = '';
  }

  if (!L) {
    document.body.innerHTML = '<p style="padding:24px;font-family:sans-serif">页面数据模块没有加载成功，请重新打开应用。</p>';
    return;
  }

  function $(sel, root) {
    return (root || document).querySelector(sel);
  }

  function $$(sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  var ICONS = {
    edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L18.5 9.5a1.4 1.4 0 0 0 0-2l-2-2a1.4 1.4 0 0 0-2 0L4 16v4Z"/><path d="m12.5 7.5 4 4"/></svg>',
    chevron: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>',
    export: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4"/><path d="m8 8 4-4 4 4"/><path d="M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/></svg>',
    import: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11"/><path d="m8 11 4 4 4-4"/><path d="M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/></svg>',
    trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16"/><path d="M9 7V5h6v2"/><path d="m6 7 1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12"/><path d="M10 11v6M14 11v6"/></svg>',
    reset: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11a8 8 0 1 1 2.3 5.7"/><path d="M4 5v6h6"/></svg>',
    info: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/></svg>'
  };

  var ui = {
    tab: 'ledger',
    ledgerUser: '',
    statsUser: '',
    lastUser: 'u1',
    statsMode: 'month',
    lastChannel: ''
  };

  var state = null;
  var currentMonth = L.currentMonth();
  var weekAnchor = L.todayYmd();
  var overlays = {};
  var toastTimer = null;
  var confirmAction = null;

  var recordDraft = null;
  var recordEditingId = null;
  var recordDirty = false;

  var couponDraft = null;
  var couponEditingId = null;
  var couponFromRecord = false;
  var USER_TONES = ['u1', 'u2', 'u3', 'u4', 'u5', 'u6'];

  var marketDraft = null;
  var marketEditingId = null;
  var marketFromRecord = false;

  var userEditingId = null;
  var userFromRecord = false;
  var calcCtx = null;
  var queryDraft = { q: '', start: '', end: '', userId: '', channel: '', channelType: '' };
  var updateState = { checking: false, checked: false, latest: null, error: '', downloaded: false };
  var profileMode = 'view';
  var profileDraft = null;
  var forgotBusy = false;
  var forgotMode = 'dl';

  var auth = authDefaults();
  var sync = {
    lastVersion: 0,
    lastHash: '',
    lastSyncAt: 0,
    status: 'idle',
    message: '',
    dirty: false,
    localSeq: 0,
    pushing: false,
    pushAgain: false,
    pushTimer: null,
    pollTimer: null
  };
  var accountBusy = false;
  var confirmCancelAction = null;
  var meta = {
    deviceRegistrationLimit: 2,
    guestTrialDays: 3,
    feedbackCategories: ['功能建议', '问题反馈', '账号问题', '认证问题', '违规举报', '其他'],
    badges: []
  };
  var announcements = [];
  var announcementsLoaded = false;
  var messagesState = { items: [], unreadCount: 0, loading: false, loaded: false, open: false, mailConfigured: false, error: '' };
  var feedbackState = { items: [], loading: false, loaded: false, submitting: false, error: '', open: false, category: '', content: '', contact: '', notice: '', retentionHours: 168 };
  var verificationState = { items: [], thresholds: {}, loading: false, loaded: false, applying: false, badge: '', error: '', notice: '' };
  var communityState = { section: 'forum', posts: [], loading: false, loaded: false, error: '', openPost: null, replies: [], detailLoading: false, busy: false, composerOpen: false, newTitle: '', newContent: '', replyDraft: '', error: '' };
  var perfState = { supported: [], refreshRates: [], currentRate: 0, mode: '', loading: false, error: '' };
  var mallState = { applyOpen: false, applying: false, notice: '', error: '', orderProduct: '', orderBusy: false, orderError: '', myOrders: [], ordersLoaded: false, loading: false };

  /* ---------- 基础 ---------- */
  function showToast(message) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      el.classList.remove('show');
    }, 2400);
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

  function openOverlay(name) {
    var el = overlays[name];
    if (!el) return;
    el.classList.add('open');
    el.setAttribute('aria-hidden', 'false');
  }

  function closeOverlay(name) {
    var el = overlays[name];
    if (!el) return;
    el.classList.remove('open');
    el.setAttribute('aria-hidden', 'true');
  }

  function authDefaults() {
    return {
      token: '', username: '', role: 'user', badge: 'user', badgeLabel: BADGE_LABELS.user,
      vipUntil: '', vipActive: false, unreadMessages: 0
    };
  }

  function applyAuthProfile(res) {
    if (!res || typeof res !== 'object') return;
    if (res.username) auth.username = String(res.username);
    if (res.role) auth.role = String(res.role);
    if (res.badge) auth.badge = String(res.badge);
    if (res.badgeLabel) auth.badgeLabel = String(res.badgeLabel);
    if (auth.role === 'admin') auth.badge = 'admin';
    if (!auth.badge) auth.badge = 'user';
    if (!auth.badgeLabel) auth.badgeLabel = BADGE_LABELS[auth.badge] || BADGE_LABELS.user;
    if (res.vipUntil !== undefined) auth.vipUntil = String(res.vipUntil || '');
    if (res.vipActive !== undefined) auth.vipActive = !!res.vipActive;
    if (res.unreadMessages !== undefined) auth.unreadMessages = Number(res.unreadMessages) || 0;
  }

  function badgeLabelOf(badge) {
    return BADGE_LABELS[String(badge || 'user')] || BADGE_LABELS.user;
  }

  function badgeClassOf(badge) {
    badge = String(badge || 'user');
    if (badge === 'admin') return 'badge-admin';
    if (badge === 'god') return 'badge-god';
    if (badge === 'gold') return 'badge-gold';
    if (badge === 'booster') return 'badge-booster';
    return 'badge-user';
  }

  function badgeHtml(badge, label) {
    badge = String(badge || 'user');
    return '<span class="user-badge ' + badgeClassOf(badge) + '">' + esc(label || badgeLabelOf(badge)) + '</span>';
  }

  function vipActiveNow() {
    if (auth.vipActive) return true;
    var until = Date.parse(auth.vipUntil || '');
    return isFinite(until) && until > Date.now();
  }

  function vipText() {
    if (!isLoggedIn()) return '登录后查看 VIP';
    if (!auth.vipUntil) return '未开通 VIP';
    var text = 'VIP 有效期至 ' + String(auth.vipUntil).replace('T', ' ').replace(/\.\d+Z$|Z$/, ' UTC');
    return vipActiveNow() ? text : 'VIP 已到期（' + text.replace('VIP 有效期至 ', '') + '）';
  }

  function guestTrialDays() {
    var days = Number(meta.guestTrialDays);
    return days > 0 && days <= 365 ? Math.floor(days) : 3;
  }

  function guestFirstUse() {
    var saved = Number(safeStorageGet(GUEST_FIRST_USE_KEY));
    if (!saved || !isFinite(saved) || saved <= 0) {
      saved = Date.now();
      safeStorageSet(GUEST_FIRST_USE_KEY, String(saved));
    }
    return saved;
  }

  function guestExpired() {
    if (isLoggedIn()) return false;
    return Date.now() - guestFirstUse() >= guestTrialDays() * 24 * 60 * 60 * 1000;
  }

  function guestDaysLeft() {
    var left = guestTrialDays() * 24 * 60 * 60 * 1000 - (Date.now() - guestFirstUse());
    if (left <= 0) return 0;
    return Math.max(1, Math.ceil(left / (24 * 60 * 60 * 1000)));
  }

  function guestBlockedMessage() {
    return '游客体验期已结束。请登录或注册账号后继续记账；现有记录仍可查看和导出备份。';
  }

  function blockIfGuestExpired() {
    if (!guestExpired()) return false;
    showToast(guestBlockedMessage());
    if (ui.tab === 'me') renderMe();
    return true;
  }

  function guestNoticeBanner() {
    if (isLoggedIn()) return '';
    if (guestExpired()) {
      return '<div class="guest-banner is-expired"><strong>游客体验期已结束</strong>' +
        '<span>请登录或注册账号后继续记账；现有记录仍可查看和导出。</span>' +
        '<button class="text-btn brand" type="button" data-action="switch-me">登录 / 注册</button></div>';
    }
    return '<div class="guest-banner"><strong>游客体验中</strong>' +
      '<span>剩余约 ' + guestDaysLeft() + ' 天 · 登录后可云同步，新账号赠 7 天 VIP。</span>' +
      '<button class="text-btn brand" type="button" data-action="switch-me">登录 / 注册</button></div>';
  }

  function getDeviceId() {
    var stored = '';
    try { stored = String(window.localStorage.getItem(DEVICE_ID_KEY) || ''); } catch (err) { stored = ''; }
    if (/^[A-Za-z0-9_.:-]{8,128}$/.test(stored)) return stored;
    var made = '';
    try {
      if (window.__native && typeof window.__native.deviceId === 'function') {
        made = String(window.__native.deviceId() || '');
      }
    } catch (err) { made = ''; }
    if (!/^[A-Za-z0-9_.:-]{8,128}$/.test(made)) {
      var rand = '';
      try {
        var bytes = new Uint8Array(16);
        if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(bytes);
        else for (var i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
        for (var j = 0; j < bytes.length; j++) rand += ('0' + bytes[j].toString(16)).slice(-2);
      } catch (err) {
        rand = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2) + Date.now().toString(36);
      }
      made = 'web-' + rand;
    }
    made = made.slice(0, 128);
    try { window.localStorage.setItem(DEVICE_ID_KEY, made); } catch (err) { /* ignore */ }
    return made;
  }

  function loadState() {
    try {
      var raw = window.localStorage.getItem(L.STORAGE_KEY);
      if (raw) return L.normalizeState(JSON.parse(raw));
    } catch (err) {
      window.setTimeout(function () { showToast('本机数据读取失败，已使用初始数据'); }, 300);
    }
    return L.createDefaultState();
  }

  function saveState() {
    try {
      window.localStorage.setItem(L.STORAGE_KEY, JSON.stringify(state));
      scheduleAccountPush();
      return true;
    } catch (err) {
      showToast('保存失败：本机存储空间可能不足');
      return false;
    }
  }

  /* ---------- 账号与云同步 ---------- */
  function isLoggedIn() {
    return !!auth.token;
  }

  function readJsonStorage(key) {
    try {
      var raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (err) {
      return null;
    }
  }

  function safeStorageRemove(key) {
    try { window.localStorage.removeItem(key); } catch (err) { /* ignore */ }
  }

  function restoreAuth() {
    auth = authDefaults();
    sync.lastVersion = 0;
    sync.lastHash = '';
    sync.lastSyncAt = 0;
    var saved = readJsonStorage(AUTH_KEY);
    if (!saved || typeof saved.token !== 'string' || saved.token.length < 20) return;
    auth = authDefaults();
    auth.token = saved.token;
    auth.username = String(saved.username || '');
    auth.role = String(saved.role || '');
    auth.badge = String(saved.badge || '');
    auth.badgeLabel = String(saved.badgeLabel || BADGE_LABELS[auth.badge] || '');
    auth.vipUntil = String(saved.vipUntil || '');
    auth.vipActive = !!saved.vipActive;
    auth.unreadMessages = Number(saved.unreadMessages) || 0;
    var meta = readJsonStorage(SYNC_KEY);
    if (meta && meta.username === auth.username) {
      sync.lastVersion = Number(meta.lastVersion) || 0;
      sync.lastHash = typeof meta.lastHash === 'string' ? meta.lastHash : '';
      sync.lastSyncAt = Number(meta.lastSyncAt) || 0;
    }
  }

  function storeAuth() {
    try {
      if (auth.token) {
        window.localStorage.setItem(AUTH_KEY, JSON.stringify({
          token: auth.token, username: auth.username, role: auth.role, badge: auth.badge,
          badgeLabel: auth.badgeLabel, vipUntil: auth.vipUntil, vipActive: auth.vipActive,
          unreadMessages: auth.unreadMessages
        }));
      } else {
        window.localStorage.removeItem(AUTH_KEY);
      }
    } catch (err) { /* ignore */ }
  }

  function persistSyncMeta() {
    if (!isLoggedIn()) return;
    try {
      window.localStorage.setItem(SYNC_KEY, JSON.stringify({
        username: auth.username,
        lastVersion: sync.lastVersion,
        lastHash: sync.lastHash,
        lastSyncAt: sync.lastSyncAt
      }));
    } catch (err) { /* ignore */ }
  }

  function stateFingerprint() {
    var text = JSON.stringify(state);
    var hash = 5381;
    for (var i = 0; i < text.length; i++) {
      hash = ((hash * 33) ^ text.charCodeAt(i)) | 0;
    }
    return (hash >>> 0).toString(36) + ':' + text.length;
  }

  function apiRequest(method, path, body) {
    var headers = { 'Accept': 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (auth.token) headers['Authorization'] = 'Bearer ' + auth.token;
    var init = { method: method, headers: headers, cache: 'no-store' };
    if (body !== undefined) init.body = JSON.stringify(body);
    return fetch(API_BASE + path, init).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (err) { data = null; }
        if (!res.ok) {
          var error = new Error((data && data.error) || ('请求失败（' + res.status + '）'));
          error.status = res.status;
          error.payload = data;
          error.code = (data && data.code) || '';
          throw error;
        }
        return data || {};
      });
    }, function () {
      var offlineError = new Error('无法连接服务器');
      offlineError.offline = true;
      throw offlineError;
    });
  }

  function apiErrorText(err) {
    if (err && err.status) return err.message || '请求失败，请稍后再试';
    return '无法连接账号服务器，请检查网络后重试';
  }

  function agoText(timestamp) {
    var seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
    if (seconds < 10) return '刚刚';
    if (seconds < 60) return seconds + ' 秒前';
    if (seconds < 3600) return Math.floor(seconds / 60) + ' 分钟前';
    if (seconds < 86400) return Math.floor(seconds / 3600) + ' 小时前';
    return Math.floor(seconds / 86400) + ' 天前';
  }

  function syncStatusText() {
    if (!isLoggedIn()) return '';
    if (sync.status === 'syncing' || sync.pushing) return '正在同步…';
    if (sync.status === 'error') return '同步失败' + (sync.message ? '：' + sync.message : '') + '，会自动重试';
    if (sync.status === 'offline') return '网络不可用，恢复后会自动重试';
    if (sync.status === 'synced') return '已同步' + (sync.lastSyncAt ? ' · ' + agoText(sync.lastSyncAt) : '');
    if (sync.status === 'expired') return '登录已过期';
    return '已登录，等待同步';
  }

  function updateSyncUi() {
    var statusEl = document.querySelector('#syncStatus');
    if (statusEl) statusEl.textContent = syncStatusText();
    var button = document.querySelector('#syncNowBtn');
    if (button) button.disabled = !!sync.pushing;
  }

  function scheduleAccountPush() {
    if (!isLoggedIn()) return;
    sync.localSeq += 1;
    sync.dirty = true;
    if (sync.pushTimer) window.clearTimeout(sync.pushTimer);
    sync.pushTimer = window.setTimeout(function () {
      sync.pushTimer = null;
      pushState();
    }, 600);
    updateSyncUi();
  }

  function pushState() {
    if (!isLoggedIn()) return Promise.resolve();
    if (sync.pushing) {
      sync.pushAgain = true;
      return Promise.resolve();
    }
    if (sync.pushTimer) {
      window.clearTimeout(sync.pushTimer);
      sync.pushTimer = null;
    }
    var token = auth.token;
    var seq = sync.localSeq;
    var payload = JSON.stringify({ data: state });
    var fingerprint = stateFingerprint();
    sync.pushing = true;
    sync.pushAgain = false;
    sync.status = 'syncing';
    sync.message = '';
    updateSyncUi();
    return fetch(API_BASE + '/api/data', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'Authorization': 'Bearer ' + token
      },
      body: payload,
      cache: 'no-store',
      keepalive: payload.length < 15000
    }).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (err) { data = null; }
        if (!res.ok) {
          var error = new Error((data && data.error) || ('同步失败（' + res.status + '）'));
          error.status = res.status;
          throw error;
        }
        return data || {};
      });
    }).then(function (data) {
      if (!isLoggedIn() || auth.token !== token) return;
      sync.lastVersion = Number(data.version) || 0;
      sync.lastSyncAt = Date.now();
      sync.status = 'synced';
      sync.message = '';
      if (seq === sync.localSeq) {
        sync.dirty = false;
        sync.lastHash = fingerprint;
      } else {
        sync.pushAgain = true;
      }
      persistSyncMeta();
      updateSyncUi();
    }).catch(function (err) {
      if (!isLoggedIn() || auth.token !== token) return;
      if (err && err.status === 401) {
        sessionExpired();
        return;
      }
      if (err && err.status) {
        sync.status = 'error';
        sync.message = err.message || '服务器错误';
      } else {
        sync.status = 'offline';
        sync.message = '';
      }
      updateSyncUi();
    }).then(function () {
      sync.pushing = false;
      if (sync.pushAgain && isLoggedIn()) {
        sync.pushAgain = false;
        return pushState();
      }
      updateSyncUi();
    });
  }

  function stopAccountSync() {
    if (sync.pushTimer) {
      window.clearTimeout(sync.pushTimer);
      sync.pushTimer = null;
    }
    if (sync.pollTimer) {
      window.clearTimeout(sync.pollTimer);
      sync.pollTimer = null;
    }
  }

  function sessionExpired() {
    var hadToken = !!auth.token;
    auth = authDefaults();
    storeAuth();
    stopAccountSync();
    sync.dirty = false;
    sync.pushing = false;
    sync.pushAgain = false;
    sync.status = 'idle';
    sync.message = '';
    sync.lastVersion = 0;
    sync.lastHash = '';
    sync.lastSyncAt = 0;
    safeStorageRemove(SYNC_KEY);
    if (hadToken) showToast('登录已过期，请重新登录');
    if (ui.tab === 'me') renderMe();
    updateSyncUi();
  }

  function applyRemoteState(rawData, version) {
    if (sync.pushTimer) {
      window.clearTimeout(sync.pushTimer);
      sync.pushTimer = null;
    }
    state = L.normalizeState(rawData);
    try {
      window.localStorage.setItem(L.STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      showToast('本机保存失败，存储空间可能不足');
    }
    if (!state.users.some(function (user) { return user.id === ui.lastUser; })) {
      ui.lastUser = state.users[0].id;
    }
    sync.lastVersion = Number(version) || 0;
    sync.lastHash = stateFingerprint();
    sync.lastSyncAt = Date.now();
    sync.dirty = false;
    sync.pushAgain = false;
    sync.status = 'synced';
    sync.message = '';
    persistSyncMeta();
    renderTab(ui.tab);
    updateSyncUi();
  }

  function hasOpenOverlay() {
    for (var name in overlays) {
      if (overlays[name] && overlays[name].classList.contains('open')) return true;
    }
    return false;
  }

  function statesEqual(rawA, rawB) {
    try {
      return JSON.stringify(L.normalizeState(rawA)) === JSON.stringify(L.normalizeState(rawB));
    } catch (err) {
      return false;
    }
  }

  function pollOnce(manual) {
    if (!isLoggedIn()) return Promise.resolve();
    if (!manual && hasOpenOverlay()) return Promise.resolve();
    if (sync.pushing || sync.pushTimer) {
      if (manual) return pushState();
      return Promise.resolve();
    }
    var token = auth.token;
    return apiRequest('GET', '/api/me?since=' + encodeURIComponent(String(sync.lastVersion))).then(function (res) {
      if (!isLoggedIn() || auth.token !== token) return;
      applyAuthProfile(res);
      if (res.unchanged) {
        if (!sync.dirty && sync.lastHash && stateFingerprint() !== sync.lastHash) {
          sync.dirty = true;
          sync.localSeq += 1;
        }
        if (sync.dirty) return pushState();
        sync.status = 'synced';
        sync.message = '';
        updateSyncUi();
        return;
      }
      var remote = res.data;
      if (!remote) {
        sync.lastVersion = Number(res.version) || 0;
        persistSyncMeta();
        if (sync.dirty) return pushState();
        sync.status = 'synced';
        updateSyncUi();
        return;
      }
      if (!manual && hasOpenOverlay()) return;
      var localChanged = sync.dirty || (!!sync.lastHash && stateFingerprint() !== sync.lastHash);
      var unknownBase = !sync.lastHash && !!sync.lastVersion;
      if (localChanged || (unknownBase && state.records.length > 0 && !statesEqual(remote, state))) {
        showConfirm({
          title: '云端有更新的数据',
          text: '本机也有未同步的修改或记录。点「使用云端数据」会用云端覆盖本机；点「取消」则保留本机并上传，覆盖云端。',
          okText: '使用云端数据',
          onOk: function () {
            applyRemoteState(remote, res.version);
            showToast('已载入云端数据');
          },
          onCancel: function () {
            if (!isLoggedIn()) return;
            sync.dirty = true;
            sync.localSeq += 1;
            pushState();
          }
        });
        return;
      }
      applyRemoteState(remote, res.version);
      showToast('已同步最新数据');
    }).catch(function (err) {
      if (!isLoggedIn() || auth.token !== token) return;
      if (err && err.status === 401) {
        sessionExpired();
        return;
      }
      if (err && err.status) {
        sync.status = 'error';
        sync.message = err.message || '服务器错误';
      } else {
        sync.status = 'offline';
        sync.message = '';
      }
      updateSyncUi();
    });
  }

  function schedulePoll(delay) {
    if (!isLoggedIn()) return;
    if (sync.pollTimer) window.clearTimeout(sync.pollTimer);
    sync.pollTimer = window.setTimeout(function () {
      sync.pollTimer = null;
      if (!isLoggedIn()) return;
      if (document.hidden) {
        schedulePoll(15000);
        return;
      }
      if (hasOpenOverlay()) {
        schedulePoll(2000);
        return;
      }
      if (sync.pushing || sync.pushTimer) {
        schedulePoll(1500);
        return;
      }
      pollOnce(false).then(function () {
        if (isLoggedIn()) schedulePoll(SYNC_POLL_MS);
      });
    }, delay);
  }

  function startAccountPolling() {
    if (!isLoggedIn()) return;
    schedulePoll(0);
  }

  function bootstrapExistingSession() {
    if (!isLoggedIn()) return;
    sync.status = 'idle';
    pollOnce(true).then(function () {
      startAccountPolling();
    });
  }

  function setAuthButtonsDisabled(disabled) {
    $$('#meContent [data-action="account-login"], #meContent [data-action="account-register"]').forEach(function (button) {
      button.disabled = disabled;
    });
  }

  function beginSessionSync() {
    sync.status = 'syncing';
    if (ui.tab === 'me') renderMe();
    return apiRequest('GET', '/api/me').then(function (res) {
      sync.lastVersion = Number(res.version) || 0;
      sync.lastSyncAt = Date.now();
      sync.status = 'synced';
      applyAuthProfile(res);
      if (isLoggedIn() && !auth.username) auth.username = String(res.username || '');
      storeAuth();
      var remote = res.data;
      if (remote) {
        if (statesEqual(remote, state)) {
          sync.lastHash = stateFingerprint();
          persistSyncMeta();
          if (ui.tab === 'me') renderMe();
          startAccountPolling();
          showToast('已登录，数据已同步');
          return;
        }
        var localCount = state.records.length;
        if (localCount > 0) {
          showConfirm({
            title: '云端已有数据',
            text: '云端有 ' + ((remote.records || []).length) + ' 笔记录，本机有 ' + localCount + ' 笔。使用云端数据会替换本机数据；点取消则保持本机数据并退出登录。',
            okText: '使用云端数据',
            onOk: function () {
              applyRemoteState(remote, res.version);
              if (ui.tab === 'me') renderMe();
              startAccountPolling();
              showToast('已载入云端数据');
            },
            onCancel: function () {
              var token = auth.token;
              if (token) {
                fetch(API_BASE + '/api/logout', {
                  method: 'POST',
                  headers: { 'Authorization': 'Bearer ' + token, 'Accept': 'application/json' }
                }).catch(function () {});
              }
              auth = authDefaults();
              storeAuth();
              stopAccountSync();
              sync.status = 'idle';
              sync.dirty = false;
              sync.lastVersion = 0;
              sync.lastHash = '';
              sync.lastSyncAt = 0;
              safeStorageRemove(SYNC_KEY);
              if (ui.tab === 'me') renderMe();
              showToast('已取消，本机数据未变');
            }
          });
          return;
        }
        applyRemoteState(remote, res.version);
        if (ui.tab === 'me') renderMe();
        startAccountPolling();
        showToast('已载入云端数据');
        return;
      }
      sync.dirty = true;
      sync.localSeq += 1;
      persistSyncMeta();
      if (ui.tab === 'me') renderMe();
      startAccountPolling();
      return pushState().then(function () {
        if (sync.status === 'synced') showToast('已登录，本机数据已上传');
        else showToast('已登录，首次上传失败，会自动重试');
      });
    }).catch(function (err) {
      if (err && err.status === 401) {
        sessionExpired();
        return;
      }
      if (!isLoggedIn()) return;
      sync.status = (err && err.status) ? 'error' : 'offline';
      sync.message = (err && err.message) || '';
      persistSyncMeta();
      if (ui.tab === 'me') renderMe();
      startAccountPolling();
      showToast('已登录，云端数据加载失败，稍后自动重试');
    });
  }

  function submitAccount(mode) {
    if (accountBusy) return;
    var userInput = $('#acctUser');
    var passInput = $('#acctPass');
    var username = String(userInput && userInput.value || '').trim();
    var password = String(passInput && passInput.value || '');
    var emailInput = $('#acctEmail');
    var wechatInput = $('#acctWechat');
    var email = L.normalizeEmail(String(emailInput && emailInput.value || ''));
    var wechat = String(wechatInput && wechatInput.value || '').trim();
    var errorEl = $('#acctError');
    setError(errorEl, '');
    if (!/^[A-Za-z0-9_\u4e00-\u9fff]{3,24}$/.test(username)) {
      setError(errorEl, '用户名需为 3–24 位中文、字母、数字或下划线');
      return;
    }
    if (password.length < 6) {
      setError(errorEl, '密码至少 6 位');
      return;
    }
    if (password.length > 128) {
      setError(errorEl, '密码太长了');
      return;
    }
    if (mode === 'register') {
      if (!email) {
        setError(errorEl, '请填写有效的邮箱地址（注册必填）');
        return;
      }
      if (wechat && !L.isValidWechatId(wechat)) {
        setError(errorEl, '微信号不能包含空格，最多 64 个字符');
        return;
      }
    }
    accountBusy = true;
    setAuthButtonsDisabled(true);
    var payload = {
      username: username,
      password: password
    };
    if (mode === 'register') {
      payload.email = email;
      payload.wechatId = wechat;
      payload.deviceId = getDeviceId();
    }
    apiRequest('POST', mode === 'register' ? '/api/register' : '/api/login', payload).then(function (res) {
      if (!res || !res.token) throw new Error('服务器返回异常');
      if (mode === 'register') {
        var current = profileOf();
        var emails = (current.emails || []).slice();
        if (emails.indexOf(email) < 0) emails.unshift(email);
        current.emails = emails;
        if (wechat) current.wechatId = wechat;
        state.profile = L.normalizeProfile(current);
        saveState();
      }
      auth = authDefaults();
      auth.token = String(res.token);
      auth.username = String(res.username || username);
      applyAuthProfile(res);
      storeAuth();
      sync.lastVersion = 0;
      sync.lastHash = '';
      sync.lastSyncAt = 0;
      sync.dirty = false;
      sync.pushAgain = false;
      sync.status = 'idle';
      safeStorageRemove(SYNC_KEY);
      return beginSessionSync();
    }).catch(function (err) {
      setError(errorEl, apiErrorText(err));
    }).then(function () {
      accountBusy = false;
      setAuthButtonsDisabled(false);
      updateSyncUi();
    });
  }

  function logoutAccount() {
    if (!isLoggedIn()) return;
    var token = auth.token;
    stopAccountSync();
    auth = authDefaults();
    storeAuth();
    sync.status = 'idle';
    sync.dirty = false;
    sync.pushing = false;
    sync.pushAgain = false;
    sync.lastVersion = 0;
    sync.lastHash = '';
    sync.lastSyncAt = 0;
    sync.message = '';
    safeStorageRemove(SYNC_KEY);
    if (ui.tab === 'me') renderMe();
    showToast('已退出登录，本机数据保留');
    fetch(API_BASE + '/api/logout', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + token, 'Accept': 'application/json' }
    }).catch(function () {});
  }

  function syncNow() {
    if (!isLoggedIn() || sync.pushing) return;
    var work = sync.dirty ? pushState() : pollOnce(true);
    Promise.resolve(work).then(function () {
      if (isLoggedIn() && sync.status === 'synced' && !hasOpenOverlay()) showToast('已同步');
    });
  }

  function flushPendingPush() {
    if (!isLoggedIn() || !sync.dirty) return;
    if (sync.pushTimer) {
      window.clearTimeout(sync.pushTimer);
      sync.pushTimer = null;
    }
    pushState();
  }

  function renderAccountSection() {
    var html = '<section class="me-section">' +
      '<div class="section-head"><h2>账号与同步</h2></div>';
    if (!isLoggedIn()) {
      var localProfile = profileOf();
      var regEmail = (localProfile.emails && localProfile.emails[0]) || '';
      var regWechat = localProfile.wechatId || '';
      html += '<div class="card acct-card">' +
        '<p class="acct-lead">登录后，每次记账都会自动上传到服务器；换一台设备登录同一个账号就能接着记。新账号赠 7 天 VIP，当前设备最多可注册 ' + esc(meta.deviceRegistrationLimit) + ' 个账号。</p>' +
        '<label class="acct-label" for="acctUser">用户名</label>' +
        '<input class="field-input acct-input" id="acctUser" type="text" maxlength="24" autocomplete="username" autocapitalize="off" spellcheck="false" placeholder="3–24 位中文、字母、数字或下划线">' +
        '<label class="acct-label" for="acctPass">密码</label>' +
        '<input class="field-input acct-input" id="acctPass" type="password" maxlength="128" autocomplete="current-password" placeholder="至少 6 位">' +
        '<label class="acct-label" for="acctEmail">邮箱（注册必填）</label>' +
        '<input class="field-input acct-input" id="acctEmail" type="email" maxlength="120" autocomplete="email" autocapitalize="off" spellcheck="false" placeholder="例如 123456@qq.com" value="' + esc(regEmail) + '">' +
        '<label class="acct-label" for="acctWechat">微信号（选填，找回密码用）</label>' +
        '<input class="field-input acct-input" id="acctWechat" type="text" maxlength="64" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="个人主页里绑定的微信号" value="' + esc(regWechat) + '">' +
        '<p class="acct-field-hint">注册新账号必须填写邮箱；登录已有账号时，邮箱和微信号可以留空。绑定微信号后，还可用「微信号 + 任意渠道邮箱」找回密码。</p>' +
        '<p class="acct-error" id="acctError" hidden></p>' +
        '<div class="acct-actions">' +
          '<button class="primary-btn acct-btn" type="button" data-action="account-login">登录</button>' +
          '<button class="ghost-btn acct-btn" type="button" data-action="account-register">注册新账号</button>' +
        '</div>' +
        '<button class="text-btn forgot-link" type="button" data-action="open-forgot">忘记密码？用代练通 ID 或微信号 + 邮箱重置</button>' +
        '<p class="hint-text acct-hint">首次登录会把本机数据上传；云端已有数据时会先询问是否用云端数据替换本机。未登录时数据只保存在本机。找回密码需要先在个人主页绑定代练通 ID，或绑定微信号和渠道邮箱。</p>' +
      '</div>';
    } else {
      var acctProfile = profileOf();
      var acctName = acctProfile.nickname || auth.username || '已登录';
      var initial = String(acctName || '?').slice(0, 1).toUpperCase();
      var bindNotice = '';
      if (!(acctProfile.emails && acctProfile.emails.length)) {
        bindNotice = '<button class="acct-missing" type="button" data-action="edit-profile">还未绑定渠道邮箱（必须）· 点击添加</button>';
      } else if (!acctProfile.wechatId) {
        bindNotice = '<button class="acct-missing soft" type="button" data-action="edit-profile">绑定微信号后，可用微信号 + 邮箱找回密码</button>';
      }
      html += '<div class="card acct-card">' +
        '<div class="acct-who">' +
          (acctProfile.avatar
            ? '<span class="acct-avatar"><img src="' + esc(acctProfile.avatar) + '" alt=""></span>'
            : '<span class="acct-avatar">' + esc(initial) + '</span>') +
          '<span class="acct-who-text"><strong>' + esc(acctName) + '</strong>' +
          '<span class="acct-badges">' + badgeHtml(auth.badge, auth.badgeLabel) +
            (vipActiveNow() ? '<span class="vip-tag">VIP</span>' : '') + '</span>' +
          '<span class="acct-state" id="syncStatus">' + esc(syncStatusText()) + '</span></span>' +
        '</div>' +
        '<div class="acct-vip-line">' + esc(vipText()) + '</div>' +
        bindNotice +
        '<div class="acct-actions">' +
          '<button class="primary-btn acct-btn" id="syncNowBtn" type="button" data-action="account-sync"' + (sync.pushing ? ' disabled' : '') + '>立即同步</button>' +
          '<button class="ghost-btn acct-btn" type="button" data-action="account-logout">退出登录</button>' +
        '</div>' +
        '<p class="hint-text acct-hint">自动同步已开启：每次记账后立即上传，其他设备的修改约 5 秒内同步过来。同一账号多端同时修改时，以最后上传的为准。退出登录不会删除本机数据。</p>' +
      '</div>';
    }
    html += '</section>';
    return html;
  }

  function profileOf() {
    if (!state.profile || typeof state.profile !== 'object') {
      state.profile = L.normalizeProfile(null);
    }
    return state.profile;
  }

  function profileAvatarHtml(profile, extraClass, id) {
    profile = profile || {};
    var cls = 'profile-avatar' + (extraClass ? ' ' + extraClass : '');
    var idAttr = id ? ' id="' + esc(id) + '"' : '';
    if (profile.avatar) {
      return '<span class="' + cls + '"' + idAttr + '><img src="' + esc(profile.avatar) + '" alt="个人头像"></span>';
    }
    var label = String(profile.nickname || auth.username || '我').slice(0, 1).toUpperCase();
    return '<span class="' + cls + '"' + idAttr + '>' + esc(label) + '</span>';
  }

  function renderProfileSection() {
    var profile = profileOf();
    var displayName = profile.nickname || (isLoggedIn() ? auth.username : '还没有设置昵称');
    var dlText = profile.dlId ? '代练通 ID：' + profile.dlId : '代练通 ID 未绑定';
    var wechatText = profile.wechatId ? '微信号：' + profile.wechatId : '微信号未绑定';
    var emailCount = profile.emails ? profile.emails.length : 0;
    var emailText = emailCount
      ? '渠道邮箱：' + profile.emails[0] + (emailCount > 1 ? ' 等 ' + emailCount + ' 个' : '')
      : '渠道邮箱未绑定（必须）';
    var syncText = isLoggedIn() ? '资料会跟随账号同步' : '未登录时只保存在本机';
    return '<section class="me-section">' +
      '<div class="section-head"><h2>个人主页</h2>' +
      '<button class="text-btn brand" type="button" data-action="open-profile">查看主页</button></div>' +
      '<button class="card profile-card" type="button" data-action="open-profile">' +
        profileAvatarHtml(profile) +
        '<span class="profile-card-main">' +
          '<strong>' + esc(displayName) + '</strong>' +
          (isLoggedIn() ? '<span class="profile-card-line">' + badgeHtml(auth.badge, auth.badgeLabel) + ' ' + esc(vipText()) + '</span>' : '') +
          '<span class="profile-card-line">' + esc(dlText) + '</span>' +
          '<span class="profile-card-line">' + esc(wechatText) + ' · ' + esc(emailText) + '</span>' +
          '<span class="profile-card-sub">' + esc(syncText) + '</span>' +
        '</span>' +
        '<span class="profile-card-chevron">' + ICONS.chevron + '</span>' +
      '</button>' +
      '<p class="hint-text">可设置头像、昵称、微信号和渠道邮箱（必须，可添加多个）。绑定代练通 ID，或绑定微信号 + 渠道邮箱后，可在忘记密码时验证重置。</p>' +
      '</section>';
  }

  function profileEmailRowsHtml(list) {
    var emails = (list && list.length) ? list : [''];
    var rows = '';
    for (var i = 0; i < emails.length; i += 1) {
      rows += '<div class="profile-email-row">' +
        '<input class="field-input profile-email-input" type="email" maxlength="120" inputmode="email" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="例如 123456@qq.com" value="' + esc(emails[i] || '') + '">' +
        (emails.length > 1
          ? '<button class="ghost-btn small-btn profile-email-remove" type="button" data-profile-email-remove="' + i + '">删除</button>'
          : '') +
      '</div>';
    }
    return '<div class="profile-email-list">' + rows + '</div>' +
      (emails.length < L.MAX_EMAILS
        ? '<button class="ghost-btn small-btn profile-email-add" type="button" data-profile-email-add>+ 添加邮箱</button>'
        : '<p class="field-hint">已达到 ' + L.MAX_EMAILS + ' 个邮箱上限。</p>');
  }

  function addProfileEmail() {
    if (!profileDraft) return;
    captureProfileInputs();
    if ((profileDraft.emails || []).length >= L.MAX_EMAILS) {
      showToast('最多添加 ' + L.MAX_EMAILS + ' 个渠道邮箱');
      return;
    }
    profileDraft.emails = (profileDraft.emails || []).concat(['']);
    renderProfileOverlay();
  }

  function removeProfileEmail(index) {
    if (!profileDraft) return;
    captureProfileInputs();
    var emails = (profileDraft.emails || []).slice();
    if (index < 0 || index >= emails.length) return;
    emails.splice(index, 1);
    profileDraft.emails = emails.length ? emails : [''];
    renderProfileOverlay();
  }

  function renderProfileOverlay() {
    if (!isOpen('profile')) return;
    var body = $('#profileBody');
    if (!body) return;
    var title = $('#profileTitle');
    if (profileMode === 'edit' && profileDraft) {
      if (title) title.textContent = '编辑资料';
      body.innerHTML =
        '<div class="profile-edit-avatar">' +
          profileAvatarHtml(profileDraft, 'avatar-xl', 'profileAvatarPreview') +
          '<button class="ghost-btn small-btn" type="button" data-action="choose-avatar">选择头像</button>' +
          '<input type="file" id="profileAvatarFile" accept="image/*" hidden>' +
        '</div>' +
        '<label class="field-block">' +
          '<span class="field-label">昵称</span>' +
          '<input class="field-input" id="profileNickname" type="text" maxlength="16" placeholder="最多 16 个字" autocomplete="off" value="' + esc(profileDraft.nickname) + '">' +
        '</label>' +
        '<label class="field-block">' +
          '<span class="field-label">代练通绑定 ID</span>' +
          '<input class="field-input" id="profileDlId" type="text" maxlength="32" placeholder="用于忘记密码时验证身份" autocomplete="off" spellcheck="false" value="' + esc(profileDraft.dlId) + '">' +
        '</label>' +
        '<label class="field-block">' +
          '<span class="field-label">微信号</span>' +
          '<input class="field-input" id="profileWechat" type="text" maxlength="64" placeholder="选填；微信号和渠道邮箱可用于找回密码" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + esc(profileDraft.wechatId || '') + '">' +
        '</label>' +
        '<div class="field-block">' +
          '<span class="field-label">渠道邮箱（必填，至少添加 1 个）</span>' +
          profileEmailRowsHtml(profileDraft.emails || ['']) +
          '<p class="field-hint">可添加最多 ' + L.MAX_EMAILS + ' 个绑定在「鲸记·打单」的邮箱。任意一个都能配合微信号找回密码。</p>' +
        '</div>' +
        '<label class="field-block">' +
          '<span class="field-label">个性签名</span>' +
          '<textarea class="field-input profile-bio-input" id="profileBio" maxlength="60" rows="2" placeholder="最多 60 个字">' + esc(profileDraft.bio) + '</textarea>' +
        '</label>' +
        '<p class="field-hint">头像会自动裁剪成方形；代练通 ID、微信号和渠道邮箱保存并同步后，才能在忘记密码时用于验证。</p>' +
        '<div class="form-error" id="profileError" role="alert" hidden></div>' +
        '<div class="profile-edit-actions">' +
          '<button class="ghost-btn" type="button" data-action="cancel-profile-edit">取消</button>' +
          '<button class="primary-btn" type="button" data-action="save-profile">保存资料</button>' +
        '</div>';
      return;
    }
    if (title) title.textContent = '个人主页';
    var profile = profileOf();
    var displayName = profile.nickname || (isLoggedIn() ? auth.username : '还没有设置昵称');
    var total = L.summarize(state.records);
    var month = L.summarize(L.recordsInMonth(state.records, currentMonth));
    var accountLine = isLoggedIn() ? '@' + auth.username + ' · 已登录并同步' : '仅保存在本机 · 登录后可同步';
    body.innerHTML =
      '<div class="profile-hero">' +
        profileAvatarHtml(profile, 'avatar-xl') +
        '<h3>' + esc(displayName) + '</h3>' +
        '<p class="profile-handle">' + esc(accountLine) + '</p>' +
        (profile.bio
          ? '<p class="profile-bio">' + esc(profile.bio) + '</p>'
          : '<p class="profile-bio muted">还没有个性签名</p>') +
        '<span class="profile-id-chip' + (profile.dlId ? '' : ' unbound') + '">' +
          (profile.dlId ? '代练通 ID：' + esc(profile.dlId) : '代练通 ID 未绑定') +
        '</span>' +
        '<span class="profile-id-chip' + (profile.wechatId ? '' : ' unbound') + '">' +
          (profile.wechatId ? '微信号：' + esc(profile.wechatId) : '微信号未绑定') +
        '</span>' +
        (profile.emails && profile.emails.length
          ? profile.emails.map(function (email) {
              return '<span class="profile-id-chip">渠道邮箱：' + esc(email) + '</span>';
            }).join('')
          : '<span class="profile-id-chip unbound">渠道邮箱未绑定（必须）</span>') +
      '</div>' +
      '<div class="profile-stats">' +
        '<div><strong>' + L.money(total.netCents) + '</strong><span>累计净收入</span></div>' +
        '<div><strong>' + total.count + '</strong><span>有效订单</span></div>' +
        '<div><strong>' + L.money(month.netCents) + '</strong><span>本月净收入</span></div>' +
      '</div>' +
      '<div class="profile-note">' +
        '绑定代练通 ID 后，忘记密码可以在登录页用「用户名 + 代练通 ID」重置密码。' +
        '绑定微信号并至少添加一个渠道邮箱后，还可以用「微信号 + 任意渠道邮箱」重置密码。' +
        (isLoggedIn() ? '修改资料会自动同步到这个账号。' : '登录账号后，资料才会同步到云端。') +
      '</div>' +
      '<button class="primary-btn profile-edit-btn" type="button" data-action="edit-profile">编辑资料</button>';
  }

  function openProfile() {
    profileMode = 'view';
    profileDraft = null;
    openOverlay('profile');
    renderProfileOverlay();
  }

  function editProfile() {
    var profile = profileOf();
    profileDraft = {
      nickname: profile.nickname || '',
      dlId: profile.dlId || '',
      bio: profile.bio || '',
      avatar: profile.avatar || '',
      wechatId: profile.wechatId || '',
      emails: (profile.emails && profile.emails.length ? profile.emails.slice() : [''])
    };
    profileMode = 'edit';
    if (!isOpen('profile')) openOverlay('profile');
    renderProfileOverlay();
  }

  function captureProfileInputs() {
    if (!profileDraft) return;
    var nickname = $('#profileNickname');
    var dlId = $('#profileDlId');
    var bio = $('#profileBio');
    var wechat = $('#profileWechat');
    if (nickname) profileDraft.nickname = nickname.value;
    if (dlId) profileDraft.dlId = dlId.value;
    if (bio) profileDraft.bio = bio.value;
    if (wechat) profileDraft.wechatId = wechat.value;
    var emailInputs = document.querySelectorAll('.profile-email-input');
    if (emailInputs.length) {
      profileDraft.emails = [];
      for (var i = 0; i < emailInputs.length; i++) {
        profileDraft.emails.push(emailInputs[i].value);
      }
    }
  }

  function cancelProfileEdit() {
    profileDraft = null;
    profileMode = 'view';
    renderProfileOverlay();
  }

  function saveProfile() {
    if (blockIfGuestExpired()) return;
    captureProfileInputs();
    if (!profileDraft) return;
    var wechatId = String(profileDraft.wechatId || '').trim();
    var emailInputs = profileDraft.emails || [];
    var emails = [];
    var emailInvalid = false;
    for (var i = 0; i < emailInputs.length; i++) {
      var rawEmail = String(emailInputs[i] || '').trim();
      if (!rawEmail) continue;
      var normalizedEmail = L.normalizeEmail(rawEmail);
      if (!normalizedEmail) {
        emailInvalid = true;
        break;
      }
      if (emails.indexOf(normalizedEmail) < 0) emails.push(normalizedEmail);
    }
    if (emailInvalid) {
      setError($('#profileError'), '渠道邮箱格式不对，请检查后重试');
      return;
    }
    if (!emails.length) {
      setError($('#profileError'), '请至少添加 1 个有效的渠道邮箱');
      return;
    }
    if (emails.length > L.MAX_EMAILS) {
      setError($('#profileError'), '渠道邮箱最多保存 ' + L.MAX_EMAILS + ' 个');
      return;
    }
    if (wechatId && !L.isValidWechatId(wechatId)) {
      setError($('#profileError'), '微信号不能包含空格，最多 64 个字符');
      return;
    }
    var next = L.normalizeProfile({
      nickname: profileDraft.nickname,
      dlId: profileDraft.dlId,
      bio: profileDraft.bio,
      avatar: profileDraft.avatar,
      wechatId: wechatId,
      emails: emails
    });
    state.profile = next;
    if (!saveState()) return;
    profileMode = 'view';
    profileDraft = null;
    renderProfileOverlay();
    if (ui.tab === 'me') renderMe();
    if (isLoggedIn()) {
      pushState();
      showToast('资料已保存，正在同步');
    } else {
      showToast('资料已保存到本机');
    }
  }

  function chooseProfileAvatar() {
    captureProfileInputs();
    var input = $('#profileAvatarFile');
    if (input) {
      input.value = '';
      input.click();
    }
  }

  function handleProfileAvatarFile(input) {
    if (!profileDraft) return;
    var file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    if (!/^image\//.test(String(file.type || ''))) {
      setError($('#profileError'), '请选择图片文件');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError($('#profileError'), '图片太大了，请选择 10 MB 以内的图片');
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      var image = new Image();
      image.onload = function () {
        if (!image.width || !image.height) {
          setError($('#profileError'), '图片无法识别，请换一张');
          return;
        }
        var size = 192;
        var canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        var ctx = canvas.getContext('2d');
        if (!ctx) {
          setError($('#profileError'), '当前设备无法处理头像');
          return;
        }
        var side = Math.min(image.width, image.height);
        var sx = Math.floor((image.width - side) / 2);
        var sy = Math.floor((image.height - side) / 2);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(image, sx, sy, side, side, 0, 0, size, size);
        var dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        if (!/^data:image\/jpeg;base64,/.test(dataUrl) || dataUrl.length > 250000) {
          setError($('#profileError'), '头像处理失败，请换一张小一点的图片');
          return;
        }
        profileDraft.avatar = dataUrl;
        renderProfileOverlay();
        setError($('#profileError'), '');
      };
      image.onerror = function () {
        setError($('#profileError'), '图片无法读取，请换一张');
      };
      image.src = String(reader.result || '');
    };
    reader.onerror = function () {
      setError($('#profileError'), '读取图片失败，请重试');
    };
    reader.readAsDataURL(file);
  }

  function forgotHintText() {
    return forgotMode === 'wechat'
      ? '账号需要先在个人主页绑定微信号，并添加至少一个渠道邮箱（必填），且完成一次云端同步。任意一个已绑定邮箱都可以用来验证；未绑定或忘记绑定信息的账号，请联系管理员重置。'
      : '账号必须先在个人主页绑定代练通 ID，并完成一次云端同步。未绑定或忘记绑定信息的账号，请联系管理员重置。';
  }

  function applyForgotMethod() {
    var dlFields = $('#forgotDlFields');
    var wxFields = $('#forgotWechatFields');
    if (dlFields) dlFields.hidden = forgotMode !== 'dl';
    if (wxFields) wxFields.hidden = forgotMode !== 'wechat';
    var tabs = document.querySelectorAll('[data-forgot-method]');
    for (var i = 0; i < tabs.length; i += 1) {
      var active = tabs[i].getAttribute('data-forgot-method') === forgotMode;
      if (active) tabs[i].classList.add('is-active');
      else tabs[i].classList.remove('is-active');
      tabs[i].setAttribute('aria-selected', active ? 'true' : 'false');
    }
    var hint = $('#forgotHint');
    if (hint) hint.textContent = forgotHintText();
  }

  function setForgotMethod(mode) {
    forgotMode = mode === 'wechat' ? 'wechat' : 'dl';
    setError($('#forgotError'), '');
    applyForgotMethod();
    var focusEl = forgotMode === 'wechat' ? $('#forgotWechat') : $('#forgotUser');
    if (focusEl) {
      try { focusEl.focus(); } catch (err) { /* ignore */ }
    }
  }

  function openForgot() {
    ['forgotUser', 'forgotDlId', 'forgotWechat', 'forgotEmail', 'forgotPass', 'forgotPass2'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.value = '';
    });
    setError($('#forgotError'), '');
    forgotMode = 'dl';
    applyForgotMethod();
    var acctUser = $('#acctUser');
    if (acctUser && acctUser.value) {
      var forgotUser = $('#forgotUser');
      if (forgotUser) forgotUser.value = acctUser.value;
    }
    openOverlay('forgot');
    var focusEl = $('#forgotUser');
    if (focusEl && focusEl.value) focusEl = $('#forgotDlId');
    if (focusEl) {
      try { focusEl.focus(); } catch (err) { /* ignore */ }
    }
  }

  function submitForgot() {
    if (forgotBusy) return;
    var usernameEl = $('#forgotUser');
    var dlIdEl = $('#forgotDlId');
    var wechatEl = $('#forgotWechat');
    var emailEl = $('#forgotEmail');
    var passEl = $('#forgotPass');
    var pass2El = $('#forgotPass2');
    var username = String(usernameEl && usernameEl.value || '').trim();
    var dlId = String(dlIdEl && dlIdEl.value || '').trim();
    var wechatId = String(wechatEl && wechatEl.value || '').trim();
    var email = L.normalizeEmail(String(emailEl && emailEl.value || ''));
    var password = String(passEl && passEl.value || '');
    var password2 = String(pass2El && pass2El.value || '');
    var errorEl = $('#forgotError');
    setError(errorEl, '');
    if (forgotMode === 'wechat') {
      if (!wechatId || !email) {
        setError(errorEl, '请输入微信号和个人主页里绑定的渠道邮箱');
        return;
      }
      if (!L.isValidWechatId(wechatId)) {
        setError(errorEl, '微信号不能包含空格，最多 64 个字符');
        return;
      }
    } else {
      if (!username || !dlId) {
        setError(errorEl, '请输入用户名和个人主页里绑定的代练通 ID');
        return;
      }
    }
    if (password.length < 6) {
      setError(errorEl, '新密码至少 6 位');
      return;
    }
    if (password.length > 128) {
      setError(errorEl, '新密码太长了');
      return;
    }
    if (password !== password2) {
      setError(errorEl, '两次输入的新密码不一样');
      return;
    }
    forgotBusy = true;
    var button = $('#forgotSubmit');
    if (button) {
      button.disabled = true;
      button.textContent = '正在验证…';
    }
    var payload = forgotMode === 'wechat'
      ? { wechatId: wechatId, email: email, newPassword: password }
      : { username: username, dlId: dlId, newPassword: password };
    apiRequest('POST', '/api/forgot', payload).then(function () {
      closeOverlay('forgot');
      showToast('密码已重置，请用新密码登录');
      if (ui.tab !== 'me') switchTab('me');
      else renderMe();
      var acctUser = $('#acctUser');
      var acctPass = $('#acctPass');
      if (forgotMode === 'wechat') {
        if (acctUser) {
          try { acctUser.focus(); } catch (err) { /* ignore */ }
        }
      } else {
        if (acctUser) acctUser.value = username;
        if (acctPass) {
          acctPass.value = '';
          try { acctPass.focus(); } catch (err) { /* ignore */ }
        }
      }
    }).catch(function (err) {
      setError($('#forgotError'), apiErrorText(err));
    }).then(function () {
      forgotBusy = false;
      if (button) {
        button.disabled = false;
        button.textContent = '验证并重置密码';
      }
    });
  }

  function findUser(id) {
    if (!id) return null;
    for (var i = 0; i < state.users.length; i++) {
      if (state.users[i].id === id) return state.users[i];
    }
    return null;
  }

  function userIndex(id) {
    for (var i = 0; i < state.users.length; i++) {
      if (state.users[i].id === id) return i;
    }
    return 0;
  }

  function badgeFor(user, id) {
    return L.userBadge(user, userIndex(id));
  }

  function toneFor(userId) {
    return USER_TONES[userIndex(userId) % USER_TONES.length];
  }

  function showConfirm(options) {
    confirmAction = typeof options.onOk === 'function' ? options.onOk : null;
    confirmCancelAction = typeof options.onCancel === 'function' ? options.onCancel : null;
    $('#confirmTitle').textContent = options.title || '确认';
    $('#confirmText').textContent = options.text || '';
    var ok = $('#confirmOk');
    ok.textContent = options.okText || '确定';
    ok.classList.toggle('danger', !!options.danger);
    openOverlay('confirm');
  }

  function closeConfirm(skipCancel) {
    closeOverlay('confirm');
    confirmAction = null;
    var cancelAction = confirmCancelAction;
    confirmCancelAction = null;
    if (!skipCancel && typeof cancelAction === 'function') cancelAction();
  }

  /* ---------- 通用渲染片段 ---------- */
  function monthNavHtml(extraClass) {
    return '<div class="month-nav ' + (extraClass || '') + '">' +
      '<button class="month-arrow" type="button" data-month="-1" aria-label="上个月">‹</button>' +
      '<span class="month-label">' + esc(L.monthLabel(currentMonth)) + '</span>' +
      '<button class="month-arrow" type="button" data-month="1" aria-label="下个月">›</button>' +
      '</div>';
  }

  function weekNavHtml(extraClass) {
    return '<div class="month-nav ' + (extraClass || '') + '">' +
      '<button class="month-arrow" type="button" data-week="-1" aria-label="上一周">‹</button>' +
      '<span class="month-label">' + esc(L.weekLabel(weekAnchor)) + '</span>' +
      '<button class="month-arrow" type="button" data-week="1" aria-label="下一周">›</button>' +
      '</div>';
  }

  function reportModeSwitchHtml() {
    var weekActive = ui.statsMode !== 'month';
    return '<div class="report-switch" role="group" aria-label="报表周期">' +
      '<button type="button" data-report-mode="week" class="' + (weekActive ? 'active' : '') + '" aria-pressed="' + (weekActive ? 'true' : 'false') + '">周报</button>' +
      '<button type="button" data-report-mode="month" class="' + (weekActive ? '' : 'active') + '" aria-pressed="' + (weekActive ? 'false' : 'true') + '">月报</button>' +
      '</div>';
  }

  function filterChips(monthRecords, scope, selectedId) {
    var allSum = L.summarize(monthRecords);
    var chips = [{ id: '', label: '全部', cls: 'all', sum: allSum }];
    state.users.forEach(function (user) {
      chips.push({
        id: user.id,
        label: user.name,
        cls: toneFor(user.id),
        sum: L.summarize(L.recordsForUser(monthRecords, user.id))
      });
    });
    var html = '<div class="filter-row" role="group" aria-label="按接单人筛选">';
    chips.forEach(function (chip) {
      var active = selectedId === chip.id;
      html += '<button class="filter-chip' + (active ? ' active' : '') + '" type="button" ' +
        'data-filter-scope="' + esc(scope) + '" data-filter-user="' + esc(chip.id) + '" ' +
        'aria-pressed="' + (active ? 'true' : 'false') + '">' +
        '<span class="chip-top"><i class="chip-dot ' + esc(chip.cls) + '"></i>' + esc(chip.label) + '</span>' +
        '<span class="chip-amount">' + L.money(chip.sum.netCents) + '</span>' +
        '</button>';
    });
    return html + '</div>';
  }

  function emptyIllustration() {
    return '<svg class="empty-illustration" viewBox="0 0 140 100" aria-hidden="true">' +
      '<rect x="24" y="14" width="84" height="70" rx="17" fill="#ffffff" stroke="#d8d1c2" stroke-width="2"/>' +
      '<rect x="37" y="29" width="34" height="5" rx="2.5" fill="#d8d1c2"/>' +
      '<rect x="37" y="42" width="45" height="4" rx="2" fill="#ece7da"/>' +
      '<rect x="37" y="52" width="29" height="4" rx="2" fill="#ece7da"/>' +
      '<circle cx="100" cy="68" r="18" fill="#f1cf86" stroke="#ffffff" stroke-width="4"/>' +
      '<path d="M91 68h18M100 59v18" fill="none" stroke="#9d6c1e" stroke-width="2.6" stroke-linecap="round"/>' +
      '</svg>';
  }

  function projectLabel(record) {
    return L.recordProjectLabel(record);
  }

  /* ---------- 账单 ---------- */
  function recordCardMarkup(record) {
    var user = findUser(record.userId) || state.users[0];
    var voided = L.isVoided(record);
    var liteTitle = projectLabel(record);
    var net = L.recordNetCents(record);
    var tags = '';
    if (record.title) tags += '<span class="record-tag">' + esc(record.title) + '</span>';
    if (record.channelType) {
      tags += '<span class="record-tag channel-tag">' + esc(record.channelType) + '</span>';
    }
    tags += '<span class="record-tag">' + esc(record.channel || '未标注') + '</span>';
    if (record.couponDeductionCents > 0) {
      tags += '<span class="record-tag coupon-tag">券 -' + L.money(record.couponDeductionCents) + '</span>';
    }
    if (voided) tags += '<span class="record-tag void-tag">已作废</span>';
    var feeLine = record.feeCents > 0
      ? '<span class="record-fee">手续费 ' + L.money(L.recordFeeAfterCents(record)) + '</span>'
      : '';
    return '<button class="record-card' + (voided ? ' voided' : '') + '" type="button" data-record-id="' + esc(record.id) + '" aria-label="' +
      (voided ? '编辑这笔已作废收入记录' : '编辑这笔收入记录') + '">' +
      '<span class="record-avatar ' + toneFor(record.userId) + '">' + esc(badgeFor(user, record.userId)) + '</span>' +
      '<span class="record-main">' +
        '<span class="record-title">' + esc(liteTitle) + '</span>' +
        '<span class="record-sub">' +
          '<span>' + esc(user.name) + '</span>' +
          '<span>' + esc(String(record.qty)) + esc(record.unit || '星') + '</span>' +
          tags +
        '</span>' +
      '</span>' +
      '<span class="record-side">' +
        '<span class="record-amount">+' + L.money(net) + '</span>' +
        feeLine +
      '</span>' +
      '</button>';
  }

  function dayGroupMarkup(group) {
    var activeCount = 0;
    var voidedCount = 0;
    group.records.forEach(function (record) {
      if (L.isVoided(record)) voidedCount += 1;
      else activeCount += 1;
    });
    var netHtml;
    if (!activeCount) {
      netHtml = '<span class="day-net day-void">作废 ' + voidedCount + ' 笔</span>';
    } else {
      netHtml = '<span class="day-net">收入 <b>+' + L.money(group.netCents) + '</b>' +
        (voidedCount ? ' <span class="day-void-inline">· ' + voidedCount + ' 笔作废</span>' : '') + '</span>';
    }
    return '<div class="day-group">' +
      '<div class="day-head"><strong>' + esc(L.dateLabel(group.date)) + '</strong>' +
      netHtml + '</div>' +
      group.records.map(recordCardMarkup).join('') +
      '</div>';
  }

  function ledgerEmptyMarkup(filteredUser) {
    var title;
    var text;
    if (filteredUser) {
      title = filteredUser.name + ' 本月还没有记录';
      text = '换到「全部」可以看另一位接单人，或者现在给 TA 记一笔。';
    } else {
      title = '本月还没有打单记录';
      text = '点「记一笔」记下第一笔王者代练收入。每位接单人的账会分开统计。';
    }
    return '<div class="empty">' + emptyIllustration() +
      '<h3>' + esc(title) + '</h3>' +
      '<p>' + esc(text) + '</p>' +
      '<button class="ghost-btn" type="button" data-action="add-record">记下第一笔</button>' +
      '</div>';
  }

  function renderLedger() {
    var monthRecords = L.recordsInMonth(state.records, currentMonth);
    var scoped = L.recordsForUser(monthRecords, ui.ledgerUser);
    var sum = L.summarize(scoped);
    var selectedUser = findUser(ui.ledgerUser);
    var groups = L.groupByDate(scoped);
    var label = selectedUser ? selectedUser.name + ' · 本月净收入' : '本月净收入 · 全部接单人合计';
    var voidedCount = scoped.length - sum.count;
    var ledgerMeta = sum.count + ' 笔' + (voidedCount ? ' · ' + voidedCount + ' 笔作废' : '');
    var html = announcementBannerHtml() + guestNoticeBanner() + '<section class="hero-card">' +
      monthNavHtml('hero-month') +
      '<div class="hero-label">' + esc(label) + '</div>' +
      '<div class="hero-amount">' + L.money(sum.netCents) + '</div>' +
      '<div class="hero-meta">' +
        '<span>订单 <b>' + sum.count + '</b> 笔</span>' +
        '<span>实付手续费 <b>' + L.money(sum.feeAfterCents) + '</b></span>' +
        '<span>券抵扣 <b>' + L.money(sum.couponCents) + '</b></span>' +
      '</div>' +
      '</section>' +
      filterChips(monthRecords, 'ledger', ui.ledgerUser) +
      '<div class="section-head"><h2>账单明细</h2>' +
        '<div class="section-tools">' +
          '<span class="section-meta">' + ledgerMeta + '</span>' +
          '<button class="text-btn brand" type="button" data-action="open-query">查询</button>' +
        '</div>' +
      '</div>';

    if (groups.length) {
      html += groups.map(dayGroupMarkup).join('');
    } else {
      html += ledgerEmptyMarkup(selectedUser);
    }
    $('#ledgerContent').innerHTML = html;
  }

  /* ---------- 自定义查询 ---------- */
  function queryRecordMatches(record) {
    if (queryDraft.userId && record.userId !== queryDraft.userId) return false;
    if (queryDraft.channel && (record.channel || '未标注') !== queryDraft.channel) return false;
    if (queryDraft.channelType && (record.channelType || '未标注') !== queryDraft.channelType) return false;
    if (queryDraft.start && record.date < queryDraft.start) return false;
    if (queryDraft.end && record.date > queryDraft.end) return false;
    var q = String(queryDraft.q || '').trim().toLowerCase();
    if (q) {
      var hay = [record.title, record.note, record.service, record.rank, record.couponName, record.channel, record.channelType]
        .join(' ').toLowerCase();
      var terms = q.split(/\s+/).filter(function (term) { return !!term; });
      for (var i = 0; i < terms.length; i++) {
        if (hay.indexOf(terms[i]) < 0) return false;
      }
    }
    return true;
  }

  function queryRecords() {
    return state.records.filter(queryRecordMatches);
  }

  function renderQueryUsers() {
    var html = '<button class="query-chip' + (queryDraft.userId ? '' : ' active') + '" type="button" ' +
      'data-query-user="" aria-pressed="' + (queryDraft.userId ? 'false' : 'true') + '">全部</button>';
    state.users.forEach(function (user) {
      var active = queryDraft.userId === user.id;
      html += '<button class="query-chip' + (active ? ' active' : '') + '" type="button" ' +
        'data-query-user="' + esc(user.id) + '" aria-pressed="' + (active ? 'true' : 'false') + '">' +
        '<i class="chip-dot ' + toneFor(user.id) + '"></i>' + esc(user.name) + '</button>';
    });
    $('#queryUsers').innerHTML = html;
  }

  function renderQueryChannels() {
    var selected = queryDraft.channel;
    var html = '<button class="query-chip' + (selected ? '' : ' active') + '" type="button" ' +
      'data-query-channel="" aria-pressed="' + (selected ? 'false' : 'true') + '">全部</button>';
    var list = L.CHANNELS.slice();
    if (selected && selected !== '未标注' && list.indexOf(selected) < 0) list.push(selected);
    list.push('未标注');
    list.forEach(function (channel) {
      var active = selected === channel;
      html += '<button class="query-chip' + (active ? ' active' : '') + '" type="button" ' +
        'data-query-channel="' + esc(channel) + '" aria-pressed="' + (active ? 'true' : 'false') + '">' +
        esc(channel) + '</button>';
    });
    $('#queryChannels').innerHTML = html;
  }

  function renderQueryChannelTypes() {
    var selected = queryDraft.channelType;
    var html = '<button class="query-chip' + (selected ? '' : ' active') + '" type="button" ' +
      'data-query-channel-type="" aria-pressed="' + (selected ? 'false' : 'true') + '">全部</button>';
    var list = L.CHANNEL_TYPES.slice();
    if (selected && selected !== '未标注' && list.indexOf(selected) < 0) list.push(selected);
    list.push('未标注');
    list.forEach(function (channelType) {
      var active = selected === channelType;
      html += '<button class="query-chip' + (active ? ' active' : '') + '" type="button" ' +
        'data-query-channel-type="' + esc(channelType) + '" aria-pressed="' + (active ? 'true' : 'false') + '">' +
        esc(channelType) + '</button>';
    });
    $('#queryChannelTypes').innerHTML = html;
  }

  function queryScopeHtml() {
    var bits = [];
    var q = String(queryDraft.q || '').trim();
    if (q) bits.push('关键词「' + esc(q) + '」');
    if (queryDraft.start || queryDraft.end) {
      bits.push(esc(queryDraft.start || '最早') + ' 至 ' + esc(queryDraft.end || '最新'));
    }
    if (queryDraft.userId) {
      var user = findUser(queryDraft.userId);
      if (user) bits.push(esc(user.name));
    }
    if (queryDraft.channel) bits.push('接单来源「' + esc(queryDraft.channel) + '」');
    if (queryDraft.channelType) bits.push('渠道「' + esc(queryDraft.channelType) + '」');
    if (!bits.length) return '';
    return '<div class="query-scope">' + bits.join('<span>·</span>') + '</div>';
  }

  function renderQueryResults() {
    if (queryDraft.start && queryDraft.end && queryDraft.start > queryDraft.end) {
      $('#querySummary').innerHTML = '<div class="query-alert">开始日期不能晚于结束日期，请调整日期范围。</div>';
      $('#queryResults').innerHTML = '';
      return;
    }
    var records = queryRecords();
    var sum = L.summarize(records);
    var voidedCount = records.length - sum.count;
    $('#querySummary').innerHTML =
      '<div class="query-summary">' +
        '<div class="query-metric"><span>匹配记录</span><strong>' + records.length + ' 笔</strong></div>' +
        '<div class="query-metric"><span>有效净收入</span><strong>' + L.money(sum.netCents) + '</strong></div>' +
        '<div class="query-metric"><span>已作废</span><strong' + (voidedCount ? ' class="danger"' : '') + '>' + voidedCount + ' 笔</strong></div>' +
      '</div>' +
      queryScopeHtml();
    if (!records.length) {
      $('#queryResults').innerHTML = '<div class="mini-empty query-empty">没有找到匹配的记录。' +
        '<br>可以调整关键词、日期范围或接单人。</div>';
      return;
    }
    var groups = L.groupByDate(records);
    var html = '<div class="query-results-head"><strong>匹配明细</strong><span>' +
      '共 ' + records.length + ' 笔 · 按日期倒序</span></div>';
    if (voidedCount) {
      html += '<p class="query-void-note">已作废 ' + voidedCount + ' 笔，红叉划掉，不计入净收入。</p>';
    }
    html += groups.map(dayGroupMarkup).join('');
    $('#queryResults').innerHTML = html;
  }

  function syncQueryInputs() {
    $('#queryKeyword').value = queryDraft.q;
    $('#queryStart').value = queryDraft.start;
    $('#queryEnd').value = queryDraft.end;
  }

  function openQuery() {
    if (queryDraft.userId && !findUser(queryDraft.userId)) queryDraft.userId = '';
    syncQueryInputs();
    renderQueryUsers();
    renderQueryChannels();
    renderQueryChannelTypes();
    renderQueryResults();
    openOverlay('query');
  }

  function resetQuery() {
    queryDraft = { q: '', start: '', end: '', userId: '', channel: '', channelType: '' };
    syncQueryInputs();
    renderQueryUsers();
    renderQueryChannels();
    renderQueryChannelTypes();
    renderQueryResults();
  }

  /* ---------- 统计 ---------- */
  function statsUserRows(scoped, allMonth, selectedId) {
    var rows = selectedId ? [findUser(selectedId)] : state.users.slice();
    rows = rows.filter(Boolean);
    var allTotal = L.summarize(allMonth).netCents;
    var html = '';
    rows.forEach(function (user) {
      var userSum = L.summarize(L.recordsForUser(allMonth, user.id));
      var width = 0;
      var meta;
      if (selectedId) {
        width = userSum.netCents > 0 ? 100 : 0;
        meta = userSum.count + ' 笔';
      } else {
        var share = allTotal > 0 ? Math.round(userSum.netCents / allTotal * 100) : 0;
        if (share < 0) share = 0;
        if (share > 100) share = 100;
        width = userSum.netCents > 0 ? Math.max(4, share) : 0;
        meta = userSum.count + ' 笔 · 占比 ' + share + '%';
      }
      var tone = toneFor(user.id);
      html += '<div class="compare-row">' +
        '<div class="compare-top">' +
          '<span class="compare-name"><i class="chip-dot ' + tone + '"></i>' + esc(user.name) + '</span>' +
          '<strong>' + L.money(userSum.netCents) + '</strong>' +
        '</div>' +
        '<div class="compare-bar"><span class="' + tone + '" style="width:' + width + '%"></span></div>' +
        '<div class="compare-meta">' + meta + '</div>' +
        '</div>';
    });
    return html;
  }

  function projectRowsHtml(groups) {
    if (!groups.length) {
      return '<div class="mini-empty" style="padding:8px 0 2px">记下带项目的收入后，这里会出现排行。</div>';
    }
    var top = groups.slice(0, 5);
    var rest = groups.slice(5);
    if (rest.length) {
      var otherNet = 0;
      var otherCount = 0;
      rest.forEach(function (item) {
        otherNet += item.netCents;
        otherCount += item.count;
      });
      top.push({ label: '其他项目', netCents: otherNet, count: otherCount });
    }
    var max = 1;
    top.forEach(function (item) { if (item.netCents > max) max = item.netCents; });
    return top.map(function (item) {
      var pct = item.netCents > 0 ? Math.max(4, Math.round(item.netCents / max * 100)) : 0;
      return '<div class="project-row">' +
        '<div class="project-head"><span class="project-name">' + esc(item.label) + '</span>' +
        '<span class="project-value">' + L.money(item.netCents) + '</span></div>' +
        '<div class="project-meta"><div class="project-bar"><span style="width:' + pct + '%"></span></div>' +
        '<span class="project-count">' + item.count + ' 笔</span></div>' +
        '</div>';
    }).join('');
  }

  function weekChartHtml(records, sum, mode) {
    var isWeek = mode === 'week';
    if (!sum.count) {
      return '<div class="chart-empty">' + (isWeek ? '本周' : '本月') + '还没有可统计的收入</div>';
    }
    var weeks = isWeek ? L.dailyTotals(records, weekAnchor) : L.weeklyTotals(records, currentMonth);
    var max = 1;
    weeks.forEach(function (week) { if (week.netCents > max) max = week.netCents; });
    return '<div class="week-chart" role="img" aria-label="' + (isWeek ? '每天' : '每周') + '净收入柱状图">' +
      weeks.map(function (week) {
        var height = week.netCents > 0 ? Math.max(6, Math.round(week.netCents / max * 100)) : 0;
        return '<div class="week-col" title="' + esc(L.money(week.netCents)) + '">' +
          '<span class="week-value">' + (week.netCents > 0 ? esc(L.moneyShort(week.netCents)) : '') + '</span>' +
          '<div class="week-track"><span class="week-bar' + (week.netCents > 0 ? '' : ' zero') + '" style="height:' + height + '%"></span></div>' +
          '<span class="week-label">' + esc(week.label) + '</span>' +
          '</div>';
      }).join('') +
      '</div>';
  }

  function renderStats() {
    var isWeek = ui.statsMode === 'week';
    var rangeRecords;
    var nav;
    var periodLabel;
    if (isWeek) {
      var range = L.weekRange(weekAnchor);
      rangeRecords = L.recordsInRange(state.records, range.start, range.end);
      nav = weekNavHtml('light');
      periodLabel = '本周';
    } else {
      rangeRecords = L.recordsInMonth(state.records, currentMonth);
      nav = monthNavHtml('light');
      periodLabel = '本月';
    }
    var scoped = L.recordsForUser(rangeRecords, ui.statsUser);
    var sum = L.summarize(scoped);
    var selectedUser = findUser(ui.statsUser);
    var label = selectedUser
      ? selectedUser.name + ' · ' + periodLabel + '净收入'
      : periodLabel + '净收入 · 全部接单人合计';
    var userRows = statsUserRows(scoped, rangeRecords, ui.statsUser);
    var groups = L.groupByProject(scoped);
    var chartMode = isWeek ? 'week' : 'month';
    var html = announcementBannerHtml() + '<header class="topbar plain"><div class="brand"><div class="brand-text">' +
      '<h1>统计</h1><small>看各位接单人的收入与项目构成</small>' +
      '</div></div></header>' +
      reportModeSwitchHtml() +
      nav +
      filterChips(rangeRecords, 'stats', ui.statsUser) +
      '<section class="stats-hero">' +
        '<div class="stat-label">' + esc(label) + '</div>' +
        '<div class="stats-amount">' + L.money(sum.netCents) + '</div>' +
        '<div class="stat-triplet">' +
          '<div><span>订单</span><strong>' + sum.count + ' 笔</strong></div>' +
          '<div><span>平均每单</span><strong>' + L.money(sum.avgCents) + '</strong></div>' +
          '<div><span>实付手续费</span><strong>' + L.money(sum.feeAfterCents) + '</strong></div>' +
        '</div>' +
      '</section>' +
      '<section class="card">' +
        '<div class="card-head"><h3>金额拆分</h3><span>订单收入 − 手续费 + 券抵扣</span></div>' +
        '<div class="fee-grid">' +
          '<div class="fee-item"><span>订单收入</span><strong>' + L.money(sum.grossCents) + '</strong></div>' +
          '<div class="fee-item"><span>手续费</span><strong>' + L.money(sum.feeCents) + '</strong></div>' +
          '<div class="fee-item coupon"><span>券抵扣</span><strong>+' + L.money(sum.couponCents) + '</strong></div>' +
        '</div>' +
      '</section>' +
      '<section class="card">' +
        '<div class="card-head"><h3>接单人</h3><span>' + (ui.statsUser ? '当前筛选' : '净收入与占比') + '</span></div>' +
        userRows +
      '</section>' +
      '<section class="card">' +
        '<div class="card-head"><h3>项目排行</h3><span>按净收入</span></div>' +
        projectRowsHtml(groups) +
      '</section>' +
      '<section class="card">' +
        '<div class="card-head"><h3>' + (isWeek ? '每天收入' : '每周收入') + '</h3><span>净收入</span></div>' +
        weekChartHtml(scoped, sum, chartMode) +
      '</section>';
    $('#statsContent').innerHTML = html;
  }

  /* ---------- 市场价 ---------- */
  function groupPrices(prices) {
    var grouped = [];
    var map = {};
    prices.slice().sort(function (a, b) {
      return (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0);
    }).forEach(function (price) {
      if (!map[price.service]) {
        map[price.service] = { service: price.service, items: [] };
        grouped.push(map[price.service]);
      }
      map[price.service].items.push(price);
    });
    return grouped;
  }

  function priceRangeMarkup(price) {
    return '¥' + L.yuanShort(price.minCents) + '–' + L.yuanShort(price.maxCents) +
      '<small>/' + esc(price.unit) + '</small>';
  }

  function renderMarket() {
    var groups = groupPrices(state.prices);
    var notice = announcementBannerHtml() + '<div class="market-notice">' + ICONS.info +
      '<span>下面是代练参考区间，不是实时报价；点任意一项可修改或删除，也可以添加自己的项目。</span>' +
      '</div>';
    var body = '';
    if (!groups.length) {
      body = '<div class="empty">' +
        '<h3>还没有市场价</h3>' +
        '<p>添加一个段位或项目的参考区间，记单时就能直接参考。</p>' +
        '<button class="ghost-btn" type="button" data-action="add-price">添加市场价</button>' +
        '</div>';
    } else {
      body = groups.map(function (group) {
        return '<div class="price-group">' +
          '<div class="price-group-head"><h2>' + esc(group.service) + '</h2><span>' + group.items.length + ' 项</span></div>' +
          group.items.map(function (price) {
            return '<button class="price-item" type="button" data-price-id="' + esc(price.id) + '">' +
              '<span class="price-main">' +
                '<span class="price-rank">' + esc(price.rank) + '</span>' +
                '<span class="price-range">' + priceRangeMarkup(price) + '</span>' +
                (price.note ? '<span class="price-note">' + esc(price.note) + '</span>' : '') +
              '</span>' +
              '<span class="price-edit">' + ICONS.edit + '</span>' +
              '</button>';
          }).join('') +
          '</div>';
      }).join('');
    }
    $('#marketContent').innerHTML = notice + body;
  }

  /* ---------- 关于与更新 ---------- */
  function safeStorageGet(key) {
    try { return window.localStorage.getItem(key); } catch (err) { return null; }
  }

  function safeStorageSet(key, value) {
    try { window.localStorage.setItem(key, value); return true; } catch (err) { return false; }
  }

  function autoUpdateEnabled() {
    return safeStorageGet(AUTO_UPDATE_KEY) !== '0';
  }

  function findApkAsset(assets) {
    if (!Array.isArray(assets)) return null;
    for (var i = 0; i < assets.length; i++) {
      var asset = assets[i];
      if (!asset || !asset.browser_download_url) continue;
      var name = String(asset.name || '');
      if (/\.apk$/i.test(name) || /\.apk(?:$|[?#])/i.test(asset.browser_download_url)) return asset;
    }
    return null;
  }

  function applyRelease(release) {
    if (!release || typeof release !== 'object') throw new Error('发布信息无法识别');
    var tag = String(release.tag_name || release.name || release.version || '').trim();
    var version = String(release.version || tag).replace(/^v/i, '').trim();
    if (!L.parseVersion(version)) throw new Error('发布信息里没有版本号');
    var asset = findApkAsset(release.assets);
    var assetUrl = String(release.apkUrl || (asset && asset.browser_download_url) || '');
    if (assetUrl.indexOf('/') === 0) assetUrl = PUBLIC_BASE_URL + assetUrl;
    var assetName = String(release.apkName || (asset && asset.name) || ('jingji-dadan-' + version + '.apk'));
    var notes = release.notes !== undefined ? release.notes : release.body;
    var newer = L.compareVersions(version, APP_VERSION) > 0;
    updateState.latest = {
      version: version,
      tag: tag || ('v' + version),
      name: String(release.name || tag || ('v' + version)),
      notes: String(notes || ''),
      releaseUrl: String(release.html_url || OPEN_URL),
      assetUrl: assetUrl,
      assetName: assetName,
      publishedAt: String(release.publishedAt || release.published_at || '')
    };
    updateState.checked = true;
    updateState.checking = false;
    updateState.error = '';
    updateState.hasUpdate = newer && !!assetUrl;
    updateState.noAsset = newer && !assetUrl;
    updateState.downloaded = false;
  }

  function handleUpdateFailure(message) {
    updateState.checking = false;
    updateState.checked = true;
    updateState.error = message || '检查更新失败，请稍后再试';
    updateState.latest = null;
    updateState.hasUpdate = false;
    updateState.noAsset = false;
    if (ui.tab === 'me') renderMe();
  }

  function handleNativeUpdateResult(raw) {
    updateState.checking = false;
    var envelope = raw;
    try {
      if (typeof raw === 'string') envelope = JSON.parse(raw);
    } catch (err) {
      handleUpdateFailure('更新服务返回了无法识别的数据');
      return;
    }
    if (!envelope || envelope.ok !== true) {
      handleUpdateFailure(envelope && envelope.error ? String(envelope.error) : '检查更新失败，请检查网络');
      return;
    }
    var release = envelope.body;
    try {
      if (typeof release === 'string') release = JSON.parse(release);
      applyRelease(release);
    } catch (err) {
      handleUpdateFailure(err && err.message ? err.message : '发布信息无法识别');
      return;
    }
    if (ui.tab === 'me') renderMe();
  }

  function handleFetchedRelease(release) {
    updateState.checking = false;
    try {
      applyRelease(release);
    } catch (err) {
      handleUpdateFailure(err && err.message ? err.message : '发布信息无法识别');
      return;
    }
    if (ui.tab === 'me') renderMe();
  }

  function checkForUpdates(manual) {
    if (updateState.checking) return;
    updateState.checking = true;
    updateState.error = '';
    updateState.downloaded = false;
    safeStorageSet(LAST_UPDATE_CHECK_KEY, String(Date.now()));
    if (manual) showToast('正在检查更新…');
    if (ui.tab === 'me') renderMe();

    var hasNative = !!(window.__native && typeof window.__native.checkUpdate === 'function');
    if (hasNative) {
      try {
        window.__native.checkUpdate();
      } catch (err) {
        handleUpdateFailure('无法连接更新服务');
      }
      return;
    }
    if (typeof window.fetch !== 'function') {
      handleUpdateFailure('当前环境不支持联网检查更新');
      return;
    }
    window.fetch(API_BASE + '/api/version', {
      method: 'GET',
      headers: { 'Accept': 'application/json' },
      cache: 'no-store'
    }).then(function (response) {
      if (!response.ok) {
        if (response.status === 404) throw new Error('更新服务暂未发布版本');
        throw new Error('更新服务返回 ' + response.status);
      }
      return response.json();
    }).then(function (release) {
      handleFetchedRelease(release);
    }).catch(function (err) {
      handleUpdateFailure(err && err.message ? err.message : '检查更新失败，请检查网络');
    });
  }

  function maybeAutoCheckUpdates() {
    if (!autoUpdateEnabled()) return;
    if (window.__autoUpdateChecked) return;
    window.__autoUpdateChecked = true;
    checkForUpdates(false);
  }

  function openExternalUrl(url) {
    if (!url) return;
    if (window.__native && typeof window.__native.openUrl === 'function') {
      try {
        window.__native.openUrl(url);
        return;
      } catch (err) {
        // 继续尝试浏览器方式
      }
    }
    try {
      window.open(url, '_blank', 'noopener');
    } catch (err) {
      showToast('无法打开链接');
    }
  }

  function downloadLatestUpdate() {
    var latest = updateState.latest;
    if (!latest || !latest.assetUrl) {
      showToast('最新版本暂未提供安装包');
      return;
    }
    if (window.__native && typeof window.__native.downloadApk === 'function') {
      try {
        window.__native.downloadApk(latest.assetUrl, latest.assetName || ('jingji-dadan-' + latest.version + '.apk'));
        updateState.downloaded = true;
        showToast('已开始下载，完成后在通知栏安装');
        if (ui.tab === 'me') renderMe();
        return;
      } catch (err) {
        // 原生下载不可用，回退到浏览器下载
      }
    }
    openExternalUrl(latest.assetUrl);
    showToast('已交给浏览器下载');
  }

  function updateSubText() {
    if (updateState.checking) return '正在检查…';
    if (updateState.error) return updateState.error;
    if (!updateState.checked) return '从正式服获取最新版本';
    if (updateState.hasUpdate) return '发现新版本 v' + updateState.latest.version;
    if (updateState.noAsset) return '已发布 v' + updateState.latest.version + '，但暂未找到 APK';
    return '已是最新版本 v' + APP_VERSION;
  }

  function updateResultHtml() {
    if (updateState.checking) {
      return '<div class="update-info">正在向正式服查询最新版本…</div>';
    }
    if (updateState.error) {
      return '<div class="update-info update-error">' + esc(updateState.error) + '</div>';
    }
    if (!updateState.checked) return '';
    if (updateState.hasUpdate) {
      var latest = updateState.latest;
      var notes = latest.notes ? '<div class="update-notes">' + esc(latest.notes).replace(/\n/g, '<br>') + '</div>' : '';
      return '<div class="update-box">' +
        '<div class="update-title">发现新版本 <b>v' + esc(latest.version) + '</b></div>' +
        notes +
        '<button class="primary-btn update-download-btn" type="button" data-action="download-update">' +
        (updateState.downloaded ? '重新下载更新' : '下载更新') + '</button>' +
        '<p class="field-hint">下载完成后在通知栏点开安装；APK 与当前版本使用同一签名，可直接覆盖升级。</p>' +
        '</div>';
    }
    if (updateState.noAsset) {
      return '<div class="update-info">已发布 v' + esc(updateState.latest.version) +
        '，但还没有 APK 资源。可以去 <button class="text-btn brand inline-link" type="button" data-action="open-app-page">应用分享页</button> 看看。</div>';
    }
    return '<div class="update-info">当前已是最新版本。</div>';
  }

  function renderAboutSection() {
    var html = '<section class="me-section">' +
      '<div class="section-head"><h2>关于与更新</h2>' +
      '<button class="text-btn brand" type="button" data-action="check-update">' +
      (updateState.checking ? '检查中…' : '检查更新') + '</button></div>' +
      '<div class="card about-panel">' +
        '<div class="about-version-row">' +
          '<span class="about-version-label">当前版本</span>' +
          '<strong class="about-version-value">v' + esc(APP_VERSION) + '</strong>' +
        '</div>' +
        '<button class="action-row" type="button" data-action="check-update">' +
          '<span class="action-icon">' + ICONS.info + '</span>' +
          '<span class="action-info"><span class="action-title">检查更新</span>' +
          '<span class="action-sub">' + esc(updateSubText()) + '</span></span>' +
          '<span class="action-chevron">' + ICONS.chevron + '</span>' +
        '</button>' +
        updateResultHtml() +
        '<div class="about-switch-row">' +
          '<span class="about-switch-text"><strong>自动检查更新</strong>' +
          '<small>每次打开 App 自动检查一次，使用正式服更新服务</small></span>' +
          '<label class="switch"><input type="checkbox" id="autoUpdateToggle"' +
          (autoUpdateEnabled() ? ' checked' : '') + ' aria-label="自动检查更新">' +
          '<span class="switch-track" aria-hidden="true"><span class="switch-thumb"></span></span></label>' +
        '</div>' +
        '<button class="action-row" type="button" data-action="open-github">' +
          '<span class="action-icon">' + ICONS.export + '</span>' +
          '<span class="action-info"><span class="action-title">开源仓库</span>' +
          '<span class="action-sub">' + esc(GITHUB_OWNER + '/' + GITHUB_REPO) + '</span></span>' +
          '<span class="action-chevron">' + ICONS.chevron + '</span>' +
        '</button>' +
        '<button class="action-row" type="button" data-action="open-license">' +
          '<span class="action-icon">' + ICONS.info + '</span>' +
          '<span class="action-info"><span class="action-title">开源许可</span>' +
          '<span class="action-sub">MIT License</span></span>' +
          '<span class="action-chevron">' + ICONS.chevron + '</span>' +
        '</button>' +
        '<button class="action-row" type="button" data-action="open-github">' +
          '<span class="action-icon">' + ICONS.chevron + '</span>' +
          '<span class="action-info"><span class="action-title">给项目点个 Star</span>' +
          '<span class="action-sub">喜欢的话去 GitHub 支持一下</span></span>' +
          '<span class="action-chevron">' + ICONS.chevron + '</span>' +
        '</button>' +
      '</div>' +
      '<p class="hint-text">更新包从正式服下载；登录账号后账本会同步到云端，未登录时只保存在本机。</p>' +
      '</section>';
    return html;
  }

  /* ---------- 公告、消息、反馈、认证、社区、商城与性能 ---------- */
  function shortDateTime(value) {
    var text = String(value || '');
    if (!text) return '';
    var date = new Date(text);
    if (!isFinite(date.getTime())) return text.slice(0, 16).replace('T', ' ');
    function pad(n) { return n < 10 ? '0' + n : String(n); }
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) +
      ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
  }

  function loadMeta() {
    if (typeof window.fetch !== 'function') return Promise.resolve();
    return apiRequest('GET', '/api/meta').then(function (res) {
      if (!res || typeof res !== 'object') return;
      if (Number(res.deviceRegistrationLimit) > 0) meta.deviceRegistrationLimit = Number(res.deviceRegistrationLimit);
      if (Number(res.guestTrialDays) > 0) meta.guestTrialDays = Number(res.guestTrialDays);
      if (Array.isArray(res.feedbackCategories) && res.feedbackCategories.length) meta.feedbackCategories = res.feedbackCategories;
      if (Array.isArray(res.badges)) meta.badges = res.badges;
      if (res.openUrl) meta.openUrl = String(res.openUrl);
      if (res.webUrl) meta.webUrl = String(res.webUrl);
      if (res.mailConfigured !== undefined) meta.mailConfigured = !!res.mailConfigured;
      if (ui.tab === 'me' && !hasOpenOverlay()) renderMe();
    }).catch(function () { /* 离线或未开放时用内置默认值 */ });
  }

  function dismissedAnnouncementIds() {
    var list = readJsonStorage(ANNOUNCEMENT_DISMISS_KEY);
    return Array.isArray(list) ? list.map(function (id) { return String(id); }) : [];
  }

  function announcementBannerHtml() {
    if (!announcements.length) return '';
    var dismissed = dismissedAnnouncementIds();
    var html = '';
    for (var i = 0; i < announcements.length && i < 2; i += 1) {
      var item = announcements[i];
      if (dismissed.indexOf(String(item.id)) >= 0) continue;
      var level = item.level === 'warning' || item.level === 'danger' ? item.level : (item.level === 'success' ? 'success' : 'info');
      html += '<div class="announce-banner announce-' + level + '">' +
        '<div class="announce-main"><strong>' + esc(item.title || '公告') + '</strong>' +
        '<p>' + esc(item.content || '').replace(/\n/g, '<br>') + '</p></div>' +
        '<button class="announce-close" type="button" data-action="dismiss-announcement" data-announcement-id="' + esc(item.id) + '" aria-label="关闭公告">×</button>' +
        '</div>';
    }
    return html;
  }

  function loadAnnouncements() {
    if (typeof window.fetch !== 'function') return Promise.resolve();
    return apiRequest('GET', '/api/announcements').then(function (res) {
      announcements = Array.isArray(res && res.items) ? res.items : [];
      announcementsLoaded = true;
      if (ui.tab === 'community' && (communityState.composerOpen || communityState.openPost)) return;
      if (ui.tab !== 'community' && !hasOpenOverlay()) renderTab(ui.tab);
    }).catch(function () { announcementsLoaded = true; });
  }

  function dismissAnnouncement(id) {
    if (!id) return;
    var list = dismissedAnnouncementIds();
    if (list.indexOf(String(id)) < 0) list.push(String(id));
    if (list.length > 60) list = list.slice(-60);
    safeStorageSet(ANNOUNCEMENT_DISMISS_KEY, JSON.stringify(list));
    renderTab(ui.tab);
  }

  function loadMessages() {
    if (!isLoggedIn() || typeof window.fetch !== 'function') return Promise.resolve();
    messagesState.loading = true;
    messagesState.error = '';
    return apiRequest('GET', '/api/messages').then(function (res) {
      messagesState.items = Array.isArray(res && res.items) ? res.items : [];
      messagesState.unreadCount = Number(res && res.unreadCount) || 0;
      messagesState.mailConfigured = !!(res && res.mailConfigured);
      messagesState.loaded = true;
      messagesState.loading = false;
      auth.unreadMessages = messagesState.unreadCount;
      storeAuth();
      if (feedbackState) { /* 保持界面结构简单 */ }
    }).catch(function (err) {
      messagesState.loading = false;
      messagesState.error = apiErrorText(err);
      if (err && err.status === 401) sessionExpired();
    });
  }

  function renderMessagesSection() {
    var unread = Number(auth.unreadMessages) || 0;
    var html = '<section class="me-section">' +
      '<div class="section-head"><h2>消息通知' + (unread > 0 ? ' <span class="unread-badge">' + unread + '</span>' : '') + '</h2>' +
      '<button class="text-btn brand" type="button" data-action="toggle-messages">' +
      (messagesState.open ? '收起' : '查看消息') + '</button></div>';
    if (!messagesState.open) {
      html += '<div class="card message-preview"><button class="action-row" type="button" data-action="toggle-messages">' +
        '<span class="action-icon">' + ICONS.info + '</span>' +
        '<span class="action-info"><span class="action-title">系统通知与福利</span>' +
        '<span class="action-sub">' + (isLoggedIn()
          ? (unread > 0 ? '有 ' + unread + ' 条未读消息' : '暂时没有未读消息')
          : '登录后查看管理员发送的福利和通知') + '</span></span>' +
        '<span class="action-chevron">' + ICONS.chevron + '</span></button></div>';
      return html + '</section>';
    }
    if (!isLoggedIn()) {
      html += '<div class="card mini-empty">登录后可查看消息通知。<br>' +
        '<button class="text-btn brand" type="button" data-action="switch-me">去登录</button></div>';
      return html + '</section>';
    }
    if (messagesState.loading && !messagesState.loaded) {
      html += '<div class="card mini-empty">正在加载消息…</div>';
      return html + '</section>';
    }
    html += '<div class="card messages-card">';
    if (messagesState.error) {
      html += '<div class="mini-empty">' + esc(messagesState.error) +
        ' <button class="text-btn brand" type="button" data-action="refresh-messages">重试</button></div>';
    } else if (!messagesState.items.length) {
      html += '<div class="mini-empty">还没有消息。注册新账号会获得 7 天 VIP 和欢迎通知。</div>';
    } else {
      html += '<div class="messages-head">' +
        '<span>' + (unread > 0 ? unread + ' 条未读' : '全部已读') + '</span>' +
        '<button class="text-btn brand" type="button" data-action="mark-messages-read"' + (unread > 0 ? '' : ' disabled') + '>全部标为已读</button>' +
        '</div>' +
        '<div class="message-list">' + messagesState.items.slice(0, 30).map(function (item) {
          return '<div class="message-item' + (item.read ? '' : ' unread') + '">' +
            '<div class="message-item-head"><strong>' + esc(item.title || '系统通知') + '</strong>' +
            '<span>' + esc(shortDateTime(item.createdAt)) + '</span></div>' +
            '<p>' + esc(item.content || '').replace(/\n/g, '<br>') + '</p>' +
            (item.vipDays ? '<span class="message-tag">VIP +' + esc(item.vipDays) + ' 天</span>' : '') +
            (item.emailStatus === 'sent' ? '<span class="message-tag good">已发送邮件</span>' : '') +
            '</div>';
        }).join('') + '</div>';
    }
    if (unread > 0) {
      // 消息已展示后自动标记已读，后续刷新立即反映。
      window.setTimeout(function () {
        if (isLoggedIn() && messagesState.open && messagesState.unreadCount > 0) markMessagesRead(); 
      }, 600);
    }
    html += '</div></section>';
    return html;
  }

  function toggleMessages() {
    messagesState.open = !messagesState.open;
    if (messagesState.open && isLoggedIn() && !messagesState.loaded && !messagesState.loading) {
      loadMessages().then(function () { if (ui.tab === 'me') renderMe(); });
    }
    if (ui.tab === 'me') renderMe();
  }

  function markMessagesRead() {
    if (!isLoggedIn()) return Promise.resolve();
    return apiRequest('POST', '/api/messages/read', {}).then(function () {
      messagesState.items = messagesState.items.map(function (item) {
        item.read = true; return item;
      });
      messagesState.unreadCount = 0;
      auth.unreadMessages = 0;
      storeAuth();
      if (ui.tab === 'me') renderMe();
    }).catch(function () { /* 下次打开会再次拉取 */ });
  }

  function feedbackTickets() {
    var list = readJsonStorage(FEEDBACK_TICKETS_KEY);
    return Array.isArray(list) ? list.filter(function (t) { return typeof t === 'string' && t.length >= 20; }) : [];
  }

  function saveFeedbackTicket(ticket) {
    if (!ticket) return;
    var list = feedbackTickets();
    if (list.indexOf(ticket) < 0) list.unshift(ticket);
    safeStorageSet(FEEDBACK_TICKETS_KEY, JSON.stringify(list.slice(0, 50)));
  }

  function loadFeedbackList() {
    feedbackState.loading = true;
    return apiRequest('POST', '/api/feedback/list', { tickets: feedbackTickets() }).then(function (res) {
      feedbackState.items = Array.isArray(res && res.items) ? res.items : [];
      feedbackState.loaded = true;
      feedbackState.loading = false;
      if (Number(res && res.retentionHours) > 0) feedbackState.retentionHours = Number(res.retentionHours);
      if (feedbackState.open) renderFeedbackOverlay();
    }).catch(function (err) {
      feedbackState.loading = false;
      feedbackState.error = apiErrorText(err);
      if (feedbackState.open) renderFeedbackOverlay();
    });
  }

  function openFeedback() {
    feedbackState.open = true;
    feedbackState.error = '';
    feedbackState.notice = '';
    if (!feedbackState.category || meta.feedbackCategories.indexOf(feedbackState.category) < 0) {
      feedbackState.category = meta.feedbackCategories[0] || '其他';
    }
    if (!feedbackState.contact) {
      var p = profileOf();
      feedbackState.contact = (p.wechatId || (p.emails && p.emails[0]) || '');
    }
    openOverlay('feedback');
    renderFeedbackOverlay();
    loadFeedbackList();
  }

  function captureFeedbackInputs() {
    var content = $('#feedbackContent');
    var contact = $('#feedbackContact');
    var category = $('#feedbackCategory');
    if (content) feedbackState.content = content.value;
    if (contact) feedbackState.contact = contact.value;
    if (category) feedbackState.category = category.value;
  }

  function renderFeedbackOverlay() {
    if (!isOpen('feedback')) return;
    captureFeedbackInputs();
    var body = $('#feedbackBody');
    if (!body) return;
    var categories = meta.feedbackCategories.length ? meta.feedbackCategories : ['其他'];
    var options = categories.map(function (cat) {
      return '<option value="' + esc(cat) + '"' + (feedbackState.category === cat ? ' selected' : '') + '>' + esc(cat) + '</option>';
    }).join('');
    var html = '<p class="field-hint">反馈提交后可以在本页查看管理员回复。已解决的反馈保留 ' +
      Number(feedbackState.retentionHours || 168) + ' 小时后自动清理，请复制保存记录。</p>' +
      '<div class="card feedback-form">' +
        '<label class="field-block"><span class="field-label">问题分类</span>' +
        '<select class="field-input" id="feedbackCategory">' + options + '</select></label>' +
        '<label class="field-block"><span class="field-label">反馈内容（至少 5 个字）</span>' +
        '<textarea class="field-input" id="feedbackContent" rows="5" maxlength="2000" placeholder="请描述遇到的问题或建议，不要填写密码等敏感信息">' + esc(feedbackState.content) + '</textarea></label>' +
        '<label class="field-block"><span class="field-label">联系方式（选填）</span>' +
        '<input class="field-input" id="feedbackContact" type="text" maxlength="120" placeholder="微信号或邮箱" value="' + esc(feedbackState.contact) + '"></label>' +
        '<div class="form-error" id="feedbackError" role="alert"' + (feedbackState.error ? '' : ' hidden') + '>' + esc(feedbackState.error) + '</div>' +
        '<button class="primary-btn" type="button" data-action="submit-feedback"' + (feedbackState.submitting ? ' disabled' : '') + '>' +
        (feedbackState.submitting ? '正在提交…' : '提交反馈') + '</button>' +
      '</div>';
    if (feedbackState.notice) html = '<div class="notice-inline good">' + esc(feedbackState.notice) + '</div>' + html;
    html += '<div class="feedback-history"><h3>我的反馈</h3>';
    if (feedbackState.loading && !feedbackState.loaded) {
      html += '<div class="mini-empty">正在加载反馈记录…</div>';
    } else if (!feedbackState.items.length) {
      html += '<div class="mini-empty">还没有提交过反馈。</div>';
    } else {
      html += feedbackState.items.map(function (item) {
        var status = item.archived ? '已解决并归档' : (item.status === 'replied' ? '管理员已回复' : (item.status === 'resolved' ? '已解决' : '待处理'));
        var replies = (item.replies || []).map(function (reply) {
          return '<div class="feedback-reply"><strong>管理员回复</strong><p>' + esc(reply.content || reply.text || '') + '</p></div>';
        }).join('');
        var expiry = item.archived && item.expiresAt ? '<p class="field-hint">记录将在 ' + esc(shortDateTime(item.expiresAt)) + ' 后清理。</p>' : '';
        return '<div class="card feedback-item">' +
          '<div class="feedback-item-head"><span>' + esc(item.category || '其他') + '</span>' +
          '<span class="feedback-status">' + esc(status) + '</span></div>' +
          '<p class="feedback-content">' + esc(item.content || '').replace(/\n/g, '<br>') + '</p>' +
          '<p class="field-hint">' + esc(shortDateTime(item.createdAt)) + '</p>' + replies + expiry + '</div>';
      }).join('');
    }
    html += '</div>';
    body.innerHTML = html;
  }

  function submitFeedback() {
    if (feedbackState.submitting) return;
    captureFeedbackInputs();
    var content = String(feedbackState.content || '').trim();
    var errorEl = $('#feedbackError');
    setError(errorEl, '');
    if (content.length < 5) {
      feedbackState.error = '反馈内容至少 5 个字';
      setError(errorEl, feedbackState.error);
      return;
    }
    if (content.length > 2000) {
      feedbackState.error = '反馈内容太长了（最多 2000 字）';
      setError(errorEl, feedbackState.error);
      return;
    }
    feedbackState.submitting = true;
    var button = $('#feedbackBody [data-action="submit-feedback"]');
    if (button) { button.disabled = true; button.textContent = '正在提交…'; }
    apiRequest('POST', '/api/feedback', {
      category: feedbackState.category || '其他',
      content: content,
      contact: String(feedbackState.contact || '').trim(),
      appVersion: APP_VERSION,
      deviceId: getDeviceId()
    }).then(function (res) {
      saveFeedbackTicket(res && res.ticket);
      feedbackState.content = '';
      feedbackState.category = meta.feedbackCategories[0] || '其他';
      feedbackState.notice = '反馈已提交，工单号已保存在本机，管理员回复会显示在这里。';
      feedbackState.error = '';
      return loadFeedbackList();
    }).catch(function (err) {
      feedbackState.error = apiErrorText(err);
      setError($('#feedbackError'), feedbackState.error);
    }).then(function () {
      feedbackState.submitting = false;
      if (isOpen('feedback')) renderFeedbackOverlay();
    });
  }

  function openVerification() {
    if (!isLoggedIn()) {
      showToast('登录后才能申请认证');
      switchTab('me');
      return;
    }
    verificationState.error = '';
    verificationState.notice = '';
    openOverlay('verification');
    renderVerificationOverlay();
    loadVerification();
  }

  function loadVerification() {
    if (!isLoggedIn()) return Promise.resolve();
    verificationState.loading = true;
    if (isOpen('verification')) renderVerificationOverlay();
    return apiRequest('GET', '/api/verification/mine').then(function (res) {
      verificationState.items = Array.isArray(res && res.items) ? res.items : [];
      verificationState.thresholds = (res && res.thresholds) || {};
      verificationState.badge = String((res && res.badge) || auth.badge || 'user');
      verificationState.loading = false;
      verificationState.loaded = true;
      if (res) applyAuthProfile({ badge: res.badge, badgeLabel: res.badgeLabel });
      storeAuth();
    }).catch(function (err) {
      verificationState.loading = false;
      verificationState.error = apiErrorText(err);
      if (err && err.status === 401) sessionExpired();
    }).then(function () {
      if (isOpen('verification')) renderVerificationOverlay();
    });
  }

  function renderVerificationOverlay() {
    if (!isOpen('verification')) return;
    var body = $('#verificationBody');
    if (!body) return;
    var thresholds = verificationState.thresholds || {};
    var current = verificationState.badge || auth.badge || 'user';
    var plans = [
      { key: 'booster', name: '打手', score: thresholds.booster || 1200 },
      { key: 'gold', name: '黄金打手', score: thresholds.gold || 1800 },
      { key: 'god', name: '战神打手', score: thresholds.god || 2100 }
    ];
    var html = '<div class="card verify-hero"><strong>当前认证</strong>' +
      '<div class="verify-current">' + badgeHtml(current, auth.badgeLabel || badgeLabelOf(current)) + '</div>' +
      '<p class="field-hint">' + esc(vipText()) + '。认证由管理员人工审核，请如实填写巅峰赛最高分。</p></div>' +
      '<div class="verify-plans">' + plans.map(function (plan) {
        return '<div class="verify-plan"><strong>' + esc(plan.name) + '</strong>' +
          '<span>巅峰赛 ≥ ' + esc(plan.score) + ' 分</span></div>';
      }).join('') + '</div>' +
      '<div class="card verify-form">' +
        '<label class="field-block"><span class="field-label">申请等级</span>' +
        '<select class="field-input" id="verifyBadge">' +
          plans.map(function (plan) { return '<option value="' + esc(plan.key) + '">' + esc(plan.name) + '</option>'; }).join('') +
          '<option value="admin">管理员（仅限管理员邀请/授权）</option>' +
        '</select></label>' +
        '<label class="field-block"><span class="field-label">巅峰赛最高分</span>' +
        '<input class="field-input" id="verifyScore" type="number" min="0" max="10000" inputmode="numeric" placeholder="例如 1800"></label>' +
        '<label class="field-block"><span class="field-label">申请说明（选填；申请管理员必填）</span>' +
        '<textarea class="field-input" id="verifyNote" rows="3" maxlength="500" placeholder="自己的擅长位置、接单经验或申请理由"></textarea></label>' +
        '<div class="form-error" id="verifyError" role="alert"' + (verificationState.error ? '' : ' hidden') + '>' + esc(verificationState.error) + '</div>' +
        '<button class="primary-btn" type="button" data-action="submit-verification"' + (verificationState.applying ? ' disabled' : '') + '>' +
        (verificationState.applying ? '正在提交…' : '提交认证申请') + '</button>' +
      '</div>';
    if (verificationState.notice) html = '<div class="notice-inline good">' + esc(verificationState.notice) + '</div>' + html;
    html += '<div class="verify-history"><h3>我的申请记录</h3>';
    if (verificationState.loading && !verificationState.loaded) {
      html += '<div class="mini-empty">正在加载认证记录…</div>';
    } else if (!verificationState.items.length) {
      html += '<div class="mini-empty">还没有认证申请记录。</div>';
    } else {
      var statusText = { pending: '待审核', approved: '已通过', rejected: '未通过' };
      html += verificationState.items.map(function (item) {
        return '<div class="card verify-item"><div class="verify-item-head"><strong>' + esc(item.badgeLabel || badgeLabelOf(item.badge)) + '</strong>' +
          '<span class="verify-status">' + esc(statusText[item.status] || '待审核') + '</span></div>' +
          '<p class="field-hint">巅峰赛 ' + esc(item.peakScore || 0) + ' 分 · ' + esc(shortDateTime(item.createdAt)) + '</p>' +
          (item.note ? '<p>说明：' + esc(item.note) + '</p>' : '') +
          (item.adminNote ? '<div class="feedback-reply"><strong>管理员说明</strong><p>' + esc(item.adminNote) + '</p></div>' : '') +
          '</div>';
      }).join('');
    }
    html += '</div>';
    body.innerHTML = html;
  }

  function submitVerification() {
    if (verificationState.applying) return;
    var badgeEl = $('#verifyBadge');
    var scoreEl = $('#verifyScore');
    var noteEl = $('#verifyNote');
    var badge = badgeEl ? badgeEl.value : 'booster';
    var score = scoreEl ? Number(scoreEl.value) : 0;
    var note = noteEl ? noteEl.value : '';
    verificationState.error = '';
    if (!isFinite(score) || score < 0 || score > 10000) {
      verificationState.error = '请填写正确的巅峰赛分数';
      setError($('#verifyError'), verificationState.error);
      return;
    }
    verificationState.applying = true;
    renderVerificationOverlay();
    apiRequest('POST', '/api/verification', { badge: badge, peakScore: Math.round(score), note: note }).then(function () {
      verificationState.notice = '认证申请已提交，等待管理员审核。审核结果会出现在消息通知里。';
      verificationState.error = '';
      return loadVerification();
    }).catch(function (err) {
      verificationState.error = apiErrorText(err);
    }).then(function () {
      verificationState.applying = false;
      if (isOpen('verification')) renderVerificationOverlay();
    });
  }

  function communityAuthorHtml(author) {
    if (!author) return '<span class="community-author">未知用户</span>';
    var name = author.nickname || author.username || '用户';
    var label = author.role === 'admin' ? '管理员' : (author.badgeLabel || badgeLabelOf(author.badge));
    return '<span class="community-author">' + badgeHtml(author.role === 'admin' ? 'admin' : author.badge, label) +
      '<span>' + esc(name) + '</span></span>';
  }

  function communityPostExcerpt(text) {
    var s = String(text || '').replace(/\s+/g, ' ').trim();
    return s.length > 100 ? s.slice(0, 100) + '…' : s;
  }

  function renderCommunity() {
    var html = announcementBannerHtml();
    var composer = '';
    if (!isLoggedIn()) {
      composer = '<div class="card mini-empty">登录后才能发帖和回复。游客可以浏览全部帖子。<br>' +
        '<button class="text-btn brand" type="button" data-action="switch-me">去登录</button></div>';
    } else if (communityState.composerOpen) {
      composer = '<div class="card community-composer">' +
        '<label class="field-block"><span class="field-label">标题</span>' +
        '<input class="field-input" id="communityTitle" type="text" maxlength="80" placeholder="2–80 个字" value="' + esc(communityState.newTitle) + '"></label>' +
        '<label class="field-block"><span class="field-label">内容</span>' +
        '<textarea class="field-input" id="communityPostContent" rows="5" maxlength="2000" placeholder="分享打单经验、市场观察或提问">' + esc(communityState.newContent) + '</textarea></label>' +
        '<div class="form-error" id="communityError" role="alert"' + (communityState.error ? '' : ' hidden') + '>' + esc(communityState.error) + '</div>' +
        '<div class="composer-actions"><button class="ghost-btn" type="button" data-action="cancel-post">取消</button>' +
        '<button class="primary-btn" type="button" data-action="create-post"' + (communityState.busy ? ' disabled' : '') + '>发布</button></div></div>';
    }
    if (communityState.openPost) {
      var post = communityState.openPost;
      if (post.loading) {
        html += '<div class="card mini-empty">正在加载帖子…</div>';
        $('#communityContent').innerHTML = html;
        return;
      }
      var canDelete = isLoggedIn() && (auth.role === 'admin' || (post.author && String(post.author.username || '') === String(auth.username || '')));
      html += '<div class="community-detail">' +
        '<button class="text-btn brand" type="button" data-action="community-back">← 返回帖子列表</button>' +
        '<article class="card community-post-detail">' +
          '<h2>' + esc(post.title || '') + '</h2>' +
          '<div class="community-meta">' + communityAuthorHtml(post.author) + '<span>' + esc(shortDateTime(post.createdAt)) + '</span></div>' +
          '<p class="community-body">' + esc(post.content || '').replace(/\n/g, '<br>') + '</p>' +
          (canDelete ? '<button class="text-btn danger" type="button" data-action="delete-post">删除帖子</button>' : '') +
        '</article>' +
        '<div class="card community-replies"><h3>回复（' + communityState.replies.length + '）</h3>' +
          (communityState.replies.length ? communityState.replies.map(function (reply) {
            return '<div class="community-reply"><div class="community-meta">' + communityAuthorHtml(reply.author) +
              '<span>' + esc(shortDateTime(reply.createdAt)) + '</span></div>' +
              '<p>' + esc(reply.content || '').replace(/\n/g, '<br>') + '</p></div>';
          }).join('') : '<div class="mini-empty">还没有回复。</div>') +
        '</div>' +
        (isLoggedIn()
          ? '<div class="card community-reply-form"><label class="field-block"><span class="field-label">写回复</span>' +
            '<textarea class="field-input" id="communityReply" rows="3" maxlength="1000" placeholder="友善交流">' + esc(communityState.replyDraft) + '</textarea></label>' +
            '<div class="form-error" id="communityError" role="alert"' + (communityState.error ? '' : ' hidden') + '>' + esc(communityState.error) + '</div>' +
            '<button class="primary-btn" type="button" data-action="reply-post"' + (communityState.busy ? ' disabled' : '') + '>发送回复</button></div>'
          : '<div class="card mini-empty">登录后可以回复帖子。</div>') +
        '</div>';
      $('#communityContent').innerHTML = html;
      return;
    }
    html += composer;
    if (communityState.loading && !communityState.loaded) {
      html += '<div class="card mini-empty">正在加载社区帖子…</div>';
    } else if (communityState.error && !communityState.posts.length) {
      html += '<div class="card mini-empty">' + esc(communityState.error) +
        ' <button class="text-btn brand" type="button" data-action="refresh-community">重试</button></div>';
    } else if (!communityState.posts.length) {
      html += '<div class="empty"><h3>社区还没有帖子</h3><p>登录后发第一帖，分享你的打单经验。</p></div>';
    } else {
      html += '<div class="community-list">' + communityState.posts.map(function (item) {
        return '<button class="card community-post-card" type="button" data-action="open-post" data-post-id="' + esc(item.id) + '">' +
          '<div class="community-meta">' + communityAuthorHtml(item.author) + '<span>' + esc(shortDateTime(item.createdAt)) + '</span></div>' +
          '<h3>' + esc(item.title || '') + '</h3>' +
          '<p>' + esc(communityPostExcerpt(item.content)) + '</p>' +
          '<div class="community-card-foot"><span>' + esc(item.replyCount || 0) + ' 条回复</span><span>查看 →</span></div>' +
          '</button>';
      }).join('') + '</div>';
    }
    $('#communityContent').innerHTML = html;
    if (!communityState.loaded && !communityState.loading) loadCommunityPosts();
  }

  function loadCommunityPosts() {
    if (communityState.loading) return Promise.resolve();
    communityState.loading = true;
    communityState.error = '';
    return apiRequest('GET', '/api/community/posts?limit=50').then(function (res) {
      communityState.posts = Array.isArray(res && res.posts) ? res.posts : [];
      communityState.loaded = true;
      communityState.loading = false;
    }).catch(function (err) {
      communityState.loading = false;
      communityState.error = apiErrorText(err);
    }).then(function () {
      if (ui.tab === 'community' && !communityState.openPost) renderCommunity();
    });
  }

  function openCommunityPost(id) {
    if (!id) return;
    communityState.openPost = { id: Number(id), loading: true };
    communityState.replies = [];
    communityState.error = '';
    communityState.replyDraft = '';
    if (ui.tab === 'community') renderCommunity();
    apiRequest('GET', '/api/community/posts/' + encodeURIComponent(String(id))).then(function (res) {
      communityState.openPost = res && res.post ? res.post : null;
      communityState.replies = Array.isArray(res && res.replies) ? res.replies : [];
      communityState.loaded = true;
      communityState.loading = false;
    }).catch(function (err) {
      communityState.openPost = null;
      showToast(apiErrorText(err));
    }).then(function () {
      if (ui.tab === 'community') renderCommunity();
    });
  }

  function backToCommunityList() {
    communityState.openPost = null;
    communityState.replies = [];
    communityState.error = '';
    renderCommunity();
  }

  function captureCommunityComposer() {
    var title = $('#communityTitle');
    var content = $('#communityPostContent');
    if (title) communityState.newTitle = title.value;
    if (content) communityState.newContent = content.value;
  }

  function submitCommunityPost() {
    if (communityState.busy) return;
    if (!isLoggedIn()) { showToast('登录后才能发帖'); switchTab('me'); return; }
    captureCommunityComposer();
    communityState.error = '';
    if (String(communityState.newTitle || '').trim().length < 2) {
      communityState.error = '标题至少 2 个字';
      if (ui.tab === 'community') renderCommunity();
      return;
    }
    if (String(communityState.newContent || '').trim().length < 1) {
      communityState.error = '请填写帖子内容';
      if (ui.tab === 'community') renderCommunity();
      return;
    }
    communityState.busy = true;
    renderCommunity();
    apiRequest('POST', '/api/community/posts', {
      title: communityState.newTitle, content: communityState.newContent
    }).then(function () {
      communityState.newTitle = '';
      communityState.newContent = '';
      communityState.composerOpen = false;
      communityState.busy = false;
      return loadCommunityPosts();
    }).catch(function (err) {
      communityState.busy = false;
      communityState.error = apiErrorText(err);
      if (ui.tab === 'community') renderCommunity();
    });
  }

  function submitCommunityReply() {
    if (communityState.busy || !communityState.openPost) return;
    var input = $('#communityReply');
    communityState.replyDraft = input ? input.value : '';
    communityState.error = '';
    if (String(communityState.replyDraft || '').trim().length < 1) {
      communityState.error = '请填写回复内容';
      renderCommunity();
      return;
    }
    communityState.busy = true;
    renderCommunity();
    apiRequest('POST', '/api/community/posts/' + encodeURIComponent(String(communityState.openPost.id)) + '/replies', {
      content: communityState.replyDraft
    }).then(function () {
      communityState.busy = false;
      communityState.replyDraft = '';
      var id = communityState.openPost && communityState.openPost.id;
      openCommunityPost(id);
      loadCommunityPosts();
    }).catch(function (err) {
      communityState.busy = false;
      communityState.error = apiErrorText(err);
      if (ui.tab === 'community') renderCommunity();
    });
  }

  function deleteCommunityPost() {
    if (!communityState.openPost || communityState.busy) return;
    var id = communityState.openPost.id;
    showConfirm({
      title: '删除帖子？',
      text: '删除后帖子和回复都无法恢复。',
      okText: '删除',
      danger: true,
      onOk: function () {
        communityState.busy = true;
        apiRequest('DELETE', '/api/community/posts/' + encodeURIComponent(String(id))).then(function () {
          communityState.busy = false;
          communityState.openPost = null;
          communityState.replies = [];
          communityState.loaded = false;
          if (ui.tab === 'community') {
            renderCommunity();
            loadCommunityPosts();
          }
          showToast('帖子已删除');
        }).catch(function (err) {
          communityState.busy = false;
          showToast(apiErrorText(err));
        });
      }
    });
  }

  function renderMall() {
    var logged = isLoggedIn();
    var html = announcementBannerHtml();
    html += '<section class="mall-hero card">' +
      '<div class="mall-hero-head"><span class="mall-hero-mark">先</span><div><h2>超凡先锋商城</h2>' +
      '<p>商城与代练账本完全分开：商城订单不会写入收入记录。</p></div></div>' +
      '<div class="mall-gate ' + (logged ? 'is-open' : '') + '">' +
        (logged
          ? '<strong>已登录 @' + esc(auth.username) + '</strong><span>' + badgeHtml(auth.badge, auth.badgeLabel) + ' 可以下单</span>'
          : '<strong>商城下单必须注册账号</strong><span>游客可以浏览，登录/注册后才能预约下单。</span>') +
      '</div>' +
      (logged ? '' : '<button class="primary-btn" type="button" data-action="open-account">登录 / 注册后下单</button>') +
    '</section>';
    html += '<section class="me-section"><div class="section-head"><h2>商品与下单</h2><span class="section-side">商品陆续上架中</span></div>' +
      '<div class="card mall-product">' +
        '<div class="mall-product-main"><span class="mall-stock">预约</span><h3>超凡先锋商城预约单</h3>' +
        '<p>商品正式上架后可预约。下单需注册账号，联系方式和数量会交给管理员。</p></div>' +
        '<button class="primary-btn small-primary mall-order-btn" type="button" data-action="mall-order" data-product="超凡先锋商城预约单">预约下单</button>' +
      '</div>' +
      '<p class="hint-text">当前为商城占位页，具体商品、价格和支付方式后续补充。预约单仅记录联系方式与需求，不产生支付。</p>' +
      '</section>';
    html += '<section class="me-section"><div class="section-head"><h2>合作入驻申请</h2>' +
      '<button class="text-btn brand" type="button" data-action="toggle-mall-apply">' +
      (mallState.applyOpen ? '收起' : '申请合作入驻') + '</button></div>' +
      '<div class="card mall-apply-card">' +
        '<p class="hint-text">商家、工作室、供货或服务合作请留下联系方式。提交后由管理员在管理端查看，管理员主动联系。' +
        (logged ? '' : ' 你可以先登录再申请，方便管理员核对账号。') + '</p>' +
        (mallState.notice ? '<div class="notice-inline good">' + esc(mallState.notice) + '</div>' : '') +
        (mallState.error ? '<div class="form-error" role="alert">' + esc(mallState.error) + '</div>' : '') +
        (mallState.applyOpen
          ? '<label class="field-block"><span class="field-label">联系人 / 商家名称</span>' +
            '<input class="field-input" id="mallApplyName" type="text" maxlength="40" placeholder="2–40 个字"></label>' +
            '<label class="field-block"><span class="field-label">联系方式（必填）</span>' +
            '<input class="field-input" id="mallApplyContact" type="text" maxlength="120" placeholder="微信号 / 手机号 / 邮箱"></label>' +
            '<label class="field-block"><span class="field-label">合作类型（选填）</span>' +
            '<select class="field-input" id="mallApplyKind">' +
              '<option value="商家入驻">商家入驻</option><option value="工作室合作">工作室合作</option>' +
              '<option value="供货合作">供货合作</option><option value="其他合作">其他合作</option>' +
            '</select></label>' +
            '<label class="field-block"><span class="field-label">合作说明（选填）</span>' +
            '<textarea class="field-input" id="mallApplyNote" rows="3" maxlength="500" placeholder="介绍你的业务、商品或合作意向"></textarea></label>' +
            '<button class="primary-btn" type="button" data-action="submit-mall-apply"' + (mallState.applying ? ' disabled' : '') + '>' +
            (mallState.applying ? '正在提交…' : '提交合作入驻申请') + '</button>'
          : '') +
      '</div></section>';
    if (logged) {
      html += '<section class="me-section"><div class="section-head"><h2>我的商城订单</h2></div>' +
        '<div class="card mall-orders">';
      if (!mallState.ordersLoaded) {
        html += '<div class="mini-empty">正在加载订单…</div>';
      } else if (!mallState.myOrders.length) {
        html += '<div class="mini-empty">还没有预约单。点击上方「预约下单」即可提交。</div>';
      } else {
        html += mallState.myOrders.map(function (order) {
          return '<div class="mall-order-row"><div><strong>' + esc(order.product) + '</strong>' +
            '<span>' + esc(order.quantity) + ' 件 · ' + esc(shortDateTime(order.createdAt)) + '</span>' +
            '<span class="mall-order-contact">联系：' + esc(order.contact) + '</span></div>' +
            '<span class="mall-order-status">' + (order.status === 'handled' ? '已处理' : '待处理') + '</span></div>';
        }).join('');
      }
      html += '</div></section>';
    }
    $('#mallContent').innerHTML = html;
    if (logged && !mallState.ordersLoaded && !mallState.loading) loadMallOrders();
  }

  function loadMallOrders() {
    if (!isLoggedIn() || mallState.loading) return Promise.resolve();
    mallState.loading = true;
    return apiRequest('GET', '/api/mall/orders/mine').then(function (res) {
      mallState.myOrders = Array.isArray(res && res.items) ? res.items : [];
      mallState.ordersLoaded = true;
      mallState.loading = false;
    }).catch(function () {
      mallState.ordersLoaded = true;
      mallState.loading = false;
    }).then(function () {
      if (ui.tab === 'mall') renderMall();
    });
  }

  function toggleMallApply() {
    mallState.applyOpen = !mallState.applyOpen;
    mallState.error = '';
    renderMall();
  }

  function submitMallApplication() {
    if (mallState.applying) return;
    var nameEl = $('#mallApplyName');
    var contactEl = $('#mallApplyContact');
    var kindEl = $('#mallApplyKind');
    var noteEl = $('#mallApplyNote');
    var name = String(nameEl && nameEl.value || '').trim();
    var contact = String(contactEl && contactEl.value || '').trim();
    var kind = String(kindEl && kindEl.value || '').trim();
    var note = String(noteEl && noteEl.value || '').trim();
    mallState.error = '';
    if (name.length < 2) { mallState.error = '联系人 / 商家名称至少 2 个字'; renderMall(); return; }
    if (contact.length < 3) { mallState.error = '请填写有效的联系方式'; renderMall(); return; }
    mallState.applying = true;
    renderMall();
    apiRequest('POST', '/api/mall/applications', { name: name, contact: contact, kind: kind, note: note }).then(function () {
      mallState.applying = false;
      mallState.applyOpen = false;
      mallState.notice = '合作入驻申请已提交，管理员会在管理端查看并联系你。';
      mallState.error = '';
      if (ui.tab === 'mall') renderMall();
      showToast('合作入驻申请已提交');
    }).catch(function (err) {
      mallState.applying = false;
      mallState.error = apiErrorText(err);
      if (ui.tab === 'mall') renderMall();
    });
  }

  function startMallOrder(product) {
    if (!isLoggedIn()) {
      showToast('商城下单必须注册账号，请先登录或注册');
      switchTab('me');
      var input = $('#acctUser');
      if (input) { try { input.focus(); } catch (err) { /* ignore */ } }
      return;
    }
    mallState.orderProduct = product || '超凡先锋商城预约单';
    mallState.orderError = '';
    openOverlay('mallOrder');
    renderMallOrderOverlay();
  }

  function renderMallOrderOverlay() {
    if (!isOpen('mallOrder')) return;
    var body = $('#mallOrderBody');
    if (!body) return;
    var profile = profileOf();
    var contact = (profile.wechatId || (profile.emails && profile.emails[0]) || '');
    body.innerHTML = '<p class="field-hint">这是商城预约单，不会写入代练账本。商城商品正式上架后管理员会联系你。</p>' +
      '<div class="card mall-order-item"><strong>' + esc(mallState.orderProduct || '超凡先锋商城预约单') + '</strong>' +
      '<span class="field-hint">下单账号：@' + esc(auth.username) + '</span></div>' +
      '<label class="field-block"><span class="field-label">数量</span>' +
      '<input class="field-input" id="mallOrderQty" type="number" min="1" max="999" inputmode="numeric" value="1"></label>' +
      '<label class="field-block"><span class="field-label">联系方式（必填）</span>' +
      '<input class="field-input" id="mallOrderContact" type="text" maxlength="120" placeholder="微信号 / 手机号 / 邮箱" value="' + esc(contact) + '"></label>' +
      '<label class="field-block"><span class="field-label">备注（选填）</span>' +
      '<textarea class="field-input" id="mallOrderNote" rows="3" maxlength="500" placeholder="想要的服务或商品说明"></textarea></label>' +
      '<div class="form-error" id="mallOrderError" role="alert"' + (mallState.orderError ? '' : ' hidden') + '>' + esc(mallState.orderError || '') + '</div>' +
      '<button class="primary-btn" type="button" data-action="submit-mall-order"' + (mallState.orderBusy ? ' disabled' : '') + '>' +
      (mallState.orderBusy ? '正在提交…' : '提交预约单') + '</button>';
  }

  function submitMallOrder() {
    if (mallState.orderBusy) return;
    var qtyEl = $('#mallOrderQty');
    var contactEl = $('#mallOrderContact');
    var noteEl = $('#mallOrderNote');
    var quantity = Number(qtyEl && qtyEl.value || 1);
    var contact = String(contactEl && contactEl.value || '').trim();
    var note = String(noteEl && noteEl.value || '').trim();
    mallState.orderError = '';
    if (!isFinite(quantity) || quantity < 1 || quantity > 999 || Math.floor(quantity) !== quantity) {
      mallState.orderError = '数量需为 1–999 的整数';
      setError($('#mallOrderError'), mallState.orderError);
      return;
    }
    if (contact.length < 3) {
      mallState.orderError = '请填写有效的联系方式';
      setError($('#mallOrderError'), mallState.orderError);
      return;
    }
    mallState.orderBusy = true;
    renderMallOrderOverlay();
    apiRequest('POST', '/api/mall/orders', {
      product: mallState.orderProduct, quantity: quantity, contact: contact, note: note
    }).then(function (res) {
      mallState.orderBusy = false;
      closeOverlay('mallOrder');
      mallState.myOrders.unshift({
        id: res && res.id, product: mallState.orderProduct, quantity: quantity,
        contact: contact, note: note, status: 'pending', createdAt: res && res.createdAt || new Date().toISOString()
      });
      mallState.ordersLoaded = true;
      if (ui.tab === 'mall') renderMall();
      showToast('预约单已提交，管理员会在管理端查看');
    }).catch(function (err) {
      mallState.orderBusy = false;
      mallState.orderError = apiErrorText(err);
      renderMallOrderOverlay();
    });
  }

  function performanceSupported() {
    return !!(window.__native && (typeof window.__native.getPerformanceState === 'function' ||
      typeof window.__native.getRefreshRates === 'function'));
  }

  function refreshPerformanceState() {
    if (!performanceSupported()) {
      perfState.supported = false;
      return;
    }
    try {
      var raw = typeof window.__native.getPerformanceState === 'function'
        ? window.__native.getPerformanceState()
        : window.__native.getRefreshRates();
      var data = raw;
      if (typeof raw === 'string') {
        try { data = JSON.parse(raw); } catch (err) { data = {}; }
      }
      if (data && typeof data === 'object') {
        perfState.supported = data.supported !== false;
        if (Array.isArray(data.rates)) perfState.refreshRates = data.rates.map(Number).filter(function (n) { return n > 0; });
        if (Array.isArray(data.refreshRates)) perfState.refreshRates = data.refreshRates.map(Number).filter(function (n) { return n > 0; });
        if (data.current || data.currentRate) perfState.currentRate = Number(data.current || data.currentRate) || 0;
        if (data.mode) perfState.mode = String(data.mode);
      }
    } catch (err) {
      perfState.supported = false;
      perfState.error = '读取刷新率失败';
    }
    if (!perfState.refreshRates.length) perfState.refreshRates = [60, 90, 120, 144, 165];
  }

  function setRefreshRate(rate) {
    if (!performanceSupported() || typeof window.__native.setRefreshRate !== 'function') {
      showToast('网页版无法修改刷新率，请在手机系统设置中调整');
      return;
    }
    try {
      window.__native.setRefreshRate(Number(rate));
      perfState.currentRate = Number(rate);
      refreshPerformanceState();
      showToast('已请求切换到 ' + rate + 'Hz');
      if (ui.tab === 'me') renderMe();
    } catch (err) {
      showToast('当前设备不支持修改刷新率');
    }
  }

  function setPerformanceMode(mode) {
    if (!performanceSupported() || typeof window.__native.setPerformanceMode !== 'function') {
      showToast('网页版无法切换性能模式');
      return;
    }
    try {
      window.__native.setPerformanceMode(String(mode));
      perfState.mode = String(mode);
      refreshPerformanceState();
      showToast('性能模式已切换');
      if (ui.tab === 'me') renderMe();
    } catch (err) {
      showToast('当前设备不支持设置性能模式');
    }
  }

  function performanceSectionHtml() {
    var supported = performanceSupported();
    var rates = (perfState.refreshRates.length ? perfState.refreshRates : [60, 90, 120, 144, 165]);
    var modes = [
      { key: 'balanced', label: '均衡' },
      { key: 'performance', label: '性能' },
      { key: 'saver', label: '省电' }
    ];
    var html = '<section class="me-section">' +
      '<div class="section-head"><h2>屏幕刷新率与性能</h2></div>' +
      '<div class="card perf-card">';
    if (!supported) {
      html += '<p class="hint-text">当前是网页版或设备没有开放系统桥接，刷新率与性能模式由手机系统管理。安装 Android APK 后可以在这里调节。</p>';
    } else {
      var currentLabel = perfState.currentRate ? perfState.currentRate + 'Hz' : '系统默认';
      var modeLabel = perfState.mode === 'performance' ? '性能' : (perfState.mode === 'saver' ? '省电' : '均衡');
      html += '<p class="perf-current">当前：<strong>' + esc(currentLabel) + '</strong> · ' + esc(modeLabel) + '</p>' +
        '<div class="perf-row"><span class="field-label">刷新率</span><div class="perf-options">' +
        rates.map(function (rate) {
          return '<button class="perf-chip' + (Number(perfState.currentRate) === Number(rate) ? ' active' : '') +
            '" type="button" data-refresh-rate="' + esc(rate) + '">' + esc(rate) + 'Hz</button>';
        }).join('') + '</div></div>' +
        '<div class="perf-row"><span class="field-label">性能模式</span><div class="perf-options">' +
        modes.map(function (item) {
          return '<button class="perf-chip' + (perfState.mode === item.key ? ' active' : '') +
            '" type="button" data-perf-mode="' + esc(item.key) + '">' + esc(item.label) + '</button>';
        }).join('') + '</div></div>' +
        '<p class="hint-text">不是所有机型都支持高刷新率；切换结果以手机系统实际生效为准。</p>';
    }
    html += '</div></section>';
    return html;
  }

  function appLinksSectionHtml() {
    var webUrl = meta.webUrl || (PUBLIC_BASE_URL + '/');
    var openUrl = meta.openUrl || OPEN_URL;
    return '<section class="me-section">' +
      '<div class="section-head"><h2>应用与网页版</h2></div>' +
      '<div class="card list-card">' +
        '<button class="action-row" type="button" data-action="open-web">' +
          '<span class="action-icon">' + ICONS.chevron + '</span>' +
          '<span class="action-info"><span class="action-title">打开网页版</span>' +
          '<span class="action-sub">' + esc(webUrl) + '</span></span>' +
          '<span class="action-chevron">' + ICONS.chevron + '</span></button>' +
        '<button class="action-row" type="button" data-action="open-app-page">' +
          '<span class="action-icon">' + ICONS.export + '</span>' +
          '<span class="action-info"><span class="action-title">应用下载与分享页</span>' +
          '<span class="action-sub">' + esc(openUrl) + ' · 可发给朋友</span></span>' +
          '<span class="action-chevron">' + ICONS.chevron + '</span></button>' +
        '<button class="action-row" type="button" data-action="copy-app-link">' +
          '<span class="action-icon">' + ICONS.export + '</span>' +
          '<span class="action-info"><span class="action-title">复制分享链接</span>' +
          '<span class="action-sub">复制给微信好友</span></span>' +
          '<span class="action-chevron">' + ICONS.chevron + '</span></button>' +
      '</div>' +
      '<p class="hint-text">网页版可在微信内直接打开，iPhone 也能使用；安卓在微信里下载 APK 时，请点右上角并选择「在浏览器打开」。</p>' +
      '</section>';
  }

  function copyText(text, okMessage) {
    if (!text) return;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text).then(function () { showToast(okMessage || '已复制'); }, function () {
        showToast('复制失败，请手动复制');
      });
      return;
    }
    try {
      var area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      var ok = document.execCommand && document.execCommand('copy');
      document.body.removeChild(area);
      showToast(ok ? (okMessage || '已复制') : '复制失败，请手动复制');
    } catch (err) {
      showToast('复制失败，请手动复制');
    }
  }

  function shareAppLink() {
    var url = meta.openUrl || OPEN_URL;
    if (window.__native && typeof window.__native.shareText === 'function') {
      try {
        window.__native.shareText('鲸记·打单 — 王者代练收入账本\n' + url);
        return;
      } catch (err) { /* fall through */ }
    }
    if (navigator.share) {
      navigator.share({ title: '鲸记·打单', text: '王者代练收入账本', url: url }).catch(function () {});
      return;
    }
    copyText(url, '分享链接已复制');
  }

  /* ---------- 我的 ---------- */
  function renderMe() {
    var monthRecords = L.recordsInMonth(state.records, currentMonth);
    var monthTotal = L.summarize(monthRecords).netCents;
    var usage = L.couponUsage(state.records);
    var html = '';

    html = announcementBannerHtml() + html;
    html += renderProfileSection();
    html += renderAccountSection();
    html += renderMessagesSection();
    html += '<section class="me-section">' +
      '<div class="section-head"><h2>认证与权益</h2>' +
      '<button class="text-btn brand" type="button" data-action="open-verification">认证中心</button></div>' +
      '<div class="card auth-perk-card">' +
        '<div class="auth-perk-row"><span class="field-label">当前认证</span>' +
          (isLoggedIn() ? badgeHtml(auth.badge, auth.badgeLabel) : '<span class="muted">登录后查看</span>') + '</div>' +
        '<div class="auth-perk-row"><span class="field-label">VIP 权益</span><span>' + esc(vipText()) + '</span></div>' +
        '<p class="hint-text">申请打手 / 黄金 / 战神认证，需填写巅峰赛分数并由管理员审核。</p>' +
      '</div></section>';

    html += '<section class="me-section">' +
      '<div class="section-head"><h2>接单人</h2>' +
      '<button class="text-btn brand" type="button" data-action="add-user">＋ 添加</button></div>' +
      '<div class="user-cards">' +
      state.users.map(function (user) {
        var userSum = L.summarize(L.recordsForUser(monthRecords, user.id));
        var pct = monthTotal > 0 ? Math.round(userSum.netCents / monthTotal * 100) : 0;
        if (pct < 0) pct = 0;
        if (pct > 100) pct = 100;
        return '<button class="user-card" type="button" data-edit-user="' + esc(user.id) + '">' +
          '<span class="user-card-top">' +
            '<span class="user-avatar ' + toneFor(user.id) + '">' + esc(badgeFor(user, user.id)) + '</span>' +
            '<span class="user-card-name">' + esc(user.name) + '</span>' +
            '<span class="user-card-edit">' + ICONS.edit + '</span>' +
          '</span>' +
          '<span class="user-card-amount">' + L.money(userSum.netCents) + '</span>' +
          '<span class="user-card-meta">本月 ' + userSum.count + ' 笔 · 占比 ' + pct + '%</span>' +
          '</button>';
      }).join('') +
      '</div>' +
      '<p class="hint-text">当前 ' + state.users.length + ' 位。名称点一下就能修改，也可以继续添加新的接单人；账单和统计都能按人分开看。</p>' +
      '</section>';

    html += '<section class="me-section">' +
      '<div class="section-head"><h2>优惠券</h2>' +
      '<button class="text-btn brand" type="button" data-action="add-coupon">＋ 添加</button></div>' +
      '<div class="card coupon-panel">';
    if (!state.coupons.length) {
      html += '<div class="mini-empty">还没有优惠券。添加后可抵扣手续费，只抵手续费、不找零。<br>' +
        '<button class="text-btn brand" type="button" data-action="add-coupon">＋ 添加第一张优惠券</button></div>';
    } else {
      html += state.coupons.map(function (coupon) {
        var used = usage[coupon.id] || 0;
        return '<button class="coupon-row" type="button" data-coupon-edit="' + esc(coupon.id) + '">' +
          '<span class="coupon-face"><small>抵扣</small>' + L.moneyShort(coupon.amountCents) + '</span>' +
          '<span class="coupon-info">' +
            '<span class="coupon-name">' + esc(coupon.name) + '</span>' +
            '<span class="coupon-meta">' + (used > 0 ? '累计已用 ' + used + ' 次' : '还没用过') + '</span>' +
          '</span>' +
          '<span class="coupon-chevron">' + ICONS.chevron + '</span>' +
          '</button>';
      }).join('');
    }
    html += '</div></section>';

    html += '<section class="me-section">' +
      '<div class="section-head"><h2>数据与备份</h2></div>' +
      '<div class="card list-card">' +
        '<button class="action-row" type="button" data-action="export">' +
          '<span class="action-icon">' + ICONS.export + '</span>' +
          '<span class="action-info"><span class="action-title">导出备份</span>' +
          '<span class="action-sub">生成 JSON 文件，换手机或留底用</span></span>' +
          '<span class="action-chevron">' + ICONS.chevron + '</span>' +
        '</button>' +
        '<button class="action-row" type="button" data-action="import">' +
          '<span class="action-icon">' + ICONS.import + '</span>' +
          '<span class="action-info"><span class="action-title">导入备份</span>' +
          '<span class="action-sub">从 JSON 文件恢复，会替换当前数据' + (isLoggedIn() ? '和云端数据' : '') + '</span></span>' +
          '<span class="action-chevron">' + ICONS.chevron + '</span>' +
        '</button>' +
        '<button class="action-row danger" type="button" data-action="clear-records">' +
          '<span class="action-icon">' + ICONS.trash + '</span>' +
          '<span class="action-info"><span class="action-title">清空账单</span>' +
          '<span class="action-sub">只清空收入记录，保留接单人、优惠券和市场价</span></span>' +
          '<span class="action-chevron">' + ICONS.chevron + '</span>' +
        '</button>' +
        '<button class="action-row danger" type="button" data-action="reset-all">' +
          '<span class="action-icon">' + ICONS.reset + '</span>' +
          '<span class="action-info"><span class="action-title">恢复初始状态</span>' +
          '<span class="action-sub">清空全部，并恢复默认名称和示例市场价</span></span>' +
          '<span class="action-chevron">' + ICONS.chevron + '</span>' +
        '</button>' +
      '</div>' +
      '<p class="hint-text">' + (isLoggedIn()
        ? '已登录：本机数据会自动同步到账号，也可以随时导出 JSON 备份留底。'
        : '未登录时数据只保存在本机；登录账号后会自动同步到服务器。换手机前也可以先导出备份。') + '</p>' +
      '</section>';

    html += appLinksSectionHtml();
    html += performanceSectionHtml();
    html += '<section class="me-section">' +
      '<div class="section-head"><h2>反馈与建议</h2></div>' +
      '<div class="card list-card"><button class="action-row" type="button" data-action="open-feedback">' +
        '<span class="action-icon">' + ICONS.info + '</span>' +
        '<span class="action-info"><span class="action-title">提交反馈 / 查看回复</span>' +
        '<span class="action-sub">问题反馈、功能建议、账号或认证问题</span></span>' +
        '<span class="action-chevron">' + ICONS.chevron + '</span></button></div>' +
      '<p class="hint-text">反馈提交后会保留工单号；已解决的反馈 168 小时后自动清理。</p></section>';
    html += renderAboutSection();
    html += '<div class="about-card">' +
      '<div class="about-brand"><span class="brand-mark" aria-hidden="true">王</span>鲸记·打单 v' + APP_VERSION + '</div>' +
      '只记王者代练收入 · 支持多位接单人分开记账<br>市场价为参考区间，非实时行情 · 商城与记账独立 · 作者 xihayyy' +
      '</div>';

    $('#meContent').innerHTML = html;
  }

  /* ---------- 页面切换 ---------- */
  function renderTab(tab) {
    if (tab === 'ledger') renderLedger();
    else if (tab === 'stats') renderStats();
    else if (tab === 'market') renderMarket();
    else if (tab === 'mall') renderMall();
    else if (tab === 'community') renderCommunity();
    else if (tab === 'me') renderMe();
  }

  function switchTab(tab) {
    if (tab !== 'ledger' && tab !== 'stats' && tab !== 'market' && tab !== 'me' && tab !== 'mall' && tab !== 'community') return;
    ui.tab = tab;
    var fab = $('#fabAdd');
    if (fab) fab.hidden = (tab === 'mall' || tab === 'community');
    $$('.screen').forEach(function (screen) {
      screen.classList.toggle('active', screen.getAttribute('data-screen') === tab);
    });
    $$('.tab-btn').forEach(function (button) {
      var active = button.getAttribute('data-tab') === tab;
      button.classList.toggle('active', active);
      if (active) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    renderTab(tab);
  }

  function shiftMonth(delta) {
    if (!delta) return;
    currentMonth = L.shiftMonth(currentMonth, delta);
    renderTab(ui.tab);
    var activeScroll = $('.screen.active .scroll');
    if (activeScroll) activeScroll.scrollTop = 0;
  }

  function setUserFilter(scope, userId) {
    if (scope === 'ledger') {
      ui.ledgerUser = userId || '';
      renderLedger();
    } else if (scope === 'stats') {
      ui.statsUser = userId || '';
      renderStats();
    }
  }

  /* ---------- 记录表单 ---------- */
  function draftFromRecord(record) {
    return {
      userId: record.userId,
      date: record.date,
      title: record.title || '',
      channel: record.channel || '',
      channelType: record.channelType || L.CHANNEL_TYPES[0],
      rank: record.rank || '',
      service: record.service || '',
      unit: record.unit || '星',
      priceRefId: record.priceRefId || '',
      qty: String(record.qty || 1),
      amountExpr: record.amountExpr || L.centsToInput(record.amountCents),
      feeExpr: '',
      couponEnabled: (Number(record.couponDeductionCents) || 0) > 0,
      couponId: record.couponId || '',
      couponName: record.couponName || '',
      couponAmountCents: Number(record.couponAmountCents) || Number(record.couponDeductionCents) || 0,
      note: record.note || '',
      voided: !!record.voided
    };
  }

  function newDraft(userId) {
    return {
      userId: userId,
      date: L.todayYmd(),
      title: '',
      channel: ui.lastChannel || L.CHANNELS[0],
      channelType: L.CHANNEL_TYPES[0],
      rank: '',
      service: '',
      unit: '星',
      priceRefId: '',
      qty: '1',
      amountExpr: '',
      feeExpr: '',
      couponEnabled: false,
      couponId: '',
      couponName: '',
      couponAmountCents: 0,
      note: '',
      voided: false
    };
  }

  function resetRecordState() {
    recordDraft = null;
    recordEditingId = null;
    recordDirty = false;
  }

  function markRecordDirty() {
    recordDirty = true;
    setError($('#recError'), '');
  }

  function parseDraftQty() {
    if (!recordDraft) return NaN;
    var raw = String(recordDraft.qty == null ? '' : recordDraft.qty).trim();
    if (!/^\d+$/.test(raw)) return NaN;
    var n = Number(raw);
    if (n < 1 || n > 99999) return NaN;
    return n;
  }

  function draftProjectLabel() {
    if (!recordDraft) return '';
    if (recordDraft.service && recordDraft.rank) return recordDraft.service + ' · ' + recordDraft.rank;
    return recordDraft.service || recordDraft.rank || '';
  }

  function selectedPrice() {
    if (!recordDraft || !recordDraft.priceRefId) return null;
    for (var i = 0; i < state.prices.length; i++) {
      if (state.prices[i].id === recordDraft.priceRefId) return state.prices[i];
    }
    return null;
  }

  function selectableCoupons() {
    var list = state.coupons.slice();
    if (recordDraft && recordDraft.couponId && recordDraft.couponName) {
      var exists = list.some(function (c) { return c.id === recordDraft.couponId; });
      if (!exists) {
        list.unshift({
          id: recordDraft.couponId,
          name: recordDraft.couponName,
          amountCents: recordDraft.couponAmountCents || 0,
          virtual: true
        });
      }
    }
    return list;
  }

  function findCouponForDraft(id) {
    var list = selectableCoupons();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return null;
  }

  function setMoneyButton(exprEl, resultEl, expression, placeholder) {
    var raw = String(expression == null ? '' : expression);
    var hasValue = raw.trim() !== '';
    exprEl.textContent = hasValue ? raw : placeholder;
    exprEl.classList.toggle('is-empty', !hasValue);
    var result = L.evalMoneyExpression(raw);
    if (result.ok) {
      resultEl.textContent = L.money(result.cents);
      resultEl.classList.remove('is-error');
    } else {
      resultEl.textContent = '算式有误';
      resultEl.classList.add('is-error');
    }
  }

  function computeRecordDraft() {
    var amountRes = L.evalMoneyExpression(recordDraft.amountExpr);
    var coupons = selectableCoupons();
    var selectedCoupon = null;
    for (var i = 0; i < coupons.length; i++) {
      if (coupons[i].id === recordDraft.couponId) { selectedCoupon = coupons[i]; break; }
    }
    var amountOk = amountRes.ok && !amountRes.empty && amountRes.cents > 0;
    var channelType = String(recordDraft.channelType || '');
    if (L.CHANNEL_TYPES.indexOf(channelType) < 0) channelType = L.CHANNEL_TYPES[0];
    var feeCents = amountOk ? L.calcServiceFeeCents(amountRes.cents, channelType, recordDraft.service) : 0;
    var deduction = 0;
    if (recordDraft.couponEnabled && selectedCoupon && feeCents > 0) {
      deduction = Math.min(selectedCoupon.amountCents, feeCents);
    }
    var netCents = amountOk ? amountRes.cents - feeCents + deduction : null;
    return {
      amountRes: amountRes,
      amountOk: amountOk,
      channelType: channelType,
      feeCents: feeCents,
      deduction: deduction,
      selectedCoupon: selectedCoupon,
      coupons: coupons,
      netCents: netCents
    };
  }

  function feeRuleText(service, channelType) {
    if (service === '标类') return '王者标类 · 5%，最低 5 元';
    return (channelType || L.CHANNEL_TYPES[0]) + ' · 代练区';
  }

  function renderRecordSummary(stats) {
    var amountText = stats.amountRes.ok && !stats.amountRes.empty ? L.money(stats.amountRes.cents) : '—';
    var feeText = stats.amountOk ? L.money(stats.feeCents) : '—';
    var couponText = stats.amountOk ? L.money(stats.deduction) : '—';
    var netText = stats.netCents === null ? '—' : L.money(stats.netCents);
    var tip = '优惠券只抵扣手续费，不找零。';

    if (!stats.amountRes.ok) {
      tip = stats.amountRes.error || '订单总金额算式有误。';
    } else if (stats.amountRes.empty) {
      tip = '请输入订单总金额。';
    } else if (stats.amountRes.cents <= 0) {
      tip = '订单总金额需要大于 0。';
    } else if (stats.feeCents > stats.amountRes.cents) {
      tip = '手续费高于订单总金额，请检查金额或项目。';
    } else if (recordDraft.couponEnabled) {
      if (!stats.selectedCoupon) {
        tip = '还没有选择优惠券，请选择一张或关闭开关。';
      } else if (stats.feeCents === 0) {
        tip = '当前没有手续费可抵扣，优惠券不会产生抵扣。';
      } else if (stats.selectedCoupon.amountCents > stats.feeCents) {
        tip = '优惠券额度高于手续费，只抵扣到手续费为 0。';
      } else {
        tip = '使用「' + stats.selectedCoupon.name + '」抵扣 ' + L.money(stats.deduction) + '。';
      }
    } else if (stats.feeCents > 0) {
      tip = '手续费按「' + feeRuleText(recordDraft.service, stats.channelType) + '」自动计算。';
    }

    $('#recSummary').innerHTML =
      '<div class="summary-row"><span>订单总金额</span><b>' + amountText + '</b></div>' +
      '<div class="summary-row"><span>手续费</span><b>' + feeText + '</b></div>' +
      '<div class="summary-row coupon"><span>优惠券抵扣</span><b>+' + couponText + '</b></div>' +
      '<div class="summary-divider"></div>' +
      '<div class="summary-net"><span>到账收入</span><strong>' + netText + '</strong></div>' +
      '<div class="summary-tip">' + esc(tip) + '</div>' +
      (recordDraft.voided
        ? '<div class="summary-void">已标记作废：保存后红叉划掉，不计入任何收入合计。</div>'
        : '');
  }

  function renderRecordUsers() {
    var html = '';
    state.users.forEach(function (user) {
      var active = recordDraft.userId === user.id;
      html += '<button class="user-option ' + toneFor(user.id) + (active ? ' active' : '') + '" type="button" ' +
        'data-user-id="' + esc(user.id) + '" aria-pressed="' + (active ? 'true' : 'false') + '">' +
        '<span class="user-avatar ' + toneFor(user.id) + '">' + esc(badgeFor(user, user.id)) + '</span>' +
        '<span>' + esc(user.name) + '</span>' +
        '</button>';
    });
    $('#recUsers').innerHTML = html;
  }

  function renderRecordCoupons() {
    if (!recordDraft) return;
    var list = selectableCoupons();
    var selected = findCouponForDraft(recordDraft.couponId);
    var title = selected
      ? selected.name + (selected.virtual ? '（已删除）' : '')
      : (list.length ? '选择优惠券' : '还没有优惠券');
    var side = selected
      ? '抵 ' + L.moneyShort(selected.amountCents)
      : (list.length ? '选择 / 添加' : '去添加');
    $('#recCouponList').innerHTML =
      '<button class="select-trigger coupon-select" type="button" data-action="open-coupon-picker">' +
        '<span class="coupon-select-name">' + esc(title) + '</span>' +
        '<span class="coupon-select-side">' + esc(side) + ICONS.chevron + '</span>' +
      '</button>';
  }

  function renderCouponPicker() {
    var list = selectableCoupons().sort(function (a, b) {
      return (Number(b.amountCents) || 0) - (Number(a.amountCents) || 0);
    });
    var usage = L.couponUsage(state.records);
    var html = '<p class="picker-hint">优惠券只抵扣手续费，最高抵到手续费为 0；同一单只能用一张。</p>';
    if (!list.length) {
      html += '<div class="picker-empty">还没有优惠券。<br>添加一张后就能在记账时抵扣手续费。</div>';
    } else {
      html += '<div class="coupon-picker-list">' + list.map(function (coupon) {
        var active = recordDraft.couponId === coupon.id;
        var name = coupon.name + (coupon.virtual ? '（已删除）' : '');
        var used = usage[coupon.id] || 0;
        return '<button class="picker-item coupon-pick-item' + (active ? ' active' : '') + '" type="button" ' +
          'data-choose-coupon="' + esc(coupon.id) + '" aria-pressed="' + (active ? 'true' : 'false') + '">' +
          '<span class="picker-item-main">' +
            '<span class="picker-item-name">' + esc(name) + '</span>' +
            '<span class="picker-item-meta">' + (used > 0 ? '累计已用 ' + used + ' 次' : '还没用过') + '</span>' +
          '</span>' +
          '<span class="picker-item-price">' + (active ? '✓ ' : '') + '抵 ' + L.money(coupon.amountCents) + '</span>' +
          '</button>';
      }).join('') + '</div>';
    }
    html += '<button class="picker-add-coupon" type="button" data-action="add-coupon">' +
      '<span>＋ 添加优惠券</span><small>自定义名称与抵扣金额</small></button>';
    $('#couponPickerBody').innerHTML = html;
  }

  function openCouponPicker() {
    if (!recordDraft) return;
    renderCouponPicker();
    openOverlay('couponPicker');
  }

  function renderRefCard() {
    var card = $('#recRefCard');
    var price = selectedPrice();
    if (!price) {
      card.hidden = true;
      card.innerHTML = '';
      return;
    }
    var qty = parseDraftQty();
    var mid = Math.round((price.minCents + price.maxCents) / 2);
    var target = qty > 0 ? Math.round(mid * qty) : null;
    card.hidden = false;
    card.innerHTML = '<div class="ref-info">' +
      '<strong>市场参考 ' + esc(L.priceRange(price.minCents, price.maxCents, price.unit)) + '</strong>' +
      '<small>' + (qty > 0
        ? '中位价 ' + L.money(mid) + ' × ' + qty + esc(price.unit) + ' ≈ ' + L.money(target)
        : '请先填写数量，再按中位价填入') + '</small>' +
      '</div>' +
      '<button class="ref-action" type="button" data-action="apply-ref">按中位价填入</button>';
  }

  function updateRecordLive() {
    if (!recordDraft) return;
    $('#recQtyUnit').textContent = recordDraft.unit || '星';
    $('#recProjectLabel').textContent = draftProjectLabel() || '未指定项目';
    renderRefCard();
    setMoneyButton($('#recAmountExpr'), $('#recAmountResult'), recordDraft.amountExpr, '点击输入金额');
    var liveStats = computeRecordDraft();
    $('#recFeeRule').textContent = feeRuleText(recordDraft.service, liveStats.channelType);
    $('#recFeeAuto').textContent = liveStats.amountOk ? L.money(liveStats.feeCents) : '—';
    $('#recCouponToggle').checked = !!recordDraft.couponEnabled;
    $('#recCouponBox').hidden = !recordDraft.couponEnabled;
    $('#recVoided').checked = !!recordDraft.voided;
    renderRecordSummary(liveStats);
    setError($('#recError'), '');
  }

  function renderRecordForm() {
    renderRecordUsers();
    $('#recDate').value = recordDraft.date;
    $('#recChannelType').value = recordDraft.channelType;
    $('#recChannel').value = recordDraft.channel || '';
    $('#recQty').value = recordDraft.qty;
    $('#recNote').value = recordDraft.note;
    renderRecordCoupons();
    $('#recVoidCard').hidden = !recordEditingId;
    updateRecordLive();
  }

  function openRecord(recordId) {
    if (blockIfGuestExpired()) return;
    var record = null;
    if (recordId) {
      for (var i = 0; i < state.records.length; i++) {
        if (state.records[i].id === recordId) { record = state.records[i]; break; }
      }
      if (!record) {
        showToast('找不到这笔记录');
        return;
      }
    }
    var defaultUser = ui.ledgerUser || ui.lastUser || state.users[0].id;
    if (!findUser(defaultUser)) defaultUser = state.users[0].id;
    recordDraft = record ? draftFromRecord(record) : newDraft(defaultUser);
    recordEditingId = record ? record.id : null;
    recordDirty = false;
    $('#recordTitle').textContent = record ? '编辑记录' : '记一笔';
    $('#recordSave').textContent = record ? '保存修改' : '保存这笔收入';
    $('#recordDelete').hidden = !record;
    setError($('#recError'), '');
    renderRecordForm();
    openOverlay('record');
    var body = $('#recordBody');
    if (body) body.scrollTop = 0;
  }

  function requestCloseRecord() {
    if (!recordDraft) {
      closeOverlay('record');
      return;
    }
    if (!recordDirty) {
      closeOverlay('record');
      resetRecordState();
      return;
    }
    showConfirm({
      title: '放弃未保存的修改？',
      text: '这笔记录还没有保存，关闭后刚才的修改会丢失。',
      okText: '放弃修改',
      danger: true,
      onOk: function () {
        closeOverlay('record');
        resetRecordState();
      }
    });
  }

  function chooseRecordUser(userId) {
    if (!recordDraft || !findUser(userId)) return;
    recordDraft.userId = userId;
    markRecordDirty();
    renderRecordUsers();
  }

  function chooseRecordCoupon(couponId) {
    if (!recordDraft) return;
    var coupon = findCouponForDraft(couponId);
    if (!coupon) return;
    recordDraft.couponId = coupon.id;
    recordDraft.couponName = coupon.name;
    recordDraft.couponAmountCents = coupon.amountCents;
    markRecordDirty();
    closeOverlay('couponPicker');
    renderRecordCoupons();
    updateRecordLive();
  }

  function applyReferencePrice() {
    if (!recordDraft) return;
    var price = selectedPrice();
    if (!price) {
      showToast('请先选择一个市场价项目');
      return;
    }
    var qty = parseDraftQty();
    if (!(qty > 0)) {
      showToast('请先填写数量');
      return;
    }
    var mid = Math.round((price.minCents + price.maxCents) / 2);
    var target = Math.round(mid * qty);
    recordDraft.amountExpr = L.centsToInput(target);
    markRecordDirty();
    updateRecordLive();
    showToast('已按市场参考中位价填入收入');
  }

  function bakeRecordFromDraft(editingOld) {
    var stats = computeRecordDraft();
    var qty = parseDraftQty();
    var now = Date.now();
    var coupon = stats.selectedCoupon;
    var useCoupon = !!recordDraft.couponEnabled && !!coupon && stats.deduction > 0;
    return {
      id: editingOld ? editingOld.id : L.uid('r'),
      userId: recordDraft.userId,
      date: recordDraft.date,
      createdAt: editingOld ? editingOld.createdAt : now,
      updatedAt: now,
      title: String(recordDraft.title || '').trim(),
      channel: String(recordDraft.channel || '').trim(),
      channelType: stats.channelType,
      rank: String(recordDraft.rank || '').trim(),
      service: String(recordDraft.service || '').trim(),
      unit: String(recordDraft.unit || '星').trim() || '星',
      priceRefId: recordDraft.priceRefId || '',
      qty: qty,
      amountCents: stats.amountRes.cents,
      amountExpr: L.normalizeExpression(recordDraft.amountExpr),
      feeCents: stats.feeCents,
      feeExpr: '自动',
      couponId: useCoupon ? coupon.id : '',
      couponName: useCoupon ? coupon.name : '',
      couponAmountCents: useCoupon ? coupon.amountCents : 0,
      couponDeductionCents: useCoupon ? stats.deduction : 0,
      note: String(recordDraft.note || '').trim(),
      voided: !!recordDraft.voided
    };
  }

  function validateRecordDraft() {
    if (!recordDraft) return '表单还没有准备好';
    if (!findUser(recordDraft.userId)) return '请选择接单人';
    if (!L.isValidYmd(recordDraft.date)) return '请选择正确的日期';
    var stats = computeRecordDraft();
    if (!stats.amountRes.ok) return '订单总金额算式有误：' + (stats.amountRes.error || '请检查输入');
    if (stats.amountRes.empty) return '请输入订单总金额';
    if (stats.amountRes.cents <= 0) return '订单总金额需要大于 0';
    if (stats.feeCents > stats.amountRes.cents) return '手续费不能高于订单总金额';
    if (!(parseDraftQty() > 0)) return '数量需要是 1–99999 的整数';
    if (recordDraft.couponEnabled) {
      if (!stats.selectedCoupon) return '请选择一张优惠券，或者关闭「使用优惠券」';
      if (stats.feeCents === 0) return '没有手续费可抵扣，请关闭「使用优惠券」';
    }
    return '';
  }

  function showRecordError(message) {
    setError($('#recError'), message);
    var el = $('#recError');
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  function saveRecord() {
    if (blockIfGuestExpired()) return;
    if (!recordDraft) return;
    var error = validateRecordDraft();
    if (error) {
      showRecordError(error);
      return;
    }
    var editingId = recordEditingId;
    var old = null;
    if (editingId) {
      for (var i = 0; i < state.records.length; i++) {
        if (state.records[i].id === editingId) { old = state.records[i]; break; }
      }
      if (!old) {
        showToast('找不到要修改的记录');
        return;
      }
    }
    var record = bakeRecordFromDraft(old);
    if (editingId) {
      for (var j = 0; j < state.records.length; j++) {
        if (state.records[j].id === editingId) { state.records[j] = record; break; }
      }
    } else {
      state.records.push(record);
    }
    if (!saveState()) return;
    currentMonth = { y: Number(record.date.slice(0, 4)), m: Number(record.date.slice(5, 7)) };
    ui.lastUser = record.userId;
    if (record.channel) {
      ui.lastChannel = record.channel;
      safeStorageSet(LAST_CHANNEL_KEY, record.channel);
    }
    if (ui.ledgerUser && ui.ledgerUser !== record.userId) ui.ledgerUser = record.userId;
    closeOverlay('record');
    resetRecordState();
    switchTab('ledger');
    var ledgerScroll = $('#ledgerScroll');
    if (ledgerScroll) ledgerScroll.scrollTop = 0;
    if (isOpen('query')) renderQueryResults();
    showToast(editingId ? '记录已更新' : '已记下这笔收入');
  }

  function deleteRecord() {
    if (blockIfGuestExpired()) return;
    if (!recordEditingId) return;
    showConfirm({
      title: '删除这笔记录？',
      text: '删除后无法恢复；统计、接单人合计和优惠券使用次数都会一起更新。',
      okText: '删除',
      danger: true,
      onOk: function () {
        state.records = state.records.filter(function (item) { return item.id !== recordEditingId; });
        if (!saveState()) return;
        closeOverlay('record');
        resetRecordState();
        switchTab(ui.tab);
        if (isOpen('query')) renderQueryResults();
        showToast('记录已删除');
      }
    });
  }

  /* ---------- 计算键盘 ---------- */
  function updateCalcDisplay() {
    if (!calcCtx) return;
    var expr = calcCtx.expr;
    $('#calcTitle').textContent = calcCtx.title || '金额计算';
    $('#calcExpr').textContent = expr || '0';
    var result = $('#calcResult');
    if (!expr) {
      result.textContent = '= ¥0.00';
      result.classList.remove('invalid');
      return;
    }
    var res = L.evalMoneyExpression(expr);
    if (res.ok) {
      result.textContent = '= ' + L.money(res.cents);
      result.classList.remove('invalid');
    } else {
      result.textContent = res.error || '算式还不完整';
      result.classList.add('invalid');
    }
  }

  function openCalculator(options) {
    calcCtx = {
      title: options.title || '金额计算',
      expr: L.normalizeExpression(options.expr || ''),
      allowEmpty: !!options.allowEmpty,
      onApply: options.onApply
    };
    setError($('#calcError'), '');
    updateCalcDisplay();
    openOverlay('calc');
  }

  function closeCalculator() {
    closeOverlay('calc');
    calcCtx = null;
    setError($('#calcError'), '');
  }

  function showCalcError(message) {
    setError($('#calcError'), message);
  }

  function calcPress(key) {
    if (!calcCtx) return;
    var expr = calcCtx.expr || '';

    if (/^[0-9]$/.test(key)) {
      if (expr === '' || expr === '0') expr = key;
      else if (/[+\-*/]$/.test(expr)) {
        if (/(^|[+\-*/])0$/.test(expr)) expr = expr.slice(0, -1) + key;
        else expr += key;
      } else {
        expr += key;
      }
    } else if (key === '.') {
      if (expr === '' || /[+\-*/]$/.test(expr)) {
        expr += '0.';
      } else {
        var lastNumber = expr.split(/[+\-*/]/).pop();
        if (lastNumber.indexOf('.') < 0) {
          if (lastNumber === '0') expr = expr.slice(0, -1) + '0.';
          else expr += '.';
        }
      }
    } else if (key === '+' || key === '-') {
      if (expr === '') {
        return;
      }
      if (/[+\-*/]$/.test(expr)) {
        expr = expr.slice(0, -1) + key;
      } else if (/\.$/.test(expr)) {
        expr = expr.slice(0, -1) + key;
      } else {
        expr += key;
      }
    } else if (key === 'clear') {
      expr = '';
    } else if (key === 'back') {
      expr = expr.slice(0, -1);
    } else if (key === 'ok') {
      var res = L.evalMoneyExpression(expr);
      if (!res.ok) {
        showCalcError(res.error || '算式不正确');
        return;
      }
      if (res.empty && !calcCtx.allowEmpty) {
        showCalcError('请输入金额');
        return;
      }
      if (res.cents < 0) {
        showCalcError('金额不能为负数');
        return;
      }
      var clean = L.normalizeExpression(expr).replace(/\.$/, '');
      var cb = calcCtx.onApply;
      closeCalculator();
      if (typeof cb === 'function') cb(clean, res.cents);
      return;
    }

    if (expr.length > 32) {
      showCalcError('算式太长了，请分成几笔计算');
      return;
    }
    calcCtx.expr = expr;
    setError($('#calcError'), '');
    updateCalcDisplay();
  }

  function openAmountCalculator() {
    if (!recordDraft) return;
    openCalculator({
      title: '计算订单总金额',
      expr: recordDraft.amountExpr,
      allowEmpty: false,
      onApply: function (expr) {
        recordDraft.amountExpr = expr;
        recordDirty = true;
        updateRecordLive();
      }
    });
  }

  /* ---------- 市场价 ---------- */
  function openMarketForm(priceId, options) {
    if (blockIfGuestExpired()) return;
    options = options || {};
    var price = null;
    if (priceId) {
      for (var i = 0; i < state.prices.length; i++) {
        if (state.prices[i].id === priceId) { price = state.prices[i]; break; }
      }
      if (!price) {
        showToast('找不到这个市场价项目');
        return;
      }
    }
    marketEditingId = price ? price.id : null;
    marketFromRecord = !!options.fromRecord;
    marketDraft = price ? {
      service: price.service,
      rank: price.rank,
      unit: price.unit,
      note: price.note || '',
      minExpr: L.centsToInput(price.minCents),
      maxExpr: L.centsToInput(price.maxCents)
    } : {
      service: options.service || '',
      rank: '',
      unit: options.unit || '星',
      note: '',
      minExpr: '',
      maxExpr: ''
    };
    $('#marketFormTitle').textContent = price ? '编辑市场价' : (marketFromRecord ? '添加自定义项目' : '添加市场价');
    $('#pmService').value = marketDraft.service;
    $('#pmRank').value = marketDraft.rank;
    $('#pmUnit').value = marketDraft.unit;
    $('#pmNote').value = marketDraft.note;
    $('#pmDelete').hidden = !price;
    setError($('#pmError'), '');
    updateMarketTriggers();
    openOverlay('marketForm');
  }

  function updateMarketTriggers() {
    if (!marketDraft) return;
    setMoneyButton($('#pmMinExpr'), $('#pmMinResult'), marketDraft.minExpr, '点击输入');
    setMoneyButton($('#pmMaxExpr'), $('#pmMaxResult'), marketDraft.maxExpr, '点击输入');
  }

  function saveMarketForm() {
    if (blockIfGuestExpired()) return;
    if (!marketDraft) return;
    var service = $('#pmService').value.trim();
    var rank = $('#pmRank').value.trim();
    var unit = $('#pmUnit').value.trim();
    var note = $('#pmNote').value.trim();
    var minRes = L.evalMoneyExpression(marketDraft.minExpr);
    var maxRes = L.evalMoneyExpression(marketDraft.maxExpr);
    var error = '';
    if (!service) error = '请填写项目 / 服务';
    else if (!rank) error = '请填写段位 / 范围';
    else if (!unit) error = '请填写计价单位';
    else if (!minRes.ok) error = '最低价格式有误：' + (minRes.error || '请检查');
    else if (!maxRes.ok) error = '最高价格式有误：' + (maxRes.error || '请检查');
    else if (minRes.empty || maxRes.empty) error = '请填写完整的价格区间';
    else if (minRes.cents < 0 || maxRes.cents < 0) error = '价格不能为负数';
    else if (maxRes.cents < minRes.cents) error = '最高价不能低于最低价';
    else if (maxRes.cents === 0) error = '价格区间不能都是 0';
    if (error) {
      setError($('#pmError'), error);
      return;
    }
    var existing = null;
    if (marketEditingId) {
      for (var i = 0; i < state.prices.length; i++) {
        if (state.prices[i].id === marketEditingId) { existing = state.prices[i]; break; }
      }
    }
    var price = {
      id: existing ? existing.id : L.uid('p'),
      service: service,
      rank: rank,
      unit: unit,
      minCents: minRes.cents,
      maxCents: maxRes.cents,
      note: note,
      createdAt: existing ? existing.createdAt : Date.now()
    };
    if (existing) {
      for (var j = 0; j < state.prices.length; j++) {
        if (state.prices[j].id === marketEditingId) { state.prices[j] = price; break; }
      }
    } else {
      state.prices.push(price);
    }
    if (!saveState()) return;
    var wasFromRecord = marketFromRecord && !!recordDraft;
    closeOverlay('marketForm');
    marketDraft = null;
    marketEditingId = null;
    marketFromRecord = false;
    if (wasFromRecord) {
      recordDraft.service = price.service;
      recordDraft.rank = price.rank;
      recordDraft.unit = price.unit;
      recordDraft.priceRefId = price.id;
      markRecordDirty();
      closeOverlay('marketPicker');
      updateRecordLive();
      showToast(existing ? '市场价已更新并选中' : '项目已添加并选中');
    } else {
      renderMarket();
      showToast(existing ? '市场价已更新' : '市场价已添加');
    }
  }

  function deleteMarketPrice() {
    if (blockIfGuestExpired()) return;
    if (!marketEditingId) return;
    var used = state.records.filter(function (r) { return r.priceRefId === marketEditingId; }).length;
    showConfirm({
      title: '删除这个市场价？',
      text: used > 0
        ? '已有 ' + used + ' 条记录引用了这个项目。删除只影响以后选择，历史记录会保留当时的项目和价格信息。'
        : '删除后不能恢复。',
      okText: '删除',
      danger: true,
      onOk: function () {
        state.prices = state.prices.filter(function (item) { return item.id !== marketEditingId; });
        if (!saveState()) return;
        closeOverlay('marketForm');
        marketDraft = null;
        marketEditingId = null;
        renderMarket();
        showToast('市场价已删除');
      }
    });
  }

  function renderMarketPicker() {
    var groups = groupPrices(state.prices);
    var html = '<button class="picker-none" type="button" data-pick-price=""><span>不指定项目</span>' +
      '<small>只记一笔王者代练</small></button>';
    html += '<button class="picker-custom" type="button" data-action="add-custom-project">' +
      '<span><strong>其他 / 自定义项目</strong><small>没有合适的？自己添加一个项目</small></span>' +
      '<span class="picker-custom-plus" aria-hidden="true">＋</span></button>';
    if (!groups.length) {
      html += '<div class="picker-empty">还没有市场价项目。<br>可以先到「市场价」页添加，再回来选。</div>';
    } else {
      html += groups.map(function (group) {
        return '<div class="picker-group">' +
          '<div class="picker-group-title">' + esc(group.service) + '</div>' +
          group.items.map(function (price) {
            var meta = price.note || ('按' + price.unit + '计费');
            return '<button class="picker-item" type="button" data-pick-price="' + esc(price.id) + '">' +
              '<span class="picker-item-main">' +
                '<span class="picker-item-name">' + esc(price.rank) + '</span>' +
                '<span class="picker-item-meta">' + esc(group.service) + ' · ' + esc(meta) + '</span>' +
              '</span>' +
              '<span class="picker-item-price">' + esc(L.priceRange(price.minCents, price.maxCents, price.unit)) + '</span>' +
              '</button>';
          }).join('') +
          '</div>';
      }).join('');
    }
    $('#marketPickerBody').innerHTML = html;
  }

  function pickPriceForDraft(priceId) {
    if (!recordDraft) return;
    if (!priceId) {
      recordDraft.rank = '';
      recordDraft.service = '';
      recordDraft.unit = '星';
      recordDraft.priceRefId = '';
    } else {
      var price = null;
      for (var i = 0; i < state.prices.length; i++) {
        if (state.prices[i].id === priceId) { price = state.prices[i]; break; }
      }
      if (!price) {
        showToast('这个市场价已被删除');
        return;
      }
      recordDraft.rank = price.rank;
      recordDraft.service = price.service;
      recordDraft.unit = price.unit;
      recordDraft.priceRefId = price.id;
    }
    markRecordDirty();
    closeOverlay('marketPicker');
    updateRecordLive();
  }

  /* ---------- 优惠券 ---------- */
  function updateCouponTriggers() {
    if (!couponDraft) return;
    setMoneyButton($('#cpAmountExpr'), $('#cpAmountResult'), couponDraft.amountExpr, '点击输入金额');
  }

  function openCouponForm(couponId, fromRecord) {
    if (blockIfGuestExpired()) return;
    var coupon = null;
    if (couponId) {
      for (var i = 0; i < state.coupons.length; i++) {
        if (state.coupons[i].id === couponId) { coupon = state.coupons[i]; break; }
      }
      if (!coupon) {
        showToast('找不到这张优惠券');
        return;
      }
    }
    couponEditingId = coupon ? coupon.id : null;
    couponFromRecord = !!fromRecord;
    couponDraft = {
      amountExpr: coupon ? L.centsToInput(coupon.amountCents) : ''
    };
    $('#couponFormTitle').textContent = coupon ? '编辑优惠券' : '添加优惠券';
    $('#cpName').value = coupon ? coupon.name : '';
    $('#cpDelete').hidden = !coupon;
    setError($('#cpError'), '');
    updateCouponTriggers();
    openOverlay('couponForm');
  }

  function saveCouponForm() {
    if (blockIfGuestExpired()) return;
    if (!couponDraft) return;
    var name = $('#cpName').value.trim();
    var amountRes = L.evalMoneyExpression(couponDraft.amountExpr);
    var error = '';
    if (!name) error = '请填写优惠券名称';
    else if (!amountRes.ok) error = '抵扣金额式有误：' + (amountRes.error || '请检查');
    else if (amountRes.empty) error = '请填写可抵扣金额';
    else if (amountRes.cents <= 0) error = '可抵扣金额需要大于 0';
    if (error) {
      setError($('#cpError'), error);
      return;
    }
    var existing = null;
    if (couponEditingId) {
      for (var i = 0; i < state.coupons.length; i++) {
        if (state.coupons[i].id === couponEditingId) { existing = state.coupons[i]; break; }
      }
    }
    var coupon = {
      id: existing ? existing.id : L.uid('c'),
      name: name,
      amountCents: amountRes.cents,
      createdAt: existing ? existing.createdAt : Date.now()
    };
    if (existing) {
      for (var j = 0; j < state.coupons.length; j++) {
        if (state.coupons[j].id === couponEditingId) { state.coupons[j] = coupon; break; }
      }
    } else {
      state.coupons.push(coupon);
    }
    if (!saveState()) return;
    closeOverlay('couponForm');
    couponDraft = null;
    var wasFromRecord = couponFromRecord;
    couponFromRecord = false;
    couponEditingId = null;
    if (wasFromRecord && recordDraft) {
      recordDraft.couponEnabled = true;
      recordDraft.couponId = coupon.id;
      recordDraft.couponName = coupon.name;
      recordDraft.couponAmountCents = coupon.amountCents;
      $('#recCouponToggle').checked = true;
      $('#recCouponBox').hidden = false;
      closeOverlay('couponPicker');
      renderRecordCoupons();
      updateRecordLive();
      recordDirty = true;
      showToast('优惠券已添加并选中');
    } else {
      renderTab(ui.tab);
      showToast(existing ? '优惠券已更新' : '优惠券已添加');
    }
  }

  function deleteCoupon() {
    if (blockIfGuestExpired()) return;
    if (!couponEditingId) return;
    var usage = L.couponUsage(state.records)[couponEditingId] || 0;
    showConfirm({
      title: '删除这张优惠券？',
      text: usage > 0
        ? '已有 ' + usage + ' 笔记录使用过它。删除后历史记录仍保留当时的抵扣金额，今后不能再选。'
        : '删除后不能恢复。',
      okText: '删除',
      danger: true,
      onOk: function () {
        state.coupons = state.coupons.filter(function (item) { return item.id !== couponEditingId; });
        if (!saveState()) return;
        closeOverlay('couponForm');
        couponDraft = null;
        couponEditingId = null;
        if (recordDraft) {
          renderRecordCoupons();
          updateRecordLive();
        } else {
          renderTab(ui.tab);
        }
        showToast('优惠券已删除');
      }
    });
  }

  /* ---------- 接单人 ---------- */
  function openUserForm(userId, fromRecord) {
    if (blockIfGuestExpired()) return;
    var user = userId ? findUser(userId) : null;
    if (userId && !user) return;
    userEditingId = user ? user.id : null;
    userFromRecord = !!(fromRecord && recordDraft && isOpen('record'));
    $('#userFormTitle').textContent = user ? '修改接单人名称' : '添加接单人';
    $('#userSave').textContent = user ? '保存名称' : '添加接单人';
    $('#userNameInput').value = user ? user.name : '';
    setError($('#userError'), '');
    openOverlay('userForm');
  }

  function saveUserForm() {
    if (blockIfGuestExpired()) return;
    var user = userEditingId ? findUser(userEditingId) : null;
    if (userEditingId && !user) return;
    var name = $('#userNameInput').value.trim();
    var error = '';
    if (!name) error = '名称不能为空';
    else if (name.length > 16) error = '名称最多 16 个字';
    else {
      for (var i = 0; i < state.users.length; i++) {
        if ((!user || state.users[i].id !== user.id) && state.users[i].name === name) {
          error = '接单人名称不能重复';
          break;
        }
      }
    }
    if (error) {
      setError($('#userError'), error);
      return;
    }
    var target;
    if (user) {
      user.name = name;
      target = user;
    } else {
      target = { id: L.uid('u'), name: name };
      state.users.push(target);
    }
    if (!saveState()) return;
    closeOverlay('userForm');
    var wasFromRecord = userFromRecord && !!recordDraft;
    userEditingId = null;
    userFromRecord = false;
    if (wasFromRecord) {
      recordDraft.userId = target.id;
      markRecordDirty();
      renderRecordUsers();
    }
    renderTab(ui.tab);
    if (isOpen('query')) {
      renderQueryUsers();
      renderQueryResults();
    }
    showToast(user ? '名称已更新' : '接单人已添加');
  }

  /* ---------- 备份与重置 ---------- */
  function exportBackup() {
    var payload = {
      app: '鲸记·打单',
      format: 'jingji-dadan-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      users: state.users,
      coupons: state.coupons,
      prices: state.prices,
      records: state.records,
      profile: state.profile
    };
    var text = JSON.stringify(payload, null, 2);
    var now = new Date();
    var fileName = '鲸记打单-备份-' + now.getFullYear() + L.pad2(now.getMonth() + 1) + L.pad2(now.getDate()) +
      '-' + L.pad2(now.getHours()) + L.pad2(now.getMinutes()) + '.json';
    if (window.__native && typeof window.__native.exportFile === 'function') {
      try {
        window.__native.exportFile(fileName, text);
        showToast('请选择备份文件的保存位置');
        return;
      } catch (err) {
        /* 退回浏览器下载 */
      }
    }
    try {
      var blob = new Blob([text], { type: 'application/json;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      showToast('备份文件已生成');
    } catch (err) {
      showToast('导出失败，请重试');
    }
  }

  function openFilePicker() {
    var input = $('#importFile');
    if (input) {
      input.value = '';
      input.click();
    }
  }

  function parseBackup(text) {
    var parsed;
    try {
      parsed = JSON.parse(String(text || ''));
    } catch (err) {
      throw new Error('这不是有效的 JSON 备份文件');
    }
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.users) ||
        !Array.isArray(parsed.records) || !Array.isArray(parsed.coupons) || !Array.isArray(parsed.prices)) {
      throw new Error('备份文件格式不正确，缺少必要的数据');
    }
    return L.normalizeState(parsed);
  }

  function askClearRecords() {
    if (blockIfGuestExpired()) return;
    showConfirm({
      title: '清空全部账单？',
      text: '只清空收入记录。接单人名称、优惠券和市场价都会保留。' +
        (isLoggedIn() ? '已登录账号，云端数据也会同步清空。' : '') +
        '建议先导出备份，清空后无法恢复。',
      okText: '清空账单',
      danger: true,
      onOk: function () {
        state.records = [];
        if (!saveState()) return;
        ui.ledgerUser = '';
        ui.statsUser = '';
        renderTab(ui.tab);
        showToast('账单已清空');
      }
    });
  }

  function askResetAll() {
    if (blockIfGuestExpired()) return;
    showConfirm({
      title: '恢复初始状态？',
      text: '账单、优惠券和自定义市场价都会清空；接单人名称和示例市场价恢复默认。' +
        (isLoggedIn() ? '已登录账号，云端数据也会同步重置。' : '') +
        '建议先导出备份，此操作无法恢复。',
      okText: '恢复初始状态',
      danger: true,
      onOk: function () {
        state = L.createDefaultState();
        if (!saveState()) return;
        currentMonth = L.currentMonth();
        ui.ledgerUser = '';
        ui.statsUser = '';
        ui.lastUser = state.users[0].id;
        renderTab(ui.tab);
        showToast('已恢复初始状态');
      }
    });
  }

  /* ---------- 关闭与返回 ---------- */
  function handleClose(name) {
    if (name === 'record') requestCloseRecord();
    else if (name === 'calc') closeCalculator();
    else if (name === 'confirm') closeConfirm();
    else if (name === 'couponForm') {
      closeOverlay('couponForm');
      couponDraft = null;
      couponEditingId = null;
      couponFromRecord = false;
    } else if (name === 'marketForm') {
      closeOverlay('marketForm');
      marketDraft = null;
      marketEditingId = null;
      marketFromRecord = false;
    } else if (name === 'userForm') {
      closeOverlay('userForm');
      userEditingId = null;
      userFromRecord = false;
    } else if (name === 'profile') {
      closeOverlay('profile');
      profileDraft = null;
      profileMode = 'view';
    } else if (name === 'forgot') {
      closeOverlay('forgot');
      setError($('#forgotError'), '');
    } else if (name === 'feedback') {
      closeOverlay('feedback');
      feedbackState.open = false;
    }
    else closeOverlay(name);
  }

  function isOpen(name) {
    return !!(overlays[name] && overlays[name].classList.contains('open'));
  }

  function handleBack() {
    if (isOpen('confirm')) { closeConfirm(); return true; }
    if (isOpen('calc')) { closeCalculator(); return true; }
    if (isOpen('couponForm')) { handleClose('couponForm'); return true; }
    if (isOpen('couponPicker')) { closeOverlay('couponPicker'); return true; }
    if (isOpen('marketForm')) { handleClose('marketForm'); return true; }
    if (isOpen('marketPicker')) { closeOverlay('marketPicker'); return true; }
    if (isOpen('userForm')) { handleClose('userForm'); return true; }
    if (isOpen('profile')) { handleClose('profile'); return true; }
    if (isOpen('forgot')) { handleClose('forgot'); return true; }
    if (isOpen('feedback')) { handleClose('feedback'); return true; }
    if (isOpen('verification')) { handleClose('verification'); return true; }
    if (isOpen('mallOrder')) { handleClose('mallOrder'); return true; }
    if (isOpen('record')) { requestCloseRecord(); return true; }
    if (isOpen('query')) { closeOverlay('query'); return true; }
    if (ui.tab !== 'ledger') { switchTab('ledger'); return true; }
    return false;
  }

  /* ---------- 事件 ---------- */
  function handleAction(action, trigger) {
    if (action === 'add-record') openRecord(null);
    else if (action === 'add-price') openMarketForm(null);
    else if (action === 'apply-ref') applyReferencePrice();
    else if (action === 'add-coupon') openCouponForm(null, !!(recordDraft && isOpen('record')));
    else if (action === 'open-coupon-picker') openCouponPicker();
    else if (action === 'add-user') openUserForm(null, !!(recordDraft && isOpen('record')));
    else if (action === 'add-custom-project') {
      openMarketForm(null, { fromRecord: true, service: '其他', unit: '单' });
    }
    else if (action === 'open-query') openQuery();
    else if (action === 'check-update') checkForUpdates(true);
    else if (action === 'download-update') downloadLatestUpdate();
    else if (action === 'open-github') openExternalUrl(GITHUB_REPO_URL);
    else if (action === 'open-license') openExternalUrl(LICENSE_URL);
    else if (action === 'export') exportBackup();
    else if (action === 'import') openFilePicker();
    else if (action === 'clear-records') askClearRecords();
    else if (action === 'reset-all') askResetAll();
    else if (action === 'account-login') submitAccount('login');
    else if (action === 'account-register') submitAccount('register');
    else if (action === 'account-logout') logoutAccount();
    else if (action === 'account-sync') syncNow();
    else if (action === 'open-profile') openProfile();
    else if (action === 'edit-profile') editProfile();
    else if (action === 'cancel-profile-edit') cancelProfileEdit();
    else if (action === 'save-profile') saveProfile();
    else if (action === 'choose-avatar') chooseProfileAvatar();
    else if (action === 'open-forgot') openForgot();
    else if (action === 'forgot-submit') submitForgot();
    else if (action === 'dismiss-announcement') dismissAnnouncement(trigger && trigger.getAttribute('data-announcement-id'));
    else if (action === 'toggle-messages') toggleMessages();
    else if (action === 'refresh-messages') { messagesState.loaded = false; messagesState.open = true; loadMessages().then(function () { if (ui.tab === 'me') renderMe(); }); }
    else if (action === 'mark-messages-read') markMessagesRead();
    else if (action === 'open-feedback') openFeedback();
    else if (action === 'submit-feedback') submitFeedback();
    else if (action === 'open-verification') openVerification();
    else if (action === 'submit-verification') submitVerification();
    else if (action === 'open-post') openCommunityPost(trigger && trigger.getAttribute('data-post-id'));
    else if (action === 'community-back') backToCommunityList();
    else if (action === 'create-post') submitCommunityPost();
    else if (action === 'reply-post') submitCommunityReply();
    else if (action === 'delete-post') deleteCommunityPost();
    else if (action === 'cancel-post') { captureCommunityComposer(); communityState.composerOpen = false; communityState.error = ''; renderCommunity(); }
    else if (action === 'refresh-community') { communityState.loaded = false; communityState.error = ''; loadCommunityPosts(); }
    else if (action === 'toggle-mall-apply') toggleMallApply();
    else if (action === 'submit-mall-apply') submitMallApplication();
    else if (action === 'mall-order') startMallOrder(trigger && trigger.getAttribute('data-product'));
    else if (action === 'submit-mall-order') submitMallOrder();
    else if (action === 'open-account') { switchTab('me'); var acct = $('#acctUser'); if (acct) { try { acct.focus(); } catch (err) { /* ignore */ } } }
    else if (action === 'switch-me') switchTab('me');
    else if (action === 'open-web') openExternalUrl(meta.webUrl || (PUBLIC_BASE_URL + '/'));
    else if (action === 'open-app-page') openExternalUrl(meta.openUrl || OPEN_URL);
    else if (action === 'copy-app-link') copyText(meta.openUrl || OPEN_URL, '分享链接已复制');
    else if (action === 'share-app') shareAppLink();
  }

  function handleDocumentClick(event) {
    var raw = event.target;
    var target = raw && raw.closest ? raw : (raw ? raw.parentElement : null);
    if (!target || !target.closest) return;

    var close = target.closest('[data-close]');
    if (close) {
      handleClose(close.getAttribute('data-close'));
      return;
    }
    var tab = target.closest('[data-tab]');
    if (tab) {
      switchTab(tab.getAttribute('data-tab'));
      return;
    }
    var month = target.closest('[data-month]');
    if (month) {
      shiftMonth(Number(month.getAttribute('data-month')));
      return;
    }
    var reportMode = target.closest('[data-report-mode]');
    if (reportMode) {
      ui.statsMode = reportMode.getAttribute('data-report-mode') === 'week' ? 'week' : 'month';
      renderStats();
      var statsScroll = $('.screen.active .scroll');
      if (statsScroll) statsScroll.scrollTop = 0;
      return;
    }
    var weekStep = target.closest('[data-week]');
    if (weekStep) {
      weekAnchor = L.shiftWeek(weekAnchor, Number(weekStep.getAttribute('data-week')));
      renderStats();
      var weekScroll = $('.screen.active .scroll');
      if (weekScroll) weekScroll.scrollTop = 0;
      return;
    }
    var filter = target.closest('[data-filter-user]');
    if (filter) {
      setUserFilter(filter.getAttribute('data-filter-scope'), filter.getAttribute('data-filter-user'));
      return;
    }
    var queryUser = target.closest('[data-query-user]');
    if (queryUser) {
      queryDraft.userId = queryUser.getAttribute('data-query-user') || '';
      renderQueryUsers();
      renderQueryResults();
      return;
    }
    var queryChannel = target.closest('[data-query-channel]');
    if (queryChannel) {
      queryDraft.channel = queryChannel.getAttribute('data-query-channel') || '';
      renderQueryChannels();
      renderQueryResults();
      return;
    }
    var queryChannelType = target.closest('[data-query-channel-type]');
    if (queryChannelType) {
      queryDraft.channelType = queryChannelType.getAttribute('data-query-channel-type') || '';
      renderQueryChannelTypes();
      renderQueryResults();
      return;
    }
    var userOption = target.closest('#recUsers [data-user-id]');
    if (userOption) {
      chooseRecordUser(userOption.getAttribute('data-user-id'));
      return;
    }
    var forgotMethod = target.closest('[data-forgot-method]');
    if (forgotMethod) {
      setForgotMethod(forgotMethod.getAttribute('data-forgot-method'));
      return;
    }
    var profileEmailAdd = target.closest('[data-profile-email-add]');
    if (profileEmailAdd) {
      addProfileEmail();
      return;
    }
    var profileEmailRemove = target.closest('[data-profile-email-remove]');
    if (profileEmailRemove) {
      removeProfileEmail(Number(profileEmailRemove.getAttribute('data-profile-email-remove')));
      return;
    }
    var chooseCoupon = target.closest('[data-choose-coupon]');
    if (chooseCoupon) {
      chooseRecordCoupon(chooseCoupon.getAttribute('data-choose-coupon'));
      return;
    }
    var pick = target.closest('[data-pick-price]');
    if (pick) {
      pickPriceForDraft(pick.getAttribute('data-pick-price'));
      return;
    }
    var record = target.closest('[data-record-id]');
    if (record) {
      openRecord(record.getAttribute('data-record-id'));
      return;
    }
    var price = target.closest('[data-price-id]');
    if (price) {
      openMarketForm(price.getAttribute('data-price-id'));
      return;
    }
    var editUser = target.closest('[data-edit-user]');
    if (editUser) {
      openUserForm(editUser.getAttribute('data-edit-user'), false);
      return;
    }
    var couponEdit = target.closest('[data-coupon-edit]');
    if (couponEdit) {
      openCouponForm(couponEdit.getAttribute('data-coupon-edit'), false);
      return;
    }
    var refreshRate = target.closest('[data-refresh-rate]');
    if (refreshRate) { setRefreshRate(refreshRate.getAttribute('data-refresh-rate')); return; }
    var perfMode = target.closest('[data-perf-mode]');
    if (perfMode) { setPerformanceMode(perfMode.getAttribute('data-perf-mode')); return; }
    var action = target.closest('[data-action]');
    if (action) handleAction(action.getAttribute('data-action'), action);
  }

  function bindEvents() {
    overlays.record = $('#recordOverlay');
    overlays.marketPicker = $('#marketPickerOverlay');
    overlays.marketForm = $('#marketOverlay');
    overlays.couponForm = $('#couponOverlay');
    overlays.couponPicker = $('#couponPickerOverlay');
    overlays.userForm = $('#userOverlay');
    overlays.calc = $('#calcOverlay');
    overlays.confirm = $('#confirmOverlay');
    overlays.query = $('#queryOverlay');
    overlays.profile = $('#profileOverlay');
    overlays.forgot = $('#forgotOverlay');
    overlays.feedback = $('#feedbackOverlay');
    overlays.verification = $('#verificationOverlay');
    overlays.mallOrder = $('#mallOrderOverlay');

    $('#fabAdd').addEventListener('click', function () { openRecord(null); });
    $('#btnGoSettings').addEventListener('click', function () { switchTab('me'); });
    $('#btnAddPrice').addEventListener('click', function () { openMarketForm(null); });
    var newPostBtn = $('#btnNewPost');
    if (newPostBtn) newPostBtn.addEventListener('click', function () {
      if (!isLoggedIn()) { showToast('登录后才能发帖'); switchTab('me'); return; }
      captureCommunityComposer();
      communityState.composerOpen = !communityState.composerOpen;
      communityState.error = '';
      if (ui.tab !== 'community') switchTab('community'); else renderCommunity();
    });
    document.addEventListener('click', handleDocumentClick);

    $('#recDate').addEventListener('change', function (e) {
      if (!recordDraft) return;
      recordDraft.date = e.target.value;
      recordDirty = true;
      setError($('#recError'), '');
    });
    $('#recChannel').addEventListener('change', function (e) {
      if (!recordDraft) return;
      recordDraft.channel = e.target.value;
      markRecordDirty();
    });
    $('#recChannelType').addEventListener('change', function (e) {
      if (!recordDraft) return;
      recordDraft.channelType = e.target.value;
      markRecordDirty();
      updateRecordLive();
    });
    $('#recNote').addEventListener('input', function (e) {
      if (!recordDraft) return;
      recordDraft.note = e.target.value;
      markRecordDirty();
    });
    $('#recQty').addEventListener('input', function (e) {
      if (!recordDraft) return;
      recordDraft.qty = e.target.value;
      markRecordDirty();
      updateRecordLive();
    });
    $('#recQty').addEventListener('blur', function () {
      if (!recordDraft) return;
      if (!(parseDraftQty() > 0)) {
        recordDraft.qty = '1';
        $('#recQty').value = '1';
        updateRecordLive();
      }
    });
    $('#recQtyMinus').addEventListener('click', function () {
      if (!recordDraft) return;
      var qty = parseDraftQty();
      if (!(qty > 1)) qty = 1;
      else qty -= 1;
      recordDraft.qty = String(qty);
      $('#recQty').value = recordDraft.qty;
      markRecordDirty();
      updateRecordLive();
    });
    $('#recQtyPlus').addEventListener('click', function () {
      if (!recordDraft) return;
      var qty = parseDraftQty();
      if (!(qty > 0)) qty = 1;
      else qty += 1;
      if (qty > 99999) qty = 99999;
      recordDraft.qty = String(qty);
      $('#recQty').value = recordDraft.qty;
      markRecordDirty();
      updateRecordLive();
    });
    $('#recAmountBtn').addEventListener('click', openAmountCalculator);
    $('#recProjectBtn').addEventListener('click', function () {
      if (!recordDraft) return;
      renderMarketPicker();
      openOverlay('marketPicker');
    });
    $('#recCouponToggle').addEventListener('change', function (e) {
      if (!recordDraft) return;
      recordDraft.couponEnabled = !!e.target.checked;
      if (recordDraft.couponEnabled) {
        var list = selectableCoupons();
        var exists = recordDraft.couponId && list.some(function (c) { return c.id === recordDraft.couponId; });
        if (!exists) {
          var first = list[0];
          if (first) {
            recordDraft.couponId = first.id;
            recordDraft.couponName = first.name;
            recordDraft.couponAmountCents = first.amountCents;
          } else {
            recordDraft.couponId = '';
            recordDraft.couponName = '';
            recordDraft.couponAmountCents = 0;
          }
        }
      }
      markRecordDirty();
      renderRecordCoupons();
      updateRecordLive();
    });
    $('#recVoided').addEventListener('change', function (e) {
      if (!recordDraft) return;
      recordDraft.voided = !!e.target.checked;
      markRecordDirty();
      updateRecordLive();
    });
    $('#recordSave').addEventListener('click', saveRecord);
    $('#recordDelete').addEventListener('click', deleteRecord);

    $('#calcKeys').addEventListener('click', function (e) {
      var button = e.target.closest('[data-key]');
      if (button) calcPress(button.getAttribute('data-key'));
    });

    $('#pmService').addEventListener('input', function (e) { if (marketDraft) marketDraft.service = e.target.value; });
    $('#pmRank').addEventListener('input', function (e) { if (marketDraft) marketDraft.rank = e.target.value; });
    $('#pmUnit').addEventListener('input', function (e) { if (marketDraft) marketDraft.unit = e.target.value; });
    $('#pmNote').addEventListener('input', function (e) { if (marketDraft) marketDraft.note = e.target.value; });
    $('#pmMinBtn').addEventListener('click', function () {
      if (!marketDraft) return;
      openCalculator({
        title: '最低参考价',
        expr: marketDraft.minExpr,
        allowEmpty: false,
        onApply: function (expr) {
          marketDraft.minExpr = expr;
          setError($('#pmError'), '');
          updateMarketTriggers();
        }
      });
    });
    $('#pmMaxBtn').addEventListener('click', function () {
      if (!marketDraft) return;
      openCalculator({
        title: '最高参考价',
        expr: marketDraft.maxExpr,
        allowEmpty: false,
        onApply: function (expr) {
          marketDraft.maxExpr = expr;
          setError($('#pmError'), '');
          updateMarketTriggers();
        }
      });
    });
    $('#pmSave').addEventListener('click', saveMarketForm);
    $('#pmDelete').addEventListener('click', deleteMarketPrice);

    $('#cpAmountBtn').addEventListener('click', function () {
      if (!couponDraft) return;
      openCalculator({
        title: '优惠券抵扣金额',
        expr: couponDraft.amountExpr,
        allowEmpty: false,
        onApply: function (expr) {
          couponDraft.amountExpr = expr;
          setError($('#cpError'), '');
          updateCouponTriggers();
        }
      });
    });
    $('#cpSave').addEventListener('click', saveCouponForm);
    $('#cpDelete').addEventListener('click', deleteCoupon);

    $('#userSave').addEventListener('click', saveUserForm);

    document.addEventListener('change', function (e) {
      if (e.target && e.target.id === 'profileAvatarFile') {
        handleProfileAvatarFile(e.target);
        return;
      }
      if (!e.target || e.target.id !== 'autoUpdateToggle') return;
      safeStorageSet(AUTO_UPDATE_KEY, e.target.checked ? '1' : '0');
      if (e.target.checked) maybeAutoCheckUpdates();
      showToast(e.target.checked ? '已开启自动检查更新' : '已关闭自动检查更新');
    });

    $('#queryKeyword').addEventListener('input', function (e) {
      queryDraft.q = e.target.value;
      renderQueryResults();
    });
    $('#queryStart').addEventListener('change', function (e) {
      queryDraft.start = e.target.value;
      renderQueryResults();
    });
    $('#queryEnd').addEventListener('change', function (e) {
      queryDraft.end = e.target.value;
      renderQueryResults();
    });
    $('#queryReset').addEventListener('click', resetQuery);

    $('#confirmCancel').addEventListener('click', function () { closeConfirm(); });
    $('#confirmOk').addEventListener('click', function () {
      var action = confirmAction;
      closeConfirm(true);
      if (typeof action === 'function') action();
    });

    $('#importFile').addEventListener('change', function (e) {
      if (blockIfGuestExpired()) { e.target.value = ''; return; }
      var input = e.target;
      var file = input.files && input.files[0];
      input.value = '';
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var nextState = parseBackup(String(reader.result || ''));
          showConfirm({
            title: '导入这份备份？',
            text: '将导入 ' + nextState.records.length + ' 条记录、' + nextState.coupons.length +
              ' 张优惠券和 ' + nextState.prices.length + ' 个市场价，并替换当前数据。' +
              (isLoggedIn() ? '已登录账号，云端数据也会同步替换。' : ''),
            okText: '导入',
            danger: true,
            onOk: function () {
              state = nextState;
              if (!saveState()) return;
              currentMonth = L.currentMonth();
              ui.ledgerUser = '';
              ui.statsUser = '';
              ui.lastUser = state.users[0].id;
              renderTab(ui.tab);
              showToast(isLoggedIn() ? '备份已导入，正在同步' : '备份已导入');
            }
          });
        } catch (err) {
          showToast(err && err.message ? err.message : '备份文件无法识别');
        }
      };
      reader.onerror = function () { showToast('读取文件失败，请重试'); };
      reader.readAsText(file);
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (handleBack()) e.preventDefault();
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' || !e.target) return;
      if (e.target.id === 'acctUser') {
        e.preventDefault();
        if ($('#acctPass')) $('#acctPass').focus();
      } else if (e.target.id === 'acctPass') {
        e.preventDefault();
        submitAccount('login');
      } else if (e.target.id === 'acctEmail') {
        e.preventDefault();
        if ($('#acctWechat')) $('#acctWechat').focus();
      } else if (e.target.id === 'acctWechat') {
        e.preventDefault();
        if ($('#acctPass')) $('#acctPass').focus();
      } else if (e.target.id === 'forgotUser') {
        e.preventDefault();
        if ($('#forgotDlId')) $('#forgotDlId').focus();
      } else if (e.target.id === 'forgotDlId') {
        e.preventDefault();
        if ($('#forgotPass')) $('#forgotPass').focus();
      } else if (e.target.id === 'forgotWechat') {
        e.preventDefault();
        if ($('#forgotEmail')) $('#forgotEmail').focus();
      } else if (e.target.id === 'forgotEmail') {
        e.preventDefault();
        if ($('#forgotPass')) $('#forgotPass').focus();
      } else if (e.target.id === 'forgotPass') {
        e.preventDefault();
        if ($('#forgotPass2')) $('#forgotPass2').focus();
      } else if (e.target.id === 'forgotPass2') {
        e.preventDefault();
        submitForgot();
      }
    });

    window.addEventListener('pagehide', flushPendingPush);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') flushPendingPush();
      else if (isLoggedIn()) schedulePoll(0);
    });
  }

  function init() {
    restoreAuth();
    state = loadState();
    if (!state.users.some(function (user) { return user.id === ui.lastUser; })) {
      ui.lastUser = state.users[0].id;
    }
    var savedChannel = safeStorageGet(LAST_CHANNEL_KEY);
    if (savedChannel && L.CHANNELS.indexOf(savedChannel) >= 0) ui.lastChannel = savedChannel;
    bindEvents();
    window.__onBack = handleBack;
    window.__onUpdateResult = handleNativeUpdateResult;
    switchTab('ledger');
    refreshPerformanceState();
    loadMeta();
    loadAnnouncements();
    window.setTimeout(maybeAutoCheckUpdates, 900);
    if (isLoggedIn()) bootstrapExistingSession();
  }

  init();
})();
