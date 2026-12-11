import { toJpeg } from 'html-to-image';
import type { PaperCurlItem } from '@/components/ui/paper-curl-carousel';

export type SlideCard = {
  enabled: boolean;
  title: string;
  hint: string;
  color: string;
  size?: number;
  x?: number;
  y?: number;
};

export const CARD_BASE_SIZE = 520;
export const CARD_MIN_SIZE = 240;
export const CARD_MAX_SIZE = 880;

export function cardSide(card: SlideCard): number {
  const size = card.size ?? CARD_BASE_SIZE;
  return Math.min(CARD_MAX_SIZE, Math.max(CARD_MIN_SIZE, Math.round(size)));
}

export const DEFAULT_CARD: SlideCard = {
  enabled: true,
  title: 'Arquitetura do sistema',
  hint: 'Clique para visualizar',
  color: '#003680',
};

export const CARD_COLORS = ['#003680', '#1351b4', '#0f766e', '#6d28d9', '#b45309', '#1f1f1b'] as const;


export type SlideBlock =
  | {
      id: string;
      kind: 'text';
      text: string;
      font: string;
      size: number;
      color: string;
      align: 'left' | 'center' | 'right';
      bold: boolean;
      italic: boolean;
    }
  | { id: string; kind: 'image'; src: string; caption: string; card?: SlideCard }
  | { id: string; kind: 'video'; url: string }
  | { id: string; kind: 'mermaid'; code: string; svg: string; card?: SlideCard }
  | { id: string; kind: 'code'; code: string; lang: string; theme: string }
  | { id: string; kind: 'math'; latex: string; display?: boolean }
  | { id: string; kind: 'chart'; option: string; theme?: string }
  | { id: string; kind: 'background'; src: string; dim?: number };

export const CODE_LANGUAGES = [
  'typescript',
  'javascript',
  'tsx',
  'jsx',
  'json',
  'bash',
  'python',
  'java',
  'sql',
  'html',
  'css',
  'csharp',
  'go',
  'rust',
  'yaml',
  'markdown',
] as const;

export type CodeLanguage = (typeof CODE_LANGUAGES)[number];

export const CODE_THEMES = ['github-dark', 'github-light', 'vitesse-dark', 'nord'] as const;

export type CodeTheme = (typeof CODE_THEMES)[number];

export const CHART_THEMES = ['default', 'dark'] as const;

export type ChartTheme = (typeof CHART_THEMES)[number];

export const DEFAULT_CHART_OPTION = JSON.stringify(
  {
    tooltip: { trigger: 'axis' },
    grid: { left: 48, right: 24, top: 40, bottom: 40 },
    xAxis: { type: 'category', data: ['Jan', 'Fev', 'Mar'] },
    yAxis: { type: 'value' },
    series: [
      {
        name: 'Vendas',
        type: 'bar',
        data: [120, 200, 150],
        itemStyle: { color: '#52a8ff' },
      },
    ],
  },
  null,
  2,
);

const CHART_CAPTURE_W = 1288;
const CHART_CAPTURE_H = 560;

export type SlideDraft = {
  title: string;
  subtitle: string;
  blocks: SlideBlock[];
};

export const CAPTURE_W = 1440;
export const CAPTURE_H = 900;


export function cloneSlideBlock(block: SlideBlock): SlideBlock {
  if (block.kind === 'image' || block.kind === 'mermaid') {
    return { ...block, card: block.card ? { ...block.card } : undefined };
  }
  return { ...block };
}

export function cloneSlideDraft(draft: SlideDraft): SlideDraft {
  return {
    title: draft.title,
    subtitle: draft.subtitle,
    blocks: draft.blocks.map(cloneSlideBlock),
  };
}

let slideSeq = 0;
const nextSlideId = (): string => `slide-${Date.now()}-${slideSeq++}`;


