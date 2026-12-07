import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import vm from 'node:vm';

test('a paid order lets the customer submit the same basket as a new order', async () => {
  const item = { productId: 'salted-caramel', size: 'Large', milk: 'Almond', sugar: 'No Sugar', quantity: 1 };
  const customer = { name: 'Rani', phone: '081234567890', email: 'rani@example.com' };
  const payload = { items: [item], customer, table: 'Outdoor-A5', service: 'dinein', note: '', paymentMethod: 'qris', expectedTotal: 70040 };
  const oldRequestKey = 'old-request-key-123';
  const savedReference = { requestKey: oldRequestKey, token: 'a'.repeat(64), fingerprint: JSON.stringify(payload), orderId: 'old-order', code: 'CAL-20261206-0001' };
  const storage = new Map([['calcr-customer-request-v1', JSON.stringify(savedReference)]]);
  const requests = [];
  let createdPayload;
  const paidOrder = { id: 'old-order', code: savedReference.code, status: 'completed', paymentStatus: 'paid' };
  const newOrder = { id: 'new-order', code: 'CAL-20261206-0002', status: 'new', paymentStatus: 'unpaid' };
  const context = {
    window: { CALCR_MENU: {}, crypto: webcrypto },
    location: { protocol: 'https:', search: '' },
    localStorage: {
      getItem: key => storage.get(key) || null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key)
    },
    crypto: webcrypto,
    AbortSignal,
    fetch: async (path, options = {}) => {
      requests.push({ path, options });
      if (path === '/api/catalog') return { ok: true, async json() { return { products: [], options: {} }; } };
      if (path === '/api/customer/orders/old-order') return { ok: true, async json() { return { order: paidOrder }; } };
      if (path === '/api/customer/orders') {
        createdPayload = JSON.parse(options.body);
        return { ok: true, async json() { return { order: newOrder }; } };
      }
      throw new Error(`Unexpected request: ${path}`);
    }
  };

  vm.runInNewContext(readFileSync(new URL('../js/customer-service.js', import.meta.url), 'utf8'), context);
  const service = context.window.CALCR_CUSTOMER;
  assert.equal(await service.bootstrap(), true);

  const result = await service.submit({ ...payload, items: [item] });

  assert.equal(result.order.id, 'new-order');
  assert.equal(requests.filter(request => request.path === '/api/customer/orders').length, 1);
  assert.notEqual(createdPayload.requestKey, oldRequestKey);
  assert.equal(service.reference.orderId, 'new-order');
});
