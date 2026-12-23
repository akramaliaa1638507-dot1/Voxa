import type { BaseEntity } from '../storage/types.ts';

export type ModuleFieldType = 'text' | 'textarea' | 'select' | 'date' | 'number';

export interface ModuleFieldDefinition {
  key: string;
  label: string;
  type: ModuleFieldType;
  placeholder?: string;
  description?: string;
  options?: string[];
  required?: boolean;
}

export type ModuleIconKey =
  | 'stethoscope'
  | 'briefcase'
  | 'scale'
  | 'graduation'
  | 'shopping-bag'
  | 'wallet'
  | 'sparkles'
  | 'file-text'
  | 'layers'
  | 'zap'
  | 'receipt'
  | 'home'
  | 'globe';

export type ModuleCategory =
  | 'clinical'
  | 'business'
  | 'automation'
  | 'legal'
  | 'education'
  | 'commerce'
  | 'finance'
  | 'realestate'
  | 'custom';

export interface ModuleExamplePrompt {
  label: string;
  text: string;
  lang: string;
}

export interface VoxaModule {
  id: string;
  name: string;
  description: string;
  iconKey: ModuleIconKey;
  category: ModuleCategory;
  builtIn: boolean;
  isTemplate?: boolean;
  isCustom?: boolean;
  systemPromptTemplate: string;
  routingKeywords: string[];
  fields: ModuleFieldDefinition[];
  examplePrompts: ModuleExamplePrompt[];
  supportsPdfExport?: boolean;
}

export interface CustomModuleEntity extends BaseEntity {
  moduleId: string;
  name: string;
  description: string;
  iconKey: ModuleIconKey;
  category: ModuleCategory;
  systemPromptTemplate: string;
  routingKeywords: string[];
  fields: ModuleFieldDefinition[];
}
