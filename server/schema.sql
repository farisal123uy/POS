-- Struktur utama mengikuti Element/WhatsApp Image 2026-12-01 at 21.40.54.jpeg.
-- SQLite memakai INTEGER PRIMARY KEY untuk ID otomatis dan CHECK sebagai ENUM.
CREATE TABLE IF NOT EXISTS tbl_admin (
  id_admin INTEGER PRIMARY KEY AUTOINCREMENT,
  nama_admin VARCHAR(100) NOT NULL,
  username VARCHAR(50) NOT NULL UNIQUE,
  password VARCHAR(255) NOT NULL,
  public_id TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK(role IN ('admin','cashier')),
  active INTEGER NOT NULL CHECK(active IN (0,1)),
  created_at DATETIME NOT NULL
);

CREATE TABLE IF NOT EXISTS tbl_customer (
  id_customer INTEGER PRIMARY KEY AUTOINCREMENT,
  nama_customer VARCHAR(100) NOT NULL,
  no_telepon VARCHAR(15) NOT NULL,
  tanggal_daftar DATETIME NOT NULL,
  email VARCHAR(120) NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS customer_identity ON tbl_customer(no_telepon,nama_customer,email);

CREATE TABLE IF NOT EXISTS tbl_menu (
  id_menu INTEGER PRIMARY KEY AUTOINCREMENT,
  id_admin INTEGER REFERENCES tbl_admin(id_admin) ON DELETE SET NULL,
  nama_menu VARCHAR(100) NOT NULL,
  kategori VARCHAR(50) NOT NULL,
  harga INTEGER NOT NULL CHECK(harga >= 0),
  deskripsi TEXT NOT NULL DEFAULT '',
  foto VARCHAR(255) NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('tersedia','tidak_tersedia')),
  kode_menu TEXT NOT NULL UNIQUE,
  foto_detail VARCHAR(255) NOT NULL,
  customizable INTEGER NOT NULL CHECK(customizable IN (0,1)),
  stock_tracked INTEGER NOT NULL CHECK(stock_tracked IN (0,1)),
  stok INTEGER NOT NULL CHECK(stok >= 0),
  batas_stok INTEGER NOT NULL CHECK(batas_stok >= 0),
  hpp INTEGER NOT NULL CHECK(hpp >= 0)
);
CREATE INDEX IF NOT EXISTS menu_admin ON tbl_menu(id_admin);

CREATE TABLE IF NOT EXISTS tbl_pesanan (
  id_pesanan INTEGER PRIMARY KEY AUTOINCREMENT,
  id_customer INTEGER NOT NULL REFERENCES tbl_customer(id_customer),
  no_meja VARCHAR(10) NOT NULL,
  tanggal_pesanan DATETIME NOT NULL,
  total_bayar INTEGER NOT NULL CHECK(total_bayar >= 0),
  status_pesanan TEXT NOT NULL CHECK(status_pesanan IN ('new','queued','processing','ready','completed','cancelled','refunded')),
  public_id TEXT NOT NULL UNIQUE,
  kode_pesanan TEXT NOT NULL UNIQUE,
  request_key TEXT NOT NULL UNIQUE,
  token_hash TEXT NOT NULL,
  sumber TEXT NOT NULL CHECK(sumber IN ('customer','cashier')),
  jenis_layanan TEXT NOT NULL CHECK(jenis_layanan IN ('dinein','takeaway')),
  metode_diminta TEXT NOT NULL CHECK(metode_diminta IN ('cash','qris')),
  catatan TEXT NOT NULL DEFAULT '',
  subtotal INTEGER NOT NULL CHECK(subtotal >= 0),
  jenis_diskon TEXT NOT NULL CHECK(jenis_diskon IN ('amount','percent')),
  input_diskon INTEGER NOT NULL CHECK(input_diskon >= 0),
  diskon INTEGER NOT NULL CHECK(diskon >= 0),
  dasar_pajak INTEGER NOT NULL CHECK(dasar_pajak >= 0),
  tarif_pajak REAL NOT NULL CHECK(tarif_pajak BETWEEN 0 AND 1),
  pajak INTEGER NOT NULL CHECK(pajak >= 0),
  jumlah_item INTEGER NOT NULL CHECK(jumlah_item > 0),
  updated_at DATETIME NOT NULL,
  created_by TEXT NOT NULL,
  stock_restored INTEGER NOT NULL CHECK(stock_restored IN (0,1)),
  store_snapshot TEXT NOT NULL,
  alasan_batal TEXT,
  CHECK(total_bayar = dasar_pajak + pajak),
  CHECK(dasar_pajak = subtotal - diskon)
);
CREATE INDEX IF NOT EXISTS pesanan_customer ON tbl_pesanan(id_customer);
CREATE INDEX IF NOT EXISTS pesanan_tanggal ON tbl_pesanan(tanggal_pesanan);

CREATE TABLE IF NOT EXISTS tbl_detail_pesanan (
  id_detail INTEGER PRIMARY KEY AUTOINCREMENT,
  id_pesanan INTEGER NOT NULL REFERENCES tbl_pesanan(id_pesanan) ON DELETE CASCADE,
  id_menu INTEGER NOT NULL REFERENCES tbl_menu(id_menu),
  jumlah INTEGER NOT NULL CHECK(jumlah BETWEEN 1 AND 99),
  harga_satuan INTEGER NOT NULL CHECK(harga_satuan >= 0),
  subtotal INTEGER NOT NULL CHECK(subtotal = jumlah * harga_satuan),
  catatan VARCHAR(255) NOT NULL DEFAULT '',
  urutan INTEGER NOT NULL,
  nama_menu VARCHAR(100) NOT NULL,
  kategori VARCHAR(50) NOT NULL,
  foto VARCHAR(255) NOT NULL,
  ukuran TEXT NOT NULL,
  susu TEXT NOT NULL,
  gula TEXT NOT NULL,
  harga_dasar INTEGER NOT NULL CHECK(harga_dasar >= 0),
  tambahan TEXT NOT NULL,
  hpp INTEGER NOT NULL CHECK(hpp >= 0),
  stock_tracked INTEGER NOT NULL CHECK(stock_tracked IN (0,1)),
  UNIQUE(id_pesanan,urutan)
);
CREATE INDEX IF NOT EXISTS detail_menu ON tbl_detail_pesanan(id_menu);

CREATE TABLE IF NOT EXISTS tbl_pembayaran (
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
CREATE INDEX IF NOT EXISTS pembayaran_order ON tbl_pembayaran(id_pesanan,id_pembayaran DESC);
CREATE INDEX IF NOT EXISTS pembayaran_tanggal ON tbl_pembayaran(tanggal_pembayaran);
CREATE INDEX IF NOT EXISTS pembayaran_refund ON tbl_pembayaran(tanggal_refund);
CREATE INDEX IF NOT EXISTS pembayaran_admin ON tbl_pembayaran(id_admin);

-- Tabel pendukung fitur website yang tidak dirinci pada gambar.
CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES tbl_admin(id_admin),expires_at DATETIME NOT NULL);
CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY CHECK(id=1),data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS shifts(id TEXT PRIMARY KEY,opened_at TEXT NOT NULL,closed_at TEXT,data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS stock_movements(id TEXT PRIMARY KEY,created_at TEXT NOT NULL,data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS cash_movements(id TEXT PRIMARY KEY,shift_id TEXT NOT NULL,created_at TEXT NOT NULL,data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS audit(id TEXT PRIMARY KEY,created_at TEXT NOT NULL,data TEXT NOT NULL);
