type CacheEntry<T> = { value: T; expiresAt: number };
const MAX_CACHE_ENTRIES = 100;
const STORAGE_PREFIX = "mamnoon:discover-cache:v1:";
const cache = new Map<string, CacheEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();

function storage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

function remember<T>(key: string, value: T, ttlMs: number) {
  const entry = { value, expiresAt: Date.now() + ttlMs };
  cache.delete(key);
  cache.set(key, entry);
  try { storage()?.setItem(STORAGE_PREFIX + key, JSON.stringify(entry)); } catch { /* Storage quota/private mode: memory cache still works. */ }
  while (cache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
    try { storage()?.removeItem(STORAGE_PREFIX + oldestKey); } catch { /* ignore storage errors */ }
  }
}

function readPersisted<T>(key: string): T | undefined {
  try {
    const raw = storage()?.getItem(STORAGE_PREFIX + key);
    if (!raw) return undefined;
    const entry = JSON.parse(raw) as CacheEntry<T>;
    const remaining = entry.expiresAt - Date.now();
    if (remaining <= 0) {
      storage()?.removeItem(STORAGE_PREFIX + key);
      return undefined;
    }
    cache.set(key, entry);
    return entry.value;
  } catch {
    return undefined;
  }
}

export async function getOrLoadDiscoverData<T>(
  key: string,
  loader: () => Promise<T>,
  ttlMs = 30_000,
): Promise<T> {
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    remember(key, cached.value, cached.expiresAt - Date.now());
    return cached.value as T;
  }
  if (cached) cache.delete(key);

  const persisted = readPersisted<T>(key);
  if (persisted !== undefined) return persisted;

  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;

  const request = loader().then((value) => {
    remember(key, value, ttlMs);
    return value;
  }).finally(() => {
    if (inflight.get(key) === request) inflight.delete(key);
  });
  inflight.set(key, request);
  return request;
}

export function invalidateDiscoverData(key: string) {
  cache.delete(key);
  try { storage()?.removeItem(STORAGE_PREFIX + key); } catch { /* ignore storage errors */ }
}

export function invalidateDiscoverDataPrefix(prefix: string) {
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) cache.delete(key);
  }
  try {
    const target = storage();
    if (!target) return;
    for (let index = target.length - 1; index >= 0; index -= 1) {
      const key = target.key(index);
      if (key?.startsWith(STORAGE_PREFIX + prefix)) target.removeItem(key);
    }
  } catch { /* ignore storage errors */ }
}

export function clearDiscoverDataCache() {
  cache.clear();
  try {
    const target = storage();
    if (!target) return;
    for (let index = target.length - 1; index >= 0; index -= 1) {
      const key = target.key(index);
      if (key?.startsWith(STORAGE_PREFIX)) target.removeItem(key);
    }
  } catch { /* ignore storage errors */ }
}
