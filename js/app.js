// ===================== APP STATE =====================
const State = {
  session: null,       // {token, role, fullName, username}
  tab: 'sell',
  catalog: [],
  cart: [],            // {productId, modelName, mrp, costPrice, maxDiscountPercent, qty, discountAmount}
  html5QrCode: null,
  scannerActive: false
};

const $app = document.getElementById('app');
const fmt = (n) => '\u20B9' + (Number(n) || 0).toFixed(2);
const todayStr = () => new Date().toISOString().slice(0, 10);

function loadSession() {
  const raw = localStorage.getItem('rc_session');
  if (raw) {
    State.session = JSON.parse(raw);
    localStorage.setItem('rc_token', State.session.token);
  }
}
function saveSession(s) {
  State.session = s;
  localStorage.setItem('rc_session', JSON.stringify(s));
  localStorage.setItem('rc_token', s.token);
}
function clearSession() {
  State.session = null;
  localStorage.removeItem('rc_session');
  localStorage.removeItem('rc_token');
}

function render() {
  if (!State.session) return renderLogin();
  renderDashboard();
}

// ===================== LOGIN =====================
function renderLogin() {
  $app.innerHTML = `
    <div class="login-wrap">
      <div class="login-card">
        <img src="assets/logo-banner.jpg" alt="KiDULT" class="brand-logo" />
        <p class="muted">Sign in to continue</p>
        <input id="loginUser" placeholder="Username" autocomplete="username" />
        <input id="loginPin" placeholder="PIN" type="password" inputmode="numeric" autocomplete="current-password" />
        <button id="loginBtn" class="primary">Log In</button>
        <p id="loginError" class="error"></p>
      </div>
    </div>`;
  document.getElementById('loginBtn').onclick = async () => {
    const username = document.getElementById('loginUser').value.trim();
    const pin = document.getElementById('loginPin').value.trim();
    const errEl = document.getElementById('loginError');
    errEl.textContent = '';
    if (!username || !pin) { errEl.textContent = 'Enter username and PIN'; return; }
    try {
      const res = await Api.login(username, pin);
      saveSession({ token: res.token, role: res.role, fullName: res.fullName, username: res.username });
      State.tab = 'sell';
      render();
    } catch (e) {
      errEl.textContent = e.message;
    }
  };
}

// ===================== DASHBOARD SHELL =====================
function renderDashboard() {
  const isAdmin = State.session.role === 'admin';
  const tabs = isAdmin
    ? [['sell', 'Scan & Sell'], ['inventory', 'Inventory'], ['reports', 'Reports']]
    : [['sell', 'Scan & Sell'], ['mysales', "Today's Sales"]];

  $app.innerHTML = `
    <div class="topbar">
      <div class="topbar-left">
        <img src="assets/logo-badge.png" alt="KiDULT" class="brand-logo-small" />
        <div>
          <div class="shopname">KiDULT</div>
          <div class="muted small">${State.session.fullName} \u00B7 ${State.session.role}</div>
        </div>
      </div>
      <button id="logoutBtn" class="ghost">Log out</button>
    </div>
    <div class="tabs">
      ${tabs.map(([key, label]) => `<button class="tab ${State.tab === key ? 'active' : ''}" data-tab="${key}">${label}</button>`).join('')}
    </div>
    <div id="tabContent" class="content"></div>
  `;
  document.getElementById('logoutBtn').onclick = () => { clearSession(); render(); };
  tabs.forEach(([key]) => {
    document.querySelector(`.tab[data-tab="${key}"]`).onclick = () => { State.tab = key; renderDashboard(); };
  });

  const content = document.getElementById('tabContent');
  if (State.tab === 'sell') renderSellTab(content);
  else if (State.tab === 'inventory') renderInventoryTab(content);
  else if (State.tab === 'reports') renderReportsTab(content);
  else if (State.tab === 'mysales') renderMySalesTab(content);
}

