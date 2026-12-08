import { useCallback, useEffect, useRef, useState } from 'react';
import {
  PRESENTER_CHANNEL,
  formatClock,
  type PresenterCommand,
  type PresenterItem,
  type PresenterMessage,
} from './presenter-sync';
import './presenter.css';

type DeckState = {
  items: PresenterItem[];
  index: number;
  total: number;
  auto: boolean;
  elapsedMs: number;
};

const EMPTY_DECK: DeckState = { items: [], index: 0, total: 0, auto: false, elapsedMs: 0 };


export default function PresenterView() {
  const [deck, setDeck] = useState<DeckState>(EMPTY_DECK);
  const [linked, setLinked] = useState(false);
  const [unsupported, setUnsupported] = useState(false);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const gotDeck = useRef(false);

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') {
      setUnsupported(true);
      return;
    }
    const channel = new BroadcastChannel(PRESENTER_CHANNEL);
    channelRef.current = channel;

    channel.onmessage = (event: MessageEvent<PresenterMessage>) => {
      const message = event.data;
      if (!message || typeof message !== 'object') return;
      if (message.t === 'deck') {
        gotDeck.current = true;
        setLinked(true);
        setDeck({
          items: message.items,
          index: message.index,
          total: message.total,
          auto: message.auto,
          elapsedMs: message.elapsedMs,
        });
        return;
      }
      if (message.t === 'index') {
        gotDeck.current = true;
        setLinked(true);
        setDeck((current) => ({
          ...current,
          index: message.index,
          total: message.total,
          elapsedMs: message.elapsedMs,
        }));
      }
    };

    const sayHello = (): void => {
      channel.postMessage({ t: 'hello' } satisfies PresenterMessage);
    };
    
    
    sayHello();
    const hello = window.setInterval(() => {
      if (!gotDeck.current) sayHello();
    }, 1500);

    return () => {
      window.clearInterval(hello);
      channel.onmessage = null;
      channel.close();
      channelRef.current = null;
    };
  }, []);

  const send = useCallback((d: PresenterCommand): void => {
    channelRef.current?.postMessage({ t: 'cmd', d } satisfies PresenterMessage);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'ArrowRight' || event.key === ' ' || event.key === 'PageDown') {
        event.preventDefault();
        send('next');
      } else if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
        event.preventDefault();
        send('prev');
      } else if (event.key === 'Home') {
        event.preventDefault();
        send('first');
      } else if (event.key === 'End') {
        event.preventDefault();
        send('last');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [send]);

  const total = deck.total || deck.items.length;
  const index = total > 0 ? Math.min(Math.max(deck.index, 0), total - 1) : 0;
  const current = deck.items[index];
  const next = total > 1 ? deck.items[(index + 1) % total] : undefined;

  if (unsupported) {
    return (
      <div className="presenter-root presenter-empty" role="alert">
        <h1>Janela do apresentador indisponível</h1>
        <p>
          Este navegador não oferece BroadcastChannel, então a segunda tela não consegue conversar com
          a apresentação. Use a janela principal normalmente.
        </p>
      </div>
    );
  }

  if (!current) {
    return (
      <div className="presenter-root presenter-empty" role="status" aria-live="polite">
        <span className="presenter-spinner" aria-hidden="true" />
        <h1>{linked ? 'Aguardando o primeiro slide…' : 'Conectando à apresentação…'}</h1>
        <p>
          Abra a apresentação na janela principal e use o botão da janela do apresentador (atalho P).
          Esta tela acompanha o slide atual, o próximo e as notas.
        </p>
      </div>
    );
  }

  return (
    <div className="presenter-root">
      <header className="presenter-top">
        <p className="presenter-brand">Apresentador · API Center</p>
        <span className="presenter-link">
          <span className={'presenter-dot' + (linked ? ' is-live' : '')} aria-hidden="true" />
          {linked ? 'Sincronizado' : 'Reconectando…'}
        </span>
        <span className="presenter-clock" aria-label="Tempo decorrido">
          {formatClock(deck.elapsedMs)}
        </span>
      </header>

      <div className="presenter-main">
        <div className="presenter-stage">
          <img key={current.src} src={current.src} alt={current.title ?? 'Slide atual'} />
          <span className="presenter-stage-index">
            {index + 1} / {total}
          </span>
        </div>

        <aside className="presenter-side">
          <section className="presenter-card is-next" aria-label="Próximo slide">
            <div className="presenter-card-head">
              <span>Próximo</span>
              <span>{total > 1 ? `${((index + 1) % total) + 1} / ${total}` : '—'}</span>
            </div>
            <div className="presenter-next">
              {next ? (
                <img key={next.src} src={next.src} alt={next.title ?? 'Próximo slide'} />
              ) : (
                <span className="presenter-next-empty">Último slide</span>
              )}
            </div>
          </section>

          <section className="presenter-card is-notes" aria-label="Notas do apresentador">
            <div className="presenter-card-head">
              <span>Notas do apresentador</span>
            </div>
            <div className={'presenter-notes' + (current.caption ? '' : ' is-empty')}>
              {current.title ? <p className="presenter-note-title">{current.title}</p> : null}
              {current.caption ?? 'Sem notas para este slide.'}
            </div>
          </section>
        </aside>
      </div>

      <footer className="presenter-controls">
        <button
          type="button"
          className="presenter-btn"
          onClick={() => send('prev')}
          disabled={total < 2}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m15 18-6-6 6-6" />
          </svg>
          Anterior
        </button>
        <span className="presenter-counter">
          <b>{index + 1}</b> / {total}
        </span>
        <button
          type="button"
          className="presenter-btn is-primary"
          onClick={() => send('next')}
          disabled={total < 2}
        >
          Próximo
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m9 18 6-6-6-6" />
          </svg>
        </button>
      </footer>
    </div>
  );
}
