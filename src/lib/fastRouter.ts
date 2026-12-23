import {
  buildGoogleSearchUrl,
  buildMapsNavigationUrl,
  buildNewsSearchUrl,
  buildSafeHttpUrl,
  buildTelUrl,
  buildWhatsAppUrl,
  buildYouTubeSearchUrl,
} from './shareUtils.ts';
import type { AssistantLaunchAction, WebhookRule } from '../types.ts';

/**
 * Ultra-fast deterministic client-side router for direct web, search, maps, call,
 * WhatsApp, and lock commands so they execute instantaneously without waiting on the API.
 */
export function matchInstantWebAction(rawText: string): AssistantLaunchAction | null {
  const text = rawText.trim();
  if (!text) return null;

  const ytAppOnly = text.match(/^(?:open|launch|start)\s+you\s*tube(?:\s+app)?$/i) ||
    text.match(/^you\s*tube(?:\s+(?:ki|ka|ko))?(?:\s+app)?\s+(?:kholo|khol\s*do|open\s*karo|open\s*kar\s*do|open)$/i);
  if (ytAppOnly) {
    return {
      kind: 'youtube_search',
      label: 'Open YouTube Now',
      url: 'https://www.youtube.com',
      summary: 'Open YouTube',
    };
  }

  const ytMatch =
    text.match(/^(?:search\s+)?youtube(?:\s+for|\s+video|\s+par|\s+pe|\s+py|\s+per)?\s+(.+?)(?:\s+(?:chalao|chala\s*do|lagao|laga\s*do|search\s*karo|play\s*karo|dikhao))?$/i) ||
    text.match(/^(.+?)\s+youtube\s+(?:par|pe|py|per)\s+(?:chalao|chala\s*do|lagao|laga\s*do|search\s*karo|play\s*karo|dikhao)$/i);
  if (ytMatch?.[1]) {
    const query = ytMatch[1].trim();
    return {
      kind: 'youtube_search',
      label: 'Open YouTube / Launch Action Now',
      url: buildYouTubeSearchUrl(query),
      summary: `YouTube search: ${query}`,
    };
  }

  const googleAppOnly = text.match(/^(?:open|launch|start)\s+google(?:\s+app)?$/i) ||
    text.match(/^google(?:\s+(?:ki|ka|ko))?(?:\s+app)?\s+(?:kholo|khol\s*do|open\s*karo|open\s*kar\s*do|open)$/i);
  if (googleAppOnly) {
    return {
      kind: 'google_search',
      label: 'Open Google Now',
      url: 'https://www.google.com',
      summary: 'Open Google',
    };
  }

  const googleMatch =
    text.match(/^(?:search\s+google(?:\s+for)?|google(?:\s+search)?(?:\s+for|\s+par|\s+pe|\s+py|\s+per)?)\s+(.+?)(?:\s+(?:search\s*karo|dhundo|dhoondo|nikalo))?$/i);
  if (googleMatch?.[1]) {
    const query = googleMatch[1].trim();
    return {
      kind: 'google_search',
      label: 'Open Google Search',
      url: buildGoogleSearchUrl(query),
      summary: `Google search: ${query}`,
    };
  }

  const mapsMatch = text.match(/^(?:navigate\s+to|directions\s+to|open\s+maps(?:\s+for|\s+to)?|route\s+to|map\s+of)\s+(.+)$/i);
  if (mapsMatch?.[1]) {
    const dest = mapsMatch[1].trim();
    return {
      kind: 'maps_navigation',
      label: 'Start Maps Navigation',
      url: buildMapsNavigationUrl(dest),
      summary: `Directions to: ${dest}`,
    };
  }

  const newsMatch = text.match(/^(?:latest\s+news|news\s+about|search\s+news(?:\s+for)?|open\s+news(?:\s+for)?)\s*(.*)$/i);
  if (newsMatch && newsMatch[0].toLowerCase().includes('news')) {
    const topic = (newsMatch[1] || '').trim();
    return {
      kind: 'news_search',
      label: topic ? 'Open News Results' : 'Open Google News',
      url: buildNewsSearchUrl(topic),
      summary: topic ? `News: ${topic}` : 'Top headlines on Google News',
    };
  }

  const waMatch = text.match(/^(?:send\s+)?whatsapp(?:\s+message)?(?:\s+to)?\s+([\d+\s-]{7,})(?:\s+(?:saying|text|message))?\s*(.*)$/i);
  if (waMatch?.[1]) {
    const phone = waMatch[1].trim();
    const message = (waMatch[2] || '').trim();
    return {
      kind: 'whatsapp_chat',
      label: 'Open WhatsApp Chat',
      url: buildWhatsAppUrl(message, phone),
      summary: message ? `WhatsApp ${phone}: ${message}` : `WhatsApp chat: ${phone}`,
    };
  }

  const callMatch = text.match(/^(?:call|dial|phone)\s+([\d+\s-]{6,})$/i);
  if (callMatch?.[1]) {
    const phone = callMatch[1].trim();
    return {
      kind: 'phone_call',
      label: 'Dial Number',
      url: buildTelUrl(phone),
      summary: `Call ${phone}`,
    };
  }

  const openSiteMatch = text.match(/^(?:open|visit|go\s+to)\s+((?:https?:\/\/)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/\S*)?)$/i);
  if (openSiteMatch?.[1]) {
    const safeUrl = buildSafeHttpUrl(openSiteMatch[1]);
    if (safeUrl) {
      return {
        kind: 'open_website',
        label: 'Open Website',
        url: safeUrl,
        summary: safeUrl,
      };
    }
  }

  return null;
}

