import { useEffect, useMemo, useState } from 'react';
import { FilePlus2, Plus, Save, Search, Trash2, Volume2, VolumeX } from 'lucide-react';
import { VoiceComposer } from './VoiceComposer.tsx';
import { OutputActionBar } from './OutputActionBar.tsx';
import { aiParsePosBill } from '../lib/aiClient.ts';
import { speakTextWithGemini, stopActiveAudio } from '../lib/audio.ts';
import { detectTextDirection, getScriptFontClass } from '../lib/languages.ts';
import { formatPosReceiptText } from '../lib/shareUtils.ts';
import { shopkeeperModule } from '../modules/builtin/shopkeeperModule.ts';
import {
  formatRelativeTime,
  type LanguageOption,
  type PosBillRecord,
  type PosLineItem,
  type UserSettings,
} from '../types.ts';

interface ShopkeeperModeViewProps {
  bills: PosBillRecord[];
  settings: UserSettings;
  language: LanguageOption;
  selectedId?: string | null;
  onLanguageChange: (lang: LanguageOption) => void;
  onSaveBill: (
    payload: Omit<PosBillRecord, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  ) => Promise<PosBillRecord>;
  onDeleteBill: (id: string) => Promise<void>;
  onOpenSettings: () => void;
}

function makeBillNumber(): string {
  const now = new Date();
  const y = now.getFullYear().toString().slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(100 + Math.random() * 900);
  return `INV-${y}${m}${d}-${rand}`;
}

interface DraftState {
  id?: string;
  billNumber: string;
  customerName: string;
  customerPhone: string;
  currency: string;
  items: PosLineItem[];
  discount: number;
  taxPercent: number;
  cashReceived: number;
  paymentMethod: 'cash' | 'card' | 'transfer' | 'credit';
  notes: string;
  rawDictation: string;
  language: string;
}

function emptyDraft(currency: string): DraftState {
  return {
    billNumber: makeBillNumber(),
    customerName: '',
    customerPhone: '',
    currency: currency || 'PKR',
    items: [{ name: '', quantity: 1, unit: 'pcs', unitPrice: 0, lineTotal: 0 }],
    discount: 0,
    taxPercent: 0,
    cashReceived: 0,
    paymentMethod: 'cash',
    notes: '',
    rawDictation: '',
    language: 'en',
  };
}

function computeTotals(draft: DraftState) {
  const items = draft.items.map((item) => ({
    ...item,
    quantity: Number.isFinite(item.quantity) ? Math.max(0, item.quantity) : 0,
    unitPrice: Number.isFinite(item.unitPrice) ? Math.max(0, item.unitPrice) : 0,
    lineTotal:
      (Number.isFinite(item.quantity) ? Math.max(0, item.quantity) : 0) *
      (Number.isFinite(item.unitPrice) ? Math.max(0, item.unitPrice) : 0),
  }));
  const subtotal = items.reduce((s, i) => s + i.lineTotal, 0);
  const discount = Math.max(0, Number(draft.discount) || 0);
  const afterDiscount = Math.max(0, subtotal - discount);
  const taxPercent = Math.max(0, Number(draft.taxPercent) || 0);
  const taxAmount = (afterDiscount * taxPercent) / 100;
  const total = afterDiscount + taxAmount;
  const cashReceived = Math.max(0, Number(draft.cashReceived) || 0);
  const changeDue = cashReceived > total ? cashReceived - total : 0;
  return { items, subtotal, discount, taxPercent, taxAmount, total, cashReceived, changeDue };
}

