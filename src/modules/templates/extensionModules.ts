import type { VoxaModule } from '../types.ts';

/**
 * Additional optional industry templates that users can enable from the Module Registry
 * without duplicating the 8 built-in Profession & Daily Life Hub modes.
 */
export const extensionModuleTemplates: VoxaModule[] = [
  {
    id: 'ecommerce',
    name: 'E-commerce Store',
    description:
      'Generate crisp product descriptions, multilingual customer support replies, and promo copy drafts from voice.',
    iconKey: 'shopping-bag',
    category: 'commerce',
    builtIn: false,
    isTemplate: true,
    supportsPdfExport: true,
    systemPromptTemplate:
      'Convert the merchant’s voice note into an e-commerce product listing or customer reply. Extract product/order title, price/SKU, selling highlights, full copy, and category in the exact spoken language.',
    routingKeywords: [
      'product listing',
      'sku',
      'refund',
      'store copy',
      'shopify',
      'daraz',
      'amazon',
      'مصنوعات',
      'متجر',
      'producto',
    ],
    fields: [
      { key: 'sku', label: 'SKU / Order ID', type: 'text', placeholder: 'e.g. ORD-9042' },
      {
        key: 'recordType',
        label: 'Type',
        type: 'select',
        options: ['Product Listing', 'Customer Reply', 'Refund Notice', 'Promo Copy'],
      },
      { key: 'price', label: 'Price / Value', type: 'text', placeholder: '$49.00' },
      { key: 'highlights', label: 'Key Highlights', type: 'textarea' },
      { key: 'copy', label: 'Listing / Customer Message', type: 'textarea' },
    ],
    examplePrompts: [
      {
        label: 'Product Listing',
        lang: 'en',
        text: 'Write a clean product listing for handmade leather minimalist wallet, full-grain cowhide, RFID blocking, priced at $45.',
      },
      {
        label: 'Reply (AR)',
        lang: 'ar',
        text: 'اكتب رداً لطيفاً لعميل يسأل عن تأخر شحنة رقم 4521 مع تقديم اعتذار وتأكيد التوصيل خلال يومين.',
      },
    ],
  },
];
