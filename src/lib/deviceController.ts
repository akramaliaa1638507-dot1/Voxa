import {
  buildGoogleSearchUrl,
  buildWhatsAppUrl,
  buildYouTubeSearchUrl,
} from './shareUtils.ts';
import type {
  AssistantLaunchAction,
  DynamicDeviceParams,
} from '../types.ts';

const DOMAIN_LIKE_REGEX = /^(?:https?:\/\/)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/\S*)?$/i;

const SENSITIVE_BUTTON_WORDS = ['send', 'pay', 'delete', 'remove', 'transfer', 'confirm', 'submit', 'buy', 'order'];

function cleanSegment(val: string | undefined): string {
  return (val || '').trim().replace(/^["'“”]+|["'“”]+$/g, '').replace(/[.,!?]+$/g, '').trim();
}

const KNOWN_APP_HOME_URLS: Record<string, string> = {
  youtube: 'https://www.youtube.com',
  whatsapp: 'https://wa.me/',
  facebook: 'https://www.facebook.com',
  google: 'https://www.google.com',
  instagram: 'https://www.instagram.com',
  twitter: 'https://x.com',
  x: 'https://x.com',
  tiktok: 'https://www.tiktok.com',
  linkedin: 'https://www.linkedin.com',
  reddit: 'https://www.reddit.com',
  snapchat: 'https://www.snapchat.com',
  telegram: 'https://web.telegram.org',
  gmail: 'https://mail.google.com',
  maps: 'https://maps.google.com',
  news: 'https://news.google.com',
  drive: 'https://drive.google.com',
  docs: 'https://docs.google.com',
  sheets: 'https://sheets.google.com',
  calendar: 'https://calendar.google.com',
  chrome: 'https://www.google.com',
  browser: 'https://www.google.com',
  claude: 'https://claude.ai/new',
  chatgpt: 'https://chatgpt.com',
  gemini: 'https://gemini.google.com/',
  spotify: 'https://open.spotify.com',
  netflix: 'https://www.netflix.com',
  amazon: 'https://www.amazon.com',
  daraz: 'https://www.daraz.pk',
  olx: 'https://www.olx.com.pk',
  playstore: 'https://play.google.com/store',
  github: 'https://github.com',
  zoom: 'https://zoom.us',
  meet: 'https://meet.google.com',
  pinterest: 'https://www.pinterest.com',
};

const APP_DISPLAY_NAMES: Record<string, string> = {
  youtube: 'YouTube',
  whatsapp: 'WhatsApp',
  facebook: 'Facebook',
  google: 'Google',
  instagram: 'Instagram',
  twitter: 'X (Twitter)',
  x: 'X (Twitter)',
  tiktok: 'TikTok',
  linkedin: 'LinkedIn',
  reddit: 'Reddit',
  snapchat: 'Snapchat',
  telegram: 'Telegram',
  gmail: 'Gmail',
  maps: 'Google Maps',
  news: 'Google News',
  drive: 'Google Drive',
  docs: 'Google Docs',
  sheets: 'Google Sheets',
  calendar: 'Google Calendar',
  chrome: 'Chrome',
  browser: 'Browser',
  claude: 'Claude',
  chatgpt: 'ChatGPT',
  gemini: 'Gemini',
  spotify: 'Spotify',
  netflix: 'Netflix',
  amazon: 'Amazon',
  daraz: 'Daraz',
  olx: 'OLX',
  playstore: 'Play Store',
  github: 'GitHub',
  zoom: 'Zoom',
  meet: 'Google Meet',
  pinterest: 'Pinterest',
};

function normalizeAppName(raw: string): string {
  const clean = cleanSegment(raw)
    .toLowerCase()
    .replace(/\b(?:ki|ka|ke|ko|the|my)\b/g, ' ')
    .replace(/\bapps?\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const aliases: Record<string, string> = {
    'you tube': 'youtube',
    'yt': 'youtube',
    'whats app': 'whatsapp',
    'wa': 'whatsapp',
    'face book': 'facebook',
    'fb': 'facebook',
    'chat gpt': 'chatgpt',
    'chat gbt': 'chatgpt',
    'chat jpt': 'chatgpt',
    'jaat jpt': 'chatgpt',
    'jat jpt': 'chatgpt',
    'jaat gpt': 'chatgpt',
    'jat gpt': 'chatgpt',
    'jaat': 'chatgpt',
    'chart gpt': 'chatgpt',
    'charge gpt': 'chatgpt',
    'charge gbt': 'chatgpt',
    'charged gpt': 'chatgpt',
    'chatgp': 'chatgpt',
    'chat gt': 'chatgpt',
    'chat pt': 'chatgpt',
    'chet gpt': 'chatgpt',
    'gpt': 'chatgpt',
    'charge': 'chatgpt',
    'cloud': 'claude',
    'claud': 'claude',
    'clad': 'claude',
    'clode': 'claude',
    'claude ai': 'claude',
    'claud ai': 'claude',
    'insta': 'instagram',
    'ig': 'instagram',
    'mail': 'gmail',
    'google maps': 'maps',
    'play store': 'playstore',
    'file manager': 'files',
    'my files': 'files',
    'wifi': 'settings',
    'wi-fi': 'settings',
    'tik tok': 'tiktok',
  };
  return aliases[clean] || clean;
}

/**
 * Strips spoken command trigger/filler phrases (e.g. "open karke usmein", "likhkar send ka button dabaao")
 * so only the clean message/question goes into `q=` or `text=` URL parameters.
 */
export function stripPromptTriggerWords(raw: string): string {
  return (raw || '')
    .trim()
    .replace(
      /^(?:(?:ko\s+)?open\s+(?:kar\s*ke|karke|kar\s*kay|kar)\s+(?:(?:us\s*mein|us\s*me|usmein|usme|wahan|par|pe)\s+)?(?:(?:likho|likh\s*do|poochho|pucho|bhejo|write|type|ask|send|say)\s+)?|(?:ko\s+)?khol\s*(?:kar|ke)\s+(?:(?:us\s*mein|us\s*me|usmein|usme)\s+)?(?:(?:likho|likh\s*do|poochho|pucho|bhejo|write|type|ask|send|say)\s+)?|and\s+(?:write|type|ask|send|say)\s+)/gi,
      '',
    )
    .replace(
      /\s*(?:likh\s*(?:kar|ke)\s*(?:send\s*(?:ka\s*)?button\s*(?:dab(?:a|aa)o|press\s*karo|click\s*karo)|send\s*kar\s*do|send\s*karo|bhej\s*do|bhejo)?|(?:aur|and)\s*(?:send\s*(?:ka\s*)?button\s*(?:dab(?:a|aa)o|press\s*karo|click\s*karo)|(?:click|press|tap)\s+(?:the\s+)?send(?:\s+button)?|send\s+it|send\s*karo)|send\s*(?:ka\s*)?button\s*(?:dab(?:a|aa)o|press\s*karo|click\s*karo)|(?:par|pe)\s+(?:likho|likh\s*do|bhejo))$/gi,
      '',
    )
    .replace(/^["'“”:\s-]+|["'“”\s]+$/g, '')
    .trim();
}

/**
 * Detects garbled phonetic speech-to-text transcripts or multi-clause filler instructions
 * that should be routed through Gemini for smart auto-correction before building an action URL.
 */
export function hasComplexOrNoisyCommand(rawText: string): boolean {
  const lower = (rawText || '').trim().toLowerCase();
  if (!lower) return false;
  return /\b(?:open\s+kar\s*ke|khol\s*kar|us\s*mein|usmein|usme|likh\s*kar|likhkar|button\s+dab|dabaao|dabao|press\s+send|click\s+send|jaat|jpt|kf|translate\s+to\s+english|english\s+mein|urdu\s+mein|charge\s*gpt|chart\s*gpt|chat\s*gbt|chat\s*jpt)\b/i.test(
    lower,
  );
}

/**
 * Always resolves a valid, complete https:// target URL for any app-opening,
 * media playback, message, or web search command so MacroDroid's [webhook_query=url]
 * parameter is never empty.
 */
export function resolveTargetUrlForParams(params: DynamicDeviceParams): string {
  const app = normalizeAppName(params.app || '');
  const query = stripPromptTriggerWords(params.query || '');

  // ChatGPT (supports ?q=<prompt> direct pre-fill; guard against misspelled charge.com)
  if (app === 'chatgpt') {
    return query
      ? `https://chatgpt.com/?q=${encodeURIComponent(query)}`
      : 'https://chatgpt.com';
  }

  // Claude (supports ?q=<prompt> direct pre-fill)
  if (app === 'claude') {
    return query
      ? `https://claude.ai/new?q=${encodeURIComponent(query)}`
      : 'https://claude.ai/new';
  }

  // Repair any misheard AI domain (e.g. charge.com / chargegpt.com) in explicit targetUrl
  if (params.targetUrl && /^https?:\/\//i.test(params.targetUrl.trim())) {
    const rawTarget = params.targetUrl.trim();
    if (/^https?:\/\/(?:www\.)?(?:charge|chargegpt|chartgpt|chatgbt|chatjpt|jaatjpt)\.com/i.test(rawTarget)) {
      try {
        const parsedBad = new URL(rawTarget);
        const q = stripPromptTriggerWords(parsedBad.searchParams.get('q') || query);
        return q ? `https://chatgpt.com/?q=${encodeURIComponent(q)}` : 'https://chatgpt.com';
      } catch {
        return query ? `https://chatgpt.com/?q=${encodeURIComponent(query)}` : 'https://chatgpt.com';
      }
    }
    return rawTarget;
  }

  // YouTube (or play_media without an explicit app)
  if (app === 'youtube' || (params.action === 'play_media' && !app)) {
    return query ? buildYouTubeSearchUrl(query) : 'https://www.youtube.com';
  }

  // WhatsApp
  if (app === 'whatsapp') {
    const cleanNumber = (params.recipient || '').replace(/[^\d]/g, '');
    if (cleanNumber.length >= 7) {
      return query
        ? `https://wa.me/${cleanNumber}?text=${encodeURIComponent(query)}`
        : `https://wa.me/${cleanNumber}`;
    }
    if (query) {
      return `https://wa.me/?text=${encodeURIComponent(query)}`;
    }
    return 'https://wa.me/';
  }

  // Facebook
  if (app === 'facebook') {
    return query
      ? `https://www.facebook.com/search/top?q=${encodeURIComponent(query)}`
      : 'https://www.facebook.com';
  }

  // Google / Browser
  if (app === 'google' || app === 'chrome' || app === 'browser') {
    return query ? buildGoogleSearchUrl(query) : 'https://www.google.com';
  }

  // App-specific search URLs
  if (app === 'maps') {
    return query
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
      : 'https://maps.google.com';
  }
  if (app === 'news') {
    return query
      ? `https://news.google.com/search?q=${encodeURIComponent(query)}`
      : 'https://news.google.com';
  }
  if (app === 'spotify') {
    return query
      ? `https://open.spotify.com/search/${encodeURIComponent(query)}`
      : 'https://open.spotify.com';
  }
  if (app === 'amazon') {
    return query
      ? `https://www.amazon.com/s?k=${encodeURIComponent(query)}`
      : 'https://www.amazon.com';
  }
  if (app === 'daraz') {
    return query
      ? `https://www.daraz.pk/catalog/?q=${encodeURIComponent(query)}`
      : 'https://www.daraz.pk';
  }
  if (app === 'playstore') {
    return query
      ? `https://play.google.com/store/search?q=${encodeURIComponent(query)}`
      : 'https://play.google.com/store';
  }

  // Known home URLs (Instagram, TikTok, Gmail, X, etc.)
  if (app && KNOWN_APP_HOME_URLS[app]) {
    return KNOWN_APP_HOME_URLS[app];
  }

  // Non-navigation actions (Wi-Fi / reminder / bare UI click) should not invent bogus URLs
  if (params.action === 'toggle_wifi' || params.action === 'reminder') {
    return '';
  }

  // Any other named app -> construct its official https://www.<appname>.com URL
  if (app && app !== 'settings') {
    const slug = app.replace(/[^a-z0-9]/g, '');
    if (slug) {
      return `https://www.${slug}.com`;
    }
  }

  // Bare search/text fallback
  if (query) {
    return buildGoogleSearchUrl(query);
  }
  if (params.action === 'open_app' || params.action === 'play_media' || params.action === 'type') {
    return 'https://www.google.com';
  }
  return '';
}

/**
 * Parses any natural mobile control command into standardized dynamic MacroDroid parameters:
 * ?action=<open_app|play_media|send_message|click|type|toggle_wifi|reminder>&app=<app>&query=<text>&button=<btn>
 */
export function parseDynamicDeviceCommand(rawText: string): DynamicDeviceParams | null {
  const text = rawText.trim();
  if (!text) return null;

  // 1. Toggle Wi-Fi
  const wifiOn = text.match(/^(?:turn\s+on|enable|switch\s+on|start)\s+(?:the\s+)?wi-?fi$/i);
  if (wifiOn || text.trim() === 'وائی فائی آن کرو') {
    return { action: 'toggle_wifi', app: 'settings', query: 'on', button: '' };
  }
  const wifiOff = text.match(/^(?:turn\s+off|disable|switch\s+off|stop)\s+(?:the\s+)?wi-?fi$/i);
  if (wifiOff || text.trim() === 'وائی فائی بند کرو') {
    return { action: 'toggle_wifi', app: 'settings', query: 'off', button: '' };
  }
  if (/^toggle\s+(?:the\s+)?wi-?fi$/i.test(text)) {
    return { action: 'toggle_wifi', app: 'settings', query: 'toggle', button: '' };
  }

  // 2. Open YouTube and play [song/naat]  OR  Play [song] on YouTube  OR  Roman Urdu: "YouTube par [naat] chalao"
  const ytRomanUrdu =
    text.match(/^(?:open\s+)?you\s*tube\s+(?:par|pe|py|per|mein|me)\s+(.+?)(?:\s+(?:chalao|chala\s*do|lagao|laga\s*do|play\s*karo|play|search\s*karo|dikhao|dhundo|suna(?:o|do)))?$/i) ||
    text.match(/^(.+?)\s+you\s*tube\s+(?:par|pe|py|per|mein|me)\s+(?:chalao|chala\s*do|lagao|laga\s*do|play\s*karo|play|search\s*karo|dikhao|dhundo|suna(?:o|do))$/i);
  if (ytRomanUrdu?.[1]) {
    return {
      action: 'play_media',
      app: 'youtube',
      query: cleanSegment(ytRomanUrdu[1]),
      button: '',
    };
  }
  const ytOpenPlay = text.match(
    /^(?:open\s+)?you\s*tube\s+(?:and\s+)?(?:play|search(?:\s+for)?|watch)\s+(.+)$/i,
  );
  if (ytOpenPlay?.[1]) {
    return {
      action: 'play_media',
      app: 'youtube',
      query: cleanSegment(ytOpenPlay[1]),
      button: '',
    };
  }
  const playOnApp = text.match(/^play\s+(.+?)\s+(?:on|in)\s+([a-z0-9\s]+)$/i);
  if (playOnApp?.[1] && playOnApp[2]) {
    return {
      action: 'play_media',
      app: normalizeAppName(playOnApp[2]),
      query: cleanSegment(playOnApp[1]),
      button: '',
    };
  }

  // 2b. Roman Urdu ChatGPT & Claude commands:
  // "ChatGPT par [prompt] likho" / "Claude par [prompt] likho" / "open ChatGPT and write [prompt]"
  const aiRomanUrdu = text.match(
    /^(?:open\s+)?(chat\s*gpt|chat\s*gbt|charge\s*gpt|chart\s*gpt|gpt|claude|claud|cloud)\s+(?:par|pe|py|per|mein|me)\s+(.+?)(?:\s+(?:likho|likh\s*do|bhejo|bhej\s*do|pucho|pooch\s*lo|send\s*karo|type\s*karo|write\s*karo|search\s*karo))?$/i,
  );
  if (aiRomanUrdu?.[1] && aiRomanUrdu[2]) {
    const targetAi = normalizeAppName(aiRomanUrdu[1]);
    return {
      action: 'send_message',
      app: targetAi,
      query: cleanSegment(aiRomanUrdu[2]),
      button: 'Send',
    };
  }

  // 2c. Roman Urdu Google search: "Google par [query] search karo/dhundo"
  const googleRomanUrdu =
    text.match(/^(?:open\s+)?google\s+(?:par|pe|py|per|mein|me)\s+(.+?)(?:\s+(?:search\s*karo|search|dhundo|dhoondo|dikhao|nikalo|batao))?$/i) ||
    text.match(/^(.+?)\s+google\s+(?:par|pe|py|per|mein|me)\s+(?:search\s*karo|search|dhundo|dhoondo|dikhao|nikalo)$/i);
  if (googleRomanUrdu?.[1]) {
    return {
      action: 'type',
      app: 'google',
      query: cleanSegment(googleRomanUrdu[1]),
      button: '',
    };
  }

  // 3. Open WhatsApp and message [name/number] saying [text]  OR  "WhatsApp message to [number] [text]"
  const waNumberDirect = text.match(
    /^(?:send\s+)?(?:a\s+)?whats\s*app(?:\s+message)?(?:\s+to)?\s+(\+?\d[\d\s-]{6,})\s*(?:saying|text|message|:)?\s*(.+)?$/i,
  );
  if (waNumberDirect?.[1]) {
    const recipient = cleanSegment(waNumberDirect[1]);
    const msg = cleanSegment(waNumberDirect[2]);
    return {
      action: 'send_message',
      app: 'whatsapp',
      query: msg,
      button: msg ? 'Send' : '',
      recipient,
      sensitive: Boolean(msg),
    };
  }
  const waRomanUrdu = text.match(
    /^(?:open\s+)?whats\s*app\s+(?:par|pe|py|per)\s+(.+?)\s+ko\s+(.+?)\s+(?:bhejo|bhej\s*do|send\s*karo|message\s*karo)$/i,
  );
  if (waRomanUrdu?.[1] && waRomanUrdu[2]) {
    return {
      action: 'send_message',
      app: 'whatsapp',
      query: cleanSegment(waRomanUrdu[2]),
      button: 'Send',
      recipient: cleanSegment(waRomanUrdu[1]),
      sensitive: true,
    };
  }
  const waFull = text.match(
    /^(?:open\s+)?whats\s*app\s+(?:and\s+)?(?:message|text|send(?:\s+message)?(?:\s+to)?)\s+(.+?)\s+(?:saying|text|message|that|:)\s+(.+)$/i,
  );
  if (waFull?.[1] && waFull[2]) {
    const recipient = cleanSegment(waFull[1]);
    const msg = cleanSegment(waFull[2]);
    return {
      action: 'send_message',
      app: 'whatsapp',
      query: msg,
      button: 'Send',
      recipient,
      sensitive: true,
    };
  }

  // Send WhatsApp to [name] saying [text]
  const sendWa = text.match(
    /^send\s+(?:a\s+)?whats\s*app(?:\s+message)?\s+to\s+(.+?)(?:\s+(?:saying|text|message|:)\s+(.+))?$/i,
  );
  if (sendWa?.[1]) {
    const recipient = cleanSegment(sendWa[1]);
    const msg = cleanSegment(sendWa[2]);
    return {
      action: 'send_message',
      app: 'whatsapp',
      query: msg,
      button: msg ? 'Send' : '',
      recipient,
      sensitive: Boolean(msg),
    };
  }

  // 4. Open [app] and send [text]
  const openAndSend = text.match(
    /^open\s+([a-z0-9][a-z0-9\s._-]{0,30}?)\s+(?:and\s+)?(?:send|ask|message|reply)\s+(.+)$/i,
  );
  if (openAndSend?.[1] && openAndSend[2] && !DOMAIN_LIKE_REGEX.test(openAndSend[1].trim())) {
    return {
      action: 'send_message',
      app: normalizeAppName(openAndSend[1]),
      query: cleanSegment(openAndSend[2]),
      button: 'Send',
      sensitive: true,
    };
  }

  // 5. Open [app] and type/search/write [text]
  const openAndType = text.match(
    /^open\s+([a-z0-9][a-z0-9\s._-]{0,30}?)\s+(?:and\s+)?(?:type|write|enter|search(?:\s+for)?)\s+(.+)$/i,
  );
  if (openAndType?.[1] && openAndType[2] && !DOMAIN_LIKE_REGEX.test(openAndType[1].trim())) {
    return {
      action: 'type',
      app: normalizeAppName(openAndType[1]),
      query: cleanSegment(openAndType[2]),
      button: '',
    };
  }

  // 6. Open [app] and click [button]
  const openAndClick = text.match(
    /^open\s+([a-z0-9][a-z0-9\s._-]{0,30}?)\s+(?:and\s+)?(?:click|tap|press)\s+(.+)$/i,
  );
  if (openAndClick?.[1] && openAndClick[2] && !DOMAIN_LIKE_REGEX.test(openAndClick[1].trim())) {
    const btn = cleanSegment(openAndClick[2]);
    return {
      action: 'click',
      app: normalizeAppName(openAndClick[1]),
      query: '',
      button: btn,
      sensitive: SENSITIVE_BUTTON_WORDS.some((w) => btn.toLowerCase().includes(w)),
    };
  }

  // 7. Click / tap / press [button]
  const clickOnly = text.match(/^(?:click|tap|press)(?:\s+on)?(?:\s+the)?\s+(.+)$/i);
  if (clickOnly?.[1]) {
    const btn = cleanSegment(clickOnly[1]);
    return {
      action: 'click',
      app: '',
      query: '',
      button: btn,
      sensitive: SENSITIVE_BUTTON_WORDS.some((w) => btn.toLowerCase().includes(w)),
    };
  }

  // 8. Type [text]
  const typeOnly = text.match(/^(?:type|write|dictate)\s+(.+)$/i);
  if (typeOnly?.[1]) {
    return {
      action: 'type',
      app: '',
      query: cleanSegment(typeOnly[1]),
      button: '',
    };
  }

  // 9. Simple "Open [app]" OR Roman Urdu "[app] ki app open karo" / "[app] kholo"
  // (avoid domains like bbc.com and internal VoxaOS panels)
  const openApp =
    text.match(/^(?:open|launch|start)\s+(?:the\s+)?([a-z][a-z0-9\s]{0,30}?)(?:\s+app)?$/i) ||
    text.match(/^([a-z][a-z0-9\s]{0,28}?)(?:\s+(?:ki|ka|ke|ko))?(?:\s+app)?\s+(?:kholo|khol\s*do|open\s*karo|open\s*kar\s*do|open\s*kr\s*do|open\s*kro|chala\s*do|chalao|open)$/i);
  if (openApp?.[1]) {
    const rawCandidate = cleanSegment(openApp[1]).toLowerCase();
    const candidate = normalizeAppName(rawCandidate);
    const skipWords = new Set([
      'settings',
      'files',
      'google news',
      'modules',
      'doctor',
      'doctor mode',
      'office',
      'office mode',
      'backups',
    ]);
    if (candidate && !DOMAIN_LIKE_REGEX.test(rawCandidate) && !skipWords.has(candidate)) {
      const nextParams: DynamicDeviceParams = {
        action: 'open_app',
        app: candidate,
        query: '',
        button: '',
      };
      const resolvedUrl = resolveTargetUrlForParams(nextParams);
      if (resolvedUrl) {
        nextParams.targetUrl = resolvedUrl;
      }
      return nextParams;
    }
  }

  return null;
}

/**
 * Converts a matched web/search/maps/call launch action into standardized MacroDroid parameters
 * including the exact target URL so Android MacroDroid can open the app or link directly.
 */
export function buildDynamicParamsFromLaunchAction(
  action: AssistantLaunchAction,
): DynamicDeviceParams {
  if (action.dynamicParams) {
    return {
      ...action.dynamicParams,
      targetUrl: action.dynamicParams.targetUrl || action.url || undefined,
    };
  }
  const cleanSummary = action.summary
    .replace(/^(?:YouTube search|YouTube|Google search|Google|Directions to|News|Call|WhatsApp chat):\s*/i, '')
    .trim();

  switch (action.kind) {
    case 'youtube_search':
      return {
        action: 'play_media',
        app: 'youtube',
        query: cleanSummary,
        button: '',
        targetUrl: action.url,
      };
    case 'google_search':
      return {
        action: 'type',
        app: 'google',
        query: cleanSummary,
        button: '',
        targetUrl: action.url,
      };
    case 'maps_navigation':
      return {
        action: 'open_app',
        app: 'maps',
        query: cleanSummary,
        button: '',
        targetUrl: action.url,
      };
    case 'news_search':
      return {
        action: 'open_app',
        app: 'news',
        query: cleanSummary,
        button: '',
        targetUrl: action.url,
      };
    case 'whatsapp_chat':
      return {
        action: 'send_message',
        app: 'whatsapp',
        query: cleanSummary,
        button: 'Send',
        targetUrl: action.url,
      };
    case 'phone_call':
      return {
        action: 'open_app',
        app: 'phone',
        query: cleanSummary,
        button: 'Call',
        targetUrl: action.url,
      };
    default:
      return {
        action: 'open_app',
        app: 'browser',
        query: cleanSummary || action.url,
        button: '',
        targetUrl: action.url,
      };
  }
}

/**
 * Builds standard web/deep-link fallback actions so the user can also 1-tap open directly.
 */
export function buildFallbackLaunchAction(
  params: DynamicDeviceParams,
): AssistantLaunchAction | undefined {
  const app = normalizeAppName(params.app || '');
  const resolvedUrl = resolveTargetUrlForParams(params);
  if (!resolvedUrl) return undefined;

  const enrichedParams: DynamicDeviceParams = { ...params, targetUrl: resolvedUrl };

  if (app === 'youtube' || (params.action === 'play_media' && !app)) {
    return {
      kind: 'youtube_search',
      label: params.query ? 'Open YouTube / Launch Action Now' : 'Open YouTube Now',
      url: resolvedUrl,
      summary: params.query ? `YouTube: ${params.query}` : 'Open YouTube',
      dynamicParams: enrichedParams,
    };
  }
  if (app === 'whatsapp') {
    return {
      kind: 'whatsapp_chat',
      label: params.query ? 'Open WhatsApp Fallback' : 'Open WhatsApp Now',
      url: resolvedUrl,
      summary: params.recipient
        ? `WhatsApp ${params.recipient}: ${params.query || 'Open chat'}`
        : params.query
          ? `WhatsApp: ${params.query}`
          : 'Open WhatsApp',
      dynamicParams: enrichedParams,
    };
  }
  if (app === 'google' || (params.action === 'type' && !app && params.query)) {
    return {
      kind: 'google_search',
      label: params.query ? 'Open Google Search' : 'Open Google Now',
      url: resolvedUrl,
      summary: params.query ? `Google: ${params.query}` : 'Open Google',
      dynamicParams: enrichedParams,
    };
  }
  if (app === 'maps') {
    return {
      kind: 'maps_navigation',
      label: params.query ? 'Open Maps Search' : 'Open Google Maps',
      url: resolvedUrl,
      summary: params.query ? `Maps: ${params.query}` : 'Open Google Maps',
      dynamicParams: enrichedParams,
    };
  }
  if (app === 'news') {
    return {
      kind: 'news_search',
      label: params.query ? 'Open News Results' : 'Open Google News',
      url: resolvedUrl,
      summary: params.query ? `News: ${params.query}` : 'Open Google News',
      dynamicParams: enrichedParams,
    };
  }

  const displayName =
    APP_DISPLAY_NAMES[app] ||
    (app ? app.charAt(0).toUpperCase() + app.slice(1) : 'Action');

  return {
    kind: 'open_website',
    label: params.query ? `Open ${displayName} / Launch Now` : `Open ${displayName} Now`,
    url: resolvedUrl,
    summary: params.query ? `${displayName}: ${params.query}` : `Open ${displayName}`,
    dynamicParams: enrichedParams,
  };
}

/**
 * Builds the MacroDroid Webhook request URL.
 * Whenever opening a website, searching, or launching an app deep-link, passes ONLY
 * the clean target URL as the raw query string (`webhookUrl + "?" + targetUrl`) with
 * no `action=`, `app=`, or `url=` prefixes so MacroDroid's `{webhook_query_params}`
 * receives a direct `https://...` URL. Falls back to structured query params only for
 * non-URL device commands (e.g., Wi-Fi toggle, reminders, bare UI clicks).
 */
export function buildMacroDroidParameterizedUrl(
  baseWebhookUrl: string,
  params: DynamicDeviceParams,
): string {
  const cleanBase = baseWebhookUrl.trim().replace(/[?&]+$/, '');
  const parsed = new URL(cleanBase);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('MacroDroid Webhook URL must start with https:// or http://');
  }
  const targetUrl = resolveTargetUrlForParams(params);
  if (targetUrl) {
    return `${parsed.origin}${parsed.pathname}?${targetUrl}`;
  }
  parsed.searchParams.set('action', params.action);
  parsed.searchParams.set('app', params.app || '');
  parsed.searchParams.set('query', params.query || '');
  parsed.searchParams.set('button', params.button || '');
  if (params.recipient) {
    parsed.searchParams.set('recipient', params.recipient);
  }
  return parsed.toString();
}

export function describeDeviceParams(params: DynamicDeviceParams): string {
  if (params.action === 'reminder') {
    return `Reminder: ${params.query}`;
  }
  if (params.action === 'toggle_wifi') {
    return `Turn Wi-Fi ${params.query || 'toggle'}`;
  }
  if (params.action === 'play_media') {
    return `Play "${params.query}" in ${params.app || 'media app'}`;
  }
  if (params.action === 'send_message') {
    const target = params.recipient ? ` to ${params.recipient}` : '';
    return `Open ${params.app || 'app'} & send "${params.query}"${target}`;
  }
  if (params.action === 'click') {
    return params.app ? `Open ${params.app} & click "${params.button}"` : `Click "${params.button}"`;
  }
  if (params.action === 'type') {
    return params.app ? `Open ${params.app} & type "${params.query}"` : `Type "${params.query}"`;
  }
  return `Open ${params.app || 'app'}`;
}

function isMacroDroidCloudUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    return u.protocol === 'https:' && u.hostname.toLowerCase() === 'trigger.macrodroid.com';
  } catch {
    return false;
  }
}

/**
 * Dispatches dynamic parameterized action through VoxaOS's SSRF-protected server proxy
 * (zero CORS headers required server-to-server). If the proxy fails to reach upstream for a
 * MacroDroid Cloud URL, automatically falls back to browser GET mode: 'no-cors' so Chrome/Android
 * never stalls the trigger.
 */
export async function dispatchMacroDroidDynamic(
  baseWebhookUrl: string,
  params: DynamicDeviceParams,
  method: 'GET' | 'POST' = 'GET',
): Promise<{
  ok: boolean;
  status: number;
  statusText: string;
  responsePreview: string;
  dispatchedUrl: string;
  deliveryMode: 'proxy' | 'no-cors';
}> {
  const targetUrl = resolveTargetUrlForParams(params);
  const resolvedParams: DynamicDeviceParams = targetUrl
    ? { ...params, targetUrl }
    : params;
  const dispatchedUrl = buildMacroDroidParameterizedUrl(baseWebhookUrl, resolvedParams);

  // Trigger MacroDroid Cloud webhooks directly via GET mode: 'no-cors' so Chrome/Android
  // sends the exact `${webhookUrl}?${targetUrl}` string with zero double-encoding or extra `=` signs.
  if (isMacroDroidCloudUrl(dispatchedUrl) && method === 'GET') {
    await fetch(dispatchedUrl, { method: 'GET', mode: 'no-cors' });
    return {
      ok: true,
      status: 0,
      statusText: 'Sent (no-cors)',
      responsePreview: dispatchedUrl,
      dispatchedUrl,
      deliveryMode: 'no-cors',
    };
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 14000);
  try {
    const res = await fetch('/api/webhooks/execute', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: dispatchedUrl,
        method,
        payload:
          method === 'POST'
            ? {
                source: 'VoxaOS',
                action: resolvedParams.action,
                app: resolvedParams.app,
                query: resolvedParams.query,
                button: resolvedParams.button,
                ...(resolvedParams.recipient ? { recipient: resolvedParams.recipient } : {}),
                ...(targetUrl ? { url: targetUrl } : {}),
                timestamp: new Date().toISOString(),
              }
            : undefined,
      }),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `MacroDroid request failed (${res.status}).`);
    }
    return {
      ok: Boolean(data.ok),
      status: Number(data.status ?? 0),
      statusText: String(data.statusText ?? ''),
      responsePreview: String(data.responsePreview ?? ''),
      dispatchedUrl,
      deliveryMode: 'proxy',
    };
  } catch (err) {
    if (isMacroDroidCloudUrl(dispatchedUrl)) {
      await fetch(dispatchedUrl, { method: 'GET', mode: 'no-cors' });
      return {
        ok: true,
        status: 0,
        statusText: 'Sent (no-cors)',
        responsePreview: 'Dispatched via browser GET (no-cors) fallback.',
        dispatchedUrl,
        deliveryMode: 'no-cors',
      };
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('MacroDroid webhook request timed out.');
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

export interface ParsedScheduledVoiceCommand {
  scheduledForIso: string;
  innerCommand: string;
  title: string;
  params: DynamicDeviceParams;
  fallbackUrl?: string;
}

function buildTargetDateFromClock(hourRaw: number, minuteRaw: number, meridiem?: string, nowMs = Date.now()): Date {
  let hour = hourRaw;
  const minute = Math.min(59, Math.max(0, minuteRaw));
  if (meridiem) {
    const m = meridiem.toLowerCase();
    if (m === 'pm' && hour < 12) hour += 12;
    if (m === 'am' && hour === 12) hour = 0;
  }
  const target = new Date(nowMs);
  target.setSeconds(0, 0);
  target.setHours(hour, minute, 0, 0);
  if (target.getTime() <= nowMs + 1000) {
    target.setDate(target.getDate() + 1);
  }
  return target;
}

function parseInnerScheduledAction(innerRaw: string): {
  params: DynamicDeviceParams;
  title: string;
  fallbackUrl?: string;
} {
  const cleanInner = cleanSegment(innerRaw);
  const remindStrip = cleanInner.match(/^remind\s+me\s+(?:to\s+|about\s+|that\s+)?(.+)$/i);
  if (remindStrip?.[1]) {
    const reminderText = cleanSegment(remindStrip[1]);
    return {
      params: { action: 'reminder', app: '', query: reminderText, button: '' },
      title: `Remind: ${reminderText}`,
    };
  }
  const dynamic = parseDynamicDeviceCommand(cleanInner);
  if (dynamic) {
    const fallback = buildFallbackLaunchAction(dynamic);
    return {
      params: dynamic,
      title: describeDeviceParams(dynamic),
      fallbackUrl: fallback?.url,
    };
  }
  return {
    params: { action: 'reminder', app: '', query: cleanInner, button: '' },
    title: cleanInner,
  };
}

/**
 * Parses timed voice commands like:
 * - "At 4:00 PM open Claude and send Hi"
 * - "In 10 minutes remind me to call Ali"
 * - "Remind me in 5 minutes to drink water"
 * - "Open YouTube and play naat in 2 minutes"
 */
export function parseScheduledVoiceCommand(
  rawText: string,
  nowMs = Date.now(),
): ParsedScheduledVoiceCommand | null {
  const text = rawText.trim();
  if (!text) return null;

  // Pattern A: "In <N> <seconds|minutes|hours> <command>"
  const inFront = text.match(
    /^(?:in|after)\s+(\d+)\s*(s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours)\s*[,:]?\s+(.+)$/i,
  );
  if (inFront?.[1] && inFront[2] && inFront[3]) {
    const amount = Number(inFront[1]);
    if (amount > 0 && amount <= 10080) {
      const unit = inFront[2].toLowerCase();
      const mult = unit.startsWith('h') ? 3600_000 : unit.startsWith('m') ? 60_000 : 1000;
      const target = new Date(nowMs + amount * mult);
      const parsed = parseInnerScheduledAction(inFront[3]);
      return { scheduledForIso: target.toISOString(), innerCommand: cleanSegment(inFront[3]), ...parsed };
    }
  }

  // Pattern B: "Remind me in <N> <unit> (to) <text>"
  const remindIn = text.match(
    /^remind\s+me\s+in\s+(\d+)\s*(s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours)\s+(?:to\s+|about\s+|that\s+)?(.+)$/i,
  );
  if (remindIn?.[1] && remindIn[2] && remindIn[3]) {
    const amount = Number(remindIn[1]);
    if (amount > 0 && amount <= 10080) {
      const unit = remindIn[2].toLowerCase();
      const mult = unit.startsWith('h') ? 3600_000 : unit.startsWith('m') ? 60_000 : 1000;
      const target = new Date(nowMs + amount * mult);
      const msg = cleanSegment(remindIn[3]);
      return {
        scheduledForIso: target.toISOString(),
        innerCommand: `remind me to ${msg}`,
        title: `Remind: ${msg}`,
        params: { action: 'reminder', app: '', query: msg, button: '' },
      };
    }
  }

  // Pattern C: "At <H>(:<MM>)? (am|pm)? <command>"
  const atFront = text.match(/^at\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*[,:]?\s+(.+)$/i);
  if (atFront?.[1] && atFront[4]) {
    const hour = Number(atFront[1]);
    const minute = atFront[2] ? Number(atFront[2]) : 0;
    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      const target = buildTargetDateFromClock(hour, minute, atFront[3], nowMs);
      const parsed = parseInnerScheduledAction(atFront[4]);
      return { scheduledForIso: target.toISOString(), innerCommand: cleanSegment(atFront[4]), ...parsed };
    }
  }

  // Pattern D: "Remind me at <H>(:<MM>)? (am|pm)? (to) <text>"
  const remindAt = text.match(
    /^remind\s+me\s+at\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s+(?:to\s+|about\s+|that\s+)?(.+)$/i,
  );
  if (remindAt?.[1] && remindAt[4]) {
    const hour = Number(remindAt[1]);
    const minute = remindAt[2] ? Number(remindAt[2]) : 0;
    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      const target = buildTargetDateFromClock(hour, minute, remindAt[3], nowMs);
      const msg = cleanSegment(remindAt[4]);
      return {
        scheduledForIso: target.toISOString(),
        innerCommand: `remind me to ${msg}`,
        title: `Remind: ${msg}`,
        params: { action: 'reminder', app: '', query: msg, button: '' },
      };
    }
  }

  // Pattern E: "<command> at <H>(:<MM>)? (am|pm)?"
  const atEnd = text.match(/^(.+?)\s+at\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i);
  if (atEnd?.[1] && atEnd[2] && atEnd[4]) {
    const hour = Number(atEnd[2]);
    const minute = atEnd[3] ? Number(atEnd[3]) : 0;
    if (hour >= 1 && hour <= 12 && minute >= 0 && minute <= 59) {
      const target = buildTargetDateFromClock(hour, minute, atEnd[4], nowMs);
      const parsed = parseInnerScheduledAction(atEnd[1]);
      return { scheduledForIso: target.toISOString(), innerCommand: cleanSegment(atEnd[1]), ...parsed };
    }
  }

  // Pattern F: "<command> in <N> <unit>"
  const inEnd = text.match(
    /^(.+?)\s+in\s+(\d+)\s*(s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours)$/i,
  );
  if (inEnd?.[1] && inEnd[2] && inEnd[3]) {
    const amount = Number(inEnd[2]);
    if (amount > 0 && amount <= 10080) {
      const unit = inEnd[3].toLowerCase();
      const mult = unit.startsWith('h') ? 3600_000 : unit.startsWith('m') ? 60_000 : 1000;
      const target = new Date(nowMs + amount * mult);
      const parsed = parseInnerScheduledAction(inEnd[1]);
      return { scheduledForIso: target.toISOString(), innerCommand: cleanSegment(inEnd[1]), ...parsed };
    }
  }

  return null;
}

export function formatCountdown(targetIso: string, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((new Date(targetIso).getTime() - nowMs) / 1000));
  if (diffSec === 0) return 'Due now';
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
