import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ChangeEvent, type CSSProperties, type ReactNode } from 'react';
import PaperCurlCarousel, { type PaperCurlItem } from '@/components/ui/paper-curl-carousel';
import { DEFAULT_DECK, DEFAULT_DECK_VERSION } from '@/components/presentation/default-deck';
import SlideEditor from '@/components/presentation/slide-editor';
import SlideOrder from '@/components/presentation/slide-order';
import {
  CARD_BASE_SIZE,
  cardSide,
  cloneSlideDraft,
  type SlideDraft,
} from '@/components/presentation/editor-capture';
import { isWarmed, warmSlides } from '@/components/presentation/slide-preload';
import {
  exportDeckJson,
  importDeckJson,
  loadDeck,
  saveDeck,
} from '@/components/presentation/deck-storage';
import {
  exportHtml,
  exportPdf,
  exportPngZip,
  exportPptx,
  type ExportProgress,
} from '@/components/presentation/deck-export';
import { downloadSlidevMarkdown } from '@/components/presentation/slidev-export';
import { SLIDEV_HINT, importImageFiles, importMarkdownFile } from '@/components/presentation/deck-import';
import {
  DEFAULT_RELAY_BROKER,
  audienceUrl,
  createRoomCode,
  getRelayBrokerUrl,
  isLocalHost,
  isRelayBrokerCustom,
  randomId,
  remoteUrl,
  setRelayBrokerUrl,
  startAudienceHost,
  startHost,
  AUDIENCE_MAX_OPTIONS,
  AUDIENCE_MAX_POLLS,
  DEFAULT_REMOTE_CAPABILITIES,
  normalizeRemoteCapabilities,
  type AudienceHostHandle,
  type AudiencePoll,
  type AudienceState,
  type HostHandle,
  type RemoteCanvasPayload,
  type RemoteCapabilities,
  type RemoteCommand,
  type RemoteFilePayload,
  type RemoteLaser,
  type RemoteNetwork,
  type RemoteSnapshot,
  type RemoteStroke,
  type RemoteText,
  type RemoteView,
} from '@/components/presentation/slide-remote';
import {
  PRESENTER_CHANNEL,
  formatClock,
  type PresenterItem,
  type PresenterMessage,
} from '@/components/presentation/presenter-sync';
import { usePresentationRecorder } from '@/components/presentation/use-presentation-recorder';
import {
  collabRoomFromSearch,
  collabUrl,
  startCollab,
  type CollabHandle,
  type CollabPeer,
  type CollabStatus,
} from '@/components/presentation/deck-collab';
import '@/components/presentation/presenter.css';
import '@/components/presentation/audience-polls.css';

const SlideCanvas = lazy(() => import('@/components/presentation/slide-canvas'));
import type { SlideCanvasHandle } from '@/components/presentation/slide-canvas';
import type { RevealDeckHandle } from '@/components/presentation/reveal-deck';

const Whiteboard = lazy(() => import('@/components/presentation/whiteboard'));

const RevealDeck = lazy(() => import('@/components/presentation/reveal-deck'));

const CodeRunnerPanel = lazy(() => import('@/components/presentation/code-runner-panel'));

export type PresentationDeckProps = {
  items: PaperCurlItem[];
  onClose: () => void;
  
  loading?: { done: number; total: number } | null;
  
  error?: string | null;
  onRetry?: () => void;
};

const INTERVALS = [3000, 5000, 8000, 10000, 15000, 20000] as const;
type Interval = (typeof INTERVALS)[number];

const STORAGE = {
  enabled: 'slides-autoplay-ms',
  interval: 'slides-autoplay-interval',
} as const;

type Prefs = { auto: boolean; interval: Interval };

const THEMES = [
  { id: 'escuro', label: 'Escuro' },
  { id: 'claro', label: 'Claro' },
  { id: 'contraste', label: 'Alto contraste' },
  { id: 'azul', label: 'Azul institucional' },
] as const;

type ThemeId = (typeof THEMES)[number]['id'];

const THEME_STORAGE = 'slides-theme';
const ANALYTICS_STORAGE = 'slides-analytics-v1';
const ANALYTICS_MAX_ENTRIES = 500;
const MIN_TRACKED_MS = 1000;

type SlideStat = { ms: number; visits: number };
type AnalyticsMap = Record<string, SlideStat>;

function isTheme(value: string | null): value is ThemeId {
  return value !== null && THEMES.some((theme) => theme.id === value);
}

function loadTheme(): ThemeId {
  try {
    const stored = localStorage.getItem(THEME_STORAGE);
    if (isTheme(stored)) return stored;
  } catch {

  }
  return 'escuro';
}

function parseStat(value: unknown): SlideStat | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as { ms?: unknown; visits?: unknown };
  const ms = Number(raw.ms);
  if (!Number.isFinite(ms) || ms < 0) return null;
  const visits = Number(raw.visits);
  return {
    ms: Math.round(ms),
    visits: Number.isFinite(visits) ? Math.max(1, Math.round(visits)) : 1,
  };
}

function loadAnalytics(): AnalyticsMap {
  try {
    const stored = localStorage.getItem(ANALYTICS_STORAGE);
    if (!stored) return {};
    const parsed: unknown = JSON.parse(stored);
    if (!parsed || typeof parsed !== 'object') return {};
    const result: AnalyticsMap = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      const stat = parseStat(value);
      if (stat) result[key] = stat;
    }
    return result;
  } catch {
    return {};
  }
}

function pruneAnalytics(map: AnalyticsMap): AnalyticsMap {
  const entries = Object.entries(map);
  if (entries.length <= ANALYTICS_MAX_ENTRIES) return map;
  const kept = entries.sort((a, b) => b[1].ms - a[1].ms).slice(0, ANALYTICS_MAX_ENTRIES);
  return Object.fromEntries(kept);
}

function saveAnalytics(map: AnalyticsMap): void {
  try {
    localStorage.setItem(ANALYTICS_STORAGE, JSON.stringify(pruneAnalytics(map)));
  } catch {

  }
}

function slideKeyOf(item: PaperCurlItem | undefined, position: number): string {
  if (!item) return `index:${position}`;
  if (item.id) return `id:${item.id}`;
  if (item.title) return `title:${item.title}`;
  if (item.caption) return `caption:${item.caption}`;
  return `index:${position}`;
}

function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (value: number): string => String(value).padStart(2, '0');
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
}

async function writeClipboard(text: string): Promise<void> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
  } catch {
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.top = '-1000px';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  try {
    document.execCommand('copy');
  } catch {
  }
  document.body.removeChild(area);
}

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function base64ToBlob(data: string, type: string): Blob {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: type || 'application/octet-stream' });
}



let deckCache: PaperCurlItem[] = DEFAULT_DECK;

function isInterval(value: number): value is Interval {
  return (INTERVALS as readonly number[]).includes(value);
}

function loadPrefs(): Prefs {
  let auto = false;
  let interval: Interval = 5000;
  try {
    const rawInterval = Number(localStorage.getItem(STORAGE.interval));
    if (isInterval(rawInterval)) interval = rawInterval;
    const rawEnabled = Number(localStorage.getItem(STORAGE.enabled));
    if (isInterval(rawEnabled) && rawEnabled > 0) {
      auto = true;
      interval = rawEnabled;
    }
  } catch {
    
  }
  return { auto, interval };
}



const TIMER_STORAGE = 'slides-timer-config';
const TIMER_MIN_MINUTES = 1;
const TIMER_MAX_MINUTES = 180;
const TIMER_PRESETS = [5, 10, 15, 25, 45] as const;
type TimerMode = 'up' | 'down';
type TimerConfig = { enabled: boolean; mode: TimerMode; minutes: number };
const DEFAULT_TIMER_CONFIG: TimerConfig = { enabled: false, mode: 'up', minutes: 10 };
const JUMP_MAX_DIGITS = 4;

type ExportKind = 'pdf' | 'png' | 'pptx' | 'html';

const EXPORT_LABELS: Record<ExportKind, string> = {
  pdf: 'PDF',
  png: 'PNG',
  pptx: 'PPTX',
  html: 'HTML',
};

function loadTimerConfig(): TimerConfig {
  try {
    const raw = localStorage.getItem(TIMER_STORAGE);
    if (!raw) return DEFAULT_TIMER_CONFIG;
    const parsed = JSON.parse(raw) as Partial<TimerConfig>;
    const mode: TimerMode = parsed.mode === 'down' ? 'down' : 'up';
    const minutes = Number(parsed.minutes);
    return {
      enabled: parsed.enabled === true,
      mode,
      minutes: Number.isFinite(minutes)
        ? Math.min(TIMER_MAX_MINUTES, Math.max(TIMER_MIN_MINUTES, Math.round(minutes)))
        : DEFAULT_TIMER_CONFIG.minutes,
    };
  } catch {
    return DEFAULT_TIMER_CONFIG;
  }
}


function initialIndexFromUrl(): number {
  const fromHash = /(?:^|[#&])slide=(\d+)/.exec(window.location.hash);
  const fromQuery = new URLSearchParams(window.location.search).get('slide');
  const raw = fromHash ? fromHash[1] : fromQuery;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed - 1 : 0;
}

const ICON_MONITOR = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="2" y="3" width="20" height="14" rx="2" />
    <path d="M8 21h8M12 17v4" />
  </svg>
);

const ICON_CLOCK = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </svg>
);

const ICON_PLAY = (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M8 5.5v13l11-6.5z" />
  </svg>
);

const ICON_PAUSE = (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <rect x="7" y="5" width="3.6" height="14" rx="1.2" />
    <rect x="13.4" y="5" width="3.6" height="14" rx="1.2" />
  </svg>
);

const ICON_RESET = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 12a9 9 0 1 0 3-6.7" />
    <path d="M3 4v5h5" />
  </svg>
);

const ICON_EXPAND = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M8 3H5a2 2 0 0 0-2 2v3" />
    <path d="M21 8V5a2 2 0 0 0-2-2h-3" />
    <path d="M3 16v3a2 2 0 0 0 2 2h3" />
    <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
  </svg>
);
const ICON_CLOSE = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M18 6 6 18" />
    <path d="m6 6 12 12" />
  </svg>
);

const ICON_PANEL = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M9 4v16" />
  </svg>
);

const ICON_UPLOAD = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <path d="M14 2v6h6" />
    <path d="M12 18v-6" />
    <path d="m9 15 3-3 3 3" />
  </svg>
);

const ICON_IMPORT = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3v12" />
    <path d="m7 10 5 5 5-5" />
    <path d="M5 21h14" />
  </svg>
);

const ICON_PLUS = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 5v14" />
    <path d="M5 12h14" />
  </svg>
);

const ICON_PENCIL = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
  </svg>
);

const ICON_LAYERS = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m12 2 9 5-9 5-9-5 9-5Z" />
    <path d="m3 12 9 5 9-5" />
    <path d="m3 17 9 5 9-5" />
  </svg>
);

const ICON_SCRIPT = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" />
    <path d="M8 8h8M8 12h8M8 16h5" />
  </svg>
);

const ICON_WHITEBOARD = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="2" y="4" width="20" height="13" rx="2" />
    <path d="M8 21h8M12 17v4" />
    <path d="M7 12.5 10 9l4 3.5" />
  </svg>
);

const ICON_CODE = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m8 6-6 6 6 6" />
    <path d="m16 6 6 6-6 6" />
    <path d="m13 3-2 18" />
  </svg>
);

const ICON_RUN = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="2" y="4" width="20" height="16" rx="2" />
    <path d="m7 9 3 3-3 3" />
    <path d="M13 15h4" />
  </svg>
);

const ICON_DOWNLOAD = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <path d="m7 10 5 5 5-5" />
    <path d="M12 15V3" />
  </svg>
);

const ICON_JSON_IN = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <path d="M14 2v6h6" />
    <path d="M10 12a2 2 0 0 0-2 2 2 2 0 0 0 2 2" />
    <path d="M14 12a2 2 0 0 1 2 2 2 2 0 0 1-2 2" />
  </svg>
);

const ICON_QR = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="3" width="7" height="7" rx="1" />
    <rect x="14" y="3" width="7" height="7" rx="1" />
    <rect x="3" y="14" width="7" height="7" rx="1" />
    <path d="M14 14h3v3h-3zM20 14h1M14 20h1M18 18h3v3h-3z" />
  </svg>
);

const ICON_GEAR = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
  </svg>
);

const ICON_PALETTE = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3a9 9 0 1 0 0 18h1.5a2.5 2.5 0 0 0 0-5H13a2 2 0 0 1 0-4h4a4 4 0 0 0 4-4c0-2.8-4-5-9-5Z" />
    <circle cx="7.5" cy="10.5" r="1" />
    <circle cx="10" cy="6.5" r="1" />
    <circle cx="15" cy="6.5" r="1" />
  </svg>
);

const ICON_HELP = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2.5-3 4" />
    <path d="M12 17h.01" />
  </svg>
);

const ICON_CHART = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 3v18h18" />
    <rect x="7" y="11" width="3" height="7" rx="1" />
    <rect x="12" y="7" width="3" height="11" rx="1" />
    <rect x="17" y="13" width="3" height="5" rx="1" />
  </svg>
);

const ICON_CHECK = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m5 12 4 4L19 6" />
  </svg>
);

const ICON_RECORD = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="4" fill="currentColor" stroke="none" />
  </svg>
);

const ICON_PEOPLE = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="9" cy="8" r="3" />
    <path d="M2 20a7 7 0 0 1 14 0" />
    <path d="M17 5a3 3 0 0 1 0 6" />
    <path d="M19 20a6 6 0 0 0-3-5" />
  </svg>
);

const ICON_COLLAB = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="8" cy="9" r="2.6" />
    <circle cx="16" cy="9" r="2.6" />
    <path d="M3 19a5 5 0 0 1 8.4-3.7" />
    <path d="M13 15.6A5 5 0 0 1 21 19" />
    <path d="M10.6 12.2h2.8" />
  </svg>
);


const AUDIENCE_POLL_STORAGE = 'slides-audience-polls';

const COLLAB_NAME_STORAGE = 'slides-collab-name';

type CollabState = {
  active: boolean;
  room: string;
  status: CollabStatus;
  peers: CollabPeer[];
};

function loadCollabName(): string {
  try {
    const stored = localStorage.getItem(COLLAB_NAME_STORAGE);
    if (stored && stored.trim()) return stored.trim().slice(0, 40);
  } catch {

  }
  return 'Convidado';
}

const REMOTE_CAPS_STORAGE = 'slides-remote-caps';

function loadRemoteCaps(): RemoteCapabilities {
  try {
    const raw = localStorage.getItem(REMOTE_CAPS_STORAGE);
    if (!raw) return { ...DEFAULT_REMOTE_CAPABILITIES };
    return normalizeRemoteCapabilities(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_REMOTE_CAPABILITIES };
  }
}

function saveRemoteCaps(caps: RemoteCapabilities): void {
  try {
    localStorage.setItem(REMOTE_CAPS_STORAGE, JSON.stringify(caps));
  } catch {

  }
}

const REMOTE_CAP_LABELS: Array<[keyof RemoteCapabilities, string]> = [
  ['nav', 'Navegação (anterior / próximo)'],
  ['laser', 'Laser'],
  ['draw', 'Rabisco para desenhar'],
  ['teleprompter', 'Teleprompter e notas'],
  ['text', 'Enviar texto ou link'],
  ['file', 'Enviar arquivo'],
  ['video', 'Controle de vídeo'],
  ['canvas', 'Visualizar quadro'],
  ['auto', 'Avanço automático'],
  ['fullscreen', 'Botão de tela cheia'],
  ['close', 'Botão sair'],
];