// ===================== SCAN & SELL =====================
function renderSellTab(content) {
  content.innerHTML = `
    <div class="card">
      <div class="btn-row">
        <button id="scanBtn" class="primary">\u{1F4F7} Scan QR Code</button>
        <button id="browseBtn" class="secondary">\u{1F4D3} Browse Catalog</button>
      </div>
      <div id="scanBox"></div>
      <div id="productPick"></div>
    </div>
    <div class="card">
      <h3>Cart</h3>
      <div id="cartBox"></div>
    </div>
  `;
  document.getElementById('scanBtn').onclick = startScanner;
  document.getElementById('browseBtn').onclick = showCatalogPicker;
  renderCart();
}

async function showCatalogPicker() {
  const pick = document.getElementById('productPick');
  pick.innerHTML = '<p class="muted">Loading catalog...</p>';
  try {
    const res = await Api.getCatalog();
    State.catalog = res.items;
    pick.innerHTML = `
      <input id="catalogSearch" placeholder="Search model..." />
      <div id="catalogList" class="list"></div>`;
    const list = document.getElementById('catalogList');
    const draw = (filter) => {
      const f = (filter || '').toLowerCase();
      list.innerHTML = State.catalog
        .filter(p => p.modelName.toLowerCase().includes(f))
        .map(p => `
          <div class="list-item" data-pid="${p.productId}">
            <div>
              <div class="strong">${escapeHtml(p.modelName)}</div>
              <div class="muted small">${escapeHtml(p.category || '')} \u00B7 Stock: ${p.qtyInStock}</div>
            </div>
            <div class="strong">${fmt(p.mrp)}</div>
          </div>`).join('') || '<p class="muted">No products found.</p>';
      list.querySelectorAll('.list-item').forEach(el => {
        el.onclick = () => {
          const p = State.catalog.find(x => x.productId === el.dataset.pid);
          showProductPickCard(p);
        };
      });
    };
    draw('');
    document.getElementById('catalogSearch').oninput = (e) => draw(e.target.value);
  } catch (e) {
    pick.innerHTML = `<p class="error">${escapeHtml(e.message)}</p>`;
  }
}

function startScanner() {
  const box = document.getElementById('scanBox');
  if (State.scannerActive) return;
  box.innerHTML = `<div id="reader"></div><button id="stopScan" class="ghost">Cancel Scan</button>`;
  document.getElementById('stopScan').onclick = stopScanner;
  State.html5QrCode = new Html5Qrcode('reader');
  State.scannerActive = true;
  State.html5QrCode.start(
    { facingMode: 'environment' },
    { fps: 10, qrbox: 230 },
    async (decodedText) => {
      await stopScanner();
      const pid = extractPid(decodedText);
      await lookupAndShow(pid);
    },
    () => { /* ignore per-frame scan errors */ }
  ).catch(err => {
    box.innerHTML = `<p class="error">Camera error: ${escapeHtml(String(err))}</p>`;
    State.scannerActive = false;
  });
}

function extractPid(text) {
  try {
    const url = new URL(text);
    const pid = url.searchParams.get('pid');
    if (pid) return pid;
  } catch (e) { /* not a URL, fall through */ }
  return text.trim();
}

async function stopScanner() {
  if (State.html5QrCode && State.scannerActive) {
    try { await State.html5QrCode.stop(); } catch (e) { /* ignore */ }
    State.scannerActive = false;
  }
  const box = document.getElementById('scanBox');
  if (box) box.innerHTML = '';
}

async function lookupAndShow(pid) {
  const pick = document.getElementById('productPick');
  pick.innerHTML = '<p class="muted">Looking up product...</p>';
  try {
    const res = await Api.getProductByIdStaff(pid);
    showProductPickCard(res.item);
  } catch (e) {
    pick.innerHTML = `<p class="error">${escapeHtml(e.message)}</p>`;
  }
}

