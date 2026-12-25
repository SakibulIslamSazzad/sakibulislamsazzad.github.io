const assert = require('node:assert/strict');
const test = require('node:test');
const { parse, number, grid } = require('../parser.js');
const { tiff, crc32, jpegDensity, pngDensity } = require('../export.js');

test('Lumerical blank lines, meter units and comma data', () => {
  const result = parse('\n\nlambda(m), Y\n1.25e-06, 0.12\n1.249e-06, 0.14\n');
  assert.deepEqual(result.headers, ['lambda(m)', 'Y']);
  assert.equal(result.rows[0][0], 1.25e-6);
  assert.equal(result.rows.length, 2);
});
test('metadata containing numbers is skipped in favor of consistent data rows', () => {
  const result = parse('Instrument version 5\nDate 2026\nx,y\n1,2\n3,4');
  assert.deepEqual(result.headers, ['x', 'y']);
  assert.equal(result.rows.length, 2);
});
test('quoted CSV commas and categorical labels survive parsing', () => {
  const result = parse('"Sample name","Signal, a.u."\n"Device, A",1.2\n"Device ""B""",2.3');
  assert.equal(result.headers[1], 'Signal, a.u.');
  assert.equal(result.rows[0][0], 'Device, A');
  assert.equal(result.rows[1][0], 'Device "B"');
});
test('semicolon CSV with decimal commas', () => {
  const result = parse('x;y\n1,25;2,5\n3,75;4,5', { decimal: ',' });
  assert.deepEqual(result.rows[0], [1.25, 2.5]);
});
test('whitespace, comments, missing values and Fortran exponents', () => {
  const result = parse('# comment\nx y\n1D-3 2\n2D-3 NaN\n3D-3 5');
  assert.equal(result.rows[0][0], 0.001);
  assert.equal(result.rows[1][1], null);
});
test('numeric matrices retain their first row', () => {
  const result = parse('1,2,3\n4,5,6\n7,8,9');
  assert.deepEqual(result.rows[0], [1, 2, 3]);
  assert.equal(result.rows.length, 3);
});
test('tab and pipe delimiters, explicit headers and line skipping', () => {
  assert.deepEqual(parse('x\ty\n1\t2').rows, [[1, 2]]);
  assert.deepEqual(parse('note\nx|y\n1|2', { skip: 1, delimiter: '|', header: 'yes' }).rows, [[1, 2]]);
});
test('single-column numeric data are supported', () => {
  const result = parse('1\n2\n3');
  assert.deepEqual(result.rows, [[1], [2], [3]]);
});
test('ragged rows preserve missing cells rather than joining data', () => {
  const result = parse('x,y\n1,2\n3\n4,5\n6,7,8');
  assert.deepEqual(result.rows[1], [3, null]);
  assert.equal(result.ragged, 2);
  assert.equal(result.rows.length, 3);
});
test('numbers are strict; text, infinity and hex are not silently accepted', () => {
  assert.equal(number('1.2 nm'), null);
  assert.equal(number('Infinity'), null);
  assert.equal(number('0xff'), null);
  assert.equal(number('−2.5e-3'), -0.0025);
});
test('binary, empty and unclosed-quote files produce useful errors', () => {
  assert.throws(() => parse('abc\0def'), /binary/);
  assert.throws(() => parse(''), /No data/);
  assert.throws(() => parse('x,y\n1,"2', { delimiter: ',' }), /closing quote/);
});
test('XYZ grid is sorted and keeps missing cells null', () => {
  const result = grid([[1, 1, 4], [0, 0, 1], [1, 0, 2]], 0, 1, 2);
  assert.deepEqual(result.x, [0, 1]);
  assert.deepEqual(result.y, [0, 1]);
  assert.deepEqual(result.z, [[1, 2], [null, 4]]);
  assert.equal(result.missing, 1);
  assert.throws(() => grid([[0, 0, 1], [0, 0, 2]], 0, 1, 2), /Duplicate/);
});
test('TIFF has little-endian header, RGB strips and DPI rationals', () => {
  const bytes = tiff(new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255]), 2, 1, 600);
  const view = new DataView(bytes.buffer);
  assert.deepEqual([...bytes.subarray(0, 4)], [73, 73, 42, 0]);
  assert.equal(view.getUint16(8, true), 14);
  const tags = new Map();
  for (let i = 0; i < 14; i++) {
    const offset = 10 + i * 12;
    tags.set(view.getUint16(offset, true), view.getUint32(offset + 8, true));
  }
  assert.equal(tags.get(256), 2);
  assert.equal(tags.get(257), 1);
  assert.equal(view.getUint32(tags.get(282), true), 600);
  assert.deepEqual([...bytes.subarray(tags.get(273))], [255, 0, 0, 0, 255, 0]);
  assert.throws(() => tiff(new Uint8Array(4), 2, 1), /buffer/);
});
test('CRC32 matches the PNG standard test vector', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});
test('JPEG density metadata is inserted when JFIF is absent', async () => {
  const blob = jpegDensity(new Uint8Array([255, 216, 255, 217]), 300);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(bytes.buffer);
  assert.equal(String.fromCharCode(...bytes.subarray(6, 10)), 'JFIF');
  assert.equal(bytes[13], 1);
  assert.equal(view.getUint16(14), 300);
  assert.equal(view.getUint16(16), 300);
});
