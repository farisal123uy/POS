import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createCalcrServer } from '../server.mjs';
import core from '../js/pos-core.js';

async function fixture(t, serverOptions = {}) {
  const instance = createCalcrServer({ dbPath: ':memory:', ...serverOptions }); instance.server.listen(0, '127.0.0.1'); await once(instance.server, 'listening');
  const base = `http://127.0.0.1:${instance.server.address().port}`;
  const call = async (path, input, cookie = '', extra = {}) => {
    const response = await fetch(base + path, { method: input ? 'POST' : 'GET', headers: { ...(input ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...extra }, body: input ? JSON.stringify(input) : undefined });
    const data = await response.json(); return { status: response.status, data, cookie: response.headers.get('set-cookie')?.split(';')[0] };
  };
  const stop = async () => { instance.server.closeAllConnections(); await new Promise(resolve => instance.server.close(resolve)); };
  t.after(stop);
  const auth = await call('/api/auth/setup', { name: 'Owner Test', username: 'owner', password: 'Test-password-123' });
  assert.equal(auth.status, 200);
  return { ...instance, base, call, cookie: auth.cookie };
}
function customerInput(overrides = {}) { return { requestKey: randomUUID(), token: randomBytes(32).toString('hex'), customer: { name: 'Pelanggan Test', phone: '081234567890', email: 'pelanggan@example.com' }, table: 'Outdoor-A5', paymentMethod: 'qris', items: [{ productId: 'salted-caramel', size: 'Large', milk: 'Almond', sugar: 'No Sugar', quantity: 2 }], ...overrides }; }

test('authoritative item pricing, discount rounding, and cash change', () => {
  const options = { size: [{ value: 'Large', price: 5000 }], milk: [{ value: 'Almond', price: 4000 }], sugar: [{ value: 'No Sugar', price: 0 }] };
  const item = core.priceItem({ id: 'test', name: 'Kopi', category: 'coffee', price: 25000 }, { size: 'Large', milk: 'Almond', sugar: 'No Sugar', quantity: 2, unitPrice: 1 }, options);
  assert.equal(item.unitPrice, 34000); assert.equal(item.lineTotal, 68000);
  const totals = core.calculate([item], .03, { type: 'percent', value: 10 });
  assert.equal(totals.discount, 6800); assert.equal(totals.tax, 1836); assert.equal(totals.total, 63036);
  assert.equal(core.cashChange(totals.total, 100000), 36964);
  assert.throws(() => core.cashChange(totals.total, 1));
  assert.throws(() => core.calculate([item], .03, { type: 'percent', value: 101 }));
  const food = core.priceItem({ id: 'toast', name: 'Toast', category: 'food', price: 18000 }, { quantity: 1 }, options);
  assert.equal(food.unitPrice, 18000); assert.equal(food.size, 'Standard');
});

test('cashier APIs require real sessions, enforce roles, and reject cross-origin writes', async t => {
  const { call, cookie } = await fixture(t);
  assert.equal((await call('/api/pos/state')).status, 401);
  assert.equal((await call('/api/auth/login', { username: 'owner', password: 'incorrect' })).status, 401);
  assert.equal((await call('/api/pos/shifts/open', { openingCash: 0 }, cookie, { Origin: 'https://outside.example' })).status, 403);
  assert.equal((await call('/api/pos/staff', { name: 'Kasir', username: 'cashier', password: 'Test-password-123', role: 'cashier', active: true }, cookie)).status, 200);
  const staff = await call('/api/auth/login', { username: 'cashier', password: 'Test-password-123' });
  assert.equal(staff.status, 200);
  assert.equal((await call('/api/pos/settings', { storeName: 'Changed', taxPercent: 0 }, staff.cookie)).status, 403);
  assert.equal((await call('/api/pos/backup', null, staff.cookie)).status, 403);
  const state = await call('/api/pos/state', null, staff.cookie);
  assert.equal(state.data.staff.length, 0); assert.ok(!JSON.stringify(state.data).includes('password_hash'));
  assert.equal((await call('/api/auth/logout', {}, staff.cookie)).status, 200);
  assert.equal((await call('/api/pos/state', null, staff.cookie)).status, 401);
});

test('customer orders reserve stock once, protect tokens, and reject overselling', async t => {
  const { call, cookie } = await fixture(t);
  await call('/api/pos/products/salted-caramel/stock', { type: 'set', amount: 3, reason: 'Stok awal' }, cookie);
  const missingEmail = customerInput({ customer: { name: 'Tanpa Email', phone: '081234567890' } });
  assert.equal((await call('/api/customer/orders', missingEmail)).status, 400);
  const input = customerInput();
  const created = await call('/api/customer/orders', input);
  assert.equal(created.status, 201); assert.equal(created.data.order.totals.total, 70040);
  assert.equal(created.data.order.items[0].cost, undefined);
  const retry = await call('/api/customer/orders', input);
  assert.equal(retry.data.order.id, created.data.order.id);
  let catalog = await call('/api/catalog'); assert.equal(catalog.data.products.find(p => p.id === 'salted-caramel').stock, 1);
  const oversold = await call('/api/customer/orders', customerInput()); assert.equal(oversold.status, 409);
  const wrongToken = await call(`/api/customer/orders/${created.data.order.id}`, null, '', { 'X-Order-Token': 'wrong' }); assert.equal(wrongToken.status, 403);
  const cancelled = await call(`/api/customer/orders/${created.data.order.id}/cancel`, { reason: 'Ganti pesanan' }, '', { 'X-Order-Token': input.token }); assert.equal(cancelled.status, 200);
  await call(`/api/customer/orders/${created.data.order.id}/cancel`, { reason: 'Ulang' }, '', { 'X-Order-Token': input.token });
  catalog = await call('/api/catalog'); assert.equal(catalog.data.products.find(p => p.id === 'salted-caramel').stock, 3);
  const state = await call('/api/pos/state', null, cookie); assert.equal(state.data.orders.length, 1); assert.equal(state.data.stockMovements.length, 3);
});

test('cash settlement needs a shift, gives correct change, and cannot be counted twice', async t => {
  const { call, cookie } = await fixture(t);
  const result = await call('/api/pos/orders', customerInput({ paymentMethod: 'cash', discount: { type: 'percent', value: 10 } }), cookie);
  const order = result.data.order; assert.equal(order.totals.total, 63036);
  assert.equal((await call(`/api/pos/orders/${order.id}/pay`, { method: 'cash', tendered: 100000 }, cookie)).status, 409);
  await call('/api/pos/shifts/open', { openingCash: 100000 }, cookie);
  assert.equal((await call(`/api/pos/orders/${order.id}/pay`, { method: 'cash', tendered: 1 }, cookie)).status, 400);
  const paid = await call(`/api/pos/orders/${order.id}/pay`, { method: 'cash', tendered: 100000, expectedTotal: 63036 }, cookie);
  assert.equal(paid.data.order.payment.change, 36964); assert.equal(paid.data.order.status, 'queued');
  assert.equal((await call(`/api/pos/orders/${order.id}/pay`, { method: 'cash', tendered: 100000 }, cookie)).status, 409);
  assert.equal((await call(`/api/pos/orders/${order.id}/status`, { status: 'completed' }, cookie)).status, 409);
  for (const status of ['processing', 'ready', 'completed']) assert.equal((await call(`/api/pos/orders/${order.id}/status`, { status }, cookie)).status, 200);
  await call('/api/pos/cash', { direction: 'in', amount: 20000, reason: 'Tambahan modal' }, cookie);
  await call('/api/pos/cash', { direction: 'out', amount: 5000, reason: 'Perlengkapan' }, cookie);
  const state = (await call('/api/pos/state', null, cookie)).data;
  assert.equal(state.activeShift.expectedCash, 178036); assert.equal(state.today.net, 63036); assert.equal(state.today.transactions, 1);
  const closed = await call('/api/pos/shifts/close', { closingCash: 178000, note: 'Selisih hitung' }, cookie);
  assert.equal(closed.data.shift.variance, -36);
});

test('QRIS stays unpaid until the cashier verifies it and customer tracking updates', async t => {
  const { call, cookie } = await fixture(t);
  await call('/api/pos/shifts/open', { openingCash: 0 }, cookie);
  const input = customerInput(); const created = (await call('/api/customer/orders', input)).data;
  assert.equal(created.order.paymentStatus, 'unpaid'); assert.ok(created.qris.payload.includes('540570040'));
  assert.equal((await call(`/api/pos/orders/${created.order.id}/pay`, { method: 'qris' }, cookie)).status, 400);
  assert.equal((await call(`/api/pos/orders/${created.order.id}/pay`, { method: 'qris', confirmed: true, reference: 'QR-TEST-001' }, cookie)).status, 200);
  const tracked = await call(`/api/customer/orders/${created.order.id}`, null, '', { 'X-Order-Token': input.token });
  assert.equal(tracked.data.order.paymentStatus, 'paid'); assert.equal(tracked.data.qris, null); assert.equal(tracked.data.order.items[0].cost, undefined);
  const state = (await call('/api/pos/state', null, cookie)).data;
  assert.equal(state.activeShift.qrisSales, 70040); assert.equal(state.activeShift.expectedCash, 0);
  assert.equal((await call(`/api/customer/orders/${created.order.id}/cancel`, { reason: 'Tidak bisa batal setelah bayar' }, '', { 'X-Order-Token': input.token })).status, 409);
  for (const status of ['processing', 'ready', 'completed']) assert.equal((await call(`/api/pos/orders/${created.order.id}/status`, { status }, cookie)).status, 200);
  const delivered = await call(`/api/customer/orders/${created.order.id}`, null, '', { 'X-Order-Token': input.token });
  assert.equal(delivered.data.order.status, 'completed');
});

test('sends the customer receipt only after payment is confirmed', async t => {
  const sent = [];
  const { call, cookie } = await fixture(t, { receiptSender: async order => { sent.push(order); return { status: 'sent' }; } });
  await call('/api/pos/shifts/open', { openingCash: 0 }, cookie);
  const input = customerInput();
  const created = (await call('/api/customer/orders', input)).data.order;
  assert.equal(sent.length, 0);
  const paid = await call(`/api/pos/orders/${created.id}/pay`, { method: 'qris', confirmed: true }, cookie);
  assert.equal(paid.status, 200);
  assert.equal(paid.data.email.status, 'sent');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].customer.email, input.customer.email);
  assert.equal(sent[0].code, created.code);
});

