import { useState } from 'react';
import { Check, Copy, MessageCircle, Printer, FileDown } from 'lucide-react';
import { buildWhatsAppUrl } from '../lib/shareUtils.ts';

interface OutputActionBarProps {
  shareText: string;
  whatsappPhone?: string;
  onPrint?: () => void | Promise<void>;
  printLabel?: string;
  pdfLabel?: string;
  showPdfButton?: boolean;
  compact?: boolean;
}

export function OutputActionBar({
  shareText,
  whatsappPhone,
  onPrint,
  printLabel = 'Print',
  pdfLabel = 'Download PDF',
  showPdfButton = true,
  compact = false,
}: OutputActionBarProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  const handlePrint = () => {
    if (onPrint) {
      void onPrint();
    } else {
      window.print();
    }
  };

  const waHref = buildWhatsAppUrl(shareText, whatsappPhone);
  const btnPad = compact ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-xs';

  return (
    <div className="no-print flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={handlePrint}
        className={`inline-flex items-center gap-1.5 ${btnPad} font-medium rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-white dark:bg-[#1E2530] text-[#111827] dark:text-[#F0F3F6] hover:border-[#0F766E] cursor-pointer whitespace-nowrap`}
      >
        <Printer className="w-3.5 h-3.5 shrink-0" />
        <span>{printLabel}</span>
      </button>

      {showPdfButton && (
        <button
          type="button"
          onClick={handlePrint}
          className={`inline-flex items-center gap-1.5 ${btnPad} font-medium rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-white dark:bg-[#1E2530] text-[#111827] dark:text-[#F0F3F6] hover:border-[#0F766E] cursor-pointer whitespace-nowrap`}
        >
          <FileDown className="w-3.5 h-3.5 shrink-0" />
          <span>{pdfLabel}</span>
        </button>
      )}

      <button
        type="button"
        onClick={() => void handleCopy()}
        className={`inline-flex items-center gap-1.5 ${btnPad} font-medium rounded-lg border border-[#E2E6EC] dark:border-[#2C3542] bg-white dark:bg-[#1E2530] text-[#111827] dark:text-[#F0F3F6] hover:border-[#0F766E] cursor-pointer whitespace-nowrap`}
      >
        {copied ? (
          <Check className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
        ) : (
          <Copy className="w-3.5 h-3.5 shrink-0" />
        )}
        <span>{copied ? 'Copied' : 'Copy'}</span>
      </button>

      <a
        href={waHref}
        target="_blank"
        rel="noopener noreferrer"
        className={`inline-flex items-center gap-1.5 ${btnPad} font-medium rounded-lg bg-[#15803D] hover:bg-[#166534] text-white cursor-pointer whitespace-nowrap`}
      >
        <MessageCircle className="w-3.5 h-3.5 shrink-0" />
        <span>Send via WhatsApp</span>
      </a>
    </div>
  );
}
