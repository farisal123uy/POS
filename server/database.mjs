import { readFileSync } from 'node:fs';

export const schemaVersion = 3;
const json = value => JSON.stringify(value);
const userColumns = 'public_id AS id,username,nama_admin AS name,role,password AS password_hash,active,created_at';
const qualifiedUserColumns = 'a.public_id AS id,a.username,a.nama_admin AS name,a.role,a.password AS password_hash,a.active,a.created_at';
const orderTables = `FROM tbl_pesanan o JOIN tbl_customer c ON c.id_customer=o.id_customer
  JOIN tbl_pembayaran b ON b.id_pembayaran=(SELECT latest.id_pembayaran FROM tbl_pembayaran latest
    WHERE latest.id_pesanan=o.id_pesanan ORDER BY latest.id_pembayaran DESC LIMIT 1)`;

export function createRepository(db) {
  const adminId = publicId => publicId ? db.prepare('SELECT id_admin FROM tbl_admin WHERE public_id=?').get(publicId)?.id_admin ?? null : null;
  function savePayment(orderId, value) {
    const payment = value.payment; const refund = value.refund;
    const columns = ['metode_pembayaran', 'jumlah_bayar', 'status_pembayaran', 'tanggal_pembayaran', 'id_admin', 'uang_diterima', 'kembalian', 'referensi', 'nama_kasir', 'kasir_public_id', 'shift_id', 'tanggal_refund', 'metode_refund', 'jumlah_refund', 'alasan_refund', 'refund_restock', 'nama_petugas_refund', 'petugas_refund_public_id', 'shift_refund_id'];
    const values = [payment?.method || value.requestedMethod, payment?.amount ?? 0, value.paymentStatus, payment?.at || null, adminId(payment?.cashierId), payment?.tendered ?? 0, payment?.change ?? 0, payment?.reference || '', payment?.cashier || null, payment?.cashierId || null, payment?.shiftId || null, refund?.at || null, refund?.method || null, refund?.amount ?? null, refund?.reason || null, refund ? (refund.restock ? 1 : 0) : null, refund?.by || null, refund?.actorId || null, refund?.shiftId || null];
    const existing = db.prepare('SELECT id_pembayaran FROM tbl_pembayaran WHERE id_pesanan=? ORDER BY id_pembayaran DESC LIMIT 1').get(orderId);
    if (existing) {
      db.prepare(`UPDATE tbl_pembayaran SET ${columns.map(column => `${column}=?`).join(',')} WHERE id_pembayaran=?`).run(...values, existing.id_pembayaran);
    } else {
      db.prepare(`INSERT INTO tbl_pembayaran(id_pesanan,${columns.join(',')}) VALUES(${Array(columns.length + 1).fill('?').join(',')})`).run(orderId, ...values);
    }
  }
  function readProduct(row) {
    return row ? { id: row.kode_menu, name: row.nama_menu, category: row.kategori, description: row.deskripsi, price: row.harga, image: row.foto, detailImage: row.foto_detail, active: row.status === 'tersedia', customizable: Boolean(row.customizable), stockTracked: Boolean(row.stock_tracked), stock: row.stok, lowStock: row.batas_stok, cost: row.hpp } : null;
  }
  function readOrder(row) {
    if (!row) return null;
    const items = db.prepare(`SELECT d.*,m.kode_menu FROM tbl_detail_pesanan d JOIN tbl_menu m ON m.id_menu=d.id_menu WHERE d.id_pesanan=? ORDER BY d.urutan`).all(row.id_pesanan).map(item => ({ productId: item.kode_menu, name: item.nama_menu, category: item.kategori, image: item.foto, size: item.ukuran, milk: item.susu, sugar: item.gula, quantity: item.jumlah, basePrice: item.harga_dasar, additions: JSON.parse(item.tambahan), unitPrice: item.harga_satuan, lineTotal: item.subtotal, cost: item.hpp, stockTracked: Boolean(item.stock_tracked) }));
    const value = {
      id: row.public_id, code: row.kode_pesanan, requestKey: row.request_key, tokenHash: row.token_hash,
      source: row.sumber, customer: { name: row.nama_customer, phone: row.no_telepon, email: row.email },
      table: row.no_meja, service: row.jenis_layanan, note: row.catatan, items,
      totals: { subtotal: row.subtotal, discountType: row.jenis_diskon, discountInput: row.input_diskon, discount: row.diskon, taxable: row.dasar_pajak, taxRate: row.tarif_pajak, tax: row.pajak, total: row.total_bayar, count: row.jumlah_item },
      requestedMethod: row.metode_diminta, status: row.status_pesanan, paymentStatus: row.status_pembayaran,
      payment: row.tanggal_pembayaran ? { method: row.metode_pembayaran, tendered: row.uang_diterima, change: row.kembalian, reference: row.referensi, at: row.tanggal_pembayaran, cashier: row.nama_kasir, cashierId: row.kasir_public_id, shiftId: row.shift_id, amount: row.jumlah_bayar } : null,
      refund: row.tanggal_refund ? { at: row.tanggal_refund, by: row.nama_petugas_refund, actorId: row.petugas_refund_public_id, shiftId: row.shift_refund_id, method: row.metode_refund, reason: row.alasan_refund, restock: Boolean(row.refund_restock), amount: row.jumlah_refund } : null,
      createdAt: row.tanggal_pesanan, updatedAt: row.updated_at, createdBy: row.created_by,
      stockRestored: Boolean(row.stock_restored), store: JSON.parse(row.store_snapshot),
    };
    if (row.alasan_batal !== null) value.cancelReason = row.alasan_batal;
    return value;
  }
  function saveProduct(value, actorId = null) {
    db.prepare(`INSERT INTO tbl_menu(id_admin,nama_menu,kategori,harga,deskripsi,foto,status,kode_menu,foto_detail,customizable,stock_tracked,stok,batas_stok,hpp)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(kode_menu) DO UPDATE SET
      id_admin=COALESCE(excluded.id_admin,tbl_menu.id_admin),nama_menu=excluded.nama_menu,kategori=excluded.kategori,harga=excluded.harga,deskripsi=excluded.deskripsi,foto=excluded.foto,status=excluded.status,foto_detail=excluded.foto_detail,customizable=excluded.customizable,stock_tracked=excluded.stock_tracked,stok=excluded.stok,batas_stok=excluded.batas_stok,hpp=excluded.hpp`)
      .run(adminId(actorId), value.name, value.category, value.price, value.description || '', value.image, value.active !== false ? 'tersedia' : 'tidak_tersedia', value.id, value.detailImage || value.image, value.customizable !== false && !['food', 'snack'].includes(value.category) ? 1 : 0, value.stockTracked ? 1 : 0, value.stock || 0, value.lowStock ?? 5, value.cost || 0);
  }
  function saveOrder(value) {
    let row = db.prepare('SELECT id_pesanan FROM tbl_pesanan WHERE public_id=?').get(value.id);
    if (!row) {
      const customer = value.customer;
      let customerRow = db.prepare('SELECT id_customer FROM tbl_customer WHERE nama_customer=? AND no_telepon=? AND email=? ORDER BY id_customer LIMIT 1').get(customer.name, customer.phone || '', customer.email || '');
      if (!customerRow) customerRow = { id_customer: Number(db.prepare('INSERT INTO tbl_customer(nama_customer,no_telepon,tanggal_daftar,email) VALUES(?,?,?,?)').run(customer.name, customer.phone || '', value.createdAt, customer.email || '').lastInsertRowid) };
      const totals = value.totals;
      const result = db.prepare(`INSERT INTO tbl_pesanan(id_customer,no_meja,tanggal_pesanan,total_bayar,status_pesanan,public_id,kode_pesanan,request_key,token_hash,sumber,jenis_layanan,metode_diminta,catatan,subtotal,jenis_diskon,input_diskon,diskon,dasar_pajak,tarif_pajak,pajak,jumlah_item,updated_at,created_by,stock_restored,store_snapshot,alasan_batal)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(customerRow.id_customer, value.table, value.createdAt, totals.total, value.status, value.id, value.code, value.requestKey, value.tokenHash, value.source, value.service, value.requestedMethod, value.note || '', totals.subtotal, totals.discountType, totals.discountInput, totals.discount, totals.taxable, totals.taxRate, totals.tax, totals.count, value.updatedAt, value.createdBy, value.stockRestored ? 1 : 0, json(value.store || {}), value.cancelReason ?? null);
      row = { id_pesanan: Number(result.lastInsertRowid) };
      const insertDetail = db.prepare(`INSERT INTO tbl_detail_pesanan(id_pesanan,id_menu,jumlah,harga_satuan,subtotal,catatan,urutan,nama_menu,kategori,foto,ukuran,susu,gula,harga_dasar,tambahan,hpp,stock_tracked) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
      for (const [index, item] of value.items.entries()) {
        const menu = db.prepare('SELECT id_menu FROM tbl_menu WHERE kode_menu=?').get(item.productId);
        if (!menu) throw new Error(`Menu ${item.productId} pada pesanan ${value.code} tidak ditemukan.`);
        insertDetail.run(row.id_pesanan, menu.id_menu, item.quantity, item.unitPrice, item.lineTotal, item.size === 'Standard' ? 'Porsi standar' : [item.size, item.milk, item.sugar].join(' · '), index, item.name, item.category, item.image, item.size, item.milk, item.sugar, item.basePrice, json(item.additions || []), item.cost || 0, item.stockTracked ? 1 : 0);
      }
    } else {
      db.prepare('UPDATE tbl_pesanan SET status_pesanan=?,updated_at=?,stock_restored=?,alasan_batal=? WHERE id_pesanan=?').run(value.status, value.updatedAt, value.stockRestored ? 1 : 0, value.cancelReason ?? null, row.id_pesanan);
    }
    savePayment(row.id_pesanan, value);
  }
  return {
    adminId,
    hasUsers: () => Boolean(db.prepare('SELECT id_admin FROM tbl_admin LIMIT 1').get()),
    user: publicId => db.prepare(`SELECT ${userColumns} FROM tbl_admin WHERE public_id=?`).get(publicId),
    userByUsername: username => db.prepare(`SELECT ${userColumns} FROM tbl_admin WHERE username=?`).get(username),
    users: () => db.prepare(`SELECT ${userColumns} FROM tbl_admin ORDER BY created_at`).all(),
    saveUser(value) {
      db.prepare(`INSERT INTO tbl_admin(public_id,username,nama_admin,role,password,active,created_at) VALUES(?,?,?,?,?,?,?)
        ON CONFLICT(public_id) DO UPDATE SET username=excluded.username,nama_admin=excluded.nama_admin,role=excluded.role,password=excluded.password,active=excluded.active`).run(value.id, value.username, value.name, value.role, value.password_hash, value.active ? 1 : 0, value.created_at);
    },
    authenticate: (tokenHash, date) => db.prepare(`SELECT ${qualifiedUserColumns} FROM sessions s JOIN tbl_admin a ON a.id_admin=s.user_id WHERE s.token_hash=? AND s.expires_at>? AND a.active=1`).get(tokenHash, date),
    products: () => db.prepare('SELECT * FROM tbl_menu ORDER BY id_menu').all().map(readProduct),
    product: productId => readProduct(db.prepare('SELECT * FROM tbl_menu WHERE kode_menu=?').get(productId)),
    saveProduct,
    order: orderId => readOrder(db.prepare(`SELECT o.*,c.nama_customer,c.no_telepon,c.email,b.* ${orderTables} WHERE o.public_id=?`).get(orderId)),
    orderByRequest: requestKey => readOrder(db.prepare(`SELECT o.*,c.nama_customer,c.no_telepon,c.email,b.* ${orderTables} WHERE o.request_key=?`).get(requestKey)),
    orders: (clause = '', ...params) => db.prepare(`SELECT o.*,c.nama_customer,c.no_telepon,c.email,b.* ${orderTables} ${clause}`).all(...params).map(readOrder),
    saveOrder,
  };
}

export function initializeDatabase(db, dbPath) {
  db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;');
  const version = db.prepare('PRAGMA user_version').get().user_version;
  if (version > schemaVersion) throw new Error('Versi database lebih baru daripada aplikasi ini.');
  const legacy = Boolean(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'").get());
  // VACUUM INTO menyertakan data WAL dan menghasilkan salinan konsisten sebelum migrasi.
  if (legacy && dbPath !== ':memory:') db.prepare('VACUUM INTO ?').run(`${dbPath}.before-relational-${Date.now()}.sqlite`);
  if (version === 2 && dbPath !== ':memory:') db.prepare('VACUUM INTO ?').run(`${dbPath}.before-payment-history-${Date.now()}.sqlite`);
  db.exec('BEGIN IMMEDIATE');
  try {
    if (legacy) db.exec('ALTER TABLE sessions RENAME TO legacy_sessions');
    db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
    if (version === 2) {
      db.exec(`CREATE TABLE tbl_pembayaran_v3 (
        id_pembayaran INTEGER PRIMARY KEY AUTOINCREMENT,
        id_pesanan INTEGER NOT NULL REFERENCES tbl_pesanan(id_pesanan) ON DELETE CASCADE,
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
      INSERT INTO tbl_pembayaran_v3 SELECT * FROM tbl_pembayaran;
      DROP TABLE tbl_pembayaran;
      ALTER TABLE tbl_pembayaran_v3 RENAME TO tbl_pembayaran;
      CREATE INDEX pembayaran_order ON tbl_pembayaran(id_pesanan,id_pembayaran DESC);
      CREATE INDEX pembayaran_tanggal ON tbl_pembayaran(tanggal_pembayaran);
      CREATE INDEX pembayaran_refund ON tbl_pembayaran(tanggal_refund);
      CREATE INDEX pembayaran_admin ON tbl_pembayaran(id_admin);`);
    }
    if (legacy) {
      const repository = createRepository(db);
      for (const user of db.prepare('SELECT * FROM users ORDER BY created_at').all()) repository.saveUser(user);
      db.exec(`INSERT INTO sessions(token_hash,user_id,expires_at) SELECT s.token_hash,a.id_admin,s.expires_at FROM legacy_sessions s JOIN tbl_admin a ON a.public_id=s.user_id`);
      const owner = repository.users().find(user => user.role === 'admin');
      for (const row of db.prepare('SELECT data FROM products ORDER BY rowid').all()) repository.saveProduct(JSON.parse(row.data), owner?.id);
      for (const row of db.prepare('SELECT data FROM orders ORDER BY created_at,rowid').all()) repository.saveOrder(JSON.parse(row.data));
      if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('Relasi database lama tidak valid.');
      db.exec('DROP TABLE legacy_sessions; DROP TABLE orders; DROP TABLE products; DROP TABLE users;');
    }
    db.exec(`PRAGMA user_version=${schemaVersion}; COMMIT;`);
  } catch (error) {
    db.exec('ROLLBACK');
    throw new Error(`Penyesuaian struktur database gagal: ${error.message}`, { cause: error });
  }
  db.exec('PRAGMA journal_mode=WAL;');
}
