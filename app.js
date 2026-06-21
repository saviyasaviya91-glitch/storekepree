/* ═══════════════════════════════════════════════════════════
   STOCK KEEPER — app.js (Firebase Firestore edition)
   All data persists to Firestore (collections:
   items / entries / expenses / history) and syncs in real time.
═══════════════════════════════════════════════════════════ */
'use strict';

/* ──────────────────────────────────────
   1. DATA LAYER — Firestore-backed cache
────────────────────────────────────── */
const SK_CACHE = { items: [], entries: [], expenses: [], history: [] };
let   SK_READY = { items: false, entries: false, expenses: false, history: false };
let   CURRENT_PAGE = 'dashboard';

const SK = {
  load(key, def = []) { return SK_CACHE[key] ?? def; },
  get items()    { return SK_CACHE.items; },
  get entries()  { return SK_CACHE.entries; },
  get expenses() { return SK_CACHE.expenses; },

  /* Diff old vs new array → batch upsert + delete in Firestore */
  async _sync(name, newArr) {
    const oldArr = SK_CACHE[name] || [];
    const newIds = new Set(newArr.map(x => x.id));
    SK_CACHE[name] = newArr; // optimistic local update
    try {
      const col = db.collection(name);
      const batch = db.batch();
      for (const it of newArr) {
        if (!it.id) it.id = uid();
        batch.set(col.doc(String(it.id)), { ...it });
      }
      for (const it of oldArr) {
        if (it.id && !newIds.has(it.id)) batch.delete(col.doc(String(it.id)));
      }
      await batch.commit();
    } catch (err) {
      console.error('Firestore sync failed for', name, err);
      toast('Cloud save failed — check internet.', 'error');
    }
  },
  saveItems   (d) { return this._sync('items',    d); },
  saveEntries (d) { return this._sync('entries',  d); },
  saveExpenses(d) { return this._sync('expenses', d); },
  save        (k, d) { return this._sync(k, d); },
};

/* ──────────────────────────────────────
   2. UTILITIES
────────────────────────────────────── */
const uid   = () => Date.now().toString(36) + Math.random().toString(36).slice(2);
const fmt   = (n) => 'Rs. ' + Number(n).toFixed(2);
const today = () => new Date().toISOString().slice(0, 10);

function toast(msg, type = 'success') {
  const c = document.getElementById('toast-container');
  if (!c) return;
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.innerHTML = `<span>${type === 'success' ? '✓' : type === 'error' ? '✕' : 'ℹ'}</span> ${msg}`;
  c.appendChild(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 350); }, 2800);
}

function openModal(id)  { document.getElementById(id).classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Morning';
  if (h < 17) return 'Afternoon';
  return 'Evening';
}

/* ──────────────────────────────────────
   3. NAVIGATION
────────────────────────────────────── */
const PAGE_TITLES = {
  dashboard: 'Dashboard', items: 'Item Management',
  daily: 'Daily Stock Entry', expenses: 'Expense Tracker',
  inventory: 'Inventory Table', monthly: 'Monthly Summary',
  overview: 'Business Overview'
};

function navigateTo(page) {
  CURRENT_PAGE = page;
  document.querySelectorAll('.nav-item').forEach(el => {
    el.classList.toggle('active', el.dataset.page === page);
  });
  document.querySelectorAll('.page').forEach(el => {
    el.classList.toggle('active', el.id === 'page-' + page);
  });
  document.getElementById('topbarTitle').textContent = PAGE_TITLES[page] || '';
  closeSidebar();
  refreshPage(page);
}

function refreshPage(page) {
  switch (page) {
    case 'dashboard': renderDashboard(); break;
    case 'items':     renderItems();     break;
    case 'daily':     populateItemSelect(); renderDailyEntries(); break;
    case 'expenses':  renderExpenses();  break;
    case 'inventory': renderInventory(); break;
    case 'monthly':   renderMonthly();   break;
    case 'overview':  renderOverview();  break;
  }
}

/* ──────────────────────────────────────
   4. SIDEBAR
────────────────────────────────────── */
function openSidebar() {
  document.getElementById('sidebar').classList.add('open');
  document.getElementById('sidebarOverlay').classList.add('open');
}
function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebarOverlay').classList.remove('open');
}

