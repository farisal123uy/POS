(() => {
  'use strict';

  const formatMoney = value => `Rp ${new Intl.NumberFormat('id-ID').format(value)}`;

  function crc16(value) {
    let crc = 0xffff;
    for (let index = 0; index < value.length; index += 1) {
      crc ^= value.charCodeAt(index) << 8;
      for (let bit = 0; bit < 8; bit += 1) {
        crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
      }
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
  }

  function parseFields(value) {
    if (typeof value !== 'string' || !value || value.length > 2048 || /[^\x20-\x7e]/.test(value)) {
      throw new Error('Data QRIS sumber tidak valid.');
    }
    const fields = [];
    const seen = new Set();
    let cursor = 0;
    while (cursor < value.length) {
      const header = value.slice(cursor, cursor + 4);
      if (!/^\d{4}$/.test(header)) throw new Error('Struktur data QRIS tidak lengkap.');
      const id = header.slice(0, 2);
      const length = Number(header.slice(2));
      const end = cursor + 4 + length;
      if (!length || end > value.length || seen.has(id)) throw new Error('Struktur data QRIS tidak valid.');
      fields.push(Object.freeze({ id, value: value.slice(cursor + 4, end) }));
      seen.add(id);
      cursor = end;
    }
    return fields;
  }

  function inspectSource(payload) {
    const fields = parseFields(payload);
    const values = new Map(fields.map(field => [field.id, field.value]));
    const checksum = fields.at(-1);
    if (checksum.id !== '63' || !/^[0-9A-Fa-f]{4}$/.test(checksum.value) || crc16(payload.slice(0, -4)) !== checksum.value.toUpperCase()) {
      throw new Error('Checksum QRIS sumber tidak sesuai.');
    }
    if (values.get('00') !== '01' || values.get('01') !== '11') {
      throw new Error('Sumber pembayaran harus berupa QRIS statis merchant.');
    }
    if (values.get('53') !== '360' || values.get('58') !== 'ID') {
      throw new Error('QRIS harus menggunakan mata uang Rupiah dan negara Indonesia.');
    }
    const hasQrisAccount = fields.some(field => Number(field.id) >= 26 && Number(field.id) <= 51
      && parseFields(field.value).some(account => account.id === '00' && account.value === 'ID.CO.QRIS.WWW'));
    if (!hasQrisAccount || !values.get('59')?.trim() || !values.get('60')?.trim() || !/^\d{4}$/.test(values.get('52') || '')) {
      throw new Error('Identitas merchant QRIS belum lengkap.');
    }
    if (['55', '56', '57'].some(id => values.has(id))) {
      throw new Error('QRIS sumber memuat pengaturan tip atau biaya tambahan yang belum didukung.');
    }
    return Object.freeze({
      fields: Object.freeze(fields),
      merchant: Object.freeze({ name: values.get('59'), city: values.get('60'), currency: 'IDR' }),
    });
  }

  function serializeField(id, value) {
    if (!value || value.length > 99) throw new Error('Panjang data QRIS tidak valid.');
    return id + String(value.length).padStart(2, '0') + value;
  }

  function createPayload(source, amount, maxAmount = 10000000) {
    if (!Number.isSafeInteger(maxAmount) || maxAmount < 1) throw new Error('Batas nominal QRIS tidak valid.');
    if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error('Total pembayaran harus berupa Rupiah bulat yang lebih besar dari nol.');
    if (amount > maxAmount) throw new Error(`Maksimal pembayaran QRIS adalah ${formatMoney(maxAmount)} per transaksi. Sesuaikan pesanan atau hubungi kasir.`);

    const { fields } = inspectSource(source);
    let result = '';
    for (const field of fields) {
      if (field.id === '54' || field.id === '63') continue;
      result += serializeField(field.id, field.id === '01' ? '12' : field.value);
      if (field.id === '53') result += serializeField('54', String(amount));
    }
    result += '6304';
    return result + crc16(result);
  }

  function renderPng(payload) {
    if (typeof window.CalcrQrEncoder !== 'function') throw new Error('Pembuat gambar QRIS belum tersedia. Muat ulang halaman.');
    const qr = window.CalcrQrEncoder(0, 'M');
    // This merchant's uppercase QRIS payload fits QR alphanumeric mode,
    // producing a less dense code that is easier to scan on small screens.
    const mode = /^[0-9A-Z $%*+\-./:]+$/.test(payload) ? 'Alphanumeric' : 'Byte';
    qr.addData(payload, mode);
    qr.make();

    const cellSize = 8;
    const quietZone = 4;
    const modules = qr.getModuleCount();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = (modules + quietZone * 2) * cellSize;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Browser belum dapat menampilkan QRIS.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#000000';
    for (let row = 0; row < modules; row += 1) {
      for (let column = 0; column < modules; column += 1) {
        if (qr.isDark(row, column)) context.fillRect((column + quietZone) * cellSize, (row + quietZone) * cellSize, cellSize, cellSize);
      }
    }
    return canvas.toDataURL('image/png');
  }

  function createPayment(config, amount) {
    if (!config || typeof config.staticPayload !== 'string') throw new Error('QRIS merchant belum dikonfigurasi.');
    const source = inspectSource(config.staticPayload);
    const payload = createPayload(config.staticPayload, amount, config.maxAmount);
    return Object.freeze({ amount, payload, merchant: source.merchant, dataUrl: renderPng(payload) });
  }

  window.CALCR_QRIS = Object.freeze({ crc16, parseFields, inspectSource, createPayload, createPayment });
})();
