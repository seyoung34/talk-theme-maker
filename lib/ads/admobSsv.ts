const endpoint = "https://gstatic.com/admob/reward/verifier-keys.json";
export const attemptIdPattern = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

function decode(value: string) {
  const decoded = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(decoded, (c) => c.charCodeAt(0));
}

// AdMob sends ASN.1 DER. Web Crypto expects two fixed-width P-256 integers.
function signatureBytes(value: string) {
  const bytes = decode(value);
  if (bytes[0] !== 48 || bytes[1] !== bytes.length - 2) return null;
  const raw = new Uint8Array(64);
  let pos = 2;
  for (const offset of [0, 32]) {
    if (bytes[pos++] !== 2) return null;
    const len = bytes[pos++];
    if (!len || len > 33 || pos + len > bytes.length || bytes[pos] >= 128)
      return null;
    const pad = bytes[pos] === 0 ? 1 : 0;
    if ((pad && !(bytes[pos + 1] & 128)) || len - pad > 32) return null;
    raw.set(bytes.subarray(pos + pad, pos + len), offset + 32 - len + pad);
    pos += len;
  }
  return pos === bytes.length ? raw : null;
}

async function fetchKeys() {
  const response = await fetch(endpoint, {
    signal: AbortSignal.timeout(5000),
    cache: "no-store",
  });
  if (!response.ok) throw new Error("admob_keys_unavailable");
  const { keys } = (await response.json()) as {
    keys: { keyId: number; base64: string }[];
  };
  return new Map(
    await Promise.all(
      keys.map(
        async ({ keyId, base64 }) =>
          [
            String(keyId),
            await crypto.subtle.importKey(
              "spki",
              decode(base64),
              { name: "ECDSA", namedCurve: "P-256" },
              false,
              ["verify"],
            ),
          ] as const,
      ),
    ),
  );
}

let cache: Awaited<ReturnType<typeof fetchKeys>> | undefined;
let expires = 0;
let nextMiss = 0;
async function getKey(id: string) {
  const now = Date.now();
  const fresh = cache && expires > now;
  if (fresh && (cache?.has(id) || now < nextMiss)) return cache?.get(id);
  // Only completed keys may outlive a Workers invocation.
  cache = await fetchKeys();
  expires = now + 6 * 3600000;
  nextMiss = fresh ? now + 60000 : 0;
  return cache.get(id);
}

export async function verifyAdmobSsv(
  query: string,
  unit: string,
  now = Date.now(),
) {
  const suffix = /&signature=([^&]+)&key_id=(\d{1,16})$/.exec(query);
  if (!suffix) return null;
  // Match Tink URI.getQuery(): decode UTF-8 once and preserve literal '+'.
  // Encoded delimiters or escapes make signed field boundaries ambiguous.
  const prefix = query.slice(0, suffix.index);
  if (/%(?:26|3d|25)/i.test(prefix)) return null;
  let signed;
  try {
    signed = decodeURIComponent(prefix);
  } catch {
    return null;
  }
  const params = new URLSearchParams(query.replaceAll("+", "%2B"));
  if (new Set(params.keys()).size !== params.size) return null;
  const attemptId = params.get("custom_data") ?? "";
  const transactionId = params.get("transaction_id") ?? "";
  const timestamp = params.get("timestamp") ?? "";
  const time = Number(timestamp) / (timestamp.length === 16 ? 1000 : 1);
  if (
    !attemptIdPattern.test(attemptId) ||
    !/^[\w.-]{1,256}$/.test(transactionId) ||
    params.get("ad_unit") !== unit ||
    !/^[1-9]\d{0,14}$/.test(params.get("reward_amount") ?? "") ||
    !/^\d{13}(?:\d{3})?$/.test(timestamp) ||
    now - time > 900000 ||
    time - now > 60000
  )
    return null;
  let signature;
  try {
    signature = signatureBytes(decodeURIComponent(suffix[1]));
  } catch {
    return null;
  }
  if (!signature) return null;
  const key = await getKey(suffix[2]);
  if (
    !key ||
    !(await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      signature,
      new TextEncoder().encode(signed),
    ))
  )
    return null;
  return { attemptId, transactionId };
}
