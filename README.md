# CALCR Coffee

Web pemesanan responsif dengan workspace kasir dan database bersama.

## Menjalankan website

Gunakan Node.js **22.13 atau lebih baru**, lalu jalankan dari folder proyek:

```sh
npm start
```

- Pelanggan: `http://localhost:3000/`
- Kasir/admin: `http://localhost:3000/kasir.html`
- Pada database baru, buka halaman kasir untuk membuat akun admin pertama.
- Database tersimpan di `data/calcr.sqlite`. Lokasi lain dapat diatur melalui variabel lingkungan `CALCR_DB`; port melalui `PORT`.

Membuka `index.html` langsung atau melalui server statis menyediakan pratinjau pelanggan. Gunakan server CALCR untuk menyimpan pesanan ke database dan menghubungkannya dengan kasir.

### URL tetap untuk Cloudflare Tunnel dan QR meja

Quick Tunnel (`cloudflared tunnel --url http://localhost:3000`) memberikan alamat `*.trycloudflare.com` yang berubah saat tunnel dibuat ulang. Jangan cetak QR meja permanen menggunakan alamat ini.

**Tanpa domain sendiri untuk demo:** jalankan `npm start` dan Quick Tunnel sebelum mencetak. Selama proses Quick Tunnel tetap hidup, alamatnya tetap sama dan QR yang dicetak bisa digunakan selama demo. Isi alamat Quick Tunnel tersebut pada **Alamat web pelanggan / QR meja** di kasir sebelum mencetak. Jika tunnel ditutup, komputer tidur, atau tunnel dijalankan ulang, alamat bisa berubah; perbarui pengaturan dan cetak QR kembali.

Untuk URL yang tetap, gunakan domain milik sendiri yang DNS-nya dikelola Cloudflare dan **named tunnel**:

1. Tambahkan domain ke Cloudflare dan pastikan domain itu aktif pada akun Cloudflare.
2. Masuk dan buat named tunnel:

   ```powershell
   cloudflared tunnel login
   cloudflared tunnel create calcr-coffee
   cloudflared tunnel route dns calcr-coffee order.domainkamu.com
   ```

3. Buat `%USERPROFILE%\.cloudflared\config.yml`, ganti UUID dan nama host dengan milikmu:

   ```yaml
   tunnel: UUID-TUNNEL
   credentials-file: C:\Users\NAMA-USER\.cloudflared\UUID-TUNNEL.json
   ingress:
     - hostname: order.domainkamu.com
       service: http://localhost:3000
     - service: http_status:404
   ```

4. Jalankan `npm start`, lalu jalankan named tunnel dengan `cloudflared tunnel run calcr-coffee`. Pastikan keduanya terus aktif; tunnel dapat diatur berjalan saat komputer dinyalakan.
5. Buka kasir → **Pengaturan → Toko & struk**. Isi **Alamat web pelanggan / QR meja** dengan `https://order.domainkamu.com`, simpan, lalu buka **Meja → QR meja** dan cetak QR baru.

QR yang sudah dicetak menyimpan URL lama di dalam gambar. Jika sebelumnya memakai URL Quick Tunnel, cetak ulang QR setelah domain tetap dikonfigurasi. QR baru akan tetap mengarah ke domain yang sama selama DNS/tunnel aktif, meskipun proses tunnel dimulai ulang.

### Struk pesanan melalui email

- Formulir pelanggan meminta email agar struk digital dapat dikirim.
- Struk berisi kode pesanan, waktu dan metode pembayaran, item, serta rincian total. Struk dikirim setelah kasir mencatat pembayaran sebagai lunas; pembuatan QRIS saja belum dianggap sebagai pembayaran.
- Pengiriman dapat memakai Gmail melalui Google Apps Script (tanpa App Password) atau SMTP. Salin `.env.example` menjadi `.env`; file `.env` diabaikan Git dan jangan dibagikan.
- Untuk akun Gmail baru, gunakan cara Apps Script di bawah. Opsi SMTP Gmail memerlukan **App Password**, bukan sandi akun biasa.
- Jalankan ulang server dengan `npm start` setelah mengubah `.env`. Saat pengiriman email belum dikonfigurasi, pembayaran tetap tercatat dan workspace kasir memberi tahu bahwa email belum dikonfigurasi.

