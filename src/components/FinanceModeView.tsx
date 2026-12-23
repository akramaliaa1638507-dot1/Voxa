import { useMemo, useState } from 'react';
import { CheckSquare, Plus, Square, Trash2 } from 'lucide-react';
import { VoiceComposer } from './VoiceComposer.tsx';
import { OutputActionBar } from './OutputActionBar.tsx';
import { aiParseFinance } from '../lib/aiClient.ts';
import { speakTextWithGemini } from '../lib/audio.ts';
import { formatFinanceSummaryText, formatGroceryListText } from '../lib/shareUtils.ts';
import { financeModule } from '../modules/builtin/financeModule.ts';
import type {
  FinanceEntryRecord,
  GroceryItemRecord,
  LanguageOption,
  UserSettings,
} from '../types.ts';

interface FinanceModeViewProps {
  entries: FinanceEntryRecord[];
  groceries: GroceryItemRecord[];
  settings: UserSettings;
  language: LanguageOption;
  onLanguageChange: (lang: LanguageOption) => void;
  onCreateEntry: (
    payload: Omit<FinanceEntryRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ) => Promise<FinanceEntryRecord>;
  onDeleteEntry: (id: string) => Promise<void>;
  onCreateGrocery: (
    payload: Omit<GroceryItemRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ) => Promise<GroceryItemRecord>;
  onUpdateGrocery: (id: string, patch: Partial<GroceryItemRecord>) => Promise<void>;
  onDeleteGrocery: (id: string) => Promise<void>;
}