export const FONT_OPTIONS = [
  { label: 'Inter (padrão)', value: 'Inter, ui-sans-serif, system-ui, sans-serif' },
  { label: 'Arial', value: 'Arial, Helvetica, sans-serif' },
  { label: 'Times New Roman', value: '"Times New Roman", Times, serif' },
  { label: 'Georgia', value: 'Georgia, "Times New Roman", serif' },
  { label: 'Garamond', value: 'Garamond, "Times New Roman", serif' },
  { label: 'Verdana', value: 'Verdana, Geneva, sans-serif' },
  { label: 'Tahoma', value: 'Tahoma, Verdana, sans-serif' },
  { label: 'Trebuchet MS', value: '"Trebuchet MS", Helvetica, sans-serif' },
  { label: 'Courier New', value: '"Courier New", Courier, monospace' },
  { label: 'Consolas', value: 'Consolas, "Courier New", monospace' },
] as const;

export type VideoEmbed = { src: string; kind: 'iframe' | 'video' };

const YOUTUBE_ID = /^[\w-]{6,}$/;


function youtubeStart(value: string | null): number | null {
  if (!value) return null;
  if (/^\d+$/.test(value)) return Number(value);
  const match = value.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/i);
  if (!match) return null;
  const [, h, m, s] = match;
  return Number(h ?? 0) * 3600 + Number(m ?? 0) * 60 + Number(s ?? 0);
}


export function parseVideoUrl(raw: string): VideoEmbed | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const url = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)
    ? trimmed
    : trimmed.startsWith('//')
      ? `https:${trimmed}`
      : `https://${trimmed}`;
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    const parts = u.pathname.split('/').filter(Boolean);

    const isYouTube =
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtube-nocookie.com';
    if (isYouTube) {
      const fromPath =
        parts[0] === 'shorts' || parts[0] === 'live' || parts[0] === 'embed' || parts[0] === 'v'
          ? parts[1]
          : undefined;
      const id = (u.searchParams.get('v') || fromPath || '').trim();
      if (!YOUTUBE_ID.test(id)) return null;
      const start = youtubeStart(u.searchParams.get('start') ?? u.searchParams.get('t'));
      return {
        src: `https://www.youtube.com/embed/${id}${start ? `?start=${start}` : ''}`,
        kind: 'iframe',
      };
    }
    if (host === 'youtu.be') {
      const id = (parts[0] ?? '').trim();
      if (!YOUTUBE_ID.test(id)) return null;
      const start = youtubeStart(u.searchParams.get('t') ?? u.searchParams.get('start'));
      return {
        src: `https://www.youtube.com/embed/${id}${start ? `?start=${start}` : ''}`,
        kind: 'iframe',
      };
    }
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const id = host === 'player.vimeo.com' ? parts[1] : parts[0];
      if (!id || !/^\d+$/.test(id)) return null;
      return { src: `https://player.vimeo.com/video/${id}`, kind: 'iframe' };
    }
    if (host === 'drive.google.com') {
      const id = parts[0] === 'file' && parts[1] === 'd' ? parts[2] : undefined;
      if (id) return { src: `https://drive.google.com/file/d/${id}/preview`, kind: 'iframe' };
    }
    if (/\.(mp4|webm|ogg|ogv|mov|m4v)(\?|#|$)/i.test(u.pathname)) {
      return { src: u.href, kind: 'video' };
    }
    return { src: u.href, kind: 'iframe' };
  } catch {
    return null;
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

type ShikiLib = {
  codeToHtml: (code: string, options: { lang: string; theme: string }) => Promise<string>;
};

let shikiPromise: Promise<ShikiLib> | null = null;
function loadShiki(): Promise<ShikiLib> {
  if (!shikiPromise) {
    shikiPromise = import('shiki').then((mod) => ({
      codeToHtml: mod.codeToHtml as unknown as ShikiLib['codeToHtml'],
    }));
  }
  return shikiPromise;
}

type KatexLib = {
  renderToString: (tex: string, options: { displayMode: boolean; throwOnError: boolean; output: 'html' }) => string;
};

let katexPromise: Promise<KatexLib> | null = null;
function loadKatex(): Promise<KatexLib> {
  if (!katexPromise) {
    katexPromise = import('katex').then((mod) => {
      const katex = (mod.default ?? mod) as unknown as KatexLib;
      return { renderToString: katex.renderToString.bind(katex) };
    });
  }
  return katexPromise;
}

type EchartsLib = typeof import('echarts');

let echartsPromise: Promise<EchartsLib> | null = null;
function loadEcharts(): Promise<EchartsLib> {
  if (!echartsPromise) echartsPromise = import('echarts');
  return echartsPromise;
}

const chartPlaceholderHtml =
  '<div style="display:flex;align-items:center;justify-content:center;max-height:560px;padding:24px;border:1px dashed #1F3A4D;border-radius:12px;color:#8FA6B8;font-size:15px;text-align:center">Gráfico inválido — verifique o JSON da opção ECharts.</div>';

export async function renderChartImage(
  block: Extract<SlideBlock, { kind: 'chart' }>,
  width: number,
  height: number,
): Promise<string> {
  const option = JSON.parse(block.option) as Record<string, unknown>;
  const echarts = await loadEcharts();
  const el = document.createElement('div');
  el.style.position = 'fixed';
  el.style.left = '-20000px';
  el.style.top = '0';
  el.style.width = `${width}px`;
  el.style.height = `${height}px`;
  document.body.appendChild(el);
  const theme = block.theme === 'dark' ? 'dark' : undefined;
  const chart = echarts.init(el, theme, { renderer: 'canvas' });
  try {
    chart.setOption(option);
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });
    return chart.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: '#0B1118' });
  } finally {
    chart.dispose();
    el.remove();
  }
}

