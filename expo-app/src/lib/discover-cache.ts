import * as SecureStore from "expo-secure-store";

type CacheEntry<T> = { value: T; expiresAt: number };
const MAX_CACHE_ENTRIES = 100;
const STORAGE_PREFIX = "mamnoon_discover_v1_";
const STORAGE_INDEX = "mamnoon_discover_index_v1";
const cache = new Map<string, CacheEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();

function storageKey(key: string) {
  // SecureStore keys are kept short and restricted to a safe character set.
  return STORAGE_PREFIX + encodeURIComponent(key).replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 150);
}

async function readStorageIndex(): Promise<string[]> {
  try {
    const raw = await SecureStore.getItemAsync(STORAGE_INDEX);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((key): key is string => typeof key === "string") : [];
  } catch {
    return [];
  }
}

async function writeStorageIndex(keys: string[]) {
  try {
    await SecureStore.setItemAsync(STORAGE_INDEX, JSON.stringify([...new Set(keys)].slice(-MAX_CACHE_ENTRIES)));
  } catch {
    // Persistence is best-effort; the in-memory cache remains available.
  }
}

async function removePersisted(key: string) {
  try {
    await SecureStore.deleteItemAsync(storageKey(key));
    const keys = await readStorageIndex();
    await writeStorageIndex(keys.filter(item => item !== key));
  } catch {
    // Ignore storage failures.
  }
}

function remember<T>(key: string, value: T, ttlMs: number) {
  cache.delete(key);
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
  while (cache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
    void removePersisted(oldestKey);
  }
}

async function readPersisted<T>(key: string): Promise<T | undefined> {
  try {
    const raw = await SecureStore.getItemAsync(storageKey(key));
    if (!raw) return undefined;
    const entry = JSON.parse(raw) as CacheEntry<T>;
    const remaining = entry.expiresAt - Date.now();
    if (remaining <= 0) {
      void removePersisted(key);
      return undefined;
    }
    remember(key, entry.value, remaining);
    return entry.value;
  } catch {
    return undefined;
  }
}

function persist<T>(key: string, value: T, ttlMs: number) {
  const entry: CacheEntry<T> = { value, expiresAt: Date.now() + ttlMs };
  void (async () => {
    try {
      await SecureStore.setItemAsync(storageKey(key), JSON.stringify(entry));
      const keys = await readStorageIndex();
      await writeStorageIndex([...keys.filter(item => item !== key), key]);
    } catch {
      // Persistence is best-effort; the in-memory cache remains available.
    }
  })();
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

  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;

  const request = (async () => {
    const persisted = await readPersisted<T>(key);
    if (persisted !== undefined) return persisted;
    const value = await loader();
    remember(key, value, ttlMs);
    persist(key, value, ttlMs);
    return value;
  })().finally(() => {
    if (inflight.get(key) === request) inflight.delete(key);
  });
  inflight.set(key, request);
  return request;
}

export function invalidateDiscoverData(key: string) {
  cache.delete(key);
  void removePersisted(key);
}

export function invalidateDiscoverDataPrefix(prefix: string) {
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) cache.delete(key);
  }
  void (async () => {
    const keys = await readStorageIndex();
    await Promise.all(keys.filter(key => key.startsWith(prefix)).map(removePersisted));
  })();
}

export function clearDiscoverDataCache() {
  cache.clear();
  void (async () => {
    const keys = await readStorageIndex();
    await Promise.all(keys.map(key => SecureStore.deleteItemAsync(storageKey(key)).catch(() => {})));
    await writeStorageIndex([]);
  })();
}