/* ──────────────────────────────────────
   5. ITEM MANAGEMENT
────────────────────────────────────── */
function addItem() {
  const name  = document.getElementById('itemName').value.trim();
  const buy   = parseFloat(document.getElementById('itemBuyPrice').value);
  const sell  = parseFloat(document.getElementById('itemSellPrice').value);

  if (!name)               return toast('Please enter an item name.', 'error');
  if (isNaN(buy)||buy<0)   return toast('Enter a valid buying price.', 'error');
  if (isNaN(sell)||sell<0) return toast('Enter a valid selling price.', 'error');
  if (sell < buy)          return toast('Selling price should be ≥ buying price.', 'info');

  const items = [...SK.items, { id: uid(), name, buy, sell, createdAt: today() }];
  SK.saveItems(items);

  ['itemName','itemBuyPrice','itemSellPrice'].forEach(id => document.getElementById(id).value = '');
  toast(`"${name}" added successfully!`);
}

function renderItems() {
  const q     = (document.getElementById('itemSearch')?.value || '').toLowerCase();
  const items = SK.items.filter(i => i.name.toLowerCase().includes(q));
  const el    = document.getElementById('itemsList');
  if (!el) return;

  if (!items.length) {
    el.innerHTML = `<p class="empty-hint">No items found. Add your first product above.</p>`;
    return;
  }
  el.innerHTML = items.map(i => `
    <div class="item-row">
      <div class="item-row-icon">📦</div>
      <div class="item-row-info">
        <div class="item-row-name">${i.name}</div>
        <div class="item-row-prices">
          Buy: ${fmt(i.buy)} &nbsp;|&nbsp; Sell: <span>${fmt(i.sell)}</span>
          &nbsp;|&nbsp; Margin: <span>${fmt(i.sell - i.buy)}</span>
        </div>
      </div>
      <div class="item-row-actions">
        <button class="btn-sm btn-edit" onclick="openEditItem('${i.id}')">✏️ Edit</button>
        <button class="btn-sm btn-del"  onclick="deleteItem('${i.id}')">🗑️ Del</button>
      </div>
    </div>
  `).join('');
}

function openEditItem(id) {
  const item = SK.items.find(i => i.id === id);
  if (!item) return;
  document.getElementById('editItemId').value   = id;
  document.getElementById('editItemName').value = item.name;
  document.getElementById('editItemBuy').value  = item.buy;
  document.getElementById('editItemSell').value = item.sell;
  openModal('editItemModal');
}

function saveEditItem() {
  const id   = document.getElementById('editItemId').value;
  const name = document.getElementById('editItemName').value.trim();
  const buy  = parseFloat(document.getElementById('editItemBuy').value);
  const sell = parseFloat(document.getElementById('editItemSell').value);

  if (!name || isNaN(buy) || isNaN(sell)) return toast('Fill all fields correctly.', 'error');

  const items = SK.items.map(i => i.id === id ? { ...i, name, buy, sell } : i);
  SK.saveItems(items);
  closeModal('editItemModal');
  toast('Item updated!');
}

function deleteItem(id) {
  if (!confirm('Delete this item? Related entries will remain.')) return;
  SK.saveItems(SK.items.filter(i => i.id !== id));
  toast('Item deleted.', 'info');
}

/* ──────────────────────────────────────
   6. DAILY STOCK ENTRY
────────────────────────────────────── */
function populateItemSelect() {
  const sel = document.getElementById('entryItem');
  if (!sel) return;
  const items = SK.items;
  sel.innerHTML = `<option value="">— Choose an item —</option>` +
    items.map(i => `<option value="${i.id}">${i.name}</option>`).join('');
}

function updateEntryPreview() {
  const item = SK.items.find(i => i.id === document.getElementById('entryItem').value);
  const prod = parseInt(document.getElementById('entryProduced').value) || 0;
  const sold = parseInt(document.getElementById('entrySold').value) || 0;

  if (!item) {
    ['prev-remaining','prev-income','prev-profit'].forEach(id =>
      document.getElementById(id).textContent = '–'
    );
    return;
  }
  document.getElementById('prev-remaining').textContent = (prod - sold) + ' units';
  document.getElementById('prev-income').textContent    = fmt(sold * item.sell);
  document.getElementById('prev-profit').textContent    = fmt(sold * (item.sell - item.buy));
}

