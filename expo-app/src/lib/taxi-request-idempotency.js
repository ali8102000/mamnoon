const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Creates a UUID v4 request key. This key is an idempotency identifier, not
 * an authentication credential. Prefer the platform CSPRNG when available.
 */
export function createTaxiRequestIdempotencyKey(randomFill) {
  const bytes = new Uint8Array(16);
  if (typeof randomFill === "function") {
    randomFill(bytes);
  } else if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    // The key is not a secret; this fallback keeps request submission
    // available on older React Native runtimes without Web Crypto globals.
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }

  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}

export function getTaxiRequestIdempotencyRecord(
  savedRecord,
  intent,
  createKey = createTaxiRequestIdempotencyKey,
) {
  const fingerprint = JSON.stringify(intent);

  if (typeof savedRecord === "string" && savedRecord.length > 0) {
    try {
      const parsed = JSON.parse(savedRecord);
      if (
        typeof parsed?.key === "string" &&
        UUID_PATTERN.test(parsed.key) &&
        parsed.fingerprint === fingerprint
      ) {
        return { key: parsed.key, fingerprint, reused: true };
      }
    } catch {
      // An invalid local record is safely replaced with a fresh key.
    }
  }

  return { key: createKey(), fingerprint, reused: false };
}

export function serializeTaxiRequestIdempotencyRecord(record) {
  return JSON.stringify({ key: record.key, fingerprint: record.fingerprint });
}
