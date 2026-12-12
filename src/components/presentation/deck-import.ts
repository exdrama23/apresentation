import type { PaperCurlItem } from '@/components/ui/paper-curl-carousel';
import {
  captureDraft,
  type SlideBlock,
  type SlideDraft,
} from '@/components/presentation/editor-capture';

export const SLIDEV_HINT =
  'PPTX não é lido diretamente no navegador. Exporte o PowerPoint para PDF e use "Importar PDF" para converter as páginas em slides.';

export type ImportProgress = (done: number, total: number) => void;

const DEFAULT_FONT = 'Inter, ui-sans-serif, system-ui, sans-serif';
const DEFAULT_COLOR = '#F2F7FC';
const DEFAULT_SIZE = 28;

const LANG_ALIASES: Record<string, string> = {
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ts: 'typescript',
  mts: 'typescript',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  console: 'bash',
  py: 'python',
  yml: 'yaml',
  rb: 'ruby',
  md: 'markdown',
  cs: 'csharp',
  'c#': 'csharp',
  'c++': 'cpp',
  cp: 'cpp',
  kt: 'kotlin',
  kts: 'kotlin',
  rs: 'rust',
  golang: 'go',
  htm: 'html',
  svg: 'xml',
};

let blockSeq = 0;
function nextBlockId(): string {
  blockSeq += 1;
  return `imp-${Date.now()}-${blockSeq}`;
}

function mapLang(raw: string): string {
  const key = raw.trim().toLowerCase();
  if (!key) return 'text';
  return LANG_ALIASES[key] ?? key;
}

function stripFrontmatter(text: string): string {
  const source = text.replace(/^\uFEFF/, '');
  const lines = source.split(/\r?\n/);
  if ((lines[0] ?? '').trim() !== '---') return source;
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i].trim() === '---') {
      return lines.slice(i + 1).join('\n');
    }
  }
  return source;
}

function splitSlides(text: string): string[] {
  const lines = text.split(/\r?\n/);
  const slides: string[] = [];
  let current: string[] = [];
  let inFence = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('```')) inFence = !inFence;
    if (!inFence && trimmed === '---') {
      slides.push(current.join('\n'));
      current = [];
      continue;
    }
    current.push(line);
  }
  slides.push(current.join('\n'));
  return slides.filter((slide) => slide.trim().length > 0);
}

function cleanMarkdown(raw: string): string {
  const lines = raw.split('\n').map((line) => {
    let value = line.replace(/\s+$/, '');
    value = value.replace(/^#{1,6}\s+/, '');
    value = value.replace(/^>\s?/, '');
    value = value.replace(/^\s*[-*+]\s+/, '• ');
    value = value.replace(/^\s*(\d+)\.\s+/, '$1. ');
    value = value.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');
    value = value.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
    value = value.replace(/`([^`]+)`/g, '$1');
    value = value.replace(/\*\*([^*]+)\*\*/g, '$1');
    value = value.replace(/__([^_]+)__/g, '$1');
    value = value.replace(/\*([^*]+)\*/g, '$1');
    value = value.replace(/\b_([^_]+)_\b/g, '$1');
    return value;
  });
  return lines.join('\n').replace(/^\n+/, '').replace(/\n+$/, '');
}

function makeTextBlock(text: string): SlideBlock {
  return {
    id: nextBlockId(),
    kind: 'text',
    text,
    font: DEFAULT_FONT,
    size: DEFAULT_SIZE,
    color: DEFAULT_COLOR,
    align: 'left',
    bold: false,
    italic: false,
  };
}

function parseBlocks(body: string): SlideBlock[] {
  const lines = body.split('\n');
  const blocks: SlideBlock[] = [];
  let textBuffer: string[] = [];

  const flushText = (): void => {
    const raw = textBuffer.join('\n');
    textBuffer = [];
    const cleaned = cleanMarkdown(raw);
    if (cleaned.trim().length > 0) blocks.push(makeTextBlock(cleaned));
  };

  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    const trimmed = line.trim();

    if (trimmed.startsWith('```')) {
      flushText();
      const info = trimmed.slice(3).trim().split(/\s+/)[0] ?? '';
      const codeLines: string[] = [];
      index += 1;
      while (index < lines.length && !lines[index].trim().startsWith('```')) {
        codeLines.push(lines[index]);
        index += 1;
      }
      index += 1;
      blocks.push({
        id: nextBlockId(),
        kind: 'code',
        code: codeLines.join('\n'),
        lang: mapLang(info),
        theme: 'github-dark',
      });
      continue;
    }

    if (trimmed.startsWith('$$')) {
      const after = trimmed.slice(2);
      flushText();
      if (after.includes('$$')) {
        const latex = after.slice(0, after.indexOf('$$'));
        blocks.push({ id: nextBlockId(), kind: 'math', latex: latex.trim(), display: true });
        index += 1;
        continue;
      }
      const mathLines: string[] = [];
      if (after.trim().length > 0) mathLines.push(after);
      index += 1;
      while (index < lines.length) {
        const mathLine = lines[index];
        const close = mathLine.indexOf('$$');
        if (close >= 0) {
          const head = mathLine.slice(0, close);
          if (head.trim().length > 0) mathLines.push(head);
          index += 1;
          break;
        }
        mathLines.push(mathLine);
        index += 1;
      }
      const latex = mathLines.join('\n').trim();
      blocks.push({ id: nextBlockId(), kind: 'math', latex, display: true });
      continue;
    }

    textBuffer.push(line);
    index += 1;
  }

  flushText();
  return blocks;
}

