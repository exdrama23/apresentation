import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ChangeEvent, type PointerEvent as ReactPointerEvent } from 'react';
import {
  startController,
  type ControllerHandle,
  type RemoteCanvasPayload,
  type RemoteCommand,
  type RemoteFilePayload,
  type RemoteNetwork,
  type RemoteSnapshot,
  type RemoteStatus,
  type RemoteStroke,
  type RemoteView,
  DEFAULT_REMOTE_CAPABILITIES,
  base64Bytes,
  remoteFileLimit,
} from './slide-remote';
import './remote-control.css';

const RemoteCanvas = lazy(() => import('./remote-canvas'));

const STATUS_LABEL: Record<RemoteStatus, string> = {
  connecting: 'Conectando…',
  waiting: 'Aguardando o computador',
  connected: 'Conectado',
  error: 'Sem conexão — recarregue',
};

const ICON_PREV = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m15 18-6-6 6-6" />
  </svg>
);

const ICON_NEXT = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m9 18 6-6-6-6" />
  </svg>
);

const ICON_VIDEO = (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M8 5v14l11-7z" />
  </svg>
);

const ICON_CANVAS = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="4" width="18" height="14" rx="2" />
    <path d="M8 21h8M12 18v3" />
  </svg>
);

const ICON_NOTES = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" />
    <path d="M8 8h8M8 12h8M8 16h5" />
  </svg>
);

const ICON_SEND = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m22 2-7 20-4-9-9-4Z" />
    <path d="M22 2 11 13" />
  </svg>
);

const ICON_FILE = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <path d="M14 2v6h6" />
    <path d="M12 18v-6" />
    <path d="m9 15 3-3 3 3" />
  </svg>
);

const ICON_PEN = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
  </svg>
);

const DRAW_COLORS = ['#ff3b30', '#ffd60a', '#34c759', '#0a84ff', '#ffffff'] as const;
const DRAW_WIDTHS = [0.008, 0.016, 0.028] as const;
const STROKE_THROTTLE_MS = 40;

type DrawEntry = { points: Array<[number, number]>; color: string; width: number };

function formatBytes(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}