function showProductPickCard(p) {
  const pick = document.getElementById('productPick');
  pick.innerHTML = `
    <div class="pick-card">
      <div class="strong big">${escapeHtml(p.modelName)}</div>
      <div class="grid2">
        <div><span class="muted small">MRP</span><div class="strong">${fmt(p.mrp)}</div></div>
        <div><span class="muted small">Cost</span><div class="strong">${fmt(p.costPrice)}</div></div>
        <div><span class="muted small">Stock</span><div class="strong">${p.qtyInStock}</div></div>
        <div><span class="muted small">Max Discount</span><div class="strong">${p.maxDiscountPercent}%</div></div>
      </div>
      <label class="small muted">Quantity</label>
      <input id="pickQty" type="number" min="1" value="1" />
      <label class="small muted">Discount amount off MRP (\u20B9, optional)</label>
      <input id="pickDiscount" type="number" min="0" value="0" />
      <div id="pickTotalLine" class="muted small"></div>
      <div class="btn-row">
        <button id="addToCartBtn" class="primary">Add to Cart</button>
        <button id="cancelPickBtn" class="ghost">Cancel</button>
      </div>
    </div>`;
  const qtyEl = document.getElementById('pickQty');
  const discEl = document.getElementById('pickDiscount');
  const lineEl = document.getElementById('pickTotalLine');
  const recompute = () => {
    const qty = Math.max(1, Number(qtyEl.value) || 1);
    const disc = Math.max(0, Number(discEl.value) || 0);
    const soldPrice = Math.max(0, p.mrp - disc);
    const maxAllowedDiscountAmt = p.mrp * (p.maxDiscountPercent / 100);
    let warn = '';
    if (disc > maxAllowedDiscountAmt + 0.009) {
      warn = ` \u26A0\uFE0F exceeds max discount of ${p.maxDiscountPercent}% (${fmt(maxAllowedDiscountAmt)})`;
    }
    lineEl.innerHTML = `Sold price/unit: <strong>${fmt(soldPrice)}</strong> \u00D7 ${qty} = <strong>${fmt(soldPrice * qty)}</strong>${warn}`;
  };
  qtyEl.oninput = recompute; discEl.oninput = recompute; recompute();

  document.getElementById('cancelPickBtn').onclick = () => { document.getElementById('productPick').innerHTML = ''; };
  document.getElementById('addToCartBtn').onclick = () => {
    const qty = Math.max(1, Number(qtyEl.value) || 1);
    const disc = Math.max(0, Number(discEl.value) || 0);
    if (qty > p.qtyInStock) { alert('Only ' + p.qtyInStock + ' in stock.'); return; }
    State.cart.push({
      productId: p.productId, modelName: p.modelName, mrp: p.mrp, costPrice: p.costPrice,
      maxDiscountPercent: p.maxDiscountPercent, qty, discountAmount: disc
    });
    document.getElementById('productPick').innerHTML = '';
    renderCart();
  };
}

function renderCart() {
  const box = document.getElementById('cartBox');
  if (!box) return;
  if (!State.cart.length) {
    box.innerHTML = '<p class="muted">Cart is empty. Scan or browse a product to add it.</p>';
    return;
  }
  let grandTotal = 0;
  const rows = State.cart.map((it, idx) => {
    const soldPrice = Math.max(0, it.mrp - it.discountAmount);
    const lineTotal = soldPrice * it.qty;
    grandTotal += lineTotal;
    return `
      <div class="list-item">
        <div>
          <div class="strong">${escapeHtml(it.modelName)}</div>
          <div class="muted small">${it.qty} \u00D7 ${fmt(soldPrice)} (MRP ${fmt(it.mrp)}, -${fmt(it.discountAmount)})</div>
        </div>
        <div class="strong">${fmt(lineTotal)}</div>
        <button class="ghost small-btn" data-idx="${idx}">\u2715</button>
      </div>`;
  }).join('');
  box.innerHTML = rows + `
    <div class="total-row"><span>Grand Total</span><span class="strong big">${fmt(grandTotal)}</span></div>
    <button id="completeSaleBtn" class="primary wide">Complete Sale</button>`;
  box.querySelectorAll('button[data-idx]').forEach(btn => {
    btn.onclick = () => { State.cart.splice(Number(btn.dataset.idx), 1); renderCart(); };
  });
  document.getElementById('completeSaleBtn').onclick = completeSale;
}

