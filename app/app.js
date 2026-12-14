/* 鲸记·打单 —— 页面交互 */
(function () {
  'use strict';

  var L = window.LedgerLogic;
  var APP_VERSION = '1.2.0';
  var GITHUB_OWNER = 'xihayyy';
  var GITHUB_REPO = 'jingji-dadan';
  var GITHUB_REPO_URL = 'https://github.com/' + GITHUB_OWNER + '/' + GITHUB_REPO;
  var RELEASES_URL = GITHUB_REPO_URL + '/releases';
  var LATEST_RELEASE_API = 'https://api.github.com/repos/' + GITHUB_OWNER + '/' + GITHUB_REPO + '/releases/latest';
  var LICENSE_URL = GITHUB_REPO_URL + '/blob/main/LICENSE';
  var AUTO_UPDATE_KEY = 'jingji.autoUpdate';
  var LAST_UPDATE_CHECK_KEY = 'jingji.lastUpdateCheck';
  var LAST_CHANNEL_KEY = 'jingji.lastChannel';
  var UPDATE_INTERVAL = 24 * 60 * 60 * 1000;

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
  var queryDraft = { q: '', start: '', end: '', userId: '', channel: '' };
  var updateState = { checking: false, checked: false, latest: null, error: '', downloaded: false };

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
      return true;
    } catch (err) {
      showToast('保存失败：本机存储空间可能不足');
      return false;
    }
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
    $('#confirmTitle').textContent = options.title || '确认';
    $('#confirmText').textContent = options.text || '';
    var ok = $('#confirmOk');
    ok.textContent = options.okText || '确定';
    ok.classList.toggle('danger', !!options.danger);
    openOverlay('confirm');
  }

  function closeConfirm() {
    closeOverlay('confirm');
    confirmAction = null;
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
    tags += '<span class="record-tag channel-tag">' + esc(record.channel || '未标注') + '</span>';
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
    var html = '<section class="hero-card">' +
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
    if (queryDraft.start && record.date < queryDraft.start) return false;
    if (queryDraft.end && record.date > queryDraft.end) return false;
    var q = String(queryDraft.q || '').trim().toLowerCase();
    if (q) {
      var hay = [record.title, record.note, record.service, record.rank, record.couponName, record.channel]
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
    if (queryDraft.channel) bits.push('渠道「' + esc(queryDraft.channel) + '」');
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
    renderQueryResults();
    openOverlay('query');
  }

  function resetQuery() {
    queryDraft = { q: '', start: '', end: '', userId: '', channel: '' };
    syncQueryInputs();
    renderQueryUsers();
    renderQueryChannels();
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
    var html = '<header class="topbar plain"><div class="brand"><div class="brand-text">' +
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
    var notice = '<div class="market-notice">' + ICONS.info +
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
    var tag = String(release.tag_name || release.name || '').trim();
    var version = tag.replace(/^v/i, '');
    if (!L.parseVersion(version)) throw new Error('发布信息里没有版本号');
    var asset = findApkAsset(release.assets);
    var newer = L.compareVersions(version, APP_VERSION) > 0;
    updateState.latest = {
      version: version,
      tag: tag,
      name: String(release.name || tag),
      notes: String(release.body || ''),
      releaseUrl: String(release.html_url || RELEASES_URL),
      assetUrl: asset ? String(asset.browser_download_url) : '',
      assetName: asset ? String(asset.name || ('jingji-dadan-' + version + '.apk')) : '',
      publishedAt: String(release.published_at || '')
    };
    updateState.checked = true;
    updateState.checking = false;
    updateState.error = '';
    updateState.hasUpdate = newer && !!asset;
    updateState.noAsset = newer && !asset;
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
    window.fetch(LATEST_RELEASE_API, {
      method: 'GET',
      headers: { 'Accept': 'application/vnd.github+json' }
    }).then(function (response) {
      if (!response.ok) {
        if (response.status === 404) throw new Error('还没有发布版本');
        if (response.status === 403) throw new Error('GitHub 接口暂时受限，请稍后再试');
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
    var last = Number(safeStorageGet(LAST_UPDATE_CHECK_KEY)) || 0;
    if (Date.now() - last < UPDATE_INTERVAL) return;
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
    if (!updateState.checked) return '从 GitHub Releases 获取最新版本';
    if (updateState.hasUpdate) return '发现新版本 v' + updateState.latest.version;
    if (updateState.noAsset) return '已发布 v' + updateState.latest.version + '，但暂未找到 APK';
    return '已是最新版本 v' + APP_VERSION;
  }

  function updateResultHtml() {
    if (updateState.checking) {
      return '<div class="update-info">正在向 GitHub 查询最新版本…</div>';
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
        '，但还没有 APK 资源。可以去 <button class="text-btn brand inline-link" type="button" data-action="open-github">Releases</button> 看看。</div>';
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
          '<small>打开 App 后每天检查一次，只访问 GitHub</small></span>' +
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
      '<p class="hint-text">更新包从本项目的 GitHub Releases 下载；账本数据始终只保存在本机。</p>' +
      '</section>';
    return html;
  }

  /* ---------- 我的 ---------- */
  function renderMe() {
    var monthRecords = L.recordsInMonth(state.records, currentMonth);
    var monthTotal = L.summarize(monthRecords).netCents;
    var usage = L.couponUsage(state.records);
    var html = '';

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
          '<span class="action-sub">从 JSON 文件恢复，会替换当前数据</span></span>' +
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
      '<p class="hint-text">所有数据只保存在本机，不会上传网络。换手机前请先导出备份。</p>' +
      '</section>';

    html += renderAboutSection();
    html += '<div class="about-card">' +
      '<div class="about-brand"><span class="brand-mark" aria-hidden="true">王</span>鲸记·打单 v' + APP_VERSION + '</div>' +
      '只记王者代练收入 · 支持多位接单人分开记账<br>市场价为参考区间，非实时行情 · 作者 xihayyy' +
      '</div>';

    $('#meContent').innerHTML = html;
  }

  /* ---------- 页面切换 ---------- */
  function renderTab(tab) {
    if (tab === 'ledger') renderLedger();
    else if (tab === 'stats') renderStats();
    else if (tab === 'market') renderMarket();
    else if (tab === 'me') renderMe();
  }

  function switchTab(tab) {
    if (tab !== 'ledger' && tab !== 'stats' && tab !== 'market' && tab !== 'me') return;
    ui.tab = tab;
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
      rank: record.rank || '',
      service: record.service || '',
      unit: record.unit || '星',
      priceRefId: record.priceRefId || '',
      qty: String(record.qty || 1),
      amountExpr: record.amountExpr || L.centsToInput(record.amountCents),
      feeExpr: record.feeExpr || (record.feeCents ? L.centsToInput(record.feeCents) : ''),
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
    var feeRes = L.evalMoneyExpression(recordDraft.feeExpr);
    var coupons = selectableCoupons();
    var selectedCoupon = null;
    for (var i = 0; i < coupons.length; i++) {
      if (coupons[i].id === recordDraft.couponId) { selectedCoupon = coupons[i]; break; }
    }
    var amountOk = amountRes.ok && !amountRes.empty && amountRes.cents > 0;
    var feeOk = feeRes.ok && (feeRes.empty || feeRes.cents >= 0);
    var feeCents = feeRes.ok ? feeRes.cents : null;
    var deduction = 0;
    if (recordDraft.couponEnabled && selectedCoupon && feeOk && feeCents > 0) {
      deduction = Math.min(selectedCoupon.amountCents, feeCents);
    }
    var netCents = amountOk && feeOk ? amountRes.cents - feeCents + deduction : null;
    return {
      amountRes: amountRes,
      feeRes: feeRes,
      amountOk: amountOk,
      feeOk: feeOk,
      feeCents: feeCents,
      deduction: deduction,
      selectedCoupon: selectedCoupon,
      coupons: coupons,
      netCents: netCents
    };
  }

  function renderRecordSummary(stats) {
    var amountText = stats.amountRes.ok && !stats.amountRes.empty ? L.money(stats.amountRes.cents) : '—';
    var feeText = stats.feeRes.ok ? L.money(stats.feeCents) : '—';
    var couponText = stats.feeRes.ok ? L.money(stats.deduction) : '—';
    var netText = stats.netCents === null ? '—' : L.money(stats.netCents);
    var tip = '优惠券只抵扣手续费，不找零。';

    if (!stats.amountRes.ok) {
      tip = stats.amountRes.error || '本单收入算式有误。';
    } else if (stats.amountRes.empty) {
      tip = '请输入本单收入。';
    } else if (stats.amountRes.cents <= 0) {
      tip = '本单收入需要大于 0。';
    } else if (!stats.feeRes.ok) {
      tip = stats.feeRes.error || '手续费算式有误。';
    } else if (stats.feeRes.cents < 0) {
      tip = '手续费不能为负数。';
    } else if (stats.feeRes.cents > stats.amountRes.cents) {
      tip = '手续费高于本单收入，请检查。';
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
      tip = '本次没有使用优惠券。';
    }

    $('#recSummary').innerHTML =
      '<div class="summary-row"><span>本单收入</span><b>' + amountText + '</b></div>' +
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

  function titleHistoryItems() {
    var seen = {};
    var items = [];
    state.records.slice().sort(function (a, b) {
      var at = Math.max(Number(a.updatedAt) || 0, Number(a.createdAt) || 0);
      var bt = Math.max(Number(b.updatedAt) || 0, Number(b.createdAt) || 0);
      return bt - at;
    }).forEach(function (record) {
      var title = String(record.title || '').trim();
      if (!title || seen[title]) return;
      seen[title] = true;
      items.push(title);
    });
    return items;
  }

  function hideTitleHistory() {
    var panel = $('#recTitleHistory');
    if (!panel) return;
    panel.hidden = true;
    panel.innerHTML = '';
  }

  function renderTitleHistory(query) {
    var panel = $('#recTitleHistory');
    if (!panel) return;
    var q = String(query == null ? '' : query).trim().toLowerCase();
    var matches = titleHistoryItems().filter(function (title) {
      return !q || title.toLowerCase().indexOf(q) !== -1;
    });
    if (q) {
      matches.sort(function (a, b) {
        var aStarts = a.toLowerCase().indexOf(q) === 0 ? 0 : 1;
        var bStarts = b.toLowerCase().indexOf(q) === 0 ? 0 : 1;
        return aStarts - bStarts;
      });
    }
    matches = matches.slice(0, 8);
    if (!matches.length) {
      hideTitleHistory();
      return;
    }
    panel.hidden = false;
    panel.innerHTML = '<span class="title-history-label">' + (q ? '历史匹配' : '最近订单 / 客户') + '</span>' +
      '<div class="title-history-list">' + matches.map(function (title) {
        return '<button class="title-history-chip" type="button" data-title-history="' + esc(title) + '">' +
          esc(title) + '</button>';
      }).join('') + '</div>';
  }

  function pickTitleHistory(title) {
    if (!recordDraft) return;
    recordDraft.title = title;
    var input = $('#recTitle');
    if (input) input.value = title;
    markRecordDirty();
    hideTitleHistory();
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
    var list = selectableCoupons();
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
    setMoneyButton($('#recFeeExpr'), $('#recFeeResult'), recordDraft.feeExpr, '未填写（按 0 计）');
    $('#recCouponToggle').checked = !!recordDraft.couponEnabled;
    $('#recCouponBox').hidden = !recordDraft.couponEnabled;
    $('#recVoided').checked = !!recordDraft.voided;
    renderRecordSummary(computeRecordDraft());
    setError($('#recError'), '');
  }

  function renderRecordForm() {
    renderRecordUsers();
    $('#recDate').value = recordDraft.date;
    $('#recTitle').value = recordDraft.title;
    $('#recChannel').value = recordDraft.channel || '';
    $('#recQty').value = recordDraft.qty;
    $('#recNote').value = recordDraft.note;
    hideTitleHistory();
    renderRecordCoupons();
    $('#recVoidCard').hidden = !recordEditingId;
    updateRecordLive();
  }

  function openRecord(recordId) {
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
      rank: String(recordDraft.rank || '').trim(),
      service: String(recordDraft.service || '').trim(),
      unit: String(recordDraft.unit || '星').trim() || '星',
      priceRefId: recordDraft.priceRefId || '',
      qty: qty,
      amountCents: stats.amountRes.cents,
      amountExpr: L.normalizeExpression(recordDraft.amountExpr),
      feeCents: stats.feeCents,
      feeExpr: L.normalizeExpression(recordDraft.feeExpr),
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
    if (!stats.amountRes.ok) return '本单收入算式有误：' + (stats.amountRes.error || '请检查输入');
    if (stats.amountRes.empty) return '请输入本单收入';
    if (stats.amountRes.cents <= 0) return '本单收入需要大于 0';
    if (!stats.feeRes.ok) return '手续费算式有误：' + (stats.feeRes.error || '请检查输入');
    if (!stats.feeRes.empty && stats.feeRes.cents < 0) return '手续费不能为负数';
    if (stats.feeCents > stats.amountRes.cents) return '手续费不能高于本单收入';
    if (!(parseDraftQty() > 0)) return '数量需要是 1–99999 的整数';
    if (recordDraft.couponEnabled) {
      if (!stats.selectedCoupon) return '请选择一张优惠券，或者关闭「使用优惠券」';
      if (stats.feeCents === 0) return '没有手续费可抵扣，请关闭「使用优惠券」或填写手续费';
    }
    return '';
  }

  function showRecordError(message) {
    setError($('#recError'), message);
    var el = $('#recError');
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  function saveRecord() {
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
      title: '计算本单收入',
      expr: recordDraft.amountExpr,
      allowEmpty: false,
      onApply: function (expr) {
        recordDraft.amountExpr = expr;
        recordDirty = true;
        updateRecordLive();
      }
    });
  }

  function openFeeCalculator() {
    if (!recordDraft) return;
    openCalculator({
      title: '计算手续费',
      expr: recordDraft.feeExpr,
      allowEmpty: true,
      onApply: function (expr) {
        recordDraft.feeExpr = expr;
        recordDirty = true;
        updateRecordLive();
      }
    });
  }

  /* ---------- 市场价 ---------- */
  function openMarketForm(priceId, options) {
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
      records: state.records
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
    showConfirm({
      title: '清空全部账单？',
      text: '只清空收入记录。接单人名称、优惠券和市场价都会保留。建议先导出备份，清空后无法恢复。',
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
    showConfirm({
      title: '恢复初始状态？',
      text: '账单、优惠券和自定义市场价都会清空；接单人名称和示例市场价恢复默认。建议先导出备份，此操作无法恢复。',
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
    if (isOpen('record')) { requestCloseRecord(); return true; }
    if (isOpen('query')) { closeOverlay('query'); return true; }
    if (ui.tab !== 'ledger') { switchTab('ledger'); return true; }
    return false;
  }

  /* ---------- 事件 ---------- */
  function handleAction(action) {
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
    var userOption = target.closest('#recUsers [data-user-id]');
    if (userOption) {
      chooseRecordUser(userOption.getAttribute('data-user-id'));
      return;
    }
    var chooseCoupon = target.closest('[data-choose-coupon]');
    if (chooseCoupon) {
      chooseRecordCoupon(chooseCoupon.getAttribute('data-choose-coupon'));
      return;
    }
    var historyPick = target.closest('[data-title-history]');
    if (historyPick) {
      pickTitleHistory(historyPick.getAttribute('data-title-history'));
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
    var action = target.closest('[data-action]');
    if (action) handleAction(action.getAttribute('data-action'));
  }

  function applyFeeRate(rate) {
    if (!recordDraft) return;
    var stats = computeRecordDraft();
    if (!stats.amountRes.ok || stats.amountRes.empty || stats.amountRes.cents <= 0) {
      showToast('请先填写本单收入');
      return;
    }
    var fee = Math.round(stats.amountRes.cents * rate / 100);
    recordDraft.feeExpr = L.centsToInput(fee);
    markRecordDirty();
    updateRecordLive();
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

    $('#fabAdd').addEventListener('click', function () { openRecord(null); });
    $('#btnGoSettings').addEventListener('click', function () { switchTab('me'); });
    $('#btnAddPrice').addEventListener('click', function () { openMarketForm(null); });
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
    $('#recTitle').addEventListener('input', function (e) {
      if (!recordDraft) return;
      recordDraft.title = e.target.value;
      markRecordDirty();
      renderTitleHistory(e.target.value);
    });
    $('#recTitle').addEventListener('focus', function (e) {
      if (!recordDraft) return;
      renderTitleHistory(e.target.value);
    });
    $('#recTitle').addEventListener('blur', function () {
      window.setTimeout(hideTitleHistory, 180);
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
    $('#recFeeBtn').addEventListener('click', openFeeCalculator);
    $('#recFeePresets').addEventListener('click', function (e) {
      var button = e.target.closest('[data-fee-rate]');
      if (button) applyFeeRate(Number(button.getAttribute('data-fee-rate')));
    });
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

    $('#confirmCancel').addEventListener('click', closeConfirm);
    $('#confirmOk').addEventListener('click', function () {
      var action = confirmAction;
      closeConfirm();
      if (typeof action === 'function') action();
    });

    $('#importFile').addEventListener('change', function (e) {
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
              ' 张优惠券和 ' + nextState.prices.length + ' 个市场价，并替换当前数据。',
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
              showToast('备份已导入');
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
  }

  function init() {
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
    window.setTimeout(maybeAutoCheckUpdates, 900);
  }

  init();
})();