export default function RemoteControl({
  code,
  network = 'local',
}: {
  code: string;
  network?: RemoteNetwork;
}) {
  const [status, setStatus] = useState<RemoteStatus>('connecting');
  const [snapshot, setSnapshot] = useState<RemoteSnapshot | null>(null);
  const [canvasData, setCanvasData] = useState<RemoteCanvasPayload | null>(null);
  const [remoteView, setRemoteView] = useState<RemoteView | null>(null);
  const handleRef = useRef<ControllerHandle | null>(null);
  const swipe = useRef({ x: 0, y: 0, active: false });
  const padRef = useRef<HTMLDivElement | null>(null);
  const padActive = useRef(false);
  const padLast = useRef({ x: 0, y: 0 });
  const [notesOpen, setNotesOpen] = useState(false);
  const [laserOn, setLaserOn] = useState(false);
  const [laserPoint, setLaserPoint] = useState<{ x: number; y: number } | null>(null);
  const [textOpen, setTextOpen] = useState(false);
  const [textValue, setTextValue] = useState('');
  const [textSent, setTextSent] = useState(false);
  const [fileStatus, setFileStatus] = useState<{ name: string; size: number } | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [drawMode, setDrawMode] = useState(false);
  const [drawColor, setDrawColor] = useState<string>(DRAW_COLORS[0]);
  const [drawWidth, setDrawWidth] = useState<number>(DRAW_WIDTHS[1]);
  const surfaceRef = useRef<HTMLCanvasElement | null>(null);
  const drawing = useRef(false);
  const currentStroke = useRef<DrawEntry | null>(null);
  const pendingSegment = useRef<Array<[number, number]>>([]);
  const lastStrokeSent = useRef(0);
  const localStrokes = useRef<DrawEntry[]>([]);

  useEffect(() => {
    let alive = true;
    startController(
      code,
      (next) => {
        if (alive) setSnapshot(next);
      },
      (next) => {
        if (alive) setStatus(next);
      },
      (payload) => {
        if (alive) setCanvasData(payload);
      },
      network,
      (message) => {
        if (alive) setFileError(message);
      },
      (view) => {
        if (alive) setRemoteView(view);
      },
    )
      .then((handle) => {
        if (alive) handleRef.current = handle;
        else handle.leave();
      })
      .catch(() => {
        if (alive) setStatus('error');
      });
    return () => {
      alive = false;
      handleRef.current?.leave();
      handleRef.current = null;
    };
  }, [code, network]);

  const send = useCallback((command: RemoteCommand) => {
    handleRef.current?.send(command);
  }, []);

  const currentIndex = snapshot?.index ?? 0;
  
  useEffect(() => {
    setCanvasData(null);
    setRemoteView(null);
  }, [currentIndex]);

  const openCanvas = useCallback(() => {
    
    
    handleRef.current?.send(snapshot?.canvasOpen ? 'canvas-close' : 'canvas-open');
  }, [snapshot?.canvasOpen]);

  
  useEffect(() => {
    if (snapshot?.canvasOpen && !canvasData) handleRef.current?.requestCanvas();
  }, [snapshot?.canvasOpen, canvasData]);

  const auto = snapshot?.auto ?? false;
  const index = snapshot?.index ?? 0;
  const total = snapshot?.total ?? 0;
  const hasVideo = snapshot?.video ?? false;
  const videoOpen = snapshot?.videoOpen ?? false;
  const hasCanvas = snapshot?.canvas ?? false;
  const canvasOpen = snapshot?.canvasOpen ?? false;
  const caps = snapshot?.caps ?? DEFAULT_REMOTE_CAPABILITIES;
  const progress = total > 0 ? ((index + 1) / total) * 100 : 0;

  const onPointerDown = (event: ReactPointerEvent): void => {
    if (drawMode) return;
    swipe.current = { x: event.clientX, y: event.clientY, active: true };
  };

  const onPointerUp = (event: ReactPointerEvent): void => {
    if (drawMode) {
      swipe.current.active = false;
      return;
    }
    if (!swipe.current.active) return;
    swipe.current.active = false;
    if (!caps.nav) return;
    const dx = event.clientX - swipe.current.x;
    const dy = event.clientY - swipe.current.y;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy)) return;
    send(dx < 0 ? 'next' : 'prev');
  };

  const padPoint = (event: ReactPointerEvent): { x: number; y: number } | null => {
    const pad = padRef.current;
    if (!pad) return null;
    const rect = pad.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    return {
      x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)),
    };
  };

  const startLaser = (event: ReactPointerEvent): void => {
    event.preventDefault();
    padActive.current = true;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setLaserOn(true);
    const point = padPoint(event);
    if (!point) return;
    padLast.current = point;
    setLaserPoint(point);
    handleRef.current?.sendLaser({ ...point, on: true });
  };

  const moveLaser = (event: ReactPointerEvent): void => {
    if (!padActive.current) return;
    event.preventDefault();
    const point = padPoint(event);
    if (!point) return;
    padLast.current = point;
    setLaserPoint(point);
    handleRef.current?.sendLaser({ ...point, on: true });
  };

  const stopLaser = (): void => {
    if (!padActive.current) return;
    padActive.current = false;
    setLaserOn(false);
    setLaserPoint(null);
    handleRef.current?.sendLaser({ ...padLast.current, on: false });
  };

  const sendTextToDesktop = (): void => {
    const value = textValue.trim();
    if (!value) return;
    handleRef.current?.sendText(value);
    setTextValue('');
    setTextOpen(false);
    setTextSent(true);
  };

  useEffect(() => {
    if (!textSent) return;
    const id = window.setTimeout(() => setTextSent(false), 2600);
    return () => window.clearTimeout(id);
  }, [textSent]);

  const pickFile = (): void => {
    setFileError(null);
    fileInputRef.current?.click();
  };

  const sendFileToDesktop = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    setFileError(null);
    const limit = remoteFileLimit(network);
    if (file.size > limit) {
      setFileStatus(null);
      setFileError(`Arquivo grande demais (${formatBytes(file.size)}). Limite: ${formatBytes(limit)}.`);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      if (comma < 0) {
        setFileError('Não foi possível ler o arquivo.');
        return;
      }
      const data = result.slice(comma + 1);
      if (base64Bytes(data) > limit) {
        setFileStatus(null);
        setFileError(`Arquivo grande demais. Limite: ${formatBytes(limit)}.`);
        return;
      }
      const payload: RemoteFilePayload = {
        name: file.name,
        type: file.type || 'application/octet-stream',
        data,
      };
      handleRef.current?.sendFile(payload);
      setFileStatus({ name: file.name, size: file.size });
    };
    reader.onerror = () => setFileError('Não foi possível ler o arquivo.');
    reader.readAsDataURL(file);
  };

  const redrawSurface = useCallback((): void => {
    const canvas = surfaceRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(rect.width * ratio));
    canvas.height = Math.max(1, Math.round(rect.height * ratio));
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, rect.width, rect.height);
    context.lineCap = 'round';
    context.lineJoin = 'round';
    for (const entry of localStrokes.current) {
      if (entry.points.length === 0) continue;
      context.strokeStyle = entry.color;
      context.fillStyle = entry.color;
      context.lineWidth = Math.max(1, entry.width * rect.height);
      if (entry.points.length === 1) {
        const [px, py] = entry.points[0];
        context.beginPath();
        context.arc(px * rect.width, py * rect.height, context.lineWidth / 2, 0, Math.PI * 2);
        context.fill();
        continue;
      }
      context.beginPath();
      entry.points.forEach((point, position) => {
        const x = point[0] * rect.width;
        const y = point[1] * rect.height;
        if (position === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      });
      context.stroke();
    }
  }, []);

  useEffect(() => {
    if (!drawMode) return;
    redrawSurface();
    const canvas = surfaceRef.current;
    if (!canvas) return;
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => redrawSurface()) : null;
    observer?.observe(canvas);
    const onResize = (): void => redrawSurface();
    window.addEventListener('resize', onResize);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [drawMode, redrawSurface]);

  const surfacePoint = (event: ReactPointerEvent): [number, number] | null => {
    const canvas = surfaceRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    return [
      Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
      Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)),
    ];
  };

  const flushSegment = (final: boolean): void => {
    if (!drawing.current && !final) return;
    if (pendingSegment.current.length === 0) return;
    const now = Date.now();
    if (!final && now - lastStrokeSent.current < STROKE_THROTTLE_MS) return;
    const points = pendingSegment.current;
    pendingSegment.current = [];
    lastStrokeSent.current = now;
    const stroke: RemoteStroke = { points, color: drawColor, width: drawWidth };
    handleRef.current?.sendStroke(stroke);
  };

  const beginDraw = (event: ReactPointerEvent): void => {
    event.preventDefault();
    const point = surfacePoint(event);
    if (!point) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drawing.current = true;
    const entry: DrawEntry = { points: [point], color: drawColor, width: drawWidth };
    currentStroke.current = entry;
    localStrokes.current.push(entry);
    pendingSegment.current = [point];
    lastStrokeSent.current = Date.now();
    redrawSurface();
  };

  const moveDraw = (event: ReactPointerEvent): void => {
    if (!drawing.current) return;
    event.preventDefault();
    const point = surfacePoint(event);
    const entry = currentStroke.current;
    if (!point || !entry) return;
    entry.points.push(point);
    pendingSegment.current.push(point);
    redrawSurface();
    flushSegment(false);
  };

  const endDraw = (): void => {
    if (!drawing.current) return;
    drawing.current = false;
    flushSegment(true);
    currentStroke.current = null;
    pendingSegment.current = [];
  };

  const clearSketch = (): void => {
    localStrokes.current = [];
    pendingSegment.current = [];
    currentStroke.current = null;
    redrawSurface();
    handleRef.current?.sendStroke({ points: [], color: drawColor, width: drawWidth, clear: true });
  };

  const toggleDrawMode = (): void => {
    endDraw();
    setDrawMode((active) => !active);
  };

  return (
    <div className="slide-remote" data-connection={status}>
      <header className="slide-remote-head">
        <span className="slide-remote-dot" aria-hidden="true" />
        <span className="slide-remote-status">{STATUS_LABEL[status]}</span>
        <span className="slide-remote-count">{total > 0 ? `${index + 1} / ${total}` : '—'}</span>
      </header>

      <div className="slide-remote-progress" aria-hidden="true">
        <span style={{ width: `${progress}%` }} />
      </div>

      <div className="slide-remote-tools">
        {caps.teleprompter ? (
          <button
            type="button"
            className={'slide-remote-notes-toggle' + (notesOpen ? ' is-on' : '')}
            onClick={() => setNotesOpen((open) => !open)}
            aria-expanded={notesOpen}
            aria-controls="slide-remote-notes"
          >
            {ICON_NOTES}
            <span>Teleprompter</span>
          </button>
        ) : null}
        {caps.draw ? (
          <button
            type="button"
            className={'slide-remote-notes-toggle tl-toggle' + (drawMode ? ' is-on' : '')}
            onClick={toggleDrawMode}
            aria-pressed={drawMode}
            aria-controls="tl-panel"
          >
            {ICON_PEN}
            <span>Rabisco</span>
          </button>
        ) : null}
        {caps.nav ? (
          <div className="slide-remote-next" aria-label="Miniatura do próximo slide">
            <span className="slide-remote-next-label">Próximo</span>
            {snapshot?.nextThumb ? (
              <img
                className="slide-remote-next-img"
                src={snapshot.nextThumb}
                alt="Miniatura do próximo slide"
              />
            ) : (
              <span className="slide-remote-next-empty" aria-hidden="true">—</span>
            )}
          </div>
        ) : null}
      </div>

      {caps.teleprompter && notesOpen ? (
        <section id="slide-remote-notes" className="slide-remote-notes" aria-label="Teleprompter">
          <p className="slide-remote-notes-title">{snapshot?.title ?? 'Sem título'}</p>
          <div className="slide-remote-notes-body">
            {snapshot?.notes ? snapshot.notes : <span className="is-empty">Sem notas neste slide.</span>}
          </div>
        </section>
      ) : null}

      <main
        className={'slide-remote-stage' + (drawMode ? ' is-drawing' : '')}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          swipe.current.active = false;
        }}
      >
        {caps.nav ? (
          <>
            <button type="button" className="slide-remote-nav" onClick={() => send('prev')} aria-label="Slide anterior">
              {ICON_PREV}
              <span>Anterior</span>
            </button>
            <button type="button" className="slide-remote-nav" onClick={() => send('next')} aria-label="Próximo slide">
              {ICON_NEXT}
              <span>Próximo</span>
            </button>
          </>
        ) : null}
        {caps.draw && drawMode ? (
          <canvas
            ref={surfaceRef}
            className="tl-surface"
            aria-label="Área de desenho sobre o slide"
            onPointerDown={beginDraw}
            onPointerMove={moveDraw}
            onPointerUp={endDraw}
            onPointerCancel={endDraw}
            onPointerLeave={endDraw}
            onLostPointerCapture={endDraw}
          />
        ) : null}
      </main>

      {caps.draw && drawMode ? (
        <div id="tl-panel" className="tl-panel" role="group" aria-label="Ferramentas do rabisco">
          <div className="tl-colors" role="group" aria-label="Cor do rabisco">
            {DRAW_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                className={'tl-color' + (drawColor === color ? ' is-on' : '')}
                style={{ background: color }}
                onClick={() => setDrawColor(color)}
                aria-label={`Cor ${color}`}
                aria-pressed={drawColor === color}
              />
            ))}
          </div>
          <div className="tl-widths" role="group" aria-label="Espessura do rabisco">
            {DRAW_WIDTHS.map((width, position) => (
              <button
                key={width}
                type="button"
                className={'tl-width' + (drawWidth === width ? ' is-on' : '')}
                onClick={() => setDrawWidth(width)}
                aria-label={`Espessura ${position + 1}`}
                aria-pressed={drawWidth === width}
              >
                <span style={{ width: `${6 + position * 5}px`, height: `${6 + position * 5}px` }} />
              </button>
            ))}
          </div>
          <button type="button" className="tl-clear" onClick={clearSketch}>
            Limpar
          </button>
        </div>
      ) : null}

      {caps.laser ? (
        <div className="slide-remote-laser">
          <div
            ref={padRef}
            className={'slide-remote-pad' + (laserOn ? ' is-active' : '')}
            role="application"
            aria-label="Laser: arraste o dedo para mover o ponto no computador"
            onPointerDown={startLaser}
            onPointerMove={moveLaser}
            onPointerUp={stopLaser}
            onPointerCancel={stopLaser}
            onPointerLeave={stopLaser}
            onLostPointerCapture={stopLaser}
          >
            <span className="slide-remote-pad-label">{laserOn ? 'Laser ativo' : 'Laser · arraste aqui'}</span>
            {laserPoint ? (
              <span
                className="slide-remote-pad-dot"
                aria-hidden="true"
                style={{ left: `${laserPoint.x * 100}%`, top: `${laserPoint.y * 100}%` }}
              />
            ) : null}
          </div>
        </div>
      ) : null}

      {caps.text ? (
        <div className="slide-remote-share">
          <button
            type="button"
            className={'slide-remote-share-btn' + (textOpen ? ' is-on' : '')}
            onClick={() => setTextOpen((open) => !open)}
            aria-expanded={textOpen}
          >
            {ICON_SEND}
            <span>Enviar texto ou link</span>
          </button>
          {textSent ? <span className="slide-remote-share-ok" role="status">Enviado para o computador</span> : null}
        </div>
      ) : null}

      {caps.file ? (
        <div className="rf-row">
          <button type="button" className="rf-btn" onClick={pickFile}>
            {ICON_FILE}
            <span>Enviar arquivo</span>
          </button>
          <input ref={fileInputRef} type="file" hidden onChange={sendFileToDesktop} />
          {fileStatus ? (
            <span className="rf-meta" role="status">
              {fileStatus.name} · {formatBytes(fileStatus.size)}
            </span>
          ) : (
            <span className="rf-hint">Máx. {formatBytes(remoteFileLimit(network))}</span>
          )}
          {fileError ? (
            <span className="rf-error" role="alert">
              {fileError}
            </span>
          ) : null}
        </div>
      ) : null}

      {(hasVideo && caps.video) || (hasCanvas && caps.canvas) ? (
        <div className={'slide-remote-actions' + (hasVideo && caps.video && hasCanvas && caps.canvas ? ' two' : '')}>
          {hasVideo && caps.video ? (
            <button
              type="button"
              className={'slide-remote-action' + (videoOpen ? ' is-on' : '')}
              onClick={() => send('video')}
              aria-pressed={videoOpen}
            >
              {ICON_VIDEO}
              <span>{videoOpen ? 'Fechar vídeo' : 'Assistir vídeo'}</span>
            </button>
          ) : null}
          {hasCanvas && caps.canvas ? (
            <button
              type="button"
              className={'slide-remote-action' + (canvasOpen ? ' is-on' : '')}
              onClick={openCanvas}
              aria-pressed={canvasOpen}
            >
              {ICON_CANVAS}
              <span>Visualizar quadro</span>
            </button>
          ) : null}
        </div>
      ) : null}

      <footer className="slide-remote-foot">
        {caps.nav ? <button type="button" onClick={() => send('first')}>Início</button> : null}
        {caps.auto ? (
          <button type="button" className={auto ? 'is-on' : ''} onClick={() => send(auto ? 'auto-off' : 'auto-on')}>
            Auto
          </button>
        ) : null}
        {caps.fullscreen ? <button type="button" onClick={() => send('fullscreen')}>Tela</button> : null}
        {caps.nav ? <button type="button" onClick={() => send('last')}>Fim</button> : null}
        {caps.close ? <button type="button" className="is-danger" onClick={() => send('close')}>Sair</button> : null}
      </footer>

      {caps.text && textOpen ? (
        <div className="slide-remote-textpanel" role="dialog" aria-label="Enviar texto para o computador">
          <label className="slide-remote-textpanel-label" htmlFor="slide-remote-text-input">
            Cole um texto ou link para copiar no computador
          </label>
          <textarea
            id="slide-remote-text-input"
            className="slide-remote-textpanel-input"
            value={textValue}
            onChange={(event) => setTextValue(event.currentTarget.value)}
            rows={3}
            maxLength={2000}
            placeholder="https://…"
            autoFocus
          />
          <div className="slide-remote-textpanel-actions">
            <button
              type="button"
              className="is-primary"
              onClick={sendTextToDesktop}
              disabled={!textValue.trim()}
            >
              Enviar
            </button>
            <button
              type="button"
              onClick={() => {
                setTextOpen(false);
                setTextValue('');
              }}
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : null}

      {canvasOpen && canvasData ? (
        <Suspense fallback={null}>
          <RemoteCanvas
            payload={canvasData}
            remoteView={remoteView}
            onClose={() => send('canvas-close')}
            onViewChange={(view) => handleRef.current?.sendView(view)}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