function addDailyEntry() {
  const itemId  = document.getElementById('entryItem').value;
  const date    = document.getElementById('entryDate').value || today();
  const produced= parseInt(document.getElementById('entryProduced').value);
  const sold    = parseInt(document.getElementById('entrySold').value);

  if (!itemId)         return toast('Select an item.', 'error');
  if (isNaN(produced)) return toast('Enter produced quantity.', 'error');
  if (isNaN(sold))     return toast('Enter sold quantity.', 'error');
  if (sold > produced) return toast('Sold cannot exceed produced!', 'error');

  const item = SK.items.find(i => i.id === itemId);
  if (!item) return toast('Item not found.', 'error');

  const entries = [...SK.entries, {
    id: uid(), itemId, itemName: item.name,
    date, produced, sold,
    remaining : produced - sold,
    income    : sold * item.sell,
    cost      : sold * item.buy,
    profit    : sold * (item.sell - item.buy),
    createdAt : new Date().toISOString()
  }];
  SK.saveEntries(entries);

  addHistoryEntry(date, `Added stock entry: ${item.name} — Prod: ${produced}, Sold: ${sold}`);

  document.getElementById('entryProduced').value = '';
  document.getElementById('entrySold').value     = '';
  toast('Entry saved!');
}

function renderDailyEntries() {
  const filterDate = document.getElementById('entryFilterDate')?.value || today();
  const entries = SK.entries.filter(e => e.date === filterDate);
  const el = document.getElementById('dailyEntriesList');
  if (!el) return;

  if (!entries.length) {
    el.innerHTML = `<p class="empty-hint">No entries for ${filterDate}.</p>`;
    return;
  }
  el.innerHTML = entries.map(e => `
    <div class="entry-row">
      <div class="entry-row-top">
        <span class="entry-row-name">📦 ${e.itemName}</span>
        <div class="entry-row-actions">
          <button class="btn-sm btn-edit" onclick="openEditEntry('${e.id}')">✏️</button>
          <button class="btn-sm btn-del"  onclick="deleteEntry('${e.id}')">🗑️</button>
        </div>
      </div>
      <div class="entry-row-stats">
        <div class="entry-stat"><span class="es-label">Produced</span><span class="es-value">${e.produced}</span></div>
        <div class="entry-stat"><span class="es-label">Sold</span><span class="es-value">${e.sold}</span></div>
        <div class="entry-stat"><span class="es-label">Remaining</span><span class="es-value">${e.remaining}</span></div>
        <div class="entry-stat"><span class="es-label">Income</span><span class="es-value positive">${fmt(e.income)}</span></div>
        <div class="entry-stat"><span class="es-label">Profit</span><span class="es-value ${e.profit>=0?'positive':'negative'}">${fmt(e.profit)}</span></div>
      </div>
    </div>
  `).join('');
}

function openEditEntry(id) {
  const e = SK.entries.find(x => x.id === id);
  if (!e) return;
  document.getElementById('editEntryId').value       = id;
  document.getElementById('editEntryProduced').value = e.produced;
  document.getElementById('editEntrySold').value     = e.sold;
  openModal('editEntryModal');
}

function saveEditEntry() {
  const id  = document.getElementById('editEntryId').value;
  const prod= parseInt(document.getElementById('editEntryProduced').value);
  const sold= parseInt(document.getElementById('editEntrySold').value);

  if (isNaN(prod)||isNaN(sold)) return toast('Enter valid quantities.', 'error');
  if (sold > prod) return toast('Sold cannot exceed produced!', 'error');

  const entries = SK.entries.map(e => {
    if (e.id !== id) return e;
    const item = SK.items.find(i => i.id === e.itemId);
    const buy  = item?.buy  || 0;
    const sell = item?.sell || 0;
    return {
      ...e,
      produced : prod, sold,
      remaining: prod - sold,
      income   : sold * sell,
      cost     : sold * buy,
      profit   : sold * (sell - buy)
    };
  });
  SK.saveEntries(entries);
  closeModal('editEntryModal');
  toast('Entry updated!');
}

function deleteEntry(id) {
  if (!confirm('Delete this entry?')) return;
  SK.saveEntries(SK.entries.filter(e => e.id !== id));
  toast('Entry deleted.', 'info');
}

