import type { PaperCurlItem } from '@/components/ui/paper-curl-carousel';

export type ExportProgress = (done: number, total: number) => void;

type RasterFormat = 'image/png' | 'image/jpeg';

const SLIDE_WIDTH = 1440;
const SLIDE_HEIGHT = 900;
const SLIDE_RATIO = SLIDE_WIDTH / SLIDE_HEIGHT;
const BACKGROUND = '#0B1118';

type SourceItem = Pick<PaperCurlItem, 'src' | 'title' | 'fit'>;

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Não foi possível converter a imagem.'));
    };
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    reader.readAsDataURL(blob);
  });
}

async function fetchAsDataUrl(src: string): Promise<string | null> {
  try {
    const response = await fetch(src, { mode: 'cors', credentials: 'omit' });
    if (!response.ok) return null;
    const blob = await response.blob();
    if (!blob.type.startsWith('image/')) return null;
    return await blobToDataUrl(blob);
  } catch {
    return null;
  }
}

async function loadImageElement(src: string): Promise<HTMLImageElement> {
  const inline = src.startsWith('data:') ? src : await fetchAsDataUrl(src);
  const finalSrc = inline ?? src;
  const image = new Image();
  image.decoding = 'async';
  if (!finalSrc.startsWith('data:') && !finalSrc.startsWith('blob:')) {
    image.crossOrigin = 'anonymous';
  }
  image.src = finalSrc;
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error('Não foi possível carregar a imagem.'));
  });
  if (image.naturalWidth <= 0 || image.naturalHeight <= 0) {
    throw new Error('A imagem não possui dimensões válidas.');
  }
  return image;
}

function drawToCanvas(image: HTMLImageElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D indisponível neste navegador.');
  context.drawImage(image, 0, 0);
  return canvas;
}

export async function srcToDataUrl(
  src: string,
): Promise<{ dataUrl: string; width: number; height: number }> {
  const image = await loadImageElement(src);
  const canvas = drawToCanvas(image);
  let dataUrl: string;
  try {
    dataUrl = canvas.toDataURL('image/png');
  } catch {
    throw new Error('A imagem foi bloqueada por CORS.');
  }
  return { dataUrl, width: canvas.width, height: canvas.height };
}

function drawSlide(
  image: HTMLImageElement,
  fit: 'contain' | 'cover',
  mime: RasterFormat,
  quality: number,
): string {
  const canvas = document.createElement('canvas');
  canvas.width = SLIDE_WIDTH;
  canvas.height = SLIDE_HEIGHT;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D indisponível neste navegador.');
  context.fillStyle = BACKGROUND;
  context.fillRect(0, 0, SLIDE_WIDTH, SLIDE_HEIGHT);

  const useCover = fit === 'cover';
  const scale = useCover
    ? Math.max(SLIDE_WIDTH / image.naturalWidth, SLIDE_HEIGHT / image.naturalHeight)
    : Math.min(SLIDE_WIDTH / image.naturalWidth, SLIDE_HEIGHT / image.naturalHeight);
  const drawWidth = image.naturalWidth * scale;
  const drawHeight = image.naturalHeight * scale;
  const offsetX = (SLIDE_WIDTH - drawWidth) / 2;
  const offsetY = (SLIDE_HEIGHT - drawHeight) / 2;

  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, offsetX, offsetY, drawWidth, drawHeight);

  try {
    return canvas.toDataURL(mime, quality);
  } catch {
    throw new Error('A imagem foi bloqueada por CORS.');
  }
}

async function renderSlide(
  item: SourceItem,
  mime: RasterFormat,
  quality: number,
): Promise<string> {
  const image = await loadImageElement(item.src);
  const fit = item.fit === 'cover' ? 'cover' : 'contain';
  return drawSlide(image, fit, mime, quality);
}

type RenderedSlide = { position: number; dataUrl: string };

