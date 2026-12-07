import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { randomBytes, randomUUID, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import core from '../js/pos-core.js';
import { createRepository, initializeDatabase } from './database.mjs';

export class AppError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
const now = () => new Date().toISOString();
const id = () => randomUUID();
const hash = value => createHash('sha256').update(value).digest('hex');
const json = value => JSON.stringify(value);
const parse = row => row ? JSON.parse(row.data) : null;
const text = (value, max = 250) => String(value ?? '').trim().slice(0, max);
const validEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
export function dayOf(value = Date.now()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(value));
  return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type).value).join('-');
}
function rangeFor(from = dayOf(), to = from) {
  for (const day of [from, to]) if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(`${day}T00:00:00+07:00`)) || dayOf(`${day}T00:00:00+07:00`) !== day) throw new AppError('Rentang tanggal tidak valid.');
  if (from > to) throw new AppError('Tanggal awal harus sebelum tanggal akhir.');
  return { from, to, start: new Date(`${from}T00:00:00+07:00`).toISOString(), end: new Date(Date.parse(`${to}T00:00:00+07:00`) + 86400000).toISOString() };
}
function passwordHash(password) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 200) throw new AppError('Sandi harus 8–200 karakter.');
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}
function passwordMatches(password, stored) {
  if (typeof password !== 'string' || password.length > 200) return false;
  const [salt, expected] = stored.split(':');
  const actual = scryptSync(password, salt, 64);
  const expectedBytes = Buffer.from(expected, 'hex');
  return actual.length === expectedBytes.length && timingSafeEqual(actual, expectedBytes);
}
const publicUser = row => row ? { id: row.id, username: row.username, name: row.name, role: row.role, active: Boolean(row.active), createdAt: row.created_at } : null;

