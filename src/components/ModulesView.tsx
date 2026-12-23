import { useState } from 'react';
import { ArrowUpRight, Plus, Trash2, X } from 'lucide-react';
import { ModuleIcon } from './ModuleIcon.tsx';
import type {
  CustomModuleEntity,
  ModuleCategory,
  ModuleFieldDefinition,
  ModuleFieldType,
  ModuleIconKey,
  VoxaModule,
} from '../modules/types.ts';

interface ModulesViewProps {
  allModules: VoxaModule[];
  enabledIds: string[];
  onToggleEnabled: (moduleId: string, enabled: boolean) => Promise<void>;
  onOpenModule: (moduleId: string) => void;
  onCreateCustomModule: (
    payload: Omit<CustomModuleEntity, 'id' | 'createdAt' | 'updatedAt'>,
  ) => Promise<void>;
  onDeleteCustomModule: (entityId: string) => Promise<void>;
  customEntities: CustomModuleEntity[];
}

export function ModulesView({
  allModules,
  enabledIds,
  onToggleEnabled,
  onOpenModule,
  onCreateCustomModule,
  onDeleteCustomModule,
  customEntities,
}: ModulesViewProps) {
  const [builderOpen, setBuilderOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<ModuleCategory>('custom');
  const [iconKey, setIconKey] = useState<ModuleIconKey>('sparkles');
  const [promptTemplate, setPromptTemplate] = useState('');
  const [keywordsText, setKeywordsText] = useState('');
  const [fields, setFields] = useState<ModuleFieldDefinition[]>([
    { key: 'summary', label: 'Summary', type: 'textarea' },
    { key: 'nextAction', label: 'Next Action', type: 'text' },
  ]);
  const [error, setError] = useState<string | null>(null);

  const enabledSet = new Set(enabledIds);

  const addFieldRow = () => {
    setFields((prev) => [
      ...prev,
      { key: `field_${prev.length + 1}`, label: '', type: 'text' },
    ]);
  };

  const updateField = (idx: number, patch: Partial<ModuleFieldDefinition>) => {
    setFields((prev) =>
      prev.map((f, i) => {
        if (i !== idx) return f;
        const next = { ...f, ...patch };
        if (patch.label !== undefined && !f.key.startsWith('custom_')) {
          const slug = patch.label
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_|_$/g, '');
          if (slug) next.key = slug;
        }
        return next;
      }),
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Module name is required.');
      return;
    }
    const cleanFields = fields
      .filter((f) => f.label.trim())
      .map((f, i) => ({
        key: f.key.trim() || `field_${i + 1}`,
        label: f.label.trim(),
        type: f.type,
      }));
    if (cleanFields.length === 0) {
      setError('Add at least one field for this module.');
      return;
    }
    const slug =
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || `module-${Date.now()}`;
    setError(null);
    await onCreateCustomModule({
      moduleId: `custom-${slug}-${Date.now().toString(36).slice(-4)}`,
      name: name.trim(),
      description: description.trim() || `Custom assistant module for ${name.trim()}.`,
      iconKey,
      category,
      systemPromptTemplate:
        promptTemplate.trim() ||
        `Extract structured ${name.trim()} fields from the user's voice or text note in the exact language spoken.`,
      routingKeywords: keywordsText
        .split(',')
        .map((k) => k.trim().toLowerCase())
        .filter(Boolean),
      fields: cleanFields,
    });
    setName('');
    setDescription('');
    setPromptTemplate('');
    setKeywordsText('');
    setFields([
      { key: 'summary', label: 'Summary', type: 'textarea' },
      { key: 'nextAction', label: 'Next Action', type: 'text' },
    ]);
    setBuilderOpen(false);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#111827] dark:text-[#F0F3F6]">
            Pre-Built Profession &amp; Daily Life Hub
          </h1>
          <p className="text-sm text-[#526071] dark:text-[#8B97A6] mt-1 max-w-2xl">
            Pick your role below for instant zero-typing execution, or register your own custom assistant mode. Active modules automatically appear in the sidebar and participate in multilingual voice routing.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setBuilderOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Register Custom Mode</span>
        </button>
      </div>

      {/* Plugin Cards Grid */}
      <section className="grid md:grid-cols-2 xl:grid-cols-3 gap-6">
        {allModules.map((mod) => {
          const isEnabled = mod.isCustom || enabledSet.has(mod.id);
          const customRecord = mod.isCustom
            ? customEntities.find((c) => c.moduleId === mod.id || c.id === mod.id)
            : undefined;

          return (
            <article
              key={mod.id}
              className="rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] p-6 flex flex-col justify-between gap-5"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-[#0F766E] dark:text-[#5EEAD4]">
                    <ModuleIcon iconKey={mod.iconKey} className="w-5 h-5" />
                    <span className="text-xs font-medium capitalize text-[#64748B] dark:text-[#8B97A6]">
                      {mod.builtIn ? 'Core Mode' : mod.isCustom ? 'Custom Plugin' : 'Template Mode'} · {mod.category}
                    </span>
                  </div>
                  {customRecord && (
                    <button
                      type="button"
                      onClick={() => void onDeleteCustomModule(customRecord.id)}
                      aria-label={`Remove ${mod.name}`}
                      className="text-[#64748B] hover:text-[#B91C1C] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <h2 className="text-lg font-semibold text-[#111827] dark:text-[#F0F3F6]">
                  {mod.name}
                </h2>
                <p className="text-sm leading-relaxed text-[#526071] dark:text-[#9CA8B8]">
                  {mod.description}
                </p>
                <p className="text-xs text-[#64748B] dark:text-[#8B97A6] tabular-nums">
                  {mod.fields.length} schema fields · {mod.routingKeywords.length} routing keywords
                </p>
              </div>

              <div className="pt-4 border-t border-[#ECEFF3] dark:border-[#202731] flex items-center justify-between gap-3">
                {mod.isCustom ? (
                  <span className="text-xs text-[#0F766E] dark:text-[#5EEAD4] font-medium">
                    Always active
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => void onToggleEnabled(mod.id, !isEnabled)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                      isEnabled
                        ? 'border-[#E2E6EC] dark:border-[#2C3542] text-[#526071] dark:text-[#9CA8B8] hover:text-[#111827] dark:hover:text-[#F0F3F6]'
                        : 'border-[#0F766E] text-[#0F766E] dark:text-[#5EEAD4] hover:bg-[#F0FDFA] dark:hover:bg-[#0D2624]'
                    }`}
                  >
                    {isEnabled ? 'Disable' : 'Enable Mode'}
                  </button>
                )}

                {isEnabled && (
                  <button
                    type="button"
                    onClick={() => onOpenModule(mod.id)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] dark:text-[#5EEAD4] hover:underline whitespace-nowrap cursor-pointer"
                  >
                    <span>Open</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </section>

      {/* Custom Module Builder Modal */}
      {builderOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="builder-title"
        >
          <div className="w-full max-w-2xl rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#ECEFF3] dark:border-[#202731]">
              <h2 id="builder-title" className="text-base font-semibold text-[#111827] dark:text-[#F0F3F6]">
                Register New Assistant Mode
              </h2>
              <button
                type="button"
                onClick={() => setBuilderOpen(false)}
                aria-label="Close builder"
                className="p-1.5 rounded-lg text-[#64748B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-5">
              <div className="grid sm:grid-cols-2 gap-4">
                <label className="space-y-1 block">
                  <span className="text-xs font-medium text-[#526071] dark:text-[#8B97A6]">
                    Mode Name
                  </span>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Real Estate Mode"
                    className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm"
                  />
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1 block">
                    <span className="text-xs font-medium text-[#526071] dark:text-[#8B97A6]">
                      Category
                    </span>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value as ModuleCategory)}
                      className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-2.5 py-2 text-sm capitalize"
                    >
                      {(['custom', 'clinical', 'business', 'legal', 'education', 'commerce', 'finance'] as const).map(
                        (c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ),
                      )}
                    </select>
                  </label>
                  <label className="space-y-1 block">
                    <span className="text-xs font-medium text-[#526071] dark:text-[#8B97A6]">
                      Icon
                    </span>
                    <select
                      value={iconKey}
                      onChange={(e) => setIconKey(e.target.value as ModuleIconKey)}
                      className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-2.5 py-2 text-sm"
                    >
                      <option value="sparkles">Sparkles</option>
                      <option value="file-text">Document</option>
                      <option value="layers">Layers</option>
                      <option value="scale">Scale</option>
                      <option value="graduation">Education</option>
                      <option value="shopping-bag">Commerce</option>
                      <option value="wallet">Finance</option>
                    </select>
                  </label>
                </div>
              </div>

              <label className="space-y-1 block">
                <span className="text-xs font-medium text-[#526071] dark:text-[#8B97A6]">
                  Description
                </span>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Briefly describe what this mode helps you generate"
                  className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-xs font-medium text-[#526071] dark:text-[#8B97A6]">
                  AI Prompt Template
                </span>
                <textarea
                  rows={3}
                  value={promptTemplate}
                  onChange={(e) => setPromptTemplate(e.target.value)}
                  placeholder="Instructions telling the assistant how to structure dictated voice notes into fields..."
                  className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm resize-none"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-xs font-medium text-[#526071] dark:text-[#8B97A6]">
                  Auto-Routing Keywords (comma separated)
                </span>
                <input
                  type="text"
                  value={keywordsText}
                  onChange={(e) => setKeywordsText(e.target.value)}
                  placeholder="property, listing, rent, buyer, کرایہ, مکان"
                  className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm"
                />
              </label>

              <div className="space-y-3 pt-2 border-t border-[#ECEFF3] dark:border-[#202731]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#111827] dark:text-[#F0F3F6]">
                    Data Schema Fields
                  </span>
                  <button
                    type="button"
                    onClick={addFieldRow}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] dark:text-[#5EEAD4] hover:underline cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Field</span>
                  </button>
                </div>

                {fields.map((f, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={f.label}
                      onChange={(e) => updateField(idx, { label: e.target.value })}
                      placeholder="Field label"
                      className="flex-1 rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-1.5 text-sm"
                    />
                    <select
                      value={f.type}
                      onChange={(e) => updateField(idx, { type: e.target.value as ModuleFieldType })}
                      className="rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-2.5 py-1.5 text-xs"
                    >
                      <option value="text">Text</option>
                      <option value="textarea">Long Text</option>
                      <option value="date">Date</option>
                      <option value="number">Number</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => setFields((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="Remove field"
                      className="p-1.5 text-[#64748B] hover:text-[#B91C1C] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              {error && <p className="text-xs text-[#B91C1C]">{error}</p>}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setBuilderOpen(false)}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white cursor-pointer"
                >
                  Save &amp; Activate Mode
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
