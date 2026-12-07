(() => {
  'use strict';
  const key = 'calcr-customer-request-v1';
  let available = false; let reference = null; let lastOrder = null;
  try { const saved = JSON.parse(localStorage.getItem(key)); if (saved && typeof saved.requestKey === 'string' && typeof saved.token === 'string') reference = saved; } catch { /* Fresh customer order. */ }
  const save = () => { try { if (reference) localStorage.setItem(key, JSON.stringify(reference)); else localStorage.removeItem(key); } catch { /* The current visit still holds its request token. */ } };
  const randomToken = () => [...crypto.getRandomValues(new Uint8Array(32))].map(byte => byte.toString(16).padStart(2, '0')).join('');
  const requestKey = () => window.crypto?.randomUUID?.() || `order-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  async function request(path, input, token) {
    const response = await fetch(path, { method: input ? 'POST' : 'GET', headers: { ...(input ? { 'Content-Type': 'application/json' } : {}), ...(token ? { 'X-Order-Token': token } : {}) }, body: input ? JSON.stringify(input) : undefined });
    const value = await response.json().catch(() => ({}));
    if (!response.ok) { const error = new Error(value.error || 'Pesanan belum dapat dikirim. Periksa koneksi ke kasir.'); error.status = response.status; throw error; }
    return value;
  }
  async function bootstrap() {
    if (location.protocol === 'file:') return false;
    try {
      const response = await fetch('/api/catalog', { signal: AbortSignal.timeout(3000) });
      if (!response.ok) return false;
      const catalog = await response.json();
      if (!Array.isArray(catalog.products) || !catalog.options) return false;
      Object.assign(window.CALCR_MENU, { products: catalog.products, options: catalog.options, defaults: catalog.defaults, taxRate: catalog.taxRate, maxQuantity: catalog.maxQuantity });
      available = true; return true;
    } catch { return false; }
  }
  async function status() {
    if (!available || !reference?.orderId) return null;
    try { const result = await request(`/api/customer/orders/${encodeURIComponent(reference.orderId)}`, null, reference.token); lastOrder = result.order; return result; }
    catch (error) { if ([403, 404].includes(error.status)) { reference = null; lastOrder = null; save(); return null; } throw error; }
  }
  async function submit(input) {
    if (!available) return null;
    const payload = { items: input.items.map(({ productId, size, milk, sugar, quantity }) => ({ productId, size, milk, sugar, quantity })), customer: input.customer, table: input.table, service: 'dinein', note: input.note, paymentMethod: input.paymentMethod, expectedTotal: input.expectedTotal };
    const fingerprint = JSON.stringify(payload);
    if (reference?.orderId) {
      const current = await status();
      if (current && current.order.status !== 'cancelled' && current.order.paymentStatus === 'unpaid') {
        if (reference.fingerprint === fingerprint) return current;
        await request(`/api/customer/orders/${reference.orderId}/cancel`, { reason: 'Pelanggan mengubah pesanan sebelum pembayaran.' }, reference.token);
      }
      reference = null;
    }
    if (!reference || reference.fingerprint !== fingerprint) reference = { requestKey: requestKey(), token: randomToken(), fingerprint, orderId: null };
    save();
    const result = await request('/api/customer/orders', { ...payload, requestKey: reference.requestKey, token: reference.token });
    reference.orderId = result.order.id; reference.code = result.order.code; lastOrder = result.order; save();
    return result;
  }
  window.CALCR_CUSTOMER = Object.freeze({ bootstrap, submit, status, get available() { return available; }, get reference() { return reference; }, get order() { return lastOrder; }, startNew() { reference = null; lastOrder = null; save(); } });
})();