export function createStore({ dbPath, rootDir, onChange = () => {} }) {
  if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  try { initializeDatabase(db, dbPath); } catch (error) { db.close(); throw error; }
  const repository = createRepository(db);
  const context = { window: {} };
  runInNewContext(readFileSync(join(rootDir, 'js/menu-data.js'), 'utf8'), context);
  runInNewContext(readFileSync(join(rootDir, 'js/qris-config.js'), 'utf8'), context);
  runInNewContext(readFileSync(join(rootDir, 'js/qris.js'), 'utf8'), context);
  const initial = JSON.parse(json(context.window.CALCR_MENU));
  const qr = context.window.CALCR_QRIS;
  const qrConfig = context.window.CALCR_QRIS_CONFIG;
  if (!db.prepare('SELECT id FROM settings WHERE id=1').get()) {
    const tables = ['Indoor', 'Outdoor'].flatMap(area => [1, 2, 3, 4, 5].map(number => ({ id: `${area}-A${number}`, name: `${area} · A${number}`, capacity: 2, active: true })));
    db.prepare('INSERT INTO settings(id,data) VALUES(1,?)').run(json({ storeName: 'CALCR Coffee', address: 'Bogor', phone: '', receiptFooter: 'Terima kasih. Good days, brewed.', taxRate: initial.taxRate, options: initial.options, defaults: initial.defaults, acceptingOrders: true, tables }));
    for (const product of initial.products) repository.saveProduct({ ...product, active: true, stockTracked: false, stock: 0, lowStock: 5, cost: 0 });
  }
  db.prepare('INSERT OR IGNORE INTO meta(key,value) VALUES(?,?)').run('revision', '0');
  const settings = () => parse(db.prepare('SELECT data FROM settings WHERE id=1').get());
  const products = repository.products;
  const product = repository.product;
  const order = repository.order;
  const activeShift = () => parse(db.prepare('SELECT data FROM shifts WHERE closed_at IS NULL ORDER BY opened_at DESC LIMIT 1').get());
  const saveProduct = repository.saveProduct;
  const saveOrder = repository.saveOrder;
  function audit(actor, action, entityId, detail = {}) {
    const entry = { id: id(), at: now(), actor: actor?.name || 'Pelanggan', actorId: actor?.id || null, action, entityId, detail };
    db.prepare('INSERT INTO audit(id,created_at,data) VALUES(?,?,?)').run(entry.id, entry.at, json(entry));
  }
  function transaction(action) {
    db.exec('BEGIN IMMEDIATE');
    let result;
    try { result = action(); db.prepare("UPDATE meta SET value=CAST(value AS INTEGER)+1 WHERE key='revision'").run(); db.exec('COMMIT'); }
    catch (error) { db.exec('ROLLBACK'); if (error instanceof AppError) throw error; throw new AppError(error.message); }
    onChange();
    return result;
  }
  function stockMovement(p, delta, reason, actor, orderId = null) {
    const movement = { id: id(), at: now(), productId: p.id, productName: p.name, delta, balance: p.stock, reason, actor: actor?.name || 'Pelanggan', orderId };
    db.prepare('INSERT INTO stock_movements(id,created_at,data) VALUES(?,?,?)').run(movement.id, movement.at, json(movement));
  }
  function restoreStock(value, actor, reason) {
    if (value.stockRestored) return;
    for (const item of value.items.filter(item => item.stockTracked)) {
      const p = product(item.productId);
      if (p) { p.stock += item.quantity; saveProduct(p); stockMovement(p, item.quantity, reason, actor, value.id); }
    }
    value.stockRestored = true;
  }
  function settle(value, input, actor) {
    if (value.paymentStatus !== 'unpaid' || value.status === 'cancelled') throw new AppError('Pesanan ini sudah dibayar atau dibatalkan.', 409);
    const shift = activeShift();
    if (!shift) throw new AppError('Buka shift kasir sebelum menerima pembayaran.', 409);
    if (input.expectedTotal !== undefined && input.expectedTotal !== value.totals.total) throw new AppError('Total pesanan berubah. Muat ulang rincian sebelum membayar.', 409);
    if (!['cash', 'qris'].includes(input.method)) throw new AppError('Pilih metode pembayaran.');
    if (input.method === 'qris' && input.confirmed !== true) throw new AppError('Konfirmasikan bahwa dana QRIS sudah masuk ke akun merchant.');
    const tendered = input.method === 'cash' ? core.integer(input.tendered, 'Uang diterima') : value.totals.total;
    const change = core.cashChange(value.totals.total, tendered);
    value.payment = { method: input.method, tendered, change, reference: text(input.reference, 100), at: now(), cashier: actor.name, cashierId: actor.id, shiftId: shift.id, amount: value.totals.total };
    value.paymentStatus = 'paid'; value.status = 'queued'; value.updatedAt = now();
    audit(actor, 'payment.received', value.id, { method: input.method, amount: value.totals.total });
  }
  function safeOrder(value) {
    if (!value) return null;
    const { tokenHash, requestKey, ...safe } = value;
    return safe;
  }
  function customerSafe(value) { const safe = safeOrder(value); return { ...safe, items: safe.items.map(({ cost, ...item }) => item) }; }
  function requireOrder(orderId) { const value = order(orderId); if (!value) throw new AppError('Pesanan tidak ditemukan.', 404); return value; }
  function requireToken(orderId, token) {
    const value = requireOrder(orderId);
    if (typeof token !== 'string' || hash(token) !== value.tokenHash) throw new AppError('Akses pesanan tidak valid.', 403);
    return value;
  }
  function qrFor(value) {
    if (value.paymentStatus !== 'unpaid' || value.status === 'cancelled' || value.totals.total <= 0 || value.totals.total > qrConfig.maxAmount) return null;
    return { payload: qr.createPayload(qrConfig.staticPayload, value.totals.total, qrConfig.maxAmount), merchant: qr.inspectSource(qrConfig.staticPayload).merchant, amount: value.totals.total };
  }
  function cashSummary(shift) {
    if (!shift) return null;
    const entries = repository.orders('WHERE b.tanggal_pembayaran IS NOT NULL');
    const payments = entries.filter(value => value.payment?.shiftId === shift.id);
    const refunds = entries.filter(value => value.refund?.shiftId === shift.id);
    const moves = db.prepare('SELECT data FROM cash_movements WHERE shift_id=?').all(shift.id).map(parse);
    const cashSales = payments.filter(value => value.payment.method === 'cash').reduce((sum, value) => sum + value.payment.amount, 0);
    const qrisSales = payments.filter(value => value.payment.method === 'qris').reduce((sum, value) => sum + value.payment.amount, 0);
    const cashRefunds = refunds.filter(value => value.refund.method === 'cash').reduce((sum, value) => sum + value.refund.amount, 0);
    const cashIn = moves.filter(value => value.direction === 'in').reduce((sum, value) => sum + value.amount, 0);
    const cashOut = moves.filter(value => value.direction === 'out').reduce((sum, value) => sum + value.amount, 0);
    return { ...shift, cashSales, qrisSales, cashRefunds, cashIn, cashOut, transactions: payments.length, expectedCash: shift.openingCash + cashSales + cashIn - cashOut - cashRefunds };
  }
  function report(from, to) {
    const range = rangeFor(from, to);
    const sales = repository.orders('WHERE b.tanggal_pembayaran>=? AND b.tanggal_pembayaran<? ORDER BY b.tanggal_pembayaran DESC', range.start, range.end);
    const refunded = repository.orders('WHERE b.tanggal_refund>=? AND b.tanggal_refund<?', range.start, range.end);
    const sum = key => sales.reduce((total, value) => total + value.totals[key], 0);
    const revenue = sales.reduce((total, value) => total + value.payment.amount, 0);
    const refunds = refunded.reduce((total, value) => total + value.refund.amount, 0);
    const methods = ['cash', 'qris'].map(method => ({ method, amount: sales.filter(value => value.payment.method === method).reduce((total, value) => total + value.payment.amount, 0), count: sales.filter(value => value.payment.method === method).length }));
    const itemMap = new Map(); const days = new Map();
    for (const value of sales) {
      const day = dayOf(value.payment.at);
      days.set(day, (days.get(day) || 0) + value.payment.amount);
      for (const item of value.items) { const row = itemMap.get(item.productId) || { id: item.productId, name: item.name, quantity: 0, revenue: 0 }; row.quantity += item.quantity; row.revenue += item.lineTotal; itemMap.set(item.productId, row); }
    }
    return { from: range.from, to: range.to, transactions: sales.length, subtotal: sum('subtotal'), discount: sum('discount'), tax: sum('tax'), gross: revenue, refunds, net: revenue - refunds, methods, topProducts: [...itemMap.values()].sort((a, b) => b.quantity - a.quantity), days: [...days].map(([day, amount]) => ({ day, amount })).sort((a, b) => a.day.localeCompare(b.day)), orders: sales.map(safeOrder), refundedOrders: refunded.map(safeOrder) };
  }
  return {
    db,
    close() { db.close(); },
    needsSetup() { return !repository.hasUsers(); },
    setup(input) {
      return transaction(() => {
        if (repository.hasUsers()) throw new AppError('Akun awal sudah dibuat.', 409);
        const username = text(input.username, 40).toLowerCase(); const name = text(input.name, 80);
        if (!/^[a-z0-9._-]{3,40}$/.test(username) || !name) throw new AppError('Isi nama dan nama pengguna (3–40 karakter).');
        const userId = id();
        repository.saveUser({ id: userId, username, name, role: 'admin', password_hash: passwordHash(input.password), active: true, created_at: now() });
        db.prepare('UPDATE tbl_menu SET id_admin=? WHERE id_admin IS NULL').run(repository.adminId(userId));
        audit({ id: userId, name }, 'system.setup', userId);
        return publicUser(repository.user(userId));
      });
    },
    login(username, password) {
      const user = repository.userByUsername(text(username, 40).toLowerCase());
      if (!user?.active || !passwordMatches(password, user.password_hash)) throw new AppError('Nama pengguna atau sandi tidak sesuai.', 401);
      const token = randomBytes(32).toString('hex'); const expiresAt = new Date(Date.now() + 12 * 3600000).toISOString();
      db.prepare('DELETE FROM sessions WHERE expires_at<?').run(now());
      db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hash(token), repository.adminId(user.id), expiresAt);
      return { token, user: publicUser(user), expiresAt };
    },
    authenticate(token) { if (!token) return null; return publicUser(repository.authenticate(hash(token), now())); },
    logout(token) { if (token) db.prepare('DELETE FROM sessions WHERE token_hash=?').run(hash(token)); },
    catalog() { const config = settings(); return { products: products().filter(p => p.active).map(({ cost, ...p }) => p), options: config.options, defaults: config.defaults, taxRate: config.taxRate, maxQuantity: 99, store: { name: config.storeName, address: config.address }, acceptingOrders: config.acceptingOrders, tables: config.tables.filter(table => table.active) }; },
    state(actor) {
      return { revision: Number(db.prepare("SELECT value FROM meta WHERE key='revision'").get().value), user: actor, settings: settings(), products: products(), orders: repository.orders('ORDER BY o.tanggal_pesanan DESC LIMIT 300').map(safeOrder), activeShift: cashSummary(activeShift()), shifts: db.prepare('SELECT data FROM shifts ORDER BY opened_at DESC LIMIT 40').all().map(parse), stockMovements: db.prepare('SELECT data FROM stock_movements ORDER BY created_at DESC LIMIT 100').all().map(parse), cashMovements: db.prepare('SELECT data FROM cash_movements ORDER BY created_at DESC LIMIT 100').all().map(parse), staff: actor.role === 'admin' ? repository.users().map(publicUser) : [], audit: db.prepare('SELECT data FROM audit ORDER BY created_at DESC LIMIT 100').all().map(parse), today: report(dayOf(), dayOf()), todayDate: dayOf() };
    },
    createOrder(input, actor = null) {
      return transaction(() => {
        const config = settings();
        if (!actor && !config.acceptingOrders) throw new AppError('Pemesanan sedang ditutup. Silakan hubungi kasir.', 409);
        const requestKey = text(input.requestKey, 100);
        if (!/^[a-zA-Z0-9-]{8,100}$/.test(requestKey)) throw new AppError('Kode permintaan pesanan tidak valid.');
        const existing = repository.orderByRequest(requestKey);
        if (existing) {
          if (!actor && (typeof input.token !== 'string' || hash(input.token) !== existing.tokenHash)) throw new AppError('Kode permintaan sudah digunakan.', 409);
          return { order: actor ? safeOrder(existing) : customerSafe(existing), token: actor ? undefined : input.token, qris: qrFor(existing) };
        }
        const phone = String(input.customer?.phone ?? '').trim();
        const customer = { name: text(input.customer?.name, 100) || (actor ? 'Pelanggan' : ''), phone: phone.replace(/[ ()-]/g, ''), email: text(input.customer?.email, 120) };
        if (!customer.name || (!actor && !phone) || (phone && (!/^[+0-9 ()-]{9,20}$/.test(phone) || !/^\+?\d{9,15}$/.test(customer.phone) || customer.phone.length > 15))) throw new AppError('Isi nama dan nomor ponsel yang valid (maksimal 15 karakter setelah pemisah dihapus).');
        if (!actor && !customer.email) throw new AppError('Isi email untuk menerima struk pesanan.');
        if (customer.email && !validEmail(customer.email)) throw new AppError('Alamat email tidak valid.');
        if (!Array.isArray(input.items) || !input.items.length || input.items.length > 100) throw new AppError('Pilih minimal satu menu.');
        const items = [];
        for (const raw of input.items) {
          const p = product(raw.productId); const priced = core.priceItem(p, raw, config.options);
          const found = items.find(item => core.sameVariant(item, priced));
          if (found) { found.quantity = core.integer(found.quantity + priced.quantity, 'Jumlah kombinasi menu', 1, 99); found.lineTotal = found.quantity * found.unitPrice; }
          else items.push({ ...priced, stockTracked: p.stockTracked });
        }
        const totals = core.calculate(items, config.taxRate, actor ? input.discount : undefined);
        if (input.expectedTotal !== undefined && input.expectedTotal !== totals.total) throw new AppError('Harga atau pajak berubah. Muat ulang menu dan periksa kembali total pesanan.', 409);
        if (!['cash', 'qris'].includes(input.paymentMethod)) throw new AppError('Pilih metode pembayaran.');
        if (input.paymentMethod === 'qris' && totals.total > qrConfig.maxAmount) throw new AppError('Total melebihi batas QRIS Rp10.000.000. Gunakan tunai atau sesuaikan pesanan.');
        const orderId = id(); const date = dayOf().replaceAll('-', '');
        const sequenceKey = `sequence:${date}`;
        const sequence = Number(db.prepare('SELECT value FROM meta WHERE key=?').get(sequenceKey)?.value || 0) + 1;
        db.prepare('INSERT INTO meta VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(sequenceKey, String(sequence));
        const token = text(input.token, 100) || randomBytes(32).toString('hex');
        if (!actor && !/^[a-f0-9]{64}$/.test(token)) throw new AppError('Token pesanan tidak valid.');
        const table = String(input.table ?? '').trim() || 'Takeaway';
        if (table.length > 10) throw new AppError('Kode meja maksimal 10 karakter.');
        const value = { id: orderId, code: `CAL-${date}-${String(sequence).padStart(4, '0')}`, requestKey, tokenHash: hash(token), source: actor ? 'cashier' : 'customer', customer, table, service: input.service === 'takeaway' ? 'takeaway' : 'dinein', note: text(input.note, 500), items, totals, requestedMethod: input.paymentMethod, status: 'new', paymentStatus: 'unpaid', payment: null, refund: null, createdAt: now(), updatedAt: now(), createdBy: actor?.name || customer.name, stockRestored: false };
        value.store = { storeName: config.storeName, address: config.address, phone: config.phone, receiptFooter: config.receiptFooter };
        const needed = new Map();
        for (const item of items.filter(item => item.stockTracked)) needed.set(item.productId, (needed.get(item.productId) || 0) + item.quantity);
        for (const [productId, quantity] of needed) {
          const p = product(productId);
          if (p.stock < quantity) throw new AppError(`Stok ${p.name} tersisa ${p.stock}. Sesuaikan jumlah pesanan.`, 409);
          p.stock -= quantity; saveProduct(p); stockMovement(p, -quantity, `Reservasi ${value.code}`, actor, orderId);
        }
        if (actor && input.payment) settle(value, { ...input.payment, expectedTotal: totals.total }, actor);
        saveOrder(value); audit(actor, 'order.created', orderId, { code: value.code, source: value.source, total: totals.total });
        return { order: actor ? safeOrder(value) : customerSafe(value), token: actor ? undefined : token, qris: qrFor(value) };
      });
    },
    customerOrder(orderId, token) { const value = requireToken(orderId, token); return { order: customerSafe(value), qris: qrFor(value) }; },
    orderDetail(orderId) { const value = requireOrder(orderId); return { order: safeOrder(value), qris: qrFor(value) }; },
    cancelOrder(orderId, reason, actor, token) {
      return transaction(() => {
        const value = actor ? requireOrder(orderId) : requireToken(orderId, token);
        if (value.status === 'cancelled') return actor ? safeOrder(value) : customerSafe(value);
        if (value.paymentStatus !== 'unpaid') throw new AppError('Pesanan sudah dibayar. Gunakan pencatatan refund oleh admin.', 409);
        const note = text(reason, 250); if (!note) throw new AppError('Isi alasan pembatalan.');
        restoreStock(value, actor, `Pembatalan ${value.code}`); value.status = 'cancelled'; value.cancelReason = note; value.updatedAt = now();
        saveOrder(value); audit(actor, 'order.cancelled', value.id, { reason: note }); return actor ? safeOrder(value) : customerSafe(value);
      });
    },
    payOrder(orderId, input, actor) { return transaction(() => { const value = requireOrder(orderId); settle(value, input, actor); saveOrder(value); return safeOrder(value); }); },
    progressOrder(orderId, status, actor) {
      return transaction(() => {
        const value = requireOrder(orderId);
        if (value.paymentStatus !== 'paid' || !({ queued: 'processing', processing: 'ready', ready: 'completed' }[value.status] === status)) throw new AppError('Perubahan status pesanan tidak tersedia.', 409);
        value.status = status; value.updatedAt = now(); saveOrder(value); audit(actor, `order.${status}`, value.id); return safeOrder(value);
      });
    },
    refundOrder(orderId, input, actor) {
      return transaction(() => {
        const value = requireOrder(orderId);
        if (value.paymentStatus !== 'paid') throw new AppError('Pesanan belum dibayar atau sudah direfund.', 409);
        const reason = text(input.reason, 250); if (!reason || input.confirmed !== true || !['cash', 'qris'].includes(input.method)) throw new AppError('Isi alasan dan konfirmasi bahwa dana refund sudah dikembalikan.');
        const shift = activeShift(); if (!shift) throw new AppError('Buka shift sebelum mencatat refund.', 409);
        if (input.restock === true) restoreStock(value, actor, `Refund ${value.code}`);
        value.refund = { at: now(), by: actor.name, actorId: actor.id, shiftId: shift.id, method: input.method, reason, restock: input.restock === true, amount: value.totals.total };
        value.paymentStatus = 'refunded'; value.status = 'refunded'; value.updatedAt = now(); saveOrder(value); audit(actor, 'payment.refunded', value.id, value.refund); return safeOrder(value);
      });
    },
    saveProduct(input, actor) {
      return transaction(() => {
        const old = input.id ? product(input.id) : null; if (input.id && !old) throw new AppError('Menu tidak ditemukan.', 404);
        const name = text(input.name, 100); if (!name || !['coffee', 'non-coffee', 'food', 'snack'].includes(input.category)) throw new AppError('Isi nama dan kategori menu.');
        const image = String(input.image ?? '').trim(); const detailImage = String(input.detailImage || image).trim();
        if (image.length > 255 || detailImage.length > 255) throw new AppError('Lokasi gambar maksimal 255 karakter.');
        if (![image, detailImage].every(path => /^(img|Element)\//.test(path) && !path.includes('..') && !/[<>"'\\]/.test(path))) throw new AppError('Gunakan lokasi gambar di folder img atau Element.');
        const value = { id: old?.id || `menu-${id()}`, name, category: input.category, description: text(input.description, 300), price: core.integer(input.price, 'Harga', 1), cost: core.integer(input.cost || 0, 'HPP'), image, detailImage, active: input.active !== false, customizable: !['food', 'snack'].includes(input.category), stockTracked: Boolean(input.stockTracked), stock: old?.stock || 0, lowStock: core.integer(input.lowStock ?? 5, 'Batas stok', 0, 1000000) };
        saveProduct(value, actor.id); audit(actor, old ? 'product.updated' : 'product.created', value.id, { name, price: value.price }); return value;
      });
    },
    adjustStock(productId, input, actor) {
      return transaction(() => {
        const p = product(productId); if (!p) throw new AppError('Menu tidak ditemukan.', 404);
        const amount = core.integer(input.amount, 'Jumlah stok', input.type === 'set' ? 0 : 1, 1000000); const reason = text(input.reason, 250);
        if (!reason || !['in', 'out', 'set'].includes(input.type)) throw new AppError('Pilih jenis pergerakan dan isi keterangannya.');
        const delta = input.type === 'in' ? amount : input.type === 'out' ? -amount : amount - p.stock;
        if (p.stock + delta < 0) throw new AppError('Stok tidak boleh menjadi negatif.');
        p.stock += delta; p.stockTracked = true; saveProduct(p); stockMovement(p, delta, reason, actor); audit(actor, 'stock.adjusted', p.id, { delta, reason }); return p;
      });
    },
    openShift(input, actor) {
      return transaction(() => { if (activeShift()) throw new AppError('Masih ada shift yang terbuka.', 409); const shift = { id: id(), openedAt: now(), openedBy: actor.name, openedById: actor.id, openingCash: core.integer(input.openingCash, 'Modal kas'), openingNote: text(input.note), closedAt: null }; db.prepare('INSERT INTO shifts VALUES(?,?,?,?)').run(shift.id, shift.openedAt, null, json(shift)); audit(actor, 'shift.opened', shift.id, { openingCash: shift.openingCash }); return shift; });
    },
    closeShift(input, actor) {
      return transaction(() => { const shift = cashSummary(activeShift()); if (!shift) throw new AppError('Tidak ada shift yang terbuka.', 409); const closingCash = core.integer(input.closingCash, 'Kas terhitung'); const value = { ...shift, closingCash, variance: closingCash - shift.expectedCash, closingNote: text(input.note), closedAt: now(), closedBy: actor.name }; db.prepare('UPDATE shifts SET closed_at=?,data=? WHERE id=? AND closed_at IS NULL').run(value.closedAt, json(value), value.id); audit(actor, 'shift.closed', value.id, { variance: value.variance, expectedCash: value.expectedCash, closingCash }); return value; });
    },
    cashMovement(input, actor) {
      return transaction(() => { const shift = activeShift(); if (!shift) throw new AppError('Buka shift terlebih dahulu.', 409); const reason = text(input.reason, 250); if (!reason || !['in', 'out'].includes(input.direction)) throw new AppError('Isi jenis dan keterangan mutasi kas.'); const movement = { id: id(), shiftId: shift.id, at: now(), direction: input.direction, amount: core.integer(input.amount, 'Nominal', 1), reason, by: actor.name }; db.prepare('INSERT INTO cash_movements VALUES(?,?,?,?)').run(movement.id, shift.id, movement.at, json(movement)); audit(actor, 'cash.movement', movement.id, movement); return movement; });
    },
    saveSettings(input, actor) {
      return transaction(() => {
        const current = settings(); const taxPercent = Number(input.taxPercent);
        if (!text(input.storeName, 80) || !Number.isFinite(taxPercent) || taxPercent < 0 || taxPercent > 100) throw new AppError('Nama toko dan pajak belum valid.');
        const publicUrl = text(input.publicUrl, 200);
        if (publicUrl && !/^https?:\/\//.test(publicUrl)) throw new AppError('Alamat web pelanggan harus diawali http:// atau https://.');
        const value = { ...current, storeName: text(input.storeName, 80), address: text(input.address, 200), phone: text(input.phone, 30), publicUrl: publicUrl.replace(/\/$/, ''), receiptFooter: text(input.receiptFooter, 250), acceptingOrders: input.acceptingOrders !== false, taxRate: taxPercent / 100 };
        if (input.options) for (const key of ['size', 'milk', 'sugar']) { if (!Array.isArray(input.options[key]) || input.options[key].length !== current.options[key].length) throw new AppError('Pilihan menu tidak valid.'); value.options[key] = current.options[key].map(option => ({ ...option, price: core.integer(input.options[key].find(entry => entry.value === option.value)?.price, 'Biaya pilihan') })); }
        db.prepare('UPDATE settings SET data=? WHERE id=1').run(json(value)); audit(actor, 'settings.updated', 'store'); return value;
      });
    },
    saveTable(input, actor) {
      return transaction(() => { const config = settings(); const tableId = String(input.id ?? '').trim(); if (!/^[a-zA-Z0-9_-]{1,10}$/.test(tableId) || !text(input.name, 80)) throw new AppError('Isi kode meja (maksimal 10 karakter) dan nama meja.'); const value = { id: tableId, name: text(input.name, 80), capacity: core.integer(input.capacity || 2, 'Kapasitas', 1, 100), active: input.active !== false }; const index = config.tables.findIndex(table => table.id === tableId); if (index === -1) config.tables.push(value); else config.tables[index] = value; db.prepare('UPDATE settings SET data=? WHERE id=1').run(json(config)); audit(actor, 'table.updated', tableId, value); return value; });
    },
    saveStaff(input, actor) {
      return transaction(() => {
        const old = input.id ? repository.user(input.id) : null;
        if (input.id && !old) throw new AppError('Staf tidak ditemukan.', 404);
        const username = text(input.username, 40).toLowerCase(); const name = text(input.name, 80); const role = input.role === 'admin' ? 'admin' : 'cashier'; const active = input.active !== false;
        if (!name || !/^[a-z0-9._-]{3,40}$/.test(username)) throw new AppError('Nama dan nama pengguna belum valid.');
        if (old?.id === actor.id && (!active || role !== 'admin')) throw new AppError('Akun admin yang sedang digunakan harus tetap aktif sebagai admin.');
        const password = input.password ? passwordHash(input.password) : old?.password_hash;
        if (!password) throw new AppError('Isi sandi untuk staf baru.');
        const userId = old?.id || id();
        const duplicate = repository.userByUsername(username);
        if (duplicate && duplicate.id !== userId) throw new AppError('Nama pengguna sudah dipakai.', 409);
        repository.saveUser({ id: userId, username, name, role, password_hash: password, active, created_at: old?.created_at || now() });
        if (old && (input.password || !active || old.role !== role)) db.prepare('DELETE FROM sessions WHERE user_id=?').run(repository.adminId(userId));
        audit(actor, 'staff.updated', userId, { name, role, active }); return publicUser(repository.user(userId));
      });
    },
    report,
    backup() { return { format: 'calcr-backup', version: 1, exportedAt: now(), settings: settings(), products: products(), orders: repository.orders().map(value => ({ ...value, tokenHash: '' })), shifts: db.prepare('SELECT data FROM shifts').all().map(parse), stockMovements: db.prepare('SELECT data FROM stock_movements').all().map(parse), cashMovements: db.prepare('SELECT data FROM cash_movements').all().map(parse), audit: db.prepare('SELECT data FROM audit').all().map(parse), sequences: db.prepare("SELECT key,value FROM meta WHERE key LIKE 'sequence:%'").all() }; },
    restoreBackup(input, actor) {
      if (activeShift()) throw new AppError('Tutup shift sebelum memulihkan cadangan.');
      if (input?.format !== 'calcr-backup' || input.version !== 1 || !Array.isArray(input.orders) || !Array.isArray(input.products) || !input.settings?.options || input.products.length > 10000 || input.orders.length > 100000) throw new AppError('Format cadangan tidak sesuai.');
      const unique = entries => new Set(entries.map(entry => entry.id)).size === entries.length && entries.every(entry => typeof entry.id === 'string' && entry.id.length <= 100);
      if (!unique(input.products) || !unique(input.orders) || !Array.isArray(input.shifts) || input.shifts.filter(shift => !shift.closedAt).length > 1) throw new AppError('Cadangan memiliki data ganda atau shift yang tidak valid.');
      for (const value of input.orders) {
        const calculation = core.calculate(value.items, value.totals.taxRate, { type: value.totals.discountType, value: value.totals.discountInput });
        if (calculation.total !== value.totals.total || (value.payment && value.payment.amount !== calculation.total) || (value.refund && value.refund.amount !== calculation.total)) throw new AppError('Perhitungan transaksi dalam cadangan tidak sesuai.');
      }
      return transaction(() => {
        for (const table of ['tbl_pesanan', 'tbl_customer', 'tbl_menu', 'shifts', 'stock_movements', 'cash_movements', 'audit']) db.exec(`DELETE FROM ${table}`);
        db.prepare('UPDATE settings SET data=? WHERE id=1').run(json(input.settings));
        for (const p of input.products) saveProduct(p, actor.id);
        for (const value of input.orders) { value.tokenHash = hash(randomBytes(32)); saveOrder(value); }
        for (const value of input.shifts) db.prepare('INSERT INTO shifts VALUES(?,?,?,?)').run(value.id, value.openedAt, value.closedAt, json(value));
        for (const value of input.stockMovements || []) db.prepare('INSERT INTO stock_movements VALUES(?,?,?)').run(value.id, value.at, json(value));
        for (const value of input.cashMovements || []) db.prepare('INSERT INTO cash_movements VALUES(?,?,?,?)').run(value.id, value.shiftId, value.at, json(value));
        for (const value of input.audit || []) db.prepare('INSERT INTO audit VALUES(?,?,?)').run(value.id, value.at, json(value));
        db.prepare("DELETE FROM meta WHERE key LIKE 'sequence:%'").run();
        for (const value of input.sequences || []) if (/^sequence:\d{8}$/.test(value.key)) db.prepare('INSERT OR REPLACE INTO meta VALUES(?,?)').run(value.key, String(core.integer(Number(value.value), 'Urutan pesanan')));
        audit(actor, 'backup.restored', 'system', { orders: input.orders.length }); return { restored: true };
      });
    },
  };
}
