import { useEffect, useRef } from 'react';
import {
  TransformComponent,
  TransformWrapper,
  useControls,
  useTransformComponent,
  type ReactZoomPanPinchRef,
} from 'react-zoom-pan-pinch';
import type { RemoteView } from './slide-remote';

export type SlideCanvasDiagram = { svg: string; title?: string } | { src: string; title?: string };


export type SlideCanvasHandle = {
  apply: (view: RemoteView) => void;
};

export type SlideCanvasProps = {
  diagrams: SlideCanvasDiagram[];
  title?: string;
  onClose: () => void;
  
  onHandle?: (handle: SlideCanvasHandle | null) => void;
  onLocalView?: (view: RemoteView) => void;
};

function ScaleBadge() {
  const scale = useTransformComponent(({ state }) => state.scale);
  return (
    <span className="mc-scale" aria-live="polite">
      {Math.round(scale * 100)}%
    </span>
  );
}


function ViewBridge({
  onHandle,
  applying,
}: {
  onHandle?: (handle: SlideCanvasHandle | null) => void;
  applying: { current: boolean };
}) {
  const { setTransform, fitToView } = useControls();
  const hasRemote = useRef(false);
  const fitTimers = useRef<number[]>([]);
  const cancelFit = () => {
    fitTimers.current.forEach((timer) => window.clearTimeout(timer));
    fitTimers.current = [];
  };
  useEffect(() => {
    if (!onHandle) return;
    fitTimers.current = [60, 300].map((delay) =>
      window.setTimeout(() => {
        if (!hasRemote.current) void fitToView();
      }, delay),
    );
    onHandle({
      apply: (view) => {
        hasRemote.current = true;
        
        cancelFit();
        applying.current = true;
        void setTransform(view.positionX, view.positionY, view.scale, 0);
        window.setTimeout(() => {
          applying.current = false;
        }, 220);
      },
    });
    return () => {
      onHandle(null);
      cancelFit();
    };
  }, [onHandle, setTransform, fitToView, applying]);
  return null;
}

function CanvasToolbar({ onClose }: { onClose: () => void }) {
  const { zoomIn, zoomOut, fitToView, resetTransform } = useControls();
  return (
    <header className="mc-bar">
      <div className="mc-title">
        <span className="mc-badge">Quadro</span>
        <span className="mc-hint">Arraste para mover · Role para ampliar</span>
      </div>
      <div className="mc-tools">
        <button type="button" onClick={() => void zoomOut()} aria-label="Diminuir zoom" title="Diminuir">
          −
        </button>
        <ScaleBadge />
        <button type="button" onClick={() => void zoomIn()} aria-label="Ampliar zoom" title="Ampliar">
          +
        </button>
        <button type="button" className="mc-fit" onClick={() => void fitToView()} title="Ajustar à tela">
          Ajustar
        </button>
        <button type="button" className="mc-fit" onClick={() => void resetTransform()} title="Voltar a 100%">
          1:1
        </button>
        <button type="button" className="mc-close" onClick={onClose} aria-label="Fechar quadro" title="Fechar">
          Fechar
        </button>
      </div>
    </header>
  );
}


export default function SlideCanvas({ diagrams, title, onClose, onHandle, onLocalView }: SlideCanvasProps) {
  const applying = useRef(false);
  const lastSent = useRef(0);
  const handleTransform = (ref: ReactZoomPanPinchRef): void => {
    if (!onLocalView || applying.current) return;
    const now = Date.now();
    if (now - lastSent.current < 60) return;
    lastSent.current = now;
    const { scale, positionX, positionY } = ref.state;
    onLocalView({ scale, positionX, positionY });
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  return (
    <div
      className="mc-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={title ?? 'Quadro de diagramas'}
    >
      <TransformWrapper
        initialScale={1}
        minScale={0.08}
        maxScale={10}
        limitToBounds={false}
        centerOnInit={!onHandle}
        fitOnInit={!onHandle}
        smooth={false}
        wheel={{ step: 0.12 }}
        doubleClick={{ mode: 'zoomIn', step: 0.7 }}
        panning={{ velocityDisabled: true }}
        onTransform={handleTransform}
      >
        <CanvasToolbar onClose={onClose} />
        <ViewBridge onHandle={onHandle} applying={applying} />
        <TransformComponent
          wrapperClass="mc-viewport"
          contentClass="mc-content"
        >
          <div className="mc-board">
            {diagrams.map((diagram, index) => (
              <figure className="mc-diagram" key={index}>
                {diagram.title ? <figcaption className="mc-diagram-label">{diagram.title}</figcaption> : null}
                {'src' in diagram ? (
                  <img className="mc-diagram-img" src={diagram.src} alt={diagram.title ?? 'Imagem do slide'} />
                ) : (
                  <div
                    className="mc-diagram-svg"
                    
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
