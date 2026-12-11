import { useCallback, useEffect, useRef, useState } from 'react';
import { Excalidraw, exportToBlob } from '@excalidraw/excalidraw';
import type { ExcalidrawImperativeAPI, ExcalidrawInitialDataState } from '@excalidraw/excalidraw/types';
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import '@excalidraw/excalidraw/index.css';

const STORAGE_KEY = 'slides-whiteboard-scene';
const BACKGROUND = '#0B1118';
const SAVE_DELAY = 400;

type StoredScene = {
  elements: readonly ExcalidrawElement[];
  appState: { viewBackgroundColor: string; gridSize?: number };
};

export type WhiteboardProps = {
  onClose: () => void;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function loadScene(): StoredScene | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || !Array.isArray(parsed.elements)) return null;
    const appState = isRecord(parsed.appState) ? parsed.appState : {};
    const viewBackgroundColor =
      typeof appState.viewBackgroundColor === 'string' ? appState.viewBackgroundColor : BACKGROUND;
    const gridSize = typeof appState.gridSize === 'number' ? appState.gridSize : undefined;
    return {
      elements: parsed.elements as readonly ExcalidrawElement[],
      appState: { viewBackgroundColor, gridSize },
    };
  } catch {
    return null;
  }
}

function mountScene(): ExcalidrawInitialDataState {
  const scene = loadScene();
  if (scene) {
    return { elements: scene.elements, appState: { ...scene.appState, viewBackgroundColor: BACKGROUND } };
  }
  return { elements: [], appState: { viewBackgroundColor: BACKGROUND } };
}

export default function Whiteboard({ onClose }: WhiteboardProps) {
  const [initialData] = useState<ExcalidrawInitialDataState>(mountScene);
  const apiRef = useRef<ExcalidrawImperativeAPI | null>(null);
  const pending = useRef<StoredScene | null>(null);
  const saveTimer = useRef<number | null>(null);
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const persist = useCallback((): void => {
    const scene = pending.current;
    if (!scene) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(scene));
    } catch {
      setNotice('Não foi possível salvar o quadro neste navegador.');
    }
  }, []);

  const saveNow = useCallback((): void => {
    if (saveTimer.current !== null) {
      window.clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    persist();
  }, [persist]);

  useEffect(() => {
    return () => {
      if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
      persist();
    };
  }, [persist]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const handleChange = useCallback(
    (elements: readonly ExcalidrawElement[], appState: { viewBackgroundColor: string; gridSize: number | null }): void => {
      pending.current = {
        elements,
        appState: { viewBackgroundColor: appState.viewBackgroundColor, gridSize: appState.gridSize ?? undefined },
      };
      if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(persist, SAVE_DELAY);
    },
    [persist],
  );

  const clearBoard = useCallback((): void => {
    const api = apiRef.current;
    if (!api) return;
    api.updateScene({ elements: [] });
    api.history.clear();
    pending.current = { elements: [], appState: { viewBackgroundColor: BACKGROUND } };
    saveNow();
    setNotice(null);
  }, [saveNow]);

  const exportPng = useCallback(async (): Promise<void> => {
    const api = apiRef.current;
    if (!api || exporting) return;
    const elements = api.getSceneElements();
    if (elements.length === 0) {
      setNotice('Desenhe algo antes de exportar.');
      return;
    }
    setExporting(true);
    setNotice(null);
    try {
      const blob = await exportToBlob({
        elements,
        appState: { ...api.getAppState(), exportBackground: true },
        files: api.getFiles(),
        mimeType: 'image/png',
        exportPadding: 24,
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `quadro-${Date.now()}.png`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setNotice('Não foi possível exportar a imagem.');
    } finally {
      setExporting(false);
    }
  }, [exporting]);

  return (
    <div className="wb-overlay" role="dialog" aria-modal="true" aria-label="Quadro branco">
      <header className="wb-bar">
        <div className="wb-title">
          <span className="wb-badge">Quadro branco</span>
          <span className="wb-hint">Desenhe livremente · Esc fecha</span>
          {notice ? <span className="wb-notice">{notice}</span> : null}
        </div>
        <div className="wb-actions">
          <button type="button" className="wb-btn" onClick={clearBoard} title="Limpar quadro">
            Limpar
          </button>
          <button
            type="button"
            className="wb-btn"
            onClick={() => void exportPng()}
            disabled={exporting}
            title="Exportar como PNG"
          >
            {exporting ? 'Exportando…' : 'Exportar PNG'}
          </button>
          <button type="button" className="wb-btn wb-close" onClick={onClose} title="Fechar quadro (Esc)">
            Fechar
          </button>
        </div>
      </header>
      <div className="wb-canvas">
        <Excalidraw
          theme="dark"
          initialData={initialData}
          onChange={handleChange}
          excalidrawAPI={(api) => {
            apiRef.current = api;
          }}
        />
      </div>
    </div>
  );
}