export async function renderChartBlockHtml(
  block: Extract<SlideBlock, { kind: 'chart' }>,
): Promise<string> {
  try {
    const url = await renderChartImage(block, CHART_CAPTURE_W, CHART_CAPTURE_H);
    return `<div style="display:flex;justify-content:center"><img src="${url}" alt="" style="max-width:100%;max-height:560px;object-fit:contain;border-radius:12px;background:#0B1118" /></div>`;
  } catch {
    return chartPlaceholderHtml;
  }
}

const CODE_FONT = "Consolas, ui-monospace, 'Courier New', monospace";
const CODE_BASE_STYLE =
  'margin:0;padding:22px 26px;font-family:' +
  CODE_FONT +
  ';font-size:19px;line-height:1.5;font-variant-ligatures:none;';

function fallbackCodeHtml(code: string, background = '#0E1726'): string {
  return `<pre style="${CODE_BASE_STYLE}background:${background};color:#F2F7FC;border-radius:12px;overflow:hidden;white-space:pre-wrap;word-break:break-word"><code>${escapeHtml(code)}</code></pre>`;
}

function mergePreStyle(html: string): string {
  return html.replace(/<pre([^>]*?)style="([^"]*)"/, (_match, attrs: string, style: string) => {
    return `<pre${attrs}style="${style};${CODE_BASE_STYLE}"`;
  });
}

export async function renderCodeBlock(
  block: Extract<SlideBlock, { kind: 'code' }>,
): Promise<string> {
  const source = block.code.replace(/\s+$/, '') || ' ';
  try {
    const shiki = await loadShiki();
    const html = await shiki.codeToHtml(source, { lang: block.lang, theme: block.theme });
    return `<div style="border-radius:12px;overflow:hidden;max-height:560px;background:#0E1726">${mergePreStyle(html)}</div>`;
  } catch {
    return fallbackCodeHtml(block.code);
  }
}

export async function renderMathHtml(latex: string, display: boolean): Promise<string> {
  const source = latex.trim();
  if (!source) {
    return `<div style="padding:18px 22px;border:1px dashed #1F3A4D;border-radius:10px;color:#8FA6B8;font-size:15px;text-align:center">Fórmula vazia — escreva um LaTeX.</div>`;
  }
  try {
    const katex = await loadKatex();
    const html = katex.renderToString(source, { displayMode: display, throwOnError: false, output: 'html' });
    const size = display ? 34 : 24;
    return `<div style="text-align:center;color:#F2F7FC;font-size:${size}px;line-height:1.25;overflow:hidden">${html}</div>`;
  } catch {
    return `<div style="text-align:center;color:#F2F7FC;font-size:20px;line-height:1.4;white-space:pre-wrap">${escapeHtml(source)}</div>`;
  }
}

