// DEV MATRA: node apps/api/scripts/totp-dev.js <BASE32_SECRET>
const { createHmac } = require('crypto');
const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function dec(s) {
  let b = 0, v = 0; const o = [];
  for (const c of s.replace(/=+$/, '').toUpperCase()) {
    const i = A.indexOf(c); if (i < 0) throw new Error('bad base32');
    v = (v << 5) | i; b += 5;
    if (b >= 8) { o.push((v >>> (b - 8)) & 255); b -= 8; }
  }
  return Buffer.from(o);
}
const buf = Buffer.alloc(8);
buf.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
const h = createHmac('sha1', dec(process.argv[2] || '')).update(buf).digest();
const off = h[h.length - 1] & 15;
const code = (((h[off] & 127) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3]) % 1000000;
console.log(String(code).padStart(6, '0'));