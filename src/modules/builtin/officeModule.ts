import type { VoxaModule } from '../types.ts';

export const officeModule: VoxaModule = {
  id: 'office',
  name: 'Office Mode',
  description:
    'Draft, polish, and translate business emails into any global language, and capture prioritized tasks and reminders by voice.',
  iconKey: 'briefcase',
  category: 'business',
  builtIn: true,
  systemPromptTemplate:
    'Detect whether the user wants to draft an email or create a task/reminder. Preserve the user’s exact spoken language when writing email subject/body or task title/description. Extract recipient, tone, due date, and priority accurately.',
  routingKeywords: [
    'email',
    'mail',
    'draft',
    'reply',
    'send',
    'task',
    'todo',
    'reminder',
    'meeting',
    'schedule',
    'deadline',
    'ای میل',
    'ٹاسک',
    'یاد دہانی',
    'میٹنگ',
    'بريد',
    'مهمة',
    'اجتماع',
    'correo',
    'tarea',
    'réunion',
    'ईमेल',
    'कार्य',
  ],
  fields: [
    { key: 'toAddress', label: 'Recipient', type: 'text' },
    { key: 'subject', label: 'Subject / Task Title', type: 'text', required: true },
    { key: 'body', label: 'Message / Description', type: 'textarea' },
    { key: 'tone', label: 'Tone', type: 'select', options: ['formal', 'warm', 'concise', 'urgent'] },
    { key: 'priority', label: 'Priority', type: 'select', options: ['high', 'medium', 'low'] },
    { key: 'dueDate', label: 'Due Date', type: 'date' },
  ],
  examplePrompts: [
    {
      label: 'Email Vendor (EN)',
      lang: 'en',
      text: 'Draft a polite email to accounts@vendor.com requesting an updated invoice for the December hardware order before Thursday.',
    },
    {
      label: 'اردو ای میل',
      lang: 'ur',
      text: 'منیجر کو شائستہ اردو ای میل لکھیں جس میں پیر کی میٹنگ منگل صبح گیارہ بجے منتقل کرنے کی درخواست ہو۔',
    },
    {
      label: 'Correo (ES)',
      lang: 'es',
      text: 'Redacta un correo formal para el equipo financiero solicitando el informe del cuarto trimestre antes del viernes.',
    },
    {
      label: 'Task (FR)',
      lang: 'fr',
      text: 'Crée une tâche prioritaire pour préparer la présentation client avant demain matin.',
    },
  ],
};
