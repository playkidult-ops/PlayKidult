// Thin wrapper around calls to the Apps Script backend.
// Uses text/plain content-type on purpose: it avoids a CORS preflight (OPTIONS)
// request, which Apps Script web apps do not handle. The server still parses
// the body as JSON.

const Api = {
  _token() {
    return localStorage.getItem('rc_token') || '';
  },

  async call(action, payload) {
    if (APPS_SCRIPT_URL.indexOf('PASTE_YOUR') === 0) {
      throw new Error('Backend URL not configured yet. Edit js/config.js.');
    }
    const body = Object.assign({ action, token: this._token() }, payload || {});
    const res = await fetch(APPS_SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body)
    });
    if (!res.ok) throw new Error('Network error (' + res.status + ')');
    const data = await res.json();
    if (!data.success) throw new Error(data.error || 'Request failed');
    return data;
  },

  login(username, pin) {
    return this.call('login', { username, pin });
  },
  getCatalog() {
    return this.call('getCatalog');
  },
  getInventoryFull() {
    return this.call('getInventoryFull');
  },
  addInventory(product) {
    return this.call('addInventory', { product });
  },
  updateInventory(product) {
    return this.call('updateInventory', { product });
  },
  getProductByIdStaff(pid) {
    return this.call('getProductByIdStaff', { pid });
  },
  recordSale(items) {
    return this.call('recordSale', { items });
  },
  getDailyReport(date) {
    return this.call('getDailyReport', { date });
  },
  getMonthlyReport(year, month) {
    return this.call('getMonthlyReport', { year, month });
  },
  getRangeReport(from, to) {
    return this.call('getRangeReport', { from, to });
  }
};