test('prices are authoritative, historical totals stay fixed, and refunds reconcile cash', async t => {
  const { call, cookie } = await fixture(t);
  const p = (await call('/api/pos/state', null, cookie)).data.products.find(value => value.id === 'salted-caramel');
  await call('/api/pos/products/salted-caramel/stock', { type: 'set', amount: 5, reason: 'Stok awal' }, cookie);
  const input = customerInput({ expectedTotal: 1 }); assert.equal((await call('/api/customer/orders', input)).status, 409);
  const created = (await call('/api/customer/orders', customerInput())).data.order;
  await call('/api/pos/products', { ...p, price: 99000, stockTracked: true }, cookie);
  const original = (await call(`/api/pos/orders/${created.id}`, null, cookie)).data.order; assert.equal(original.totals.total, 70040);
  await call('/api/pos/shifts/open', { openingCash: 100000 }, cookie);
  await call(`/api/pos/orders/${created.id}/pay`, { method: 'cash', tendered: 100000 }, cookie);
  const refunded = await call(`/api/pos/orders/${created.id}/refund`, { method: 'cash', reason: 'Pengembalian disetujui', confirmed: true, restock: false }, cookie);
  assert.equal(refunded.status, 200); assert.equal(refunded.data.order.paymentStatus, 'refunded');
  assert.equal((await call(`/api/pos/orders/${created.id}/refund`, { method: 'cash', reason: 'Ulang', confirmed: true }, cookie)).status, 409);
  const state = (await call('/api/pos/state', null, cookie)).data;
  assert.equal(state.activeShift.expectedCash, 100000); assert.equal(state.today.gross, 70040); assert.equal(state.today.refunds, 70040); assert.equal(state.today.net, 0);
  assert.equal(state.products.find(value => value.id === p.id).stock, 3);
});

