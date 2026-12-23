import type {
  FinanceEntryRecord,
  GroceryItemRecord,
  PosBillRecord,
  PrescriptionRecord,
  PropertyRecord,
  UserSettings,
} from '../types.ts';

export function sanitizePhoneDigits(phone?: string): string {
  if (!phone) return '';
  return phone.replace(/[^\d]/g, '');
}

export function buildWhatsAppUrl(text: string, phone?: string): string {
  const digits = sanitizePhoneDigits(phone);
  const trimmed = text.trim();
  const base = digits ? `https://wa.me/${digits}` : 'https://wa.me/';
  if (!trimmed) return base;
  return `${base}?text=${encodeURIComponent(trimmed.slice(0, 3800))}`;
}

export function buildGoogleSearchUrl(query: string): string {
  return `https://www.google.com/search?q=${encodeURIComponent(query.trim())}`;
}

export function buildYouTubeSearchUrl(query: string): string {
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(query.trim())}`;
}

export function buildMapsNavigationUrl(destination: string): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination.trim())}`;
}

export function buildNewsSearchUrl(topic: string): string {
  const clean = topic.trim();
  if (!clean) return 'https://news.google.com/';
  return `https://news.google.com/search?q=${encodeURIComponent(clean)}`;
}

export function buildTelUrl(phone: string): string {
  const cleaned = phone.replace(/[^\d+]/g, '');
  return `tel:${cleaned}`;
}

export function buildMailtoUrl(to: string, subject: string, body: string): string {
  return `mailto:${encodeURIComponent(to.trim())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/**
 * Validates user-supplied URLs and ensures only http:// or https:// links can be launched.
 */
export function buildSafeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (!parsed.hostname.includes('.') && parsed.hostname !== 'localhost') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function formatPosReceiptText(bill: PosBillRecord, settings: UserSettings): string {
  const header = [
    settings.shopName || 'Voxa Mart',
    settings.shopAddress ? settings.shopAddress : '',
    settings.shopPhone ? `Tel: ${settings.shopPhone}` : '',
    `Bill #: ${bill.billNumber}`,
    `Date: ${new Date(bill.createdAt || Date.now()).toLocaleString()}`,
    bill.customerName ? `Customer: ${bill.customerName}` : '',
    '------------------------',
  ]
    .filter(Boolean)
    .join('\n');

  const lines = bill.items
    .filter((i) => i.name.trim())
    .map(
      (i) =>
        `${i.quantity}${i.unit ? ` ${i.unit}` : 'x'} ${i.name} @ ${bill.currency} ${i.unitPrice.toFixed(0)} = ${bill.currency} ${i.lineTotal.toFixed(0)}`,
    )
    .join('\n');

  const totals = [
    '------------------------',
    `Subtotal: ${bill.currency} ${bill.subtotal.toFixed(2)}`,
    bill.discount > 0 ? `Discount: -${bill.currency} ${bill.discount.toFixed(2)}` : '',
    bill.taxPercent > 0 ? `Tax (${bill.taxPercent}%): ${bill.currency} ${((Math.max(0, bill.subtotal - bill.discount) * bill.taxPercent) / 100).toFixed(2)}` : '',
    `TOTAL: ${bill.currency} ${bill.total.toFixed(2)}`,
    bill.cashReceived > 0 ? `Paid (${bill.paymentMethod}): ${bill.currency} ${bill.cashReceived.toFixed(2)}` : `Payment: ${bill.paymentMethod.toUpperCase()}`,
    bill.changeDue > 0 ? `Change: ${bill.currency} ${bill.changeDue.toFixed(2)}` : '',
    bill.notes ? `Note: ${bill.notes}` : '',
    'Thank you for your business!',
  ]
    .filter(Boolean)
    .join('\n');

  return `${header}\n${lines}\n${totals}`;
}