export function isLockVoiceCommand(text: string): boolean {
  const lower = text.trim().toLowerCase();
  return (
    lower === 'lock' ||
    lower === 'lock voice' ||
    lower === 'lock voxaos' ||
    lower === 'lock assistant'
  );
}

/**
 * Starter MacroDroid device control webhook templates mapped to a user's MacroDroid Webhook URL.
 */
export function buildMacroDroidStarterRules(
  webhookUrl: string,
): Array<Omit<WebhookRule, 'id' | 'createdAt' | 'updatedAt'>> {
  const cleanUrl = webhookUrl.trim();
  return [
    {
      name: 'Turn On Wi-Fi (MacroDroid)',
      description: 'Triggers your MacroDroid webhook to enable Wi-Fi on your phone.',
      triggers: ['turn on wi-fi', 'turn on wifi', 'enable wifi', 'وائی فائی آن کرو'],
      targetType: 'webhook',
      webhookUrl: cleanUrl,
      httpMethod: 'POST',
      payloadTemplate: '{"device_action":"wifi_on","transcript":"{{transcript}}","timestamp":"{{timestamp}}"}',
      enabled: true,
      sensitive: false,
    },
    {
      name: 'Turn Off Wi-Fi (MacroDroid)',
      description: 'Triggers your MacroDroid webhook to disable Wi-Fi on your phone.',
      triggers: ['turn off wi-fi', 'turn off wifi', 'disable wifi', 'وائی فائی بند کرو'],
      targetType: 'webhook',
      webhookUrl: cleanUrl,
      httpMethod: 'POST',
      payloadTemplate: '{"device_action":"wifi_off","transcript":"{{transcript}}","timestamp":"{{timestamp}}"}',
      enabled: true,
      sensitive: false,
    },
    {
      name: 'Click Send (MacroDroid)',
      description: 'Triggers your MacroDroid UI interaction macro to tap Send.',
      triggers: ['click send', 'tap send', 'press send', 'سینڈ کرو'],
      targetType: 'webhook',
      webhookUrl: cleanUrl,
      httpMethod: 'POST',
      payloadTemplate: '{"device_action":"click_send","transcript":"{{transcript}}","timestamp":"{{timestamp}}"}',
      enabled: true,
      sensitive: true,
    },
  ];
}
