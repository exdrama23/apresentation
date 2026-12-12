import { lazy, Suspense, useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  startController,
  type ControllerHandle,
  type RemoteCanvasPayload,
  type RemoteCommand,
  type RemoteSnapshot,
  type RemoteStatus,
  type RemoteNetwork,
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
  const progress = total > 0 ? ((index + 1) / total) * 100 : 0;

  const onPointerDown = (event: ReactPointerEvent): void => {
    swipe.current = { x: event.clientX, y: event.clientY, active: true };
  };

  const onPointerUp = (event: ReactPointerEvent): void => {
    if (!swipe.current.active) return;
    swipe.current.active = false;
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
      </div>

      {notesOpen ? (
        <section id="slide-remote-notes" className="slide-remote-notes" aria-label="Teleprompter">
          <p className="slide-remote-notes-title">{snapshot?.title ?? 'Sem título'}</p>
          <div className="slide-remote-notes-body">
            {snapshot?.notes ? snapshot.notes : <span className="is-empty">Sem notas neste slide.</span>}
          </div>
        </section>
      ) : null}

      <main
        className="slide-remote-stage"
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          swipe.current.active = false;
        }}
      >
        <button type="button" className="slide-remote-nav" onClick={() => send('prev')} aria-label="Slide anterior">
          {ICON_PREV}
          <span>Anterior</span>
        </button>
        <button type="button" className="slide-remote-nav" onClick={() => send('next')} aria-label="Próximo slide">
          {ICON_NEXT}
          <span>Próximo</span>
        </button>
      </main>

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

      {hasVideo || hasCanvas ? (
        <div className={'slide-remote-actions' + (hasVideo && hasCanvas ? ' two' : '')}>
          {hasVideo ? (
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
          {hasCanvas ? (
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
        <button type="button" onClick={() => send('first')}>Início</button>
        <button type="button" className={auto ? 'is-on' : ''} onClick={() => send(auto ? 'auto-off' : 'auto-on')}>
          Auto
        </button>
        <button type="button" onClick={() => send('fullscreen')}>Tela</button>
        <button type="button" onClick={() => send('last')}>Fim</button>
        <button type="button" className="is-danger" onClick={() => send('close')}>Sair</button>
      </footer>

      {textOpen ? (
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
            onClose={() => send('canvas-close')}
            onViewChange={(view) => handleRef.current?.sendView(view)}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
