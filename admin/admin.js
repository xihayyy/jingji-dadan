/* 鲸记·打单 管理端 v1.02 */
(function () {
  'use strict';

  var L = window.LedgerLogic;
  var AUTH_KEY = 'jingji.admin.auth.v1';
  var PAGE_SIZE = 50;
  var POLL_MS = 20000;

  var auth = { token: '', username: '', role: '' };
  var overview = null;
  var usersState = { items: [], total: 0, limit: PAGE_SIZE, offset: 0, viewer: null, classes: { all: 0, formal: 0, guest: 0, banned: 0 }, classFilter: 'all' };
  var feedbackState = { status: 'open', q: '', items: [], openCount: 0, resolvedCount: 0, retentionHours: 168, mailConfigured: false, seq: 0 };
  var verificationState = { status: 'pending', items: [], counts: {}, seq: 0 };
  var welfareState = { selected: null, results: [], items: [], mailConfigured: false, seq: 0 };
  var announcementState = { items: [], seq: 0 };
  var mallState = { tab: 'applications', apps: [], orders: [], counts: {}, seq: 0 };
  var view = 'dashboard';
  var currentUserId = null;
  var currentUser = null;
  var currentData = null;
  var listQuery = '';
  var listSeq = 0;
  var detailSeq = 0;
  var searchTimer = null;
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
    if (user && user.isFormal) return '<span class="chip brand">正式用户</span>';
    return '<span class="chip gold">游客未绑定</span>';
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

  function setNavActive() {
    var nav = $('#adminNav');
    if (!nav) return;
    var active = view === 'detail' ? 'dashboard' : view;
    Array.prototype.forEach.call(nav.querySelectorAll('[data-view]'), function (button) {
      var isActive = button.getAttribute('data-view') === active;
      button.classList.toggle('active', isActive);
      if (isActive) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
  }

  function switchView(next) {
    if (next === 'dashboard') { showDashboard(); return; }
    if (next === 'feedback') { showFeedback(); return; }
    if (next === 'verifications') { showVerifications(); return; }
    if (next === 'welfare') { showWelfare(); return; }
    if (next === 'announcements') { showAnnouncements(); return; }
    if (next === 'mall') { showMall(); return; }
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
        role: auth.role
      }));
    } catch (err) { /* ignore */ }
  }

  function clearAuth() {
    try { window.localStorage.removeItem(AUTH_KEY); } catch (err) { /* ignore */ }
  }

  function api(method, path, body) {
    var headers = { 'Accept': 'application/json' };
    if (auth.token) headers['Authorization'] = 'Bearer ' + auth.token;
    var init = { method: method, headers: headers, cache: 'no-store' };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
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

  function errorText(err) {
    if (err && err.offline) return '无法连接服务器，请检查网络';
    if (err && err.message) return err.message;
    return '操作失败，请稍后再试';
  }

  function showLogin(message) {
    window.clearTimeout(pollTimer);
    pollTimer = null;
    $('#loginView').hidden = false;
    $('#appView').hidden = true;
    setError($('#loginError'), message || '');
    var pass = $('#loginPass');
    if (pass) pass.value = '';
    window.setTimeout(function () {
      var target = $('#loginUser').value ? $('#loginPass') : $('#loginUser');
      if (target) {
        try { target.focus(); } catch (err) { /* ignore */ }
      }
    }, 40);
  }

  function showApp() {
    $('#loginView').hidden = true;
    $('#appView').hidden = false;
    updateWho();
  }

  function updateWho() {
    var el = $('#whoami');
    if (el) el.textContent = auth.username ? '管理员 · ' + auth.username : '';
  }

  function setLive(text) {
    var el = $('#liveStatus');
    if (el) el.textContent = text;
  }

  function expireSession() {
    auth = { token: '', username: '', role: '' };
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
  }

  function doLogout() {
    var token = auth.token;
    if (token) {
      fetch('/api/logout', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + token, 'Accept': 'application/json' }
      }).catch(function () {});
    }
    auth = { token: '', username: '', role: '' };
    clearAuth();
    resetState();
    showLogin('');
  }

  function submitLogin() {
    if (loginBusy) return;
    var username = String(($('#loginUser') || {}).value || '').trim();
    var password = String(($('#loginPass') || {}).value || '');
    var errorEl = $('#loginError');
    setError(errorEl, '');
    if (!username || !password) {
      setError(errorEl, '请输入管理员账号和密码');
      return;
    }
    loginBusy = true;
    var button = $('#loginBtn');
    if (button) {
      button.disabled = true;
      button.textContent = '正在登录…';
    }
    api('POST', '/api/login', { username: username, password: password }).then(function (res) {
      if (!res || !res.token) throw new Error('服务器返回异常');
      if (res.role !== 'admin') {
        throw new Error('这个账号不是管理员，不能登录管理端');
      }
      auth = { token: String(res.token), username: String(res.username || username), role: 'admin' };
      writeAuth();
      var pass = $('#loginPass');
      if (pass) pass.value = '';
      resetState();
      showApp();
      showDashboard();
    }).catch(function (err) {
      setError(errorEl, errorText(err));
    }).then(function () {
      loginBusy = false;
      if (button) {
        button.disabled = false;
        button.textContent = '登录管理端';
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
      return '<section class="panel"><div class="alert-empty"><span class="dot"></span>暂无预警，服务器运行正常。</div></section>';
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
    return '<section class="alert-panel">' +
      '<div class="panel-head">' +
        '<h2>管理员预警' + (unread > 0 ? ' <span class="tag danger">' + unread + ' 条未读</span>' : '') + '</h2>' +
        (unread > 0 ? '<button class="ghost-btn sm" type="button" data-action="read-alerts">全部标为已读</button>' : '') +
      '</div>' +
      '<div class="alert-list">' + rows + '</div>' +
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
        '<span class="tag neutral">设备注册限制</span>' +
      '</div>' +
      '<p class="panel-sub">限制同一台手机最多能注册几个账号，最高 10 次。修改后立即对新注册生效；已注册账号不受影响。</p>' +
      '<div class="data-limit-row">' +
        '<label for="deviceLimitInput">每台手机允许注册次数</label>' +
        '<div class="data-limit-control">' +
          '<input class="field-input" id="deviceLimitInput" type="number" min="1" max="10" inputmode="numeric" value="' + esc(limit) + '">' +
          '<button class="primary-btn sm" type="button" data-action="save-device-limit">保存</button>' +
        '</div>' +
      '</div>' +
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
      card('正式用户', String(Number(totals.formalUserCount) || 0), '已绑定邮箱的账号', ''),
      card('游客未绑定', String(Number(totals.guestUnboundCount) || 0), '未绑定邮箱的账号', 'warn'),
      card('已封禁账号', String(Number(totals.bannedCount) || 0), '封禁中的正式服账号', 'bad'),
      card('VIP 生效中', String(Number(totals.vipActiveCount) || 0), '新用户自动赠送 7 天', 'good'),
      card('已绑代练通', String(Number(totals.boundDlIdCount) || 0), '微信 ' + (Number(totals.boundWechatCount) || 0) + ' · 邮箱 ' + (Number(totals.boundEmailCount) || 0) + ' · 头像 ' + (Number(totals.avatarCount) || 0) + ' 位', ''),
      card('有效记录', String(Number(totals.recordCount) || 0), '作废记录 ' + (Number(totals.voidedCount) || 0) + ' 条', ''),
      card('净收入合计', money(totals.netCents), '订单收入 − 手续费 + 券抵扣', 'good'),
      card('订单收入合计', money(totals.amountCents), '所有有效记录', ''),
      card('手续费合计', money(totals.feeCents), '所有有效记录', ''),
      card('优惠券抵扣合计', money(totals.couponDeductionCents), '只抵扣手续费', 'warn'),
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
        '<p class="hero-eyebrow">鲸记·打单 · 管理端 1.02</p>' +
        '<h1>服务器数据总览</h1>' +
        '<p>查看服务器负荷、正式用户与游客账号、反馈、认证、福利和公告。页面每 20 秒自动刷新预警和概览；账号列表和详情请点「刷新」获取最新数据。</p>' +
      '</section>' +
      '<div id="alertArea"><div class="loading-card">正在加载管理员预警…</div></div>' +
      '<div id="statsArea"><div class="loading-card">正在加载服务器概览…</div></div>' +
      '<div id="dataArea"><div class="loading-card">正在加载数据管理信息…</div></div>' +
      '<section class="panel">' +
        '<div class="panel-head">' +
          '<h2>账号列表</h2>' +
          '<button class="ghost-btn sm" type="button" data-action="refresh-all">刷新</button>' +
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
    var classLabels = { all: '全部', formal: '正式用户', guest: '游客未绑定', banned: '已封禁' };
    var classTabs = '<div class="class-tabs" role="tablist" aria-label="账号分类">';
    ['all', 'formal', 'guest', 'banned'].forEach(function (key) {
      classTabs += '<button type="button" class="class-tab' + (currentClass === key ? ' active' : '') + '" data-action="user-class" data-class="' + key + '">' +
        esc(classLabels[key]) + ' <span>' + esc(Number(classes[key]) || 0) + '</span></button>';
    });
    classTabs += '</div>';
    var html = classTabs + '<div class="list-summary">' +
      '<span>共 ' + total + ' 个账号 · ' + esc(classLabels[currentClass] || '全部') + (listQuery ? ' · 搜索「' + esc(listQuery) + '」' : '') + '</span>' +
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
            '<span class="chip">数据版本 ' + esc(user.version) + '</span>' +
          '</div>' +
          '<div class="user-metrics">' +
            '<div class="user-metric"><span>有效记录</span><strong>' + esc(user.recordCount) + ' 笔</strong></div>' +
            '<div class="user-metric"><span>净收入</span><strong>' + esc(money(user.netCents)) + '</strong></div>' +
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
        '<p class="hero-eyebrow">鲸记·打单 · 管理端 1.02</p>' +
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
        '<p class="hero-eyebrow">鲸记·打单 · 管理端 1.02</p>' +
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
        (item.adminNote ? '<p class="panel-sub">管理员备注：' + esc(item.adminNote) + '</p>' : '') +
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

  function mailStatusLabel(status) {
    if (status === 'sent') return '邮件已发送';
    if (status === 'queued') return '邮件排队中';
    if (status === 'unconfigured') return '未配置 SMTP';
    if (status === 'failed') return '邮件发送失败';
    if (status === 'skipped') return '无邮箱，未发送';
    return '未要求邮件';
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
          '<span class="chip' + (item.emailStatus === 'unconfigured' || item.emailStatus === 'failed' ? ' danger-chip' : '') + '">' + esc(mailStatusLabel(item.emailStatus)) + '</span>' +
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
    if (overview && overview.mailConfigured === false) {
      return '<div class="callout warn">服务器尚未配置 SMTP 发信服务：站内消息和 VIP 福利会正常到账，但勾选“同时发送邮件”只会记录为「未配置 SMTP」，不会真正发出邮件。</div>';
    }
    if (overview && overview.mailConfigured === true) {
      return '<div class="callout good">服务器已配置 SMTP，发信任务会进入队列异步发送；投递结果可从下方发送记录查看。</div>';
    }
    return '';
  }

  function welfareShellHtml() {
    var selected = welfareState.selected;
    var mailChecked = overview && overview.mailConfigured === true ? ' checked' : '';
    return '<section class="hero">' +
        '<p class="hero-eyebrow">鲸记·打单 · 管理端 1.02</p>' +
        '<h1>发送福利</h1>' +
        '<p>可以搜索用户并选择，或从账号详情页点击「发送福利」；也可以向全服务器广播。福利会进入用户的消息中心，VIP 天数会直接累加。</p>' +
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
        '<label class="check-row"><input type="checkbox" id="welfareSendEmail"' + mailChecked + '> 同时发送邮件（需要在服务器配置 SMTP 发信）</label>' +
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
    loadOverview().then(function () {
      if (view !== 'welfare') return;
      var note = $('#welfareMailNote');
      if (note) note.innerHTML = welfareMailNote();
      var email = $('#welfareSendEmail');
      if (email) email.checked = !!(overview && overview.mailConfigured === true);
    }).catch(function () {});
    loadWelfareUsers();
    loadWelfareLog();
  }

  function sendWelfare() {
    var broadcastEl = $('#welfareBroadcast');
    var broadcast = !!(broadcastEl && broadcastEl.checked);
    var title = String(($('#welfareTitle') || {}).value || '').trim();
    var content = String(($('#welfareContent') || {}).value || '').trim();
    var vipDays = Number(($('#welfareVipDays') || {}).value || 0);
    var sendEmail = !!($('#welfareSendEmail') || {}).checked;
    if (!title) { toast('请填写福利标题'); return; }
    if (!content) { toast('请填写福利内容'); return; }
    if (!isFinite(vipDays) || vipDays < 0 || vipDays > 365) { toast('VIP 天数需在 0–365 天之间'); return; }
    if (!broadcast && !welfareState.selected) { toast('请先选择一个用户'); return; }
    var payload = {
      broadcast: broadcast,
      title: title,
      content: content,
      vipDays: Math.floor(vipDays),
      sendEmail: sendEmail
    };
    if (!broadcast) payload.userId = welfareState.selected.id;
    api('POST', '/api/admin/welfare', payload).then(function (res) {
      var queued = res.emailCounts ? Number(res.emailCounts.queued) || 0 : 0;
      var unconfigured = res.emailCounts ? Number(res.emailCounts.unconfigured) || 0 : 0;
      toast('已发送给 ' + res.recipientCount + ' 个账号；' +
        (unconfigured > 0 ? '邮件未配置 SMTP，未发出' : (queued > 0 ? '邮件已加入队列' : '未发送邮件')));
      loadWelfareLog();
      loadOverview().catch(function () {});
    }).catch(function (err) {
      toast(errorText(err));
    });
  }

  function announcementsShellHtml() {
    return '<section class="hero">' +
        '<p class="hero-eyebrow">鲸记·打单 · 管理端 1.02</p>' +
        '<h1>公告管理</h1>' +
        '<p>公告发布后会在用户端顶部横幅和消息中心显示；设置有效期后到期自动隐藏。</p>' +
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
    var orderCount = (mallState.orders || []).filter(function (o) { return o.status !== 'handled'; }).length;
    return '<button type="button" class="view-tab' + (mallState.tab === 'applications' ? ' active' : '') + '" data-action="mall-tab" data-tab="applications">合作入驻申请 <span>' + appCount + '</span></button>' +
      '<button type="button" class="view-tab' + (mallState.tab === 'orders' ? ' active' : '') + '" data-action="mall-tab" data-tab="orders">商城预约订单 <span>' + (mallState.orders || []).length + (orderCount ? ' · 待处理 ' + orderCount : '') + '</span></button>' +
    '';
  }

  function mallApplicationsHtml() {
    var items = mallState.apps || [];
    if (!items.length) return '<div class="empty-card">还没有合作入驻申请。用户可在用户端「商城 → 合作入驻申请」留下联系方式。</div>';
    return '<div class="feedback-list">' + items.map(function (item) {
      var user = item.user ? ('@' + esc(item.user.username) + ' ' + badgeHtml(item.user)) : '游客提交';
      return '<article class="feedback-card">' +
        '<div class="feedback-head"><div class="feedback-who"><strong>' + esc(item.name || '未填写名称') + '</strong> ' +
          '<span class="chip gold">' + esc(item.kind || '合作入驻') + '</span> ' +
          (item.status === 'handled' ? '<span class="chip brand">已处理</span>' : '<span class="chip danger-chip">待处理</span>') +
        '</div><div class="feedback-actions">' +
          '<button class="' + (item.status === 'handled' ? 'ghost-btn sm' : 'primary-btn sm') + '" type="button" data-action="mall-apply-handle" data-id="' + esc(item.id) + '" data-status="' + (item.status === 'handled' ? 'pending' : 'handled') + '">' +
          (item.status === 'handled' ? '恢复待处理' : '标记已处理') + '</button></div></div>' +
        '<p class="feedback-content"><b>联系方式：</b>' + esc(item.contact || '未填写') + '</p>' +
        (item.note ? '<p class="feedback-content"><b>合作说明：</b>' + esc(item.note) + '</p>' : '') +
        '<p class="panel-sub">提交账号：' + (item.user ? user : '游客') + ' · 提交时间：' + esc(fmtTime(item.createdAt)) +
          (item.handledAt ? ' · 处理时间：' + esc(fmtTime(item.handledAt)) : '') + '</p>' +
      '</article>';
    }).join('') + '</div>';
  }

  function mallOrdersHtml() {
    var items = mallState.orders || [];
    if (!items.length) return '<div class="empty-card">还没有商城预约订单。商城下单必须注册账号，订单不会写入代练账本。</div>';
    return '<div class="feedback-list">' + items.map(function (item) {
      var user = item.user ? ('@' + esc(item.user.username) + ' ' + badgeHtml(item.user)) : ('用户 #' + esc(item.userId));
      return '<article class="feedback-card">' +
        '<div class="feedback-head"><div class="feedback-who"><strong>' + esc(item.product || '商城预约') + '</strong> ' +
          '<span class="chip">数量 ' + esc(item.quantity || 0) + '</span> ' +
          (item.status === 'handled' ? '<span class="chip brand">已处理</span>' : '<span class="chip danger-chip">待处理</span>') +
        '</div><div class="feedback-actions">' +
          '<button class="' + (item.status === 'handled' ? 'ghost-btn sm' : 'primary-btn sm') + '" type="button" data-action="mall-order-handle" data-id="' + esc(item.id) + '" data-status="' + (item.status === 'handled' ? 'pending' : 'handled') + '">' +
          (item.status === 'handled' ? '恢复待处理' : '标记已处理') + '</button></div></div>' +
        '<p class="feedback-content"><b>下单账号：</b>' + user + ' · <b>联系方式：</b>' + esc(item.contact || '未填写') + '</p>' +
        (item.note ? '<p class="feedback-content"><b>备注：</b>' + esc(item.note) + '</p>' : '') +
        '<p class="panel-sub">提交时间：' + esc(fmtTime(item.createdAt)) +
          (item.handledAt ? ' · 处理时间：' + esc(fmtTime(item.handledAt)) : '') + '</p>' +
      '</article>';
    }).join('') + '</div>';
  }

  function mallAreaHtml() {
    return mallState.tab === 'orders' ? mallOrdersHtml() : mallApplicationsHtml();
  }

  function mallShellHtml() {
    return '<section class="page-head"><div><h1>商城管理</h1>' +
      '<p>查看用户提交的合作入驻申请和注册用户预约订单；联系方式只在这里展示，处理后可恢复待处理。</p></div>' +
      '<button class="primary-btn" type="button" data-action="refresh-mall">刷新</button></section>' +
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

  function handleAction(action, target) {
    if (action === 'switch-view') {
      switchView(target.getAttribute('data-view'));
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
    } else if (action === 'save-device-limit') {
      var limitInput = $('#deviceLimitInput');
      var limitValue = Number(limitInput ? limitInput.value : NaN);
      if (!isFinite(limitValue) || Math.floor(limitValue) !== limitValue || limitValue < 1 || limitValue > 10) {
        toast('设备注册上限需为 1–10 的整数');
        return;
      }
      api('PUT', '/api/admin/settings', { deviceRegistrationLimit: limitValue }).then(function (res) {
        if (overview) overview.deviceRegistrationLimit = Number(res.deviceRegistrationLimit) || limitValue;
        applyOverview();
        toast('设备注册上限已改为 ' + (Number(res.deviceRegistrationLimit) || limitValue) + ' 次');
      }).catch(function (err) { toast(errorText(err)); });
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
      mallState.tab = target.getAttribute('data-tab') === 'orders' ? 'orders' : 'applications';
      var tabs = $('#mallTabs'); if (tabs) tabs.innerHTML = mallTabsHtml();
      var area = $('#mallArea'); if (area) area.innerHTML = mallAreaHtml();
    } else if (action === 'refresh-mall') {
      loadMall();
      toast('正在刷新商城数据');
    } else if (action === 'mall-apply-handle') {
      handleMallItem('application', target.getAttribute('data-id'), target.getAttribute('data-status'));
    } else if (action === 'mall-order-handle') {
      handleMallItem('order', target.getAttribute('data-id'), target.getAttribute('data-status'));
    } else if (action === 'change-my-password') {
      openChangePasswordModal();
    } else if (action === 'logout') {
      doLogout();
    }
  }

  function bind() {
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
      }
    });

    document.addEventListener('change', function (event) {
      if (!event.target) return;
      if (event.target.id === 'welfareBroadcast') {
        var targetBox = $('#welfareTargetBox');
        if (targetBox) targetBox.hidden = !!event.target.checked;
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

  function init() {
    bind();
    var saved = readAuth();
    if (saved && typeof saved.token === 'string' && saved.token.length >= 20) {
      auth = {
        token: saved.token,
        username: String(saved.username || ''),
        role: String(saved.role || 'admin')
      };
      showApp();
      showDashboard();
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
        showDashboard();
        return true;
      }
      return false;
    } catch (err) {
      return false;
    }
  };

  init();
})();
