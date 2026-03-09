/* Budget Tracker – client-side JS */
(function () {
  'use strict';

  var API = '/api/budget';

  /* ── Helpers ──────────────────────────────────────────────────────────── */
  function fmt(n) {
    var v = parseFloat(n) || 0;
    return (v < 0 ? '-$' : '$') + Math.abs(v).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function request(method, url, data, cb) {
    var xhr = new XMLHttpRequest();
    xhr.open(method, url);
    xhr.setRequestHeader('Content-Type', 'application/json');
    xhr.onload = function () {
      var json;
      try { json = JSON.parse(xhr.responseText); } catch (e) { json = {}; }
      if (xhr.status >= 200 && xhr.status < 300) { cb(null, json); }
      else { cb(new Error(json.error || 'Request failed')); }
    };
    xhr.onerror = function () { cb(new Error('Network error')); };
    xhr.send(data ? JSON.stringify(data) : null);
  }

  function get(url, cb)            { request('GET',    url, null, cb); }
  function post(url, data, cb)     { request('POST',   url, data, cb); }
  function put(url, data, cb)      { request('PUT',    url, data, cb); }
  function del(url, cb)            { request('DELETE', url, null, cb); }

  function el(id)   { return document.getElementById(id); }
  function qs(sel)  { return document.querySelector(sel); }
  function qsa(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }

  /* ── Tab switching ────────────────────────────────────────────────────── */
  qsa('.bt-tab').forEach(function (btn) {
    btn.addEventListener('click', function () {
      qsa('.bt-tab').forEach(function (b) { b.classList.remove('active'); });
      qsa('.bt-section').forEach(function (s) { s.classList.remove('active'); });
      btn.classList.add('active');
      el('tab-' + btn.dataset.tab).classList.add('active');
    });
  });

  /* ── CALENDAR ─────────────────────────────────────────────────────────── */
  var calYear, calMonth;
  var MONTH_NAMES = ['January','February','March','April','May','June',
                     'July','August','September','October','November','December'];
  var DAY_NAMES   = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

  function initCalendar() {
    var now = new Date();
    calYear  = now.getFullYear();
    calMonth = now.getMonth() + 1;
    loadCalendar();
  }

  el('cal-prev').addEventListener('click', function () {
    calMonth--;
    if (calMonth < 1) { calMonth = 12; calYear--; }
    loadCalendar();
  });
  el('cal-next').addEventListener('click', function () {
    calMonth++;
    if (calMonth > 12) { calMonth = 1; calYear++; }
    loadCalendar();
  });
  el('detail-close').addEventListener('click', function () {
    el('day-detail').style.display = 'none';
  });
  el('day-detail').addEventListener('click', function (e) {
    if (e.target === this) this.style.display = 'none';
  });

  function loadCalendar() {
    el('cal-title').textContent = MONTH_NAMES[calMonth - 1] + ' ' + calYear;
    get(API + '/calendar?year=' + calYear + '&month=' + calMonth, function (err, data) {
      if (err) { el('cal-grid').textContent = 'Error loading calendar.'; return; }
      renderCalendar(data);
    });
  }

  function renderCalendar(data) {
    var grid = el('cal-grid');
    grid.innerHTML = '';

    // Day headers
    DAY_NAMES.forEach(function (d) {
      var h = document.createElement('div');
      h.className = 'bt-cal-day-header';
      h.textContent = d;
      grid.appendChild(h);
    });

    var now = new Date();
    var todayY = now.getFullYear(), todayM = now.getMonth() + 1, todayD = now.getDate();

    // Blank cells for first day of month
    var firstDow = new Date(calYear, calMonth - 1, 1).getDay();
    for (var i = 0; i < firstDow; i++) {
      var blank = document.createElement('div');
      blank.className = 'bt-cal-day empty';
      grid.appendChild(blank);
    }

    var endBalance  = 0;
    var todayBalance = null;

    data.days.forEach(function (d) {
      endBalance = d.balance;
      var isToday = (calYear === todayY && calMonth === todayM && d.day === todayD);
      if (isToday) todayBalance = d.balance;

      var cell = document.createElement('div');
      cell.className = 'bt-cal-day' + (isToday ? ' today' : '');

      var numEl = document.createElement('div');
      numEl.className = 'bt-day-num';
      numEl.textContent = d.day;
      cell.appendChild(numEl);

      var balEl = document.createElement('div');
      balEl.className = 'bt-day-balance ' + (d.balance >= 0 ? 'positive' : 'negative');
      balEl.textContent = fmt(d.balance);
      cell.appendChild(balEl);

      var eventsEl = document.createElement('div');
      eventsEl.className = 'bt-day-events';
      d.events.forEach(function (ev) {
        var evEl = document.createElement('div');
        evEl.className = 'bt-day-event ' + ev.type;
        evEl.textContent = (ev.type === 'income' ? '+' : '') + ev.name;
        eventsEl.appendChild(evEl);
      });
      cell.appendChild(eventsEl);

      cell.addEventListener('click', function () { showDayDetail(d); });
      grid.appendChild(cell);
    });

    // Summary bar
    el('sum-start').textContent = fmt(data.startingBalance);
    el('sum-start').className   = 'bt-amount ' + (data.startingBalance >= 0 ? 'positive' : 'negative');
    el('sum-end').textContent   = fmt(endBalance);
    el('sum-end').className     = 'bt-amount ' + (endBalance >= 0 ? 'positive' : 'negative');
    if (todayBalance !== null) {
      el('sum-today').textContent = fmt(todayBalance);
      el('sum-today').className   = 'bt-amount ' + (todayBalance >= 0 ? 'positive' : 'negative');
    } else {
      el('sum-today').textContent = '—';
      el('sum-today').className   = 'bt-amount';
    }
  }

  function showDayDetail(d) {
    el('detail-date').textContent    = MONTH_NAMES[calMonth - 1] + ' ' + d.day + ', ' + calYear;
    el('detail-balance').textContent = fmt(d.balance);

    var tbody = qs('#detail-events tbody');
    tbody.innerHTML = '';

    if (d.events.length === 0) {
      el('detail-events').style.display = 'none';
      el('detail-empty').style.display  = '';
    } else {
      el('detail-events').style.display = '';
      el('detail-empty').style.display  = 'none';
      d.events.forEach(function (ev) {
        var tr = document.createElement('tr');
        tr.innerHTML =
          '<td><span class="bt-badge">' + ev.type + '</span></td>' +
          '<td>' + ev.name + '</td>' +
          '<td>' + fmt(ev.amount) + '</td>';
        tbody.appendChild(tr);
      });
    }

    el('day-detail').style.display = 'flex';
  }

  /* ── INCOME ───────────────────────────────────────────────────────────── */
  var incomeData = [];

  function loadIncome() {
    get(API + '/income', function (err, data) {
      if (err) return;
      incomeData = data;
      renderIncomeTable();
    });
  }

  function renderIncomeTable() {
    var tbody = el('income-tbody');
    tbody.innerHTML = '';
    if (!incomeData.length) {
      tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:#718096">No income sources yet.</td></tr>';
      return;
    }
    incomeData.forEach(function (item) {
      var tr = document.createElement('tr');
      tr.innerHTML =
        '<td>' + esc(item.name) + '</td>' +
        '<td>' + fmt(item.amount) + '</td>' +
        '<td>' + esc(item.frequency) + '</td>' +
        '<td>' + (item.dayOfMonth || '—') + '</td>' +
        '<td>' +
          '<button class="bt-btn-edit" data-id="' + item._id + '">Edit</button> ' +
          '<button class="bt-btn-danger" data-id="' + item._id + '">Delete</button>' +
        '</td>';
      tbody.appendChild(tr);
    });

    qsa('#income-tbody .bt-btn-edit').forEach(function (btn) {
      btn.addEventListener('click', function () { openIncomeForm(btn.dataset.id); });
    });
    qsa('#income-tbody .bt-btn-danger').forEach(function (btn) {
      btn.addEventListener('click', function () { deleteIncome(btn.dataset.id); });
    });
  }

  el('income-add-btn').addEventListener('click', function () { openIncomeForm(null); });
  el('income-cancel').addEventListener('click', function () {
    el('income-form-wrap').style.display = 'none';
  });

  function openIncomeForm(id) {
    el('income-form').reset();
    el('income-id').value = '';
    el('income-form-title').textContent = id ? 'Edit Income' : 'Add Income';
    if (id) {
      var item = incomeData.find(function (i) { return i._id === id; });
      if (item) {
        el('income-id').value        = item._id;
        el('income-name').value      = item.name;
        el('income-amount').value    = item.amount;
        el('income-frequency').value = item.frequency;
        el('income-day').value       = item.dayOfMonth;
      }
    }
    el('income-form-wrap').style.display = '';
    el('income-name').focus();
  }

  el('income-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var id = el('income-id').value;
    var payload = {
      name:       el('income-name').value,
      amount:     parseFloat(el('income-amount').value),
      frequency:  el('income-frequency').value,
      dayOfMonth: parseInt(el('income-day').value)
    };
    var done = function (err) {
      if (err) return alert('Error saving income: ' + err.message);
      el('income-form-wrap').style.display = 'none';
      loadIncome();
      loadCalendar();
    };
    if (id) { put(API + '/income/' + id, payload, done); }
    else     { post(API + '/income', payload, done); }
  });

  function deleteIncome(id) {
    if (!confirm('Delete this income source?')) return;
    del(API + '/income/' + id, function (err) {
      if (err) return alert('Error: ' + err.message);
      loadIncome();
      loadCalendar();
    });
  }

  /* ── BILLS ────────────────────────────────────────────────────────────── */
  var billsData = [];

  function loadBills() {
    get(API + '/bills', function (err, data) {
      if (err) return;
      billsData = data;
      renderBillsTable();
    });
  }

  function renderBillsTable() {
    var tbody = el('bills-tbody');
    tbody.innerHTML = '';
    if (!billsData.length) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:#718096">No bills yet.</td></tr>';
      return;
    }
    billsData.forEach(function (item) {
      var tr = document.createElement('tr');
      tr.innerHTML =
        '<td>' + esc(item.name) + '</td>' +
        '<td>' + fmt(item.amount) + '</td>' +
        '<td>' + (item.dueDay || '—') + '</td>' +
        '<td><span class="bt-badge">' + esc(item.category || '') + '</span></td>' +
        '<td>' + (item.emailReminder ? '&#10003; ' + (item.reminderDays || 3) + 'd' : '—') + '</td>' +
        '<td>' + (item.active !== false ? '<span style="color:#276749">&#10003;</span>' : '<span style="color:#c53030">&#10007;</span>') + '</td>' +
        '<td>' +
          '<button class="bt-btn-edit" data-id="' + item._id + '">Edit</button> ' +
          '<button class="bt-btn-danger" data-id="' + item._id + '">Delete</button>' +
        '</td>';
      tbody.appendChild(tr);
    });

    qsa('#bills-tbody .bt-btn-edit').forEach(function (btn) {
      btn.addEventListener('click', function () { openBillsForm(btn.dataset.id); });
    });
    qsa('#bills-tbody .bt-btn-danger').forEach(function (btn) {
      btn.addEventListener('click', function () { deleteBill(btn.dataset.id); });
    });
  }

  el('bills-add-btn').addEventListener('click', function () { openBillsForm(null); });
  el('bills-cancel').addEventListener('click', function () {
    el('bills-form-wrap').style.display = 'none';
  });

  el('bills-reminder').addEventListener('change', function () {
    el('bills-reminder-days-row').style.display = this.checked ? '' : 'none';
  });

  function openBillsForm(id) {
    el('bills-form').reset();
    el('bills-id').value = '';
    el('bills-reminder-days-row').style.display = 'none';
    el('bills-form-title').textContent = id ? 'Edit Bill' : 'Add Bill';
    if (id) {
      var item = billsData.find(function (i) { return i._id === id; });
      if (item) {
        el('bills-id').value             = item._id;
        el('bills-name').value           = item.name;
        el('bills-amount').value         = item.amount;
        el('bills-dueday').value         = item.dueDay;
        el('bills-category').value       = item.category || 'Other';
        el('bills-reminder').checked     = !!item.emailReminder;
        el('bills-reminder-days').value  = item.reminderDays || 3;
        el('bills-active').checked       = item.active !== false;
        el('bills-reminder-days-row').style.display = item.emailReminder ? '' : 'none';
      }
    } else {
      el('bills-active').checked = true;
    }
    el('bills-form-wrap').style.display = '';
    el('bills-name').focus();
  }

  el('bills-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var id = el('bills-id').value;
    var payload = {
      name:          el('bills-name').value,
      amount:        parseFloat(el('bills-amount').value),
      dueDay:        parseInt(el('bills-dueday').value),
      category:      el('bills-category').value,
      emailReminder: el('bills-reminder').checked,
      reminderDays:  parseInt(el('bills-reminder-days').value) || 3,
      active:        el('bills-active').checked
    };
    var done = function (err) {
      if (err) return alert('Error saving bill: ' + err.message);
      el('bills-form-wrap').style.display = 'none';
      loadBills();
      loadCalendar();
    };
    if (id) { put(API + '/bills/' + id, payload, done); }
    else     { post(API + '/bills', payload, done); }
  });

  function deleteBill(id) {
    if (!confirm('Delete this bill?')) return;
    del(API + '/bills/' + id, function (err) {
      if (err) return alert('Error: ' + err.message);
      loadBills();
      loadCalendar();
    });
  }

  /* ── SAVINGS ──────────────────────────────────────────────────────────── */
  var savingsData = [];

  function loadSavings() {
    get(API + '/savings', function (err, data) {
      if (err) return;
      savingsData = data;
      renderSavingsCards();
    });
  }

  function renderSavingsCards() {
    var container = el('savings-cards');
    container.innerHTML = '';
    if (!savingsData.length) {
      container.innerHTML = '<p style="color:#718096">No savings accounts yet.</p>';
      return;
    }
    savingsData.forEach(function (item) {
      var pct = item.goalAmount > 0
        ? Math.min(100, Math.round((item.currentBalance / item.goalAmount) * 100))
        : 0;

      var card = document.createElement('div');
      card.className = 'bt-savings-card';
      card.innerHTML =
        '<h3>' + esc(item.name) + '</h3>' +
        '<div style="font-size:1.3rem;font-weight:700;color:#2d3748">' + fmt(item.currentBalance) + '</div>' +
        (item.goalAmount > 0
          ? '<div class="bt-progress-bar"><div class="bt-progress-fill" style="width:' + pct + '%"></div></div>' +
            '<div class="bt-savings-meta">Goal: ' + fmt(item.goalAmount) + ' &nbsp;|&nbsp; ' + pct + '% complete</div>'
          : '') +
        (item.monthlyContribution > 0
          ? '<div class="bt-savings-meta">Monthly contribution: ' + fmt(item.monthlyContribution) + '</div>'
          : '') +
        '<div class="bt-savings-card-actions">' +
          '<button class="bt-btn-edit" data-id="' + item._id + '">Edit</button>' +
          '<button class="bt-btn-danger" data-id="' + item._id + '">Delete</button>' +
        '</div>';
      container.appendChild(card);
    });

    qsa('.bt-savings-card .bt-btn-edit').forEach(function (btn) {
      btn.addEventListener('click', function () { openSavingsForm(btn.dataset.id); });
    });
    qsa('.bt-savings-card .bt-btn-danger').forEach(function (btn) {
      btn.addEventListener('click', function () { deleteSavings(btn.dataset.id); });
    });
  }

  el('savings-add-btn').addEventListener('click', function () { openSavingsForm(null); });
  el('savings-cancel').addEventListener('click', function () {
    el('savings-form-wrap').style.display = 'none';
  });

  function openSavingsForm(id) {
    el('savings-form').reset();
    el('savings-id').value = '';
    el('savings-form-title').textContent = id ? 'Edit Account' : 'Add Savings Account';
    if (id) {
      var item = savingsData.find(function (i) { return i._id === id; });
      if (item) {
        el('savings-id').value           = item._id;
        el('savings-name').value         = item.name;
        el('savings-balance').value      = item.currentBalance;
        el('savings-goal').value         = item.goalAmount || '';
        el('savings-contribution').value = item.monthlyContribution || '';
      }
    }
    el('savings-form-wrap').style.display = '';
    el('savings-name').focus();
  }

  el('savings-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var id = el('savings-id').value;
    var payload = {
      name:                esc(el('savings-name').value),
      currentBalance:      parseFloat(el('savings-balance').value) || 0,
      goalAmount:          parseFloat(el('savings-goal').value) || 0,
      monthlyContribution: parseFloat(el('savings-contribution').value) || 0
    };
    var done = function (err) {
      if (err) return alert('Error saving account: ' + err.message);
      el('savings-form-wrap').style.display = 'none';
      loadSavings();
      loadCalendar();
    };
    if (id) { put(API + '/savings/' + id, payload, done); }
    else     { post(API + '/savings', payload, done); }
  });

  function deleteSavings(id) {
    if (!confirm('Delete this savings account?')) return;
    del(API + '/savings/' + id, function (err) {
      if (err) return alert('Error: ' + err.message);
      loadSavings();
      loadCalendar();
    });
  }

  /* ── SETTINGS ─────────────────────────────────────────────────────────── */
  function loadSettings() {
    get(API + '/settings', function (err, data) {
      if (err) return;
      if (data.startingBalance !== undefined) el('settings-balance').value = data.startingBalance;
      if (data.emailAddress)                  el('settings-email').value   = data.emailAddress;
    });
  }

  el('settings-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var payload = {
      startingBalance: parseFloat(el('settings-balance').value) || 0,
      emailAddress:    el('settings-email').value
    };
    post(API + '/settings', payload, function (err) {
      if (err) return alert('Error saving settings: ' + err.message);
      var toast = el('settings-saved');
      toast.style.display = '';
      setTimeout(function () { toast.style.display = 'none'; }, 2500);
      loadCalendar(); // refresh calendar with new starting balance
    });
  });

  /* ── Escape HTML ──────────────────────────────────────────────────────── */
  function esc(str) {
    return String(str || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  /* ── Bootstrap ────────────────────────────────────────────────────────── */
  loadSettings();
  loadIncome();
  loadBills();
  loadSavings();
  initCalendar();

}());