function textBlockHtml(block: Extract<SlideBlock, { kind: 'text' }>): string {
  const style = [
    `font-family:${block.font}`,
    `font-size:${block.size}px`,
    `color:${block.color}`,
    `text-align:${block.align}`,
    `font-weight:${block.bold ? 700 : 400}`,
    `font-style:${block.italic ? 'italic' : 'normal'}`,
    'line-height:1.45',
    'margin:0',
    'white-space:pre-wrap',
  ].join(';');
  return `<p style="${style}">${escapeHtml(block.text)}</p>`;
}

const CARD_ICON = (size: number): string =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 2 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 17 9 5 9-5"/></svg>`;

const clampPercent = (value: number): number => Math.min(100, Math.max(0, value));


function cardBlockHtml(card: SlideCard, blockId: string): string {
  const merged: SlideCard = { ...DEFAULT_CARD, ...card };
  const side = cardSide(merged);
  const k = side / CARD_BASE_SIZE;
  const px = (value: number): string => `${Math.round(value * k)}px`;
  const positioned = typeof merged.x === 'number' && typeof merged.y === 'number';
  const style = [
    positioned ? 'position:absolute' : 'align-self:center',
    'flex:0 0 auto',
    'box-sizing:border-box',
    `width:${side}px`,
    `height:${side}px`,
    `border-radius:${px(36)}`,
    'background:' + merged.color,
    'color:#ffffff',
    'display:flex',
    'flex-direction:column',
    'align-items:center',
    'justify-content:center',
    'text-align:center',
    `padding:${px(56)}`,
    `gap:${px(22)}`,
    positioned
      ? `left:${clampPercent(merged.x!)}%;top:${clampPercent(merged.y!)}%;transform:translate(-50%,-50%);margin:0;z-index:2`
      : 'margin:8px auto 0',
    'box-shadow:0 22px 60px rgba(15,23,42,0.22)',
  ].join(';');
  const badge =
    `<span style="display:inline-flex;align-items:center;justify-content:center;width:${px(104)};height:${px(104)};border-radius:${px(26)};border:2px solid rgba(255,255,255,0.72);background:rgba(255,255,255,0.1)">` +
    CARD_ICON(Math.round(46 * k)) +
    '</span>';
  return `<div data-card="1" data-card-block="${escapeHtml(blockId)}" style="${style}">${badge}<strong style="font-size:${px(28)};line-height:1.15;font-weight:700;letter-spacing:-0.01em">${escapeHtml(merged.title)}</strong><span style="font-size:${px(16)};line-height:1.4;opacity:0.78">${escapeHtml(merged.hint)}</span></div>`;
}


function isPositionedCard(block: SlideBlock): boolean {
  if (block.kind !== 'image' && block.kind !== 'mermaid') return false;
  const card = block.card;
  return !!card?.enabled && typeof card.x === 'number' && typeof card.y === 'number';
}

function imageBlockHtml(block: Extract<SlideBlock, { kind: 'image' }>): string {
  if (block.card?.enabled) return cardBlockHtml(block.card, block.id);
  const caption = block.caption
    ? `<figcaption style="margin-top:8px;font-size:15px;color:#9FB3C8;text-align:center">${escapeHtml(block.caption)}</figcaption>`
    : '';
  return `<figure style="margin:0;display:flex;flex-direction:column;align-items:center;min-height:0"><img src="${block.src}" alt="" style="max-width:100%;max-height:430px;object-fit:contain;border-radius:10px;display:block" />${caption}</figure>`;
}

