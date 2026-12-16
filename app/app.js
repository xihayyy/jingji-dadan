/* 玉城 —— 页面交互 */
(function () {
  'use strict';

  var L = window.LedgerLogic;
  var APP_VERSION = '2.8';
  var GITHUB_OWNER = 'xihayyy';
  var GITHUB_REPO = 'jingji-dadan';
  var GITHUB_REPO_URL = 'https://github.com/' + GITHUB_OWNER + '/' + GITHUB_REPO;
  var RELEASES_URL = GITHUB_REPO_URL + '/releases';
  var PUBLIC_BASE_URL = 'https://jingji-dadan.go.altare.global';
  function publicAssetUrl(path) {
    var value = String(path || '').trim();
    if (!value) return '';
    if (/^(?:https?:)?\/\//i.test(value) || /^(?:data|blob):/i.test(value)) return value;
    if (value.charAt(0) === '/') return PUBLIC_BASE_URL + value;
    return PUBLIC_BASE_URL + '/' + value;
  }
  var OPEN_URL = PUBLIC_BASE_URL + '/open';
  var DEVICE_ID_KEY = 'jingji.device.v1';
  var GUEST_FIRST_USE_KEY = 'jingji.guest.firstUse.v1';
  var GUEST_APK_PROMPT_KEY = 'jingji.guest.apkPrompt.v1';
  var GUEST_APK_PROMPT_AFTER_MS = 24 * 60 * 60 * 1000;
  var protectedAccessGranted = null;
  var GUEST_ID_KEY = 'jingji.guest.id.v1';
  var FEEDBACK_TICKETS_KEY = 'jingji.feedback.tickets.v1';
  var ANNOUNCEMENT_DISMISS_KEY = 'jingji.announcements.dismissed.v1';
  var BADGE_LABELS = { user: '普通用户', booster: '打手', gold: '黄金打手', god: '战神打手', admin: '管理员', merchant: '商家' };
  var BADGE_ORDER = ['booster', 'gold', 'god', 'admin'];
  var LATEST_RELEASE_API = 'https://api.github.com/repos/' + GITHUB_OWNER + '/' + GITHUB_REPO + '/releases/latest';
  var LICENSE_URL = GITHUB_REPO_URL + '/blob/main/LICENSE';
  var AUTO_UPDATE_KEY = 'jingji.autoUpdate';
  var LAST_UPDATE_CHECK_KEY = 'jingji.lastUpdateCheck';
  var LAST_CHANNEL_KEY = 'jingji.lastChannel';
  var UPDATE_INTERVAL = 24 * 60 * 60 * 1000;
  var AUTH_KEY = 'jingji.auth.v1';
  var SYNC_KEY = 'jingji.sync.v1';
  var SYNC_POLL_MS = 60000;
  var ORDER_POLL_MS = 30000;
  var ORDER_NOTIFY_STATUS_KEY = 'jingji.mall.orderNotifyStatus.v1';
  var notificationPermissionAsked = false;
  var orderPollTimer = null;
  var API_BASE = '';
  try {
    if (window.__native && typeof window.__native.apiBase === 'function') {
      API_BASE = String(window.__native.apiBase() || '').replace(/\/+$/, '');
    }
  } catch (err) {
    API_BASE = '';
  }

  function hasNativeAppToken() {
    return !!(window.__native && typeof window.__native.appToken === 'function');
  }

  function isAppleMobileWeb() {
    var ua = navigator.userAgent || '';
    var platform = navigator.platform || '';
    var touchPoints = Number(navigator.maxTouchPoints || 0);
    var appleMobile = /iPad|iPhone|iPod/i.test(ua) ||
      (platform === 'MacIntel' && touchPoints > 1);
    if (!appleMobile) return false;
    return !(window.__native && typeof window.__native.checkUpdate === 'function');
  }

  function appToken() {
    if (!hasNativeAppToken()) return '';
    try {
      return String(window.__native.appToken() || '').trim();
    } catch (err) {
      return '';
    }
  }

  function withAppToken(headers) {
    var next = headers || {};
    var token = appToken();
    if (token) next['X-Jingji-App'] = token;
    return next;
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

  function applyAppSignature(method, path, bodyText, headers) {
    if (!window.__native || typeof window.__native.signRequest !== 'function') return;
    try {
      var packed = String(window.__native.signRequest(method, path, bodyText || '') || '');
      if (!packed) return;
      var parts = packed.split('|');
      if (parts.length !== 4) return;
      headers['X-Jingji-App-Client'] = 'JingjiDadan';
      headers['X-Jingji-App'] = parts[0];
      headers['X-Jingji-App-Ts'] = parts[1];
      headers['X-Jingji-App-Nonce'] = parts[2];
      headers['X-Jingji-App-Sign'] = parts[3];
    } catch (err) { /* 网页版没有原生桥，继续普通请求 */ }
  }

  var appGuardLocked = false;

  function lockNativeApp(message) {
    if (appGuardLocked) return;
    appGuardLocked = true;
    var host = document.createElement('div');
    host.id = 'nativeAppGuard';
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#f6f1e7;color:#17352c;' +
      'font-family:system-ui,-apple-system,"PingFang SC",sans-serif;display:flex;flex-direction:column;' +
      'align-items:center;justify-content:center;padding:28px;text-align:center;';
    var title = document.createElement('strong');
    title.style.cssText = 'font-size:20px;margin-bottom:12px;';
    title.textContent = '需要验证官方版本';
    var text = document.createElement('p');
    text.style.cssText = 'font-size:14px;line-height:1.8;color:#536b62;max-width:300px;margin:0 0 22px;';
    text.textContent = message || '当前安装包未能通过官方完整性校验。请从官方渠道下载最新版；校验失败时不能继续使用。';
    host.appendChild(title);
    host.appendChild(text);
    var actions = document.createElement('div');
    actions.style.cssText = 'display:flex;gap:12px;flex-wrap:wrap;justify-content:center;';
    var retry = document.createElement('button');
    retry.type = 'button';
    retry.textContent = '重新验证';
    retry.style.cssText = 'border:0;border-radius:999px;background:#1f5c4a;color:#fff;padding:11px 20px;font-size:14px;';
    retry.addEventListener('click', function () {
      try {
        if (window.__native && typeof window.__native.retryAppVerify === 'function') {
          window.__native.retryAppVerify();
          return;
        }
      } catch (err) { /* fall through */ }
      window.location.reload();
    });
    var official = document.createElement('button');
    official.type = 'button';
    official.textContent = '获取官方版本';
    official.style.cssText = 'border:1px solid #1f5c4a;border-radius:999px;background:transparent;color:#1f5c4a;padding:10px 20px;font-size:14px;';
    official.addEventListener('click', function () {
      try {
        if (window.__native && typeof window.__native.openUrl === 'function') {
          window.__native.openUrl(OPEN_URL);
          return;
        }
      } catch (err) { /* fall through */ }
      window.location.href = OPEN_URL;
    });
    actions.appendChild(retry);
    actions.appendChild(official);
    host.appendChild(actions);
    document.body.innerHTML = '';
    document.body.appendChild(host);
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
    chat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4V5Z"/><path d="M8 10h8M8 13h5"/></svg>',
    info: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/></svg>'
  };

  var ui = {
    tab: 'mall',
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
  var marketPrices = [];
  var marketPricesLoaded = false;
  var marketPricesLoading = false;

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
  var usageTracker = {
    timer: null, lastTick: 0, pending: 0, lastFlushAt: 0, flushing: false
  };
  var accountBusy = false;
  var confirmCancelAction = null;
  var meta = {
    deviceRegistrationLimit: 2,
    guestTrialDays: 0,
    guestUnlimited: true,
    feedbackCategories: ['功能建议', '问题反馈', '账号问题', '认证问题', '违规举报', '其他'],
    badges: []
  };
  var announcements = [];
  var announcementsLoaded = false;
  var messagesState = { items: [], unreadCount: 0, loading: false, loaded: false, open: false, mailConfigured: false, error: '' };
  var feedbackState = { items: [], loading: false, loaded: false, submitting: false, error: '', open: false, category: '', content: '', contact: '', notice: '', retentionHours: 168 };
  var verificationState = {
    items: [], thresholds: {}, loading: false, loaded: false, applying: false, badge: '',
    error: '', notice: '', draftBadge: 'booster', draftScore: '', draftNote: '',
    draftContact: '', proofImage: '', proofName: '', proofBusy: false
  };
  var communityState = { section: 'forum', posts: [], loading: false, loaded: false, error: '', openPost: null, replies: [], detailLoading: false, busy: false, composerOpen: false, newTitle: '', newContent: '', replyDraft: '', error: '' };
  var perfState = { supported: [], refreshRates: [], currentRate: 0, mode: '', loading: false, error: '' };
  var mallState = {
    applyOpen: false, applying: false, notice: '', error: '',
    catalog: [], service: null, catalogLoaded: false, catalogLoading: false, catalogError: '', catalogSeq: 0,
    pendingOrderId: '', pendingStoreId: '', pendingOrderBusy: false,
    orderProductId: null, orderProduct: null, orderBusy: false, orderError: '', orderSuccess: null,
    orderQrUrl: '', orderQrProductId: '', orderQrOrderId: '', orderQrLoading: false, orderQrError: '',
    productDetailId: '', productDetail: null,
    cancelOrderId: 0, cancelReason: '', cancelDetail: '', cancelBusy: false, cancelError: '',
    myOrders: [], ordersLoaded: false, loading: false, ordersError: '',
    orderActionBusy: '', orderFilter: 'all',
    qrProduct: null, qrUrl: '', qrLoading: false, qrError: '',
    stores: [], activeStoreId: '', activeCategory: '',
    search: '',
    disputes: [], disputesLoaded: false, disputesLoading: false,
    reviewOrderId: 0, reviewProduct: '', reviewRating: 5, reviewContent: '',
    reviewBusy: false, reviewError: '',
    disputeOrderId: 0, disputeProduct: '', disputeOpen: false,
    disputeReason: '', disputeDetail: '', disputeImage: '', disputeImageName: '',
    disputeEvidence: '', disputeEvidenceImage: '', disputeEvidenceImageName: '',
    disputeBusy: false, disputeError: '', disputeNotice: '',
    evidenceImages: {}, evidenceBusy: false
  };
  var supportState = {
    open: false, threadId: 0, status: 'ai', statusLabel: 'AI 客服', messages: [],
    lastMessageId: 0, draft: '', loading: false, sending: false, requesting: false,
    error: '', notice: '', aiEnabled: true, humanRequestedAt: '', level2At: '',
    contact: { expedite: '', humanContact: '', humanOnline: true, qrPath: '' },
    scope: 'admin', storeId: 0, storeName: '',
    humanOnline: true, humanAvailable: true, offlineChoice: '',
    pollTimer: null, pollLoading: false
  };
  var guestIdentity = { publicId: '', loading: false, loaded: false };
  var previewMode = false;

  function detectPreviewMode() {
    try {
      if (!window.URLSearchParams) return false;
      var params = new URLSearchParams(window.location.search || '');
      return params.get('preview') === '1';
    } catch (err) {
      return false;
    }
  }

  var riskReport = { queue: [], timer: null, sentAt: {}, suppressed: false };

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

  /* ---------- 订单通知 ---------- */
  function ensureOrderNotificationPermission() {
    if (notificationPermissionAsked) return;
    notificationPermissionAsked = true;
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

  function notifyLocal(title, body, tag) {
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
        new window.Notification(String(title || '玉城'), {
          body: String(body || ''),
          tag: tag ? String(tag) : undefined
        });
        return true;
      }
    } catch (err) { /* fall through */ }
    showToast((title ? title + '：' : '') + String(body || ''));
    return false;
  }

  function rememberOrderStatus(order) {
    if (!order || order.id == null) return;
    var map = readOrderNotifyMap();
    map[String(order.id)] = String(order.status || '');
    safeStorageSet(ORDER_NOTIFY_STATUS_KEY, JSON.stringify(map));
  }

  function readOrderNotifyMap() {
    var raw = readJsonStorage(ORDER_NOTIFY_STATUS_KEY);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    var clean = {};
    for (var key in raw) {
      if (Object.prototype.hasOwnProperty.call(raw, key)) clean[String(key)] = String(raw[key] || '');
    }
    return clean;
  }

  function orderStatusNotifyText(status) {
    var labels = {
      unpaid: '订单待付款',
      awaiting_ship: '订单已进入等待商家发货',
      shipped: '商家已发货，请及时查看并确认收货',
      completed: '订单已完成',
      canceled: '订单已取消'
    };
    return labels[status] || ('订单状态已更新：' + status);
  }

  function notifyOrderStatus(order, status, isNew) {
    var no = (order && (order.orderNo || order.id)) || '';
    var title = isNew ? '新订单已创建' : '订单状态更新';
    var body = isNew
      ? ('订单 ' + no + ' 已提交，等待商家确认收款')
      : ('订单 ' + no + '：' + orderStatusNotifyText(status));
    notifyLocal(title, body, 'order-' + (order && order.id != null ? order.id : no) + '-' + (status || ''));
  }

  function processOrderNotifications(items) {
    var previous = readOrderNotifyMap();
    var hasBaseline = Object.keys(previous).length > 0;
    var next = {};
    (items || []).forEach(function (order) {
      if (!order || order.id == null) return;
      var id = String(order.id);
      var status = String(order.status || '');
      next[id] = status;
      if (!Object.prototype.hasOwnProperty.call(previous, id)) {
        if (hasBaseline) notifyOrderStatus(order, status, true);
      } else if (previous[id] !== status) {
        notifyOrderStatus(order, status, false);
      }
    });
    safeStorageSet(ORDER_NOTIFY_STATUS_KEY, JSON.stringify(next));
  }

  function scheduleOrderPoll() {
    if (!isLoggedIn() || appGuardLocked) return;
    if (orderPollTimer) window.clearTimeout(orderPollTimer);
    orderPollTimer = window.setTimeout(function () {
      orderPollTimer = null;
      if (!isLoggedIn() || appGuardLocked) return;
      var task = mallState.loading ? Promise.resolve() : loadMallOrders();
      task.then(function () {
        if (isLoggedIn() && !appGuardLocked) scheduleOrderPoll();
      }, function () {
        if (isLoggedIn() && !appGuardLocked) scheduleOrderPoll();
      });
    }, ORDER_POLL_MS);
  }

  function startOrderPolling() {
    if (!isLoggedIn()) return;
    scheduleOrderPoll();
  }

  function stopOrderPolling() {
    if (orderPollTimer) {
      window.clearTimeout(orderPollTimer);
      orderPollTimer = null;
    }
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
      publicId: '', vipUntil: '', vipActive: false, unreadMessages: 0
    };
  }

  function applyAuthProfile(res) {
    if (!res || typeof res !== 'object') return;
    if (res.username) auth.username = String(res.username);
    if (res.publicId !== undefined) auth.publicId = String(res.publicId || '');
    if (res.role) auth.role = String(res.role);
    if (res.badge) auth.badge = String(res.badge);
    if (res.badgeLabel) auth.badgeLabel = String(res.badgeLabel);
    if (auth.role === 'admin') auth.badge = 'admin';
    if (auth.role === 'merchant' && (auth.badge === 'user' || !auth.badge)) auth.badge = 'merchant';
    if (!auth.badge) auth.badge = 'user';
    if (!auth.badgeLabel) auth.badgeLabel = BADGE_LABELS[auth.badge] || BADGE_LABELS.user;
    if (res.vipUntil !== undefined) auth.vipUntil = String(res.vipUntil || '');
    if (res.vipActive !== undefined) auth.vipActive = !!res.vipActive;
    if (res.unreadMessages !== undefined) auth.unreadMessages = Number(res.unreadMessages) || 0;
    syncProtectedAccessUi(true);
  }

  function hasBookkeepingAccess() {
    if (!isLoggedIn()) return false;
    if (auth.role === 'admin') return true;
    var label = String(auth.badgeLabel || '');
    if (label.indexOf('认证打手') !== -1) return true;
    return auth.badge === 'booster' || auth.badge === 'gold' || auth.badge === 'god';
  }

  function playUnlockAnimation() {
    var box = $('#accessUnlock');
    if (!box) return;
    box.hidden = false;
    box.setAttribute('aria-hidden', 'false');
    box.classList.remove('show');
    try { void box.offsetWidth; } catch (err) { /* ignore */ }
    box.classList.add('show');
    window.setTimeout(function () {
      box.classList.remove('show');
      box.hidden = true;
      box.setAttribute('aria-hidden', 'true');
    }, 3600);
    $$('.tab-btn[data-tab="ledger"], .tab-btn[data-tab="stats"]').forEach(function (button) {
      if (!button.hidden) {
        button.classList.remove('just-unlocked');
        try { void button.offsetWidth; } catch (err) { /* ignore */ }
        button.classList.add('just-unlocked');
        window.setTimeout(function () { button.classList.remove('just-unlocked'); }, 2400);
      }
    });
  }

  function syncProtectedAccessUi(animate) {
    var allowed = hasBookkeepingAccess();
    var gained = protectedAccessGranted === false && allowed;
    protectedAccessGranted = allowed;
    $$('.tab-btn[data-tab="ledger"], .tab-btn[data-tab="stats"]').forEach(function (button) {
      button.hidden = !allowed;
    });
    var fab = $('#fabAdd');
    if (fab) fab.hidden = !allowed || ui.tab === 'mall' || ui.tab === 'community';
    if (!allowed && (ui.tab === 'ledger' || ui.tab === 'stats')) {
      ui.tab = 'mall';
      setActiveScreen('mall');
      $$('.tab-btn').forEach(function (button) {
        var active = button.getAttribute('data-tab') === 'mall';
        button.classList.toggle('active', active);
        if (active) button.setAttribute('aria-current', 'page');
        else button.removeAttribute('aria-current');
      });
      renderTab('mall');
    }
    if (gained && animate) playUnlockAnimation();
    return allowed;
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
    return days > 0 && days <= 365 ? Math.floor(days) : 0;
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
    return false;
  }

  function guestDaysLeft() {
    return 0;
  }

  function guestBlockedMessage() {
    return '该功能需要登录账号后使用。';
  }

  function guestApkDownloadUrl() {
    return PUBLIC_BASE_URL + '/downloads/jingji-dadan-' + APP_VERSION + '.apk?v=' + APP_VERSION;
  }

  function downloadGuestApk() {
    var url = guestApkDownloadUrl();
    if (window.__native && typeof window.__native.downloadApk === 'function') {
      try {
        window.__native.downloadApk(url);
        showToast('已开始下载安卓 APK');
        return;
      } catch (err) { /* 继续尝试浏览器下载 */ }
    }
    try {
      var link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', 'jingji-dadan-' + APP_VERSION + '.apk');
      link.rel = 'noopener';
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      window.setTimeout(function () {
        if (link.parentNode) link.parentNode.removeChild(link);
      }, 1000);
      showToast('已开始下载安卓 APK');
    } catch (err) {
      openExternalUrl(url);
    }
  }

  function maybePromptGuestApkDownload() {
    if (appGuardLocked || isLoggedIn() || hasNativeAppToken() || isAppleMobileWeb()) return;
    var firstUse = guestFirstUse();
    if (!firstUse || Date.now() - firstUse < GUEST_APK_PROMPT_AFTER_MS) return;
    var lastPrompt = Number(safeStorageGet(GUEST_APK_PROMPT_KEY) || 0);
    if (lastPrompt > 0 && Date.now() - lastPrompt < GUEST_APK_PROMPT_AFTER_MS) return;
    if (document.querySelector('.overlay.open')) return;
    safeStorageSet(GUEST_APK_PROMPT_KEY, String(Date.now()));
    showConfirm({
      title: '下载安卓 APK？',
      text: '你已使用游客模式超过 24 小时。是否下载玉城安卓 APK？安装后记账更方便；浏览器中的本机数据不会被删除。',
      okText: '下载 APK',
      cancelText: '稍后再说',
      onOk: downloadGuestApk
    });
  }

  function blockIfGuestExpired() {
    return false;
  }

  function guestNoticeBanner() {
    if (isLoggedIn()) return '';
    return '<div class="guest-banner"><strong>游客模式</strong>' +
      '<span>本地记账、统计和导出长期可用；云同步、社区发帖、商城预约和认证需登录。</span>' +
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
    auth.publicId = String(saved.publicId || '');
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
          token: auth.token, username: auth.username, publicId: auth.publicId,
          role: auth.role, badge: auth.badge,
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
    headers = withAppToken(headers);
    var init = { method: method, headers: headers, cache: 'no-store' };
    var bodyText = '';
    if (body !== undefined) {
      bodyText = JSON.stringify(body);
      init.body = bodyText;
    }
    applyAppSignature(method, path, bodyText, headers);
    return fetch(API_BASE + path, init).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (err) { data = null; }
        if (!res.ok) {
          var error = new Error((data && data.error) || ('请求失败（' + res.status + '）'));
          error.status = res.status;
          error.payload = data;
          error.code = (data && data.code) || '';
          if (error.code && /^app_/.test(error.code) && hasNativeAppToken()) {
            lockNativeApp('官方版本校验已失效，请重新验证后再使用。');
          }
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

  function readGuestId() {
    var cached = safeStorageGet(GUEST_ID_KEY);
    return /^\d{6,12}$/.test(cached) ? cached : '';
  }

  function storeGuestId(value) {
    if (!/^\d{6,12}$/.test(String(value || ''))) return;
    safeStorageSet(GUEST_ID_KEY, String(value));
  }

  function loadGuestIdentity(force) {
    if (previewMode) return Promise.resolve(guestIdentity.publicId);
    if (!force) {
      var cached = readGuestId();
      if (cached) {
        guestIdentity.publicId = cached;
        guestIdentity.loaded = true;
      }
    }
    if (guestIdentity.loading) return Promise.resolve(guestIdentity.publicId);
    if (typeof window.fetch !== 'function') return Promise.resolve(guestIdentity.publicId);
    guestIdentity.loading = true;
    return apiRequest('POST', '/api/guest/id', { clientId: getDeviceId() }).then(function (res) {
      guestIdentity.loading = false;
      guestIdentity.loaded = true;
      var value = String((res && (res.publicId || res.guestId)) || '');
      if (/^\d{6,12}$/.test(value)) {
        guestIdentity.publicId = value;
        storeGuestId(value);
        if (ui.tab === 'me' && !hasOpenOverlay()) renderMe();
      }
      return guestIdentity.publicId;
    }).catch(function () {
      guestIdentity.loading = false;
      return guestIdentity.publicId;
    });
  }

  function cleanRiskText(value, maxLen) {
    var text = String(value == null ? '' : value)
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ')
      .replace(/(Bearer\s+)[A-Za-z0-9._~+\/-]+/gi, '$1***')
      .replace(/\b(password|passwd|pwd|token|authorization|secret)\b\s*[:=]\s*\S+/gi, '$1=***')
      .replace(/\s+/g, ' ').trim();
    var limit = maxLen || 300;
    return text.length > limit ? text.slice(0, limit) : text;
  }

  function riskPageName() {
    try { return cleanRiskText(String(window.location.pathname || '/') + String(window.location.search || ''), 160); }
    catch (err) { return '/'; }
  }

  function enqueueRiskEvent(kind, message, detail) {
    if (riskReport.suppressed) return;
    var msg = cleanRiskText(message || '', 300);
    if (!msg) return;
    var key = String(kind || 'error') + '|' + msg;
    var now = Date.now();
    if (riskReport.sentAt[key] && now - riskReport.sentAt[key] < 30000) return;
    if (Object.keys(riskReport.sentAt).length > 80) riskReport.sentAt = {};
    riskReport.sentAt[key] = now;
    riskReport.queue.push({
      kind: cleanRiskText(kind || 'error', 40),
      message: msg,
      detail: cleanRiskText(detail || '', 800),
      page: riskPageName(),
      appVersion: APP_VERSION
    });
    if (riskReport.queue.length > 12) riskReport.queue = riskReport.queue.slice(-12);
    if (riskReport.timer) window.clearTimeout(riskReport.timer);
    riskReport.timer = window.setTimeout(flushRiskEvents, 900);
  }

  function flushRiskEvents() {
    riskReport.timer = null;
    if (!riskReport.queue.length || navigator.onLine === false) return;
    var batch = riskReport.queue.splice(0, 5);
    if (!batch.length) return;
    var body = {
      clientId: getDeviceId(),
      appVersion: APP_VERSION,
      events: batch
    };
    var bodyText = JSON.stringify(body);
    var headers = { 'Content-Type': 'application/json', 'Accept': 'application/json' };
    if (auth.token) headers['Authorization'] = 'Bearer ' + auth.token;
    headers = withAppToken(headers);
    applyAppSignature('POST', '/api/risk/events', bodyText, headers);
    try {
      fetch(API_BASE + '/api/risk/events', {
        method: 'POST', headers: headers, body: bodyText, cache: 'no-store', keepalive: true
      }).catch(function () {});
    } catch (err) {
      riskReport.suppressed = true;
      window.setTimeout(function () { riskReport.suppressed = false; }, 60000);
    }
  }

  function installRiskReporters() {
    window.addEventListener('error', function (event) {
      if (!event || (event.target && event.target !== window)) return;
      var message = event.message || '页面脚本异常';
      if (/ResizeObserver loop|Script error\.?/i.test(message)) return;
      enqueueRiskEvent('window_error', message,
        (event.filename || '') + ':' + (event.lineno || 0) + ':' + (event.colno || 0) +
        (event.error && event.error.stack ? ' ' + event.error.stack : ''));
    });
    window.addEventListener('unhandledrejection', function (event) {
      var reason = event && event.reason;
      if (reason && (reason.offline || reason.name === 'AbortError')) return;
      var message = reason && (reason.message || reason.toString) ? (reason.message || String(reason)) : '未处理的异步异常';
      if (/无法连接|Failed to fetch|NetworkError|请求失败（/i.test(message)) return;
      enqueueRiskEvent('unhandled_rejection', message, reason && reason.stack ? reason.stack : '');
    });
  }

  function apiFetchBlob(path) {
    var headers = { 'Accept': 'image/*' };
    if (auth.token) headers['Authorization'] = 'Bearer ' + auth.token;
    headers = withAppToken(headers);
    applyAppSignature('GET', path, '', headers);
    return fetch(API_BASE + path, { method: 'GET', headers: headers, cache: 'no-store' }).then(function (res) {
      if (res.ok) return res.blob();
      return res.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (err) { data = null; }
        var error = new Error((data && data.error) || ('请求失败（' + res.status + '）'));
        error.status = res.status;
        error.code = (data && data.code) || '';
        if (error.code && /^app_/.test(error.code) && hasNativeAppToken()) {
          lockNativeApp('官方版本校验已失效，请重新验证后再使用。');
        }
        throw error;
      });
    }, function () {
      var offlineError = new Error('无法连接服务器');
      offlineError.offline = true;
      throw offlineError;
    });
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
    var pushHeaders = withAppToken({
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'Authorization': 'Bearer ' + token
    });
    applyAppSignature('PUT', '/api/data', payload, pushHeaders);
    return fetch(API_BASE + '/api/data', {
      method: 'PUT',
      headers: pushHeaders,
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
    stopOrderPolling();
    stopUsageTracking();
  }

  function accumulateUsage() {
    if (!isLoggedIn()) return;
    var now = Date.now();
    if (document.hidden) {
      usageTracker.lastTick = now;
      return;
    }
    if (!usageTracker.lastTick) {
      usageTracker.lastTick = now;
      return;
    }
    var seconds = Math.floor((now - usageTracker.lastTick) / 1000);
    usageTracker.lastTick = now;
    if (seconds > 0) {
      usageTracker.pending = Math.min(300, usageTracker.pending + Math.min(seconds, 60));
    }
  }

  function flushUsage() {
    if (!isLoggedIn() || usageTracker.flushing) return Promise.resolve();
    accumulateUsage();
    var seconds = Math.min(300, Math.floor(usageTracker.pending));
    if (seconds < 1) return Promise.resolve();
    usageTracker.pending -= seconds;
    usageTracker.lastFlushAt = Date.now();
    usageTracker.flushing = true;
    return apiRequest('POST', '/api/usage/heartbeat', { seconds: seconds }).catch(function (err) {
      if (!err || err.status !== 401) {
        usageTracker.pending = Math.min(300, usageTracker.pending + seconds);
      }
    }).then(function () {
      usageTracker.flushing = false;
    });
  }

  function stopUsageTracking() {
    if (usageTracker.timer) {
      window.clearInterval(usageTracker.timer);
      usageTracker.timer = null;
    }
    usageTracker.lastTick = 0;
    usageTracker.pending = 0;
    usageTracker.lastFlushAt = 0;
    usageTracker.flushing = false;
  }

  function startUsageTracking() {
    if (!isLoggedIn()) return;
    if (!usageTracker.lastTick) usageTracker.lastTick = Date.now();
    if (!usageTracker.lastFlushAt) usageTracker.lastFlushAt = Date.now();
    if (usageTracker.timer) return;
    usageTracker.timer = window.setInterval(function () {
      if (!isLoggedIn()) { stopUsageTracking(); return; }
      accumulateUsage();
      if (Date.now() - usageTracker.lastFlushAt >= 30000) flushUsage();
    }, 10000);
  }

  function sessionExpired() {
    var hadToken = !!auth.token;
    auth = authDefaults();
    storeAuth();
    syncProtectedAccessUi(false);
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
    if (appGuardLocked) return Promise.resolve();
    if (!isLoggedIn()) return Promise.resolve();
    if (!manual && (document.hidden || document.visibilityState === 'hidden')) return Promise.resolve();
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
    if (!isLoggedIn() || appGuardLocked) return;
    if (sync.pollTimer) window.clearTimeout(sync.pollTimer);
    sync.pollTimer = window.setTimeout(function () {
      sync.pollTimer = null;
      if (!isLoggedIn()) return;
      if (document.hidden || document.visibilityState === 'hidden') return;
      if (hasOpenOverlay()) {
        schedulePoll(30000);
        return;
      }
      if (sync.pushing || sync.pushTimer) {
        schedulePoll(1500);
        return;
      }
      pollOnce(false).then(function () {
        if (isLoggedIn() && !appGuardLocked) schedulePoll(SYNC_POLL_MS);
      });
    }, delay);
  }

  function startAccountPolling() {
    if (!isLoggedIn()) return;
    schedulePoll(0);
    startOrderPolling();
    startUsageTracking();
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
                var cancelHeaders = withAppToken({ 'Authorization': 'Bearer ' + token, 'Accept': 'application/json' });
                applyAppSignature('POST', '/api/logout', '', cancelHeaders);
                fetch(API_BASE + '/api/logout', {
                  method: 'POST',
                  headers: cancelHeaders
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
      if (isLoggedIn() && mallState.pendingOrderId) {
        switchTab('mall');
        if (!mallState.catalogLoaded) loadMallCatalog();
        consumePendingMallOrder();
      }
    });
  }

  function logoutAccount() {
    if (!isLoggedIn()) return;
    var token = auth.token;
    stopAccountSync();
    auth = authDefaults();
    storeAuth();
    syncProtectedAccessUi(false);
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
    var logoutHeaders = withAppToken({ 'Authorization': 'Bearer ' + token, 'Accept': 'application/json' });
    applyAppSignature('POST', '/api/logout', '', logoutHeaders);
    fetch(API_BASE + '/api/logout', {
      method: 'POST',
      headers: logoutHeaders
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
        '<div class="acct-id-line">' + (previewMode
          ? '<strong>预览模式 · 不生成游客ID</strong><span>管理端预览不会创建新的游客身份</span>'
          : '游客ID：<strong>' + esc(guestIdentity.publicId || readGuestId() || '生成中…') + '</strong><span>登录或咨询客服时会用到，本机保持不变</span>') + '</div>' +
        '<p class="acct-lead">登录后，每次记账都会自动上传到服务器；换一台设备登录同一个账号就能接着记。新账号赠 7 天 VIP，当前设备最多可注册 ' + esc(meta.deviceRegistrationLimit) + ' 个账号。</p>' +
        '<label class="acct-label" for="acctUser">用户名</label>' +
        '<input class="field-input acct-input" id="acctUser" type="text" maxlength="24" autocomplete="username" autocapitalize="off" spellcheck="false" placeholder="3–24 位中文、字母、数字或下划线">' +
        '<label class="acct-label" for="acctPass">密码（注册时设置，登录时使用）</label>' +
        '<input class="field-input acct-input" id="acctPass" type="password" maxlength="128" autocomplete="current-password" placeholder="至少 6 位">' +
        '<label class="acct-label" for="acctEmail">邮箱（注册必填）</label>' +
        '<input class="field-input acct-input" id="acctEmail" type="email" maxlength="120" autocomplete="email" autocapitalize="off" spellcheck="false" placeholder="例如 123456@qq.com" value="' + esc(regEmail) + '">' +
        '<label class="acct-label" for="acctWechat">微信号（选填，找回密码用）</label>' +
        '<input class="field-input acct-input" id="acctWechat" type="text" maxlength="64" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="个人主页里绑定的微信号" value="' + esc(regWechat) + '">' +
        '<p class="acct-field-hint">注册新账号时设置密码并填写邮箱，点击「注册新账号」；之后用「用户名 + 密码」登录即可，登录时邮箱和微信号可以留空。绑定微信号后，还可用「微信号 + 任意渠道邮箱」找回密码。</p>' +
        '<p class="acct-error" id="acctError" hidden></p>' +
        '<div class="acct-actions">' +
          '<button class="primary-btn acct-btn" type="button" data-action="account-login">密码登录</button>' +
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
        '<div class="acct-id-line">用户ID：<strong>' + esc(auth.publicId || '加载中…') + '</strong>' +
        '<span>随机数字 ID，可用于登录和客服核对</span></div>' +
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
          '<p class="field-hint">可添加最多 ' + L.MAX_EMAILS + ' 个绑定在「玉城」的邮箱。任意一个都能配合微信号找回密码。</p>' +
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
    var cancel = $('#confirmCancel');
    if (cancel) cancel.textContent = options.cancelText || '取消';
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
    if (isAppleMobileWeb()) {
      updateState.checking = false;
      updateState.checked = true;
      updateState.error = '';
      updateState.latest = null;
      updateState.hasUpdate = false;
      updateState.noAsset = false;
      updateState.downloaded = false;
      if (manual) showToast('iPhone / iPad 使用网页版，无需下载安卓安装包');
      if (ui.tab === 'me') renderMe();
      return;
    }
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
    if (isAppleMobileWeb()) return 'iPhone / iPad 使用网页版，无需安装 APK';
    if (updateState.checking) return '正在检查…';
    if (updateState.error) return updateState.error;
    if (!updateState.checked) return '从正式服获取最新版本';
    if (updateState.hasUpdate) return '发现新版本 v' + updateState.latest.version;
    if (updateState.noAsset) return '已发布 v' + updateState.latest.version + '，但暂未找到 APK';
    return '已是最新版本 v' + APP_VERSION;
  }

  function updateResultHtml() {
    if (isAppleMobileWeb()) {
      return '<div class="update-info">iPhone / iPad 使用网页版，不需要下载安卓 APK。' +
        '用 Safari 打开后点底部「分享」→「添加到主屏幕」，即可像 App 一样从主屏幕打开；' +
        '账本、账号同步和商城都照常使用。</div>';
    }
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
      if (res.guestUnlimited !== undefined) meta.guestUnlimited = !!res.guestUnlimited;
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
      html += '<p class="hint-text">消息通知和福利只在本 App 内展示，不发送 QQ、163 邮件或短信。</p>';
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

  function captureVerificationInputs() {
    var badge = $('#verifyBadge');
    var score = $('#verifyScore');
    var note = $('#verifyNote');
    var contact = $('#verifyContact');
    if (badge) verificationState.draftBadge = badge.value || 'booster';
    if (score) verificationState.draftScore = score.value;
    if (note) verificationState.draftNote = note.value;
    if (contact) verificationState.draftContact = contact.value;
  }

  function compressProofImage(file) {
    return new Promise(function (resolve, reject) {
      if (!file) { reject(new Error('请选择证明图片')); return; }
      if (!/^image\//.test(String(file.type || ''))) {
        reject(new Error('证明图片只支持 JPG 或 PNG'));
        return;
      }
      if (file.size > 12 * 1024 * 1024) {
        reject(new Error('证明图片不能超过 12MB'));
        return;
      }
      var reader = new window.FileReader();
      reader.onerror = function () { reject(new Error('读取证明图片失败')); };
      reader.onload = function () {
        var image = new window.Image();
        image.onerror = function () { reject(new Error('证明图片无法解析')); };
        image.onload = function () {
          try {
            var maxSide = 900;
            var scale = Math.min(1, maxSide / Math.max(image.width || 1, image.height || 1));
            var canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round((image.width || 1) * scale));
            canvas.height = Math.max(1, Math.round((image.height || 1) * scale));
            var ctx = canvas.getContext('2d');
            if (!ctx) throw new Error('当前设备无法处理图片');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
            var data = canvas.toDataURL('image/jpeg', 0.72);
            if (data.length > 1000000) data = canvas.toDataURL('image/jpeg', 0.5);
            if (data.length > 1000000) data = canvas.toDataURL('image/jpeg', 0.35);
            if (data.length > 1300000) {
              reject(new Error('图片压缩后仍然太大，请换一张更小的图片'));
              return;
            }
            resolve(data);
          } catch (err) {
            reject(err);
          }
        };
        image.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  function handleVerificationProof(input) {
    var file = input.files && input.files[0];
    if (!file) return;
    captureVerificationInputs();
    verificationState.error = '';
    verificationState.proofBusy = true;
    verificationState.proofImage = '';
    verificationState.proofName = file.name || '证明图片';
    renderVerificationOverlay();
    compressProofImage(file).then(function (data) {
      verificationState.proofImage = data;
      verificationState.proofBusy = false;
      if (isOpen('verification')) renderVerificationOverlay();
      showToast('证明图片已处理，可以提交');
    }).catch(function (err) {
      verificationState.proofBusy = false;
      verificationState.proofName = '';
      verificationState.error = err && err.message ? err.message : '处理证明图片失败';
      if (isOpen('verification')) renderVerificationOverlay();
    });
  }

  function removeVerificationProof() {
    captureVerificationInputs();
    verificationState.proofImage = '';
    verificationState.proofName = '';
    verificationState.error = '';
    if (isOpen('verification')) renderVerificationOverlay();
  }

  function renderVerificationOverlay() {
    if (!isOpen('verification')) return;
    captureVerificationInputs();
    var body = $('#verificationBody');
    if (!body) return;
    var thresholds = verificationState.thresholds || {};
    var current = verificationState.badge || auth.badge || 'user';
    var plans = [
      { key: 'booster', name: '打手', score: thresholds.booster || 1200 },
      { key: 'gold', name: '黄金打手', score: thresholds.gold || 1800 },
      { key: 'god', name: '战神打手', score: thresholds.god || 2100 }
    ];
    var html = '<div class="notice-inline warn verify-rule"><strong>认证与接单提示</strong><br>' +
      '认证成功后需要参加考核，考核费 5.88 元/次；接单需每单缴纳押金，拒绝缴纳押金的只能接底层单。</div>' +
      '<div class="card verify-hero"><strong>当前认证</strong>' +
      '<div class="verify-current">' + badgeHtml(current, auth.badgeLabel || badgeLabelOf(current)) + '</div>' +
      '<p class="field-hint">' + esc(vipText()) + '。认证由管理员人工审核，请如实填写巅峰赛最高分。</p></div>' +
      '<div class="verify-plans">' + plans.map(function (plan) {
        return '<div class="verify-plan"><strong>' + esc(plan.name) + '</strong>' +
          '<span>巅峰赛 ≥ ' + esc(plan.score) + ' 分</span></div>';
      }).join('') + '</div>' +
      '<div class="card verify-form">' +
        '<label class="field-block"><span class="field-label">申请等级</span>' +
        '<select class="field-input" id="verifyBadge">' +
          plans.map(function (plan) {
            return '<option value="' + esc(plan.key) + '"' +
              (verificationState.draftBadge === plan.key ? ' selected' : '') + '>' +
              esc(plan.name) + '</option>';
          }).join('') +
          '<option value="admin"' + (verificationState.draftBadge === 'admin' ? ' selected' : '') +
          '>管理员（仅限管理员邀请/授权）</option>' +
        '</select></label>' +
        '<label class="field-block"><span class="field-label">巅峰赛最高分</span>' +
        '<input class="field-input" id="verifyScore" type="number" min="0" max="10000" inputmode="numeric" placeholder="例如 1800" value="' +
          esc(verificationState.draftScore) + '"></label>' +
        '<label class="field-block"><span class="field-label">申请说明（选填；申请管理员必填）</span>' +
        '<textarea class="field-input" id="verifyNote" rows="3" maxlength="500" placeholder="自己的擅长位置、接单经验或申请理由">' +
          esc(verificationState.draftNote) + '</textarea></label>' +
        '<label class="field-block"><span class="field-label">联系方式（选填，至少与证明图片填写一项）</span>' +
        '<input class="field-input" id="verifyContact" type="text" maxlength="120" placeholder="微信号、邮箱或手机号" value="' +
          esc(verificationState.draftContact) + '"></label>' +
        '<label class="field-block"><span class="field-label">证明图片（选填，JPG / PNG，最大 1MB）</span>' +
        '<input class="field-input" id="verifyProof" type="file" accept="image/jpeg,image/png">' +
        '<span class="field-hint">请上传巅峰分数、战绩等证明截图；系统会压缩到约 900px 后保存。</span></label>' +
        (verificationState.proofBusy
          ? '<div class="verify-proof-status">正在处理证明图片…</div>'
          : '') +
        (verificationState.proofImage
          ? '<div class="verify-proof-preview"><img src="' + esc(verificationState.proofImage) +
            '" alt="证明图片预览"><div class="verify-proof-actions"><span>' +
            esc(verificationState.proofName || '证明图片') +
            '</span><button class="text-btn danger" type="button" data-action="remove-verification-proof">移除</button></div></div>'
          : '') +
        '<div class="form-error" id="verifyError" role="alert"' + (verificationState.error ? '' : ' hidden') + '>' + esc(verificationState.error) + '</div>' +
        '<button class="primary-btn" type="button" data-action="submit-verification"' +
        (verificationState.applying || verificationState.proofBusy ? ' disabled' : '') + '>' +
        (verificationState.applying ? '正在提交…' : (verificationState.proofBusy ? '正在处理证明图片…' : '提交认证申请')) + '</button>' +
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
          (item.contact ? '<p class="field-hint">联系方式：' + esc(item.contact) + '</p>' : '') +
          (item.hasProof ? '<p class="field-hint">已上传证明图片</p>' : '') +
          (item.adminNote ? '<div class="feedback-reply"><strong>管理员说明</strong><p>' + esc(item.adminNote) + '</p></div>' : '') +
          '</div>';
      }).join('');
    }
    html += '</div>';
    body.innerHTML = html;
  }

  function submitVerification() {
    if (verificationState.applying) return;
    captureVerificationInputs();
    var badge = verificationState.draftBadge || 'booster';
    var score = Number(verificationState.draftScore || 0);
    var note = String(verificationState.draftNote || '').trim();
    var contact = String(verificationState.draftContact || '').trim();
    var proofImage = String(verificationState.proofImage || '');
    verificationState.error = '';
    if (!isFinite(score) || score < 0 || score > 10000) {
      verificationState.error = '请填写正确的巅峰赛分数';
      setError($('#verifyError'), verificationState.error);
      return;
    }
    if (!contact && !proofImage) {
      verificationState.error = '请留下证明图片或联系方式，方便管理员核实';
      setError($('#verifyError'), verificationState.error);
      return;
    }
    verificationState.applying = true;
    renderVerificationOverlay();
    apiRequest('POST', '/api/verification', {
      badge: badge,
      peakScore: Math.round(score),
      note: note,
      contact: contact,
      proofImage: proofImage
    }).then(function () {
      verificationState.notice = '认证申请已提交，等待管理员审核。审核结果会出现在消息通知里。';
      verificationState.error = '';
      verificationState.proofImage = '';
      verificationState.proofName = '';
      verificationState.draftNote = '';
      verificationState.draftContact = '';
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

  function mallServiceInfo() {
    return mallState.service || { status: 'open', label: '正常营业', note: '', acceptOrders: true };
  }

  function mallProductById(id) {
    var target = String(id || '');
    for (var i = 0; i < mallState.catalog.length; i += 1) {
      if (String(mallState.catalog[i].id) === target) return mallState.catalog[i];
    }
    for (var s = 0; s < mallState.stores.length; s += 1) {
      var products = mallState.stores[s].products || [];
      for (var p = 0; p < products.length; p += 1) {
        if (String(products[p].id) === target) return products[p];
      }
    }
    return null;
  }

  function mallStatusLabel(status) {
    return ({
      unpaid: '未付款', awaiting_ship: '等待商家发货', shipped: '发货成功',
      completed: '已完成', canceled: '已取消', pending: '未付款', paid: '等待商家发货',
      processing: '等待商家发货', handled: '已完成'
    })[status] || status || '未付款';
  }

  function mallStoreById(id) {
    var target = String(id || '');
    for (var i = 0; i < mallState.stores.length; i += 1) {
      if (String(mallState.stores[i].id) === target) return mallState.stores[i];
    }
    return null;
  }

  function mallStoreGradeLabel(store) {
    return (store && (store.gradeLabel || ({ official: '官方自营', recommended: '高评推荐', new: '新店初到' })[store.grade])) || '商家店铺';
  }

  function mallStoreGradeClass(store) {
    return 'mall-grade ' + String((store && store.grade) || 'new');
  }

  function mallStarsHtml(rating, compact) {
    var value = Math.max(0, Math.min(5, Math.round(Number(rating) || 0)));
    var stars = '';
    for (var i = 1; i <= 5; i += 1) stars += i <= value ? '★' : '☆';
    return '<span class="mall-rating-stars' + (compact ? ' compact' : '') + '" aria-label="' +
      value + ' 星">' + stars + '</span>';
  }

  function mallProductCardHtml(product, paused) {
    var image = product.imagePath
      ? '<img src="' + esc(publicAssetUrl(product.imagePath)) + '" alt="' + esc(product.name) + '" loading="lazy">'
      : '<span class="mall-product-placeholder">玉</span>';
    var stockTracked = !!product.trackStock;
    var stockLeft = Math.max(0, Number(product.stock) || 0);
    var soldOut = stockTracked && stockLeft <= 0;
    var stockTag = stockTracked
      ? '<span class="mall-stock-tag' + (soldOut ? ' out' : '') + '">' +
        (soldOut ? '已售罄' : '库存 ' + stockLeft) + '</span>'
      : '';
    var originalPrice = Math.max(0, Number(product.originalPriceCents) || 0);
    var originalPriceHtml = originalPrice > Number(product.priceCents || 0)
      ? '<span class="mall-price-original">原价 ' + L.money(originalPrice) + '</span>'
      : '';
    var reviewCount = Math.max(0, Number(product.reviewCount) || 0);
    var reviewHtml = reviewCount > 0
      ? '<div class="mall-product-rating">' + mallStarsHtml(product.reviewAvg, true) +
        '<span>' + esc(Number(product.reviewAvg || 0).toFixed(1)) + ' 分 · ' + esc(reviewCount) + ' 条评价</span></div>'
      : '';
    return '<article class="mall-product-card card" data-action="mall-product-view" data-id="' + esc(product.id) + '">' +
      '<div class="mall-product-media">' + image + (stockTag ? '<span class="mall-product-stock">' + stockTag + '</span>' : '') + '</div>' +
      '<div class="mall-product-main">' +
        '<h3 class="mall-product-name">' + esc(product.name) + '</h3>' +
        reviewHtml +
        (product.description ? '<p class="mall-product-desc">' + esc(product.description) + '</p>' : '') +
        '<div class="mall-product-price-row">' +
          originalPriceHtml +
          '<span class="mall-price">' + L.money(product.priceCents) + '<small>/' + esc(product.unit || '件') + '</small></span>' +
        '</div>' +
        '<div class="mall-product-actions">' +
          '<button class="ghost-btn small-btn" type="button" data-action="mall-product-view" data-id="' + esc(product.id) + '">查看详情</button>' +
          '<button class="primary-btn small-primary" type="button" data-action="mall-order" data-id="' + esc(product.id) + '"' +
            (paused || soldOut ? ' disabled' : '') + '>' + (paused ? '暂停接单' : (soldOut ? '已售罄' : '立即下单')) + '</button>' +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function renderMallStoreList(stores) {
    var html = '';
    (stores || mallState.stores).forEach(function (store) {
      var products = store.products || [];
      var cats = (store.categories || []).slice(0, 4).map(function (c) { return esc(c.name) + ' ' + esc(c.count); }).join(' · ');
      html += '<button class="card mall-store-card" type="button" data-action="mall-store-open" data-store-id="' + esc(store.id) + '">' +
        '<span class="mall-store-avatar" aria-hidden="true">店</span>' +
        '<span class="mall-store-info">' +
          '<span class="mall-store-top"><strong>' + esc(store.name) + '</strong>' +
            '<span class="' + esc(mallStoreGradeClass(store)) + '">' + esc(mallStoreGradeLabel(store)) + '</span></span>' +
          '<span class="mall-store-meta"><span>' + esc(store.productCount || products.length) + ' 件商品</span>' +
            (cats ? '<span>' + cats + '</span>' : '') + '</span>' +
          (store.description ? '<span class="mall-store-desc">' + esc(store.description) + '</span>' : '') +
        '</span>' +
        '<span class="mall-store-enter">进店 ›</span>' +
      '</button>';
    });
    return html;
  }

  function renderMallStoreDetail(store) {
    var paused = mallServiceInfo().acceptOrders === false || mallServiceInfo().status === 'paused';
    var keyword = String(mallState.search || '').trim().toLowerCase();
    var categories = store.categories || [];
    var activeCat = mallState.activeCategory || '';
    if (activeCat && !categories.some(function (c) { return c.name === activeCat; })) activeCat = '';
    var products = (store.products || []).filter(function (p) {
      var matchCat = !activeCat || String(p.category || '').trim() === activeCat;
      var matchKeyword = !keyword ||
        String(p.name || '').toLowerCase().indexOf(keyword) >= 0 ||
        String(p.description || '').toLowerCase().indexOf(keyword) >= 0;
      return matchCat && matchKeyword;
    });
    var catsHtml = '<button class="mall-cat-item' + (activeCat === '' ? ' active' : '') + '" type="button" data-action="mall-category" data-category="">' +
      '<span>全部</span><small>' + (store.products || []).length + '</small></button>';
    categories.forEach(function (cat) {
      catsHtml += '<button class="mall-cat-item' + (activeCat === cat.name ? ' active' : '') + '" type="button" data-action="mall-category" data-category="' + esc(cat.name) + '">' +
        '<span>' + esc(cat.name) + '</span><small>' + esc(cat.count) + '</small></button>';
    });
    var html = '<div class="mall-store-detail">' +
      '<button class="mall-back-btn" type="button" data-action="mall-store-back">‹ 返回商城</button>' +
      '<section class="mall-store-head">' +
        '<span class="mall-store-avatar" aria-hidden="true">店</span>' +
        '<div class="mall-store-head-main">' +
        '<div class="mall-store-top"><h2>' + esc(store.name) + '</h2>' +
        '<span class="' + esc(mallStoreGradeClass(store)) + '">' + esc(mallStoreGradeLabel(store)) + '</span></div>' +
        (store.description ? '<p>' + esc(store.description) + '</p>' : '') +
        '</div>' +
        '<button class="ghost-btn small-btn" type="button" data-action="mall-contact-store" data-store-id="' + esc(store.id) + '" data-store-name="' + esc(store.name) + '">联系商家客服</button>' +
      '</section>' +
      '<div class="mall-store-browse">' +
        '<aside class="mall-category-bar">' + catsHtml + '</aside>' +
        '<div class="mall-store-products">' +
          (products.length
            ? products.map(function (product) { return mallProductCardHtml(product, paused); }).join('')
            : '<div class="mall-state-card"><div class="mini-empty">该分类暂时没有商品。</div></div>') +
        '</div>' +
      '</div>' +
    '</div>';
    return html;
  }

  function mallOrderProgressHtml(order) {
    var step = Number(order.progressStep) || ({ unpaid: 1, awaiting_ship: 2, shipped: 3, completed: 4 })[order.status] || 1;
    var labels = ['未付款', '等待商家发货', '发货成功', '已完成'];
    if (order.status === 'canceled') return '<div class="mall-progress-canceled">订单已取消</div>';
    return '<div class="mall-progress">' + labels.map(function (label, index) {
      var n = index + 1;
      var cls = n < step ? 'done' : (n === step ? 'current' : 'todo');
      return '<span class="mall-progress-step ' + cls + '"><i>' + n + '</i><b>' + label + '</b></span>';
    }).join('') + '</div>';
  }

  function mallDisputeForOrder(orderId) {
    var target = String(orderId || '');
    for (var i = 0; i < mallState.disputes.length; i += 1) {
      var d = mallState.disputes[i];
      if (d && d.order && String(d.order.id) === target) return d;
    }
    return null;
  }

  function mallOrderHtml(order) {
    var status = order.status || 'unpaid';
    var canPay = status === 'unpaid';
    var canReceive = status === 'shipped';
    var canDispute = status !== 'canceled';
    var canCancel = status === 'unpaid' || status === 'awaiting_ship';
    var dispute = mallDisputeForOrder(order.id);
    var openDispute = dispute && dispute.status === 'open';
    var busy = String(mallState.orderActionBusy || '') === String(order.id);
    var storeName = order.storeName || '';
    var storeId = order.storeId || 0;
    var orderUrlBtn = order.orderUrl
      ? '<button class="ghost-btn small-btn" type="button" data-action="mall-copy-url" data-url="' + esc(order.orderUrl) + '">复制官方链接</button>'
      : '';
    var payUrlBtn = order.payUrl
      ? '<button class="ghost-btn small-btn" type="button" data-action="mall-copy-url" data-url="' + esc(order.payUrl) + '">复制付款链接</button>'
      : '';
    var actions = '';
    if (canPay) {
      actions += order.paymentSubmittedAt
        ? '<span class="mall-pay-submitted">已提交付款，等待商家确认</span>'
        : '<button class="primary-btn small-primary" type="button" data-action="mall-payment-submitted" data-order-id="' + esc(order.id) + '"' + (busy ? ' disabled' : '') + '>' + (busy ? '提交中…' : '我已付款') + '</button>';
      actions += orderUrlBtn + payUrlBtn;
    }
    if (canReceive) {
      actions += '<button class="primary-btn small-primary" type="button" data-action="mall-order-receive" data-order-id="' + esc(order.id) + '"' + (busy ? ' disabled' : '') + '>' + (busy ? '处理中…' : '确认收货') + '</button>';
    }
    if (canCancel && !openDispute) {
      actions += '<button class="ghost-btn small-btn danger-text" type="button" data-action="mall-cancel-open" data-order-id="' + esc(order.id) + '">取消订单</button>';
    }
    if (canDispute && !openDispute) {
      actions += '<button class="ghost-btn small-btn" type="button" data-action="mall-dispute-open" data-order-id="' + esc(order.id) + '" data-product="' + esc(order.product || '') + '">申请客服介入</button>';
    }
    if (status === 'completed' && !order.review) {
      actions += '<button class="primary-btn small-primary" type="button" data-action="mall-review-open" data-order-id="' + esc(order.id) + '" data-product="' + esc(order.product || '') + '">评价订单</button>';
    }
    if (dispute) {
      actions += '<button class="ghost-btn small-btn" type="button" data-action="mall-dispute-view" data-dispute-id="' + esc(dispute.id) + '">' +
        (openDispute ? '查看争议进度' : '查看处理结果') + '</button>';
    }
    if (storeId) {
      actions += '<button class="ghost-btn small-btn" type="button" data-action="mall-contact-store" data-store-id="' + esc(storeId) + '" data-store-name="' + esc(storeName) + '">联系商家客服</button>';
    }
    var timeParts = [];
    if (order.createdAt) timeParts.push('下单 ' + shortDateTime(order.createdAt));
    if (order.paymentSubmittedAt) timeParts.push('已提交付款 ' + shortDateTime(order.paymentSubmittedAt));
    if (order.paidAt) timeParts.push('商家确认 ' + shortDateTime(order.paidAt));
    if (order.shippedAt) timeParts.push('发货 ' + shortDateTime(order.shippedAt));
    if (order.autoCompleteAt && status === 'shipped') timeParts.push('预计自动收货 ' + shortDateTime(order.autoCompleteAt));
    if (order.completedAt) timeParts.push('完成 ' + shortDateTime(order.completedAt));
    if (order.canceledAt) timeParts.push('取消 ' + shortDateTime(order.canceledAt));
    var reviewHtml = '';
    if (order.review) {
      reviewHtml = '<div class="mall-order-review">' +
        '<div class="mall-order-review-head"><strong>' + mallStarsHtml(order.review.rating) + '</strong>' +
          '<span>' + esc(order.review.createdAt ? shortDateTime(order.review.createdAt) : '已评价') + '</span></div>' +
        (order.review.content ? '<p>' + esc(order.review.content) + '</p>' : '') +
      '</div>';
    }
    return '<div class="mall-order-row">' +
      '<div class="mall-order-main">' +
        '<div class="mall-order-top"><strong>' + esc(order.product) + '</strong>' +
          '<span class="mall-order-status ' + esc(status) + '">' + esc(order.statusLabel || mallStatusLabel(status)) + '</span></div>' +
        (storeName ? '<span class="mall-order-store">店铺：' + esc(storeName) + '</span>' : '') +
        mallOrderProgressHtml(order) +
        '<span>订单号 ' + esc(order.orderNo || '—') + '</span>' +
        '<span>' + esc(order.quantity) + ' × ' + L.money(order.priceCents || 0) + ' · 合计 ' + L.money(order.totalCents || 0) + '</span>' +
        '<span class="mall-order-contact">联系：' + esc(order.contact || '—') + '</span>' +
        (order.note ? '<span class="mall-order-contact">备注：' + esc(order.note) + '</span>' : '') +
        (status === 'canceled' && order.cancelReason
          ? '<span class="mall-order-contact mall-order-cancel-reason">取消原因：' + esc(order.cancelReason) + '</span>'
          : '') +
        (order.adminNote ? '<span class="mall-order-admin-note">商家备注：' + esc(order.adminNote) + '</span>' : '') +
        (order.trackingInfo ? '<span class="mall-order-contact">发货信息：' + esc(order.trackingInfo) + '</span>' : '') +
        (status === 'shipped' ? '<span class="mall-order-contact">发货后 48 小时自动收货' + (order.autoCompleteAt ? '（' + esc(shortDateTime(order.autoCompleteAt)) + '）' : '') + '</span>' : '') +
        (timeParts.length ? '<span class="mall-order-time">' + esc(timeParts.join(' · ')) + '</span>' : '') +
        (dispute ? '<span class="mall-dispute-tag ' + esc(dispute.status || 'open') + '">客服介入：' +
          esc(dispute.status === 'open' ? '处理中（' + (dispute.slaLabel || '1-3 个工作日') + '）' : '已处理') + '</span>' : '') +
        reviewHtml +
        (actions ? '<div class="mall-order-actions">' + actions + '</div>' : '') +
      '</div>' +
    '</div>';
  }

  function renderMall() {
    var logged = isLoggedIn();
    var service = mallServiceInfo();
    var paused = service.acceptOrders === false || service.status === 'paused';
    var keyword = String(mallState.search || '').trim().toLowerCase();
    var visibleProducts = mallState.catalog.filter(function (product) {
      if (!keyword) return true;
      return String(product.name || '').toLowerCase().indexOf(keyword) >= 0 ||
        String(product.description || '').toLowerCase().indexOf(keyword) >= 0 ||
        String(product.category || '').toLowerCase().indexOf(keyword) >= 0 ||
        String(product.storeName || '').toLowerCase().indexOf(keyword) >= 0;
    });
    var visibleStores = mallState.stores.filter(function (store) {
      if (!keyword) return true;
      if (String(store.name || '').toLowerCase().indexOf(keyword) >= 0) return true;
      if (String(store.description || '').toLowerCase().indexOf(keyword) >= 0) return true;
      return (store.products || []).some(function (product) {
        return visibleProducts.indexOf(product) >= 0;
      });
    });
    var html = announcementBannerHtml();
    html += '<section class="mall-home-head">' +
      '<p class="mall-home-sub">游戏在线下单与记账 · 目前支持王者、超凡 · 等待更多商家入驻。订单和账本分开管理。</p>' +
      '<div class="mall-service-row"><span class="mall-service-pill ' + esc(service.status || 'open') + '">' + esc(service.label || '正常营业') + '</span>' +
        (service.note ? '<span class="mall-service-note">' + esc(service.note) + '</span>' : '') + '</div>' +
      '<div class="mall-gate ' + (logged ? 'is-open' : '') + '">' +
        (logged
          ? '<strong>用户ID：' + esc(auth.publicId || auth.username) + '</strong><span>' + badgeHtml(auth.badge, auth.badgeLabel) + ' 可以直接下单</span>'
          : (previewMode
            ? '<strong>预览模式</strong><span>不生成新的游客ID</span>'
            : '<strong>游客ID：' + esc(guestIdentity.publicId || readGuestId() || '生成中…') + '</strong><span>登录后才能下单、查看收款码和订单记录。</span>')) +
        (logged ? '' : '<button class="small-primary mall-login-btn" type="button" data-action="open-account">登录 / 注册</button>') +
      '</div>' +
    '</section>';

    html += '<div class="mall-search-bar">' +
      '<span class="mall-search-icon" aria-hidden="true"></span>' +
      '<input class="mall-search-input" id="mallSearch" type="search" enterkeyhint="search" maxlength="40" ' +
        'placeholder="搜索代练服务 / 商品 / 店铺" value="' + esc(mallState.search || '') + '">' +
    '</div>';

    html += '<section class="me-section mall-catalog-section"><div class="section-head"><h2>店铺与商品</h2>' +
      '<button class="text-btn brand" type="button" data-action="refresh-mall-catalog">' +
      (mallState.catalogLoading ? '刷新中…' : '刷新') + '</button></div>';
    if (!mallState.catalogLoaded && !mallState.catalogError) {
      html += '<div class="card mall-state-card"><div class="mini-empty">正在加载商品…</div></div>';
    } else if (mallState.catalogError && !mallState.catalog.length) {
      html += '<div class="card mall-state-card"><div class="form-error" role="alert">' + esc(mallState.catalogError) + '</div>' +
        '<button class="ghost-btn" type="button" data-action="refresh-mall-catalog">重新加载</button></div>';
    } else if (!mallState.catalog.length && !mallState.stores.length) {
      html += '<div class="card mall-state-card"><div class="mini-empty">暂时还没有上架商品，稍后再来看看。</div></div>';
    } else if (mallStoreById(mallState.activeStoreId)) {
      html += renderMallStoreDetail(mallStoreById(mallState.activeStoreId));
    } else {
      if (visibleStores.length) {
        html += '<div class="mall-sub-head"><h3>推荐店铺</h3><span>' + visibleStores.length + ' 家</span></div>' +
          '<div class="mall-store-list">' + renderMallStoreList(visibleStores) + '</div>';
      }
      if (visibleProducts.length) {
        html += '<div class="mall-sub-head"><h3>热销商品</h3><span>' + visibleProducts.length + ' 件</span></div>' +
          '<div class="mall-product-grid">' + visibleProducts.map(function (product) {
            return mallProductCardHtml(product, paused);
          }).join('') + '</div>';
      } else if (keyword) {
        html += '<div class="card mall-state-card"><div class="mini-empty">没有找到“' + esc(mallState.search) + '”相关的商品。</div></div>';
      }
      if (mallState.catalogError) {
        html += '<div class="form-error" role="alert">' + esc(mallState.catalogError) + '</div>';
      }
    }
    if (paused) {
      html += '<p class="hint-text">商城当前暂停接单' + (service.note ? '：' + esc(service.note) : '') + '。可以先浏览商品，恢复后再下单。</p>';
    }
    html += '</section>';

    html += '<section class="me-section"><div class="section-head"><h2>合作入驻</h2>' +
      '<button class="text-btn brand" type="button" data-action="toggle-mall-apply">' +
      (mallState.applyOpen ? '收起' : '申请合作') + '</button></div>' +
      '<div class="card mall-apply-card">' +
        '<p class="hint-text">商家、工作室、供货或服务合作请留下联系方式，管理员会主动联系。</p>' +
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
            (mallState.applying ? '正在提交…' : '提交合作申请') + '</button>'
          : '') +
      '</div></section>';

    if (logged) {
      html += '<section class="me-section"><div class="section-head"><h2>我的订单</h2>' +
        '<button class="text-btn brand" type="button" data-action="refresh-mall-orders">刷新</button></div>' +
        '<div class="card mall-orders">';
      if (mallState.ordersError && !mallState.myOrders.length) {
        html += '<div class="form-error" role="alert">' + esc(mallState.ordersError) + '</div>';
      } else if (!mallState.ordersLoaded) {
        html += '<div class="mini-empty">正在加载订单…</div>';
      } else if (!mallState.myOrders.length) {
        html += '<div class="mini-empty">还没有订单，选一个商品下单吧。</div>';
      } else {
        html += mallState.myOrders.map(function (order) {
          return mallOrderHtml(order);
        }).join('');
      }
      html += '</div></section>';
      html += '<section class="me-section"><div class="section-head"><h2>我的客服争议</h2>' +
        '<button class="text-btn brand" type="button" data-action="mall-dispute-list">查看全部</button></div>' +
        '<div class="card mall-disputes-summary"><div class="mini-empty">订单异常可申请客服介入，双方提供证据，普通订单 1-3 个工作日、大额 3-7 个工作日处理。</div></div></section>';
    }

    $('#mallContent').innerHTML = html;
    if (!mallState.catalogLoaded && !mallState.catalogLoading && !mallState.catalogError) loadMallCatalog();
    if (logged && !mallState.ordersLoaded && !mallState.loading) loadMallOrders();
    if (logged && !mallState.disputesLoaded && !mallState.disputesLoading) loadMallDisputes();
  }

  function mallOrderCounts() {
    var counts = { all: 0, unpaid: 0, awaiting_ship: 0, shipped: 0, completed: 0, canceled: 0, active: 0 };
    (mallState.myOrders || []).forEach(function (order) {
      var status = String(order && order.status || 'unpaid');
      counts.all += 1;
      if (counts[status] != null) counts[status] += 1;
      if (status === 'unpaid' || status === 'awaiting_ship' || status === 'shipped') counts.active += 1;
    });
    return counts;
  }

  function renderMeOrderCounts() {
    var host = $('#meContent');
    if (!host) return;
    var counts = mallOrderCounts();
    Array.prototype.forEach.call(host.querySelectorAll('[data-order-count]'), function (node) {
      var key = node.getAttribute('data-order-count');
      node.textContent = String(counts[key] != null ? counts[key] : 0);
    });
  }

  function renderOrdersCenter() {
    var host = $('#ordersContent');
    if (!host) return;
    if (!isLoggedIn()) {
      host.innerHTML = '<div class="card mall-state-card"><div class="mini-empty">登录后才能查看订单。</div>' +
        '<button class="primary-btn" type="button" data-action="open-account">去登录 / 注册</button></div>';
      return;
    }
    var counts = mallOrderCounts();
    var filter = String(mallState.orderFilter || 'all');
    var filters = [
      ['all', '全部', counts.all], ['unpaid', '未付款', counts.unpaid],
      ['awaiting_ship', '等待发货', counts.awaiting_ship], ['shipped', '发货成功', counts.shipped],
      ['completed', '已完成', counts.completed], ['canceled', '已取消', counts.canceled]
    ];
    var html = '<section class="me-section order-center">' +
      '<div class="order-center-summary"><div><span>我的订单</span><strong>' + esc(counts.all) + '</strong></div>' +
        '<p class="hint-text">订单单独放在这里，与账单、商城商品分开管理；大额订单同一时间只能有一笔未结束。</p></div>' +
      '<div class="order-filter-row" role="tablist" aria-label="订单状态筛选">' +
        filters.map(function (item) {
          return '<button class="order-filter-btn' + (filter === item[0] ? ' active' : '') +
            '" type="button" role="tab" aria-selected="' + (filter === item[0] ? 'true' : 'false') +
            '" data-action="orders-filter" data-filter="' + esc(item[0]) + '">' +
            esc(item[1]) + ' <span>' + esc(item[2]) + '</span></button>';
        }).join('') +
      '</div>';
    var orders = (mallState.myOrders || []).filter(function (order) {
      var status = String(order && order.status || 'unpaid');
      if (filter === 'all') return true;
      if (filter === 'active') return status === 'unpaid' || status === 'awaiting_ship' || status === 'shipped';
      return status === filter;
    });
    if (mallState.ordersError && !orders.length) {
      html += '<div class="card mall-state-card"><div class="form-error" role="alert">' + esc(mallState.ordersError) + '</div>' +
        '<button class="ghost-btn" type="button" data-action="refresh-mall-orders">重新加载</button></div>';
    } else if (!mallState.ordersLoaded && !orders.length) {
      html += '<div class="card mall-state-card"><div class="mini-empty">正在加载订单…</div></div>';
    } else if (!orders.length) {
      html += '<div class="card mall-state-card"><div class="mini-empty">这个状态下还没有订单。</div></div>';
    } else {
      html += '<div class="card mall-orders order-center-list">' +
        orders.map(function (order) { return mallOrderHtml(order); }).join('') + '</div>';
    }
    html += '</section>';
    host.innerHTML = html;
    if (!mallState.ordersLoaded && !mallState.loading) loadMallOrders();
    if (!mallState.disputesLoaded && !mallState.disputesLoading) loadMallDisputes();
  }

  function renderMeOrdersHubHtml() {
    if (!isLoggedIn()) {
      return '<section class="me-section"><div class="section-head"><h2>订单中心</h2></div>' +
        '<div class="card order-login-card"><span>登录后可以下单、查看订单和客服争议</span>' +
        '<button class="small-primary" type="button" data-action="open-account">登录 / 注册</button></div></section>';
    }
    var counts = mallOrderCounts();
    var tiles = [
      ['all', '全部订单', '订单与账本分开管理', '单', counts.all],
      ['unpaid', '待付款', '等待付款', '付', counts.unpaid],
      ['active', '进行中', '待发货 / 待收货', '发', counts.active],
      ['completed', '已完成', '可评价和查看', '完', counts.completed]
    ];
    return '<section class="me-section"><div class="section-head"><h2>订单中心</h2>' +
      '<button class="text-btn brand" type="button" data-action="orders-open" data-filter="all">独立订单 UI</button></div>' +
      '<div class="order-tile-grid">' + tiles.map(function (tile) {
        return '<button class="order-tile" type="button" data-action="orders-open" data-filter="' + esc(tile[0]) + '">' +
          '<span class="order-tile-icon">' + esc(tile[3]) + '</span>' +
          '<span class="order-tile-info"><span class="order-tile-title">' + esc(tile[1]) + '</span>' +
            '<span class="order-tile-sub">' + esc(tile[2]) + '</span></span>' +
          '<strong class="order-tile-count" data-order-count="' + esc(tile[0]) + '">' + esc(tile[4]) + '</strong>' +
        '</button>';
      }).join('') + '</div>' +
      '<p class="hint-text">订单单独放在这里，不混在账单里。20 元及以上订单同一时间只能有 1 笔未结束。</p></section>';
  }

  function loadMallCatalog(force) {
    if (mallState.catalogLoading) return Promise.resolve();
    if (!force && mallState.catalogLoaded) return Promise.resolve();
    var seq = ++mallState.catalogSeq;
    mallState.catalogLoading = true;
    mallState.catalogError = '';
    if (ui.tab === 'mall') renderMall();
    return apiRequest('GET', '/api/mall/catalog').then(function (res) {
      if (seq !== mallState.catalogSeq) return;
      mallState.catalogLoading = false;
      mallState.catalogLoaded = true;
      mallState.catalog = Array.isArray(res && res.items) ? res.items : [];
      mallState.stores = Array.isArray(res && res.stores) ? res.stores : [];
      if (mallState.activeStoreId && !mallStoreById(mallState.activeStoreId)) {
        mallState.activeStoreId = '';
        mallState.activeCategory = '';
      }
      if (res && res.service) mallState.service = res.service;
      if (ui.tab === 'mall') renderMall();
      consumePendingMallOrder();
    }).catch(function (err) {
      if (seq !== mallState.catalogSeq) return;
      mallState.catalogLoading = false;
      mallState.catalogError = apiErrorText(err);
      if (ui.tab === 'mall') renderMall();
    });
  }

  function refreshMallCatalog() {
    if (mallState.catalogLoading) return;
    loadMallCatalog(true);
  }

  function loadMallOrders() {
    if (!isLoggedIn() || mallState.loading) return Promise.resolve();
    mallState.loading = true;
    mallState.ordersError = '';
    return apiRequest('GET', '/api/mall/orders/mine').then(function (res) {
      mallState.myOrders = Array.isArray(res && res.items) ? res.items : [];
      mallState.loading = false;
      mallState.ordersLoaded = true;
      if (res && res.service) mallState.service = res.service;
      processOrderNotifications(mallState.myOrders);
    }).catch(function (err) {
      mallState.loading = false;
      mallState.ordersLoaded = true;
      mallState.ordersError = apiErrorText(err);
    }).then(function () {
      if (ui.tab === 'mall') renderMall();
      if (ui.tab === 'orders') renderOrdersCenter();
      renderMeOrderCounts();
    });
  }

  function loadMallDisputes() {
    if (!isLoggedIn() || mallState.disputesLoading) return Promise.resolve();
    mallState.disputesLoading = true;
    return apiRequest('GET', '/api/mall/disputes/mine').then(function (res) {
      mallState.disputes = Array.isArray(res && res.items) ? res.items : [];
      mallState.disputesLoading = false;
      mallState.disputesLoaded = true;
    }).catch(function () {
      mallState.disputesLoading = false;
      mallState.disputesLoaded = true;
    }).then(function () {
      if (ui.tab === 'mall') renderMall();
      if (ui.tab === 'orders') renderOrdersCenter();
      if (isOpen('dispute')) renderDisputeOverlay();
    });
  }

  function refreshMallAfterOrderAction() {
    mallState.ordersLoaded = false;
    mallState.disputesLoaded = false;
    return Promise.all([loadMallOrders(), loadMallDisputes(), loadMallCatalog(true)]);
  }

  function runMallOrderAction(orderId, action) {
    if (!isLoggedIn()) { showToast('请先登录'); return; }
    if (mallState.orderActionBusy) return;
    mallState.orderActionBusy = String(orderId);
    if (ui.tab === 'mall') renderMall();
    if (ui.tab === 'orders') renderOrdersCenter();
    var path = '/api/mall/orders/' + encodeURIComponent(String(orderId)) + '/' + action;
    apiRequest('POST', path, {}).then(function () {
      mallState.orderActionBusy = '';
      showToast(action === 'payment-submitted' ? '已提交付款，等待商家确认' : '已确认收货');
      return refreshMallAfterOrderAction();
    }).catch(function (err) {
      mallState.orderActionBusy = '';
      showToast(apiErrorText(err));
      if (ui.tab === 'mall') renderMall();
      if (ui.tab === 'orders') renderOrdersCenter();
    });
  }

  function openMallReview(orderId, product) {
    if (!isLoggedIn()) { showToast('请先登录'); switchTab('me'); return; }
    var targetId = String(orderId || '');
    var order = null;
    mallState.myOrders.forEach(function (item) {
      if (String(item.id) === targetId) order = item;
    });
    if (!order) { showToast('找不到这个订单'); return; }
    if (order.status !== 'completed') { showToast('订单完成后才能评价'); return; }
    if (order.review) { showToast('这个订单已经评价过了'); return; }
    mallState.reviewOrderId = order.id;
    mallState.reviewProduct = String(product || order.product || '');
    mallState.reviewRating = 5;
    mallState.reviewContent = '';
    mallState.reviewBusy = false;
    mallState.reviewError = '';
    openOverlay('mallReview');
    renderMallReviewOverlay();
  }

  function renderMallReviewOverlay() {
    if (!isOpen('mallReview')) return;
    var body = $('#mallReviewBody');
    if (!body) return;
    var stars = '';
    for (var i = 1; i <= 5; i += 1) {
      stars += '<button class="mall-review-star' + (i <= mallState.reviewRating ? ' active' : '') +
        '" type="button" data-action="mall-review-star" data-rating="' + i + '" aria-label="' + i + ' 星">★</button>';
    }
    body.innerHTML = '<div class="mall-review-form">' +
      '<div class="mall-review-order"><span>本次服务</span><strong>' + esc(mallState.reviewProduct || '订单服务') + '</strong></div>' +
      '<div class="mall-review-label">服务评分</div>' +
      '<div class="mall-review-stars" role="group" aria-label="服务评分">' + stars +
        '<span class="mall-review-score">' + esc(mallState.reviewRating) + ' 星</span></div>' +
      '<label class="field-block"><span class="field-label">评价内容（选填，最多 500 字）</span>' +
        '<textarea class="field-input mall-review-text" id="mallReviewContent" rows="5" maxlength="500" ' +
          'placeholder="说说这次代练的服务速度、沟通和结果…">' + esc(mallState.reviewContent) + '</textarea></label>' +
      (mallState.reviewError ? '<div class="form-error" role="alert">' + esc(mallState.reviewError) + '</div>' : '') +
      '<button class="primary-btn" type="button" data-action="mall-review-submit"' +
        (mallState.reviewBusy ? ' disabled' : '') + '>' + (mallState.reviewBusy ? '正在提交…' : '提交评价') + '</button>' +
      '<p class="hint-text">每个订单只能评价一次，提交后会显示在订单和商品评分中。</p>' +
    '</div>';
  }

  function submitMallReview() {
    if (mallState.reviewBusy) return;
    if (!mallState.reviewOrderId) return;
    var textarea = $('#mallReviewContent');
    if (textarea) mallState.reviewContent = String(textarea.value || '');
    var content = String(mallState.reviewContent || '').trim();
    if (content.length > 500) {
      mallState.reviewError = '评价内容最多 500 个字';
      renderMallReviewOverlay();
      return;
    }
    mallState.reviewBusy = true;
    mallState.reviewError = '';
    renderMallReviewOverlay();
    apiRequest('POST', '/api/mall/orders/' + encodeURIComponent(String(mallState.reviewOrderId)) + '/review', {
      rating: Number(mallState.reviewRating) || 5,
      content: content
    }).then(function (res) {
      mallState.reviewBusy = false;
      var updated = res && res.item;
      if (updated) {
        mallState.myOrders = mallState.myOrders.map(function (order) {
          return String(order.id) === String(updated.id) ? updated : order;
        });
      }
      closeOverlay('mallReview');
      if (ui.tab === 'mall') renderMall();
      loadMallCatalog(true);
      showToast('评价已提交，感谢反馈');
    }).catch(function (err) {
      mallState.reviewBusy = false;
      mallState.reviewError = apiErrorText(err);
      renderMallReviewOverlay();
    });
  }

  function openDisputeOverlay(orderId, product) {
    if (!isLoggedIn()) { showToast('请先登录'); switchTab('me'); return; }
    mallState.disputeOrderId = Number(orderId) || 0;
    mallState.disputeProduct = String(product || '');
    mallState.disputeReason = '';
    mallState.disputeDetail = '';
    mallState.disputeImage = '';
    mallState.disputeImageName = '';
    mallState.disputeError = '';
    mallState.disputeNotice = '';
    mallState.evidenceImages = {};
    openOverlay('dispute');
    renderDisputeOverlay();
    loadMallDisputes();
  }

  function openDisputeList() {
    if (!isLoggedIn()) { showToast('请先登录'); switchTab('me'); return; }
    mallState.disputeOrderId = 0;
    mallState.disputeProduct = '';
    mallState.disputeError = '';
    mallState.disputeNotice = '';
    mallState.evidenceImages = {};
    openOverlay('dispute');
    renderDisputeOverlay();
    loadMallDisputes();
  }

  function disputeRoleLabel(role) {
    return ({ user: '我', merchant: '商家', admin: '平台客服' })[role] || '用户';
  }

  function renderDisputeOverlay() {
    if (!isOpen('dispute')) return;
    var body = $('#disputeBody');
    if (!body) return;
    var title = $('#disputeTitle');
    if (title) title.textContent = mallState.disputeOrderId ? '申请客服介入' : '我的客服争议';
    var html = '';
    if (mallState.disputeNotice) html += '<div class="notice-inline good">' + esc(mallState.disputeNotice) + '</div>';
    if (mallState.disputeOrderId) {
      html += '<div class="card dispute-create">' +
        '<h3>订单：' + esc(mallState.disputeProduct || ('#' + mallState.disputeOrderId)) + '</h3>' +
        '<p class="field-hint">请说明问题并上传证据。平台会通知双方提供证据：普通订单 1-3 个工作日、大额订单 3-7 个工作日处理，周末处理周期顺延。</p>' +
        '<label class="field-block"><span class="field-label">争议原因（必填）</span>' +
        '<input class="field-input" id="disputeReason" type="text" maxlength="120" placeholder="例如：未按约定发货 / 商品与描述不符" value="' + esc(mallState.disputeReason || '') + '"></label>' +
        '<label class="field-block"><span class="field-label">问题经过（至少 5 个字）</span>' +
        '<textarea class="field-input" id="disputeDetail" rows="4" maxlength="2000" placeholder="时间、约定内容、和商家的沟通情况">' + esc(mallState.disputeDetail || '') + '</textarea></label>' +
        '<label class="field-block"><span class="field-label">证据图片（选填，最大 12MB，自动压缩）</span>' +
        '<input class="field-input" id="disputeImage" type="file" accept="image/jpeg,image/png"></label>' +
        (mallState.disputeImage ? '<div class="dispute-image-preview"><img src="' + esc(mallState.disputeImage) + '" alt="证据预览">' +
          '<button class="text-btn danger" type="button" data-action="dispute-remove-image">移除</button></div>' : '') +
        (mallState.disputeError ? '<div class="form-error" role="alert">' + esc(mallState.disputeError) + '</div>' : '') +
        '<button class="primary-btn" type="button" data-action="submit-dispute"' + (mallState.disputeBusy ? ' disabled' : '') + '>' +
        (mallState.disputeBusy ? '正在提交…' : '提交给客服处理') + '</button>' +
      '</div>';
    }
    html += '<div class="dispute-history"><h3>我的争议记录</h3>';
    if (mallState.disputesLoading && !mallState.disputesLoaded) {
      html += '<div class="mini-empty">正在加载争议记录…</div>';
    } else if (!mallState.disputes.length) {
      html += '<div class="mini-empty">还没有争议记录。订单有问题时可在订单卡片点“申请客服介入”。</div>';
    } else {
      html += mallState.disputes.map(function (d) {
        var ev = (d.evidence || []).map(function (item) {
          return '<div class="dispute-evidence-item"><div class="dispute-evidence-head"><strong>' +
            esc(disputeRoleLabel(item.authorRole)) + '</strong><span>' + esc(shortDateTime(item.createdAt || '')) + '</span></div>' +
            (item.content ? '<p>' + esc(item.content).replace(/\n/g, '<br>') + '</p>' : '') +
            (item.imagePath ? '<img class="dispute-evidence-image" src="' + esc(publicAssetUrl(item.imagePath)) + '" alt="证据图片" loading="lazy">' : '') +
          '</div>';
        }).join('');
        var evidenceForm = '';
        if (d.status === 'open') {
          var img = mallState.evidenceImages[String(d.id)] || '';
          evidenceForm = '<div class="dispute-evidence-form">' +
            '<label class="field-block"><span class="field-label">补充证据说明</span>' +
            '<textarea class="field-input" id="disputeEvidence-' + esc(d.id) + '" rows="2" maxlength="2000" placeholder="补充聊天记录、付款凭证等说明"></textarea></label>' +
            '<label class="field-block"><span class="field-label">补充证据图片（选填）</span>' +
            '<input class="field-input" type="file" accept="image/jpeg,image/png" data-dispute-image-input="' + esc(d.id) + '"></label>' +
            (img ? '<div class="dispute-image-preview"><img src="' + esc(img) + '" alt="补充证据预览"></div>' : '') +
            '<button class="ghost-btn small-btn" type="button" data-action="submit-dispute-evidence" data-dispute-id="' + esc(d.id) + '">' +
            (mallState.evidenceBusy ? '提交中…' : '提交补充证据') + '</button>' +
          '</div>';
        }
        return '<div class="card dispute-card">' +
          '<div class="mall-order-top"><strong>' + esc(d.order ? d.order.product : ('订单 #' + d.orderId)) + '</strong>' +
            '<span class="mall-dispute-tag ' + esc(d.status || 'open') + '">' + esc(d.status === 'open' ? '处理中' : '已处理') + '</span></div>' +
          '<span class="field-hint">订单号 ' + esc(d.order && d.order.orderNo || '—') + ' · 店铺 ' + esc(d.store && d.store.name || '—') + '</span>' +
          '<p><strong>原因：</strong>' + esc(d.reason || '') + '</p>' +
          '<p>' + esc(d.detail || '').replace(/\n/g, '<br>') + '</p>' +
          '<p class="field-hint">' + esc(d.slaLabel || '预计 1-3 个工作日处理') +
            (d.dueAt ? ' · 最晚 ' + esc(shortDateTime(d.dueAt)) : '') + '</p>' +
          (d.status === 'resolved'
            ? '<div class="notice-inline good"><strong>处理结果：</strong>' + esc(d.resolution || '已处理') +
              (d.resolutionAction ? '（' + esc(({ continue: '继续履约', complete: '订单完成', cancel: '订单取消并退款' })[d.resolutionAction] || d.resolutionAction) + '）' : '') + '</div>'
            : '') +
          '<div class="dispute-evidence-list">' + (ev || '<div class="mini-empty">暂无证据</div>') + '</div>' +
          evidenceForm +
        '</div>';
      }).join('');
    }
    html += '</div>';
    body.innerHTML = html;
  }

  function captureDisputeInputs() {
    var reason = $('#disputeReason');
    var detail = $('#disputeDetail');
    if (reason) mallState.disputeReason = reason.value;
    if (detail) mallState.disputeDetail = detail.value;
  }

  function submitDispute() {
    if (mallState.disputeBusy || !mallState.disputeOrderId) return;
    captureDisputeInputs();
    var reason = String(mallState.disputeReason || '').trim();
    var detail = String(mallState.disputeDetail || '').trim();
    mallState.disputeError = '';
    if (reason.length < 2) { mallState.disputeError = '请填写争议原因（至少 2 个字）'; renderDisputeOverlay(); return; }
    if (detail.length < 5) { mallState.disputeError = '请描述问题经过（至少 5 个字）'; renderDisputeOverlay(); return; }
    mallState.disputeBusy = true;
    renderDisputeOverlay();
    var payload = { reason: reason, detail: detail };
    if (mallState.disputeImage) payload.imageData = mallState.disputeImage;
    apiRequest('POST', '/api/mall/orders/' + encodeURIComponent(String(mallState.disputeOrderId)) + '/disputes', payload).then(function () {
      mallState.disputeBusy = false;
      mallState.disputeOrderId = 0;
      mallState.disputeProduct = '';
      mallState.disputeReason = '';
      mallState.disputeDetail = '';
      mallState.disputeImage = '';
      mallState.disputeImageName = '';
      mallState.disputeNotice = '争议已提交，客服会通知双方提供证据并在 1-3 个工作日内处理（大额 3-7 个工作日，周末顺延）。';
      mallState.disputesLoaded = false;
      return Promise.all([loadMallDisputes(), refreshMallAfterOrderAction()]);
    }).catch(function (err) {
      mallState.disputeBusy = false;
      mallState.disputeError = apiErrorText(err);
      if (isOpen('dispute')) renderDisputeOverlay();
    });
  }

  function submitDisputeEvidence(disputeId) {
    if (mallState.evidenceBusy) return;
    var input = $('#disputeEvidence-' + disputeId);
    var content = String(input ? input.value : '').trim();
    var image = mallState.evidenceImages[String(disputeId)] || '';
    if (!content && !image) { showToast('请填写补充说明或上传图片'); return; }
    mallState.evidenceBusy = true;
    renderDisputeOverlay();
    var payload = { content: content };
    if (image) payload.imageData = image;
    apiRequest('POST', '/api/mall/disputes/' + encodeURIComponent(String(disputeId)) + '/evidence', payload).then(function () {
      mallState.evidenceBusy = false;
      delete mallState.evidenceImages[String(disputeId)];
      showToast('补充证据已提交');
      mallState.disputesLoaded = false;
      return loadMallDisputes();
    }).catch(function (err) {
      mallState.evidenceBusy = false;
      showToast(apiErrorText(err));
      renderDisputeOverlay();
    });
  }

  function handleDisputeImage(input, disputeId) {
    var file = input && input.files && input.files[0];
    if (!file) return;
    if (input && input.id === 'disputeImage') captureDisputeInputs();
    compressProofImage(file).then(function (data) {
      if (disputeId) mallState.evidenceImages[String(disputeId)] = data;
      else mallState.disputeImage = data;
      if (isOpen('dispute')) renderDisputeOverlay();
      showToast('证据图片已处理');
    }).catch(function (err) {
      if (disputeId) showToast(err && err.message ? err.message : '图片处理失败');
      else {
        mallState.disputeError = err && err.message ? err.message : '图片处理失败';
        renderDisputeOverlay();
      }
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

  function startMallOrder(id) {
    if (!isLoggedIn()) {
      showToast('请先登录后下单');
      switchTab('me');
      var input = $('#acctUser');
      if (input) { try { input.focus(); } catch (err) { /* ignore */ } }
      return;
    }
    var product = mallProductById(id);
    if (!product) { showToast('商品不存在或已下架'); return; }
    if (product.trackStock && Number(product.stock) <= 0) {
      showToast('该商品已售罄');
      return;
    }
    var service = mallServiceInfo();
    if (service.acceptOrders === false || service.status === 'paused') {
      showToast('商城当前暂停接单');
      return;
    }
    var profile = profileOf();
    mallState.orderProduct = product;
    mallState.orderProductId = product.id;
    mallState.orderQty = '1';
    mallState.orderContact = profile.wechatId || (profile.emails && profile.emails[0]) || '';
    mallState.orderNote = '';
    mallState.orderError = '';
    mallState.orderSuccess = null;
    revokeMallOrderQr();
    openOverlay('mallOrder');
    renderMallOrderOverlay();
  }

  function openMallProductDetail(id) {
    var product = mallProductById(id);
    if (!product) { showToast('商品不存在或已下架'); return; }
    mallState.productDetailId = String(product.id);
    mallState.productDetail = product;
    openOverlay('mallProduct');
    renderMallProductDetail();
  }

  function renderMallProductDetail() {
    if (!isOpen('mallProduct')) return;
    var body = $('#mallProductBody');
    if (!body) return;
    var product = mallProductById(mallState.productDetailId) || mallState.productDetail;
    if (!product) {
      body.innerHTML = '<div class="mini-empty">商品已失效，请关闭后刷新商城。</div>';
      return;
    }
    var service = mallServiceInfo();
    var paused = service.acceptOrders === false || service.status === 'paused';
    var stockTracked = !!product.trackStock;
    var stockLeft = Math.max(0, Number(product.stock) || 0);
    var soldOut = stockTracked && stockLeft <= 0;
    var store = mallStoreById(product.storeId);
    var storeName = product.storeName || (store && store.name) || '玉城商城';
    var image = product.imagePath
      ? '<img src="' + esc(publicAssetUrl(product.imagePath)) + '" alt="' + esc(product.name) + '" loading="lazy">'
      : '<span class="mall-product-placeholder">玉</span>';
    var originalPrice = Math.max(0, Number(product.originalPriceCents) || 0);
    var originalPriceHtml = originalPrice > Number(product.priceCents || 0)
      ? '<span class="mall-price-original">原价 ' + L.money(originalPrice) + '</span>'
      : '';
    var reviewCount = Math.max(0, Number(product.reviewCount) || 0);
    var ratingHtml = reviewCount > 0
      ? '<div class="product-detail-rating">' + mallStarsHtml(product.reviewAvg, true) +
        '<span>' + esc(Number(product.reviewAvg || 0).toFixed(1)) + ' 分 · ' + esc(reviewCount) + ' 条评价</span></div>'
      : '<div class="product-detail-rating muted">暂无评价</div>';
    var stockHtml = stockTracked
      ? '<span class="chip ' + (soldOut ? 'danger-chip' : 'brand') + '">' +
        (soldOut ? '已售罄' : '库存 ' + stockLeft + ' ' + esc(product.unit || '件')) + '</span>'
      : '<span class="chip muted">不限库存</span>';
    var description = String(product.description || '').trim();
    var disabled = paused || soldOut;
    body.innerHTML = '<div class="product-detail">' +
      '<div class="product-detail-media">' + image + '</div>' +
      '<div class="chip-row product-detail-tags">' +
        '<span class="chip">' + esc(storeName) + '</span>' +
        (product.category ? '<span class="chip">' + esc(product.category) + '</span>' : '') +
        stockHtml +
      '</div>' +
      '<h3 class="product-detail-name">' + esc(product.name) + '</h3>' +
      ratingHtml +
      '<div class="product-detail-price">' + originalPriceHtml +
        '<strong>' + L.money(product.priceCents) + '</strong><span>/' + esc(product.unit || '件') + '</span></div>' +
      '<div class="product-detail-desc"><h4>商品详情</h4><p>' +
        (description ? esc(description) : '商家暂未填写商品说明。') + '</p></div>' +
      (paused ? '<div class="notice-inline">商城当前暂停接单，请稍后再下单。</div>' : '') +
      (soldOut ? '<div class="notice-inline">该商品已售罄，请稍后再来看看。</div>' : '') +
      '<div class="product-detail-actions">' +
        '<button class="primary-btn" type="button" data-action="mall-order" data-id="' + esc(product.id) + '"' +
          (disabled ? ' disabled' : '') + '>' + (paused ? '暂停接单' : (soldOut ? '已售罄' : '立即下单')) + '</button>' +
        (product.storeId
          ? '<button class="ghost-btn" type="button" data-action="mall-contact-store" data-store-id="' +
            esc(product.storeId) + '" data-store-name="' + esc(storeName) + '">联系商家客服</button>'
          : '') +
      '</div>' +
    '</div>';
  }

  function openMallCancelOverlay(orderId) {
    if (!isLoggedIn()) { showToast('请先登录'); return; }
    var target = String(orderId || '');
    var order = null;
    (mallState.myOrders || []).forEach(function (item) {
      if (String(item.id) === target) order = item;
    });
    if (!order) { showToast('找不到这个订单'); return; }
    if (order.status !== 'unpaid' && order.status !== 'awaiting_ship') {
      showToast(order.status === 'canceled'
        ? '订单已经取消'
        : '已发货或已完成的订单不能直接取消，请申请客服介入');
      return;
    }
    mallState.cancelOrderId = order.id;
    mallState.cancelReason = '';
    mallState.cancelDetail = '';
    mallState.cancelBusy = false;
    mallState.cancelError = '';
    openOverlay('mallCancel');
    renderMallCancelOverlay();
  }

  function renderMallCancelOverlay() {
    if (!isOpen('mallCancel')) return;
    var body = $('#mallCancelBody');
    if (!body) return;
    var order = null;
    (mallState.myOrders || []).forEach(function (item) {
      if (String(item.id) === String(mallState.cancelOrderId)) order = item;
    });
    if (!order) {
      body.innerHTML = '<div class="mini-empty">订单已失效，请关闭后重试。</div>';
      return;
    }
    var reasons = ['买错/多买/拍错', '不想要了', '价格有疑问', '其他'];
    var optionsHtml = reasons.map(function (reason) {
      var checked = mallState.cancelReason === reason;
      return '<label class="mall-cancel-option' + (checked ? ' active' : '') + '">' +
        '<input type="radio" name="mallCancelReason" value="' + esc(reason) + '"' + (checked ? ' checked' : '') + '>' +
        '<span>' + esc(reason) + '</span></label>';
    }).join('');
    var paid = order.status === 'awaiting_ship';
    body.innerHTML = '<div class="mall-cancel-order">' +
        '<span>取消订单</span><strong>' + esc(order.product || '商城商品') + '</strong>' +
        (order.orderNo ? '<small>订单号 ' + esc(order.orderNo) + '</small>' : '') +
      '</div>' +
      (paid
        ? '<div class="notice-inline">该订单已确认收款但商家尚未发货；取消后系统会回补库存，已付款项请联系商家处理退款。</div>'
        : '<div class="notice-inline">取消后订单将关闭，不影响其他订单。</div>') +
      '<div class="field-label mall-cancel-label">请选择取消原因（必选）</div>' +
      '<div class="mall-cancel-reasons" role="radiogroup" aria-label="取消原因">' + optionsHtml + '</div>' +
      (mallState.cancelReason === '其他'
        ? '<label class="field-block"><span class="field-label">具体原因（必填，最多 200 字）</span>' +
          '<textarea class="field-input" id="mallCancelDetail" rows="3" maxlength="200" placeholder="请说说取消订单的具体原因">' +
          esc(mallState.cancelDetail || '') + '</textarea></label>'
        : '') +
      (mallState.cancelError ? '<div class="form-error" role="alert">' + esc(mallState.cancelError) + '</div>' : '') +
      '<button class="primary-btn danger-btn" type="button" data-action="mall-cancel-submit"' +
        (mallState.cancelBusy ? ' disabled' : '') + '>' +
        (mallState.cancelBusy ? '正在取消…' : '确认取消订单') + '</button>';
  }

  function submitMallCancelOrder() {
    if (mallState.cancelBusy || !mallState.cancelOrderId) return;
    var detailEl = $('#mallCancelDetail');
    if (detailEl) mallState.cancelDetail = String(detailEl.value || '');
    var reason = String(mallState.cancelReason || '');
    var detail = String(mallState.cancelDetail || '').trim();
    if (!reason) {
      mallState.cancelError = '请选择取消订单的原因';
      renderMallCancelOverlay();
      return;
    }
    if (reason === '其他' && !detail) {
      mallState.cancelError = '请填写具体的取消原因';
      renderMallCancelOverlay();
      return;
    }
    if (detail.length > 200) {
      mallState.cancelError = '取消原因最多 200 个字';
      renderMallCancelOverlay();
      return;
    }
    mallState.cancelBusy = true;
    mallState.cancelError = '';
    renderMallCancelOverlay();
    apiRequest('POST', '/api/mall/orders/' + encodeURIComponent(String(mallState.cancelOrderId)) + '/cancel', {
      reason: reason, detail: reason === '其他' ? detail : ''
    }).then(function (res) {
      mallState.cancelBusy = false;
      var updated = res && res.item;
      if (updated) {
        mallState.myOrders = mallState.myOrders.map(function (order) {
          return String(order.id) === String(updated.id) ? updated : order;
        });
      }
      closeOverlay('mallCancel');
      mallState.cancelOrderId = 0;
      showToast('订单已取消');
      return refreshMallAfterOrderAction();
    }).catch(function (err) {
      mallState.cancelBusy = false;
      mallState.cancelError = apiErrorText(err);
      renderMallCancelOverlay();
    });
  }

  function consumePendingMallOrder() {
    if (!mallState.pendingOrderId) return;
    if (!mallState.catalogLoaded) {
      if (!mallState.catalogLoading) loadMallCatalog();
      return;
    }
    if (mallState.pendingOrderBusy) return;
    mallState.pendingOrderBusy = true;
    var pendingId = mallState.pendingOrderId;
    var pendingStore = mallState.pendingStoreId;
    var product = mallProductById(pendingId);
    mallState.pendingOrderBusy = false;
    if (!product) {
      mallState.pendingOrderId = '';
      mallState.pendingStoreId = '';
      showToast('下单链接里的商品不存在或已下架');
      if (ui.tab === 'mall') renderMall();
      return;
    }
    if (!isLoggedIn()) {
      if (ui.tab !== 'me') switchTab('me');
      var input = $('#acctUser');
      if (input) { try { input.focus(); } catch (err) { /* ignore */ } }
      return;
    }
    var store = pendingStore ? mallStoreById(pendingStore) : null;
    if (!store && product.storeId) store = mallStoreById(product.storeId);
    if (store) {
      mallState.activeStoreId = store.id;
      mallState.activeCategory = '';
    } else if (product.category) {
      mallState.activeCategory = product.category;
    }
    mallState.pendingOrderId = '';
    mallState.pendingStoreId = '';
    if (ui.tab !== 'mall') switchTab('mall');
    else renderMall();
    startMallOrder(product.id);
  }

  function mallOrderSheetTitle(text) {
    var title = $('#mallOrderTitle');
    if (title) title.textContent = text;
  }

  function mallPaymentLinksHtml(item) {
    if (!item) return '';
    var links = [];
    if (item.orderUrl) links.push({ label: '官方付款链接', url: item.orderUrl });
    if (item.payUrl) links.push({ label: '个人付款链接', url: item.payUrl });
    if (!links.length) return '';
    return '<div class="mall-pay-links">' + links.map(function (link) {
      return '<div class="mall-pay-link-row">' +
        '<span class="mall-pay-link-label">' + esc(link.label) + '</span>' +
        '<div class="mall-pay-link-url">' + esc(link.url) + '</div>' +
        '<button class="ghost-btn small-btn" type="button" data-action="mall-copy-url" data-url="' + esc(link.url) + '">复制链接</button>' +
      '</div>';
    }).join('') + '</div>';
  }

  function revokeMallOrderQr() {
    if (mallState.orderQrUrl) {
      try { URL.revokeObjectURL(mallState.orderQrUrl); } catch (err) { /* ignore */ }
    }
    mallState.orderQrUrl = '';
    mallState.orderQrProductId = '';
    mallState.orderQrOrderId = '';
    mallState.orderQrLoading = false;
    mallState.orderQrError = '';
  }

  function loadMallOrderQr(productId, orderId) {
    productId = String(productId || '');
    orderId = String(orderId || '');
    if (!productId) return;
    if (mallState.orderQrProductId === productId &&
        (mallState.orderQrLoading || mallState.orderQrUrl || mallState.orderQrError)) return;
    if (mallState.orderQrUrl) {
      try { URL.revokeObjectURL(mallState.orderQrUrl); } catch (err) { /* ignore */ }
    }
    mallState.orderQrProductId = productId;
    mallState.orderQrOrderId = orderId;
    mallState.orderQrUrl = '';
    mallState.orderQrError = '';
    mallState.orderQrLoading = true;
    apiFetchBlob('/api/mall/products/' + encodeURIComponent(productId) + '/qr').then(function (blob) {
      if (!isOpen('mallOrder') || !mallState.orderSuccess ||
          String(mallState.orderSuccess.id || '') !== orderId ||
          mallState.orderQrProductId !== productId) {
        return;
      }
      mallState.orderQrUrl = URL.createObjectURL(blob);
      mallState.orderQrLoading = false;
      renderMallOrderOverlay();
    }).catch(function (err) {
      if (!isOpen('mallOrder') || !mallState.orderSuccess ||
          String(mallState.orderSuccess.id || '') !== orderId ||
          mallState.orderQrProductId !== productId) return;
      mallState.orderQrLoading = false;
      mallState.orderQrError = apiErrorText(err);
      renderMallOrderOverlay();
    });
  }

  function mallOrderQrHtml(done) {
    if (!done || !done.qrAvailable || !done.productId) return '';
    var inner = '';
    if (mallState.orderQrError) {
      inner = '<div class="form-error" role="alert">' + esc(mallState.orderQrError) + '</div>' +
        '<button class="ghost-btn small-btn" type="button" data-action="mall-order-qr-retry" data-product-id="' +
        esc(done.productId) + '" data-order-id="' + esc(done.id || '') + '">重试</button>';
    } else if (mallState.orderQrUrl) {
      inner = '<div class="mall-qr-view mall-order-qr-view"><img src="' + esc(mallState.orderQrUrl) +
        '" alt="微信/支付宝收款码"></div>';
    } else {
      inner = '<div class="mini-empty">正在读取收款码…</div>';
    }
    return '<div class="mall-pay-qr"><div class="mall-pay-qr-title">微信 / 支付宝收款码</div>' + inner +
      '<p class="field-hint">支持用微信或支付宝扫码付款；付款后请保留订单号并点击“我已付款”。</p></div>';
  }

  function renderMallOrderOverlay() {
    if (!isOpen('mallOrder')) return;
    var body = $('#mallOrderBody');
    if (!body) return;
    if (mallState.orderSuccess) {
      var done = mallState.orderSuccess;
      mallOrderSheetTitle('下单成功');
      var paymentHtml = mallPaymentLinksHtml(done);
      body.innerHTML = '<div class="mall-success">' +
        '<div class="mall-success-mark">✓</div>' +
        '<h3>订单已提交</h3>' +
        '<p class="field-hint">请按下方方式完成付款；付款后回到“我的订单”点击“我已付款”。</p>' +
        '<div class="mall-success-facts">' +
          '<div><span>订单号</span><strong>' + esc(done.orderNo || '—') + '</strong></div>' +
          '<div><span>商品</span><strong>' + esc(done.product || '') + '</strong></div>' +
          '<div><span>数量</span><strong>' + esc(done.quantity || 1) + '</strong></div>' +
          '<div><span>合计</span><strong>' + L.money(done.totalCents || 0) + '</strong></div>' +
          '<div><span>下单时间</span><strong>' + esc(shortDateTime(done.createdAt)) + '</strong></div>' +
          '<div><span>状态</span><strong>' + esc(done.statusLabel || mallStatusLabel(done.status)) + '</strong></div>' +
        '</div>' +
        '<div class="mall-payment-panel">' +
          '<h4>付款</h4>' +
          '<p class="field-hint mall-payment-tip">请复制付款链接，粘贴到浏览器或微信中打开付款；App 内不打开付款页面。</p>' +
          (paymentHtml || '<p class="field-hint">该商品暂未提供付款链接，请联系商家确认付款方式。</p>') +
          mallOrderQrHtml(done) +
        '</div>' +
        '<button class="primary-btn" type="button" data-action="mall-order-close">完成</button>' +
        '</div>';
      if (done.qrAvailable && done.productId) loadMallOrderQr(done.productId, done.id);
      return;
    }
    var product = mallState.orderProduct;
    if (!product) { body.innerHTML = '<div class="mini-empty">商品已失效，请关闭后重新选择。</div>'; return; }
    var service = mallServiceInfo();
    var paused = service.acceptOrders === false || service.status === 'paused';
    var soldOut = product.trackStock && Number(product.stock) <= 0;
    var availableQty = product.trackStock
      ? Math.max(0, Math.min(999, Math.floor(Number(product.stock) || 0)))
      : 999;
    mallOrderSheetTitle('确认订单');
    var quantity = availableQty > 0
      ? Math.max(1, Math.min(availableQty, Math.floor(Number(mallState.orderQty) || 1)))
      : 1;
    var contact = mallState.orderContact || '';
    body.innerHTML = '<p class="field-hint">下单账号 @' + esc(auth.username) + ' · 订单不会写入代练账本。</p>' +
      '<div class="notice-inline good mall-order-fee-note">站内下单链接 · <strong>手续费 0%</strong> · 支付由商家收款码/付款链接完成</div>' +
      '<div class="card mall-order-item"><strong>' + esc(product.name) + '</strong>' +
        '<span class="field-hint">' + L.money(product.priceCents) + ' / ' + esc(product.unit || '件') + '</span></div>' +
      (product.trackStock
        ? '<div class="mall-order-stock">当前库存 <strong>' + esc(Number(product.stock) || 0) + '</strong> ' + esc(product.unit || '件') + '</div>'
        : '') +
      '<label class="field-block"><span class="field-label">数量（1–' + (product.trackStock ? availableQty : 999) + '）</span>' +
        '<input class="field-input" id="mallOrderQty" type="number" min="1" max="' + (product.trackStock ? availableQty : 999) + '" inputmode="numeric" value="' + esc(quantity) + '"' + (soldOut ? ' disabled' : '') + '></label>' +
      '<label class="field-block"><span class="field-label">联系方式（必填）</span>' +
        '<input class="field-input" id="mallOrderContact" type="text" maxlength="120" placeholder="微信号 / 手机号 / 邮箱" value="' + esc(contact) + '"></label>' +
      '<label class="field-block"><span class="field-label">备注（选填）</span>' +
        '<textarea class="field-input" id="mallOrderNote" rows="3" maxlength="500" placeholder="想要的服务或商品说明">' + esc(mallState.orderNote || '') + '</textarea></label>' +
      '<div class="mall-order-total"><span>合计</span><strong id="mallOrderTotal">' + L.money((Number(product.priceCents) || 0) * quantity) + '</strong></div>' +
      '<div class="form-error" id="mallOrderError" role="alert"' + (mallState.orderError ? '' : ' hidden') + '>' + esc(mallState.orderError || '') + '</div>' +
      (paused ? '<div class="notice-inline">商城当前暂停接单，请稍后再下单。</div>' : '') +
      (soldOut ? '<div class="notice-inline">该商品已售罄，请稍后再来看看。</div>' : '') +
      '<button class="primary-btn" type="button" data-action="submit-mall-order"' + (mallState.orderBusy || paused || soldOut ? ' disabled' : '') + '>' +
        (mallState.orderBusy ? '正在提交…' : (soldOut ? '已售罄' : '提交订单')) + '</button>';
  }

  function updateMallOrderTotal() {
    var qtyEl = $('#mallOrderQty');
    var totalEl = $('#mallOrderTotal');
    if (!qtyEl || !totalEl || !mallState.orderProduct) return;
    var quantity = Math.max(1, Math.min(999, Math.floor(Number(qtyEl.value) || 1)));
    totalEl.textContent = L.money((Number(mallState.orderProduct.priceCents) || 0) * quantity);
  }

  function submitMallOrder() {
    if (mallState.orderBusy || !mallState.orderProduct) return;
    ensureOrderNotificationPermission();
    var qtyEl = $('#mallOrderQty');
    var contactEl = $('#mallOrderContact');
    var noteEl = $('#mallOrderNote');
    var quantity = Number(qtyEl && qtyEl.value || 1);
    var contact = String(contactEl && contactEl.value || '').trim();
    var note = String(noteEl && noteEl.value || '').trim();
    mallState.orderQty = String(quantity || '1');
    mallState.orderContact = contact;
    mallState.orderNote = note;
    mallState.orderError = '';
    if (!isFinite(quantity) || quantity < 1 || quantity > 999 || Math.floor(quantity) !== quantity) {
      mallState.orderError = '数量需为 1–999 的整数';
      renderMallOrderOverlay();
      return;
    }
    if (mallState.orderProduct.trackStock && quantity > Number(mallState.orderProduct.stock)) {
      mallState.orderError = '库存仅剩 ' + Math.max(0, Number(mallState.orderProduct.stock) || 0) + ' ' +
        (mallState.orderProduct.unit || '件') + '，请减少数量';
      renderMallOrderOverlay();
      return;
    }
    if (contact.length < 3) {
      mallState.orderError = '请填写有效的联系方式';
      renderMallOrderOverlay();
      return;
    }
    mallState.orderBusy = true;
    renderMallOrderOverlay();
    apiRequest('POST', '/api/mall/orders', {
      productId: mallState.orderProduct.id, quantity: quantity, contact: contact, note: note
    }).then(function (res) {
      mallState.orderBusy = false;
      mallState.orderError = '';
      revokeMallOrderQr();
      mallState.orderSuccess = res || {};
      mallState.ordersLoaded = false;
      rememberOrderStatus(res || {});
      notifyLocal('下单成功', '订单号 ' + ((res && res.orderNo) || '已生成') + ' 已提交，等待商家确认收款', 'order-created-' + ((res && res.id) || (res && res.orderNo) || ''));
      if (res && res.stockTracked && mallState.orderProduct) {
        var stockLeft = Number(res.stockLeft);
        if (isFinite(stockLeft)) mallState.orderProduct.stock = Math.max(0, stockLeft);
      }
      renderMallOrderOverlay();
      if (ui.tab === 'mall') renderMall();
      loadMallOrders();
      loadMallCatalog(true);
      showToast('下单成功，订单号 ' + ((res && res.orderNo) || '已生成'));
    }).catch(function (err) {
      mallState.orderBusy = false;
      mallState.orderError = apiErrorText(err);
      if (err && err.code === 'mall_paused') {
        mallState.service = { status: 'paused', label: '暂停接单', note: '', acceptOrders: false };
      }
      renderMallOrderOverlay();
      if (ui.tab === 'mall') renderMall();
    });
  }

  function openMallQr(id) {
    if (!isLoggedIn()) {
      showToast('登录后才能查看收款码');
      switchTab('me');
      return;
    }
    var product = mallProductById(id);
    if (!product || !product.qrAvailable) { showToast('该商品暂未上传收款码'); return; }
    revokeMallQr();
    mallState.qrProduct = product;
    mallState.qrUrl = '';
    mallState.qrLoading = true;
    mallState.qrError = '';
    openOverlay('mallQr');
    renderMallQrOverlay();
    apiFetchBlob('/api/mall/products/' + encodeURIComponent(String(product.id)) + '/qr').then(function (blob) {
      if (!isOpen('mallQr') || !mallState.qrProduct || String(mallState.qrProduct.id) !== String(product.id)) {
        if (blob && blob.size === 0) { /* ignore */ }
        return;
      }
      mallState.qrUrl = URL.createObjectURL(blob);
      mallState.qrLoading = false;
      renderMallQrOverlay();
    }).catch(function (err) {
      if (!isOpen('mallQr') || !mallState.qrProduct || String(mallState.qrProduct.id) !== String(product.id)) return;
      mallState.qrLoading = false;
      mallState.qrError = apiErrorText(err);
      renderMallQrOverlay();
    });
  }

  function revokeMallQr() {
    if (mallState.qrUrl) {
      try { URL.revokeObjectURL(mallState.qrUrl); } catch (err) { /* ignore */ }
    }
    mallState.qrUrl = '';
  }

  function renderMallQrOverlay() {
    if (!isOpen('mallQr')) return;
    var body = $('#mallQrBody');
    if (!body) return;
    var product = mallState.qrProduct;
    var title = $('#mallQrTitle');
    if (title && product) title.textContent = '收款码 · ' + product.name;
    if (mallState.qrLoading) {
      body.innerHTML = '<div class="mini-empty">正在读取收款码…</div>';
    } else if (mallState.qrError) {
      body.innerHTML = '<div class="form-error" role="alert">' + esc(mallState.qrError) + '</div>' +
        '<button class="ghost-btn" type="button" data-action="mall-show-qr" data-id="' + esc(product ? product.id : '') + '">重试</button>';
    } else if (mallState.qrUrl) {
      body.innerHTML = '<div class="mall-qr-view"><img src="' + esc(mallState.qrUrl) + '" alt="' + esc(product ? product.name : '商品') + '微信/支付宝收款码"></div>' +
        '<p class="field-hint">支持用微信或支付宝扫码付款。付款前请核对收款方，付款完成后可在“我的订单”查看状态。</p>' +
        '<button class="primary-btn" type="button" data-action="mall-order" data-id="' + esc(product ? product.id : '') + '">下单登记</button>';
    } else {
      body.innerHTML = '<div class="mini-empty">暂无收款码。</div>';
    }
  }

  /* ---------- 在线客服 ---------- */
  function supportTime(value) {
    var text = shortDateTime(value);
    return text.length > 16 ? text.slice(5) : text;
  }

  function supportMessageHtml(message) {
    var role = message.role || 'ai';
    if (role === 'system') {
      return '<div class="support-msg system"><p>' + esc(message.content || '') + '</p></div>';
    }
    var who = ({ user: '我', admin: '人工客服', ai: 'AI 客服' })[role] || '客服';
    return '<div class="support-msg ' + esc(role) + '"><div class="support-msg-head">' + who +
      '<time>' + esc(supportTime(message.createdAt)) + '</time></div><p>' + esc(message.content || '') + '</p></div>';
  }

  function supportStatusHtml() {
    var status = supportState.status || 'ai';
    if (status === 'level2') status = 'human';
    var merchant = supportState.scope === 'merchant';
    var labels = merchant
      ? { ai: '商家客服', waiting: '等待商家客服', human: '商家客服已回复', closed: '已关闭' }
      : { ai: 'AI 客服', waiting: '等待人工客服', human: '人工客服处理中', closed: '已关闭' };
    var hints = {
      ai: merchant ? '这里是店铺客服，留言后商家上线会回复。' : 'AI 会先回答；需要管理员处理时可以转人工。',
      waiting: merchant ? '已留言，等待商家客服回复。' : '已转人工客服，请稍候，管理员会尽快回复。',
      human: merchant ? '商家客服已回复，请留在本页面查看。' : '人工客服正在处理，请留在本页面查看回复。',
      closed: '会话已关闭。发送新消息会重新开始咨询。'
    };
    var canHuman = !merchant && (status === 'ai' || status === 'closed');
    var choice = '';
    if (!merchant && supportState.scope === 'admin' && supportState.offlineChoice === 'choose') {
      choice = '<div class="support-offline-card" id="supportOfflineChoice">' +
        '<strong>人工客服已下班</strong>' +
        '<p>当前没有人工客服在线，请选择：</p>' +
        '<div class="support-offline-actions">' +
          '<button class="primary-btn small-primary" type="button" data-action="support-choose-ai">转 AI 客服</button>' +
          '<button class="ghost-btn small-btn" type="button" data-action="support-choose-feedback">提交反馈</button>' +
        '</div></div>';
    }
    return choice + '<div class="support-status-row"><span class="support-chip ' + esc(status) + '">' + esc(supportState.statusLabel || labels[status] || status) + '</span>' +
      (canHuman
        ? '<button class="ghost-btn small-btn" type="button" data-action="support-human"' + (supportState.requesting ? ' disabled' : '') + '>' +
          (supportState.requesting ? '请求中…' : '转人工客服') + '</button>'
        : '') +
      '</div><p class="support-status-hint">' + esc(hints[status] || '') + '</p>';
  }

  function supportContactFrom(res) {
    var contact = res && res.contact;
    if (!contact || typeof contact !== 'object') return supportState.contact;
    var humanContact = String(contact.humanContact || contact.expedite || '');
    var online = contact.humanOnline !== undefined ? !!contact.humanOnline : (res && res.humanOnline !== false);
    return {
      expedite: String(contact.expedite || humanContact),
      humanContact: humanContact,
      humanOnline: online,
      qrPath: String(contact.qrPath || '')
    };
  }

  function supportContactHtml() {
    if (supportState.scope === 'merchant') {
      return '<div class="support-contact-grid" id="supportContactBox" hidden></div>';
    }
    var contact = supportState.contact || {};
    var qr = String(contact.qrPath || '/support-contact-qr.png');
    qr = publicAssetUrl(qr);
    if (qr.indexOf('?') < 0) qr += '?v=2.8';
    var humanContact = String(contact.humanContact || contact.expedite || '');
    var online = contact.humanOnline !== false && supportState.humanOnline !== false;
    var html = '';
    if (humanContact) {
      if (online) {
        html += '<section class="support-contact-card">' +
          '<div class="support-contact-head"><strong>人工客服</strong><span class="support-contact-badge online">在线</span></div>' +
          '<div class="support-contact-body">' +
            '<img class="support-contact-qr" src="' + esc(qr) + '" alt="人工客服企业微信二维码" loading="lazy">' +
            '<p>' + esc(humanContact) + '</p>' +
          '</div></section>';
      } else {
        html += '<section class="support-contact-card offline">' +
          '<div class="support-contact-head"><strong>人工客服</strong><span class="support-contact-badge offline">已下班</span></div>' +
          '<p class="support-contact-off">人工客服当前已下班，请先留言，上线后会继续处理。</p>' +
        '</section>';
      }
    }
    return '<div class="support-contact-grid" id="supportContactBox"' + (html ? '' : ' hidden') + '>' + html + '</div>';
  }

  function scrollSupportChat(force) {
    var box = $('#supportMessages');
    if (!box) return;
    if (force || box.scrollHeight - box.scrollTop - box.clientHeight < 90) {
      box.scrollTop = box.scrollHeight;
    }
  }

  function renderSupportOverlay() {
    if (!isOpen('support')) return;
    var body = $('#supportBody');
    if (!body) return;
    var messages = supportState.messages || [];
    var merchant = supportState.scope === 'merchant';
    var emptyHint = merchant
      ? '你好，这里是店铺客服。请描述你的订单问题，商家上线后会回复你。'
      : '你好，我是玉城客服。可以咨询账号、认证、商城或记账问题。';
    body.innerHTML = '<div id="supportStatusBox">' + supportStatusHtml() + '</div>' +
      supportContactHtml() +
      '<div class="support-chat" id="supportMessages">' +
        (messages.length
          ? messages.map(supportMessageHtml).join('')
          : '<div class="support-msg ai"><div class="support-msg-head">' + (merchant ? '商家客服' : 'AI 客服') + '</div><p>' + emptyHint + '</p></div>') +
      '</div>' +
      (supportState.error ? '<div class="form-error" role="alert">' + esc(supportState.error) + '</div>' : '') +
      '<div class="support-composer">' +
        '<textarea class="field-input" id="supportInput" rows="2" maxlength="2000" placeholder="输入问题，例如：怎么转人工客服？">' + esc(supportState.draft || '') + '</textarea>' +
        '<button class="primary-btn" type="button" data-action="support-send"' + (supportState.sending ? ' disabled' : '') + '>' +
        (supportState.sending ? '发送中…' : '发送') + '</button>' +
      '</div>' +
      '<p class="field-hint">游客也可咨询；登录后会话会绑定账号。请勿发送密码、验证码或支付密码。</p>';
    var box = $('#supportMessages');
    if (box) box.scrollTop = box.scrollHeight;
  }

  function updateSupportUi(newMessages) {
    if (!supportState.open || !isOpen('support')) return;
    var statusBox = $('#supportStatusBox');
    if (statusBox) statusBox.innerHTML = supportStatusHtml();
    var contactBox = $('#supportContactBox');
    if (contactBox) contactBox.outerHTML = supportContactHtml();
    if (newMessages) {
      var box = $('#supportMessages');
      if (box) {
        box.innerHTML = supportState.messages.map(supportMessageHtml).join('');
        box.scrollTop = box.scrollHeight;
      }
    }
  }

  function supportCanPoll() {
    return supportState.open && isOpen('support') && !document.hidden &&
      (supportState.status === 'waiting' || supportState.status === 'human');
  }

  function clearSupportPoll() {
    if (supportState.pollTimer) {
      window.clearTimeout(supportState.pollTimer);
      supportState.pollTimer = null;
    }
  }

  function scheduleSupportPoll() {
    clearSupportPoll();
    if (!supportCanPoll() || supportState.pollLoading || supportState.sending || supportState.requesting) return;
    supportState.pollTimer = window.setTimeout(function () {
      supportState.pollTimer = null;
      if (!supportCanPoll()) return;
      loadSupportThread(false, true);
    }, 4000);
  }

  function loadSupportThread(initial, quiet) {
    if (!supportState.open) return Promise.resolve();
    if (!initial && (supportState.pollLoading || supportState.loading)) return Promise.resolve();
    if (!initial && (supportState.sending || supportState.requesting)) return Promise.resolve();
    var path = '/api/support/thread?clientId=' + encodeURIComponent(getDeviceId());
    if (supportState.scope === 'merchant') {
      path += '&scope=merchant&storeId=' + encodeURIComponent(String(supportState.storeId || 0));
    }
    if (!initial && supportState.lastMessageId) path += '&after=' + encodeURIComponent(String(supportState.lastMessageId));
    if (initial) supportState.loading = true;
    else supportState.pollLoading = true;
    return apiRequest('GET', path).then(function (res) {
      supportState.loading = false;
      supportState.pollLoading = false;
      if (!supportState.open) return;
      var incoming = Array.isArray(res && res.messages) ? res.messages : [];
      supportState.threadId = Number(res && res.threadId) || 0;
      supportState.status = String(res && res.status || 'ai') === 'level2' ? 'human' : String(res && res.status || 'ai');
      supportState.statusLabel = String(res && res.statusLabel || '');
      if (res && res.scope) supportState.scope = String(res.scope);
      if (res && res.storeId) supportState.storeId = Number(res.storeId) || supportState.storeId;
      if (res && res.store && res.store.name) supportState.storeName = String(res.store.name);
      if (res && res.humanOnline !== undefined) supportState.humanOnline = !!res.humanOnline;
      supportState.aiEnabled = res && res.aiEnabled !== false;
      supportState.contact = supportContactFrom(res);
      supportState.humanRequestedAt = String(res && res.humanRequestedAt || '');
      supportState.level2At = String(res && res.level2At || '');
      var hadMessages = supportState.messages.length;
      if (initial) {
        supportState.messages = incoming.slice();
      } else if (incoming.length) {
        var seen = {};
        supportState.messages.forEach(function (m) { if (m && m.id) seen[String(m.id)] = true; });
        incoming.forEach(function (m) { if (!m || !m.id || !seen[String(m.id)]) supportState.messages.push(m); });
      }
      if (supportState.messages.length) {
        var last = supportState.messages[supportState.messages.length - 1];
        if (last && last.id) supportState.lastMessageId = Number(last.id) || supportState.lastMessageId;
      }
      supportState.error = '';
      if (initial) renderSupportOverlay();
      else updateSupportUi(incoming.length > 0 || hadMessages === 0);
      scheduleSupportPoll();
    }).catch(function (err) {
      supportState.loading = false;
      supportState.pollLoading = false;
      if (!supportState.open) return;
      if (!quiet) {
        supportState.error = apiErrorText(err);
        renderSupportOverlay();
      } else {
        scheduleSupportPoll();
      }
    });
  }

  function openSupport() {
    clearSupportPoll();
    supportState.open = true;
    supportState.threadId = 0;
    supportState.status = 'ai';
    supportState.statusLabel = 'AI 客服';
    supportState.messages = [];
    supportState.lastMessageId = 0;
    supportState.draft = '';
    supportState.loading = false;
    supportState.sending = false;
    supportState.requesting = false;
    supportState.error = '';
    supportState.notice = '';
    supportState.pollLoading = false;
    supportState.humanRequestedAt = '';
    supportState.level2At = '';
    supportState.contact = { expedite: '', humanContact: '', humanOnline: true, qrPath: '' };
    supportState.scope = 'admin';
    supportState.storeId = 0;
    supportState.storeName = '';
    supportState.humanOnline = true;
    supportState.humanAvailable = true;
    supportState.offlineChoice = '';
    var title = $('#supportTitle');
    if (title) title.textContent = '在线客服';
    openOverlay('support');
    renderSupportOverlay();
    loadSupportThread(true, false);
  }

  function openStoreSupport(storeId, storeName) {
    clearSupportPoll();
    supportState.open = true;
    supportState.threadId = 0;
    supportState.scope = 'merchant';
    supportState.storeId = Number(storeId) || 0;
    supportState.storeName = String(storeName || '');
    supportState.status = 'waiting';
    supportState.statusLabel = '等待商家客服';
    supportState.messages = [];
    supportState.lastMessageId = 0;
    supportState.draft = '';
    supportState.loading = false;
    supportState.sending = false;
    supportState.requesting = false;
    supportState.error = '';
    supportState.notice = '';
    supportState.pollLoading = false;
    supportState.humanRequestedAt = '';
    supportState.level2At = '';
    supportState.contact = { expedite: '', humanContact: '', humanOnline: true, qrPath: '' };
    supportState.humanOnline = true;
    supportState.humanAvailable = true;
    supportState.offlineChoice = '';
    var title = $('#supportTitle');
    if (title) title.textContent = '联系商家客服' + (supportState.storeName ? ' · ' + supportState.storeName : '');
    openOverlay('support');
    renderSupportOverlay();
    loadSupportThread(true, false);
  }

  function sendSupportMessage() {
    if (supportState.sending || supportState.loading) return;
    var input = $('#supportInput');
    var content = String(input ? input.value : supportState.draft || '').trim();
    supportState.draft = content;
    if (!content) { showToast('请输入消息内容'); return; }
    if (content.length > 2000) { showToast('消息最多 2000 个字'); return; }
    supportState.sending = true;
    supportState.error = '';
    renderSupportOverlay();
    var payload = { clientId: getDeviceId(), content: content };
    if (supportState.scope === 'merchant') {
      payload.scope = 'merchant';
      payload.storeId = supportState.storeId;
    }
    apiRequest('POST', '/api/support/messages', payload).then(function (res) {
      supportState.sending = false;
      supportState.draft = '';
      supportState.threadId = Number(res && res.threadId) || supportState.threadId;
      supportState.status = String(res && res.status || 'ai') === 'level2' ? 'human' : String(res && res.status || 'ai');
      supportState.statusLabel = String(res && res.statusLabel || '');
      supportState.aiEnabled = res && res.aiEnabled !== false;
      supportState.contact = supportContactFrom(res);
      supportState.messages = Array.isArray(res && res.messages) ? res.messages.slice() : supportState.messages;
      if (supportState.messages.length) {
        var last = supportState.messages[supportState.messages.length - 1];
        if (last && last.id) supportState.lastMessageId = Number(last.id) || supportState.lastMessageId;
      }
      supportState.humanRequestedAt = String(res && res.humanRequestedAt || '');
      supportState.level2At = String(res && res.level2At || '');
      supportState.error = '';
      renderSupportOverlay();
      scheduleSupportPoll();
      var next = $('#supportInput');
      if (next) { try { next.focus(); } catch (err) { /* ignore */ } }
    }).catch(function (err) {
      supportState.sending = false;
      supportState.error = apiErrorText(err);
      renderSupportOverlay();
    });
  }

  function requestSupportHuman() {
    if (supportState.requesting || supportState.sending) return;
    if (supportState.scope === 'merchant') {
      showToast('商家客服请直接留言，上线后会回复');
      return;
    }
    var input = $('#supportInput');
    if (input) supportState.draft = String(input.value || '');
    supportState.requesting = true;
    supportState.error = '';
    updateSupportUi(false);
    apiRequest('POST', '/api/support/human', { clientId: getDeviceId() }).then(function (res) {
      supportState.requesting = false;
      supportState.threadId = Number(res && res.threadId) || supportState.threadId;
      supportState.status = String(res && res.status || 'waiting') === 'level2' ? 'human' : String(res && res.status || 'waiting');
      supportState.statusLabel = String(res && res.statusLabel || '');
      supportState.aiEnabled = res && res.aiEnabled !== false;
      supportState.contact = supportContactFrom(res);
      supportState.messages = Array.isArray(res && res.messages) ? res.messages.slice() : supportState.messages;
      if (supportState.messages.length) {
        var last = supportState.messages[supportState.messages.length - 1];
        if (last && last.id) supportState.lastMessageId = Number(last.id) || supportState.lastMessageId;
      }
      supportState.humanRequestedAt = String(res && res.humanRequestedAt || '');
      supportState.level2At = String(res && res.level2At || '');
      if (res && res.humanOnline !== undefined) supportState.humanOnline = !!res.humanOnline;
      if (res && res.humanAvailable === false) {
        supportState.humanAvailable = false;
        supportState.offlineChoice = 'choose';
        supportState.error = '';
        updateSupportUi(true);
        showToast('人工客服当前已下班，请选择 AI 客服或提交反馈');
        return;
      }
      supportState.humanAvailable = true;
      supportState.offlineChoice = '';
      supportState.error = '';
      updateSupportUi(true);
      scheduleSupportPoll();
      showToast('已提交人工客服请求');
    }).catch(function (err) {
      supportState.requesting = false;
      supportState.error = apiErrorText(err);
      renderSupportOverlay();
    });
  }

  function closeSupport() {
    clearSupportPoll();
    supportState.open = false;
    supportState.loading = false;
    supportState.sending = false;
    supportState.requesting = false;
    supportState.pollLoading = false;
    closeOverlay('support');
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
      '<p class="hint-text">网页版可在微信内直接打开，iPhone / iPad 也能使用；安卓在微信里下载 APK 时，请点右上角并选择「在浏览器打开」。</p>' +
      '</section>';
  }

  function copyTextFallback(text, okMessage) {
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

  function copyText(text, okMessage) {
    if (!text) return;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text).then(function () {
        showToast(okMessage || '已复制');
      }, function () {
        copyTextFallback(text, okMessage);
      });
      return;
    }
    copyTextFallback(text, okMessage);
  }

  function appShareUrl() {
    var url = meta.openUrl || OPEN_URL;
    if (url.indexOf('?') < 0) url += '?v=' + APP_VERSION;
    return url;
  }

  function shareAppLink() {
    var url = appShareUrl();
    if (window.__native && typeof window.__native.shareText === 'function') {
      try {
        window.__native.shareText('玉城 — 游戏在线下单与记账\n' + url);
        return;
      } catch (err) { /* fall through */ }
    }
    if (navigator.share) {
      navigator.share({ title: '玉城', text: '游戏在线下单与记账', url: url }).catch(function () {});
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
    html += renderMeOrdersHubHtml();
    html += renderMessagesSection();
    html += '<section class="me-section">' +
      '<div class="section-head"><h2>认证与权益</h2>' +
      '<button class="text-btn brand" type="button" data-action="open-verification">认证中心</button></div>' +
      '<div class="card auth-perk-card">' +
        '<div class="auth-perk-row"><span class="field-label">当前认证</span>' +
          (isLoggedIn() ? badgeHtml(auth.badge, auth.badgeLabel) : '<span class="muted">登录后查看</span>') + '</div>' +
        '<div class="auth-perk-row"><span class="field-label">VIP 权益</span><span>' + esc(vipText()) + '</span></div>' +
        '<p class="hint-text">申请打手 / 黄金 / 战神认证，需填写巅峰赛分数并由管理员审核。</p>' +
        '<p class="hint-text verify-rule-me">认证成功后需要参加考核，考核费 5.88 元/次；接单需每单缴纳押金，拒绝缴纳押金的只能接底层单。</p>' +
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

    if (hasBookkeepingAccess()) {
      html += '<section class="me-section">' +
        '<div class="section-head"><h2 class="coupon-heading">优惠券<span class="coupon-source-badge">代练通内部优惠券</span></h2>' +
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
    }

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
          '<span class="action-sub">只清空收入记录，保留接单人和优惠券</span></span>' +
          '<span class="action-chevron">' + ICONS.chevron + '</span>' +
        '</button>' +
        '<button class="action-row danger" type="button" data-action="reset-all">' +
          '<span class="action-icon">' + ICONS.reset + '</span>' +
          '<span class="action-info"><span class="action-title">恢复初始状态</span>' +
          '<span class="action-sub">清空全部，并恢复两位接单人的默认名称</span></span>' +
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
      '<div class="card list-card">' +
        '<button class="action-row" type="button" data-action="open-support">' +
        '<span class="action-icon">' + ICONS.chat + '</span>' +
        '<span class="action-info"><span class="action-title">在线客服</span>' +
        '<span class="action-sub">AI 客服先答复，必要时转人工</span></span>' +
        '<span class="action-chevron">' + ICONS.chevron + '</span></button>' +
        '<button class="action-row" type="button" data-action="open-feedback">' +
        '<span class="action-icon">' + ICONS.info + '</span>' +
        '<span class="action-info"><span class="action-title">提交反馈 / 查看回复</span>' +
        '<span class="action-sub">问题反馈、功能建议、账号或认证问题</span></span>' +
        '<span class="action-chevron">' + ICONS.chevron + '</span></button></div>' +
      '<p class="hint-text">反馈提交后会保留工单号；已解决的反馈 168 小时后自动清理。</p></section>';
    html += renderAboutSection();
    html += '<div class="about-card">' +
      '<div class="about-brand"><span class="brand-mark" aria-hidden="true">玉</span>玉城 v' + APP_VERSION + '</div>' +
      '游戏在线下单与记账 · 目前支持王者、超凡<br>等待更多商家入驻 · 代练推荐价由服务器按需提供 · 作者 xihayyy' +
      '</div>';

    $('#meContent').innerHTML = html;
    if (isLoggedIn() && !mallState.ordersLoaded && !mallState.loading) loadMallOrders();
    renderMeOrderCounts();
  }

  /* ---------- 页面切换 ---------- */
  function setActiveScreen(tab) {
    $$('.screen').forEach(function (screen) {
      var active = screen.getAttribute('data-screen') === tab;
      screen.classList.toggle('active', active);
      screen.hidden = !active;
    });
  }

  function renderTab(tab) {
    if ((tab === 'ledger' || tab === 'stats') && !hasBookkeepingAccess()) {
      if (ui.tab !== 'mall') switchTab('mall');
      return;
    }
    if (tab === 'ledger') renderLedger();
    else if (tab === 'stats') renderStats();
    else if (tab === 'market') renderMarket();
    else if (tab === 'mall') renderMall();
    else if (tab === 'orders') renderOrdersCenter();
    else if (tab === 'community') renderCommunity();
    else if (tab === 'me') renderMe();
  }

  function switchTab(tab) {
    if (tab !== 'ledger' && tab !== 'stats' && tab !== 'market' && tab !== 'me' && tab !== 'mall' && tab !== 'community' && tab !== 'orders') return;
    if ((tab === 'ledger' || tab === 'stats') && !hasBookkeepingAccess()) tab = 'mall';
    ui.tab = tab;
    var fab = $('#fabAdd');
    if (fab) fab.hidden = !hasBookkeepingAccess() || tab === 'mall' || tab === 'community' || tab === 'orders';
    setActiveScreen(tab);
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
    var list = marketPriceList();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === recordDraft.priceRefId) return list[i];
    }
    return null;
  }

  function marketPriceList() {
    return marketPrices.length ? marketPrices : (state.prices || []);
  }

  function loadMarketPricesForRecord() {
    if (marketPricesLoading) return;
    if (typeof window.fetch !== 'function') return;
    marketPricesLoading = true;
    apiRequest('GET', '/api/market/prices').then(function (res) {
      var items = res && Array.isArray(res.items) ? res.items : [];
      if (!items.length) return;
      marketPrices = items.map(function (item) {
        return {
          id: String(item.id || ''),
          service: String(item.service || ''),
          rank: String(item.rank || ''),
          unit: String(item.unit || '星'),
          minCents: Math.max(0, Math.round(Number(item.minCents) || 0)),
          maxCents: Math.max(0, Math.round(Number(item.maxCents) || 0)),
          note: String(item.note || '')
        };
      });
      marketPricesLoaded = true;
      if (isOpen('marketPicker')) renderMarketPicker();
      if (recordDraft) updateRecordLive();
    }).catch(function () {
      // 记账时网络不可用：继续使用本机已有推荐值，不阻断记账。
    }).then(function () {
      marketPricesLoading = false;
    });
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
    var html = '<p class="picker-hint">代练通内部优惠券：只抵扣手续费，最高抵到手续费为 0；同一单只能用一张。</p>';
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
    if (!hasBookkeepingAccess()) {
      showToast('记账功能仅对认证打手和管理员开放');
      return;
    }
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
    loadMarketPricesForRecord();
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
    var groups = groupPrices(marketPriceList());
    var html = '<button class="picker-none" type="button" data-pick-price=""><span>不指定项目</span>' +
      '<small>只记一笔王者代练</small></button>';
    if (!groups.length) {
      html += '<div class="picker-empty">' + (marketPricesLoading ? '正在从服务器读取代练推荐价…' : '暂时没有可用的服务器推荐价，请稍后再试。') + '</div>';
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
      var list = marketPriceList();
      for (var i = 0; i < list.length; i++) {
        if (list[i].id === priceId) { price = list[i]; break; }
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
      app: '玉城',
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
    var fileName = '玉城-备份-' + now.getFullYear() + L.pad2(now.getMonth() + 1) + L.pad2(now.getDate()) +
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
      text: '只清空收入记录。接单人名称和优惠券都会保留。' +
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
      text: '账单和优惠券都会清空；接单人名称恢复默认。' +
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
    } else if (name === 'support') {
      closeSupport();
    } else if (name === 'dispute') {
      closeOverlay('dispute');
      mallState.disputeOrderId = 0;
      mallState.disputeError = '';
    } else if (name === 'mallQr') {
      closeOverlay('mallQr');
      revokeMallQr();
      mallState.qrProduct = null;
      mallState.qrLoading = false;
      mallState.qrError = '';
    } else if (name === 'mallOrder') {
      closeOverlay('mallOrder');
      mallState.orderSuccess = null;
      mallState.orderError = '';
      revokeMallOrderQr();
    } else if (name === 'mallProduct') {
      closeOverlay('mallProduct');
      mallState.productDetailId = '';
      mallState.productDetail = null;
    } else if (name === 'mallCancel') {
      closeOverlay('mallCancel');
      mallState.cancelOrderId = 0;
      mallState.cancelReason = '';
      mallState.cancelDetail = '';
      mallState.cancelBusy = false;
      mallState.cancelError = '';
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
    if (isOpen('support')) { handleClose('support'); return true; }
    if (isOpen('dispute')) { handleClose('dispute'); return true; }
    if (isOpen('mallQr')) { handleClose('mallQr'); return true; }
    if (isOpen('mallReview')) { closeOverlay('mallReview'); return true; }
    if (isOpen('mallProduct')) { handleClose('mallProduct'); return true; }
    if (isOpen('mallCancel')) { handleClose('mallCancel'); return true; }
    if (isOpen('mallOrder')) { handleClose('mallOrder'); return true; }
    if (isOpen('record')) { requestCloseRecord(); return true; }
    if (isOpen('query')) { closeOverlay('query'); return true; }
    if (ui.tab === 'orders') { switchTab('me'); return true; }
    if (ui.tab !== 'mall') { switchTab('mall'); return true; }
    return false;
  }

  /* ---------- 事件 ---------- */
  function handleAction(action, trigger) {
    if (action === 'add-record') openRecord(null);
    else if (action === 'add-price') openMarketForm(null);
    else if (action === 'apply-ref') applyReferencePrice();
    else if (action === 'add-coupon') {
      if (!hasBookkeepingAccess()) { showToast('优惠券仅对认证打手和管理员开放'); return; }
      openCouponForm(null, !!(recordDraft && isOpen('record')));
    }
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
    else if (action === 'remove-verification-proof') removeVerificationProof();
    else if (action === 'open-post') openCommunityPost(trigger && trigger.getAttribute('data-post-id'));
    else if (action === 'community-back') backToCommunityList();
    else if (action === 'create-post') submitCommunityPost();
    else if (action === 'reply-post') submitCommunityReply();
    else if (action === 'delete-post') deleteCommunityPost();
    else if (action === 'cancel-post') { captureCommunityComposer(); communityState.composerOpen = false; communityState.error = ''; renderCommunity(); }
    else if (action === 'refresh-community') { communityState.loaded = false; communityState.error = ''; loadCommunityPosts(); }
    else if (action === 'toggle-mall-apply') toggleMallApply();
    else if (action === 'submit-mall-apply') submitMallApplication();
    else if (action === 'refresh-mall-catalog') refreshMallCatalog();
    else if (action === 'refresh-mall-orders') loadMallOrders();
    else if (action === 'orders-open') {
      mallState.orderFilter = String(trigger && trigger.getAttribute('data-filter') || 'all');
      switchTab('orders');
    }
    else if (action === 'orders-filter') {
      mallState.orderFilter = String(trigger && trigger.getAttribute('data-filter') || 'all');
      renderOrdersCenter();
    }
    else if (action === 'orders-back') switchTab('me');
    else if (action === 'mall-store-open') {
      mallState.activeStoreId = String(trigger && trigger.getAttribute('data-store-id') || '');
      mallState.activeCategory = '';
      renderMall();
    }
    else if (action === 'mall-store-back') {
      mallState.activeStoreId = '';
      mallState.activeCategory = '';
      renderMall();
    }
    else if (action === 'mall-category') {
      mallState.activeCategory = String(trigger && trigger.getAttribute('data-category') || '');
      renderMall();
    }
    else if (action === 'mall-contact-store') {
      openStoreSupport(trigger && trigger.getAttribute('data-store-id'), trigger && trigger.getAttribute('data-store-name'));
    }
    else if (action === 'mall-payment-submitted') runMallOrderAction(trigger && trigger.getAttribute('data-order-id'), 'payment-submitted');
    else if (action === 'mall-order-receive') runMallOrderAction(trigger && trigger.getAttribute('data-order-id'), 'receive');
    else if (action === 'mall-review-open') openMallReview(trigger && trigger.getAttribute('data-order-id'), trigger && trigger.getAttribute('data-product'));
    else if (action === 'mall-review-star') {
      mallState.reviewRating = Math.max(1, Math.min(5, Number(trigger && trigger.getAttribute('data-rating')) || 5));
      mallState.reviewError = '';
      renderMallReviewOverlay();
    }
    else if (action === 'mall-review-submit') submitMallReview();
    else if (action === 'mall-dispute-open') openDisputeOverlay(trigger && trigger.getAttribute('data-order-id'), trigger && trigger.getAttribute('data-product'));
    else if (action === 'mall-dispute-list') openDisputeList();
    else if (action === 'mall-dispute-view') openDisputeList();
    else if (action === 'submit-dispute') submitDispute();
    else if (action === 'dispute-remove-image') { captureDisputeInputs(); mallState.disputeImage = ''; renderDisputeOverlay(); }
    else if (action === 'submit-dispute-evidence') submitDisputeEvidence(trigger && trigger.getAttribute('data-dispute-id'));
    else if (action === 'mall-open-url') {
      var mallUrl = trigger && trigger.getAttribute('data-url');
      if (mallUrl && /^https:\/\//i.test(mallUrl)) openExternalUrl(mallUrl);
    }
    else if (action === 'mall-copy-url') {
      var copyMallUrl = trigger && trigger.getAttribute('data-url');
      if (copyMallUrl && /^https?:\/\//i.test(copyMallUrl)) {
        copyText(copyMallUrl, '付款链接已复制，请粘贴到浏览器或微信打开');
      }
    }
    else if (action === 'mall-order-qr-retry') {
      mallState.orderQrProductId = '';
      mallState.orderQrError = '';
      mallState.orderQrUrl = '';
      mallState.orderQrLoading = false;
      if (mallState.orderSuccess) {
        loadMallOrderQr(
          trigger && trigger.getAttribute('data-product-id') || mallState.orderSuccess.productId,
          trigger && trigger.getAttribute('data-order-id') || mallState.orderSuccess.id
        );
        renderMallOrderOverlay();
      }
    }
    else if (action === 'mall-show-qr') openMallQr(trigger && trigger.getAttribute('data-id'));
    else if (action === 'mall-product-view') openMallProductDetail(trigger && trigger.getAttribute('data-id'));
    else if (action === 'mall-cancel-open') openMallCancelOverlay(trigger && trigger.getAttribute('data-order-id'));
    else if (action === 'mall-cancel-submit') submitMallCancelOrder();
    else if (action === 'mall-order') {
      if (isOpen('mallProduct')) {
        closeOverlay('mallProduct');
        mallState.productDetailId = '';
        mallState.productDetail = null;
      }
      startMallOrder(trigger && trigger.getAttribute('data-id'));
    }
    else if (action === 'mall-order-close') handleClose('mallOrder');
    else if (action === 'submit-mall-order') submitMallOrder();
    else if (action === 'open-support') openSupport();
    else if (action === 'support-send') sendSupportMessage();
    else if (action === 'support-human') requestSupportHuman();
    else if (action === 'support-choose-ai') {
      supportState.offlineChoice = 'ai';
      supportState.humanAvailable = false;
      updateSupportUi(false);
      showToast('已切换到 AI 客服，可以直接发送消息');
    }
    else if (action === 'support-choose-feedback') {
      closeSupport();
      openFeedback();
    }
    else if (action === 'open-account') { switchTab('me'); var acct = $('#acctUser'); if (acct) { try { acct.focus(); } catch (err) { /* ignore */ } } }
    else if (action === 'switch-me') switchTab('me');
    else if (action === 'open-web') openExternalUrl(meta.webUrl || (PUBLIC_BASE_URL + '/'));
    else if (action === 'open-app-page') openExternalUrl(meta.openUrl || OPEN_URL);
    else if (action === 'copy-app-link') copyText(appShareUrl(), '分享链接已复制');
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
    overlays.mallProduct = $('#mallProductOverlay');
    overlays.mallCancel = $('#mallCancelOverlay');
    overlays.mallReview = $('#mallReviewOverlay');
    overlays.mallQr = $('#mallQrOverlay');
    overlays.support = $('#supportOverlay');
    overlays.dispute = $('#disputeOverlay');

    var mallOrderBody = $('#mallOrderBody');
    if (mallOrderBody) mallOrderBody.addEventListener('input', function (event) {
      if (event.target && event.target.id === 'mallOrderQty') updateMallOrderTotal();
    });
    var mallReviewBody = $('#mallReviewBody');
    if (mallReviewBody) mallReviewBody.addEventListener('input', function (event) {
      if (event.target && event.target.id === 'mallReviewContent') {
        mallState.reviewContent = event.target.value;
      }
    });
    var mallCancelBody = $('#mallCancelBody');
    if (mallCancelBody) {
      mallCancelBody.addEventListener('input', function (event) {
        if (event.target && event.target.id === 'mallCancelDetail') {
          mallState.cancelDetail = event.target.value;
        }
      });
      mallCancelBody.addEventListener('change', function (event) {
        var target = event.target;
        if (!target || target.name !== 'mallCancelReason') return;
        var detailEl = $('#mallCancelDetail');
        if (detailEl) mallState.cancelDetail = detailEl.value;
        mallState.cancelReason = String(target.value || '');
        mallState.cancelError = '';
        renderMallCancelOverlay();
      });
    }
    var mallContent = $('#mallContent');
    if (mallContent) mallContent.addEventListener('input', function (event) {
      if (!event.target || event.target.id !== 'mallSearch') return;
      mallState.search = event.target.value;
      var caret = event.target.selectionStart;
      renderMall();
      var input = $('#mallSearch');
      if (input) {
        try {
          input.focus();
          if (typeof caret === 'number') input.setSelectionRange(caret, caret);
        } catch (err) { /* ignore */ }
      }
    });
    var supportBody = $('#supportBody');
    if (supportBody) supportBody.addEventListener('input', function (event) {
      if (event.target && event.target.id === 'supportInput') supportState.draft = event.target.value;
    });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) clearSupportPoll();
      else if (supportState.open && isOpen('support')) scheduleSupportPoll();
    });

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
    document.addEventListener('click', function () { ensureOrderNotificationPermission(); });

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
      if (e.target && e.target.id === 'disputeImage') {
        handleDisputeImage(e.target, '');
        return;
      }
      if (e.target && e.target.getAttribute && e.target.getAttribute('data-dispute-image-input')) {
        handleDisputeImage(e.target, e.target.getAttribute('data-dispute-image-input'));
        return;
      }
      if (e.target && e.target.id === 'profileAvatarFile') {
        handleProfileAvatarFile(e.target);
        return;
      }
      if (e.target && e.target.id === 'verifyProof') {
        handleVerificationProof(e.target);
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
              ' 张优惠券和 ' + nextState.prices.length + ' 个本地参考项，并替换当前数据。' +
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
    window.addEventListener('pagehide', function () {
      accumulateUsage();
      flushUsage();
    });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') {
        flushPendingPush();
        accumulateUsage();
        flushUsage();
      } else if (isLoggedIn()) {
        usageTracker.lastTick = Date.now();
        schedulePoll(0);
      }
    });
  }

  function init() {
    blockLongPressSelectionMenu();
    if (hasNativeAppToken() && !appToken()) {
      lockNativeApp('当前安装包未能通过官方完整性校验。请从官方渠道下载最新版；校验失败时不能继续使用。');
      return;
    }
    restoreAuth();
    protectedAccessGranted = hasBookkeepingAccess();
    syncProtectedAccessUi(false);
    state = loadState();
    if (!state.users.some(function (user) { return user.id === ui.lastUser; })) {
      ui.lastUser = state.users[0].id;
    }
    var savedChannel = safeStorageGet(LAST_CHANNEL_KEY);
    if (savedChannel && L.CHANNELS.indexOf(savedChannel) >= 0) ui.lastChannel = savedChannel;
    bindEvents();
    installRiskReporters();
    previewMode = detectPreviewMode();
    if (!previewMode) loadGuestIdentity(false);
    window.__onBack = handleBack;
    window.__onUpdateResult = handleNativeUpdateResult;
    var entryTab = '';
    var pendingProduct = '';
    var pendingStore = '';
    try {
      if (window.URLSearchParams) {
        var params = new URLSearchParams(window.location.search || '');
        entryTab = String(params.get('tab') || '');
        pendingProduct = String(params.get('product') || '').trim();
        pendingStore = String(params.get('store') || '').trim();
      }
    } catch (err) { entryTab = ''; pendingProduct = ''; pendingStore = ''; }
    if (pendingProduct) {
      mallState.pendingOrderId = pendingProduct;
      mallState.pendingStoreId = pendingStore;
      entryTab = 'mall';
    }
    switchTab(entryTab === 'ledger' ? 'ledger' : 'mall');
    consumePendingMallOrder();
    refreshPerformanceState();
    if (window.__native && typeof window.__native.requestNotificationPermission === 'function') {
      window.setTimeout(ensureOrderNotificationPermission, 600);
    }
    loadMeta();
    loadAnnouncements();
    window.setTimeout(maybeAutoCheckUpdates, 900);
    window.setTimeout(maybePromptGuestApkDownload, 1800);
    window.setInterval(maybePromptGuestApkDownload, 5 * 60 * 1000);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) maybePromptGuestApkDownload();
    });
    if (isLoggedIn()) bootstrapExistingSession();
  }

  init();
})();
