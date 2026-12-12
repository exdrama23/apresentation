import type { PaperCurlItem } from '@/components/ui/paper-curl-carousel';
import type { SlideBlock } from '@/components/presentation/editor-capture';

function escapeAlt(value: string | undefined): string {
  return (value ?? '').replace(/[\r\n]+/g, ' ').replace(/]/g, '\\]').trim();
}

function serializeBlock(block: SlideBlock): string {
  switch (block.kind) {
    case 'text':
      return block.text.replace(/\s+$/, '');
    case 'code': {
      const lang = block.lang.trim() || 'text';
      return '```' + lang + '\n' + block.code.replace(/\s+$/, '') + '\n```';
    }
    case 'math':
      return '$$\n' + block.latex.trim() + '\n$$';
    case 'image':
      return `![${escapeAlt(block.caption)}](${block.src})`;
    case 'background':
      return `![](${block.src})`;
    case 'mermaid':
      return '```mermaid\n' + block.code.replace(/\s+$/, '') + '\n```';
    default:
      return '';
  }
}

function itemToSlide(item: PaperCurlItem): string {
  if (item.draft) {
    const title = item.draft.title.trim();
    const parts: string[] = [];
    if (title) parts.push(`# ${title}`);
    for (const block of item.draft.blocks) {
      const serialized = serializeBlock(block);
      if (serialized.trim().length > 0) parts.push(serialized);
    }
    return parts.join('\n\n') || ' ';
  }

  const parts: string[] = [];
  const title = (item.title ?? '').trim();
  if (title) parts.push(`# ${title}`);
  if (item.src) parts.push(`![${escapeAlt(item.alt ?? item.caption)}](${item.src})`);
  const caption = (item.caption ?? '').trim();
  if (caption) parts.push(caption);
  return parts.join('\n\n') || ' ';
}

export function buildSlidevMarkdown(items: PaperCurlItem[]): string {
  const header = '---\ntheme: default\nhighlighter: shiki\n---';
  const slides = items.map(itemToSlide);
  return [header, ...slides].join('\n\n') + '\n';
}

export function downloadSlidevMarkdown(items: PaperCurlItem[]): void {
  const markdown = buildSlidevMarkdown(items);
  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'apresentacao-slidev.md';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