function videoPosterHtml(block: Extract<SlideBlock, { kind: 'video' }>): string {
  const label = (() => {
    try {
      return new URL(block.url).hostname.replace(/^www\./, '');
    } catch {
      return block.url;
    }
  })();
  return `<div style="display:flex;align-items:center;gap:20px;padding:22px 26px;border-radius:14px;background:#141414;color:#fff">
    <span style="display:inline-flex;align-items:center;justify-content:center;width:64px;height:64px;border-radius:50%;background:#fff;flex:0 0 auto">
      <span style="display:block;width:0;height:0;border-left:22px solid #141414;border-top:13px solid transparent;border-bottom:13px solid transparent;margin-left:6px"></span>
    </span>
    <span style="min-width:0">
      <strong style="display:block;font-size:22px;font-weight:700">Vídeo</strong>
      <span style="display:block;font-size:15px;opacity:.7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(block.url)}</span>
    </span>
    <span style="margin-left:auto;font-size:13px;opacity:.55">${escapeHtml(label)}</span>
  </div>`;
}

function mermaidBlockHtml(block: Extract<SlideBlock, { kind: 'mermaid' }>): string {
  if (!block.svg) {
    return `<div style="padding:24px;border:1px dashed #1F3A4D;border-radius:10px;color:#8FA6B8;font-size:15px">Diagrama vazio — cole um código Mermaid.</div>`;
  }
  if (block.card?.enabled) return cardBlockHtml(block.card, block.id);
  return `<div style="display:flex;justify-content:center;align-items:center;max-height:560px;overflow:hidden">${block.svg}</div>`;
}


function backgroundBlockHtml(block: Extract<SlideBlock, { kind: 'background' }>): string {
  if (!block.src) return '';
  const dim = Math.min(0.85, Math.max(0, block.dim ?? 0));
  const image = `<img src="${escapeHtml(block.src)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:0" />`;
  const veil =
    dim > 0
      ? `<div style="position:absolute;inset:0;background:rgba(11,17,24,${dim});z-index:0"></div>`
      : '';
  return image + veil;
}


export async function buildSlideMarkup(draft: SlideDraft): Promise<string> {
  const rendered = new Map<string, string>();
  await Promise.all(
    draft.blocks.map(async (block) => {
      if (block.kind === 'code') {
        rendered.set(block.id, await renderCodeBlock(block));
      } else if (block.kind === 'math') {
        rendered.set(block.id, await renderMathHtml(block.latex, !!block.display));
      } else if (block.kind === 'chart') {
        rendered.set(block.id, await renderChartBlockHtml(block));
      }
    }),
  );
  const background = draft.blocks.find(
    (block): block is Extract<SlideBlock, { kind: 'background' }> => block.kind === 'background',
  );
  const blocks = draft.blocks
    .filter((block) => block.kind !== 'background')
    .filter((block) => !isPositionedCard(block))
    .map((block) => {
      if (block.kind === 'text') return textBlockHtml(block);
      if (block.kind === 'image') return imageBlockHtml(block);
      if (block.kind === 'video') return videoPosterHtml(block);
      if (block.kind === 'code') {
        return rendered.get(block.id) ?? fallbackCodeHtml(block.code);
      }
      if (block.kind === 'math') {
        return rendered.get(block.id) ?? `<div style="text-align:center;color:#F2F7FC;font-size:20px">${escapeHtml(block.latex)}</div>`;
      }
      if (block.kind === 'chart') {
        return rendered.get(block.id) ?? chartPlaceholderHtml;
      }
      return mermaidBlockHtml(block);
    })
    .join('');

  
  
  const floatingCards = draft.blocks
    .filter((block): block is Extract<SlideBlock, { kind: 'image' | 'mermaid' }> => isPositionedCard(block))
    .map((block) => cardBlockHtml(block.card!, block.id))
    .join('');
  const cardLayer = floatingCards
    ? `<div style="position:absolute;inset:0;z-index:2;pointer-events:none">${floatingCards}</div>`
    : '';

  const header = [
    draft.title
      ? `<h1 style="margin:0;font-size:46px;line-height:1.1;font-weight:700;color:#F2F7FC;letter-spacing:-0.02em">${escapeHtml(draft.title)}</h1>`
      : '',
    draft.subtitle
      ? `<p style="margin:0;font-size:21px;line-height:1.5;color:#9FB3C8">${escapeHtml(draft.subtitle)}</p>`
      : '',
  ].join('');

  const content = `<div style="position:relative;z-index:1;display:flex;flex-direction:column;gap:22px;min-height:0">${header}${blocks}</div>`;
  const bg = background ? backgroundBlockHtml(background) : '';

  return `<div style="position:relative;box-sizing:border-box;width:${CAPTURE_W}px;height:${CAPTURE_H}px;padding:64px 76px;background:#0B1118;color:#F2F7FC;font-family:Inter, ui-sans-serif, system-ui, sans-serif;overflow:hidden">${bg}${cardLayer}${content}</div>`;
}


