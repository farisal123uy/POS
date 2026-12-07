const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');

const root = join(__dirname, '..');
const sandbox = { window: {} };
runInNewContext(readFileSync(join(root, 'js/qris-config.js'), 'utf8'), sandbox);
runInNewContext(readFileSync(join(root, 'js/qris.js'), 'utf8'), sandbox);
const qris = sandbox.window.CALCR_QRIS;
const config = sandbox.window.CALCR_QRIS_CONFIG;
const fields = payload => Array.from(qris.parseFields(payload), field => ({ id: field.id, value: field.value }));
const values = payload => new Map(fields(payload).map(field => [field.id, field.value]));
const serialize = entries => entries.map(({ id, value }) => id + String(value.length).padStart(2, '0') + value).join('');
function sourceWith(update) {
  const body = serialize(update(fields(config.staticPayload).filter(field => field.id !== '63'))) + '6304';
  return body + qris.crc16(body);
}

test('CRC uses the published CRC-16/CCITT-FALSE check vector', () => {
  assert.equal(qris.crc16('123456789'), '29B1');
  assert.equal(qris.crc16(config.staticPayload.slice(0, -4)), '3FF7');
});

test('the source photo payload has the original merchant, IDR, and static initiation method', () => {
  const source = qris.inspectSource(config.staticPayload);
  assert.equal(source.merchant.name, 'SHERYL SALAVINA HERMAWAN');
  assert.equal(source.merchant.city, 'BOGOR');
  assert.equal(values(config.staticPayload).get('01'), '11');
  assert.equal(values(config.staticPayload).get('53'), '360');
  assert.equal(values(config.staticPayload).has('54'), false);
});

test('amounts retain exact Rupiah precision and a single correctly sized amount field', () => {
  for (const amount of [1, 25750, 70040, 144200, 1234567, 10000000]) {
    const payload = qris.createPayload(config.staticPayload, amount);
    const decoded = values(payload);
    assert.equal(decoded.get('01'), '12');
    assert.equal(decoded.get('54'), String(amount));
    assert.equal(fields(payload).filter(field => field.id === '54').length, 1);
    assert.equal(decoded.get('63'), qris.crc16(payload.slice(0, -4)));
    assert.equal(decoded.get('53'), '360');
    assert.equal(decoded.get('58'), 'ID');
  }
});

test('merchant routing, recipient, and additional fields are preserved byte for byte', () => {
  const preserve = entries => entries.filter(field => !['01', '54', '63'].includes(field.id));
  const payment = qris.createPayload(config.staticPayload, 70040);
  assert.deepEqual(preserve(fields(payment)), preserve(fields(config.staticPayload)));
  assert.equal(values(payment).get('26'), values(config.staticPayload).get('26'));
  assert.equal(values(payment).get('51'), values(config.staticPayload).get('51'));
  assert.equal(values(payment).get('62'), values(config.staticPayload).get('62'));
});

test('payment examples match independently decoded images and Python CRC check values', () => {
  for (const [amount, checksum] of [[25750, '408F'], [51500, '52B4'], [70040, '2A85']]) {
    const payment = qris.createPayload(config.staticPayload, amount);
    assert.equal(values(payment).get('54'), String(amount));
    assert.equal(values(payment).get('63'), checksum);
  }
});

test('existing amount fields are replaced rather than duplicated', () => {
  const source = sourceWith(entries => {
    const index = entries.findIndex(field => field.id === '53');
    entries.splice(index + 1, 0, { id: '54', value: '12345' });
    return entries;
  });
  const payment = qris.createPayload(source, 70040);
  assert.equal(values(payment).get('54'), '70040');
  assert.equal(fields(payment).filter(field => field.id === '54').length, 1);
});

test('TLV parsing never rewrites matching text inside merchant fields', () => {
  const name = 'SHOP 010211 5303360';
  const source = sourceWith(entries => entries.map(field => field.id === '59' ? { id: '59', value: name } : field));
  assert.equal(values(qris.createPayload(source, 70040)).get('59'), name);
});

test('zero, negative, fractional, string, unsafe, and excessive amounts are rejected', () => {
  for (const amount of [0, -1, 0.01, 25750.5, '25750', null, undefined, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, 10000001]) {
    assert.throws(() => qris.createPayload(config.staticPayload, amount));
  }
  for (const limit of [0, -1, '10000000', NaN]) assert.throws(() => qris.createPayload(config.staticPayload, 1, limit));
});

test('bad CRC, incomplete TLV, duplicate fields, and non-QRIS sources are rejected', () => {
  for (const source of [config.staticPayload.slice(0, -1) + '0', config.staticPayload.slice(0, -6), 'https://example.com', '', null]) {
    assert.throws(() => qris.createPayload(source, 25750));
  }
  const duplicate = sourceWith(entries => [...entries, { id: '59', value: 'DUPLICATE' }]);
  assert.throws(() => qris.inspectSource(duplicate));
});

test('dynamic invoices, wrong currencies, and fee-prompt QR sources are not reused', () => {
  const dynamic = sourceWith(entries => entries.map(field => field.id === '01' ? { id: '01', value: '12' } : field));
  const currency = sourceWith(entries => entries.map(field => field.id === '53' ? { id: '53', value: '840' } : field));
  const fee = sourceWith(entries => [...entries, { id: '55', value: '01' }]);
  assert.throws(() => qris.createPayload(dynamic, 25750));
  assert.throws(() => qris.createPayload(currency, 25750));
  assert.throws(() => qris.createPayload(fee, 25750));
});