/* ──────────────────────────────────────
   7. EXPENSE TRACKER
────────────────────────────────────── */
function addExpense() {
  const name   = document.getElementById('expName').value.trim();
  const amount = parseFloat(document.getElementById('expAmount').value);
  const date   = document.getElementById('expDate').value || today();

  if (!name)                    return toast('Enter expense name.', 'error');
  if (isNaN(amount)||amount<=0) return toast('Enter a valid amount.', 'error');

  const expenses = [...SK.expenses, { id: uid(), name, amount, date, createdAt: new Date().toISOString() }];
  SK.saveExpenses(expenses);

  addHistoryEntry(date, `Expense: ${name} — ${fmt(amount)}`);

  document.getElementById('expName').value   = '';
  document.getElementById('expAmount').value = '';
  toast('Expense added!');
}

function renderExpenses() {
  const filterDate = document.getElementById('expFilterDate')?.value || today();
  const expenses   = SK.expenses.filter(e => e.date === filterDate);
  const el         = document.getElementById('expensesList');
  if (!el) return;
  const total      = expenses.reduce((s,e) => s + e.amount, 0);

  document.getElementById('expTotalChip').textContent = `Total: ${fmt(total)}`;

  if (!expenses.length) {
    el.innerHTML = `<p class="empty-hint">No expenses for ${filterDate}.</p>`;
    return;
  }
  el.innerHTML = expenses.map(e => `
    <div class="entry-row">
      <div class="entry-row-top">
        <span class="entry-row-name">💸 ${e.name}</span>
        <button class="btn-sm btn-del" onclick="deleteExpense('${e.id}')">🗑️</button>
      </div>
      <div class="entry-row-stats">
        <div class="entry-stat"><span class="es-label">Amount</span><span class="es-value negative">${fmt(e.amount)}</span></div>
        <div class="entry-stat"><span class="es-label">Date</span><span class="es-value">${e.date}</span></div>
      </div>
    </div>
  `).join('');
}

function deleteExpense(id) {
  if (!confirm('Delete this expense?')) return;
  SK.saveExpenses(SK.expenses.filter(e => e.id !== id));
  toast('Expense deleted.', 'info');
}

/* ──────────────────────────────────────
   8. HISTORY LOG
────────────────────────────────────── */
function addHistoryEntry(date, text) {
  const hist = [...SK.load('history', []), {
    id: uid(), date, text,
    time: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
  }];
  SK.save('history', hist);
}

/* ──────────────────────────────────────
   9. DASHBOARD
────────────────────────────────────── */
let dashChart = null;

function renderDashboard() {
  const d = today();
  const todayEntries  = SK.entries.filter(e => e.date === d);
  const todayExpenses = SK.expenses.filter(e => e.date === d);

  const produced  = todayEntries.reduce((s,e) => s + e.produced, 0);
  const sold      = todayEntries.reduce((s,e) => s + e.sold, 0);
  const remaining = todayEntries.reduce((s,e) => s + e.remaining, 0);
  const income    = todayEntries.reduce((s,e) => s + e.income, 0);
  const expenses  = todayExpenses.reduce((s,e) => s + e.amount, 0);
  const profit    = income - expenses;

  animateValue('dash-produced',  0, produced,  500);
  animateValue('dash-sold',      0, sold,       500);
  animateValue('dash-remaining', 0, remaining,  500);
  document.getElementById('dash-income').textContent   = fmt(income);
  document.getElementById('dash-expenses').textContent = fmt(expenses);

  const profEl = document.getElementById('dash-profit');
  profEl.textContent = fmt(profit);
  profEl.style.color = profit >= 0 ? 'var(--green)' : 'var(--red)';

  renderDashChart();
  renderTodayHistory();
}

function animateValue(id, start, end, dur) {
  const el = document.getElementById(id);
  if (!el) return;
  const startTime = performance.now();
  const step = (now) => {
    const p = Math.min((now - startTime) / dur, 1);
    el.textContent = Math.round(start + (end - start) * easeOut(p));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
function easeOut(t) { return 1 - Math.pow(1 - t, 3); }

function renderDashChart() {
  const labels = [], incomeData = [], profitData = [];
  for (let i = 6; i >= 0; i--) {
    const dt   = new Date(); dt.setDate(dt.getDate() - i);
    const ds   = dt.toISOString().slice(0,10);
    const dayE = SK.entries.filter(e => e.date === ds);
    const dayX = SK.expenses.filter(e => e.date === ds);
    const inc  = dayE.reduce((s,e) => s + e.income, 0);
    const exp  = dayX.reduce((s,e) => s + e.amount, 0);
    labels.push(dt.toLocaleDateString('en-US', { weekday:'short' }));
    incomeData.push(inc);
    profitData.push(inc - exp);
  }

  const ctxEl = document.getElementById('dashboardChart');
  if (!ctxEl) return;
  const ctx = ctxEl.getContext('2d');
  if (dashChart) dashChart.destroy();

  dashChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        { label: 'Income', data: incomeData,
          backgroundColor: 'rgba(0,212,255,0.25)', borderColor: 'rgba(0,212,255,0.8)',
          borderWidth: 1.5, borderRadius: 5 },
        { label: 'Profit', data: profitData,
          backgroundColor: 'rgba(16,217,130,0.2)', borderColor: 'rgba(16,217,130,0.75)',
          borderWidth: 1.5, borderRadius: 5, type: 'line',
          tension: 0.4, fill: false, pointBackgroundColor: 'var(--green)', pointRadius: 4 }
      ]
    },
    options: chartOptions()
  });
}

