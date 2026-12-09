// The phone's own AES-256-GCM (CryptoKit on iPhone, javax.crypto on Android) for backups and family
// shares. Encrypting a large backup in JavaScript froze the app for many seconds — every day, when the
// automatic backup ran — so the app looked stuck and ignored taps (Dec 2026). Builds without the module
// keep the JS cipher.
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { setNativeAes } from '../core/backup';

export function installNativeAes(): boolean {
  if (Platform.OS === 'web' || !requireOptionalNativeModule('ExpoCryptoAES')) return false;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const A = require('expo-crypto');
    if (!A?.AESEncryptionKey?.import || !A?.aesEncryptAsync || !A?.AESSealedData?.fromParts) return false;
    setNativeAes({
      async seal(key, nonce, plain, aad) {
        const k = await A.AESEncryptionKey.import(key);
        const sd = await A.aesEncryptAsync(plain, k, { nonce: { bytes: nonce }, ...(aad ? { additionalData: aad } : {}) });
        return await sd.ciphertext({ includeTag: true, outputFormat: 'base64' });
      },
      async open(key, nonce, b64, aad) {
        const k = await A.AESEncryptionKey.import(key);
        const sd = A.AESSealedData.fromParts(nonce, b64, 16);
        return await A.aesDecryptAsync(sd, k, { output: 'bytes', ...(aad ? { additionalData: aad } : {}) });
      },
    });
    return true;
  } catch { return false; }
}