test('business backups restore transactionally without exporting sessions or credentials', async t => {
  const { call, cookie } = await fixture(t);
  const created = (await call('/api/customer/orders', customerInput())).data;
  const backup = (await call('/api/pos/backup', null, cookie)).data;
  assert.equal(backup.format, 'calcr-backup'); assert.ok(!JSON.stringify(backup).includes('password_hash')); assert.ok(!JSON.stringify(backup).includes('calcr_session'));
  const bad = structuredClone(backup); bad.orders[0].totals.total = 1;
  assert.equal((await call('/api/pos/backup/restore', bad, cookie)).status, 400);
  assert.equal((await call('/api/pos/state', null, cookie)).data.orders.length, 1);
  assert.equal((await call('/api/pos/backup/restore', backup, cookie)).status, 200);
  assert.equal((await call('/api/pos/state', null, cookie)).data.orders.length, 1);
  assert.equal((await call(`/api/customer/orders/${created.order.id}`, null, '', { 'X-Order-Token': created.token })).status, 403);
  const next = (await call('/api/customer/orders', customerInput())).data.order;
  assert.notEqual(next.code, created.order.code);
});

test('SQLite survives a server restart', async t => {
  const directory = await mkdtemp(join(process.env.CALCR_TEST_TEMP || tmpdir(), 'calcr-pos-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const dbPath = join(directory, 'test.sqlite');
  const initial = createCalcrServer({ dbPath }); initial.store.setup({ name: 'Owner', username: 'owner', password: 'Test-password-123' });
  const created = initial.store.createOrder(customerInput()); initial.store.close();
  const restarted = createCalcrServer({ dbPath });
  assert.equal(restarted.store.needsSetup(), false); assert.equal(restarted.store.orderDetail(created.order.id).order.totals.total, 70040); restarted.store.close();
});