function renderTodayHistory() {
  const d    = today();
  const hist = SK.load('history', []).filter(h => h.date === d);
  const el   = document.getElementById('dailyHistoryLog');
  if (!el) return;
  if (!hist.length) {
    el.innerHTML = `<p class="empty-hint">No entries yet today.</p>`;
    return;
  }
  el.innerHTML = [...hist].reverse().map(h => `
    <div class="history-entry">
      <div class="he-time">${h.time}</div>
      <div class="he-text">${h.text}</div>
    </div>
  `).join('');
}

/* ──────────────────────────────────────
   10. INVENTORY TABLE
────────────────────────────────────── */
function renderInventory() {
  const q    = (document.getElementById('invSearch')?.value || '').toLowerCase();
  const date = document.getElementById('invDate')?.value || '';
  let entries = SK.entries;
  if (date) entries = entries.filter(e => e.date === date);

  const map = {};
  entries.forEach(e => {
    if (!map[e.itemId]) map[e.itemId] = { name: e.itemName, produced:0, sold:0, remaining:0, income:0, profit:0 };
    map[e.itemId].produced  += e.produced;
    map[e.itemId].sold      += e.sold;
    map[e.itemId].remaining += e.remaining;
    map[e.itemId].income    += e.income;
    map[e.itemId].profit    += e.profit;
  });

  let rows = Object.entries(map).filter(([,v]) => v.name.toLowerCase().includes(q));
  const tbody = document.getElementById('inventoryBody');
  if (!tbody) return;

  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="no-data">No data found.</td></tr>`;
    document.getElementById('inventoryTotals').innerHTML = '';
    return;
  }

  tbody.innerHTML = rows.map(([id, v]) => `
    <tr>
      <td class="bold">${v.name}</td>
      <td>${v.produced}</td>
      <td>${v.sold}</td>
      <td>${v.remaining}</td>
      <td class="green">${fmt(v.income)}</td>
      <td class="${v.profit>=0?'green':'red'}">${fmt(v.profit)}</td>
      <td>
        <div style="display:flex;gap:6px">
          <button class="btn-sm btn-edit" onclick="navigateTo('daily')">✏️</button>
        </div>
      </td>
    </tr>
  `).join('');

  const totals = rows.reduce((acc,[,v]) => {
    acc.produced  += v.produced;  acc.sold   += v.sold;
    acc.remaining += v.remaining; acc.income += v.income;
    acc.profit    += v.profit;    return acc;
  }, { produced:0, sold:0, remaining:0, income:0, profit:0 });

  document.getElementById('inventoryTotals').innerHTML =
    `<span>Produced: <strong>${totals.produced}</strong></span>
     <span>Sold: <strong>${totals.sold}</strong></span>
     <span>Remaining: <strong>${totals.remaining}</strong></span>
     <span>Income: <strong>${fmt(totals.income)}</strong></span>
     <span>Profit: <strong style="color:${totals.profit>=0?'var(--green)':'var(--red)'}">${fmt(totals.profit)}</strong></span>`;
}

/* ──────────────────────────────────────
   11. MONTHLY SUMMARY  +  EXPORT
────────────────────────────────────── */
let monthChart = null;

function renderMonthly() {
  const picker = document.getElementById('monthPicker');
  const ym     = picker.value || today().slice(0,7);
  if (!picker.value) picker.value = ym;

  document.getElementById('monthChartLabel').textContent = ym;

  const monthEntries  = SK.entries.filter(e => e.date.slice(0,7) === ym);
  const monthExpenses = SK.expenses.filter(e => e.date.slice(0,7) === ym);

  const totalIncome   = monthEntries.reduce((s,e) => s + e.income, 0);
  const totalExpenses = monthExpenses.reduce((s,e) => s + e.amount, 0);
  const totalProfit   = totalIncome - totalExpenses;

  document.getElementById('month-income').textContent   = fmt(totalIncome);
  document.getElementById('month-expenses').textContent = fmt(totalExpenses);
  const mpEl = document.getElementById('month-profit');
  mpEl.textContent = fmt(totalProfit);
  mpEl.style.color = totalProfit >= 0 ? 'var(--green)' : 'var(--red)';

  const days = {};
  monthEntries.forEach(e => {
    if (!days[e.date]) days[e.date] = { income:0, produced:0, sold:0, expenses:0 };
    days[e.date].income   += e.income;
    days[e.date].produced += e.produced;
    days[e.date].sold     += e.sold;
  });
  monthExpenses.forEach(e => {
    if (!days[e.date]) days[e.date] = { income:0, produced:0, sold:0, expenses:0 };
    days[e.date].expenses += e.amount;
  });

  const sortedDays = Object.keys(days).sort();

  const ctx = document.getElementById('monthlyChart').getContext('2d');
  if (monthChart) monthChart.destroy();
  monthChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: sortedDays.map(d => d.slice(5)),
      datasets: [
        { label: 'Income', data: sortedDays.map(d => days[d].income),
          borderColor: 'rgba(0,212,255,0.85)', backgroundColor: 'rgba(0,212,255,0.1)',
          tension: 0.4, fill: true, pointBackgroundColor: 'var(--cyan)', pointRadius: 4 },
        { label: 'Expenses', data: sortedDays.map(d => days[d].expenses),
          borderColor: 'rgba(244,63,94,0.85)', backgroundColor: 'rgba(244,63,94,0.08)',
          tension: 0.4, fill: true, pointBackgroundColor: 'var(--red)', pointRadius: 4 },
        { label: 'Profit', data: sortedDays.map(d => days[d].income - days[d].expenses),
          borderColor: 'rgba(16,217,130,0.85)', backgroundColor: 'rgba(16,217,130,0.06)',
          tension: 0.4, fill: false, pointBackgroundColor: 'var(--green)', pointRadius: 4 }
      ]
    },
    options: chartOptions()
  });

  const tbody = document.getElementById('monthlyBody');
  if (!sortedDays.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="no-data">No data for this month.</td></tr>`;
    return;
  }
  tbody.innerHTML = sortedDays.map(d => {
    const row = days[d];
    const p   = row.income - row.expenses;
    return `
      <tr>
        <td class="bold">${d}</td>
        <td>${row.produced}</td>
        <td>${row.sold}</td>
        <td class="green">${fmt(row.income)}</td>
        <td class="red">${fmt(row.expenses)}</td>
        <td class="${p>=0?'green':'red'}">${fmt(p)}</td>
      </tr>
    `;
  }).join('');
}