async function completeSale() {
  if (!State.cart.length) return;
  const btn = document.getElementById('completeSaleBtn');
  btn.disabled = true; btn.textContent = 'Saving...';
  try {
    const res = await Api.recordSale(State.cart.map(it => ({
      productId: it.productId, qty: it.qty, discountAmount: it.discountAmount
    })));
    alert('Sale completed! Total: ' + fmt(res.grandTotal));
    State.cart = [];
    renderCart();
  } catch (e) {
    alert('Error: ' + e.message);
    btn.disabled = false; btn.textContent = 'Complete Sale';
  }
}

// ===================== INVENTORY (ADMIN) =====================
const CARD_GRADIENTS = [
  'linear-gradient(135deg,#ff7a33,#ff3e9a)',
  'linear-gradient(135deg,#37e0c4,#3772ff)',
  'linear-gradient(135deg,#a259ff,#ff3e9a)',
  'linear-gradient(135deg,#ffb84d,#ff5c5c)',
  'linear-gradient(135deg,#38d996,#37e0c4)'
];
function categoryEmoji(category) {
  const c = (category || '').toLowerCase();
  if (c.includes('key')) return '\u{1F511}';
  if (c.includes('car') || c.includes('rc') || c.includes('remote')) return '\u{1F697}';
  if (c.includes('drone')) return '\u{1F681}';
  if (c.includes('bike') || c.includes('moto')) return '\u{1F3CD}\uFE0F';
  if (c.includes('plane') || c.includes('heli')) return '\u2708\uFE0F';
  if (c.includes('doll') || c.includes('toy')) return '\u{1F9F8}';
  return '\u{1F3AE}';
}

async function renderInventoryTab(content) {
  content.innerHTML = `
    <div class="section-header">
      <h2>Inventory</h2>
      <button id="openAddProductBtn" class="primary">ADD INVENTORY</button>
    </div>
    <div id="invList" class="inv-grid"><p class="muted">Loading...</p></div>
    <div id="qrModalRoot"></div>
  `;
  document.getElementById('openAddProductBtn').onclick = openAddProductModal;
  await refreshInventoryList();
}

function openAddProductModal() {
  const root = document.getElementById('qrModalRoot');
  root.innerHTML = `
    <div class="modal-backdrop">
      <div class="modal">
        <h3>Add New Product</h3>
        <input id="invModel" placeholder="Model name (e.g. Turbo Racer X1)" />
        <input id="invCategory" placeholder="Category (e.g. Remote Car, Keychain)" />
        <div class="grid2">
          <div><label class="small muted">Cost Price</label><input id="invCost" type="number" min="0" /></div>
          <div><label class="small muted">MRP</label><input id="invMrp" type="number" min="0" /></div>
        </div>
        <div class="grid2">
          <div><label class="small muted">Qty Purchased</label><input id="invQty" type="number" min="0" value="1" /></div>
          <div><label class="small muted">Max Discount %</label><input id="invMaxDisc" type="number" min="0" max="100" value="0" /></div>
        </div>
        <input id="invNotes" placeholder="Notes (optional, shown to customers)" />
        <p id="invError" class="error"></p>
        <div class="btn-row">
          <button id="invSaveBtn" class="primary">Save Product</button>
          <button id="invCancelBtn" class="ghost">Cancel</button>
        </div>
      </div>
    </div>`;
  document.getElementById('invCancelBtn').onclick = () => { root.innerHTML = ''; };
  document.getElementById('invSaveBtn').onclick = saveNewProduct;
}

async function saveNewProduct() {
  const errEl = document.getElementById('invError');
  errEl.textContent = '';
  const product = {
    modelName: document.getElementById('invModel').value.trim(),
    category: document.getElementById('invCategory').value.trim(),
    costPrice: Number(document.getElementById('invCost').value),
    mrp: Number(document.getElementById('invMrp').value),
    qty: Number(document.getElementById('invQty').value),
    maxDiscountPercent: Number(document.getElementById('invMaxDisc').value),
    notes: document.getElementById('invNotes').value.trim()
  };
  if (!product.modelName || !product.mrp || product.costPrice == null) {
    errEl.textContent = 'Model name, cost price and MRP are required.';
    return;
  }
  try {
    const res = await Api.addInventory(product);
    document.getElementById('qrModalRoot').innerHTML = '';
    await refreshInventoryList();
    openQrModal(res.productId, product.modelName);
  } catch (e) {
    errEl.textContent = e.message;
  }
}

