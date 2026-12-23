import type { BaseEntity, StorageAdapter, StorageCollection } from './types.ts';

/**
 * Future-ready cloud adapter contracts.
 * Switch ACTIVE_STORAGE_PROVIDER in src/storage/storageService.ts once credentials are wired.
 */
function notConfigured(provider: string): never {
  throw new Error(
    `The "${provider}" storage adapter is registered as a future adapter contract. Configure its client credentials or use "localStorage" in src/storage/storageService.ts.`,
  );
}

class UnconfiguredCloudAdapter implements StorageAdapter {
  constructor(readonly provider: 'postgresql' | 'firebase' | 'supabase') {}

  async list<T extends BaseEntity>(_c: StorageCollection): Promise<T[]> {
    return notConfigured(this.provider);
  }
  async getById<T extends BaseEntity>(_c: StorageCollection, _id: string): Promise<T | null> {
    return notConfigured(this.provider);
  }
  async create<T extends BaseEntity>(
    _c: StorageCollection,
    _item: Omit<T, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  ): Promise<T> {
    return notConfigured(this.provider);
  }
  async update<T extends BaseEntity>(
    _c: StorageCollection,
    _id: string,
    _patch: Partial<T>,
  ): Promise<T | null> {
    return notConfigured(this.provider);
  }
  async remove(_c: StorageCollection, _id: string): Promise<boolean> {
    return notConfigured(this.provider);
  }
  async getKV<T>(_key: string, _fallback: T): Promise<T> {
    return notConfigured(this.provider);
  }
  async setKV<T>(_key: string, _value: T): Promise<void> {
    return notConfigured(this.provider);
  }
  async clearAll(): Promise<void> {
    return notConfigured(this.provider);
  }
}

export const createPostgresAdapter = (): StorageAdapter => new UnconfiguredCloudAdapter('postgresql');
export const createFirebaseAdapter = (): StorageAdapter => new UnconfiguredCloudAdapter('firebase');
export const createSupabaseAdapter = (): StorageAdapter => new UnconfiguredCloudAdapter('supabase');
