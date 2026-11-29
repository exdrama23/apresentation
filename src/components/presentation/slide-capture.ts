import { getFontEmbedCSS, toJpeg } from 'html-to-image';
import type { PaperCurlItem } from '@/components/ui/paper-curl-carousel';


export type CaptureProgress = (done: number, total: number) => void;

const CAPTURE_WIDTH = 1440;
const CAPTURE_HEIGHT = 900;
const PIXEL_RATIO = 1.5;
const QUALITY = 0.92;


const SLIDE_VARS = [
  '--dx-bg',
  '--dx-fg',
  '--dx-body',
  '--dx-muted',
  '--dx-line',
  '--dx-subtle',
  '--dx-accent',
  '--dx-ok',
  '--dx-warn',
  '--dx-bad',
] as const;


const SVG_PROPS = [
  'fill',
  'fill-opacity',
  'stroke',
  'stroke-width',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-opacity',
  'opacity',
  'color',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'letter-spacing',
  'text-anchor',
  'dominant-baseline',
  'marker-start',
  'marker-mid',
  'marker-end',
] as const;

type InlinedProp = { el: HTMLElement; name: string; previous: string; priority: string };

type ToJpegOptions = NonNullable<Parameters<typeof toJpeg>[1]>;

function baseOptions(fontEmbedCSS: string): ToJpegOptions {
  return {
    width: CAPTURE_WIDTH,
    height: CAPTURE_HEIGHT,
    pixelRatio: PIXEL_RATIO,
    quality: QUALITY,
    backgroundColor: '#0B1118',
    cacheBust: true,
    
    
    fontEmbedCSS,
  };
}


function crossOriginStylesheets(): HTMLLinkElement[] {
  const origin = window.location.origin;
  return Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')).filter((link) => {
    try {
      return !!link.href && new URL(link.href, window.location.href).origin !== origin;
    } catch {
      return false;
    }
  });
}

function sheetStyle(sheet: HTMLElement): Partial<CSSStyleDeclaration> {
  const isTitle = sheet.classList.contains('slide-title-slide');
  const style: Partial<CSSStyleDeclaration> = {
    width: `${CAPTURE_WIDTH}px`,
    height: `${CAPTURE_HEIGHT}px`,
    maxWidth: 'none',
    maxHeight: 'none',
    padding: '44px 54px',
    borderRadius: '0',
    boxShadow: 'none',
    overflow: 'hidden',
    animation: 'none',
    display: isTitle ? 'flex' : 'block',
  };
  if (isTitle) {
    style.flexDirection = 'column';
    style.justifyContent = 'center';
  }
  return style;
}


export async function captureSlides(
  sheets: HTMLElement[],
  onProgress?: CaptureProgress,
): Promise<PaperCurlItem[]> {
  const total = sheets.length;
  if (total === 0) return [];

  try {
    await document.fonts.ready;
  } catch {
    
  }

  
  
  
  
  
  let fontEmbedCSS = '';
  const first = sheets[0];
  if (first) {
    const paused: HTMLLinkElement[] = [];
    for (const link of crossOriginStylesheets()) {
      if (!link.disabled) {
        link.disabled = true;
        paused.push(link);
      }
    }
    try {
      fontEmbedCSS = await getFontEmbedCSS(first, { cacheBust: true });
    } catch {
      fontEmbedCSS = '';
    } finally {
      for (const link of paused) link.disabled = false;
    }
  }

  const html = document.documentElement;
  const previousTheme = html.dataset.docsTheme;
  html.dataset.docsTheme = 'light';

  
  
  
  
  
  const inlined: InlinedProp[] = [];
  const inline = (el: HTMLElement, name: string, value: string): void => {
    inlined.push({
      el,
      name,
      previous: el.style.getPropertyValue(name),
      priority: el.style.getPropertyPriority(name),
    });
    el.style.setProperty(name, value);
  };

  for (const sheet of sheets) {
    const computed = window.getComputedStyle(sheet);
    for (const name of SLIDE_VARS) {
      const value = computed.getPropertyValue(name).trim();
      if (value) inline(sheet, name, value);
    }
    sheet.querySelectorAll<SVGElement>('svg, svg *').forEach((svgEl) => {
      const style = window.getComputedStyle(svgEl);
      for (const name of SVG_PROPS) {
        const value = style.getPropertyValue(name);
        if (value) inline(svgEl as unknown as HTMLElement, name, value);
      }
    });
  }

  const items: PaperCurlItem[] = [];
  try {
    for (let index = 0; index < sheets.length; index += 1) {
      const sheet = sheets[index]!;
      const title = sheet.dataset.slideTitle ?? '';
      const caption = sheet.dataset.slideKicker ?? '';
      const style = sheetStyle(sheet);

      let src = '';
      try {
        src = await toJpeg(sheet, { ...baseOptions(fontEmbedCSS), style });
      } catch {
        
        try {
          src = await toJpeg(sheet, { ...baseOptions(''), style });
        } catch {
          src = '';
        }
      }

      items.push({
        src,
        title: title || undefined,
        caption: caption || undefined,
        alt: title || `Slide ${index + 1}`,
      });
      onProgress?.(index + 1, total);
    }
  } finally {
    for (const item of inlined) {
      if (item.previous) {
        item.el.style.setProperty(item.name, item.previous, item.priority);
      } else {
        item.el.style.removeProperty(item.name);
      }
    }
    if (previousTheme === undefined) {
      delete html.dataset.docsTheme;
    } else {
      html.dataset.docsTheme = previousTheme;
    }
  }

  if (items.every((item) => !item.src)) {
    throw new Error('Não foi possível capturar os slides.');
  }

  return items;
}
