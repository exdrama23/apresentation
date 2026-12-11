import { useEffect, useRef } from 'react';
import {
  TransformComponent,
  TransformWrapper,
  useControls,
  useTransformComponent,
  type ReactZoomPanPinchRef,
} from 'react-zoom-pan-pinch';
import type { RemoteCanvasPayload, RemoteView } from './slide-remote';

function ScaleBadge() {
  const scale = useTransformComponent(({ state }) => state.scale);
  return <span className="src-scale">{Math.round(scale * 100)}%</span>;
}


function AutoFit({ hasRemote }: { hasRemote: { current: boolean } }) {
  const { fitToView } = useControls();
  
  
  
  const fitRef = useRef(fitToView);
  fitRef.current = fitToView;
  useEffect(() => {
    const first = window.setTimeout(() => {
      if (!hasRemote.current) void fitRef.current();
    }, 50);
    const settle = window.setTimeout(() => {
      if (!hasRemote.current) void fitRef.current();
    }, 320);
    return () => {
      window.clearTimeout(first);
      window.clearTimeout(settle);
    };
  }, [hasRemote]);
  return null;
}

function Toolbar({ title, onClose }: { title: string; onClose: () => void }) {
  const { zoomIn, zoomOut, fitToView } = useControls();
  return (
    <header className="src-bar">
      <span className="src-title">{title}</span>
      <div className="src-tools">
        <button type="button" onClick={() => void zoomOut()} aria-label="Diminuir zoom">−</button>
        <ScaleBadge />
        <button type="button" onClick={() => void zoomIn()} aria-label="Ampliar zoom">+</button>
        <button type="button" onClick={() => void fitToView()} aria-label="Ajustar à tela">Ajustar</button>
        <button type="button" className="src-close" onClick={onClose} aria-label="Fechar quadro">Fechar</button>
      </div>
    </header>
  );
}


export default function RemoteCanvas({
  payload,
  onClose,
  onViewChange,
  remoteView,
}: {
  payload: RemoteCanvasPayload;
  onClose: () => void;
  onViewChange?: (view: RemoteView) => void;
  remoteView?: RemoteView | null;
}) {
  const lastSent = useRef(0);
  const transformRef = useRef<ReactZoomPanPinchRef | null>(null);
  const suppressUntil = useRef(Date.now() + 700);
  const hasRemote = useRef(false);
  const sendView = (ref: ReactZoomPanPinchRef, force = false): void => {
    if (!onViewChange) return;
    if (Date.now() < suppressUntil.current) return;
    const now = Date.now();
    
    if (!force && now - lastSent.current < 60) return;
    lastSent.current = now;
    const { scale, positionX, positionY } = ref.state;
    onViewChange({ scale, positionX, positionY });
  };

  useEffect(() => {
    if (!remoteView) return;
    const ref = transformRef.current;
    if (!ref) return;
    hasRemote.current = true;
    suppressUntil.current = Date.now() + 260;
    void ref.setTransform(remoteView.positionX, remoteView.positionY, remoteView.scale, 0);
  }, [remoteView]);

  return (
    <div className="src-overlay" role="dialog" aria-modal="true" aria-label={payload.title ?? 'Quadro'}>
      <TransformWrapper
        ref={transformRef}
        initialScale={1}
        minScale={0.08}
        maxScale={10}
        limitToBounds={false}
        centerOnInit
        fitOnInit
        smooth={false}
        doubleClick={{ mode: 'zoomIn', step: 0.7 }}
        panning={{ velocityDisabled: true }}
        onTransform={(ref) => sendView(ref)}
        onZoomStop={(ref) => sendView(ref, true)}
        onPanningStop={(ref) => sendView(ref, true)}
        onInit={(ref) => sendView(ref, true)}
      >
        <Toolbar title={payload.title ?? 'Quadro'} onClose={onClose} />
        <AutoFit hasRemote={hasRemote} />
        <TransformComponent wrapperClass="src-viewport" contentClass="src-content">
          <div className="src-board">
            {payload.diagrams.map((diagram, index) => (
              <figure className="src-diagram" key={index}>
                {diagram.title ? <figcaption className="src-diagram-label">{diagram.title}</figcaption> : null}
                {'src' in diagram ? (
                  <img className="src-diagram-img" src={diagram.src} alt={diagram.title ?? 'Imagem do slide'} />
                ) : (
                  <div
                    className="src-diagram-svg"
                    
                    dangerouslySetInnerHTML={{ __html: diagram.svg }}
                  />
                )}
              </figure>
            ))}
          </div>
        </TransformComponent>
      </TransformWrapper>
    </div>
  );
}