export async function captureDraft(draft: SlideDraft): Promise<PaperCurlItem> {
  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-20000px';
  host.style.top = '0';
  host.style.width = `${CAPTURE_W}px`;
  host.style.height = `${CAPTURE_H}px`;
  host.style.zIndex = '-1';
  host.style.pointerEvents = 'none';
  host.innerHTML = await buildSlideMarkup(draft);
  document.body.appendChild(host);

  try {
    await document.fonts.ready.catch(() => undefined);
    const hasMath = draft.blocks.some((block) => block.kind === 'math');
    const src = await toJpeg(host.firstElementChild as HTMLElement, {
      width: CAPTURE_W,
      height: CAPTURE_H,
      pixelRatio: 1.5,
      quality: 0.92,
      backgroundColor: '#0B1118',
      cacheBust: true,
      fontEmbedCSS: hasMath ? undefined : '',
    });

    const videoBlock = draft.blocks.find(
      (block): block is Extract<SlideBlock, { kind: 'video' }> => block.kind === 'video',
    );
    const embed = videoBlock ? parseVideoUrl(videoBlock.url) : null;
    
    
    
    const hasBackground = draft.blocks.some((block) => block.kind === 'background');
    const title = draft.title.trim() || (hasBackground ? undefined : 'Slide criado');
    const firstText = draft.blocks.find(
      (block): block is Extract<SlideBlock, { kind: 'text' }> => block.kind === 'text',
    );

    
    
    
    const diagrams: NonNullable<PaperCurlItem['diagrams']> = [];
    for (const block of draft.blocks) {
      if (block.kind === 'mermaid' && block.svg.trim().length > 0) {
        diagrams.push({ svg: block.svg, title: block.card?.title || draft.title.trim() || undefined });
      } else if (block.kind === 'image' && block.src && block.card?.enabled) {
        diagrams.push({ src: block.src, title: block.card.title || draft.title.trim() || undefined });
      } else if (block.kind === 'chart') {
        try {
          const chartSrc = await renderChartImage(block, CHART_CAPTURE_W, CHART_CAPTURE_H);
          diagrams.push({ src: chartSrc, title: draft.title.trim() || undefined });
        } catch {
          void 0;
        }
      }
    }

    
    
    let canvasSpot: PaperCurlItem['canvasSpot'];
    const sheetEl = host.firstElementChild as HTMLElement | null;
    const cardEl = sheetEl?.querySelector<HTMLElement>('[data-card="1"]');
    if (sheetEl && cardEl) {
      const sheetRect = sheetEl.getBoundingClientRect();
      const cardRect = cardEl.getBoundingClientRect();
      if (sheetRect.width > 0 && sheetRect.height > 0) {
        canvasSpot = {
          left: ((cardRect.left - sheetRect.left) / sheetRect.width) * 100,
          top: ((cardRect.top - sheetRect.top) / sheetRect.height) * 100,
          width: (cardRect.width / sheetRect.width) * 100,
          height: (cardRect.height / sheetRect.height) * 100,
        };
      }
    }

    return {
      id: nextSlideId(),
      src,
      title,
      caption: draft.subtitle.trim() || firstText?.text.trim().slice(0, 80) || (hasBackground ? undefined : 'Slide criado'),
      alt: title,
      video: embed ?? undefined,
      diagrams: diagrams.length > 0 ? diagrams : undefined,
      canvasSpot,
      draft: cloneSlideDraft(draft),
    };
  } finally {
    host.remove();
  }
}