async function refreshInventoryList() {
  const list = document.getElementById('invList');
  try {
    const res = await Api.getInventoryFull();
    State.catalog = res.items;
    list.innerHTML = res.items.map((p, idx) => `
      <div class="inv-card" style="background:${CARD_GRADIENTS[idx % CARD_GRADIENTS.length]}">
        ${!p.active ? '<span class="inactive-badge">inactive</span>' : ''}
        <div class="emoji">${categoryEmoji(p.category)}</div>
        ${p.category ? `<span class="cat-chip">${escapeHtml(p.category)}</span>` : ''}
        <div class="model">${escapeHtml(p.modelName)}</div>
        <div class="mrp-line"><span class="mrp-label">MRP</span><span class="mrp-big">${fmt(p.mrp)}</span></div>
        <div class="meta-stack">
          <div class="meta-row"><span>Cost Price</span><span>${fmt(p.costPrice)}</span></div>
          <div class="meta-row"><span>Stock</span><span>${p.qtyInStock} units</span></div>
          <div class="meta-row"><span>Max Discount</span><span>${p.maxDiscountPercent}%</span></div>
        </div>
        <div class="btn-row">
          <button class="ghost small-btn" data-act="qr" data-pid="${p.productId}" data-name="${escapeAttr(p.modelName)}">\u{1F4F1} QR</button>
          <button class="ghost small-btn" data-act="stock" data-pid="${p.productId}">\u2795 Stock</button>
          <button class="ghost small-btn" data-act="edit" data-pid="${p.productId}">\u270F\uFE0F Edit</button>
        </div>
      </div>`).join('') || '<p class="muted">No products yet. Tap "ADD INVENTORY" to get started.</p>';

    list.querySelectorAll('button[data-act="qr"]').forEach(b => {
      b.onclick = () => openQrModal(b.dataset.pid, b.dataset.name);
    });
    list.querySelectorAll('button[data-act="stock"]').forEach(b => {
      b.onclick = async () => {
        const addQty = prompt('How many units are you adding to stock?');
        if (!addQty || isNaN(Number(addQty))) return;
        await Api.updateInventory({ productId: b.dataset.pid, addQty: Number(addQty) });
        await refreshInventoryList();
      };
    });
    list.querySelectorAll('button[data-act="edit"]').forEach(b => {
      b.onclick = () => openEditModal(b.dataset.pid);
    });
  } catch (e) {
    list.innerHTML = `<p class="error">${escapeHtml(e.message)}</p>`;
  }
}

function openEditModal(pid) {
  const p = State.catalog.find(x => x.productId === pid);
  if (!p) return;
  const root = document.getElementById('qrModalRoot');
  root.innerHTML = `
    <div class="modal-backdrop">
      <div class="modal">
        <h3>Edit ${escapeHtml(p.modelName)}</h3>
        <label class="small muted">Model Name</label><input id="editModel" value="${escapeAttr(p.modelName)}" />
        <label class="small muted">Category</label><input id="editCategory" value="${escapeAttr(p.category || '')}" />
        <div class="grid2">
          <div><label class="small muted">Cost Price</label><input id="editCost" type="number" value="${p.costPrice}" /></div>
          <div><label class="small muted">MRP</label><input id="editMrp" type="number" value="${p.mrp}" /></div>
        </div>
        <label class="small muted">Max Discount %</label><input id="editMaxDisc" type="number" value="${p.maxDiscountPercent}" />
        <label class="small muted"><input id="editActive" type="checkbox" ${p.active ? 'checked' : ''} /> Active (visible in catalog)</label>
        <div class="btn-row">
          <button id="editSaveBtn" class="primary">Save</button>
          <button id="editCloseBtn" class="ghost">Close</button>
        </div>
      </div>
    </div>`;
  document.getElementById('editCloseBtn').onclick = () => { root.innerHTML = ''; };
  document.getElementById('editSaveBtn').onclick = async () => {
    await Api.updateInventory({
      productId: pid,
      modelName: document.getElementById('editModel').value.trim(),
      category: document.getElementById('editCategory').value.trim(),
      costPrice: Number(document.getElementById('editCost').value),
      mrp: Number(document.getElementById('editMrp').value),
      maxDiscountPercent: Number(document.getElementById('editMaxDisc').value),
      active: document.getElementById('editActive').checked
    });
    root.innerHTML = '';
    await refreshInventoryList();
  };
}

