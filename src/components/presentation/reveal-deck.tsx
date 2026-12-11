import { useEffect, useRef, useState } from 'react';
import 'reveal.js/reveal.css';
import 'reveal.js/theme/black.css';
import 'reveal.js/plugin/highlight/monokai.css';
import type { RevealApi } from 'reveal.js';

const STORAGE_KEY = 'slides-reveal-md';

const DEFAULT_MARKDOWN = `# Modo técnico

Uma camada extra para **conteúdo técnico** com reveal.js.

- Código com destaque de sintaxe
- Fragments revelados a cada passo
- Sub-slides verticais

---

## Fluxo de uma requisição

<div class="fragment">
Passo 1 — o cliente chama o API Gateway.
</div>

<div class="fragment">
Passo 2 — a borda valida token e limite de taxa.
</div>

<div class="fragment">
Passo 3 — o domínio correto processa a regra de negócio.
</div>

---

## Roteamento

\`\`\`ts
const rotas = new Map<string, string>([
  ['/pedidos', 'orders'],
  ['/clientes', 'customers'],
]);

export function rotear(path: string): string {
  return rotas.get(path) ?? 'not-found';
}
\`\`\`

----

## Detalhe vertical

Este é um sub-slide do mesmo tópico horizontal.

- Só aparece ao descer
- Use as setas para cima e para baixo durante a apresentação
`;

export type RevealDeckHandle = {
  next: () => void;
  prev: () => void;
  first: () => void;
  last: () => void;
};

export type RevealDeckProps = {
  onClose: () => void;
  onHandle?: (handle: RevealDeckHandle | null) => void;
};

function loadMarkdown(): string {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored && stored.trim().length > 0) return stored;
  } catch {
    return DEFAULT_MARKDOWN;
  }
  return DEFAULT_MARKDOWN;
}

function buildDeck(host: HTMLDivElement, markdown: string): void {
  host.replaceChildren();
  const revealEl = document.createElement('div');
  revealEl.className = 'reveal';
  const slidesEl = document.createElement('div');
  slidesEl.className = 'slides';
  const section = document.createElement('section');
  section.setAttribute('data-markdown', '');
  section.setAttribute('data-separator-vertical', '\\r?\\n----\\r?\\n');
  const template = document.createElement('textarea');
  template.setAttribute('data-template', '');
  template.textContent = markdown;
  section.appendChild(template);
  slidesEl.appendChild(section);
  revealEl.appendChild(slidesEl);
  host.appendChild(revealEl);
}

let serial: Promise<void> = Promise.resolve();

function enqueue(task: () => Promise<void>): void {
  serial = serial.then(task, task).catch(() => undefined);
}

export default function RevealDeck({ onClose, onHandle }: RevealDeckProps) {
  const [applied, setApplied] = useState<string>(loadMarkdown);
  const [draft, setDraft] = useState<string>(applied);
  const [editing, setEditing] = useState(false);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  const onHandleRef = useRef(onHandle);

  onCloseRef.current = onClose;
  onHandleRef.current = onHandle;

  useEffect(() => {
    if (editing) return;
    let alive = true;
    let instance: RevealApi | null = null;

    const boot = async (): Promise<void> => {
      try {
        if (!alive) return;
        const host = hostRef.current;
        if (!host) return;
        const [revealModule, markdownModule, highlightModule] = await Promise.all([
          import('reveal.js'),
          import('reveal.js/plugin/markdown'),
          import('reveal.js/plugin/highlight'),
        ]);
        if (!alive) return;
        const Reveal = revealModule.default;
        buildDeck(host, applied);
        await Reveal.initialize({
          embedded: true,
          hash: false,
          history: false,
          controls: true,
          progress: true,
          transition: 'fade',
          plugins: [markdownModule.default, highlightModule.default],
        });
        if (!alive) {
          Reveal.destroy();
          host.replaceChildren();
          return;
        }
        const api: RevealApi = Reveal;
        instance = api;
        onHandleRef.current?.({
          next: () => api.next(),
          prev: () => api.prev(),
          first: () => api.slide(0, 0),
          last: () => {
            const slides = api.getHorizontalSlides();
            const lastIndex = Math.max(0, slides.length - 1);
            const target = slides[lastIndex];
            const vertical = target ? target.querySelectorAll('section').length : 0;
            api.slide(lastIndex, Math.max(0, vertical - 1));
          },
        });
      } catch {
        instance = null;
      }
    };

    enqueue(boot);

    return () => {
      alive = false;
      const current = instance;
      instance = null;
      if (current) {
        try {
          current.destroy();
        } catch {
          instance = null;
        }
        onHandleRef.current?.(null);
      }
      const host = hostRef.current;
      if (host) host.replaceChildren();
    };
  }, [applied, editing]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (editing) return;
      if (event.key !== 'r' && event.key !== 'R') return;
      const target = event.target as HTMLElement | null;
      const editable = !!target &&
        target.closest('input, select, textarea, [contenteditable="true"], [contenteditable=""]') !== null;
      if (editable) return;
      event.preventDefault();
      event.stopPropagation();
      onCloseRef.current();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [editing]);

  const startEditing = (): void => {
    if (editing) return;
    setDraft(applied);
    setEditing(true);
  };

  const showPresentation = (): void => {
    setEditing(false);
  };

  const applyEdits = (): void => {
    setApplied(draft);
    try {
      localStorage.setItem(STORAGE_KEY, draft);
    } catch {
      setEditing(false);
      return;
    }
    setEditing(false);
  };

  return (
    <div className="rv-overlay" role="dialog" aria-modal="true" aria-label="Modo técnico">
      <header className="rv-bar">
        <div className="rv-title">
          <span className="rv-badge">Técnico</span>
          <span className="rv-hint">Setas navegam · --- horizontal · ---- vertical · R fecha</span>
        </div>
        <div className="rv-actions">
          <button
            type="button"
            className="rv-btn"
            onClick={showPresentation}
            disabled={!editing}
            title="Ver apresentação"
          >
            Apresentar
          </button>
          <button
            type="button"
            className="rv-btn"
            onClick={startEditing}
            disabled={editing}
            title="Editar o Markdown"
          >
            Editar
          </button>
          <button type="button" className="rv-btn rv-close" onClick={onClose} title="Fechar (Esc)">
            Fechar
          </button>
        </div>
      </header>

      {editing ? (
        <div className="rv-editor">
          <textarea
            className="rv-textarea"
            value={draft}
            spellCheck={false}
            onChange={(event) => setDraft(event.currentTarget.value)}
            aria-label="Markdown do modo técnico"
          />
          <div className="rv-editor-actions">
            <button type="button" className="rv-btn" onClick={applyEdits}>
              Aplicar
            </button>
          </div>
        </div>
      ) : (
        <div className="rv-stage" ref={hostRef} />
      )}
    </div>
  );
}