function sanitizeStoredPoll(raw: unknown): AudiencePoll | null {
  if (!raw || typeof raw !== 'object') return null;
  const poll = raw as Partial<AudiencePoll>;
  if (typeof poll.question !== 'string' || !Array.isArray(poll.options)) return null;
  const options = poll.options
    .filter((option) => typeof option === 'string' && option.trim().length > 0)
    .slice(0, AUDIENCE_MAX_OPTIONS)
    .map((option) => option.trim().slice(0, 120));
  if (options.length < 2) return null;
  return {
    id: typeof poll.id === 'string' && poll.id ? poll.id : `poll-${Date.now().toString(36)}-${randomId()}`,
    question: poll.question.slice(0, 300),
    options,
    open: !!poll.open,
  };
}

function loadAudiencePolls(): AudiencePoll[] {
  try {
    const raw = localStorage.getItem(AUDIENCE_POLL_STORAGE);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { polls?: unknown; poll?: unknown };
    const list = Array.isArray(parsed?.polls) ? parsed.polls : parsed?.poll ? [parsed.poll] : [];
    return list
      .map(sanitizeStoredPoll)
      .filter((poll): poll is AudiencePoll => !!poll)
      .slice(0, AUDIENCE_MAX_POLLS);
  } catch {
    return [];
  }
}

function saveAudiencePolls(polls: AudiencePoll[]): void {
  try {
    if (polls.length === 0) localStorage.removeItem(AUDIENCE_POLL_STORAGE);
    else localStorage.setItem(AUDIENCE_POLL_STORAGE, JSON.stringify({ polls }));
  } catch {
  }
}

type SidebarActionProps = {
  icon: ReactNode;
  label: string;
  hint?: string;
  active?: boolean;
  disabled?: boolean;
  badge?: ReactNode;
  onClick?: () => void;
  expanded?: boolean;
  popup?: 'menu' | 'dialog';
  shortcut?: string;
  tone?: 'accent' | 'danger';
};

function SidebarAction({
  icon,
  label,
  hint,
  active = false,
  disabled = false,
  badge,
  onClick,
  expanded,
  popup,
  shortcut,
  tone,
}: SidebarActionProps) {
  return (
    <button
      type="button"
      className={
        'studio-action' +
        (active ? ' is-active' : '') +
        (tone ? ` is-${tone}` : '')
      }
      onClick={onClick}
      disabled={disabled}
      aria-label={hint ? `${label}. ${hint}` : label}
      aria-expanded={expanded}
      aria-haspopup={popup}
      aria-keyshortcuts={shortcut}
      title={hint ? `${label} — ${hint}` : label}
    >
      <span className="studio-action-icon" aria-hidden="true">
        {icon}
      </span>
      <span className="studio-action-label">{label}</span>
      {shortcut ? (
        <kbd className="studio-action-kbd" aria-hidden="true">
          {shortcut}
        </kbd>
      ) : null}
      {badge ? <span className="studio-action-badge">{badge}</span> : null}
    </button>
  );
}