function slideToDraft(slide: string): SlideDraft {
  const lines = slide.split('\n');
  let title = '';
  let titleIndex = -1;

  for (let i = 0; i < lines.length; i += 1) {
    const match = /^#\s+(.+)$/.exec(lines[i]);
    if (match) {
      title = match[1].trim();
      titleIndex = i;
      break;
    }
  }

  const bodyLines = titleIndex >= 0 ? lines.filter((_, i) => i !== titleIndex) : lines;
  return {
    title,
    subtitle: '',
    blocks: parseBlocks(bodyLines.join('\n')),
  };
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error(`Não foi possível converter "${file.name}".`));
    };
    reader.onerror = () => reject(new Error(`Não foi possível ler "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

export async function importMarkdownFile(
  file: File,
  onProgress?: ImportProgress,
): Promise<PaperCurlItem[]> {
  let text: string;
  try {
    text = await file.text();
  } catch {
    throw new Error(`Não foi possível ler "${file.name}".`);
  }

  const slides = splitSlides(stripFrontmatter(text));
  if (slides.length === 0) {
    throw new Error('Nenhum slide encontrado no Markdown.');
  }

  const items: PaperCurlItem[] = [];
  let done = 0;
  for (const slide of slides) {
    const draft = slideToDraft(slide);
    items.push(await captureDraft(draft));
    done += 1;
    onProgress?.(done, slides.length);
  }
  return items;
}

export async function importImageFiles(
  files: File[],
  onProgress?: ImportProgress,
): Promise<PaperCurlItem[]> {
  const total = files.length;
  const items: PaperCurlItem[] = [];
  let done = 0;

  for (const file of files) {
    if (file.type.startsWith('image/')) {
      try {
        const src = await readAsDataUrl(file);
        const title =
          file.name
            .replace(/\.[^.]+$/, '')
            .replace(/[-_]+/g, ' ')
            .trim() || 'Imagem';
        const draft: SlideDraft = {
          title,
          subtitle: '',
          blocks: [{ id: nextBlockId(), kind: 'background', src, dim: 0.35 }],
        };
        items.push(await captureDraft(draft));
      } catch (errorCaught: unknown) {
        console.warn(
          `Imagem "${file.name}": ${
            errorCaught instanceof Error ? errorCaught.message : 'falha ao importar.'
          }`,
        );
      }
    }
    done += 1;
    onProgress?.(done, total);
  }

  if (items.length === 0) {
    throw new Error('Nenhuma imagem pôde ser importada.');
  }
  return items;
}