async function collectSlides(
  items: SourceItem[],
  mime: RasterFormat,
  quality: number,
  onProgress?: ExportProgress,
): Promise<RenderedSlide[]> {
  const total = items.length;
  const rendered: RenderedSlide[] = [];
  let processed = 0;

  for (let position = 0; position < items.length; position += 1) {
    try {
      const dataUrl = await renderSlide(items[position], mime, quality);
      rendered.push({ position, dataUrl });
    } catch (errorCaught: unknown) {
      console.warn(`Slide ${position + 1}: ${errorCaught instanceof Error ? errorCaught.message : 'falha ao renderizar.'}`);
    }
    processed += 1;
    onProgress?.(processed, total);
  }

  if (rendered.length === 0) {
    throw new Error(
      total === 0
        ? 'Não há slides para exportar.'
        : 'Nenhum slide pôde ser exportado. Verifique se as imagens estão acessíveis (CORS ou 404).',
    );
  }

  return rendered;
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function slideName(position: number, extension: string): string {
  return `slide-${String(position + 1).padStart(2, '0')}.${extension}`;
}

export async function exportPdf(
  items: SourceItem[],
  onProgress?: ExportProgress,
): Promise<void> {
  const rendered = await collectSlides(items, 'image/jpeg', 0.92, onProgress);
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'px',
    format: [SLIDE_WIDTH, SLIDE_HEIGHT],
    hotfixes: ['px_scaling'],
  });

  rendered.forEach((slide, position) => {
    if (position > 0) {
      doc.addPage([SLIDE_WIDTH, SLIDE_HEIGHT], 'landscape');
    }
    doc.setFillColor(11, 17, 24);
    doc.rect(0, 0, SLIDE_WIDTH, SLIDE_HEIGHT, 'F');
    doc.addImage(slide.dataUrl, 'JPEG', 0, 0, SLIDE_WIDTH, SLIDE_HEIGHT);
  });

  doc.save('apresentacao.pdf');
}

export async function exportPngZip(
  items: SourceItem[],
  onProgress?: ExportProgress,
): Promise<void> {
  const rendered = await collectSlides(items, 'image/png', 1, onProgress);
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();

  rendered.forEach((slide) => {
    const base64 = slide.dataUrl.split(',')[1] ?? '';
    zip.file(slideName(slide.position, 'png'), base64, { base64: true });
  });

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  downloadBlob(blob, 'apresentacao-slides.zip');
}

export async function exportPptx(
  items: SourceItem[],
  onProgress?: ExportProgress,
): Promise<void> {
  const rendered = await collectSlides(items, 'image/jpeg', 0.92, onProgress);
  const { default: PptxGenJS } = await import('pptxgenjs');
  const pptx = new PptxGenJS();
  pptx.defineLayout({ name: 'DECK', width: 10, height: 10 / SLIDE_RATIO });
  pptx.layout = 'DECK';

  rendered.forEach((slide) => {
    const page = pptx.addSlide();
    page.background = { color: '0B1118' };
    page.addImage({
      data: slide.dataUrl,
      x: 0,
      y: 0,
      w: 10,
      h: 10 / SLIDE_RATIO,
    });
  });

  await pptx.writeFile({ fileName: 'apresentacao.pptx' });
}

