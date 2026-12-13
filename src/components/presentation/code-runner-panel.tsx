import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  DEFAULT_HTML_SNIPPET,
  DEFAULT_JS_SNIPPET,
  buildSandboxSrcdoc,
  runJavaScript,
  type RunResult,
} from '@/components/presentation/code-runner';

type RunnerMode = 'js' | 'html';

type StoredRunner = {
  mode: RunnerMode;
  js: string;
  html: string;
};

const STORAGE_KEY = 'slides-runner';
const TIMEOUTS = [1000, 2000, 5000] as const;
const DEFAULT_TIMEOUT = 2000;

function isMode(value: unknown): value is RunnerMode {
  return value === 'js' || value === 'html';
}

function loadStored(): StoredRunner {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const record = parsed as Record<string, unknown>;
        return {
          mode: isMode(record.mode) ? record.mode : 'js',
          js: typeof record.js === 'string' ? record.js : DEFAULT_JS_SNIPPET,
          html: typeof record.html === 'string' ? record.html : DEFAULT_HTML_SNIPPET,
        };
      }
    }
  } catch {
    return { mode: 'js', js: DEFAULT_JS_SNIPPET, html: DEFAULT_HTML_SNIPPET };
  }
  return { mode: 'js', js: DEFAULT_JS_SNIPPET, html: DEFAULT_HTML_SNIPPET };
}

export type CodeRunnerPanelProps = {
  onClose: () => void;
};