#### Gmail tanpa App Password (Google Apps Script)

1. Buka [script.google.com](https://script.google.com/) dengan akun Gmail CALCR, buat proyek, lalu salin isi **`gmail-receipt-apps-script.gs`** ke editor Apps Script.
2. Buka **Project Settings → Script Properties**, tambahkan properti `CALCR_MAIL_SECRET`. Buat nilai rahasia acak; contoh dari PowerShell: `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Gunakan nilai yang sama nanti di `.env`.
3. Pilih **Deploy → New deployment → Web app**. Atur **Execute as: Me** dan **Who has access: Anyone**, lalu deploy dan setujui izin Gmail saat diminta.
4. Salin URL Web app yang berakhiran `/exec`. Di `.env`, isi:

```env
GMAIL_APPS_SCRIPT_URL=https://script.google.com/macros/s/ID_DEPLOYMENT/exec
GMAIL_APPS_SCRIPT_SECRET=nilai-rahasia-yang-sama
```

5. Jalankan ulang `npm start`. Apps Script mengirim email sebagai akun Gmail CALCR setelah kasir mengonfirmasi pembayaran.

#### Gmail melalui SMTP

Gunakan opsi ini jika akun sudah diizinkan membuat App Password:

```env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=alamat-kedai@gmail.com
SMTP_PASS=app-password-gmail
SMTP_FROM="CALCR Coffee <alamat-kedai@gmail.com>"
```

### Tampilan kasir / POS

Tata letak terminal mengambil referensi alur kerja dari **`Element/POS.webp`**, dengan identitas CALCR berupa warna espresso, cream, dan sage. Di desktop/tablet, tiket pesanan berada di kiri dan katalog di kanan, dengan area gulir masing-masing serta tombol pembayaran yang tetap terjangkau. Pada ponsel, tombol **Lihat pesanan** membuka tiket dan **Kembali ke menu** menampilkan katalog lagi.

Menu utama dipusatkan pada empat kebutuhan harian:

| Menu | Kegunaan |
| --- | --- |
| **Kasir** | Pilih menu, atur jumlah/varian, simpan tiket, dan terima pembayaran. |
| **Pesanan** | Lihat pesanan aktif dan selesai; tab **Bar & Kitchen** mengelola antrean racik dan tab **Runner** menangani pesanan siap diantar. |
| **Menu** | Kelola produk, harga, ketersediaan, dan stok. |
| **Laporan** | Ringkasan penjualan dan tab **Riwayat transaksi** untuk pencarian/cetak ulang struk. |

**Pengaturan** tersedia terpisah di bagian bawah navigasi untuk admin, termasuk pengelolaan meja/QR, toko, dan akun staf. Buka/tutup shift dan mutasi kas diakses melalui tombol **Buka shift / Shift aktif** di header. Kategori produk hanya tampil jika memiliki menu aktif, dan penyaring kategori tidak ditampilkan bila hanya ada satu kategori.

- Tombol **+** pada kartu menambahkan satu menu dengan pilihan standar; ketuk foto/kartu untuk mengatur varian.
- Ketuk nama item di tiket untuk mengubah varian. Jumlah dan tombol hapus tersedia pada setiap baris.
- Informasi pelanggan, diskon, dan catatan dapat diatur lewat tombol pada tiket.
- **Simpan tiket** mencatat pesanan untuk dibayar kemudian; **Bayar** melanjutkan ke pembayaran tunai/QRIS.
- Pintasan: **F2** kasir, **F3** barista, **F4** pesanan, dan **/** untuk pencarian menu.
- Alur operasional: **Antre racik → Sedang diracik → Siap disajikan → Diantar**. Bar & Kitchen memperbarui tahap persiapan; tab **Runner** menampilkan pesanan siap dan tombol **Tandai diantar** mencatat pengantarannya.

## Struktur database

Struktur mengikuti gambar **`Element/WhatsApp Image 2026-12-01 at 21.40.54.jpeg`**. Definisi SQL berada di **`server/schema.sql`**, sedangkan pemetaan data dan migrasi berada di **`server/database.mjs`**. Mesin database yang digunakan adalah **SQLite**, mengikuti server website ini.

| Tabel | Kolom utama sesuai gambar |
| --- | --- |
| `tbl_customer` | `id_customer`, `nama_customer`, `no_telepon`, `tanggal_daftar` |
| `tbl_admin` | `id_admin`, `nama_admin`, `username`, `password` |
| `tbl_menu` | `id_menu`, `id_admin`, `nama_menu`, `kategori`, `harga`, `deskripsi`, `foto`, `status` |
| `tbl_pesanan` | `id_pesanan`, `id_customer`, `no_meja`, `tanggal_pesanan`, `total_bayar`, `status_pesanan` |
| `tbl_detail_pesanan` | `id_detail`, `id_pesanan`, `id_menu`, `jumlah`, `harga_satuan`, `subtotal`, `catatan` |
| `tbl_pembayaran` | `id_pembayaran`, `id_pesanan`, `metode_pembayaran`, `jumlah_bayar`, `status_pembayaran`, `tanggal_pembayaran` |

Relasi yang digunakan:

```text
tbl_admin    1 ── N tbl_menu
tbl_customer 1 ── N tbl_pesanan
tbl_pesanan  1 ── N tbl_detail_pesanan N ── 1 tbl_menu
tbl_pesanan  1 ── N tbl_pembayaran
tbl_admin    1 ── N tbl_pembayaran (kasir penerima pembayaran)
```

- Semua ID utama berupa angka otomatis (`INTEGER PRIMARY KEY AUTOINCREMENT`), dan relasi dijaga oleh foreign key. ID publik/UUID serta kode menu tetap tersedia untuk URL, keranjang, dan pesanan yang sudah tersimpan di browser.
- `password` berisi **hash scrypt**, bukan sandi asli. `role` membedakan admin dan kasir.
- Pelanggan dengan nama, nomor telepon, dan email yang sama menggunakan data pelanggan yang sama. Perubahan identitas membuat baris baru agar identitas pada riwayat pesanan tetap sesuai transaksi.
- Nomor telepon pesanan baru dinormalisasi dengan menghapus spasi, tanda kurung, dan tanda hubung; panjang akhirnya maksimal 15 karakter. Kode meja baru maksimal 10 karakter, mengikuti gambar.
- `tbl_detail_pesanan` menyimpan harga, nama menu, dan pilihan varian pada saat transaksi. Perubahan menu tidak mengubah riwayat harga/struk. `catatan` detail berisi ringkasan pilihan minuman; catatan umum disimpan pada pesanan.
- Kolom tambahan mengakomodasi email, varian, stok, HPP, diskon, pajak, token pesanan, struk, kasir, shift, uang diterima, kembalian, dan refund. Tabel pendukung `settings`, `sessions`, `shifts`, `stock_movements`, `cash_movements`, `audit`, dan `meta` menyimpan kebutuhan operasional website.
- Pesanan, item, menu, pelanggan, dan pembayaran dibaca langsung dari tabel relasional. JSON digunakan untuk pengaturan, snapshot informasi toko, rincian biaya pilihan, dan catatan operasional.

Pilihan `ENUM` pada gambar diterapkan dengan `CHECK` di SQLite:

| Kolom | Nilai |
| --- | --- |
| `tbl_menu.status` | `tersedia`, `tidak_tersedia` |
| `tbl_pesanan.status_pesanan` | `new`, `queued`, `processing`, `ready`, `completed` (diantar), `cancelled`, `refunded` |
| `tbl_pembayaran.metode_pembayaran` | `cash`, `qris` |
| `tbl_pembayaran.status_pembayaran` | `unpaid`, `paid`, `refunded` |

Setiap pesanan langsung memiliki catatan pembayaran awal berstatus `unpaid`, nominal `0`, dan tanggal pembayaran kosong. `tbl_pembayaran` mendukung lebih dari satu catatan untuk satu pesanan; alur pembayaran yang berjalan memperbarui catatan terbaru saat kasir memverifikasi pembayaran. Untuk tunai, nominal uang yang diserahkan pelanggan dan kembalian disimpan terpisah pada `uang_diterima` dan `kembalian`. Pembatalan pesanan yang belum dibayar mempertahankan status pembayaran `unpaid`; status pembatalannya ada pada pesanan.

### Migrasi database lama

Saat server membuka database lama dengan tabel `users`, `products`, dan `orders`, aplikasi otomatis:

1. Membuat salinan SQLite konsisten, termasuk data WAL, pada `data/calcr.sqlite.before-relational-<timestamp>.sqlite` (mengikuti lokasi `CALCR_DB` bila diubah).
2. Memindahkan akun, sesi, menu, pelanggan, pesanan, detail, dan pembayaran ke struktur baru dalam satu transaksi.
3. Mempertahankan ID publik, hash sandi/token, nomor pesanan, harga historis, stok, pengaturan, shift, dan riwayat operasional. Data lama tidak dipotong untuk menyesuaikan batas panjang input baru.
4. Memeriksa foreign key sebelum menyelesaikan migrasi; bila ada kegagalan, perubahan skema dibatalkan.

Versi skema baru adalah `PRAGMA user_version = 3`. Migrasi dari versi 2 mencadangkan SQLite secara konsisten sebelum membangun ulang `tbl_pembayaran` tanpa batas unik pada `id_pesanan`; seluruh catatan pembayaran dan ID-nya dipertahankan. Format cadangan JSON dari workspace tetap `calcr-backup` versi 1 dan dapat dipulihkan ke tabel baru. Pemulihan cadangan mengganti data operasional secara transaksional dan menonaktifkan token akses pelanggan sebelumnya.

Jalankan seluruh pemeriksaan database, API kasir, dan QRIS:

```sh
npm test
```

## Mengatur harga dan menu

Data awal menu, biaya pilihan, batas jumlah, dan tarif pajak berada di **`js/menu-data.js`**. Server menggunakan konfigurasi ini untuk mengisi database baru. Setelah itu, perubahan menu, harga, stok, biaya pilihan, dan pajak dilakukan melalui workspace kasir/admin; halaman pelanggan mengambil data terbaru dari database melalui `/api/catalog`.

Tarif awal/contoh yang digunakan:

| Pilihan | Biaya tambahan per minuman |
| --- | ---: |
| Regular | Rp0 |
| Large | Rp5.000 |
| Whole | Rp0 |
| Oat | Rp5.000 |
| Almond | Rp4.000 |
| Semua tingkat gula | Rp0 |

- `products[].price`: harga dasar menu, dalam Rupiah.
- `options.size`, `options.milk`, `options.sugar`: pilihan dan biaya tambahannya.
- `defaults`: pilihan awal saat membuka minuman.
- `taxRate`: pajak, saat ini `0.03` atau 3%.
- `maxQuantity`: batas jumlah untuk kombinasi menu dan pilihan yang sama, saat ini 99.
- `products[].image`: gambar untuk kartu menu pada ponsel/tablet.
- `products[].detailImage`: gambar untuk detail produk dan kartu menu desktop.

Harga per minuman = harga dasar + biaya ukuran + biaya susu + biaya gula.
Subtotal = jumlah seluruh harga per minuman × kuantitas masing-masing.
Pajak dibulatkan satu kali dari subtotal; total = subtotal + pajak.

Harga dihitung ulang dari konfigurasi saat ini. Keranjang hanya menyimpan menu, pilihan, dan jumlah; harga lama tidak disimpan sebagai sumber perhitungan.

## Alur pemesanan

- Alur masuk desktop, tablet, dan ponsel sama: halaman awal → **Mulai Pesan** → isi informasi pelanggan → beranda/menu.
- Navigasi disembunyikan pada halaman awal dan formulir pelanggan. Navigasi muncul setelah nama dan nomor ponsel yang valid dikirim melalui **Lanjutkan**.
- Akses langsung ke halaman pemesanan tanpa data pelanggan yang lengkap diarahkan ke halaman awal. Data yang sudah tersimpan digunakan untuk melanjutkan pesanan setelah refresh.
- Pelanggan memilih minuman, opsi, dan jumlah sebelum menambahkannya ke keranjang.
- Kombinasi yang sama digabungkan; kombinasi berbeda disimpan terpisah.
- Pilihan pesanan dapat diubah dari keranjang. Mengubahnya menjadi kombinasi yang sudah ada akan menggabungkan jumlahnya.
- Pesanan yang dihapus bisa dikembalikan melalui tombol **Urungkan** pada notifikasi.
- Keranjang, catatan, data pelanggan, dan pilihan metode pembayaran disimpan di perangkat melalui `localStorage`.
- Nomor meja dapat diberikan lewat URL: `index.html?meja=Indoor-B2`.

Halaman masuk/daftar akun pelanggan masih berupa pratinjau front-end. Akun admin dan kasir menggunakan autentikasi server dengan data pada `tbl_admin`.

## QRIS dengan nominal pesanan

- QRIS sumber: `Element/WhatsApp Image 2026-12-01 at 16.16.51.jpeg`.
- Nama merchant yang terbaca dari QR: **SHERYL SALAVINA HERMAWAN**, **BOGOR**. Nama ini juga ditampilkan pada layar pembayaran.
- `js/qris-config.js` menyimpan payload asli yang dibaca dari foto, CRC sumber, dan batas nominal Rp10.000.000 per transaksi.
- Setelah pelanggan menekan **Bayar**, aplikasi membuat QR dengan nominal **total setelah tambahan pilihan dan pajak**, bukan subtotal.
- `js/qris.js` memvalidasi struktur QRIS, identitas Rupiah/Indonesia, serta CRC sumber; mengganti tag `01` menjadi `12`, memasukkan nominal pada tag `54`, lalu menghitung ulang CRC-16/CCITT-FALSE pada tag `63`.
- Data merchant, rekening, dan data tambahan pada QR sumber dipertahankan. QR PNG dibuat di browser dengan pustaka lokal `js/vendor/qrcode-generator.js` dan quiet zone empat modul, tanpa mengirim data ke layanan pembuat QR eksternal.
- Pelanggan dapat memindai layar atau mengunduh PNG untuk dipilih dari galeri aplikasi pembayaran. Nominal sudah tertanam dalam QR.
- Menutup pembayaran dan mengubah pesanan akan membuat QR berikutnya menggunakan total terbaru. QR lama yang sudah diunduh tetap merupakan gambar dengan nominal lama; aplikasi ini tidak memiliki API untuk membatalkan QR tersebut.

Pembuatan QR nominal ini tidak membuat invoice pada sistem GoPay dan tidak menerima webhook pembayaran. Saat menggunakan server CALCR, tombol **Bayar** menyimpan pesanan beserta detail dan pembayaran berstatus `unpaid` ke database, lalu menampilkannya di workspace kasir. Pembayaran masuk diverifikasi kasir sebelum ditandai lunas. Penerimaan dan pembayaran nyata pada aplikasi bank/e-wallet perlu diuji dengan merchant. Tidak ada transaksi uang yang dilakukan dalam pengujian kode.

Uji perhitungan dan validasi payload QRIS dengan Node.js:

```sh
node --test tests/qris.test.cjs
```

## Foto dan logo

Foto web menggunakan aset di folder **`Element/`**:

| Nama berkas WhatsApp (2026-12-01) | Penggunaan |
| --- | --- |
| `16.22.46.jpeg` | Logo; versi transparan untuk header, halaman awal, dan favicon berada di `img/calcr-*.png`. |
| `16.22.47.jpeg` | Banner Special Promo. |
| `16.22.47 (1).jpeg` | Cookie pada carousel dan halaman masuk. |
| `16.22.48.jpeg` | Paket kopi–croissant pada halaman awal, informasi pelanggan, dan checkout. |
| `16.22.49.jpeg` | Foto kopi aren; thumbnail/detail WebP berada di `img/element-aren-*.webp`. |
| `16.22.49 (1).jpeg` | Toast pada carousel dan halaman daftar. |
| `16.22.50.jpeg` | Foto salted caramel; thumbnail/detail WebP berada di `img/element-salted-caramel-*.webp`. |
| `16.16.51.jpeg` | QRIS merchant sumber untuk membuat QR pembayaran dengan nominal pesanan. |

Lokasi banner dan ilustrasi diatur melalui `assets` pada `js/menu-data.js`. Foto setiap menu menggunakan properti `image` dan `detailImage` di berkas yang sama.