function openQrModal(pid, modelName) {
  const root = document.getElementById('qrModalRoot');
  const qrUrl = APPS_SCRIPT_URL + '?pid=' + encodeURIComponent(pid);
  root.innerHTML = `
    <div class="modal-backdrop">
      <div class="modal center">
        <h3>${escapeHtml(modelName)}</h3>
        <p class="muted small">${escapeHtml(pid)}</p>
        <div id="qrCanvasBox"></div>
        <div class="btn-row">
          <button id="qrDownloadBtn" class="primary">Download QR (PNG)</button>
          <button id="qrCloseBtn" class="ghost">Close</button>
        </div>
      </div>
    </div>`;
  const canvas = document.createElement('canvas');
  document.getElementById('qrCanvasBox').appendChild(canvas);
  QRCode.toCanvas(canvas, qrUrl, { width: 240, margin: 2 }, (err) => {
    if (err) document.getElementById('qrCanvasBox').innerHTML = '<p class="error">QR generation failed</p>';
  });
  document.getElementById('qrCloseBtn').onclick = () => { root.innerHTML = ''; };
  document.getElementById('qrDownloadBtn').onclick = () => {
    const link = document.createElement('a');
    link.download = (pid + '-' + modelName).replace(/[^a-z0-9]+/gi, '_') + '.png';
    link.href = canvas.toDataURL('image/png');
    link.click();
  };
}

// ===================== REPORTS (ADMIN) =====================
function renderReportsTab(content) {
  content.innerHTML = `
    <div class="tabs small-tabs">
      <button class="tab active" data-rtab="today">Today</button>
      <button class="tab" data-rtab="monthly">Monthly</button>
      <button class="tab" data-rtab="range">Date Range</button>
    </div>
    <div id="reportBody"></div>`;
  const body = document.getElementById('reportBody');
  const tabs = content.querySelectorAll('[data-rtab]');
  const select = (key) => {
    tabs.forEach(t => t.classList.toggle('active', t.dataset.rtab === key));
    if (key === 'today') renderTodayReport(body);
    if (key === 'monthly') renderMonthlyReport(body);
    if (key === 'range') renderRangeReport(body);
  };
  tabs.forEach(t => t.onclick = () => select(t.dataset.rtab));
  select('today');
}

function reportSummaryHtml(summary) {
  return `
    <div class="summary-grid">
      <div class="summary-box"><div class="muted small">Total Sales</div><div class="strong big">${fmt(summary.totalSales)}</div></div>
      <div class="summary-box"><div class="muted small">Total Profit</div><div class="strong big">${fmt(summary.totalProfit)}</div></div>
      <div class="summary-box"><div class="muted small">Items Sold</div><div class="strong big">${summary.totalQty}</div></div>
      <div class="summary-box"><div class="muted small">Transactions</div><div class="strong big">${summary.count}</div></div>
    </div>`;
}

function reportRowsTable(rows) {
  if (!rows.length) return '<p class="muted">No sales in this period.</p>';
  return `<div class="table">
    <div class="trow thead"><span>Time</span><span>Model</span><span>Qty</span><span>Sold</span><span>Total</span><span>Profit</span><span>By</span></div>
    ${rows.map(r => `<div class="trow">
        <span>${new Date(r.dateTime).toLocaleString()}</span>
        <span>${escapeHtml(r.modelName)}</span>
        <span>${r.qty}</span>
        <span>${fmt(r.soldPricePerUnit)}</span>
        <span>${fmt(r.totalAmount)}</span>
        <span>${fmt(r.profitAmount)}</span>
        <span>${escapeHtml(r.soldBy)}</span>
      </div>`).join('')}
  </div>`;
}

