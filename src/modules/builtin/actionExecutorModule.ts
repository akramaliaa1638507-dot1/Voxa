import type { VoxaModule } from '../types.ts';

export const actionExecutorModule: VoxaModule = {
  id: 'actions',
  name: 'Mobile & Web Assistant',
  description:
    'Hands-free voice commands to search Google or YouTube, open websites, start WhatsApp chats/calls, control app views, or trigger MacroDroid webhooks.',
  iconKey: 'globe',
  category: 'automation',
  builtIn: true,
  systemPromptTemplate:
    'Match natural voice commands to safe web searches (Google/YouTube), website links, WhatsApp chats, phone calls, in-app navigation, or MacroDroid/Zapier/n8n HTTP webhook rules in any language.',
  routingKeywords: [
    'search google',
    'google',
    'youtube',
    'open website',
    'open site',
    'whatsapp',
    'call',
    'dial',
    'macrodroid',
    'webhook',
    'open settings',
    'settings',
    'manage files',
    'backup',
    'dark mode',
    'light mode',
    'toggle theme',
    'export backup',
    'گوگل',
    'یوٹیوب',
    'واٹس ایپ',
    'کال',
    'سیٹنگز',
    'بیک اپ',
    'بحث',
    'يوتيوب',
    'buscar',
    'rechercher',
  ],
  fields: [
    { key: 'command', label: 'Voice Command', type: 'text', required: true },
    { key: 'target', label: 'Action / URL', type: 'text' },
  ],
  examplePrompts: [
    {
      label: 'Search Google',
      lang: 'en',
      text: 'Search Google for today gold rate in Pakistan',
    },
    {
      label: 'Search YouTube',
      lang: 'en',
      text: 'Search YouTube for easy chicken biryani recipe',
    },
    {
      label: 'WhatsApp Chat',
      lang: 'en',
      text: 'Send WhatsApp to 923001234567 saying Assalam o Alaikum, I am on my way',
    },
    {
      label: 'Open Settings',
      lang: 'en',
      text: 'Open settings',
    },
  ],
};