function serialize(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

export async function exportHtml(
  items: SourceItem[],
  onProgress?: ExportProgress,
): Promise<void> {
  const rendered = await collectSlides(items, 'image/jpeg', 0.9, onProgress);
  const slides = rendered.map((slide) => slide.dataUrl);
  const titles = rendered.map((slide) => items[slide.position]?.title ?? `Slide ${slide.position + 1}`);
  const pageTitle = items[0]?.title ?? 'Apresentação';

  const slidesJson = serialize(slides);
  const titlesJson = serialize(titles);
  const safeTitle = pageTitle.replace(/[<>&]/g, (char) => {
    if (char === '<') return '&lt;';
    if (char === '>') return '&gt;';
    return '&amp;';
  });

  const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${safeTitle}</title>
<style>
:root{color-scheme:dark}
*{box-sizing:border-box}
html,body{margin:0;height:100%;background:#0B1118;color:#F2F7FC;font-family:"Inter",ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;overflow:hidden}
#viewer{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:12px 12px 64px;background:#0B1118}
#slide{max-width:100%;max-height:100%;object-fit:contain;user-select:none;-webkit-user-drag:none;box-shadow:0 18px 60px rgba(0,0,0,0.5)}
#bar{position:fixed;left:0;right:0;bottom:0;z-index:2;display:flex;align-items:center;gap:12px;padding:10px 16px;background:rgba(14,26,36,0.94);border-top:1px solid #1F3A4D}
#progress{flex:1;height:4px;border-radius:2px;background:#1F3A4D;overflow:hidden}
#fill{height:100%;width:0;background:#7FB2F0;transition:width .18s ease}
#count{font-variant-numeric:tabular-nums;font-size:13px;color:#8FA6B8;white-space:nowrap}
button{appearance:none;border:1px solid #1F3A4D;border-radius:8px;background:#12222e;color:#F2F7FC;font:inherit;font-size:13px;padding:6px 12px;cursor:pointer;transition:background .15s ease,border-color .15s ease}
button:hover{background:#1a3344;border-color:#2b5065}
button:focus-visible{outline:2px solid #7FB2F0;outline-offset:2px}
#hint{position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:2;padding:7px 14px;border:1px solid #1F3A4D;border-radius:999px;background:rgba(14,26,36,0.95);color:#8FA6B8;font-size:12.5px;transition:opacity .4s ease;pointer-events:none}
@media (max-width:600px){#hint{display:none}#bar{gap:8px;padding:8px 10px}button{padding:6px 9px;font-size:12px}}
</style>
</head>
<body>
<div id="viewer"><img id="slide" alt=""></div>
<div id="hint">Use as setas ou espaço · F para tela cheia</div>
<div id="bar">
<div id="progress"><div id="fill"></div></div>
<span id="count"></span>
<button id="prev" type="button" aria-label="Slide anterior">Anterior</button>
<button id="next" type="button" aria-label="Próximo slide">Próximo</button>
<button id="fs" type="button" aria-label="Alternar tela cheia">Tela cheia</button>
</div>
<script>
(function(){
var slides = ${slidesJson};
var titles = ${titlesJson};
var total = slides.length;
var index = 0;
var stage = document.getElementById('slide');
var counter = document.getElementById('count');
var fill = document.getElementById('fill');
var prev = document.getElementById('prev');
var next = document.getElementById('next');
var fsBtn = document.getElementById('fs');
var hint = document.getElementById('hint');
function update(){
  stage.src = slides[index];
  stage.alt = titles[index] || ('Slide ' + (index + 1));
  counter.textContent = (index + 1) + ' / ' + total;
  fill.style.width = total > 0 ? (((index + 1) / total) * 100) + '%' : '0%';
}
function go(n){
  if (total === 0) return;
  index = ((n % total) + total) % total;
  update();
}
function toggleFull(){
  if (!document.fullscreenElement){
    var el = document.documentElement;
    if (el.requestFullscreen) el.requestFullscreen().catch(function(){});
  } else if (document.exitFullscreen){
    document.exitFullscreen().catch(function(){});
  }
}
prev.addEventListener('click', function(){ go(index - 1); });
next.addEventListener('click', function(){ go(index + 1); });
fsBtn.addEventListener('click', toggleFull);
document.addEventListener('keydown', function(e){
  if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' '){ e.preventDefault(); go(index + 1); return; }
  if (e.key === 'ArrowLeft' || e.key === 'PageUp'){ e.preventDefault(); go(index - 1); return; }
  if (e.key === 'Home'){ e.preventDefault(); go(0); return; }
  if (e.key === 'End'){ e.preventDefault(); go(total - 1); return; }
  if (e.key === 'f' || e.key === 'F'){ e.preventDefault(); toggleFull(); return; }
  if (e.key === 'Escape' && document.fullscreenElement && document.exitFullscreen){ document.exitFullscreen().catch(function(){}); }
});
var hideHint = function(){ if (hint) hint.style.opacity = '0'; };
document.addEventListener('click', hideHint, { once: true });
window.setTimeout(hideHint, 4000);
update();
})();
</script>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  downloadBlob(blob, 'apresentacao.html');
}