export function formatPrescriptionText(rx: PrescriptionRecord, settings: UserSettings): string {
  const meds = rx.medications
    .filter((m) => m.name.trim())
    .map((m, idx) => {
      const local = m.instructionsUr ? ` | ${m.instructionsUr}` : '';
      return `${idx + 1}. ${m.name} ${m.dosage} — ${m.frequency} for ${m.duration} (${m.instructionsEn}${local})`;
    })
    .join('\n');

  return [
    `*${settings.clinicName || 'Medical Clinic'}*`,
    `${settings.doctorName || 'Doctor'} (${settings.doctorCredentials || ''})`,
    `Rx #: ${rx.rxNumber} | Patient: ${rx.patientName || '-'} (${rx.patientAge || '-'} / ${rx.patientGender})`,
    rx.diagnosis ? `Diagnosis: ${rx.diagnosis}` : '',
    '',
    'Medications:',
    meds || '—',
    rx.adviceEn ? `\nAdvice: ${rx.adviceEn}` : '',
    rx.adviceUr ? `${rx.adviceUr}` : '',
    rx.followUpDate ? `Follow-up: ${rx.followUpDate}` : '',
    settings.clinicPhone ? `Clinic Phone: ${settings.clinicPhone}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function formatFinanceSummaryText(params: {
  entries: FinanceEntryRecord[];
  groceries: GroceryItemRecord[];
  currency: string;
  monthLabel: string;
  monthlyBudget: number;
}): string {
  const income = params.entries
    .filter((e) => e.type === 'income')
    .reduce((sum, e) => sum + e.amount, 0);
  const expense = params.entries
    .filter((e) => e.type === 'expense')
    .reduce((sum, e) => sum + e.amount, 0);
  const remaining = params.monthlyBudget - expense;

  const recent = params.entries
    .slice(0, 8)
    .map(
      (e) =>
        `${e.type === 'income' ? '+' : '-'} ${e.currency} ${e.amount.toFixed(0)} · ${e.title} (${e.category})`,
    )
    .join('\n');

  const groceryList = params.groceries
    .filter((g) => !g.checked)
    .map((g) => `[ ] ${g.name}${g.quantity ? ` (${g.quantity})` : ''}${g.estimatedPrice ? ` ~${g.currency} ${g.estimatedPrice}` : ''}`)
    .join('\n');

  return [
    `*VoxaOS Finance Summary — ${params.monthLabel}*`,
    `Income: ${params.currency} ${income.toLocaleString()}`,
    `Expenses: ${params.currency} ${expense.toLocaleString()}`,
    `Net Balance: ${params.currency} ${(income - expense).toLocaleString()}`,
    params.monthlyBudget > 0 ? `Budget Remaining: ${params.currency} ${remaining.toLocaleString()}` : '',
    recent ? `\nRecent Entries:\n${recent}` : '',
    groceryList ? `\nShopping List:\n${groceryList}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function formatGroceryListText(items: GroceryItemRecord[], currency: string): string {
  const active = items.filter((g) => !g.checked);
  const est = active.reduce((s, i) => s + (i.estimatedPrice || 0), 0);
  const lines = active.map(
    (g, idx) =>
      `${idx + 1}. ${g.name}${g.quantity ? ` — ${g.quantity}` : ''}${g.estimatedPrice > 0 ? ` (~${g.currency || currency} ${g.estimatedPrice})` : ''}`,
  );
  return [
    '*Grocery Shopping List*',
    ...lines,
    est > 0 ? `\nEstimated Total: ${currency} ${est.toFixed(0)}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function formatPropertyCardText(prop: PropertyRecord, settings: UserSettings): string {
  if (prop.recordKind !== 'listing' && prop.agreementBody.trim()) {
    return [
      `*${prop.title}*`,
      `${prop.recordKind === 'rent_agreement' ? 'Rent Agreement Draft' : 'Sale Agreement Draft'}`,
      `Location: ${prop.location || '-'} | Amount: ${prop.currency} ${prop.price.toLocaleString()}`,
      '',
      prop.agreementBody,
      settings.agencyName ? `\n— ${settings.agencyName} ${settings.agencyPhone ? `(${settings.agencyPhone})` : ''}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  return [
    `*${prop.title}*`,
    `For ${prop.dealType.toUpperCase()} · ${prop.propertyType}`,
    `Location: ${prop.location || '—'}`,
    prop.size ? `Size: ${prop.size}` : '',
    prop.bedrooms ? `Bedrooms: ${prop.bedrooms}` : '',
    `Price: ${prop.currency} ${prop.price.toLocaleString()}`,
    prop.highlights ? `\nHighlights:\n${prop.highlights}` : '',
    prop.contactName || prop.contactPhone
      ? `\nContact: ${prop.contactName || settings.agencyName} ${prop.contactPhone || settings.agencyPhone}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function formatGenericRecordText(
  moduleName: string,
  title: string,
  fields: Record<string, string>,
  fieldLabels: Record<string, string>,
): string {
  const rows = Object.entries(fields)
    .filter(([, v]) => v && v.trim())
    .map(([k, v]) => `*${fieldLabels[k] || k}:*\n${v.trim()}`);
  return [`*${moduleName}*`, title ? `${title}` : '', '', ...rows].filter(Boolean).join('\n');
}
