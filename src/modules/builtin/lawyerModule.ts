import type { VoxaModule } from '../types.ts';

export const lawyerModule: VoxaModule = {
  id: 'lawyer',
  name: 'Lawyer & Legal',
  description:
    'Voice dictation for legal notices, affidavits, agreements, case summaries, and client hearing reminders with formal A4 PDF formatting.',
  iconKey: 'scale',
  category: 'legal',
  builtIn: true,
  supportsPdfExport: true,
  systemPromptTemplate:
    'Act as a careful, formal legal drafting assistant. Extract client/party name, case/matter reference, document type (Legal Notice, Affidavit, Agreement, Case Summary, Hearing Reminder), key legal issues & clauses, formal ready-to-print drafted document body, and next hearing/filing deadline in the EXACT language spoken by the user. Include a brief reminder to review with licensed counsel before filing.',
  routingKeywords: [
    'case',
    'contract',
    'clause',
    'legal',
    'notice',
    'court',
    'lawyer',
    'affidavit',
    'agreement',
    'hearing',
    'summons',
    'مقدمہ',
    'قانونی',
    'نوٹس',
    'معاہدہ',
    'حلف نامہ',
    'عدالت',
    'سماعت',
    'قضية',
    'عقد',
    'محامي',
    'contrato',
    'demanda',
  ],
  fields: [
    { key: 'clientName', label: 'Client / Party', type: 'text', required: true },
    { key: 'caseRef', label: 'Case / Matter Ref', type: 'text', placeholder: 'e.g. CIV-2026-14' },
    {
      key: 'matterType',
      label: 'Document Type',
      type: 'select',
      options: ['Legal Notice', 'Affidavit', 'Agreement', 'Case Summary', 'Hearing Reminder'],
    },
    { key: 'keyIssues', label: 'Key Legal Issues / Clauses', type: 'textarea' },
    { key: 'draftMemo', label: 'Formal Draft / Notice Body', type: 'textarea' },
    { key: 'nextDeadline', label: 'Hearing / Filing Date', type: 'date' },
  ],
  examplePrompts: [
    {
      label: 'Lease Notice (EN)',
      lang: 'en',
      text: 'Prepare a formal legal notice for client Horizon Properties to tenant Malik Traders regarding 2 months overdue commercial rent, giving 14 days to cure.',
    },
    {
      label: 'Affidavit (EN)',
      lang: 'en',
      text: 'Draft a short sworn affidavit for Muhammad Usman confirming lost original CNIC and requesting reissuance.',
    },
    {
      label: 'قانونی نوٹس (اردو)',
      lang: 'ur',
      text: 'کلائنٹ طارق محمود کے لیے معاہدے کی خلاف ورزی پر چودہ دن کا قانونی نوٹس اور اگلی سماعت کی یاددہانی تیار کریں۔',
    },
  ],
};