export default function PresentationDeck({
  items,
  onClose,
  loading = null,
  error = null,
  onRetry,
}: PresentationDeckProps) {
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs);
  const [index, setIndex] = useState(initialIndexFromUrl);
  const [deck, setDeck] = useState<PaperCurlItem[]>(() => deckCache);
  const [mediaReady, setMediaReady] = useState<boolean>(() => deckCache.every((item) => isWarmed(item.src)));
  const [warming, setWarming] = useState<{ done: number; total: number } | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editingDraft, setEditingDraft] = useState<SlideDraft | null>(null);
  const [orderOpen, setOrderOpen] = useState(false);
  const [playerOpen, setPlayerOpen] = useState(false);
  const [canvasOpen, setCanvasOpen] = useState(false);
  const [whiteboardOpen, setWhiteboardOpen] = useState(false);
  const [revealOpen, setRevealOpen] = useState(false);
  const [runnerOpen, setRunnerOpen] = useState(false);
  const [importing, setImporting] = useState<{ done: number; total: number; label?: string } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState<{ done: number; total: number; label: string } | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState<boolean>(() => deckCache === DEFAULT_DECK);
  const [remoteOpen, setRemoteOpen] = useState(false);
  const [remoteCode, setRemoteCode] = useState('');
  const [remoteQr, setRemoteQr] = useState('');
  const [remotePeers, setRemotePeers] = useState(0);
  const [remoteError, setRemoteError] = useState<string | null>(null);
  const [remoteHint, setRemoteHint] = useState<string | null>(null);
  const [remoteNet, setRemoteNet] = useState<RemoteNetwork>('local');
  const [brokerOpen, setBrokerOpen] = useState(false);
  const [brokerDraft, setBrokerDraft] = useState(() =>
    isRelayBrokerCustom() ? getRelayBrokerUrl() : '',
  );
  const [brokerNotice, setBrokerNotice] = useState<string | null>(null);
  const [audienceNet, setAudienceNet] = useState<RemoteNetwork>('relay');
  const [audienceOpen, setAudienceOpen] = useState(false);
  const [audienceActive, setAudienceActive] = useState(false);
  const [audiencePeers, setAudiencePeers] = useState(0);
  const [audienceQr, setAudienceQr] = useState('');
  const [audienceError, setAudienceError] = useState<string | null>(null);
  const [audienceTab, setAudienceTab] = useState<'remote' | 'audience'>('remote');
  const [audienceCode, setAudienceCode] = useState('');
  const [audienceState, setAudienceState] = useState<AudienceState | null>(null);
  const [audiencePolls, setAudiencePolls] = useState<AudiencePoll[]>(loadAudiencePolls);
  const [pollEditing, setPollEditing] = useState(false);
  const [pollEditingId, setPollEditingId] = useState<string | null>(null);
  const [pollDraftQuestion, setPollDraftQuestion] = useState('');
  const [pollDraftOptions, setPollDraftOptions] = useState<string[]>(['', '']);
  const [remoteCaps, setRemoteCaps] = useState<RemoteCapabilities>(loadRemoteCaps);
  const [remoteOptionsOpen, setRemoteOptionsOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      if (window.innerWidth < 900) return true;
      return localStorage.getItem('slides-studio-collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [audienceCopied, setAudienceCopied] = useState(false);
  const [collab, setCollab] = useState<CollabState>(() => {
    const room = collabRoomFromSearch(window.location.search).toUpperCase();
    return { active: room.length > 0, room, status: 'off', peers: [] };
  });
  const [collabOpen, setCollabOpen] = useState(false);
  const [collabName, setCollabName] = useState(loadCollabName);
  const [collabJoinCode, setCollabJoinCode] = useState('');
  const [collabQr, setCollabQr] = useState('');
  const [collabCopied, setCollabCopied] = useState(false);
  const [collabError, setCollabError] = useState<string | null>(null);

  
  const [overlayMode, setOverlayMode] = useState<'black' | 'white' | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [overviewOpen, setOverviewOpen] = useState(false);
  const [jumpBuffer, setJumpBuffer] = useState('');
  const [laserOn, setLaserOn] = useState(false);
  const [remoteText, setRemoteText] = useState<string | null>(null);
  const [remoteFileNotice, setRemoteFileNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [nextThumb, setNextThumb] = useState<string | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerConfig, setTimerConfig] = useState<TimerConfig>(loadTimerConfig);
  const [timerDraftMode, setTimerDraftMode] = useState<TimerMode>(timerConfig.mode);
  const [timerDraftMinutes, setTimerDraftMinutes] = useState<number>(timerConfig.minutes);
  const [timerOpen, setTimerOpen] = useState(false);
  const [theme, setTheme] = useState<ThemeId>(loadTheme);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [metricsOpen, setMetricsOpen] = useState(false);
  const [analytics, setAnalytics] = useState<AnalyticsMap>(loadAnalytics);
  const recorder = usePresentationRecorder();
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const filmstripRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const deckFileInputRef = useRef<HTMLInputElement | null>(null);
  const mdFileInputRef = useRef<HTMLInputElement | null>(null);
  const imageFileInputRef = useRef<HTMLInputElement | null>(null);
  const importMenuRef = useRef<HTMLDivElement | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const themeMenuRef = useRef<HTMLDivElement | null>(null);
  const analyticsRef = useRef<AnalyticsMap>(analytics);
  const enteredAtRef = useRef<number>(Date.now());
  const visitedKeyRef = useRef<string | null>(null);
  const deckRef = useRef<PaperCurlItem[]>(deck);
  const saveTimer = useRef<number | null>(null);
  const seeded = useRef(deckCache.length > 0);
  const remoteHost = useRef<HostHandle | null>(null);
  const audienceHost = useRef<AudienceHostHandle | null>(null);
  const audiencePollsRef = useRef<AudiencePoll[]>(audiencePolls);
  const remoteCapsRef = useRef<RemoteCapabilities>(remoteCaps);
  const remoteCommand = useRef<(command: RemoteCommand) => void>(() => undefined);
  const remoteCanvas = useRef<() => void>(() => undefined);
  const canvasHandle = useRef<SlideCanvasHandle | null>(null);
  const revealHandle = useRef<RevealDeckHandle | null>(null);
  const pendingView = useRef<RemoteView | null>(null);
  const timerBaseRef = useRef(0);
  const timerStartedRef = useRef<number | null>(null);
  const presenterChannel = useRef<BroadcastChannel | null>(null);
  const presenterData = useRef<{
    items: PresenterItem[];
    index: number;
    total: number;
    auto: boolean;
    elapsedMs: number;
  }>({ items: [], index: 0, total: 0, auto: false, elapsedMs: 0 });
  const laserRef = useRef<HTMLDivElement | null>(null);
  const remoteLaserLayerRef = useRef<HTMLDivElement | null>(null);
  const remoteLaserNodes = useRef<Map<string, HTMLDivElement>>(new Map());
  const remoteLaserTimers = useRef<Map<string, number>>(new Map());
  const nextThumbRef = useRef<string | null>(null);
  const remoteTextTimer = useRef<number | null>(null);
  const telestratorRef = useRef<HTMLCanvasElement | null>(null);
  const strokesRef = useRef<RemoteStroke[]>([]);
  const remoteFileTimer = useRef<number | null>(null);
  const collabHandleRef = useRef<CollabHandle | null>(null);
  const remoteDeckRef = useRef<PaperCurlItem[] | null>(null);
  const collabNameRef = useRef(collabName);

  deckRef.current = deck;
  audiencePollsRef.current = audiencePolls;
  remoteCapsRef.current = remoteCaps;
  collabNameRef.current = collabName;

  const total = deck.length;
  const currentItem = deck[index];
  const autoplay = prefs.auto && total > 1 ? prefs.interval : 0;
  const ready = total > 0 && mediaReady;
  const audienceQuestions = audienceState?.questions ?? [];
  const audienceVoteCounts = audienceState?.votes ?? {};
  const pollDraftReady =
    pollDraftQuestion.trim().length > 0 &&
    pollDraftOptions.filter((option) => option.trim().length > 0).length >= 2;

  const commitDeck = useCallback((next: PaperCurlItem[]): void => {
    deckCache = next;
    setDeck(next);
  }, []);

  const recordTime = useCallback((key: string, deltaMs: number): void => {
    if (deltaMs < MIN_TRACKED_MS) return;
    setAnalytics((current) => {
      const prev = current[key] ?? { ms: 0, visits: 0 };
      const next = { ...current, [key]: { ...prev, ms: prev.ms + deltaMs } };
      analyticsRef.current = next;
      return next;
    });
  }, []);

  const recordVisit = useCallback((key: string): void => {
    setAnalytics((current) => {
      const prev = current[key] ?? { ms: 0, visits: 0 };
      const next = { ...current, [key]: { ...prev, visits: prev.visits + 1 } };
      analyticsRef.current = next;
      return next;
    });
  }, []);

  const flushCurrentStats = useCallback((): void => {
    const key = visitedKeyRef.current;
    if (!key) return;
    const now = Date.now();
    recordTime(key, now - enteredAtRef.current);
    enteredAtRef.current = now;
  }, [recordTime]);

  useEffect(() => {
    if (deckCache !== DEFAULT_DECK) {
      setRestoring(false);
      return;
    }
    const buildKey = 'slides-deck-build';
    let storedBuild: string | null = null;
    try {
      storedBuild = localStorage.getItem(buildKey);
    } catch {
      storedBuild = null;
    }
    if (storedBuild !== DEFAULT_DECK_VERSION) {
      try {
        localStorage.setItem(buildKey, DEFAULT_DECK_VERSION);
      } catch {

      }
      setRestoring(false);
      return;
    }
    let alive = true;
    void loadDeck().then((saved) => {
      if (!alive) return;
      if (saved && saved.length > 0) {
        commitDeck(saved);
        seeded.current = true;
      }
      setRestoring(false);
    });
    return () => {
      alive = false;
    };
  }, [commitDeck]);

  useEffect(() => {
    if (restoring) return;
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = null;
      void saveDeck(deckRef.current);
    }, 600);
  }, [deck, restoring]);

  useEffect(() => {
    return () => {
      if (saveTimer.current !== null) {
        window.clearTimeout(saveTimer.current);
        saveTimer.current = null;
        void saveDeck(deckRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let alive = true;
    const sources = deck.flatMap((item) => [
      item.src,
      ...(item.diagrams ?? []).map((diagram) => ('src' in diagram ? diagram.src : '')),
    ]);
    if (sources.every((src) => isWarmed(src))) {
      setWarming(null);
      setMediaReady(true);
      return;
    }
    setMediaReady(false);
    void warmSlides(sources, (done, count) => {
      if (alive) setWarming({ done, total: count });
    }).then(() => {
      if (!alive) return;
      setWarming(null);
      setMediaReady(true);
    });
    return () => {
      alive = false;
    };
  }, [deck]);

  
  
  useEffect(() => {
    if (!seeded.current && items.length > 0) {
      seeded.current = true;
      commitDeck(items);
    }
  }, [items, commitDeck]);

  
  useEffect(() => {
    setIndex((current) => Math.min(current, Math.max(0, total - 1)));
  }, [total]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE.enabled, String(prefs.auto ? prefs.interval : 0));
      localStorage.setItem(STORAGE.interval, String(prefs.interval));
    } catch {
      
    }
  }, [prefs]);

  useEffect(() => {
    try {
      localStorage.setItem(THEME_STORAGE, theme);
    } catch {

    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(COLLAB_NAME_STORAGE, collabName.trim() || 'Convidado');
    } catch {

    }
  }, [collabName]);

  useEffect(() => {
    if (!collab.active || !collab.room) return;
    let handle: CollabHandle | null = null;
    try {
      handle = startCollab({
        room: collab.room,
        name: collabNameRef.current,
        initialItems: deckRef.current,
        onItems: (items) => {
          remoteDeckRef.current = items;
          commitDeck(items);
          setIndex((current) => Math.min(current, Math.max(0, items.length - 1)));
        },
        onPeers: (peers) => {
          setCollab((current) => (current.active ? { ...current, peers } : current));
        },
        onStatus: (status) => {
          setCollab((current) => (current.active ? { ...current, status } : current));
        },
      });
      collabHandleRef.current = handle;
    } catch {
      setCollab((current) => ({ ...current, status: 'error' }));
    }
    const session = handle;
    return () => {
      if (collabHandleRef.current === session) collabHandleRef.current = null;
      session?.destroy();
    };
  }, [collab.active, collab.room, commitDeck]);

  useEffect(() => {
    if (!collab.active) return;
    const handle = collabHandleRef.current;
    if (!handle) return;
    if (remoteDeckRef.current === deck) return;
    handle.applyLocal(deck);
  }, [deck, collab.active]);

  useEffect(() => {
    if (!collab.active || !collab.room) {
      setCollabQr('');
      return;
    }
    let alive = true;
    void import('uqr')
      .then(({ renderSVG }) => {
        if (!alive) return;
        setCollabQr(renderSVG(collabUrl(collab.room), { ecc: 'M', border: 2, pixelSize: 8 }));
      })
      .catch(() => {
        if (alive) setCollabQr('');
      });
    return () => {
      alive = false;
    };
  }, [collab.active, collab.room]);

  const startCollabSession = useCallback((room: string): void => {
    const normalized = room.trim().toUpperCase();
    if (!normalized) {
      setCollabError('Informe um código de sessão.');
      return;
    }
    setCollabError(null);
    setCollabCopied(false);
    setCollab({ active: true, room: normalized, status: 'connecting', peers: [] });
  }, []);

  const stopCollabSession = useCallback((): void => {
    collabHandleRef.current?.destroy();
    collabHandleRef.current = null;
    remoteDeckRef.current = null;
    setCollab({ active: false, room: '', status: 'off', peers: [] });
    setCollabCopied(false);
  }, []);

  const beginCollab = useCallback((): void => {
    startCollabSession(remoteCode || createRoomCode());
  }, [remoteCode, startCollabSession]);

  const joinCollab = useCallback((): void => {
    startCollabSession(collabJoinCode);
  }, [collabJoinCode, startCollabSession]);

  const copyCollabLink = useCallback((): void => {
    if (!collab.room) return;
    void writeClipboard(collabUrl(collab.room)).then(() => setCollabCopied(true));
  }, [collab.room]);

  useEffect(() => {
    analyticsRef.current = analytics;
    saveAnalytics(analytics);
  }, [analytics]);

  useEffect(() => {
    if (restoring || total === 0) return;
    const now = Date.now();
    const key = slideKeyOf(deckRef.current[index], index);
    const previous = visitedKeyRef.current;
    if (previous !== key) {
      if (previous !== null) recordTime(previous, now - enteredAtRef.current);
      recordVisit(key);
      visitedKeyRef.current = key;
      enteredAtRef.current = now;
    }
  }, [index, deck, restoring, total, recordTime, recordVisit]);

  useEffect(() => {
    return () => {
      const key = visitedKeyRef.current;
      if (!key) return;
      const delta = Date.now() - enteredAtRef.current;
      if (delta < MIN_TRACKED_MS) return;
      const current = analyticsRef.current;
      const prev = current[key] ?? { ms: 0, visits: 0 };
      saveAnalytics({ ...current, [key]: { ...prev, ms: prev.ms + delta } });
    };
  }, []);

  
  
  useEffect(() => {
    if (!timerRunning) return;
    const tick = (): void => {
      const started = timerStartedRef.current ?? Date.now();
      setElapsedMs(timerBaseRef.current + (Date.now() - started));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  useEffect(() => {
    try {
      localStorage.setItem(TIMER_STORAGE, JSON.stringify(timerConfig));
    } catch {

    }
  }, [timerConfig]);

  useEffect(() => {
    if (!timerConfig.enabled || timerConfig.mode !== 'down' || !timerRunning) return;
    const total = timerConfig.minutes * 60_000;
    if (elapsedMs >= total) {
      timerBaseRef.current = total;
      timerStartedRef.current = null;
      setElapsedMs(total);
      setTimerRunning(false);
    }
  }, [elapsedMs, timerConfig, timerRunning]);

  
  
  useEffect(() => {
    if (total <= 0) return;
    const hash = `#slide=${index + 1}`;
    if (window.location.hash === hash) return;
    window.history.replaceState(
      window.history.state,
      '',
      `${window.location.pathname}${window.location.search}${hash}`,
    );
  }, [index, total]);

  
  
  presenterData.current = {
    items: deck.map((item) => ({ src: item.src, title: item.title, caption: item.caption })),
    index,
    total,
    auto: prefs.auto,
    elapsedMs,
  };

  
  
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(PRESENTER_CHANNEL);
    presenterChannel.current = channel;
    channel.onmessage = (event: MessageEvent<PresenterMessage>) => {
      const message = event.data;
      if (!message || typeof message !== 'object') return;
      if (message.t === 'hello') {
        const data = presenterData.current;
        channel.postMessage({
          t: 'deck',
          items: data.items,
          index: data.index,
          total: data.total,
          auto: data.auto,
          elapsedMs: data.elapsedMs,
        } satisfies PresenterMessage);
        return;
      }
      if (message.t === 'cmd') remoteCommand.current(message.d);
    };
    return () => {
      channel.onmessage = null;
      channel.close();
      presenterChannel.current = null;
    };
  }, []);

  
  useEffect(() => {
    presenterChannel.current?.postMessage({
      t: 'index',
      index,
      total,
      elapsedMs,
    } satisfies PresenterMessage);
  }, [index, total, elapsedMs]);

  
  
  useEffect(() => {
    const channel = presenterChannel.current;
    if (!channel) return;
    const data = presenterData.current;
    channel.postMessage({
      t: 'deck',
      items: data.items,
      index: data.index,
      total: data.total,
      auto: data.auto,
      elapsedMs: data.elapsedMs,
    } satisfies PresenterMessage);
  }, [deck]);

  useEffect(() => {
    const onChange = (): void => {
      setFullscreen(document.fullscreenElement === bodyRef.current);
      setRemoteHint(null);
    };
    document.addEventListener('fullscreenchange', onChange);
    onChange();
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  useEffect(() => {
    const track = filmstripRef.current;
    const active = track?.querySelector<HTMLElement>('.presentation-thumb.is-active');
    if (!track || !active) return;
    const left = active.offsetLeft - track.clientWidth / 2 + active.clientWidth / 2;
    track.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
  }, [index]);

  useEffect(() => {
    try {
      localStorage.setItem('slides-studio-collapsed', sidebarCollapsed ? '1' : '0');
    } catch {

    }
    if (sidebarCollapsed) {
      setThemeMenuOpen(false);
      setImportOpen(false);
      setExportOpen(false);
    }
  }, [sidebarCollapsed]);

  useEffect(() => {
    if (!exportOpen) return;
    const onPointerDown = (event: PointerEvent): void => {
      const menu = exportMenuRef.current;
      if (menu && !menu.contains(event.target as Node)) setExportOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setExportOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [exportOpen]);

  useEffect(() => {
    if (!importOpen) return;
    const onPointerDown = (event: PointerEvent): void => {
      const menu = importMenuRef.current;
      if (menu && !menu.contains(event.target as Node)) setImportOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setImportOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [importOpen]);

  useEffect(() => {
    if (!themeMenuOpen) return;
    const onPointerDown = (event: PointerEvent): void => {
      const menu = themeMenuRef.current;
      if (menu && !menu.contains(event.target as Node)) setThemeMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setThemeMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [themeMenuOpen]);

  
  useEffect(() => {
    setPlayerOpen(false);
    setCanvasOpen(false);
  }, [index]);

  
  useEffect(() => {
    if (!laserOn) return;
    const move = (event: PointerEvent): void => {
      const dot = laserRef.current;
      if (!dot) return;
      dot.style.transform = `translate3d(${event.clientX}px, ${event.clientY}px, 0)`;
    };
    document.addEventListener('pointermove', move);
    return () => document.removeEventListener('pointermove', move);
  }, [laserOn]);

  useEffect(() => {
    const next = deck[index + 1];
    nextThumbRef.current = null;
    setNextThumb(null);
    if (!next?.src) return;
    let alive = true;
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => {
      if (!alive) return;
      try {
        const width = 320;
        const height = 200;
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d');
        if (!context || image.naturalWidth === 0 || image.naturalHeight === 0) return;
        context.fillStyle = '#0b1118';
        context.fillRect(0, 0, width, height);
        const ratio = Math.min(width / image.naturalWidth, height / image.naturalHeight);
        const drawWidth = image.naturalWidth * ratio;
        const drawHeight = image.naturalHeight * ratio;
        context.drawImage(
          image,
          (width - drawWidth) / 2,
          (height - drawHeight) / 2,
          drawWidth,
          drawHeight,
        );
        const url = canvas.toDataURL('image/jpeg', 0.6);
        nextThumbRef.current = url;
        setNextThumb(url);
      } catch {
        nextThumbRef.current = null;
        setNextThumb(null);
      }
    };
    image.onerror = () => {
      if (!alive) return;
      nextThumbRef.current = null;
      setNextThumb(null);
    };
    image.src = next.src;
    return () => {
      alive = false;
      image.onload = null;
      image.onerror = null;
    };
  }, [index, deck]);

  const applyRemoteLaser = useCallback((laser: RemoteLaser): void => {
    const layer = remoteLaserLayerRef.current;
    if (!layer) return;
    const id = laser.from || 'anon';
    const timerKey = id;
    const existingTimer = remoteLaserTimers.current.get(timerKey);
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
      remoteLaserTimers.current.delete(timerKey);
    }
    if (!laser.on) {
      const node = remoteLaserNodes.current.get(id);
      if (node) node.style.opacity = '0';
      return;
    }
    let dot = remoteLaserNodes.current.get(id);
    if (!dot) {
      dot = document.createElement('div');
      dot.className = 'pres-remote-laser';
      dot.dataset.peer = id;
      let hash = 0;
      for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) % 360;
      dot.style.setProperty('--laser-hue', String(hash));
      layer.appendChild(dot);
      remoteLaserNodes.current.set(id, dot);
    }
    dot.style.left = `${clampUnit(laser.x) * 100}%`;
    dot.style.top = `${clampUnit(laser.y) * 100}%`;
    dot.style.opacity = '1';
    const dotNode = dot;
    const timer = window.setTimeout(() => {
      remoteLaserTimers.current.delete(timerKey);
      dotNode.style.opacity = '0';
    }, 2000);
    remoteLaserTimers.current.set(timerKey, timer);
  }, []);

  const applyRemoteText = useCallback((payload: RemoteText): void => {
    const value = payload.text.slice(0, 2000);
    if (!value.trim()) return;
    void writeClipboard(value);
    setRemoteText(value);
    if (remoteTextTimer.current !== null) window.clearTimeout(remoteTextTimer.current);
    remoteTextTimer.current = window.setTimeout(() => {
      remoteTextTimer.current = null;
      setRemoteText(null);
    }, 8000);
  }, []);

  const redrawTelestrator = useCallback((): void => {
    const canvas = telestratorRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.max(1, Math.round(rect.width * ratio));
    const height = Math.max(1, Math.round(rect.height * ratio));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, rect.width, rect.height);
    context.lineCap = 'round';
    context.lineJoin = 'round';
    for (const stroke of strokesRef.current) {
      const points = stroke.points;
      if (points.length === 0) continue;
      context.strokeStyle = stroke.color;
      context.fillStyle = stroke.color;
      context.lineWidth = Math.max(1, stroke.width * rect.height);
      if (points.length === 1) {
        const [px, py] = points[0];
        context.beginPath();
        context.arc(px * rect.width, py * rect.height, context.lineWidth / 2, 0, Math.PI * 2);
        context.fill();
        continue;
      }
      context.beginPath();
      points.forEach((point, position) => {
        const x = clampUnit(point[0]) * rect.width;
        const y = clampUnit(point[1]) * rect.height;
        if (position === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      });
      context.stroke();
    }
  }, []);

  const applyRemoteStroke = useCallback(
    (stroke: RemoteStroke): void => {
      if (stroke.clear) {
        strokesRef.current = [];
        redrawTelestrator();
        return;
      }
      if (stroke.points.length === 0) return;
      strokesRef.current.push(stroke);
      if (strokesRef.current.length > 4000) strokesRef.current.splice(0, 1000);
      redrawTelestrator();
    },
    [redrawTelestrator],
  );

  const showFileNotice = useCallback((ok: boolean, text: string): void => {
    setRemoteFileNotice({ ok, text });
    if (remoteFileTimer.current !== null) window.clearTimeout(remoteFileTimer.current);
    remoteFileTimer.current = window.setTimeout(() => {
      remoteFileTimer.current = null;
      setRemoteFileNotice(null);
    }, 6000);
  }, []);

  const applyRemoteFile = useCallback(
    (payload: RemoteFilePayload): void => {
      try {
        const blob = base64ToBlob(payload.data, payload.type);
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = payload.name || 'arquivo';
        link.rel = 'noopener';
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 4000);
        showFileNotice(true, `Arquivo recebido: ${payload.name || 'arquivo'}`);
      } catch {
        showFileNotice(false, 'Não foi possível receber o arquivo.');
      }
    },
    [showFileNotice],
  );

  useEffect(() => {
    const canvas = telestratorRef.current;
    const host = bodyRef.current;
    redrawTelestrator();
    if (!canvas) return;
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => redrawTelestrator()) : null;
    if (observer) {
      if (host) observer.observe(host);
      observer.observe(canvas);
    }
    const onResize = (): void => redrawTelestrator();
    window.addEventListener('resize', onResize);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [redrawTelestrator]);


  const enterFullscreen = useCallback(() => {
    const el = bodyRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
      return;
    }
    try {
      void el.requestFullscreen().catch(() => undefined);
    } catch {
      
    }
  }, []);

  const exitFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    }
  }, []);

  
  const openPresenter = useCallback((): void => {
    window.open(
      `${window.location.pathname}?presenter=1`,
      'slides-presenter',
      'popup=yes,width=1180,height=800',
    );
  }, []);

  const openTimer = useCallback((): void => {
    setTimerDraftMode(timerConfig.mode);
    setTimerDraftMinutes(timerConfig.minutes);
    setTimerOpen(true);
  }, [timerConfig]);

  const applyTimer = useCallback((): void => {
    const minutes = Math.min(
      TIMER_MAX_MINUTES,
      Math.max(TIMER_MIN_MINUTES, Math.round(timerDraftMinutes || DEFAULT_TIMER_CONFIG.minutes)),
    );
    timerBaseRef.current = 0;
    timerStartedRef.current = null;
    setElapsedMs(0);
    setTimerRunning(false);
    setTimerConfig({ enabled: true, mode: timerDraftMode, minutes });
    setTimerOpen(false);
  }, [timerDraftMode, timerDraftMinutes]);

  const disableTimer = useCallback((): void => {
    timerBaseRef.current = 0;
    timerStartedRef.current = null;
    setElapsedMs(0);
    setTimerRunning(false);
    setTimerConfig((current) => ({ ...current, enabled: false }));
    setTimerOpen(false);
  }, []);

  const toggleTimer = useCallback((): void => {
    if (timerRunning) {
      const started = timerStartedRef.current ?? Date.now();
      timerBaseRef.current += Date.now() - started;
      timerStartedRef.current = null;
      setElapsedMs(timerBaseRef.current);
      setTimerRunning(false);
      return;
    }
    const total = timerConfig.mode === 'down' ? timerConfig.minutes * 60_000 : 0;
    if (total > 0 && timerBaseRef.current >= total) {
      timerBaseRef.current = 0;
    }
    timerStartedRef.current = Date.now();
    setElapsedMs(timerBaseRef.current);
    setTimerRunning(true);
  }, [timerRunning, timerConfig]);

  const resetTimer = useCallback((): void => {
    timerBaseRef.current = 0;
    timerStartedRef.current = timerRunning ? Date.now() : null;
    setElapsedMs(0);
  }, [timerRunning]);

  

  const applyRemoteCommand = useCallback(
    (command: RemoteCommand): void => {
      if (revealOpen) {
        switch (command) {
          case 'next':
            revealHandle.current?.next();
            return;
          case 'prev':
            revealHandle.current?.prev();
            return;
          case 'first':
            revealHandle.current?.first();
            return;
          case 'last':
            revealHandle.current?.last();
            return;
          default:
            break;
        }
      }
      switch (command) {
        case 'next':
          if (total > 1) setIndex((current) => (current + 1) % total);
          return;
        case 'prev':
          if (total > 1) setIndex((current) => (current - 1 + total) % total);
          return;
        case 'first':
          setIndex(0);
          return;
        case 'last':
          if (total > 0) setIndex(total - 1);
          return;
        case 'auto-on':
          setPrefs((current) => ({ ...current, auto: true }));
          return;
        case 'auto-off':
          setPrefs((current) => ({ ...current, auto: false }));
          return;
        case 'video':
          if (currentItem?.video) setPlayerOpen((open) => !open);
          return;
        case 'canvas-open':
          if ((currentItem?.diagrams?.length ?? 0) > 0) setCanvasOpen(true);
          return;
        case 'canvas-close':
          setCanvasOpen(false);
          return;
        case 'fullscreen':
          if (document.fullscreenElement) {
            exitFullscreen();
            return;
          }
          enterFullscreen();
          
          
          window.setTimeout(() => {
            if (!document.fullscreenElement) setRemoteHint('Toque para entrar em tela cheia');
          }, 300);
          return;
        case 'close':
          onClose();
          return;
        default:
          return;
      }
    },
    [total, currentItem, enterFullscreen, exitFullscreen, onClose, revealOpen],
  );

  useEffect(() => {
    remoteCommand.current = applyRemoteCommand;
  }, [applyRemoteCommand]);

  
  const sendCanvasPayload = useCallback((): void => {
    if (!currentItem?.diagrams?.length) return;
    const payload: RemoteCanvasPayload = {
      title: currentItem.title ?? null,
      diagrams: currentItem.diagrams,
    };
    remoteHost.current?.sendCanvas(payload);
  }, [currentItem]);

  useEffect(() => {
    remoteCanvas.current = sendCanvasPayload;
  }, [sendCanvasPayload]);

  
  const applyRemoteView = useCallback((view: RemoteView): void => {
    pendingView.current = view;
    canvasHandle.current?.apply(view);
  }, []);

  const sendLocalCanvasView = useCallback((view: RemoteView): void => {
    remoteHost.current?.sendView(view);
  }, []);

  const registerCanvasHandle = useCallback((handle: SlideCanvasHandle | null): void => {
    canvasHandle.current = handle;
    if (handle && pendingView.current) handle.apply(pendingView.current);
  }, []);

  const registerRevealHandle = useCallback((handle: RevealDeckHandle | null): void => {
    revealHandle.current = handle;
  }, []);

  const remoteView = useRef(applyRemoteView);
  remoteView.current = applyRemoteView;

  
  useEffect(() => {
    if (canvasOpen) sendCanvasPayload();
    else pendingView.current = null;
  }, [canvasOpen, sendCanvasPayload]);

  const buildRemoteSnapshot = useCallback((): RemoteSnapshot => ({
    index,
    total,
    auto: prefs.auto,
    video: !!currentItem?.video,
    videoOpen: playerOpen,
    canvas: (currentItem?.diagrams?.length ?? 0) > 0,
    canvasOpen: canvasOpen && (currentItem?.diagrams?.length ?? 0) > 0,
    title: currentItem?.title ?? null,
    notes: currentItem?.caption ?? null,
    nextThumb: nextThumbRef.current,
    caps: remoteCaps,
  }), [index, total, prefs.auto, currentItem, playerOpen, canvasOpen, remoteCaps]);

  useEffect(() => {
    remoteHost.current?.update(buildRemoteSnapshot());
  }, [buildRemoteSnapshot, nextThumb]);

  
  useEffect(() => {
    return () => {
      remoteHost.current?.leave();
      remoteHost.current = null;
      audienceHost.current?.close();
      audienceHost.current = null;
      for (const timer of remoteLaserTimers.current.values()) window.clearTimeout(timer);
      remoteLaserTimers.current.clear();
      remoteLaserNodes.current.clear();
      if (remoteTextTimer.current !== null) window.clearTimeout(remoteTextTimer.current);
      if (remoteFileTimer.current !== null) window.clearTimeout(remoteFileTimer.current);
    };
  }, []);

  const startRemote = useCallback(
    async (network: RemoteNetwork): Promise<void> => {
      setRemoteNet(network);
      const code = createRoomCode();
      setRemoteCode(code);
      setRemoteQr('');
      setRemotePeers(0);
      setRemoteError(null);
      setRemoteOpen(true);
      try {
        const { renderSVG } = await import('uqr');
        setRemoteQr(renderSVG(remoteUrl(code, network), { ecc: 'M', border: 2, pixelSize: 8 }));
      } catch {
        
      }
      try {
        remoteHost.current = await startHost(
          code,
          (command) => remoteCommand.current(command),
          setRemotePeers,
          () => remoteCanvas.current(),
          (view) => remoteView.current(view),
          applyRemoteLaser,
          applyRemoteText,
          network,
          applyRemoteFile,
          applyRemoteStroke,
        );
        remoteHost.current.update(buildRemoteSnapshot());
      } catch {
        setRemoteError('Não foi possível iniciar o controle. Verifique a conexão.');
      }
    },
    [applyRemoteLaser, applyRemoteText, applyRemoteFile, applyRemoteStroke, buildRemoteSnapshot],
  );

  const openRemote = useCallback((): void => {
    
    if (remoteHost.current) {
      setRemoteOpen(true);
      return;
    }
    void startRemote(remoteNet);
  }, [remoteNet, startRemote]);

  
  const switchRemoteNetwork = useCallback(
    (next: RemoteNetwork): void => {
      if (next === remoteNet) return;
      remoteHost.current?.leave();
      remoteHost.current = null;
      setRemotePeers(0);
      void startRemote(next);
    },
    [remoteNet, startRemote],
  );

  
  
  const restartRemoteRoom = useCallback((): void => {
    remoteHost.current?.leave();
    remoteHost.current = null;
    setRemotePeers(0);
    void startRemote(remoteNet);
  }, [remoteNet, startRemote]);

  const saveRelayBroker = useCallback((): void => {
    if (!setRelayBrokerUrl(brokerDraft)) {
      setBrokerNotice('URL inválida. Use ws://, wss://, http:// ou https://.');
      return;
    }
    setBrokerNotice('Broker salvo. O QR já leva a configuração.');
    setBrokerDraft(isRelayBrokerCustom() ? getRelayBrokerUrl() : '');
    if (remoteNet === 'relay') restartRemoteRoom();
  }, [brokerDraft, remoteNet, restartRemoteRoom]);

  const resetRelayBroker = useCallback((): void => {
    setRelayBrokerUrl(null);
    setBrokerDraft('');
    setBrokerNotice('Broker padrão restaurado.');
    if (remoteNet === 'relay') restartRemoteRoom();
  }, [remoteNet, restartRemoteRoom]);

  const closeRemote = useCallback((): void => {
    setRemoteOpen(false);
  }, []);

  const toggleRemoteCap = useCallback((key: keyof RemoteCapabilities): void => {
    setRemoteCaps((current) => {
      const next = { ...current, [key]: !current[key] };
      saveRemoteCaps(next);
      return next;
    });
  }, []);

  const resetRemoteCaps = useCallback((): void => {
    const next = { ...DEFAULT_REMOTE_CAPABILITIES };
    setRemoteCaps(next);
    saveRemoteCaps(next);
  }, []);

  const commitAudiencePolls = useCallback((next: AudiencePoll[]): void => {
    setAudiencePolls(next);
    saveAudiencePolls(next);
    audienceHost.current?.updatePolls(next);
  }, []);

  const updateAudiencePoll = useCallback(
    (id: string, patch: Partial<AudiencePoll>): void => {
      commitAudiencePolls(audiencePollsRef.current.map((poll) => (poll.id === id ? { ...poll, ...patch } : poll)));
    },
    [commitAudiencePolls],
  );

  const removeAudiencePoll = useCallback(
    (id: string): void => {
      commitAudiencePolls(audiencePollsRef.current.filter((poll) => poll.id !== id));
    },
    [commitAudiencePolls],
  );

  const startAudienceChannel = useCallback(
    async (network: RemoteNetwork): Promise<void> => {
      if (audienceHost.current) {
        setAudienceActive(true);
        return;
      }
      const code = remoteCode || audienceCode || createRoomCode();
      setAudienceCode(code);
      setAudienceError(null);
      setAudienceCopied(false);
      try {
        const { renderSVG } = await import('uqr');
        setAudienceQr(renderSVG(audienceUrl(code, network), { ecc: 'M', border: 2, pixelSize: 8 }));
      } catch {

      }
      try {
        const host = await startAudienceHost({
          code,
          network,
          onState: (next) => {
            setAudienceState(next);
            setAudiencePeers(next.participants);
          },
        });
        audienceHost.current = host;
        setAudienceActive(true);
        host.updatePolls(audiencePollsRef.current);
      } catch {
        setAudienceError('Não foi possível iniciar a plateia. Verifique a conexão.');
      }
    },
    [audienceCode, remoteCode],
  );

  const stopAudienceChannel = useCallback((): void => {
    audienceHost.current?.close();
    audienceHost.current = null;
    setAudienceActive(false);
    setAudiencePeers(0);
    setAudienceQr('');
    setAudienceState(null);
    setAudienceCopied(false);
  }, []);

  const openAudience = useCallback((): void => {
    setAudienceOpen(true);
    if (!audienceHost.current) void startAudienceChannel(audienceNet);
  }, [audienceNet, startAudienceChannel]);

  const switchAudienceNetwork = useCallback(
    (next: RemoteNetwork): void => {
      if (next === audienceNet) return;
      setAudienceNet(next);
      if (audienceHost.current) {
        stopAudienceChannel();
        void startAudienceChannel(next);
      }
    },
    [audienceNet, startAudienceChannel, stopAudienceChannel],
  );

  const beginPollDraft = useCallback((poll: AudiencePoll | null): void => {
    setPollDraftQuestion(poll?.question ?? '');
    setPollDraftOptions(
      poll && poll.options.length >= 2 ? poll.options.slice(0, AUDIENCE_MAX_OPTIONS) : ['', ''],
    );
    setPollEditingId(poll?.id ?? null);
    setPollEditing(true);
  }, []);

  const savePollDraft = useCallback((): void => {
    const question = pollDraftQuestion.replace(/\s+/g, ' ').trim().slice(0, 300);
    const options = pollDraftOptions
      .map((option) => option.replace(/\s+/g, ' ').trim().slice(0, 120))
      .filter((option) => option.length > 0)
      .slice(0, AUDIENCE_MAX_OPTIONS);
    if (!question || options.length < 2) return;
    const current = audiencePollsRef.current;
    const existing = pollEditingId ? current.find((poll) => poll.id === pollEditingId) : null;
    const id = existing?.id ?? `poll-${Date.now().toString(36)}-${randomId()}`;
    const open = existing ? existing.open : false;
    const nextPoll: AudiencePoll = { id, question, options, open };
    const next = existing
      ? current.map((poll) => (poll.id === id ? nextPoll : poll))
      : [...current, nextPoll].slice(-AUDIENCE_MAX_POLLS);
    commitAudiencePolls(next);
    setPollEditing(false);
    setPollEditingId(null);
  }, [commitAudiencePolls, pollDraftOptions, pollDraftQuestion, pollEditingId]);

  const removeAudienceQuestion = useCallback((id: string): void => {
    const host = audienceHost.current;
    const current = audienceState;
    if (!host || !current) return;
    host.publishState({ ...current, questions: current.questions.filter((item) => item.id !== id) });
  }, [audienceState]);

  const clearAudienceQuestions = useCallback((): void => {
    const host = audienceHost.current;
    const current = audienceState;
    if (!host || !current) return;
    host.publishState({ ...current, questions: [] });
  }, [audienceState]);

  const copyAudienceLink = useCallback((): void => {
    const code = audienceCode || remoteCode;
    if (!code) return;
    const link = audienceUrl(code, audienceNet);
    const fallback = (): void => setAudienceCopied(false);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      void navigator.clipboard.writeText(link).then(() => setAudienceCopied(true), fallback);
    } else {
      fallback();
    }
  }, [audienceCode, remoteCode, audienceNet]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (audienceOpen) {
        if (event.key === 'Escape') {
          event.preventDefault();
          setAudienceOpen(false);
        }
        return;
      }

      if (collabOpen) {
        if (event.key === 'Escape') {
          event.preventDefault();
          setCollabOpen(false);
        }
        return;
      }

      if (metricsOpen) {
        if (event.key === 'Escape') {
          event.preventDefault();
          flushCurrentStats();
          setMetricsOpen(false);
        }
        return;
      }

      if (timerOpen) {
        if (event.key === 'Escape') {
          event.preventDefault();
          setTimerOpen(false);
        }
        return;
      }

      if (themeMenuOpen) {
        if (event.key === 'Escape') {
          event.preventDefault();
          setThemeMenuOpen(false);
        }
        return;
      }

      if (runnerOpen) {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          setRunnerOpen(false);
        }
        return;
      }

      if (revealOpen) return;

      if (whiteboardOpen) {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          setWhiteboardOpen(false);
        }
        return;
      }

      if (overlayMode) {
        if (!['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) {
          event.preventDefault();
          setOverlayMode(null);
        }
        return;
      }

      if (editorOpen || orderOpen) return;
      if (canvasOpen) {
        if (event.key === 'Escape') {
          event.preventDefault();
          setCanvasOpen(false);
        }
        return;
      }
      if (playerOpen) {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          setPlayerOpen(false);
        }
        return;
      }

      
      if (overviewOpen) {
        if (event.key === 'Escape') {
          event.preventDefault();
          setOverviewOpen(false);
        }
        return;
      }
      if (helpOpen) {
        if (event.key === 'Escape' || event.key === '?') {
          event.preventDefault();
          setHelpOpen(false);
        }
        return;
      }

      const target = event.target as HTMLElement | null;
      const editable = !!target &&
        target.closest('input, select, textarea, [contenteditable="true"], [contenteditable=""]') !== null;

      
      
      if (!editable) {
        if (event.key === 'b' || event.key === 'B') {
          event.preventDefault();
          setOverlayMode((current) => (current === 'black' ? null : 'black'));
          return;
        }
        if (event.key === '.') {
          event.preventDefault();
          setOverlayMode((current) => (current === 'white' ? null : 'white'));
          return;
        }
        if (event.key === 'w' || event.key === 'W') {
          event.preventDefault();
          setWhiteboardOpen(true);
          return;
        }
        if (event.key === 'r' || event.key === 'R') {
          event.preventDefault();
          setRevealOpen(true);
          return;
        }
        if (event.key === 'e' || event.key === 'E') {
          event.preventDefault();
          setRunnerOpen(true);
          return;
        }
        if (event.key === '?') {
          event.preventDefault();
          setHelpOpen(true);
          return;
        }
        if (event.key === 'l' || event.key === 'L') {
          event.preventDefault();
          setLaserOn((current) => !current);
          return;
        }
        if (event.key === 'g' || event.key === 'G' || event.key === 'o' || event.key === 'O') {
          if (total > 0) {
            event.preventDefault();
            setOverviewOpen(true);
          }
          return;
        }
        if (event.key === 'p' || event.key === 'P') {
          event.preventDefault();
          openPresenter();
          return;
        }
        if (event.key === 'Escape' && jumpBuffer) {
          event.preventDefault();
          setJumpBuffer('');
          return;
        }
        if (/^[0-9]$/.test(event.key)) {
          if (total > 0) {
            event.preventDefault();
            setJumpBuffer((current) =>
              current.length >= JUMP_MAX_DIGITS ? current : current + event.key,
            );
          }
          return;
        }
        if (event.key === 'Enter' && jumpBuffer) {
          event.preventDefault();
          const page = Math.min(Math.max(Number(jumpBuffer) || 1, 1), total);
          setIndex(page - 1);
          setJumpBuffer('');
          return;
        }
      }

      if (event.key === 'Escape' && !document.fullscreenElement) {
        event.preventDefault();
        onClose();
        return;
      }
      if (total < 2) return;

      
      
      if (target && target.closest('.pcc-stage, button, a, input, select, textarea, [contenteditable="true"]')) {
        return;
      }

      let delta = 0;
      if (event.key === 'ArrowRight' || event.key === 'ArrowDown' || event.key === 'PageDown' || event.key === ' ') {
        delta = 1;
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp' || event.key === 'PageUp') {
        delta = -1;
      } else if (event.key === 'Home') {
        event.preventDefault();
        setIndex(0);
        return;
      } else if (event.key === 'End') {
        event.preventDefault();
        setIndex(total - 1);
        return;
      } else {
        return;
      }

      event.preventDefault();
      setIndex((current) => ((current + delta) % total + total) % total);
    };

    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [
    onClose,
    total,
    editorOpen,
    orderOpen,
    playerOpen,
    canvasOpen,
    overlayMode,
    overviewOpen,
    helpOpen,
    jumpBuffer,
    openPresenter,
    whiteboardOpen,
    revealOpen,
    runnerOpen,
    metricsOpen,
    timerOpen,
    themeMenuOpen,
    audienceOpen,
    flushCurrentStats,
    collabOpen,
  ]);

  const toggleAuto = (): void => {
    setPrefs((current) => ({ ...current, auto: !current.auto }));
  };

  const changeInterval = (value: string): void => {
    const next = Number(value);
    if (isInterval(next)) {
      setPrefs((current) => ({ ...current, interval: next }));
    }
  };

  const pickPdf = (): void => {
    setImportError(null);
    fileInputRef.current?.click();
  };

  const exportDeck = (): void => {
    if (deck.length === 0) return;
    exportDeckJson(deck);
  };

  const runExport = async (kind: ExportKind): Promise<void> => {
    if (deck.length === 0 || exporting) return;
    setExportOpen(false);
    setExportError(null);
    const label = EXPORT_LABELS[kind];
    setExporting({ done: 0, total: deck.length, label });
    const onProgress: ExportProgress = (done, total) => {
      setExporting({ done, total, label });
    };
    const source = deck;
    try {
      if (kind === 'pdf') await exportPdf(source, onProgress);
      else if (kind === 'png') await exportPngZip(source, onProgress);
      else if (kind === 'pptx') await exportPptx(source, onProgress);
      else await exportHtml(source, onProgress);
    } catch (errorCaught: unknown) {
      setExportError(
        errorCaught instanceof Error
          ? `Não foi possível exportar ${label}: ${errorCaught.message}`
          : `Não foi possível exportar ${label}.`,
      );
    } finally {
      setExporting(null);
    }
  };

  const pickDeckJson = (): void => {
    setImportError(null);
    deckFileInputRef.current?.click();
  };

  const onDeckJsonSelected = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;

    setImportError(null);

    try {
      const imported = await importDeckJson(file);
      commitDeck(imported);
      setIndex(0);
    } catch (errorCaught: unknown) {
      setImportError(
        errorCaught instanceof Error
          ? `Não foi possível importar o deck: ${errorCaught.message}`
          : 'Não foi possível importar o deck.',
      );
    }
  };

  const onPdfSelected = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const files = Array.from(event.currentTarget.files ?? []);
    
    event.currentTarget.value = '';
    if (files.length === 0) return;

    setImportError(null);
    setImporting({ done: 0, total: files.length, label: 'PDF' });

    try {
      
      
      const { importPdfFile } = await import('@/components/presentation/pdf-import');
      const pages: PaperCurlItem[] = [];
      for (const file of files) {
        const itemsFromFile = await importPdfFile(file, (done, totalPages) => {
          setImporting({ done, total: totalPages, label: 'PDF' });
        });
        pages.push(...itemsFromFile);
      }
      if (pages.length === 0) {
        setImportError('Nenhuma página encontrada no PDF.');
        return;
      }
      
      commitDeck(pages);
      setIndex(0);
    } catch (errorCaught: unknown) {
      setImportError(
        errorCaught instanceof Error
          ? `Não foi possível ler o PDF: ${errorCaught.message}`
          : 'Não foi possível ler o PDF.',
      );
    } finally {
      setImporting(null);
    }
  };

  const pickMarkdownFile = (): void => {
    setImportError(null);
    setImportOpen(false);
    mdFileInputRef.current?.click();
  };

  const onMarkdownSelected = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;

    setImportError(null);
    setImporting({ done: 0, total: 1, label: 'Markdown' });

    try {
      const items = await importMarkdownFile(file, (done, total) => {
        setImporting({ done, total, label: 'Markdown' });
      });
      commitDeck(items);
      setIndex(0);
    } catch (errorCaught: unknown) {
      setImportError(
        errorCaught instanceof Error
          ? `Não foi possível importar o Markdown: ${errorCaught.message}`
          : 'Não foi possível importar o Markdown.',
      );
    } finally {
      setImporting(null);
    }
  };

  const pickImageFiles = (): void => {
    setImportError(null);
    setImportOpen(false);
    imageFileInputRef.current?.click();
  };

  const onImagesSelected = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = '';
    if (files.length === 0) return;

    setImportError(null);
    setImporting({ done: 0, total: files.length, label: 'imagens' });

    try {
      const items = await importImageFiles(files, (done, total) => {
        setImporting({ done, total, label: 'imagens' });
      });
      commitDeck(items);
      setIndex(0);
    } catch (errorCaught: unknown) {
      setImportError(
        errorCaught instanceof Error
          ? `Não foi possível importar as imagens: ${errorCaught.message}`
          : 'Não foi possível importar as imagens.',
      );
    } finally {
      setImporting(null);
    }
  };

  const openAddSlide = (): void => {
    setEditingIndex(null);
    setEditingDraft(null);
    setEditorOpen(true);
  };

  const openEditSlide = (target: number): void => {
    const item = deck[target];
    if (!item) return;
    setEditingIndex(target);
    setEditingDraft(
      item.draft
        ? cloneSlideDraft(item.draft)
        : {
            title: '',
            subtitle: '',
            blocks: [{ id: `bg-${Date.now()}`, kind: 'background', src: item.src, dim: 0 }],
          },
    );
    setEditorOpen(true);
  };

  const handleSaveSlide = (item: PaperCurlItem): void => {
    if (editingIndex !== null && editingIndex >= 0 && editingIndex < deck.length) {
      
      
      const prev = deck[editingIndex];
      const next = [...deck];
      next[editingIndex] = {
        ...item,
        id: item.id ?? prev?.id,
        title: item.title || prev?.title,
        caption: item.caption || prev?.caption,
        alt: item.alt || prev?.alt,
        
        
        video: item.video ?? prev?.video,
        diagrams: item.diagrams && item.diagrams.length > 0 ? item.diagrams : prev?.diagrams,
        canvasSpot: item.canvasSpot ?? prev?.canvasSpot,
      };
      commitDeck(next);
      setIndex(editingIndex);
    } else {
      const next = [...deck, item];
      commitDeck(next);
      setIndex(next.length - 1);
    }
    setEditorOpen(false);
    setEditingIndex(null);
    setEditingDraft(null);
  };

  const handleReorder = (next: PaperCurlItem[]): void => {
    const currentSrc = deck[index]?.src;
    commitDeck(next);
    if (currentSrc) {
      const found = next.findIndex((entry) => entry.src === currentSrc);
      if (found >= 0) setIndex(found);
    }
  };

  const video = currentItem?.video;
  const diagrams = currentItem?.diagrams ?? [];
  const coverCard = currentItem?.cover;
  
  
  const onScriptDeck = deck !== DEFAULT_DECK;
  const toggleDeckSet = (): void => {
    if (onScriptDeck) {
      commitDeck(DEFAULT_DECK);
      setIndex(0);
      return;
    }
    if (items.length > 0) {
      commitDeck(items);
      setIndex(0);
    }
  };
  
  
  const remoteWarning = !window.isSecureContext
    ? 'Este endereço não é seguro. Para o celular conectar, inicie com "npm run dev:phone" (HTTPS) e aceite o certificado no celular.'
    : isLocalHost()
      ? 'Você está em localhost. Abra o site pelo IP da rede (ex.: http://192.168.x.x:3000) para o celular acessar.'
      : null;

  const timerTotalMs = timerConfig.mode === 'down' ? timerConfig.minutes * 60_000 : 0;
  const timerRemaining = timerTotalMs - elapsedMs;
  const timerOver = timerConfig.mode === 'down' && timerRemaining <= 0;
  const timerLabel =
    timerConfig.mode === 'down'
      ? formatClock(Math.max(0, timerRemaining))
      : formatClock(elapsedMs);
  const timerTitle =
    timerConfig.mode === 'down'
      ? `Temporizador de ${timerConfig.minutes} min`
      : 'Cronômetro crescente';

  const copySlideLink = (): void => {
    const link = `${window.location.origin}${window.location.pathname}#slide=${index + 1}`;
    void navigator.clipboard?.writeText(link).catch(() => undefined);
  };

  const openMetrics = (): void => {
    flushCurrentStats();
    setMetricsOpen(true);
  };

  const forceAppUpdate = useCallback(async (): Promise<void> => {
    try {
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.map((registration) => registration.unregister()));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key)));
      }
      localStorage.removeItem('aiox-build');
    } catch {

    }
    const url = new URL(window.location.href);
    url.searchParams.set('v', String(Date.now()));
    window.location.replace(url.toString());
  }, []);

  const closeMetrics = (): void => {
    flushCurrentStats();
    setMetricsOpen(false);
  };

  const resetAnalytics = (): void => {
    analyticsRef.current = {};
    setAnalytics({});
    try {
      localStorage.removeItem(ANALYTICS_STORAGE);
    } catch {

    }
    enteredAtRef.current = Date.now();
  };

  const statsRows = deck.map((item, position) => {
    const key = slideKeyOf(item, position);
    const stat = analytics[key];
    return {
      key,
      position,
      title: item.title ?? `Slide ${position + 1}`,
      ms: stat?.ms ?? 0,
      visits: stat?.visits ?? 0,
    };
  });
  const totalTrackedMs = statsRows.reduce((sum, row) => sum + row.ms, 0);
  const visitedSlides = statsRows.filter((row) => row.visits > 0).length;
  const averageMs = visitedSlides > 0 ? totalTrackedMs / visitedSlides : 0;

  return (
    <div
      className={
        'presentation-shell' +
        (fullscreen ? ' is-fullscreen' : '') +
        (sidebarCollapsed ? ' is-studio-collapsed' : ' is-studio-open')
      }
      data-slides-theme={theme}
    >
      <a className="presentation-skip" href="#presentation-slides">
        Ir para os slides
      </a>
      <button
        type="button"
        className="studio-scrim"
        aria-label="Fechar barra de ações"
        tabIndex={sidebarCollapsed ? -1 : 0}
        onClick={() => setSidebarCollapsed(true)}
      />

      {sidebarCollapsed ? (
        <button
          type="button"
          className="studio-fab"
          onClick={() => setSidebarCollapsed(false)}
          aria-label="Abrir barra de ações"
          title="Abrir barra de ações"
        >
          {ICON_PANEL}
        </button>
      ) : null}

      <aside
        id="presentation-sidebar"
        className="presentation-sidebar"
        aria-label="Estúdio de apresentação"
      >
        <div className="studio-head">
          <span className="studio-head-title">Estúdio</span>
          <button
            type="button"
            className="studio-collapse"
            onClick={() => setSidebarCollapsed((value) => !value)}
            aria-label={sidebarCollapsed ? 'Expandir barra de ações' : 'Recolher barra de ações'}
            aria-expanded={!sidebarCollapsed}
            aria-controls="presentation-sidebar-nav"
            title={sidebarCollapsed ? 'Expandir' : 'Recolher'}
          >
            {ICON_PANEL}
          </button>
        </div>

        <nav id="presentation-sidebar-nav" className="studio-nav" aria-label="Ações do estúdio">
          <section className="studio-group" aria-labelledby="studio-content">
            <h2 id="studio-content" className="studio-group-title">
              Conteúdo
            </h2>
            <SidebarAction
              icon={ICON_PLUS}
              label="Adicionar slide"
              hint="Criar um novo slide"
              onClick={openAddSlide}
              tone="accent"
            />
            <SidebarAction
              icon={ICON_PENCIL}
              label="Editar slide"
              hint="Editar o slide atual"
              onClick={() => openEditSlide(index)}
            />
            <SidebarAction
              icon={ICON_LAYERS}
              label="Organizar"
              hint="Reordenar os slides"
              onClick={() => setOrderOpen(true)}
              disabled={total < 2}
            />
            {onScriptDeck || items.length > 0 ? (
              <SidebarAction
                icon={ICON_SCRIPT}
                label={onScriptDeck ? 'Slides em PDF' : 'Roteiro'}
                hint={onScriptDeck ? 'Voltar aos slides padrão (PDF)' : 'Ver roteiro de arquitetura'}
                onClick={toggleDeckSet}
                disabled={!onScriptDeck && items.length === 0}
                active={onScriptDeck}
              />
            ) : null}
          </section>

          <section className="studio-group" aria-labelledby="studio-show">
            <h2 id="studio-show" className="studio-group-title">
              Apresentar
            </h2>
            <div className="studio-autoplay">
              <div className="studio-autoplay-row">
                <span className="studio-autoplay-label" id="studio-autoplay-label">
                  Reprodução automática
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={prefs.auto}
                  aria-labelledby="studio-autoplay-label"
                  className="presentation-switch"
                  onClick={toggleAuto}
                  disabled={total < 2}
                >
                  <span className="presentation-switch-thumb" aria-hidden="true" />
                </button>
              </div>
              <select
                className="presentation-select"
                aria-label="Intervalo da reprodução automática"
                title="Intervalo entre slides"
                value={prefs.interval}
                onChange={(event) => changeInterval(event.currentTarget.value)}
                disabled={!prefs.auto || total < 2}
              >
                {INTERVALS.map((ms) => (
                  <option key={ms} value={ms}>
                    {ms / 1000}s
                  </option>
                ))}
              </select>
            </div>
            <SidebarAction
              icon={ICON_EXPAND}
              label="Tela cheia"
              hint="Apresentar em tela cheia"
              onClick={enterFullscreen}
              disabled={total === 0}
            />
            <SidebarAction
              icon={ICON_MONITOR}
              label="Apresentador"
              hint="Abrir a janela do apresentador"
              onClick={openPresenter}
              disabled={total === 0}
              shortcut="P"
            />
            <SidebarAction
              icon={ICON_RECORD}
              label={recorder.recording ? 'Parar gravação' : 'Gravar'}
              hint={recorder.recording ? 'Parar a gravação' : 'Gravar tela e microfone'}
              onClick={recorder.toggle}
              disabled={total === 0}
              active={recorder.recording}
              tone={recorder.recording ? 'danger' : undefined}
            />
            <SidebarAction
              icon={ICON_CHART}
              label="Estatísticas"
              hint="Tempo por slide"
              onClick={openMetrics}
              disabled={total === 0}
            />
            <SidebarAction
              icon={ICON_LAYERS}
              label="Visão geral"
              hint="Grade com todos os slides"
              onClick={() => setOverviewOpen(true)}
              disabled={total === 0}
            />
          </section>

          <section className="studio-group" aria-labelledby="studio-audience">
            <h2 id="studio-audience" className="studio-group-title">
              Público
            </h2>
            <SidebarAction
              icon={ICON_QR}
              label="Controle remoto"
              hint="Conectar o celular pelo QR"
              onClick={() => void openRemote()}
              disabled={total === 0}
              active={remotePeers > 0}
              badge={remotePeers > 0 ? remotePeers : undefined}
            />
            <SidebarAction
              icon={ICON_PEOPLE}
              label="Plateia"
              hint="Enquetes e perguntas do público"
              onClick={openAudience}
              active={audiencePeers > 0}
              badge={audienceQuestions.length > 0 ? audienceQuestions.length : undefined}
            />
            <SidebarAction
              icon={ICON_COLLAB}
              label="Colaboração"
              hint="Editar junto ao vivo"
              onClick={() => setCollabOpen(true)}
              active={collab.active}
            />
          </section>

          <section className="studio-group" aria-labelledby="studio-tools">
            <h2 id="studio-tools" className="studio-group-title">
              Ferramentas
            </h2>
            <SidebarAction
              icon={ICON_CLOCK}
              label="Cronômetro"
              hint={
                timerConfig.enabled
                  ? timerConfig.mode === 'down'
                    ? `Temporizador ativo · ${timerConfig.minutes} min`
                    : 'Cronômetro crescente ativo'
                  : 'Cronômetro ou temporizador'
              }
              onClick={openTimer}
              active={timerConfig.enabled}
            />
            <SidebarAction
              icon={ICON_WHITEBOARD}
              label="Quadro branco"
              hint="Abrir o quadro branco"
              onClick={() => setWhiteboardOpen((open) => !open)}
              shortcut="W"
              active={whiteboardOpen}
            />
            <SidebarAction
              icon={ICON_CODE}
              label="Modo técnico"
              hint="Revelar o código do slide"
              onClick={() => setRevealOpen((open) => !open)}
              shortcut="R"
              active={revealOpen}
            />
            <SidebarAction
              icon={ICON_RUN}
              label="Executar código"
              hint="Rodar JavaScript ou HTML"
              onClick={() => setRunnerOpen((open) => !open)}
              shortcut="E"
              active={runnerOpen}
            />
            <SidebarAction
              icon={ICON_HELP}
              label="Atalhos"
              hint="Ver atalhos de teclado"
              onClick={() => setHelpOpen(true)}
              shortcut="?"
            />
          </section>

          <section className="studio-group" aria-labelledby="studio-files">
            <h2 id="studio-files" className="studio-group-title">
              Arquivos
            </h2>
            <SidebarAction
              icon={ICON_UPLOAD}
              label="Importar PDF"
              hint="Substituir os slides por um PDF"
              onClick={pickPdf}
              disabled={importing !== null}
            />
            <div className="studio-menu" ref={importMenuRef}>
              <SidebarAction
                icon={ICON_IMPORT}
                label="Importar"
                hint="Markdown ou imagens"
                onClick={() => {
                  setSidebarCollapsed(false);
                  setImportOpen((open) => !open);
                }}
                expanded={importOpen}
                popup="menu"
                disabled={importing !== null}
              />
              {importOpen ? (
                <div className="studio-submenu" role="menu" aria-label="Importar apresentação">
                  <button type="button" role="menuitem" className="studio-submenu-item" onClick={pickMarkdownFile}>
                    Markdown (.md/.mdx)
                  </button>
                  <button type="button" role="menuitem" className="studio-submenu-item" onClick={pickImageFiles}>
                    Imagens em lote
                  </button>
                  <p className="studio-submenu-note">{SLIDEV_HINT}</p>
                </div>
              ) : null}
            </div>
            <SidebarAction
              icon={ICON_JSON_IN}
              label="Importar deck"
              hint="Restaurar de um backup .json"
              onClick={pickDeckJson}
            />
            <div className="studio-menu" ref={exportMenuRef}>
              <SidebarAction
                icon={ICON_DOWNLOAD}
                label="Exportar"
                hint="PDF, PNG, PPTX, HTML ou Slidev"
                onClick={() => {
                  setSidebarCollapsed(false);
                  setExportOpen((open) => !open);
                }}
                expanded={exportOpen}
                popup="menu"
                disabled={total === 0 || exporting !== null}
              />
              {exportOpen ? (
                <div className="studio-submenu" role="menu" aria-label="Exportar apresentação">
                  <button type="button" role="menuitem" className="studio-submenu-item" onClick={() => void runExport('pdf')}>
                    PDF
                  </button>
                  <button type="button" role="menuitem" className="studio-submenu-item" onClick={() => void runExport('png')}>
                    PNG (zip)
                  </button>
                  <button type="button" role="menuitem" className="studio-submenu-item" onClick={() => void runExport('pptx')}>
                    PPTX
                  </button>
                  <button type="button" role="menuitem" className="studio-submenu-item" onClick={() => void runExport('html')}>
                    HTML
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="studio-submenu-item"
                    onClick={() => {
                      setExportOpen(false);
                      downloadSlidevMarkdown(deck);
                    }}
                  >
                    Slidev (.md)
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="studio-submenu-item"
                    onClick={() => {
                      setExportOpen(false);
                      exportDeck();
                    }}
                  >
                    Deck (.json)
                  </button>
                </div>
              ) : null}
            </div>
          </section>

          <section className="studio-group" aria-labelledby="studio-look">
            <h2 id="studio-look" className="studio-group-title">
              Aparência
            </h2>
            <div className="studio-menu" ref={themeMenuRef}>
              <SidebarAction
                icon={ICON_PALETTE}
                label="Tema"
                hint="Escolher o tema visual"
                onClick={() => {
                  setSidebarCollapsed(false);
                  setThemeMenuOpen((open) => !open);
                }}
                expanded={themeMenuOpen}
                popup="menu"
              />
              {themeMenuOpen ? (
                <div className="studio-submenu" role="menu" aria-label="Tema visual">
                  {THEMES.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={theme === option.id}
                      className={'studio-submenu-item' + (theme === option.id ? ' is-active' : '')}
                      onClick={() => {
                        setTheme(option.id);
                        setThemeMenuOpen(false);
                      }}
                    >
                      <span className={'thm-swatch thm-swatch-' + option.id} aria-hidden="true" />
                      <span className="studio-submenu-label">{option.label}</span>
                      {theme === option.id ? (
                        <span className="thm-check" aria-hidden="true">
                          {ICON_CHECK}
                        </span>
                      ) : null}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </section>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,.pdf"
            multiple
            hidden
            onChange={onPdfSelected}
          />
          <input
            ref={mdFileInputRef}
            type="file"
            accept=".md,.mdx,text/markdown"
            hidden
            onChange={onMarkdownSelected}
          />
          <input
            ref={imageFileInputRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={onImagesSelected}
          />
          <input
            ref={deckFileInputRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={onDeckJsonSelected}
          />
        </nav>

        <div className="studio-foot">
          <SidebarAction
            icon={ICON_RESET}
            label="Atualizar app"
            hint="Limpar o cache e recarregar a versão nova"
            onClick={() => void forceAppUpdate()}
          />
          <SidebarAction
            icon={ICON_CLOSE}
            label="Fechar"
            hint="Sair da apresentação"
            onClick={onClose}
            tone="danger"
          />
        </div>
      </aside>

      <div className="presentation-body" id="presentation-slides" tabIndex={-1} ref={bodyRef}>
        {error && !ready ? (
          <div className="presentation-error" role="alert">
            <h2>Não foi possível preparar a apresentação</h2>
            <p>{error}</p>
            <div className="presentation-error-actions">
              {onRetry ? (
                <button type="button" className="presentation-error-btn" onClick={onRetry}>
                  Tentar novamente
                </button>
              ) : null}
              <button type="button" className="presentation-error-btn ghost" onClick={onClose}>
                Fechar
              </button>
            </div>
          </div>
        ) : !ready || restoring ? (
          <div className="presentation-loader" role="status" aria-live="polite">
            <span className="presentation-spinner" aria-hidden="true" />
            <p>
              {restoring
                ? 'Restaurando deck…'
                : warming
                  ? `Carregando slides… ${warming.done}/${warming.total}`
                  : 'Preparando apresentação…'}
              {!restoring && !warming && loading ? ` ${loading.done}/${loading.total}` : ''}
            </p>
          </div>
        ) : (
          <>
            <PaperCurlCarousel
              items={deck}
              height={fullscreen ? '100%' : 'auto'}
              paper="#0B1118"
              effect={fullscreen}
              autoplay={autoplay}
              loop
              rail={false}
              index={index}
              onIndexChange={setIndex}
              stageOverlay={
                currentItem?.canvasSpot && diagrams.length > 0 ? (
                  <div className="presentation-card-layer">
                    {coverCard ? (
                      <div
                        className="presentation-card"
                        aria-hidden="true"
                        style={
                          {
                            left: `${currentItem.canvasSpot.left}%`,
                            top: `${currentItem.canvasSpot.top}%`,
                            width: `${currentItem.canvasSpot.width}%`,
                            height: `${currentItem.canvasSpot.height}%`,
                            background: coverCard.color,
                            '--k': cardSide(coverCard) / CARD_BASE_SIZE,
                          } as CSSProperties
                        }
                      >
                        <span className="presentation-card-badge">
                          <svg viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                            <path d="m12 2 9 5-9 5-9-5 9-5Z" />
                            <path d="m3 12 9 5 9-5" />
                            <path d="m3 17 9 5 9-5" />
                          </svg>
                        </span>
                        <strong className="presentation-card-title">{coverCard.title}</strong>
                        <span className="presentation-card-hint">{coverCard.hint}</span>
                      </div>
                    ) : null}
                    <button
                      type="button"
                      className="presentation-card-hit"
                      style={{
                        left: `${currentItem.canvasSpot.left}%`,
                        top: `${currentItem.canvasSpot.top}%`,
                        width: `${currentItem.canvasSpot.width}%`,
                        height: `${currentItem.canvasSpot.height}%`,
                      }}
                      aria-label="Abrir arquitetura no quadro"
                      title="Abrir arquitetura no quadro"
                      onPointerDown={(event) => event.stopPropagation()}
                      onPointerUp={(event) => event.stopPropagation()}
                      onClick={() => setCanvasOpen(true)}
                    />
                  </div>
                ) : undefined
              }
            />

            <div className="presentation-dots" role="tablist" aria-label="Slides da apresentação">
              {deck.map((item, position) => (
                <button
                  key={item.id ?? `${item.src}-${position}`}
                  type="button"
                  role="tab"
                  aria-selected={position === index}
                  aria-label={`Ir para o slide ${position + 1} de ${total}`}
                  className={'presentation-dot' + (position === index ? ' is-active' : '')}
                  onClick={() => setIndex(position)}
                />
              ))}
            </div>

            <div className="presentation-filmstrip" aria-label="Miniaturas dos slides">
              <div className="presentation-filmstrip-track" ref={filmstripRef}>
                {deck.map((item, position) => (
                  <button
                    key={item.id ?? `${item.src}-${position}`}
                    type="button"
                    className={'presentation-thumb' + (position === index ? ' is-active' : '')}
                    aria-label={`Ir para o slide ${position + 1} de ${total}`}
                    aria-current={position === index ? 'true' : undefined}
                    onClick={() => setIndex(position)}
                  >
                    <img src={item.src} alt="" loading="lazy" draggable={false} />
                    <span className="presentation-thumb-num">{position + 1}</span>
                  </button>
                ))}
              </div>
            </div>

            {video || diagrams.length > 0 ? (
              <div className="presentation-ctas">
                {diagrams.length > 0 ? (
                  <button
                    type="button"
                    className="presentation-cta presentation-cta-canvas"
                    onClick={() => setCanvasOpen(true)}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M3 3h18v18H3z" />
                      <path d="M8 12h3M13 8h3M13 16h3M8 8h.01M8 16h.01" />
                    </svg>
                    Visualizar diagrama
                  </button>
                ) : null}
                {video ? (
                  <button
                    type="button"
                    className="presentation-cta"
                    onClick={() => setPlayerOpen(true)}
                  >
                    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M8 5v14l11-7z" />
                    </svg>
                    Assistir vídeo
                  </button>
                ) : null}
              </div>
            ) : null}

            <button
              type="button"
              className="presentation-fs-exit"
              onClick={exitFullscreen}
              aria-label="Sair da tela cheia"
              title="Sair da tela cheia"
            >
              Sair
            </button>
          </>
        )}

        {importing ? (
          <div className="presentation-import" role="status" aria-live="polite">
            <span className="presentation-spinner small" aria-hidden="true" />
            <span>
              Importando{importing.label ? ` ${importing.label}` : ''}…
              {importing.total > 0 ? ` ${importing.done}/${importing.total}` : ''}
            </span>
          </div>
        ) : null}

        {importError ? (
          <div className="presentation-import-error" role="alert">
            <span>{importError}</span>
            <button
              type="button"
              className="presentation-import-dismiss"
              onClick={() => setImportError(null)}
              aria-label="Fechar aviso"
            >
              ×
            </button>
          </div>
        ) : null}

        {exporting ? (
          <div className="exp-toast" role="status" aria-live="polite">
            <span className="presentation-spinner small" aria-hidden="true" />
            <span>
              Exportando {exporting.label}…
              {exporting.total > 0 ? ` ${exporting.done}/${exporting.total}` : ''}
            </span>
          </div>
        ) : null}

        {exportError ? (
          <div className="exp-error" role="alert">
            <span>{exportError}</span>
            <button
              type="button"
              className="presentation-import-dismiss"
              onClick={() => setExportError(null)}
              aria-label="Fechar aviso"
            >
              ×
            </button>
          </div>
        ) : null}

        {recorder.recording ? (
          <div className="rec-bar" role="status" aria-live="polite">
            <span className="rec-dot" aria-hidden="true" />
            <span className="rec-time">{formatDuration(recorder.elapsedMs)}</span>
            <span className="rec-label">Gravando</span>
            <button
              type="button"
              className="rec-stop"
              onClick={recorder.toggle}
              aria-label="Parar gravação"
            >
              Parar
            </button>
          </div>
        ) : null}

        {recorder.message ? (
          <div className="rec-error" role="alert">
            <span>{recorder.message}</span>
            <button
              type="button"
              className="rec-dismiss"
              onClick={recorder.dismissMessage}
              aria-label="Fechar aviso"
            >
              ×
            </button>
          </div>
        ) : null}

        {ready && !restoring && timerConfig.enabled ? (
          <div className={'presentation-status' + (timerOver ? ' is-over' : '')} aria-live="off">
            <button
              type="button"
              className={'presentation-timer-toggle' + (timerRunning ? ' is-running' : '')}
              onClick={toggleTimer}
              title={timerRunning ? 'Pausar' : 'Iniciar'}
              aria-label={timerRunning ? 'Pausar' : 'Iniciar'}
              aria-pressed={timerRunning}
            >
              {timerRunning ? ICON_PAUSE : ICON_PLAY}
            </button>
            <span
              className={'presentation-status-timer' + (timerOver ? ' is-over' : '') + (timerRunning ? '' : ' is-paused')}
              title={timerTitle}
            >
              {ICON_CLOCK}
              {timerLabel}
            </span>
            {elapsedMs > 0 ? (
              <button
                type="button"
                className="presentation-timer-reset"
                onClick={resetTimer}
                title="Zerar"
                aria-label="Zerar"
              >
                {ICON_RESET}
              </button>
            ) : null}
            <button
              type="button"
              className="presentation-timer-close"
              onClick={disableTimer}
              title="Desativar cronômetro"
              aria-label="Desativar cronômetro"
            >
              ×
            </button>
          </div>
        ) : null}

        {overlayMode ? (
          <div
            className={'pres-overlay pres-overlay-' + overlayMode}
            role="presentation"
            aria-hidden="true"
            onClick={() => setOverlayMode(null)}
          />
        ) : null}

        {laserOn ? <div ref={laserRef} className="pres-laser" aria-hidden="true" /> : null}

        <canvas ref={telestratorRef} className="pres-telestrator" aria-hidden="true" />

        <div ref={remoteLaserLayerRef} className="pres-remote-laser-layer" aria-hidden="true" />

        {remoteFileNotice ? (
          <div
            className={'pres-file-toast' + (remoteFileNotice.ok ? '' : ' is-error')}
            role={remoteFileNotice.ok ? 'status' : 'alert'}
            aria-live="polite"
          >
            <span>{remoteFileNotice.text}</span>
            <button
              type="button"
              className="pres-file-toast-close"
              onClick={() => setRemoteFileNotice(null)}
              aria-label="Fechar aviso"
            >
              ×
            </button>
          </div>
        ) : null}


        {remoteText ? (
          <div className="pres-remote-text" role="status" aria-live="polite">
            <span className="pres-remote-text-label">Texto recebido do celular</span>
            <span className="pres-remote-text-body">
              {remoteText.length > 180 ? `${remoteText.slice(0, 180)}…` : remoteText}
            </span>
            <span className="pres-remote-text-hint">Cole com Ctrl+V onde precisar.</span>
            <button
              type="button"
              className="pres-remote-text-close"
              onClick={() => setRemoteText(null)}
              aria-label="Fechar aviso"
            >
              ×
            </button>
          </div>
        ) : null}

        {jumpBuffer ? (
          <div className="pres-jump" role="status">
            Ir para o slide <b>{jumpBuffer}</b> <span>Enter</span>
          </div>
        ) : null}

        {metricsOpen ? (
          <div
            className="sta-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Estatísticas de tempo por slide"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) closeMetrics();
            }}
          >
            <div className="sta-card">
              <div className="sta-head">
                <div>
                  <p className="sta-kicker">Analytics</p>
                  <h2 className="sta-title">Tempo por slide</h2>
                </div>
                <button
                  type="button"
                  className="sta-close"
                  onClick={closeMetrics}
                  aria-label="Fechar estatísticas"
                  title="Fechar (Esc)"
                >
                  ×
                </button>
              </div>
              <div className="sta-summary">
                <div className="sta-sum">
                  <span>Tempo total</span>
                  <strong>{formatDuration(totalTrackedMs)}</strong>
                </div>
                <div className="sta-sum">
                  <span>Média por slide visitado</span>
                  <strong>{formatDuration(averageMs)}</strong>
                </div>
                <div className="sta-sum">
                  <span>Slides visitados</span>
                  <strong>
                    {visitedSlides} / {total}
                  </strong>
                </div>
              </div>
              <div className="sta-table-wrap">
                <table className="sta-table">
                  <thead>
                    <tr>
                      <th scope="col">#</th>
                      <th scope="col">Slide</th>
                      <th scope="col">Tempo</th>
                      <th scope="col">Visitas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {statsRows.map((row) => (
                      <tr key={row.key} className={row.position === index ? 'is-current' : undefined}>
                        <td className="sta-num">{row.position + 1}</td>
                        <td className="sta-name" title={row.title}>
                          {row.title}
                        </td>
                        <td className="sta-time">{formatDuration(row.ms)}</td>
                        <td className="sta-visits">{row.visits}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="sta-foot">
                <p className="sta-note">Tempo acumulado neste navegador.</p>
                <button type="button" className="sta-reset" onClick={resetAnalytics}>
                  Zerar estatísticas
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {timerOpen ? (
          <div
            className="sta-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Configurar cronômetro"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setTimerOpen(false);
            }}
          >
            <div className="sta-card tmr-card">
              <div className="sta-head">
                <div>
                  <p className="sta-kicker">Tempo</p>
                  <h2 className="sta-title">Cronômetro</h2>
                </div>
                <button
                  type="button"
                  className="sta-close"
                  onClick={() => setTimerOpen(false)}
                  aria-label="Fechar"
                >
                  ×
                </button>
              </div>
              <div className="tmr-body">
                <div className="tmr-modes" role="radiogroup" aria-label="Tipo de contagem">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={timerDraftMode === 'up'}
                    className={'tmr-mode' + (timerDraftMode === 'up' ? ' is-active' : '')}
                    onClick={() => setTimerDraftMode('up')}
                  >
                    <strong>Cronômetro</strong>
                    <span>Começa em 0 e conta para cima.</span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={timerDraftMode === 'down'}
                    className={'tmr-mode' + (timerDraftMode === 'down' ? ' is-active' : '')}
                    onClick={() => setTimerDraftMode('down')}
                  >
                    <strong>Temporizador</strong>
                    <span>Define um tempo e conta para baixo.</span>
                  </button>
                </div>

                {timerDraftMode === 'down' ? (
                  <div className="tmr-minutes">
                    <label htmlFor="tmr-minutes">Minutos</label>
                    <input
                      id="tmr-minutes"
                      type="number"
                      min={TIMER_MIN_MINUTES}
                      max={TIMER_MAX_MINUTES}
                      value={timerDraftMinutes}
                      onChange={(event) => setTimerDraftMinutes(Number(event.currentTarget.value))}
                    />
                    <div className="tmr-presets">
                      {TIMER_PRESETS.map((value) => (
                        <button
                          key={value}
                          type="button"
                          className={'tmr-preset' + (timerDraftMinutes === value ? ' is-active' : '')}
                          onClick={() => setTimerDraftMinutes(value)}
                        >
                          {value} min
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
              <div className="sta-foot tmr-foot">
                {timerConfig.enabled ? (
                  <button type="button" className="tmr-disable" onClick={disableTimer}>
                    Desativar
                  </button>
                ) : (
                  <span className="sta-note">Desativado por padrão.</span>
                )}
                <button type="button" className="tmr-apply" onClick={applyTimer}>
                  Ativar
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {helpOpen ? (
          <div
            className="pres-help"
            role="dialog"
            aria-modal="true"
            aria-label="Atalhos da apresentação"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setHelpOpen(false);
            }}
          >
            <div className="pres-help-card">
              <div className="pres-help-head">
                <h2>Atalhos da apresentação</h2>
                <span>Esc fecha</span>
              </div>
              <dl className="pres-help-grid">
                <dt>
                  <kbd>←</kbd>
                  <kbd>→</kbd>
                  <kbd>espaço</kbd>
                </dt>
                <dd>Navegar entre slides</dd>
                <dt>
                  <kbd>Home</kbd>
                  <kbd>End</kbd>
                </dt>
                <dd>Primeiro e último slide</dd>
                <dt>
                  <kbd>B</kbd>
                </dt>
                <dd>Tela preta (blackout)</dd>
                <dt>
                  <kbd>.</kbd>
                </dt>
                <dd>Tela branca</dd>
                <dt>
                  <kbd>?</kbd>
                </dt>
                <dd>Mostrar/ocultar estes atalhos</dd>
                <dt>
                  <kbd>L</kbd>
                </dt>
                <dd>Laser pointer que segue o mouse</dd>
                <dt>
                  <kbd>G</kbd>
                  <kbd>O</kbd>
                </dt>
                <dd>Grade de slides (visão geral)</dd>
                <dt>
                  <kbd>R</kbd>
                </dt>
                <dd>Modo técnico (reveal.js)</dd>
                <dt>
                  <kbd>E</kbd>
                </dt>
                <dd>Executar código (JavaScript / HTML)</dd>
                <dt>
                  <kbd>P</kbd>
                </dt>
                <dd>Abrir a janela do apresentador</dd>
                <dt>
                  <kbd>1</kbd>
                  <kbd>…</kbd>
                  <kbd>0</kbd>
                  <kbd>Enter</kbd>
                </dt>
                <dd>Digitar o número e pular para o slide</dd>
              </dl>
              <div className="pres-help-foot">
                <button type="button" className="pres-help-copy" onClick={copySlideLink}>
                  Copiar link deste slide
                </button>
                <button type="button" className="pres-help-close" onClick={() => setHelpOpen(false)}>
                  Fechar
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {overviewOpen ? (
          <div
            className="pres-overview"
            role="dialog"
            aria-modal="true"
            aria-label="Grade de slides"
          >
            <div className="pres-overview-head">
              <h2>
                Visão geral<span>{total} slides · Esc fecha</span>
              </h2>
              <button type="button" className="pres-help-close" onClick={() => setOverviewOpen(false)}>
                Fechar
              </button>
            </div>
            <div className="pres-overview-grid">
              {deck.map((item, position) => (
                <button
                  key={item.id ?? `${item.src}-${position}`}
                  type="button"
                  className={'pres-overview-item' + (position === index ? ' is-active' : '')}
                  aria-label={`Ir para o slide ${position + 1}`}
                  aria-current={position === index ? 'true' : undefined}
                  onClick={() => {
                    setIndex(position);
                    setOverviewOpen(false);
                  }}
                >
                  <img src={item.src} alt={item.alt ?? item.title ?? `Slide ${position + 1}`} loading="lazy" />
                  <span className="pres-overview-label">
                    <b>{position + 1}</b>
                    <span>{item.title ?? 'Sem título'}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : null}

      {remoteHint ? (
        <button
          type="button"
          className="presentation-remote-hint"
          onClick={() => {
            setRemoteHint(null);
            enterFullscreen();
          }}
        >
          {remoteHint}
        </button>
      ) : null}

      {collabOpen ? (
        <div
          className="col-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Colaboração ao vivo"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setCollabOpen(false);
          }}
        >
          <div className="col-card">
            <header className="col-head">
              <div>
                <p className="col-kicker">Colaboração</p>
                <h2 className="col-title">Editar em grupo</h2>
              </div>
              <button
                type="button"
                className="col-close"
                onClick={() => setCollabOpen(false)}
                aria-label="Fechar"
                title="Fechar (Esc)"
              >
                ×
              </button>
            </header>

            {!collab.active ? (
              <>
                <p className="col-desc">
                  Edições de slides aparecem para todos em tempo real. Inicie uma sessão e
                  compartilhe o código ou o link.
                </p>
                <label className="col-label" htmlFor="col-name-input">
                  Seu nome
                </label>
                <input
                  id="col-name-input"
                  className="col-input"
                  type="text"
                  value={collabName}
                  maxLength={40}
                  placeholder="Convidado"
                  onChange={(event) => setCollabName(event.target.value)}
                />
                <div className="col-actions">
                  <button type="button" className="col-primary" onClick={beginCollab}>
                    Iniciar sessão
                  </button>
                </div>
                <div className="col-sep" role="separator" />
                <label className="col-label" htmlFor="col-code-input">
                  Entrar com código
                </label>
                <div className="col-join">
                  <input
                    id="col-code-input"
                    className="col-input col-code-input"
                    type="text"
                    value={collabJoinCode}
                    maxLength={24}
                    placeholder="Ex.: A1B2C3"
                    autoComplete="off"
                    spellCheck={false}
                    onChange={(event) => {
                      setCollabJoinCode(event.target.value);
                      setCollabError(null);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        joinCollab();
                      }
                    }}
                  />
                  <button type="button" className="col-secondary" onClick={joinCollab}>
                    Entrar
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="col-qr">
                  {collabQr ? (
                    <div dangerouslySetInnerHTML={{ __html: collabQr }} />
                  ) : (
                    <span className="col-spinner" aria-hidden="true" />
                  )}
                </div>
                <p className="col-code">
                  Código <b>{collab.room}</b>
                </p>
                <p className="col-status" data-state={collab.status}>
                  <span className="col-dot" aria-hidden="true" />
                  {collab.status === 'error'
                    ? 'Não foi possível conectar. Tente novamente.'
                    : collab.status === 'connected'
                      ? collab.peers.length > 0
                        ? `${collab.peers.length + 1} participantes`
                        : 'Conectado · aguardando convidados'
                      : 'Conectando…'}
                </p>
                <div className="col-link-row">
                  <code className="col-link">{collabUrl(collab.room)}</code>
                  <button type="button" className="col-secondary" onClick={copyCollabLink}>
                    {collabCopied ? 'Copiado!' : 'Copiar link'}
                  </button>
                </div>
                <div className="col-people">
                  <p className="col-people-title">Participantes</p>
                  <ul className="col-list">
                    <li className="col-person">
                      <span className="col-person-dot is-self" aria-hidden="true" />
                      <span className="col-person-name">{collabName}</span>
                      <span className="col-person-tag">você</span>
                    </li>
                    {collab.peers.map((peer) => (
                      <li className="col-person" key={peer.id}>
                        <span
                          className="col-person-dot"
                          style={{ background: peer.color }}
                          aria-hidden="true"
                        />
                        <span className="col-person-name">{peer.name}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="col-actions">
                  <button type="button" className="col-danger" onClick={stopCollabSession}>
                    Encerrar sessão
                  </button>
                </div>
              </>
            )}
            {collabError ? <p className="col-error">{collabError}</p> : null}
          </div>
        </div>
      ) : null}

      {remoteOpen ? (
        <div
          className="presentation-remote"
          role="dialog"
          aria-modal="true"
          aria-label="Controle pelo celular"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeRemote();
          }}
        >
          <div className="presentation-remote-card">
            <button
              type="button"
              className="presentation-remote-close"
              onClick={closeRemote}
              aria-label="Fechar"
              title="Fechar"
            >
              ×
            </button>
            <p className="presentation-remote-kicker">Compartilhar com o celular</p>
            <div className="presentation-remote-tabs" role="tablist" aria-label="Canal do celular">
              <button
                type="button"
                role="tab"
                aria-selected={audienceTab === 'remote'}
                className={'presentation-remote-tab' + (audienceTab === 'remote' ? ' is-on' : '')}
                onClick={() => setAudienceTab('remote')}
              >
                Controle
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={audienceTab === 'audience'}
                className={'presentation-remote-tab' + (audienceTab === 'audience' ? ' is-on' : '')}
                onClick={() => setAudienceTab('audience')}
              >
                Plateia
              </button>
            </div>
            {audienceTab === 'remote' ? (
              <>
                <h2 className="presentation-remote-title">Use o celular como controle</h2>
                <p className="presentation-remote-desc">
                  Aponte a câmera do celular para o QR. Não precisa instalar nada.
                </p>
                <div className="presentation-remote-nets" role="group" aria-label="Onde está o celular">
                  <button
                    type="button"
                    className={'presentation-remote-net' + (remoteNet === 'local' ? ' is-on' : '')}
                    onClick={() => switchRemoteNetwork('local')}
                    aria-pressed={remoteNet === 'local'}
                  >
                    <strong>Mesma rede</strong>
                    <span>Celular e PC no mesmo Wi-Fi · mais rápido</span>
                  </button>
                  <button
                    type="button"
                    className={'presentation-remote-net' + (remoteNet === 'relay' ? ' is-on' : '')}
                    onClick={() => switchRemoteNetwork('relay')}
                    aria-pressed={remoteNet === 'relay'}
                  >
                    <strong>Redes diferentes</strong>
                    <span>Celular no 4G ou em outro Wi-Fi · via internet</span>
                  </button>
                </div>
                {remoteNet === 'relay' ? (
                  <p className="presentation-remote-net-note">
                    Passa por um relay na internet, cifrado de ponta a ponta. Pode ficar um pouco mais lento.
                  </p>
                ) : null}
                {remoteNet === 'relay' ? (
                  <div className="relay-block">
                    <button
                      type="button"
                      className="relay-toggle"
                      onClick={() => setBrokerOpen((value) => !value)}
                      aria-expanded={brokerOpen}
                    >
                      <span className="relay-toggle-label">Relay MQTT</span>
                      <code className="relay-toggle-url">{getRelayBrokerUrl()}</code>
                      <span className="relay-chevron" data-open={brokerOpen} aria-hidden="true">
                        ▾
                      </span>
                    </button>
                    {brokerOpen ? (
                      <div className="relay-panel">
                        <label className="relay-label" htmlFor="relay-broker-input">
                          URL do broker
                        </label>
                        <input
                          id="relay-broker-input"
                          className="relay-input"
                          type="text"
                          value={brokerDraft}
                          placeholder={DEFAULT_RELAY_BROKER}
                          spellCheck={false}
                          autoComplete="off"
                          onChange={(event) => {
                            setBrokerDraft(event.target.value);
                            setBrokerNotice(null);
                          }}
                        />
                        <div className="relay-actions">
                          <button type="button" className="relay-btn relay-btn-primary" onClick={saveRelayBroker}>
                            Salvar
                          </button>
                          <button type="button" className="relay-btn" onClick={resetRelayBroker}>
                            Restaurar padrão
                          </button>
                        </div>
                        {brokerNotice ? <p className="relay-notice">{brokerNotice}</p> : null}
                        <p className="relay-hint">
                          O celular recebe esta configuração pelo QR. Ao salvar, a sala atual é recriada.
                        </p>
                      </div>
                    ) : null}
                  </div>
                ) : null}
                <button
                  type="button"
                  className={'presentation-remote-qr' + (remoteOptionsOpen ? ' is-editing' : '')}
                  onClick={() => setRemoteOptionsOpen((open) => !open)}
                  aria-expanded={remoteOptionsOpen}
                  title="Código QR do controle remoto"
                >
                  {remoteQr ? (
                    <div dangerouslySetInnerHTML={{ __html: remoteQr }} />
                  ) : (
                    <span className="presentation-remote-spinner" aria-hidden="true" />
                  )}
                  <span className="presentation-remote-qr-hint">
                    Aponte a câmera do celular para o QR
                  </span>
                </button>
                <button
                  type="button"
                  className={'presentation-remote-config' + (remoteOptionsOpen ? ' is-on' : '')}
                  onClick={() => setRemoteOptionsOpen((open) => !open)}
                  aria-expanded={remoteOptionsOpen}
                  aria-controls="remote-caps-panel"
                >
                  {ICON_GEAR}
                  <span>Configuração</span>
                </button>
                {remoteOptionsOpen ? (
                  <div
                    id="remote-caps-panel"
                    className="presentation-remote-caps"
                    role="group"
                    aria-label="Configuração do controle remoto"
                  >
                    <p className="presentation-remote-caps-title">Configuração do controle remoto</p>
                    {REMOTE_CAP_LABELS.map(([key, label]) => (
                      <label className="presentation-remote-cap" key={key}>
                        <input
                          type="checkbox"
                          checked={remoteCaps[key]}
                          onChange={() => toggleRemoteCap(key)}
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                    <button type="button" className="relay-btn" onClick={resetRemoteCaps}>
                      Mostrar tudo
                    </button>
                  </div>
                ) : null}
                <p className="presentation-remote-code">
                  Código <b>{remoteCode}</b>
                </p>
                <p
                  className="presentation-remote-status"
                  data-state={remoteError ? 'error' : remotePeers > 0 ? 'connected' : 'waiting'}
                >
                  <span className="presentation-remote-dot" aria-hidden="true" />
                  {remoteError ?? (remotePeers > 1 ? `${remotePeers} celulares conectados` : remotePeers === 1 ? 'Celular conectado' : 'Aguardando o celular…')}
                </p>
                {remoteWarning ? (
                  <p className="presentation-remote-warn">{remoteWarning}</p>
                ) : null}
              </>
            ) : (
              <>
                <h2 className="presentation-remote-title">Plateia: enquetes e perguntas</h2>
                <p className="presentation-remote-desc">
                  Um QR separado para a plateia votar e enviar perguntas, sem interferir no controle.
                </p>
                <div className="presentation-remote-nets" role="group" aria-label="Canal da plateia">
                  <button
                    type="button"
                    className={'presentation-remote-net' + (audienceNet === 'local' ? ' is-on' : '')}
                    onClick={() => switchAudienceNetwork('local')}
                    aria-pressed={audienceNet === 'local'}
                  >
                    <strong>Mesma rede</strong>
                    <span>Plateia no mesmo Wi-Fi · mais rápido</span>
                  </button>
                  <button
                    type="button"
                    className={'presentation-remote-net' + (audienceNet === 'relay' ? ' is-on' : '')}
                    onClick={() => switchAudienceNetwork('relay')}
                    aria-pressed={audienceNet === 'relay'}
                  >
                    <strong>Redes diferentes</strong>
                    <span>Plateia no 4G ou em outro Wi-Fi · via internet</span>
                  </button>
                </div>
                <button
                  type="button"
                  className={'relay-btn' + (audienceActive ? '' : ' relay-btn-primary')}
                  onClick={() => {
                    if (audienceActive) stopAudienceChannel();
                    else void startAudienceChannel(audienceNet);
                  }}
                >
                  {audienceActive ? 'Encerrar plateia' : 'Iniciar plateia'}
                </button>
                {audienceActive ? (
                  <>
                    <div className="presentation-remote-qr">
                      {audienceQr ? (
                        <div dangerouslySetInnerHTML={{ __html: audienceQr }} />
                      ) : (
                        <span className="presentation-remote-spinner" aria-hidden="true" />
                      )}
                    </div>
                    <p className="presentation-remote-code">
                      Código da plateia <b>{audienceCode || remoteCode}</b>
                    </p>
                    <p
                      className="presentation-remote-status"
                      data-state={audiencePeers > 0 ? 'connected' : 'waiting'}
                    >
                      <span className="presentation-remote-dot" aria-hidden="true" />
                      {audiencePeers > 0
                        ? `${audiencePeers} ${audiencePeers === 1 ? 'participante' : 'participantes'} na plateia`
                        : 'Aguardando a plateia…'}
                    </p>
                    <div className="presentation-remote-copy">
                      <code className="presentation-remote-link">{audienceUrl(audienceCode || remoteCode, audienceNet)}</code>
                      <button type="button" className="relay-btn" onClick={copyAudienceLink}>
                        {audienceCopied ? 'Copiado!' : 'Copiar link'}
                      </button>
                    </div>
                    {audienceQuestions.length > 0 ? (
                      <div className="presentation-remote-questions">
                        <p className="presentation-remote-questions-title">
                          Perguntas recebidas
                        </p>
                        <ul className="pol-questions">
                          {audienceQuestions.slice(-4).map((question) => (
                            <li className="pol-question-item" key={question.id}>
                              <div className="pol-question-main">
                                <div className="pol-question-head">
                                  <span className="pol-question-name">
                                    {question.name?.trim() || 'Anônimo'}
                                  </span>
                                </div>
                                <p className="pol-question-text">{question.text}</p>
                              </div>
                            </li>
                          ))}
                        </ul>
                        <button
                          type="button"
                          className="relay-btn"
                          onClick={() => {
                            setRemoteOpen(false);
                            setAudienceOpen(true);
                          }}
                        >
                          Ver todas ({audienceQuestions.length})
                        </button>
                      </div>
                    ) : null}
                  </>
                ) : (
                  <p className="presentation-remote-net-note">
                    Inicie a plateia para gerar o QR de votação e perguntas.
                  </p>
                )}
                {audienceError ? <p className="presentation-remote-warn">{audienceError}</p> : null}
              </>
            )}
          </div>
        </div>
      ) : null}

      {audienceOpen ? (
        <div
          className="pol-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Enquetes e perguntas da plateia"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setAudienceOpen(false);
          }}
        >
          <div className="pol-card">
            <header className="pol-head">
              <div className="pol-head-titles">
                <p className="pol-kicker">Plateia</p>
                <h2 className="pol-title">Enquetes e Q&amp;A</h2>
              </div>
              <div className="pol-head-meta">
                <span className="pol-participants" aria-label={`${audiencePeers} participantes`}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="9" cy="8" r="3" />
                    <path d="M2 20a7 7 0 0 1 14 0" />
                    <path d="M17 5a3 3 0 0 1 0 6" />
                    <path d="M19 20a6 6 0 0 0-3-5" />
                  </svg>
                  {audiencePeers}
                </span>
                <button
                  type="button"
                  className="pol-close"
                  onClick={() => setAudienceOpen(false)}
                  aria-label="Fechar"
                  title="Fechar"
                >
                  ×
                </button>
              </div>
            </header>

            {!audienceActive ? (
              <div className="pol-inactive">
                <p>O canal da plateia não está ativo.</p>
                <button type="button" className="pol-primary" onClick={() => void startAudienceChannel(audienceNet)}>
                  Iniciar plateia
                </button>
                <p className="pol-hint">Inicie para receber votos e perguntas. O QR fica no modal de controle, aba Plateia.</p>
              </div>
            ) : null}
            {audienceError ? <p className="pol-error">{audienceError}</p> : null}

            <section className="pol-section">
              <div className="pol-section-head">
                <h3>Enquetes ({audiencePolls.length})</h3>
                {audiencePolls.length > 0 ? (
                  <span className="pol-count-badge">{audiencePolls.filter((poll) => poll.open).length} abertas</span>
                ) : null}
              </div>
              {audiencePolls.length === 0 ? (
                <p className="pol-empty">Nenhuma enquete ativa.</p>
              ) : (
                <ul className="pol-poll-list">
                  {audiencePolls.map((poll) => {
                    const votes = audienceVoteCounts[poll.id] ?? [];
                    const totalVotes = votes.reduce((sum, value) => sum + value, 0);
                    return (
                      <li className="pol-poll" key={poll.id}>
                        <div className="pol-poll-head">
                          <span className="pol-badge" data-open={poll.open}>
                            {poll.open ? 'Votação aberta' : 'Votação fechada'}
                          </span>
                          <button
                            type="button"
                            className="pol-remove-question"
                            onClick={() => removeAudiencePoll(poll.id)}
                            aria-label="Remover enquete"
                            title="Remover enquete"
                          >
                            ×
                          </button>
                        </div>
                        <p className="pol-question">{poll.question}</p>
                        <ul className="pol-results">
                          {poll.options.map((option, position) => {
                            const count = votes[position] ?? 0;
                            const percent = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                            return (
                              <li className="pol-result" key={`${poll.id}-${position}`}>
                                <div className="pol-result-top">
                                  <span className="pol-result-label">{option}</span>
                                  <span className="pol-result-count">{percent}% · {count}</span>
                                </div>
                                <div className="pol-bar" aria-hidden="true">
                                  <span style={{ width: `${percent}%` }} />
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                        <p className="pol-total">{totalVotes} {totalVotes === 1 ? 'voto' : 'votos'}</p>
                        <div className="pol-actions">
                          <button
                            type="button"
                            className="pol-primary"
                            onClick={() => updateAudiencePoll(poll.id, { open: !poll.open })}
                          >
                            {poll.open ? 'Fechar votação' : 'Abrir votação'}
                          </button>
                          <button type="button" onClick={() => beginPollDraft(poll)}>
                            Editar enquete
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              {!pollEditing ? (
                <button type="button" className="pol-create" onClick={() => beginPollDraft(null)}>
                  Criar nova enquete
                </button>
              ) : (
                <form
                  className="pol-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    savePollDraft();
                  }}
                >
                  <label className="pol-field-label" htmlFor="pol-question-input">
                    {pollEditingId ? 'Editar pergunta' : 'Nova pergunta'}
                  </label>
                  <input
                    id="pol-question-input"
                    className="pol-field"
                    type="text"
                    value={pollDraftQuestion}
                    maxLength={300}
                    placeholder="Qual o tema mais importante?"
                    onChange={(event) => setPollDraftQuestion(event.target.value)}
                  />
                  <div className="pol-options-head">
                    <span className="pol-field-label">Opções (2 a {AUDIENCE_MAX_OPTIONS})</span>
                    {pollDraftOptions.length < AUDIENCE_MAX_OPTIONS ? (
                      <button
                        type="button"
                        className="pol-add-option"
                        onClick={() => setPollDraftOptions((current) => [...current, ''])}
                      >
                        + Adicionar opção
                      </button>
                    ) : null}
                  </div>
                  {pollDraftOptions.map((option, position) => (
                    <div className="pol-option-row" key={position}>
                      <label className="pol-option-label" htmlFor={`pol-option-${position}`}>
                        {position + 1}
                      </label>
                      <textarea
                        id={`pol-option-${position}`}
                        className="pol-field pol-field-option"
                        rows={1}
                        value={option}
                        maxLength={120}
                        placeholder={`Opção ${position + 1}`}
                        onChange={(event) =>
                          setPollDraftOptions((current) =>
                            current.map((value, index) => (index === position ? event.target.value : value)),
                          )
                        }
                      />                      {pollDraftOptions.length > 2 ? (
                        <button
                          type="button"
                          className="pol-remove-option"
                          onClick={() =>
                            setPollDraftOptions((current) => current.filter((_, index) => index !== position))
                          }
                          aria-label={`Remover opção ${position + 1}`}
                        >
                          ×
                        </button>
                      ) : null}
                    </div>
                  ))}
                  <div className="pol-actions">
                    <button type="submit" className="pol-primary" disabled={!pollDraftReady}>
                      {pollEditingId ? 'Salvar alterações' : 'Criar enquete'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPollEditing(false);
                        setPollEditingId(null);
                      }}
                    >
                      Cancelar
                    </button>
                  </div>
                </form>
              )}
            </section>

            <section className="pol-section">
              <div className="pol-section-head">
                <h3>Perguntas recebidas ({audienceQuestions.length})</h3>
                {audienceQuestions.length > 0 ? (
                  <button type="button" className="pol-clear" onClick={clearAudienceQuestions}>
                    Limpar perguntas
                  </button>
                ) : null}
              </div>
              {audienceQuestions.length === 0 ? (
                <p className="pol-empty">Nenhuma pergunta ainda.</p>
              ) : (
                <ul className="pol-questions">
                  {audienceQuestions.map((question) => (
                    <li className="pol-question-item" key={question.id}>
                      <div className="pol-question-main">
                        <div className="pol-question-head">
                          <span className="pol-question-name">{question.name?.trim() || 'Anônimo'}</span>
                          <span className="pol-question-time">
                            {new Date(question.at).toLocaleTimeString('pt-BR', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <p className="pol-question-text">{question.text}</p>
                      </div>
                      <button
                        type="button"
                        className="pol-remove-question"
                        onClick={() => removeAudienceQuestion(question.id)}
                        aria-label="Remover pergunta"
                        title="Remover pergunta"
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      ) : null}

      {playerOpen && video ? (
        <div
          className="presentation-player"
          role="dialog"
          aria-modal="true"
          aria-label={currentItem?.title ?? 'Vídeo'}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPlayerOpen(false);
          }}
        >
          <button
            type="button"
            className="presentation-player-close"
            onClick={() => setPlayerOpen(false)}
            aria-label="Fechar vídeo"
            title="Fechar vídeo"
          >
            Fechar
          </button>
          <div className="presentation-player-frame">
            {video.kind === 'video' ? (
              <video key={video.src} src={video.src} controls autoPlay playsInline />
            ) : (
              <iframe
                key={video.src}
                src={video.src}
                title={currentItem?.title ?? 'Vídeo'}
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
              />
            )}
          </div>
          <a
            className="presentation-player-open"
            href={video.src}
            target="_blank"
            rel="noreferrer noopener"
          >
            Abrir em nova aba
          </a>
        </div>
      ) : null}

      {canvasOpen && diagrams.length > 0 ? (
        <Suspense fallback={null}>
          <SlideCanvas
            diagrams={diagrams}
            title={currentItem?.title}
            onClose={() => setCanvasOpen(false)}
            onHandle={registerCanvasHandle}
            onLocalView={sendLocalCanvasView}
          />
        </Suspense>
      ) : null}

      {revealOpen ? (
        <Suspense fallback={null}>
          <RevealDeck
            onClose={() => setRevealOpen(false)}
            onHandle={registerRevealHandle}
          />
        </Suspense>
      ) : null}

      {whiteboardOpen ? (
        <Suspense fallback={null}>
          <Whiteboard onClose={() => setWhiteboardOpen(false)} />
        </Suspense>
      ) : null}

      {runnerOpen ? (
        <Suspense fallback={null}>
          <CodeRunnerPanel onClose={() => setRunnerOpen(false)} />
        </Suspense>
      ) : null}

      {editorOpen ? (
        <SlideEditor
          key={editingIndex ?? 'new'}
          initial={editingDraft ?? undefined}
          editing={editingIndex !== null}
          onClose={() => {
            setEditorOpen(false);
            setEditingIndex(null);
            setEditingDraft(null);
          }}
          onSave={handleSaveSlide}
        />
      ) : null}

      {orderOpen ? (
        <SlideOrder
          items={deck}
          onReorder={handleReorder}
          onEdit={(target) => {
            setOrderOpen(false);
            openEditSlide(target);
          }}
          onClose={() => setOrderOpen(false)}
        />
      ) : null}
      </div>
    </div>
  );
}
