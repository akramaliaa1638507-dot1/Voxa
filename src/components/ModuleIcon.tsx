import {
  Briefcase,
  FileText,
  Globe,
  GraduationCap,
  Home,
  Layers,
  Receipt,
  Scale,
  ShoppingBag,
  Sparkles,
  Stethoscope,
  Wallet,
  Zap,
} from 'lucide-react';
import type { ModuleIconKey } from '../modules/types.ts';

interface ModuleIconProps {
  iconKey: ModuleIconKey;
  className?: string;
}

export function ModuleIcon({ iconKey, className = 'w-4 h-4' }: ModuleIconProps) {
  switch (iconKey) {
    case 'stethoscope':
      return <Stethoscope className={className} />;
    case 'briefcase':
      return <Briefcase className={className} />;
    case 'scale':
      return <Scale className={className} />;
    case 'graduation':
      return <GraduationCap className={className} />;
    case 'shopping-bag':
      return <ShoppingBag className={className} />;
    case 'wallet':
      return <Wallet className={className} />;
    case 'file-text':
      return <FileText className={className} />;
    case 'layers':
      return <Layers className={className} />;
    case 'zap':
      return <Zap className={className} />;
    case 'receipt':
      return <Receipt className={className} />;
    case 'home':
      return <Home className={className} />;
    case 'globe':
      return <Globe className={className} />;
    case 'sparkles':
    default:
      return <Sparkles className={className} />;
  }
}
