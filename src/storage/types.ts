export type StorageProviderType = 'localStorage' | 'postgresql' | 'firebase' | 'supabase';

export type StorageCollection =
  | 'commands'
  | 'prescriptions'
  | 'emails'
  | 'tasks'
  | 'module_records'
  | 'custom_modules'
  | 'webhooks'
  | 'action_logs'
  | 'pos_bills'
  | 'finance_entries'
  | 'grocery_items'
  | 'properties'
  | 'client_leads'
  | 'scheduled_tasks';

export interface BaseEntity {
  id: string;
  createdAt: string;
  updatedAt: string;
}

export interface StorageBackupPayload {
  schemaVersion: number;
  exportedAt: string;
  app: 'VoxaOS';
  provider: StorageProviderType;
  data: {
    commands: unknown[];
    prescriptions: unknown[];
    emails: unknown[];
    tasks: unknown[];
    module_records: unknown[];
    custom_modules: unknown[];
    webhooks?: unknown[];
    action_logs?: unknown[];
    pos_bills?: unknown[];
    finance_entries?: unknown[];
    grocery_items?: unknown[];
    properties?: unknown[];
    client_leads?: unknown[];
    scheduled_tasks?: unknown[];
    settings: unknown;
    enabledModules: string[];
  };
}

export interface StorageAdapter {
  readonly provider: StorageProviderType;
  list<T extends BaseEntity>(collection: StorageCollection): Promise<T[]>;
  getById<T extends BaseEntity>(collection: StorageCollection, id: string): Promise<T | null>;
  create<T extends BaseEntity>(
    collection: StorageCollection,
    item: Omit<T, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  ): Promise<T>;
  update<T extends BaseEntity>(
    collection: StorageCollection,
    id: string,
    patch: Partial<T>,
  ): Promise<T | null>;
  remove(collection: StorageCollection, id: string): Promise<boolean>;
  getKV<T>(key: string, fallback: T): Promise<T>;
  setKV<T>(key: string, value: T): Promise<void>;
  clearAll(): Promise<void>;
}
