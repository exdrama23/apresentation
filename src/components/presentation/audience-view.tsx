import { useEffect, useRef, useState, type FormEvent } from 'react';
import { startAudience } from '@/components/presentation/audience-client';
import { AUDIENCE_MAX_QUESTION, type AudienceHandle, type AudienceState, type AudienceStatus, type RemoteNetwork } from '@/components/presentation/slide-remote';
import '@/components/presentation/audience.css';

export type AudienceViewProps = {
  code: string;
  network: RemoteNetwork;
};

const STATUS_LABEL: Record<AudienceStatus, string> = {
  connecting: 'Reconectando…',
  waiting: 'Conectando à apresentação…',
  connected: 'Conectado',
  error: 'Sem conexão',
};

export default function AudienceView({ code, network }: AudienceViewProps) {
  const [status, setStatus] = useState<AudienceStatus>('connecting');
  const [state, setState] = useState<AudienceState | null>(null);
  const [choices, setChoices] = useState<Record<string, number>>({});
  const [draft, setDraft] = useState('');
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem('slides-audience-name') ?? '';
    } catch {
      return '';
    }
  });
  const [asked, setAsked] = useState(false);
  const handleRef = useRef<AudienceHandle | null>(null);

  useEffect(() => {
    let cancelled = false;
    let active: AudienceHandle | null = null;
    void startAudience({
      code,
      network,
      onState: (next) => {
        if (cancelled) return;
        setState(next);
      },
      onStatus: (next) => {
        if (cancelled) return;
        setStatus(next);
      },
    }).then((created) => {
      if (cancelled) {
        created.leave();
        return;
      }
      active = created;
      handleRef.current = created;
    });
    return () => {
      cancelled = true;
      handleRef.current = null;
      active?.leave();
    };
  }, [code, network]);

  const polls = state?.polls ?? [];
  const votesByPoll = state?.votes ?? {};
  const participants = state?.participants ?? 0;

  const vote = (pollId: string, index: number): void => {
    const poll = polls.find((item) => item.id === pollId);
    if (!poll || !poll.open) return;
    setChoices((current) => ({ ...current, [pollId]: index }));
    handleRef.current?.vote(pollId, index);
  };

  const submitQuestion = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const clean = draft.replace(/\s+/g, ' ').trim().slice(0, AUDIENCE_MAX_QUESTION);
    if (!clean) return;
    const cleanName = name.replace(/\s+/g, ' ').trim().slice(0, 60);
    try {
      if (cleanName) localStorage.setItem('slides-audience-name', cleanName);
      else localStorage.removeItem('slides-audience-name');
    } catch {

    }
    handleRef.current?.ask(clean, cleanName || undefined);
    setDraft('');
    setAsked(true);
  };

  return (
    <main className="aud">
      <header className="aud-head">
        <h1 className="aud-title">Apresentação</h1>
        <div className="aud-head-meta">
          <span className="aud-participants" aria-label={`${participants} participantes`}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="9" cy="8" r="3" />
              <path d="M2 20a7 7 0 0 1 14 0" />
              <path d="M17 5a3 3 0 0 1 0 6" />
              <path d="M19 20a6 6 0 0 0-3-5" />
            </svg>
            {participants}
          </span>
          <span className="aud-status" data-state={status}>
            <span className="aud-dot" aria-hidden="true" />
            {STATUS_LABEL[status]}
          </span>
        </div>
      </header>

      <section className="aud-card" aria-live="polite">
        <h2 className="aud-card-title">Enquetes</h2>
        {polls.length === 0 ? (
          <p className="aud-wait">Aguarde o palestrante criar uma enquete.</p>
        ) : (
          <div className="aud-polls">
            {polls.map((poll) => {
              const votes = votesByPoll[poll.id] ?? [];
              const totalVotes = votes.reduce((sum, value) => sum + value, 0);
              const myChoice = choices[poll.id] ?? null;
              return (
                <article className="aud-poll" key={poll.id}>
                  <p className="aud-question">{poll.question}</p>
                  {!poll.open ? <p className="aud-note">Votação encerrada.</p> : null}
                  <div className="aud-options" role="group" aria-label={`Opções da enquete: ${poll.question}`}>
                    {poll.options.map((option, index) => {
                      const count = votes[index] ?? 0;
                      const percent = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                      const selected = myChoice === index;
                      return (
                        <button
                          key={`${poll.id}-${index}`}
                          type="button"
                          className={'aud-option' + (selected ? ' is-selected' : '')}
                          onClick={() => vote(poll.id, index)}
                          disabled={!poll.open}
                          aria-pressed={selected}
                        >
                          <span className="aud-option-main">
                            <span className="aud-option-label">{option}</span>
                            <span className="aud-option-count">{percent}% · {count}</span>
                          </span>
                          <span className="aud-option-bar" aria-hidden="true">
                            <span style={{ width: `${percent}%` }} />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {myChoice !== null ? (
                    <p className="aud-feedback" role="status">Voto registrado. Você pode trocar até o encerramento.</p>
                  ) : null}
                  <p className="aud-total">{totalVotes} {totalVotes === 1 ? 'voto' : 'votos'}</p>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="aud-card">
        <h2 className="aud-card-title">Enviar pergunta</h2>
        <form className="aud-ask" onSubmit={submitQuestion}>
          <label className="aud-ask-label" htmlFor="aud-name-input">
            Seu nome
          </label>
          <input
            id="aud-name-input"
            className="aud-ask-name"
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value.slice(0, 60))}
            placeholder="Como você quer ser identificado"
            maxLength={60}
            autoComplete="name"
          />
          <label className="aud-ask-label" htmlFor="aud-question-input">
            Sua pergunta para o palestrante
          </label>
          <textarea
            id="aud-question-input"
            className="aud-ask-input"
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value.slice(0, AUDIENCE_MAX_QUESTION));
              setAsked(false);
            }}
            rows={3}
            placeholder="Digite sua pergunta…"
            maxLength={AUDIENCE_MAX_QUESTION}
          />
          <div className="aud-ask-row">
            <span className="aud-ask-hint">{draft.length}/{AUDIENCE_MAX_QUESTION}</span>
            <button type="submit" className="aud-ask-btn" disabled={!draft.trim()}>
              Enviar
            </button>
          </div>
        </form>
        {asked ? <p className="aud-feedback" role="status">Pergunta enviada. Obrigado!</p> : null}
      </section>

      <p className="aud-foot">Código {code}</p>
    </main>
  );
}