export default function CodeRunnerPanel({ onClose }: CodeRunnerPanelProps) {
  const [initial] = useState(loadStored);
  const [mode, setMode] = useState<RunnerMode>(initial.mode);
  const [jsCode, setJsCode] = useState(initial.js);
  const [htmlCode, setHtmlCode] = useState(initial.html);
  const [timeoutMs, setTimeoutMs] = useState<number>(DEFAULT_TIMEOUT);
  const [result, setResult] = useState<RunResult | null>(null);
  const [running, setRunning] = useState(false);
  const [srcdoc, setSrcdoc] = useState(() =>
    initial.mode === 'html' ? buildSandboxSrcdoc(initial.html) : '',
  );
  const [previewKey, setPreviewKey] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const code = mode === 'js' ? jsCode : htmlCode;

  const updateCode = useCallback(
    (value: string): void => {
      if (mode === 'js') setJsCode(value);
      else setHtmlCode(value);
    },
    [mode],
  );

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode, js: jsCode, html: htmlCode }));
    } catch {
      setNotice('Não foi possível salvar o código neste navegador.');
    }
  }, [mode, jsCode, htmlCode]);

  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const refreshPreview = useCallback((): void => {
    setSrcdoc(buildSandboxSrcdoc(htmlCode));
    setPreviewKey((current) => current + 1);
  }, [htmlCode]);

  const run = useCallback((): void => {
    if (mode === 'html') {
      refreshPreview();
      return;
    }
    if (running) return;
    setRunning(true);
    setNotice(null);
    void runJavaScript(jsCode, timeoutMs).then((output) => {
      setResult(output);
      setRunning(false);
    });
  }, [mode, refreshPreview, running, jsCode, timeoutMs]);

  const switchMode = (next: RunnerMode): void => {
    setMode(next);
    if (next === 'html') {
      setSrcdoc(buildSandboxSrcdoc(htmlCode));
      setPreviewKey((current) => current + 1);
    }
  };

  const restoreExample = (): void => {
    if (mode === 'js') {
      setJsCode(DEFAULT_JS_SNIPPET);
      setResult(null);
    } else {
      setHtmlCode(DEFAULT_HTML_SNIPPET);
      setSrcdoc(buildSandboxSrcdoc(DEFAULT_HTML_SNIPPET));
      setPreviewKey((current) => current + 1);
    }
  };

  const onCodeKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      run();
    }
  };

  return (
    <div className="run-overlay" role="dialog" aria-modal="true" aria-label="Executar código">
      <header className="run-bar">
        <div className="run-title">
          <span className="run-badge">Runner</span>
          <span className="run-hint">Esc fecha · Ctrl+Enter executa</span>
          {notice ? <span className="run-notice">{notice}</span> : null}
        </div>
        <div className="run-controls">
          <div className="run-modes" role="group" aria-label="Modo de execução">
            <button
              type="button"
              className={'run-mode' + (mode === 'js' ? ' is-active' : '')}
              onClick={() => switchMode('js')}
              aria-pressed={mode === 'js'}
            >
              JavaScript
            </button>
            <button
              type="button"
              className={'run-mode' + (mode === 'html' ? ' is-active' : '')}
              onClick={() => switchMode('html')}
              aria-pressed={mode === 'html'}
            >
              HTML/CSS
            </button>
          </div>
          <label className="run-timeout">
            <span>Timeout</span>
            <select
              value={timeoutMs}
              onChange={(event) => setTimeoutMs(Number(event.currentTarget.value))}
              disabled={mode !== 'js'}
              aria-label="Tempo limite de execução"
            >
              {TIMEOUTS.map((value) => (
                <option key={value} value={value}>
                  {value / 1000}s
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="run-btn run-btn-primary"
            onClick={run}
            disabled={mode === 'js' && running}
            title="Executar (Ctrl+Enter)"
          >
            {mode === 'js' && running ? 'Executando…' : 'Executar'}
          </button>
          <button type="button" className="run-btn" onClick={restoreExample} title="Restaurar exemplo">
            Restaurar exemplo
          </button>
          <button type="button" className="run-btn run-close" onClick={onClose} title="Fechar (Esc)">
            Fechar
          </button>
        </div>
      </header>

      <div className="run-body">
        <section className="run-pane">
          <label className="run-label" htmlFor="run-code">
            {mode === 'js' ? 'Código JavaScript' : 'Código HTML/CSS'}
          </label>
          <textarea
            id="run-code"
            ref={textareaRef}
            className="run-code"
            value={code}
            spellCheck={false}
            aria-label={mode === 'js' ? 'Código JavaScript' : 'Código HTML e CSS'}
            onChange={(event) => updateCode(event.currentTarget.value)}
            onKeyDown={onCodeKeyDown}
          />
        </section>

        <section className="run-pane">
          <span className="run-label">
            {mode === 'js' ? 'Saída do console' : 'Pré-visualização'}
          </span>
          {mode === 'js' ? (
            <div
              className="run-output"
              role="log"
              aria-live="polite"
              aria-label="Saída da execução"
            >
              {result ? (
                <>
                  {result.logs.map((entry, index) => (
                    <div className={'run-line run-line-' + entry.level} key={index}>
                      <span className="run-time">{(entry.at / 1000).toFixed(2)}s</span>
                      <span className="run-level">{entry.level}</span>
                      <span className="run-msg">{entry.args.join(' ')}</span>
                    </div>
                  ))}
                  {result.error ? <pre className="run-error">{result.error}</pre> : null}
                  {result.timedOut ? (
                    <p className="run-timeout-note">
                      Tempo esgotado após {Math.round(result.durationMs)} ms — a execução foi
                      interrompida.
                    </p>
                  ) : null}
                  <p className="run-summary">
                    {result.logs.length}{' '}
                    {result.logs.length === 1 ? 'mensagem' : 'mensagens'} ·{' '}
                    {Math.round(result.durationMs)} ms
                    {result.timedOut ? ' · interrompido' : ''}
                  </p>
                </>
              ) : (
                <p className="run-empty">Execute para ver a saída.</p>
              )}
              {running ? <p className="run-running">Executando código isolado…</p> : null}
            </div>
          ) : (
            <div className="run-preview-pane">
              <iframe
                key={previewKey}
                className="run-preview"
                title="Pré-visualização HTML e CSS"
                sandbox="allow-scripts"
                srcDoc={srcdoc}
              />
              <p className="run-status" aria-live="polite">
                Isolado por sandbox · rede bloqueada por CSP · sem acesso à página
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
