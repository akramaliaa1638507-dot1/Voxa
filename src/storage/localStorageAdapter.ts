import type { BaseEntity, StorageAdapter, StorageCollection } from './types.ts';

const PREFIX = 'voxaos_v2_';

function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch (err) {
    throw new Error(
      err instanceof Error
        ? `Browser storage limit reached: ${err.message}`
        : 'Could not save to browser storage.',
    );
  }
}

export class LocalStorageAdapter implements StorageAdapter {
  readonly provider = 'localStorage' as const;

  async list<T extends BaseEntity>(collection: StorageCollection): Promise<T[]> {
    const rows = readJson<T[]>(collection, []);
    return [...rows].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }

  async getById<T extends BaseEntity>(collection: StorageCollection, id: string): Promise<T | null> {
    const rows = readJson<T[]>(collection, []);
    return rows.find((r) => r.id === id) ?? null;
  }

  async create<T extends BaseEntity>(
    collection: StorageCollection,
    item: Omit<T, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  ): Promise<T> {
    const now = new Date().toISOString();
    const record = {
      ...item,
      id: item.id || makeId(),
      createdAt: now,
      updatedAt: now,
    } as T;
    const rows = readJson<T[]>(collection, []);
    rows.unshift(record);
    writeJson(collection, rows);
    return record;
  }

  async update<T extends BaseEntity>(
    collection: StorageCollection,
    id: string,
    patch: Partial<T>,
  ): Promise<T | null> {
    const rows = readJson<T[]>(collection, []);
    const idx = rows.findIndex((r) => r.id === id);
    if (idx === -1) return null;
    const updated = {
      ...rows[idx],
      ...patch,
      id: rows[idx].id,
      createdAt: rows[idx].createdAt,
      updatedAt: new Date().toISOString(),
    } as T;
    rows[idx] = updated;
    writeJson(collection, rows);
    return updated;
  }

  async remove(collection: StorageCollection, id: string): Promise<boolean> {
    const rows = readJson<BaseEntity[]>(collection, []);
    const filtered = rows.filter((r) => r.id !== id);
    if (filtered.length === rows.length) return false;
    writeJson(collection, filtered);
    return true;
  }

  async getKV<T>(key: string, fallback: T): Promise<T> {
    return readJson<T>(`kv_${key}`, fallback);
  }

  async setKV<T>(key: string, value: T): Promise<void> {
    writeJson(`kv_${key}`, value);
  }

  async replaceCollection<T extends BaseEntity>(
    collection: StorageCollection,
    rows: T[],
  ): Promise<void> {
    writeJson(collection, rows);
  }

  async clearAll(): Promise<void> {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(PREFIX)) keysToRemove.push(k);
    }
    keysToRemove.forEach((k) => window.localStorage.removeItem(k));
  }
}
