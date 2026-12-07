import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createStore } from '../server/store.mjs';
import { initializeDatabase } from '../server/database.mjs';

const rootDir = fileURLToPath(new URL('..', import.meta.url));
const open = dbPath => createStore({ rootDir, dbPath });
const credentials = { name: 'Pemilik', username: 'owner', password: 'Test-password-123' };
const input = (overrides = {}) => ({ requestKey: randomUUID(), token: randomBytes(32).toString('hex'), customer: { name: 'Pelanggan', phone: '081234567890', email: 'pelanggan@example.com' }, table: 'Outdoor-A5', paymentMethod: 'qris', items: [{ productId: 'salted-caramel', size: 'Large', milk: 'Almond', sugar: 'No Sugar', quantity: 2 }], ...overrides });
async function directory(t) {
  const path = await mkdtemp(join(process.env.CALCR_TEST_TEMP || tmpdir(), 'calcr-database-'));
  t.after(() => rm(path, { recursive: true, force: true }));
  return path;
}

// Format persis sebelum normalisasi, termasuk FK sesi ke UUID users.
function writeLegacy(path, source) {
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE users(id TEXT PRIMARY KEY,username TEXT NOT NULL UNIQUE,name TEXT NOT NULL,role TEXT NOT NULL,password_hash TEXT NOT NULL,active INTEGER NOT NULL,created_at TEXT NOT NULL);
    CREATE TABLE sessions(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL,expires_at TEXT NOT NULL,FOREIGN KEY(user_id) REFERENCES users(id));
    CREATE TABLE products(id TEXT PRIMARY KEY,data TEXT NOT NULL);
    CREATE TABLE orders(id TEXT PRIMARY KEY,code TEXT NOT NULL UNIQUE,request_key TEXT NOT NULL UNIQUE,token_hash TEXT NOT NULL,source TEXT NOT NULL,status TEXT NOT NULL,payment_status TEXT NOT NULL,created_at TEXT NOT NULL,paid_at TEXT,refunded_at TEXT,data TEXT NOT NULL);`);
  const backup = source.backup();
  for (const user of source.db.prepare('SELECT public_id AS id,username,nama_admin AS name,role,password AS password_hash,active,created_at FROM tbl_admin').all()) {
    db.prepare('INSERT INTO users VALUES(?,?,?,?,?,?,?)').run(user.id, user.username, user.name, user.role, user.password_hash, user.active, user.created_at);
  }
  for (const session of source.db.prepare('SELECT s.token_hash,a.public_id AS user_id,s.expires_at FROM sessions s JOIN tbl_admin a ON a.id_admin=s.user_id').all()) db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(session.token_hash, session.user_id, session.expires_at);
  for (const product of backup.products) db.prepare('INSERT INTO products VALUES(?,?)').run(product.id, JSON.stringify(product));
  for (const value of backup.orders) {
    value.tokenHash = source.db.prepare('SELECT token_hash FROM tbl_pesanan WHERE public_id=?').get(value.id).token_hash;
    db.prepare('INSERT INTO orders VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(value.id, value.code, value.requestKey, value.tokenHash, value.source, value.status, value.paymentStatus, value.createdAt, value.payment?.at || null, value.refund?.at || null, JSON.stringify(value));
  }
  for (const table of ['meta', 'settings', 'shifts', 'stock_movements', 'cash_movements', 'audit']) {
    db.exec(source.db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name=?").get(table).sql);
    for (const row of source.db.prepare(`SELECT * FROM ${table}`).all()) db.prepare(`INSERT INTO ${table} VALUES(${Object.keys(row).map(() => '?').join(',')})`).run(...Object.values(row));
  }
  db.close();
}

test('orders use the six relational tables, keep variant snapshots, and link the cashier', t => {
  const store = open(':memory:'); t.after(() => store.close());
  const actor = store.setup(credentials);
  const firstInput = input();
  const created = store.createOrder(firstInput).order;
  const query = `SELECT o.id_pesanan,c.id_customer,m.id_menu,m.id_admin,d.id_detail,d.jumlah,d.harga_satuan,d.subtotal,d.catatan,b.id_pembayaran,b.status_pembayaran,b.jumlah_bayar,b.tanggal_pembayaran
    FROM tbl_pesanan o JOIN tbl_customer c ON c.id_customer=o.id_customer
    JOIN tbl_detail_pesanan d ON d.id_pesanan=o.id_pesanan JOIN tbl_menu m ON m.id_menu=d.id_menu
    JOIN tbl_pembayaran b ON b.id_pesanan=o.id_pesanan WHERE o.public_id=?`;
  const row = store.db.prepare(query).get(created.id);
  for (const name of ['id_pesanan', 'id_customer', 'id_menu', 'id_admin', 'id_detail', 'id_pembayaran']) assert.equal(typeof row[name], 'number');
  assert.equal(row.jumlah, 2); assert.equal(row.harga_satuan, 34000); assert.equal(row.subtotal, 68000);
  assert.equal(row.catatan, 'Large · Almond · No Sugar');
  assert.equal(row.status_pembayaran, 'unpaid'); assert.equal(row.jumlah_bayar, 0); assert.equal(row.tanggal_pembayaran, null);
  store.createOrder(firstInput);
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM tbl_pembayaran').get().n, 1);
  store.createOrder(input({ items: [firstInput.items[0], { ...firstInput.items[0], size: 'Regular' }] }));
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM tbl_customer').get().n, 1);
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM tbl_detail_pesanan').get().n, 3);
  const product = store.catalog().products.find(value => value.id === 'salted-caramel');
  store.saveProduct({ ...product, name: 'Nama baru', price: 99000 }, actor);
  assert.equal(store.orderDetail(created.id).order.items[0].name, 'SALTED CARAMEL');
  assert.equal(store.orderDetail(created.id).order.totals.total, 70040);
  // Katalog benar-benar membaca kolom relasional, bukan salinan JSON.
  store.db.prepare('UPDATE tbl_menu SET harga=27000 WHERE kode_menu=?').run(product.id);
  assert.equal(store.catalog().products.find(value => value.id === product.id).price, 27000);
  store.openShift({ openingCash: 0 }, actor);
  store.payOrder(created.id, { method: 'cash', tendered: 100000 }, actor);
  store.progressOrder(created.id, 'processing', actor);
  assert.equal(store.db.prepare(query).get(created.id).id_detail, row.id_detail);
  const payment = store.db.prepare('SELECT b.*,a.public_id FROM tbl_pembayaran b JOIN tbl_admin a ON a.id_admin=b.id_admin WHERE b.id_pesanan=?').get(row.id_pesanan);
  assert.equal(payment.public_id, actor.id); assert.equal(payment.jumlah_bayar, 70040); assert.equal(payment.kembalian, 29960);
  const paid = store.orderDetail(created.id).order;
  assert.equal(paid.requestedMethod, 'qris'); assert.equal(paid.payment.method, 'cash');
  assert.throws(() => store.db.prepare('DELETE FROM tbl_menu WHERE id_menu=?').run(row.id_menu), /FOREIGN KEY/);
  assert.deepEqual(store.db.prepare('PRAGMA foreign_key_check').all(), []);
});

test('one order can have multiple payment rows while application reads the latest without duplicating orders', t => {
  const store = open(':memory:'); t.after(() => store.close());
  const actor = store.setup(credentials);
  const order = store.createOrder(input()).order;
  const internalOrderId = store.db.prepare('SELECT id_pesanan FROM tbl_pesanan WHERE public_id=?').get(order.id).id_pesanan;
  store.db.prepare(`INSERT INTO tbl_pembayaran(id_pesanan,metode_pembayaran,jumlah_bayar,status_pembayaran,uang_diterima,kembalian)
    VALUES(?,'qris',0,'unpaid',0,0)`).run(internalOrderId);
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM tbl_pembayaran WHERE id_pesanan=?').get(internalOrderId).n, 2);
  assert.equal(store.state(actor).orders.length, 1);

  store.openShift({ openingCash: 0 }, actor);
  store.payOrder(order.id, { method: 'cash', tendered: 100000 }, actor);
  const payments = store.db.prepare('SELECT status_pembayaran FROM tbl_pembayaran WHERE id_pesanan=? ORDER BY id_pembayaran').all(internalOrderId);
  assert.deepEqual(payments.map(payment => payment.status_pembayaran), ['unpaid', 'paid']);
  assert.equal(store.orderDetail(order.id).order.payment.method, 'cash');
  assert.equal(store.state(actor).orders.length, 1);
  assert.deepEqual(store.db.prepare('PRAGMA foreign_key_check').all(), []);
});

test('legacy migration preserves accounts, sessions, orders, payments, stock, refunds, and backups', async t => {
  const path = await directory(t); const dbPath = join(path, 'legacy.sqlite');
  const source = open(':memory:'); t.after(() => source.close());
  const actor = source.setup(credentials); const session = source.login(credentials.username, credentials.password);
  source.adjustStock('salted-caramel', { type: 'set', amount: 20, reason: 'Stok awal' }, actor);
  source.openShift({ openingCash: 100000 }, actor);
  const pendingInput = input(); const pending = source.createOrder(pendingInput).order;
  const paid = source.createOrder(input()).order;
  source.payOrder(paid.id, { method: 'cash', tendered: 100000 }, actor);
  const refunded = source.createOrder(input()).order;
  source.payOrder(refunded.id, { method: 'qris', confirmed: true }, actor);
  source.refundOrder(refunded.id, { method: 'cash', confirmed: true, restock: true, reason: 'Pengembalian' }, actor);
  const cancelled = source.createOrder(input()).order;
  source.cancelOrder(cancelled.id, 'Ganti pesanan', actor);
  source.closeShift({ closingCash: 100000 }, actor);
  const before = source.state(actor); const backup = source.backup();
  writeLegacy(dbPath, source);
  const migrated = open(dbPath);
  assert.deepEqual(migrated.state(actor), before);
  assert.deepEqual(migrated.authenticate(session.token), actor);
  assert.deepEqual(migrated.login(credentials.username, credentials.password).user, actor);
  assert.equal(migrated.customerOrder(pending.id, pendingInput.token).order.id, pending.id);
  assert.equal(migrated.db.prepare('PRAGMA user_version').get().user_version, 3);
  assert.equal(migrated.db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name IN ('users','orders','products','legacy_sessions')").get().n, 0);
  assert.deepEqual(migrated.db.prepare('PRAGMA foreign_key_check').all(), []);
  const migratedBackup = migrated.backup();
  delete migratedBackup.exportedAt; delete backup.exportedAt;
  assert.deepEqual(migratedBackup, backup);
  assert.equal(migrated.restoreBackup(backup, actor).restored, true);
  assert.deepEqual(migrated.orderDetail(paid.id).order, source.orderDetail(paid.id).order);
  assert.throws(() => migrated.customerOrder(pending.id, pendingInput.token), /Akses pesanan/);
  const valid = migrated.backup();
  const bad = structuredClone(valid); bad.products = bad.products.filter(product => product.id !== 'salted-caramel');
  assert.throws(() => migrated.restoreBackup(bad, actor), /tidak ditemukan/);
  const afterFailedRestore = migrated.backup();
  delete afterFailedRestore.exportedAt; delete valid.exportedAt;
  assert.deepEqual(afterFailedRestore, valid);
  migrated.close();
  const files = await readdir(path);
  const snapshots = files.filter(name => name.includes('.before-relational-'));
  assert.equal(snapshots.length, 1);
  const snapshot = new DatabaseSync(join(path, snapshots[0]), { readOnly: true });
  assert.equal(snapshot.prepare('SELECT COUNT(*) AS n FROM orders').get().n, 4); snapshot.close();
  const restarted = open(dbPath);
  assert.equal(restarted.orderDetail(paid.id).order.payment.amount, 70040); restarted.close();
  assert.equal((await readdir(path)).filter(name => name.includes('.before-relational-')).length, 1);
});

test('failed migration rolls back the complete schema and preserves the legacy file', async t => {
  const path = await directory(t); const dbPath = join(path, 'invalid.sqlite');
  const source = open(':memory:'); source.setup(credentials); source.createOrder(input());
  writeLegacy(dbPath, source); source.close();
  const legacy = new DatabaseSync(dbPath);
  const row = legacy.prepare('SELECT id,data FROM orders').get(); const value = JSON.parse(row.data);
  value.items[0].productId = 'missing-menu';
  legacy.prepare('UPDATE orders SET data=? WHERE id=?').run(JSON.stringify(value), row.id); legacy.close();
  assert.throws(() => open(dbPath), /Penyesuaian struktur database gagal.*missing-menu/);
  const check = new DatabaseSync(dbPath, { readOnly: true });
  assert.equal(check.prepare('PRAGMA user_version').get().user_version, 0);
  assert.equal(check.prepare('SELECT COUNT(*) AS n FROM users').get().n, 1);
  assert.equal(check.prepare('SELECT data FROM orders WHERE id=?').get(row.id).data, JSON.stringify(value));
  assert.equal(check.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name LIKE 'tbl_%'").get().n, 0);
  check.close();
});

test('new customer and table input respects the phone and table columns without truncating', t => {
  const store = open(':memory:'); t.after(() => store.close()); const actor = store.setup(credentials);
  const created = store.createOrder(input({ customer: { name: 'Nama', phone: '+62 (812) 3456-7890', email: 'nama@example.com' } })).order;
  assert.equal(created.customer.phone, '+6281234567890');
  assert.equal(store.orderDetail(created.id).order.customer.phone, '+6281234567890');
  assert.throws(() => store.createOrder(input({ customer: { name: 'Nama', phone: '0812345678901234', email: 'nama@example.com' } })), /nomor ponsel/);
  assert.throws(() => store.createOrder(input({ table: 'Outdoor-A123456' })), /Kode meja/);
  assert.throws(() => store.saveTable({ id: 'Outdoor-A123456', name: 'Meja' }, actor), /maksimal 10/);
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM tbl_pesanan').get().n, 1);
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM tbl_customer').get().n, 1);
});

test('version 2 migration backs up and preserves payment rows while enabling one-to-many payments', async t => {
  const path = await directory(t); const dbPath = join(path, 'version-2.sqlite');
  const db = new DatabaseSync(dbPath);
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE tbl_admin(id_admin INTEGER PRIMARY KEY);
    CREATE TABLE tbl_pesanan(id_pesanan INTEGER PRIMARY KEY,id_customer INTEGER,tanggal_pesanan DATETIME);
    CREATE TABLE tbl_pembayaran (
      id_pembayaran INTEGER PRIMARY KEY AUTOINCREMENT,
      id_pesanan INTEGER NOT NULL UNIQUE REFERENCES tbl_pesanan(id_pesanan) ON DELETE CASCADE,
      metode_pembayaran VARCHAR(20) NOT NULL CHECK(metode_pembayaran IN ('cash','qris')),
      jumlah_bayar INTEGER NOT NULL CHECK(jumlah_bayar >= 0),
      status_pembayaran TEXT NOT NULL CHECK(status_pembayaran IN ('unpaid','paid','refunded')),
      tanggal_pembayaran DATETIME,
      id_admin INTEGER REFERENCES tbl_admin(id_admin) ON DELETE SET NULL,
      uang_diterima INTEGER NOT NULL CHECK(uang_diterima >= 0),
      kembalian INTEGER NOT NULL CHECK(kembalian >= 0),
      referensi VARCHAR(100) NOT NULL DEFAULT '',
      nama_kasir TEXT,
      kasir_public_id TEXT,
      shift_id TEXT,
      tanggal_refund DATETIME,
      metode_refund TEXT CHECK(metode_refund IN ('cash','qris')),
      jumlah_refund INTEGER CHECK(jumlah_refund >= 0),
      alasan_refund TEXT,
      refund_restock INTEGER CHECK(refund_restock IN (0,1)),
      nama_petugas_refund TEXT,
      petugas_refund_public_id TEXT,
      shift_refund_id TEXT,
      CHECK((status_pembayaran = 'unpaid' AND tanggal_pembayaran IS NULL AND jumlah_bayar = 0)
        OR (status_pembayaran IN ('paid','refunded') AND tanggal_pembayaran IS NOT NULL)),
      CHECK((status_pembayaran = 'refunded' AND tanggal_refund IS NOT NULL AND jumlah_refund IS NOT NULL)
        OR (status_pembayaran <> 'refunded' AND tanggal_refund IS NULL))
    );
    INSERT INTO tbl_pesanan VALUES(42,1,'2026-12-05T10:00:00.000Z');
    INSERT INTO tbl_pembayaran(id_pembayaran,id_pesanan,metode_pembayaran,jumlah_bayar,status_pembayaran,uang_diterima,kembalian)
      VALUES(17,42,'cash',0,'unpaid',0,0);
    PRAGMA user_version=2;`);

  initializeDatabase(db, dbPath);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 3);
  assert.equal(db.prepare('SELECT id_pembayaran FROM tbl_pembayaran').get().id_pembayaran, 17);
  db.prepare(`INSERT INTO tbl_pembayaran(id_pesanan,metode_pembayaran,jumlah_bayar,status_pembayaran,uang_diterima,kembalian)
    VALUES(42,'qris',0,'unpaid',0,0)`).run();
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM tbl_pembayaran WHERE id_pesanan=42').get().n, 2);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  db.close();
  const snapshots = (await readdir(path)).filter(name => name.includes('.before-payment-history-'));
  assert.equal(snapshots.length, 1);
  const snapshot = new DatabaseSync(join(path, snapshots[0]), { readOnly: true });
  assert.equal(snapshot.prepare('PRAGMA user_version').get().user_version, 2);
  assert.equal(snapshot.prepare('SELECT id_pembayaran FROM tbl_pembayaran').get().id_pembayaran, 17);
  snapshot.close();
});
