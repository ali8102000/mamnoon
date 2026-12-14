import AsyncStorage from "@react-native-async-storage/async-storage";

type CacheEntry<T> = { value: T; expiresAt: number };
const MAX_CACHE_ENTRIES = 100;
const STORAGE_PREFIX = "@mamnoon/discover-cache:v1:";
const cache = new Map<string, CacheEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();

function remember<T>(key: string, value: T, ttlMs: number) {
  cache.delete(key);
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
  while (cache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
    void AsyncStorage.removeItem(STORAGE_PREFIX + oldestKey).catch(() => {});
  }
}

async function readPersisted<T>(key: string): Promise<T | undefined> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_PREFIX + key);
    if (!raw) return undefined;
    const entry = JSON.parse(raw) as CacheEntry<T>;
    const remaining = entry.expiresAt - Date.now();
    if (remaining <= 0) {
      void AsyncStorage.removeItem(STORAGE_PREFIX + key).catch(() => {});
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
  void AsyncStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(entry)).catch(() => {});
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
  void AsyncStorage.removeItem(STORAGE_PREFIX + key).catch(() => {});
}

export function invalidateDiscoverDataPrefix(prefix: string) {
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) cache.delete(key);
  }
  void AsyncStorage.getAllKeys().then(keys => {
    const matching = keys.filter(key => key.startsWith(STORAGE_PREFIX + prefix));
    if (matching.length) return AsyncStorage.multiRemove(matching);
    return undefined;
  }).catch(() => {});
}

export function clearDiscoverDataCache() {
  cache.clear();
  void AsyncStorage.getAllKeys().then(keys => {
    const matching = keys.filter(key => key.startsWith(STORAGE_PREFIX));
    if (matching.length) return AsyncStorage.multiRemove(matching);
    return undefined;
  }).catch(() => {});
}