export function ShopkeeperModeView({
  bills,
  settings,
  language,
  selectedId,
  onLanguageChange,
  onSaveBill,
  onDeleteBill,
  onOpenSettings,
}: ShopkeeperModeViewProps) {
  const [draft, setDraft] = useState<DraftState>(() => emptyDraft(settings.defaultCurrency));
  const [receiptStyle, setReceiptStyle] = useState<'thermal' | 'a4'>('thermal');
  const [searchQuery, setSearchQuery] = useState('');
  const [isParsing, setIsParsing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!selectedId) return;
    const found = bills.find((b) => b.id === selectedId);
    if (found) {
      setDraft({
        id: found.id,
        billNumber: found.billNumber,
        customerName: found.customerName,
        customerPhone: found.customerPhone,
        currency: found.currency,
        items: found.items.length
          ? found.items
          : [{ name: '', quantity: 1, unit: 'pcs', unitPrice: 0, lineTotal: 0 }],
        discount: found.discount,
        taxPercent: found.taxPercent,
        cashReceived: found.cashReceived,
        paymentMethod: found.paymentMethod,
        notes: found.notes,
        rawDictation: found.rawDictation,
        language: found.language,
      });
    }
  }, [selectedId, bills]);

  const totals = useMemo(() => computeTotals(draft), [draft]);

  const previewRecord: PosBillRecord = useMemo(
    () => ({
      id: draft.id || 'preview',
      billNumber: draft.billNumber,
      customerName: draft.customerName,
      customerPhone: draft.customerPhone,
      currency: draft.currency,
      items: totals.items,
      subtotal: totals.subtotal,
      discount: totals.discount,
      taxPercent: totals.taxPercent,
      total: totals.total,
      cashReceived: totals.cashReceived,
      changeDue: totals.changeDue,
      paymentMethod: draft.paymentMethod,
      notes: draft.notes,
      rawDictation: draft.rawDictation,
      language: draft.language,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }),
    [draft, totals],
  );

  const shareText = useMemo(
    () => formatPosReceiptText(previewRecord, settings),
    [previewRecord, settings],
  );

  const todayStats = useMemo(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const todayBills = bills.filter((b) => (b.createdAt || '').slice(0, 10) === todayStr);
    const totalSales = todayBills.reduce((s, b) => s + (b.total || 0), 0);
    const allItems = todayBills.reduce((s, b) => s + b.items.reduce((q, i) => q + i.quantity, 0), 0);
    return { count: todayBills.length, totalSales, allItems };
  }, [bills]);

  const handleVoiceBill = async (dictation: string) => {
    setIsParsing(true);
    setFeedback(null);
    try {
      const { bill } = await aiParsePosBill(dictation, language, settings.defaultCurrency || 'PKR');
      const items: PosLineItem[] = (bill.items || []).map((i) => {
        const qty = Number(i.quantity) || 1;
        const unitPrice = Number(i.unitPrice) || 0;
        return {
          name: i.name,
          quantity: qty,
          unit: i.unit || 'pcs',
          unitPrice,
          lineTotal: qty * unitPrice,
        };
      });

      const nextDraft: DraftState = {
        billNumber: makeBillNumber(),
        customerName: bill.customerName || '',
        customerPhone: bill.customerPhone || '',
        currency: bill.currency || settings.defaultCurrency || 'PKR',
        items: items.length
          ? items
          : [{ name: '', quantity: 1, unit: 'pcs', unitPrice: 0, lineTotal: 0 }],
        discount: Number(bill.discount) || 0,
        taxPercent: Number(bill.taxPercent) || 0,
        cashReceived: Number(bill.cashReceived) || 0,
        paymentMethod: bill.paymentMethod || 'cash',
        notes: bill.notes || '',
        rawDictation: dictation,
        language: bill.detectedLanguage || 'en',
      };
      setDraft(nextDraft);

      const calc = computeTotals(nextDraft);
      if (settings.handsFreeMode && items.length > 0) {
        const saved = await onSaveBill({
          billNumber: nextDraft.billNumber,
          customerName: nextDraft.customerName,
          customerPhone: nextDraft.customerPhone,
          currency: nextDraft.currency,
          items: calc.items.filter((i) => i.name.trim()),
          subtotal: calc.subtotal,
          discount: calc.discount,
          taxPercent: calc.taxPercent,
          total: calc.total,
          cashReceived: calc.cashReceived,
          changeDue: calc.changeDue,
          paymentMethod: nextDraft.paymentMethod,
          notes: nextDraft.notes,
          rawDictation: dictation,
          language: nextDraft.language,
        });
        setDraft((p) => ({ ...p, id: saved.id }));
        const spoken = `Bill saved. Total is ${calc.total.toFixed(0)} ${nextDraft.currency}${
          calc.changeDue > 0 ? `. Change due ${calc.changeDue.toFixed(0)} ${nextDraft.currency}` : ''
        }.`;
        void speakTextWithGemini(spoken, nextDraft.language, settings.preferredVoice).catch(() => {});
        setFeedback({
          type: 'ok',
          text: `Hands-free saved ${saved.billNumber} · Total ${nextDraft.currency} ${calc.total.toFixed(0)}.`,
        });
      } else {
        setFeedback({
          type: 'ok',
          text: `Parsed ${items.length} item(s) · Total ${nextDraft.currency} ${calc.total.toFixed(0)}. Review, save, print or share on WhatsApp.`,
        });
      }
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Billing parse failed.' });
      throw err;
    } finally {
      setIsParsing(false);
    }
  };

  const handleSave = async (): Promise<PosBillRecord | null> => {
    const validItems = totals.items.filter((i) => i.name.trim());
    if (validItems.length === 0) {
      setFeedback({ type: 'err', text: 'Add at least one item before saving the bill.' });
      return null;
    }
    setIsSaving(true);
    setFeedback(null);
    try {
      const saved = await onSaveBill({
        id: draft.id,
        billNumber: draft.billNumber,
        customerName: draft.customerName.trim(),
        customerPhone: draft.customerPhone.trim(),
        currency: draft.currency || 'PKR',
        items: validItems,
        subtotal: totals.subtotal,
        discount: totals.discount,
        taxPercent: totals.taxPercent,
        total: totals.total,
        cashReceived: totals.cashReceived,
        changeDue: totals.changeDue,
        paymentMethod: draft.paymentMethod,
        notes: draft.notes,
        rawDictation: draft.rawDictation,
        language: draft.language,
      });
      setDraft((p) => ({ ...p, id: saved.id, billNumber: saved.billNumber }));
      setFeedback({ type: 'ok', text: `Saved ${saved.billNumber} to daily sales.` });
      return saved;
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Save failed.' });
      return null;
    } finally {
      setIsSaving(false);
    }
  };

  const handlePrint = async () => {
    if (!draft.id && totals.items.some((i) => i.name.trim())) {
      await handleSave();
    }
    window.print();
  };

  const handleSpeakBill = async () => {
    if (isSpeaking) {
      stopActiveAudio();
      setIsSpeaking(false);
      return;
    }
    const text = `Bill total is ${totals.total.toFixed(0)} ${draft.currency}. ${
      totals.changeDue > 0 ? `Change due is ${totals.changeDue.toFixed(0)} ${draft.currency}.` : ''
    }`;
    setIsSpeaking(true);
    try {
      await speakTextWithGemini(text, draft.language, settings.preferredVoice);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Audio failed.' });
    } finally {
      setIsSpeaking(false);
    }
  };

  const updateItem = (idx: number, patch: Partial<PosLineItem>) => {
    setDraft((prev) => ({
      ...prev,
      items: prev.items.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    }));
  };

  const addItemRow = () => {
    setDraft((prev) => ({
      ...prev,
      items: [...prev.items, { name: '', quantity: 1, unit: 'pcs', unitPrice: 0, lineTotal: 0 }],
    }));
  };

  const filteredBills = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return bills;
    return bills.filter(
      (b) =>
        b.billNumber.toLowerCase().includes(q) ||
        b.customerName.toLowerCase().includes(q) ||
        b.items.some((i) => i.name.toLowerCase().includes(q)),
    );
  }, [bills, searchQuery]);

  return (
    <div className="space-y-8">
      <section className="no-print space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#111827] dark:text-[#F0F3F6]">
              Shopkeeper &amp; POS Billing
            </h1>
            <p className="text-sm text-[#526071] dark:text-[#8B97A6] mt-1">
              Speak items, quantities, and prices in any language for instant totals, change due, Thermal Receipt, PDF, and WhatsApp share.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenSettings}
              className="px-3 py-2 text-xs font-medium rounded-lg border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] cursor-pointer whitespace-nowrap"
            >
              Shop Info
            </button>
            <button
              type="button"
              onClick={() => {
                setDraft(emptyDraft(settings.defaultCurrency));
                setFeedback(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] cursor-pointer whitespace-nowrap"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>New Bill</span>
            </button>
          </div>
        </div>

        <VoiceComposer
          compact
          placeholder='Speak or type e.g. "1 Olpers milk small pack 90 rupees, 2 bread 240 rupees. Paid 500 cash."'
          submitLabel="Generate Bill"
          language={language}
          onLanguageChange={onLanguageChange}
          onSubmit={handleVoiceBill}
          isBusy={isParsing}
          examples={shopkeeperModule.examplePrompts}
        />

        <div className="grid grid-cols-3 border-y border-[#E2E6EC] dark:border-[#242C37] divide-x divide-[#E2E6EC] dark:divide-[#242C37]">
          <div className="py-3 px-4">
            <p className="text-xs text-[#64748B] dark:text-[#8B97A6]">Today’s Sales</p>
            <p className="text-lg font-bold font-mono tabular-nums text-[#111827] dark:text-[#F0F3F6]">
              {settings.defaultCurrency} {todayStats.totalSales.toLocaleString()}
            </p>
          </div>
          <div className="py-3 px-4">
            <p className="text-xs text-[#64748B] dark:text-[#8B97A6]">Bills Today</p>
            <p className="text-lg font-bold font-mono tabular-nums text-[#111827] dark:text-[#F0F3F6]">
              {todayStats.count}
            </p>
          </div>
          <div className="py-3 px-4">
            <p className="text-xs text-[#64748B] dark:text-[#8B97A6]">Items Sold</p>
            <p className="text-lg font-bold font-mono tabular-nums text-[#111827] dark:text-[#F0F3F6]">
              {todayStats.allItems}
            </p>
          </div>
        </div>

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

      {/* Builder + Live Receipt */}
      <section className="grid xl:grid-cols-12 gap-8 items-start">
        <div className="no-print xl:col-span-7 rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#ECEFF3] dark:border-[#202731]">
            <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F0F3F6]">
              Invoice Builder · <span className="font-mono text-[#64748B]">{draft.billNumber}</span>
            </h2>
            <select
              aria-label="Currency"
              value={draft.currency}
              onChange={(e) => setDraft((p) => ({ ...p, currency: e.target.value }))}
              className="px-2.5 py-1 text-xs rounded-md border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117]"
            >
              {['PKR', 'INR', 'USD', 'AED', 'SAR', 'GBP', 'EUR'].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <label className="space-y-1 block">
              <span className="text-xs text-[#64748B]">Customer Name</span>
              <input
                type="text"
                value={draft.customerName}
                onChange={(e) => setDraft((p) => ({ ...p, customerName: e.target.value }))}
                placeholder="Walk-in Customer"
                className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-xs text-[#64748B]">WhatsApp / Phone (optional)</span>
              <input
                type="text"
                value={draft.customerPhone}
                onChange={(e) => setDraft((p) => ({ ...p, customerPhone: e.target.value }))}
                placeholder="e.g. 923001234567"
                className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-3 py-2 text-sm font-mono"
              />
            </label>
          </div>

          {/* Items table */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#111827] dark:text-[#F0F3F6]">
                Items
              </span>
              <button
                type="button"
                onClick={addItemRow}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] dark:text-[#5EEAD4] hover:underline cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Item</span>
              </button>
            </div>

            <div className="space-y-2">
              {draft.items.map((item, idx) => {
                const lineDir = detectTextDirection(item.name, draft.language);
                const lineFont = getScriptFontClass(item.name, draft.language);
                return (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      dir={lineDir}
                      value={item.name}
                      onChange={(e) => updateItem(idx, { name: e.target.value })}
                      placeholder="Item name"
                      className={`col-span-5 rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-2.5 py-1.5 text-sm ${lineFont}`}
                    />
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={item.quantity}
                      onChange={(e) => updateItem(idx, { quantity: Number(e.target.value) })}
                      aria-label="Quantity"
                      className="col-span-2 rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-2 py-1.5 text-sm font-mono tabular-nums"
                    />
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={item.unitPrice}
                      onChange={(e) => updateItem(idx, { unitPrice: Number(e.target.value) })}
                      aria-label="Unit Price"
                      className="col-span-2 rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-2 py-1.5 text-sm font-mono tabular-nums"
                    />
                    <span className="col-span-2 text-right text-xs font-mono tabular-nums text-[#111827] dark:text-[#F0F3F6]">
                      {(totals.items[idx]?.lineTotal ?? 0).toFixed(0)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((p) => ({
                          ...p,
                          items:
                            p.items.length > 1 ? p.items.filter((_, i) => i !== idx) : p.items,
                        }))
                      }
                      aria-label="Remove item"
                      className="col-span-1 flex justify-end text-[#64748B] hover:text-[#B91C1C] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Totals & Payment */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-[#ECEFF3] dark:border-[#202731]">
            <label className="space-y-1 block">
              <span className="text-xs text-[#64748B]">Discount</span>
              <input
                type="number"
                min="0"
                step="any"
                value={draft.discount}
                onChange={(e) => setDraft((p) => ({ ...p, discount: Number(e.target.value) }))}
                className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-2.5 py-1.5 text-sm font-mono tabular-nums"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-xs text-[#64748B]">Tax %</span>
              <input
                type="number"
                min="0"
                step="any"
                value={draft.taxPercent}
                onChange={(e) => setDraft((p) => ({ ...p, taxPercent: Number(e.target.value) }))}
                className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-2.5 py-1.5 text-sm font-mono tabular-nums"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-xs text-[#64748B]">Cash Received</span>
              <input
                type="number"
                min="0"
                step="any"
                value={draft.cashReceived}
                onChange={(e) => setDraft((p) => ({ ...p, cashReceived: Number(e.target.value) }))}
                className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-2.5 py-1.5 text-sm font-mono tabular-nums"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-xs text-[#64748B]">Method</span>
              <select
                value={draft.paymentMethod}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    paymentMethod: e.target.value as DraftState['paymentMethod'],
                  }))
                }
                className="w-full rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-[#F7F8FA] dark:bg-[#0D1117] px-2 py-1.5 text-sm capitalize"
              >
                <option value="cash">Cash</option>
                <option value="card">Card</option>
                <option value="transfer">Transfer</option>
                <option value="credit">Credit</option>
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#ECEFF3] dark:border-[#202731]">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white cursor-pointer disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              <span>{draft.id ? 'Update Bill' : 'Save Sale'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSpeakBill()}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#526071] dark:text-[#8B97A6] hover:text-[#0F766E] cursor-pointer"
            >
              {isSpeaking ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              <span>{isSpeaking ? 'Stop Audio' : 'Announce Total'}</span>
            </button>
          </div>

          <div className="pt-2">
            <OutputActionBar
              shareText={shareText}
              whatsappPhone={draft.customerPhone}
              onPrint={handlePrint}
              printLabel={receiptStyle === 'thermal' ? 'Print Receipt' : 'Print Invoice'}
              pdfLabel="Download PDF"
            />
          </div>
        </div>

        {/* Receipt / Invoice Preview */}
        <div className="xl:col-span-5 space-y-3">
          <div className="no-print flex items-center justify-between">
            <span className="text-xs font-medium text-[#526071] dark:text-[#8B97A6]">
              Live {receiptStyle === 'thermal' ? '80mm Thermal Receipt' : 'A4 Invoice'}
            </span>
            <div className="flex items-center gap-1 rounded-lg border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setReceiptStyle('thermal')}
                className={`px-2.5 py-1 rounded-md cursor-pointer ${
                  receiptStyle === 'thermal'
                    ? 'bg-[#0F766E] text-white'
                    : 'text-[#64748B] hover:text-[#111827]'
                }`}
              >
                Thermal
              </button>
              <button
                type="button"
                onClick={() => setReceiptStyle('a4')}
                className={`px-2.5 py-1 rounded-md cursor-pointer ${
                  receiptStyle === 'a4'
                    ? 'bg-[#0F766E] text-white'
                    : 'text-[#64748B] hover:text-[#111827]'
                }`}
              >
                A4 Invoice
              </button>
            </div>
          </div>

          <div
            className={`${
              receiptStyle === 'thermal'
                ? 'print-thermal-sheet max-w-[340px] mx-auto font-mono text-xs p-5'
                : 'print-only-root text-sm p-8'
            } rounded-xl border border-[#D8DEE6] bg-white text-[#111827] space-y-4`}
          >
            <div className="text-center border-b border-dashed border-[#94A3B8] pb-3 space-y-0.5">
              <h3 className="text-base font-bold text-[#111827]">
                {settings.shopName || 'Voxa Mart'}
              </h3>
              {settings.shopAddress && <p className="text-[11px] text-[#475569]">{settings.shopAddress}</p>}
              {settings.shopPhone && <p className="text-[11px] text-[#475569]">Tel: {settings.shopPhone}</p>}
            </div>

            <div className="flex items-start justify-between text-[11px] text-[#334155]">
              <div>
                <p>Bill: {draft.billNumber}</p>
                {draft.customerName && <p>Customer: {draft.customerName}</p>}
              </div>
              <div className="text-right">
                <p>{new Date().toLocaleDateString()}</p>
                <p>{new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
              </div>
            </div>

            <div className="border-y border-dashed border-[#94A3B8] py-2 space-y-1.5">
              <div className="flex justify-between font-semibold text-[11px] text-[#475569]">
                <span>Item</span>
                <span>Amount</span>
              </div>
              {totals.items.filter((i) => i.name.trim()).length === 0 ? (
                <p className="text-[11px] italic text-[#64748B] py-2 text-center">
                  Dictate or add items to build the receipt
                </p>
              ) : (
                totals.items
                  .filter((i) => i.name.trim())
                  .map((i, idx) => (
                    <div key={idx} className="flex justify-between gap-2 text-[11px]">
                      <span className="min-w-0 break-words">
                        {i.quantity} {i.unit} × {i.name}{' '}
                        <span className="text-[#64748B]">(@{i.unitPrice.toFixed(0)})</span>
                      </span>
                      <span className="tabular-nums shrink-0">{i.lineTotal.toFixed(0)}</span>
                    </div>
                  ))
              )}
            </div>

            <div className="space-y-1 text-[11px] tabular-nums">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>
                  {draft.currency} {totals.subtotal.toFixed(2)}
                </span>
              </div>
              {totals.discount > 0 && (
                <div className="flex justify-between text-[#475569]">
                  <span>Discount</span>
                  <span>
                    -{draft.currency} {totals.discount.toFixed(2)}
                  </span>
                </div>
              )}
              {totals.taxPercent > 0 && (
                <div className="flex justify-between text-[#475569]">
                  <span>Tax ({totals.taxPercent}%)</span>
                  <span>
                    {draft.currency} {totals.taxAmount.toFixed(2)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-sm font-bold border-t border-[#CBD5E1] pt-1.5 text-[#0F766E]">
                <span>TOTAL</span>
                <span>
                  {draft.currency} {totals.total.toFixed(2)}
                </span>
              </div>
              {totals.cashReceived > 0 && (
                <div className="flex justify-between pt-1">
                  <span>Paid ({draft.paymentMethod})</span>
                  <span>
                    {draft.currency} {totals.cashReceived.toFixed(2)}
                  </span>
                </div>
              )}
              {totals.changeDue > 0 && (
                <div className="flex justify-between font-semibold text-[#111827]">
                  <span>Change Due</span>
                  <span>
                    {draft.currency} {totals.changeDue.toFixed(2)}
                  </span>
                </div>
              )}
            </div>

            <p className="text-center text-[10px] text-[#64748B] border-t border-dashed border-[#CBD5E1] pt-2">
              Thank you for shopping with us!
            </p>
          </div>
        </div>
      </section>

      {/* Daily Sales History */}
      <section className="no-print space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-[#111827] dark:text-[#F0F3F6]">
            Daily Sales Ledger ({bills.length})
          </h2>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search bills"
              className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] w-48"
            />
          </div>
        </div>

        <div className="rounded-xl border border-[#E2E6EC] dark:border-[#242C37] bg-white dark:bg-[#161B22] divide-y divide-[#ECEFF3] dark:divide-[#202731]">
          {filteredBills.length === 0 ? (
            <p className="p-8 text-center text-xs text-[#64748B]">
              No saved bills yet. Dictate items above to generate your first receipt.
            </p>
          ) : (
            filteredBills.map((bill) => (
              <div
                key={bill.id}
                className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-[#F9FAFB] dark:hover:bg-[#1B222C]"
              >
                <button
                  type="button"
                  onClick={() =>
                    setDraft({
                      id: bill.id,
                      billNumber: bill.billNumber,
                      customerName: bill.customerName,
                      customerPhone: bill.customerPhone,
                      currency: bill.currency,
                      items: bill.items,
                      discount: bill.discount,
                      taxPercent: bill.taxPercent,
                      cashReceived: bill.cashReceived,
                      paymentMethod: bill.paymentMethod,
                      notes: bill.notes,
                      rawDictation: bill.rawDictation,
                      language: bill.language,
                    })
                  }
                  className="text-left min-w-0 flex-1 cursor-pointer"
                >
                  <p className="text-sm font-medium text-[#111827] dark:text-[#F0F3F6] truncate">
                    <span className="font-mono text-xs text-[#0F766E] mr-2">{bill.billNumber}</span>
                    {bill.customerName || 'Walk-in Customer'}
                  </p>
                  <p className="text-xs text-[#64748B] truncate mt-0.5">
                    {bill.items.length} item(s) · {bill.paymentMethod} · {formatRelativeTime(bill.createdAt)}
                  </p>
                </button>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-mono tabular-nums text-sm font-semibold text-[#111827] dark:text-[#F0F3F6]">
                    {bill.currency} {bill.total.toFixed(0)}
                  </span>
                  <button
                    type="button"
                    onClick={() => void onDeleteBill(bill.id)}
                    aria-label={`Delete ${bill.billNumber}`}
                    className="text-[#64748B] hover:text-[#B91C1C] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
