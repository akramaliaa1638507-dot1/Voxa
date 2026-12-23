import { LocalStorageAdapter } from './localStorageAdapter.ts';
import {
  createFirebaseAdapter,
  createPostgresAdapter,
  createSupabaseAdapter,
} from './cloudAdapterStubs.ts';
import type {
  BaseEntity,
  StorageAdapter,
  StorageBackupPayload,
  StorageCollection,
  StorageProviderType,
} from './types.ts';

/**
 * Single switch to swap persistence backends (localStorage | postgresql | firebase | supabase)
 * without touching any UI component or module logic.
 */
export const ACTIVE_STORAGE_PROVIDER: StorageProviderType = 'localStorage';

const DEFAULT_SETTINGS_KEY = 'settings';
const ENABLED_MODULES_KEY = 'enabled_modules';

const DEFAULT_ENABLED_MODULES = [
  'shopkeeper',
  'doctor',
  'lawyer',
  'student',
  'office',
  'finance',
  'realestate',
  'actions',
];

function resolveAdapter(provider: StorageProviderType): StorageAdapter {
  switch (provider) {
    case 'postgresql':
      return createPostgresAdapter();
    case 'firebase':
      return createFirebaseAdapter();
    case 'supabase':
      return createSupabaseAdapter();
    case 'localStorage':
    default:
      return new LocalStorageAdapter();
  }
}

export class StorageService {
  readonly adapter: StorageAdapter;
  readonly provider: StorageProviderType;

  constructor(provider: StorageProviderType = ACTIVE_STORAGE_PROVIDER) {
    this.provider = provider;
    this.adapter = resolveAdapter(provider);
  }

  list<T extends BaseEntity>(collection: StorageCollection): Promise<T[]> {
    return this.adapter.list<T>(collection);
  }

  getById<T extends BaseEntity>(collection: StorageCollection, id: string): Promise<T | null> {
    return this.adapter.getById<T>(collection, id);
  }

  create<T extends BaseEntity>(
    collection: StorageCollection,
    item: Omit<T, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  ): Promise<T> {
    return this.adapter.create<T>(collection, item);
  }

  update<T extends BaseEntity>(
    collection: StorageCollection,
    id: string,
    patch: Partial<T>,
  ): Promise<T | null> {
    return this.adapter.update<T>(collection, id, patch);
  }

  remove(collection: StorageCollection, id: string): Promise<boolean> {
    return this.adapter.remove(collection, id);
  }

  getSettings<T>(fallback: T): Promise<T> {
    return this.adapter.getKV<T>(DEFAULT_SETTINGS_KEY, fallback);
  }

  saveSettings<T>(value: T): Promise<void> {
    return this.adapter.setKV<T>(DEFAULT_SETTINGS_KEY, value);
  }

  getEnabledModuleIds(): Promise<string[]> {
    return this.adapter.getKV<string[]>(ENABLED_MODULES_KEY, DEFAULT_ENABLED_MODULES);
  }

  saveEnabledModuleIds(ids: string[]): Promise<void> {
    return this.adapter.setKV<string[]>(ENABLED_MODULES_KEY, Array.from(new Set(ids)));
  }

  async exportBackup<TSettings>(fallbackSettings: TSettings): Promise<StorageBackupPayload> {
    const [
      commands,
      prescriptions,
      emails,
      tasks,
      module_records,
      custom_modules,
      webhooks,
      action_logs,
      pos_bills,
      finance_entries,
      grocery_items,
      properties,
      client_leads,
      scheduled_tasks,
      settings,
      enabledModules,
    ] = await Promise.all([
      this.list('commands'),
      this.list('prescriptions'),
      this.list('emails'),
      this.list('tasks'),
      this.list('module_records'),
      this.list('custom_modules'),
      this.list('webhooks'),
      this.list('action_logs'),
      this.list('pos_bills'),
      this.list('finance_entries'),
      this.list('grocery_items'),
      this.list('properties'),
      this.list('client_leads'),
      this.list('scheduled_tasks'),
      this.getSettings(fallbackSettings),
      this.getEnabledModuleIds(),
    ]);

    return {
      schemaVersion: 5,
      exportedAt: new Date().toISOString(),
      app: 'VoxaOS',
      provider: this.provider,
      data: {
        commands,
        prescriptions,
        emails,
        tasks,
        module_records,
        custom_modules,
        webhooks,
        action_logs,
        pos_bills,
        finance_entries,
        grocery_items,
        properties,
        client_leads,
        scheduled_tasks,
        settings,
        enabledModules,
      },
    };
  }

  async importBackup(
    rawJson: string,
    mode: 'merge' | 'replace' = 'merge',
  ): Promise<{ importedRecords: number }> {
    let parsed: StorageBackupPayload;
    try {
      parsed = JSON.parse(rawJson) as StorageBackupPayload;
    } catch {
      throw new Error('The selected file is not valid JSON.');
    }

    if (!parsed || parsed.app !== 'VoxaOS' || !parsed.data || typeof parsed.data !== 'object') {
      throw new Error('This file is not a recognized VoxaOS backup.');
    }

    const collections: StorageCollection[] = [
      'commands',
      'prescriptions',
      'emails',
      'tasks',
      'module_records',
      'custom_modules',
      'webhooks',
      'action_logs',
      'pos_bills',
      'finance_entries',
      'grocery_items',
      'properties',
      'client_leads',
      'scheduled_tasks',
    ];

    let importedRecords = 0;

    for (const col of collections) {
      const incoming = Array.isArray(parsed.data[col]) ? (parsed.data[col] as BaseEntity[]) : [];
      if (mode === 'replace' && this.adapter instanceof LocalStorageAdapter) {
        await this.adapter.replaceCollection(col, incoming);
        importedRecords += incoming.length;
      } else {
        const existing = await this.list(col);
        const byId = new Map<string, BaseEntity>();
        for (const item of existing) byId.set(item.id, item);
        for (const item of incoming) {
          if (item && typeof item === 'object' && item.id) {
            byId.set(String(item.id), item);
            importedRecords += 1;
          }
        }
        if (this.adapter instanceof LocalStorageAdapter) {
          await this.adapter.replaceCollection(col, Array.from(byId.values()));
        }
      }
    }

    if (parsed.data.settings && typeof parsed.data.settings === 'object') {
      await this.saveSettings(parsed.data.settings);
    }

    if (Array.isArray(parsed.data.enabledModules)) {
      await this.saveEnabledModuleIds(parsed.data.enabledModules.map(String));
    }

    return { importedRecords };
  }

  clearAll(): Promise<void> {
    return this.adapter.clearAll();
  }
}

export const storageService = new StorageService();