export function FinanceModeView({
  entries,
  groceries,
  settings,
  language,
  onLanguageChange,
  onCreateEntry,
  onDeleteEntry,
  onCreateGrocery,
  onUpdateGrocery,
  onDeleteGrocery,
}: FinanceModeViewProps) {
  const [tab, setTab] = useState<'ledger' | 'groceries'>('ledger');
  const [isParsing, setIsParsing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Quick manual forms
  const [entryType, setEntryType] = useState<'expense' | 'income'>('expense');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('Groceries');
  const [groceryName, setGroceryName] = useState('');
  const [groceryQty, setGroceryQty] = useState('');

  const currency = settings.defaultCurrency || 'PKR';
  const currentMonth = new Date().toISOString().slice(0, 7);
  const monthLabel = new Date().toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

  const monthEntries = useMemo(
    () => entries.filter((e) => (e.date || e.createdAt || '').slice(0, 7) === currentMonth),
    [entries, currentMonth],
  );

  const totals = useMemo(() => {
    const income = monthEntries
      .filter((e) => e.type === 'income')
      .reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const expense = monthEntries
      .filter((e) => e.type === 'expense')
      .reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const budget = Number(settings.monthlyBudget) || 0;
    const budgetUsedPct = budget > 0 ? Math.min(100, Math.round((expense / budget) * 100)) : 0;

    const byCategory = new Map<string, number>();
    for (const e of monthEntries) {
      if (e.type !== 'expense') continue;
      const key = e.category || 'General';
      byCategory.set(key, (byCategory.get(key) || 0) + (Number(e.amount) || 0));
    }
    const categories = Array.from(byCategory.entries()).sort((a, b) => b[1] - a[1]);

    return { income, expense, net: income - expense, budget, budgetUsedPct, categories };
  }, [monthEntries, settings.monthlyBudget]);

  const handleVoiceParse = async (dictation: string) => {
    setIsParsing(true);
    setFeedback(null);
    try {
      const { result } = await aiParseFinance(dictation, language, currency);
      let addedEntries = 0;
      let addedGroceries = 0;

      for (const e of result.entries || []) {
        if (!e.title?.trim() || !(Number(e.amount) > 0)) continue;
        await onCreateEntry({
          type: e.type === 'income' ? 'income' : 'expense',
          title: e.title.trim(),
          amount: Number(e.amount),
          currency: e.currency || currency,
          category: e.category || 'General',
          date: e.date || new Date().toISOString().slice(0, 10),
          notes: e.notes || '',
          language: result.detectedLanguage || 'en',
        });
        addedEntries += 1;
      }

      for (const g of result.groceryItems || []) {
        if (!g.name?.trim()) continue;
        await onCreateGrocery({
          name: g.name.trim(),
          quantity: g.quantity || '',
          estimatedPrice: Number(g.estimatedPrice) || 0,
          currency: g.currency || currency,
          checked: false,
          language: result.detectedLanguage || 'en',
        });
        addedGroceries += 1;
      }

      if (addedGroceries > 0 && addedEntries === 0) setTab('groceries');
      if (addedEntries > 0) setTab('ledger');

      const summary = result.assistantReply || `Added ${addedEntries} entry(s) and ${addedGroceries} grocery item(s).`;
      setFeedback({ type: 'ok', text: summary });
      if (settings.handsFreeMode) {
        void speakTextWithGemini(summary, result.detectedLanguage || 'en', settings.preferredVoice).catch(
          () => {},
        );
      }
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Finance parse failed.' });
      throw err;
    } finally {
      setIsParsing(false);
    }
  };

  const handleAddEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(amount);
    if (!title.trim() || !(numeric > 0)) return;
    await onCreateEntry({
      type: entryType,
      title: title.trim(),
      amount: numeric,
      currency,
      category: category.trim() || 'General',
      date: new Date().toISOString().slice(0, 10),
      notes: '',
      language: language === 'auto' ? 'en' : language,
    });
    setTitle('');
    setAmount('');
  };

  const handleAddGrocery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groceryName.trim()) return;
    await onCreateGrocery({
      name: groceryName.trim(),
      quantity: groceryQty.trim(),
      estimatedPrice: 0,
      currency,
      checked: false,
      language: language === 'auto' ? 'en' : language,
    });
    setGroceryName('');
    setGroceryQty('');
  };

  const shareText =
    tab === 'groceries'
      ? formatGroceryListText(groceries, currency)
      : formatFinanceSummaryText({
          entries: monthEntries,
          groceries,
          currency,
          monthLabel,
          monthlyBudget: totals.budget,
        });

  return (
    <div className="space-y-8">
      <section className="no-print space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#111827] dark:text-[#F0F3F6]">
              Home &amp; Personal Finance
            </h1>
            <p className="text-sm text-[#526071] dark:text-[#8B97A6] mt-1">
              Track expenses &amp; income by voice, monitor your monthly budget, and manage your checkable grocery shopping list.
            </p>
          </div>
          <OutputActionBar
            shareText={shareText}
            printLabel="Print"
            pdfLabel="Download PDF"
            compact
          />
        </div>

        <VoiceComposer
          compact
          placeholder='Speak or type e.g. "Spent 1500 on groceries" or "Add 2 kg flour and milk to shopping list"'
          submitLabel="Log Entry"
          language={language}
          onLanguageChange={onLanguageChange}
          onSubmit={handleVoiceParse}
          isBusy={isParsing}
          examples={financeModule.examplePrompts}
        />

        {feedback && (
          <div
            className={`rounded-lg px-4 py-2.5 text-xs border ${
              feedback.type === 'ok'
                ? 'border-[#CCFBF1] dark:border-[#134E4A] bg-[#F0FDFA] dark:bg-[#0D2624] text-[#0F766E] dark:text-[#5EEAD4]'
                : 'border-[#FECACA] dark:border-[#7F1D1D] bg-[#FEF2F2] dark:bg-[#2A1515] text-[#B91C1C] dark:text-[#FCA5A5]'
            }`}
            role="status"
          >
            {feedback.text}
          </div>
        )}
      </section>

      {/* Printable Summary Sheet */}
      <section className="print-only-root space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 border-y border-[#E2E6EC] dark:border-[#242C37] divide-y lg:divide-y-0 lg:divide-x divide-[#E2E6EC] dark:divide-[#242C37]">
          <div className="py-4 px-4">
            <p className="text-xs text-[#64748B]">Income ({monthLabel})</p>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums text-[#0F766E] dark:text-[#5EEAD4]">
              {currency} {totals.income.toLocaleString()}
            </p>
          </div>
          <div className="py-4 px-4">
            <p className="text-xs text-[#64748B]">Expenses ({monthLabel})</p>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums text-[#B91C1C] dark:text-[#FCA5A5]">
              {currency} {totals.expense.toLocaleString()}
            </p>
          </div>
          <div className="py-4 px-4">
            <p className="text-xs text-[#64748B]">Net Balance</p>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums text-[#111827] dark:text-[#F0F3F6]">
              {currency} {totals.net.toLocaleString()}
            </p>
          </div>
          <div className="py-4 px-4">
            <p className="text-xs text-[#64748B]">Monthly Budget Used</p>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums text-[#111827] dark:text-[#F0F3F6]">
              {totals.budget > 0 ? `${totals.budgetUsedPct}%` : '—'}
            </p>
            {totals.budget > 0 && (
              <div className="mt-2 h-1.5 rounded-full bg-[#E2E6EC] dark:bg-[#242C37] overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    totals.budgetUsedPct >= 90 ? 'bg-[#B91C1C]' : 'bg-[#0F766E]'
                  }`}
                  style={{ width: `${totals.budgetUsedPct}%` }}
                />
              </div>
            )}
          </div>
        </div>

        {/* Tabs */}
        <div className="no-print flex items-center gap-2 border-b border-[#E2E6EC] dark:border-[#242C37]">
          <button
            type="button"
            onClick={() => setTab('ledger')}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
              tab === 'ledger'
                ? 'border-[#0F766E] text-[#0F766E] dark:text-[#5EEAD4]'
                : 'border-transparent text-[#64748B]'
            }`}
          >
            Income &amp; Expenses ({monthEntries.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('groceries')}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
              tab === 'groceries'
                ? 'border-[#0F766E] text-[#0F766E] dark:text-[#5EEAD4]'
                : 'border-transparent text-[#64748B]'
            }`}
          >
            Grocery Shopping List ({groceries.filter((g) => !g.checked).length} pending)
          </button>
        </div>

        {tab === 'ledger' ? (
          <div className="grid lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-8 space-y-4">
              <form
                onSubmit={(e) => void handleAddEntry(e)}
                className="no-print rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] p-4 grid sm:grid-cols-12 gap-2.5 items-center"
              >
                <select
                  value={entryType}
                  onChange={(e) => setEntryType(e.target.value as 'expense' | 'income')}
                  className="sm:col-span-2 rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-2.5 py-2 text-xs"
                >
                  <option value="expense">Expense</option>
                  <option value="income">Income</option>
                </select>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Description"
                  className="sm:col-span-4 rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm"
                />
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Amount"
                  className="sm:col-span-2 rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-2.5 py-2 text-sm font-mono"
                />
                <input
                  type="text"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="Category"
                  className="sm:col-span-2 rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-2.5 py-2 text-xs"
                />
                <button
                  type="submit"
                  className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-medium rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </form>

              <div className="rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] divide-y divide-[#ECEFF3] dark:divide-[#202731]">
                {entries.length === 0 ? (
                  <p className="p-8 text-center text-xs text-[#64748B]">
                    No entries logged yet. Say &ldquo;Spent 1500 on groceries&rdquo; or add one above.
                  </p>
                ) : (
                  entries.map((entry) => (
                    <div key={entry.id} className="p-4 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#111827] dark:text-[#F0F3F6] truncate">
                          {entry.title}
                        </p>
                        <p className="text-xs text-[#64748B] mt-0.5">
                          {entry.category} · {entry.date}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span
                          className={`font-mono tabular-nums text-sm font-semibold ${
                            entry.type === 'income'
                              ? 'text-[#0F766E] dark:text-[#5EEAD4]'
                              : 'text-[#B91C1C] dark:text-[#FCA5A5]'
                          }`}
                        >
                          {entry.type === 'income' ? '+' : '-'} {entry.currency}{' '}
                          {entry.amount.toLocaleString()}
                        </span>
                        <button
                          type="button"
                          onClick={() => void onDeleteEntry(entry.id)}
                          aria-label={`Delete ${entry.title}`}
                          className="no-print text-[#64748B] hover:text-[#B91C1C] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="lg:col-span-4 rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F0F3F6]">
                Spending by Category
              </h2>
              {totals.categories.length === 0 ? (
                <p className="text-xs text-[#64748B]">Expenses will group automatically by category.</p>
              ) : (
                <div className="space-y-2.5">
                  {totals.categories.map(([cat, sum]) => {
                    const pct = totals.expense > 0 ? Math.round((sum / totals.expense) * 100) : 0;
                    return (
                      <div key={cat} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-[#111827] dark:text-[#F0F3F6]">{cat}</span>
                          <span className="font-mono tabular-nums text-[#64748B]">
                            {currency} {sum.toLocaleString()} ({pct}%)
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[#ECEFF3] dark:bg-[#242C37] overflow-hidden">
                          <div className="h-full bg-[#0F766E] rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <form
              onSubmit={(e) => void handleAddGrocery(e)}
              className="no-print rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] p-4 grid sm:grid-cols-12 gap-2.5"
            >
              <input
                type="text"
                value={groceryName}
                onChange={(e) => setGroceryName(e.target.value)}
                placeholder="Item to buy (e.g. Cooking Oil)"
                className="sm:col-span-7 rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={groceryQty}
                onChange={(e) => setGroceryQty(e.target.value)}
                placeholder="Qty (e.g. 2 liters)"
                className="sm:col-span-3 rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-medium rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </form>

            <div className="rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] divide-y divide-[#ECEFF3] dark:divide-[#202731]">
              {groceries.length === 0 ? (
                <p className="p-8 text-center text-xs text-[#64748B]">
                  Your grocery list is empty. Speak items above or add them manually.
                </p>
              ) : (
                groceries.map((item) => (
                  <div key={item.id} className="p-3.5 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => void onUpdateGrocery(item.id, { checked: !item.checked })}
                      className="flex items-center gap-3 text-left flex-1 cursor-pointer"
                    >
                      {item.checked ? (
                        <CheckSquare className="w-4 h-4 text-[#0F766E] shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 text-[#64748B] shrink-0" />
                      )}
                      <span
                        className={`text-sm ${
                          item.checked
                            ? 'line-through text-[#94A3B8]'
                            : 'text-[#111827] dark:text-[#F0F3F6]'
                        }`}
                      >
                        {item.name}
                        {item.quantity ? (
                          <span className="text-xs text-[#64748B] ml-2">({item.quantity})</span>
                        ) : null}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteGrocery(item.id)}
                      aria-label={`Remove ${item.name}`}
                      className="no-print text-[#64748B] hover:text-[#B91C1C] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
