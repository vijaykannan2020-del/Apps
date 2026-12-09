// Backups / shares sealed with the phone's own AES must open with the JS cipher and the other way round
// (old app versions, other phones). Node's AES-GCM stands in for CryptoKit here. Made-up data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCipheriv, createDecipheriv } from 'node:crypto';
import { encryptBackup, decryptBackup, sealText, openSealed, setNativeAes, type AesImpl } from '../src/core/backup';

const nodeAes: AesImpl = {
  async seal(key, nonce, plain, aad) {
    const c = createCipheriv('aes-256-gcm', key, nonce); if (aad) c.setAAD(aad);
    return Buffer.concat([c.update(plain), c.final(), c.getAuthTag()]).toString('base64');
  },
  async open(key, nonce, b64, aad) {
    const all = Buffer.from(b64, 'base64');
    const d = createDecipheriv('aes-256-gcm', key, nonce); if (aad) d.setAAD(aad);
    d.setAuthTag(all.subarray(all.length - 16));
    return new Uint8Array(Buffer.concat([d.update(all.subarray(0, all.length - 16)), d.final()]));
  },
};
const fast = { N: 2 ** 10, r: 8, p: 1, dkLen: 32 };
const payload = JSON.stringify({ people: [{ name: 'Test Person ✓ ñ 漢字' }], files: { a: 'QUJD'.repeat(5000) } });

test('native AES backups open with the JS cipher, and JS backups open with native AES', async () => {
  setNativeAes(nodeAes);
  const viaNative = await encryptBackup(payload, 'correct horse', undefined, fast);
  setNativeAes(null);
  assert.equal(await decryptBackup(viaNative, 'correct horse'), payload);
  const viaJs = await encryptBackup(payload, 'correct horse', undefined, fast);
  setNativeAes(nodeAes);
  assert.equal(await decryptBackup(viaJs, 'correct horse'), payload);
  await assert.rejects(decryptBackup(viaJs, 'wrong password'), /Wrong password/);
  setNativeAes(null);
});

test('native AES keeps the header binding of family shares', async () => {
  setNativeAes(nodeAes);
  const sealed = await sealText('IWSHARE1', 'hello', 'secret-code-123', { kdf: fast, bindHeader: true, extra: { exp: '2027-01-01' } });
  setNativeAes(null);
  assert.equal(await openSealed(sealed, 'IWSHARE1', 'secret-code-123', { bindHeader: true, notOurs: 'x', wrong: 'bad' }), 'hello');
  const tampered = sealed.replace('2027-01-01', '2099-01-01');
  setNativeAes(nodeAes);
  await assert.rejects(openSealed(tampered, 'IWSHARE1', 'secret-code-123', { bindHeader: true, notOurs: 'x', wrong: 'bad' }), /bad/);
  setNativeAes(null);
});