async function renderTodayReport(body) {
  body.innerHTML = '<p class="muted">Loading...</p>';
  try {
    const res = await Api.getDailyReport(todayStr());
    body.innerHTML = reportSummaryHtml(res.summary) + reportRowsTable(res.rows);
  } catch (e) { body.innerHTML = `<p class="error">${escapeHtml(e.message)}</p>`; }
}

function renderMonthlyReport(body) {
  const now = new Date();
  body.innerHTML = `
    <div class="btn-row">
      <select id="monthSel"></select>
      <input id="yearSel" type="number" value="${now.getFullYear()}" style="width:100px" />
      <button id="monthGoBtn" class="primary">Go</button>
    </div>
    <div id="monthlyResult"></div>`;
  const monthSel = document.getElementById('monthSel');
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  monthSel.innerHTML = months.map((m, i) => `<option value="${i + 1}" ${i === now.getMonth() ? 'selected' : ''}>${m}</option>`).join('');
  document.getElementById('monthGoBtn').onclick = async () => {
    const result = document.getElementById('monthlyResult');
    result.innerHTML = '<p class="muted">Loading...</p>';
    try {
      const res = await Api.getMonthlyReport(Number(document.getElementById('yearSel').value), Number(monthSel.value));
      const dailyHtml = res.daily.length ? `<div class="table">
          <div class="trow thead"><span>Day</span><span>Sales</span><span>Profit</span><span>Qty</span></div>
          ${res.daily.map(d => `<div class="trow"><span>${d.day}</span><span>${fmt(d.totalSales)}</span><span>${fmt(d.totalProfit)}</span><span>${d.qty}</span></div>`).join('')}
        </div>` : '';
      result.innerHTML = reportSummaryHtml(res.summary) + '<h4>Day-by-day</h4>' + dailyHtml + '<h4>All transactions</h4>' + reportRowsTable(res.rows);
    } catch (e) { result.innerHTML = `<p class="error">${escapeHtml(e.message)}</p>`; }
  };
  document.getElementById('monthGoBtn').click();
}

function renderRangeReport(body) {
  const today = todayStr();
  body.innerHTML = `
    <div class="btn-row">
      <input id="fromDate" type="date" value="${today}" />
      <input id="toDate" type="date" value="${today}" />
      <button id="rangeGoBtn" class="primary">Go</button>
    </div>
    <div id="rangeResult"></div>`;
  document.getElementById('rangeGoBtn').onclick = async () => {
    const result = document.getElementById('rangeResult');
    result.innerHTML = '<p class="muted">Loading...</p>';
    try {
      const res = await Api.getRangeReport(document.getElementById('fromDate').value, document.getElementById('toDate').value);
      result.innerHTML = reportSummaryHtml(res.summary) + reportRowsTable(res.rows);
    } catch (e) { result.innerHTML = `<p class="error">${escapeHtml(e.message)}</p>`; }
  };
  document.getElementById('rangeGoBtn').click();
}

// ===================== MY SALES (STAFF) =====================
async function renderMySalesTab(content) {
  content.innerHTML = '<p class="muted">Loading...</p>';
  try {
    const res = await Api.getDailyReport(todayStr());
    const mine = res.rows.filter(r => r.soldBy === State.session.username);
    const summary = {
      totalSales: mine.reduce((s, r) => s + r.totalAmount, 0),
      totalProfit: mine.reduce((s, r) => s + r.profitAmount, 0),
      totalQty: mine.reduce((s, r) => s + r.qty, 0),
      count: mine.length
    };
    content.innerHTML = reportSummaryHtml(summary) + reportRowsTable(mine);
  } catch (e) { content.innerHTML = `<p class="error">${escapeHtml(e.message)}</p>`; }
}

// ===================== UTIL =====================
function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function escapeAttr(s) {
  return escapeHtml(s).replace(/"/g, '&quot;');
}

// ===================== BOOT =====================
loadSession();
render();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('service-worker.js').catch(() => {});
  });
}