/* Capture the monthly summary area into a canvas */
async function _captureMonthly() {
  const area = document.getElementById('monthlyExportArea');
  if (!area) throw new Error('Export area not found');
  toast('Preparing export…', 'info');
  // bg color from CSS variable, fallback dark
  const bg = getComputedStyle(document.body).backgroundColor || '#0e1528';
  return await html2canvas(area, {
    backgroundColor: bg,
    scale: 2,
    useCORS: true,
    windowWidth: area.scrollWidth
  });
}

async function exportMonthlyPNG() {
  try {
    const canvas = await _captureMonthly();
    const ym = document.getElementById('monthPicker').value || today().slice(0,7);
    const link = document.createElement('a');
    link.download = `stock-keeper-${ym}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    toast('Image downloaded!');
  } catch (err) {
    console.error(err);
    toast('Export failed.', 'error');
  }
}

async function exportMonthlyPDF() {
  try {
    const canvas = await _captureMonthly();
    const imgData = canvas.toDataURL('image/png');
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ orientation: 'p', unit: 'pt', format: 'a4' });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const margin = 24;
    const imgW = pageW - margin * 2;
    const imgH = (canvas.height * imgW) / canvas.width;

    const ym = document.getElementById('monthPicker').value || today().slice(0,7);
    pdf.setFontSize(16);
    pdf.text(`Stock Keeper — Monthly Summary (${ym})`, margin, margin);

    if (imgH <= pageH - margin * 2 - 20) {
      pdf.addImage(imgData, 'PNG', margin, margin + 16, imgW, imgH);
    } else {
      // multi-page: slice the canvas
      const pageContentH = pageH - margin * 2 - 20;
      const sliceHpx = (pageContentH * canvas.width) / imgW;
      let y = 0;
      let first = true;
      while (y < canvas.height) {
        const h = Math.min(sliceHpx, canvas.height - y);
        const slice = document.createElement('canvas');
        slice.width = canvas.width; slice.height = h;
        slice.getContext('2d').drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
        const sliceImg = slice.toDataURL('image/png');
        if (!first) pdf.addPage();
        const drawH = (h * imgW) / canvas.width;
        pdf.addImage(sliceImg, 'PNG', margin, first ? margin + 16 : margin, imgW, drawH);
        y += h; first = false;
      }
    }

    pdf.save(`stock-keeper-${ym}.pdf`);
    toast('PDF downloaded!');
  } catch (err) {
    console.error(err);
    toast('PDF export failed.', 'error');
  }
}

/* ──────────────────────────────────────
   12. BUSINESS OVERVIEW
────────────────────────────────────── */
let ovChart = null;

function renderOverview() {
  const allEntries  = SK.entries;
  const allExpenses = SK.expenses;

  const totalSold    = allEntries.reduce((s,e) => s + e.sold, 0);
  const totalIncome  = allEntries.reduce((s,e) => s + e.income, 0);
  const totalExpenses= allExpenses.reduce((s,e) => s + e.amount, 0);
  const netProfit    = totalIncome - totalExpenses;

  const itemSales = {};
  allEntries.forEach(e => { itemSales[e.itemName] = (itemSales[e.itemName]||0) + e.sold; });
  const best = Object.entries(itemSales).sort((a,b)=>b[1]-a[1])[0];

  const activeDays = new Set(allEntries.map(e => e.date)).size;

  document.getElementById('ov-sold').textContent     = totalSold;
  document.getElementById('ov-income').textContent   = fmt(totalIncome);
  document.getElementById('ov-expenses').textContent = fmt(totalExpenses);
  const npEl = document.getElementById('ov-profit');
  npEl.textContent = fmt(netProfit);
  npEl.style.color = netProfit >= 0 ? 'var(--green)' : 'var(--red)';
  document.getElementById('ov-best').textContent = best ? `${best[0]} (${best[1]} sold)` : '—';
  document.getElementById('ov-days').textContent  = activeDays;

  const dMap = {};
  allEntries.forEach(e => {
    if (!dMap[e.date]) dMap[e.date] = { income:0, expenses:0 };
    dMap[e.date].income += e.income;
  });
  allExpenses.forEach(e => {
    if (!dMap[e.date]) dMap[e.date] = { income:0, expenses:0 };
    dMap[e.date].expenses += e.amount;
  });
  const sortedDates = Object.keys(dMap).sort().slice(-30);

  const ctx = document.getElementById('overviewChart').getContext('2d');
  if (ovChart) ovChart.destroy();
  ovChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: sortedDates.map(d => d.slice(5)),
      datasets: [
        { label: 'Income', data: sortedDates.map(d => dMap[d].income),
          backgroundColor: 'rgba(0,212,255,0.3)', borderColor: 'var(--cyan)', borderWidth: 1.5, borderRadius: 4 },
        { label: 'Expenses', data: sortedDates.map(d => dMap[d].expenses),
          backgroundColor: 'rgba(244,63,94,0.25)', borderColor: 'var(--red)', borderWidth: 1.5, borderRadius: 4 }
      ]
    },
    options: chartOptions()
  });

  renderHistoryLog();
}

function renderHistoryLog() {
  const q    = (document.getElementById('histSearch')?.value || '').toLowerCase();
  const hist = SK.load('history', []);
  const el   = document.getElementById('historyLogList');
  if (!el) return;

  const map = {};
  hist.forEach(h => {
    if (!map[h.date]) map[h.date] = [];
    map[h.date].push(h);
  });

  const dates = Object.keys(map).sort().reverse().filter(d => d.toLowerCase().includes(q));
  if (!dates.length) {
    el.innerHTML = `<p class="empty-hint">No history yet.</p>`;
    return;
  }

  el.innerHTML = dates.map(d => `
    <div class="hist-day">
      <div class="hist-day-header">
        <span class="hist-day-date">📅 ${d}</span>
        <span style="font-size:0.75rem;color:var(--text-muted)">${map[d].length} event(s)</span>
      </div>
      ${map[d].map(h => `
        <div style="font-size:0.8rem;color:var(--text-secondary);padding:3px 0;border-bottom:1px solid rgba(255,255,255,0.04)">
          <span style="color:var(--cyan);margin-right:8px">${h.time}</span>${h.text}
        </div>
      `).join('')}
    </div>
  `).join('');
}

/* ──────────────────────────────────────
   13. SHARED CHART OPTIONS
────────────────────────────────────── */
function chartOptions() {
  return {
    responsive: true, maintainAspectRatio: false,
    plugins: {
      legend: { labels: { color: 'rgba(232,237,248,0.75)', font: { size: 11, family: "'DM Sans', sans-serif" } } },
      tooltip: {
        backgroundColor: 'rgba(14,21,40,0.95)',
        titleColor: '#00d4ff', bodyColor: '#e8edf8',
        borderColor: 'rgba(0,212,255,0.25)', borderWidth: 1,
        callbacks: { label: ctx => ' ' + (ctx.dataset.label || '') + ': Rs. ' + Number(ctx.parsed.y).toFixed(2) }
      }
    },
    scales: {
      x: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: 'rgba(138,155,191,0.8)', font: { size: 11 } } },
      y: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: 'rgba(138,155,191,0.8)', font: { size: 11 }, callback: v => 'Rs.' + v } }
    }
  };
}

/* ──────────────────────────────────────
   14. DATE & TIME
────────────────────────────────────── */
function updateDateTime() {
  const now  = new Date();
  const opts = { weekday:'long', year:'numeric', month:'long', day:'numeric' };
  const str  = now.toLocaleDateString('en-US', opts);
  const el1  = document.getElementById('topbarDate');
  const el2  = document.getElementById('sidebarDate');
  if (el1) el1.textContent = str;
  if (el2) el2.textContent = str;
}

/* ──────────────────────────────────────
   15. FIRESTORE SUBSCRIPTIONS
────────────────────────────────────── */
function setSyncStatus(text, ok = true) {
  const el = document.getElementById('syncStatus');
  if (el) el.textContent = (ok ? '☁️ ' : '⚠️ ') + text;
}

function subscribeAll() {
  if (typeof db === 'undefined') {
    setSyncStatus('Firebase not loaded', false);
    return;
  }
  setSyncStatus('Cloud sync: connecting…');
  ['items', 'entries', 'expenses', 'history'].forEach(name => {
    db.collection(name).onSnapshot(
      snap => {
        SK_CACHE[name] = snap.docs.map(d => d.data());
        SK_READY[name] = true;
        if (Object.values(SK_READY).every(Boolean)) {
          setSyncStatus('Cloud sync: live');
          document.getElementById('loader')?.classList.add('hidden');
        }
        refreshPage(CURRENT_PAGE);
      },
      err => {
        console.error('Firestore subscribe error', name, err);
        setSyncStatus('Cloud sync: offline', false);
        document.getElementById('loader')?.classList.add('hidden');
      }
    );
  });
}

/* ──────────────────────────────────────
   16. INIT
────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', () => {

  /* Loader hides when first snapshot arrives, or after 5s as a fallback */
  setTimeout(() => document.getElementById('loader')?.classList.add('hidden'), 5000);

  updateDateTime();
  setInterval(updateDateTime, 60_000);

  document.getElementById('greeting-time').textContent = getGreeting();

  const todayStr = today();
  ['entryDate','expDate','entryFilterDate','expFilterDate','invDate'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = todayStr;
  });
  const mp = document.getElementById('monthPicker');
  if (mp) mp.value = todayStr.slice(0,7);

  document.querySelectorAll('.nav-item').forEach(link => {
    link.addEventListener('click', e => {
      e.preventDefault();
      navigateTo(link.dataset.page);
    });
  });

  document.getElementById('menuBtn').addEventListener('click', openSidebar);
  document.getElementById('sidebarClose').addEventListener('click', closeSidebar);
  document.getElementById('sidebarOverlay').addEventListener('click', closeSidebar);

  ['entryItem','entryProduced','entrySold'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', updateEntryPreview);
  });

  document.querySelectorAll('.modal-overlay').forEach(el => {
    el.addEventListener('click', e => { if (e.target === el) el.classList.remove('open'); });
  });

  subscribeAll();
  renderDashboard();
});