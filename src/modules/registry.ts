import { shopkeeperModule } from './builtin/shopkeeperModule.ts';
import { doctorModule } from './builtin/doctorModule.ts';
import { lawyerModule } from './builtin/lawyerModule.ts';
import { teacherStudentModule } from './builtin/teacherStudentModule.ts';
import { officeModule } from './builtin/officeModule.ts';
import { financeModule } from './builtin/financeModule.ts';
import { realEstateModule } from './builtin/realEstateModule.ts';
import { actionExecutorModule } from './builtin/actionExecutorModule.ts';
import { extensionModuleTemplates } from './templates/extensionModules.ts';
import type { CustomModuleEntity, VoxaModule } from './types.ts';
import type { ModuleManifestPayload } from '../lib/aiClient.ts';

export function customEntityToModule(entity: CustomModuleEntity): VoxaModule {
  return {
    id: entity.moduleId || entity.id,
    name: entity.name,
    description: entity.description,
    iconKey: entity.iconKey || 'sparkles',
    category: entity.category || 'custom',
    builtIn: false,
    isCustom: true,
    supportsPdfExport: true,
    systemPromptTemplate: entity.systemPromptTemplate,
    routingKeywords: entity.routingKeywords ?? [],
    fields: entity.fields?.length
      ? entity.fields
      : [{ key: 'summary', label: 'Summary', type: 'textarea' }],
    examplePrompts: [],
  };
}

export class ModuleRegistry {
  /** All 8 ready-to-use Profession & Daily Life Hub core modes. */
  private readonly builtIns: VoxaModule[] = [
    shopkeeperModule,
    doctorModule,
    lawyerModule,
    teacherStudentModule,
    officeModule,
    financeModule,
    realEstateModule,
    actionExecutorModule,
  ];

  private readonly templates: VoxaModule[] = extensionModuleTemplates;

  getProfessionHub(): VoxaModule[] {
    return this.builtIns;
  }

  getAll(customEntities: CustomModuleEntity[]): VoxaModule[] {
    const customs = customEntities.map(customEntityToModule);
    return [...this.builtIns, ...this.templates, ...customs];
  }

  getEnabled(customEntities: CustomModuleEntity[], enabledIds: string[]): VoxaModule[] {
    const enabledSet = new Set(enabledIds);
    return this.getAll(customEntities).filter((m) => m.isCustom || enabledSet.has(m.id));
  }

  getById(id: string, customEntities: CustomModuleEntity[]): VoxaModule | undefined {
    return this.getAll(customEntities).find((m) => m.id === id);
  }

  getPromptManifest(
    customEntities: CustomModuleEntity[],
    enabledIds: string[],
  ): ModuleManifestPayload[] {
    return this.getEnabled(customEntities, enabledIds).map((m) => ({
      id: m.id,
      name: m.name,
      description: m.description,
      systemPromptTemplate: m.systemPromptTemplate,
      routingKeywords: m.routingKeywords,
      fields: m.fields.map((f) => ({
        key: f.key,
        label: f.label,
        type: f.type,
        description: f.description,
      })),
    }));
  }
}

export const moduleRegistry = new ModuleRegistry();
