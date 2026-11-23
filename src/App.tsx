import { useState } from 'react';
import PresentationDeck from '@/components/presentation/presentation-deck';

export default function App() {
  const [open, setOpen] = useState(true);

  if (open) {
    return <PresentationDeck items={[]} onClose={() => setOpen(false)} />;
  }

  return (
    <main className="cover">
      <div className="cover-card">
        <p className="cover-kicker">SEFAZ-SE</p>
        <h1>API Center</h1>
        <p className="cover-lead">
          Arquitetura do sistema em treze slides, com editor, importação de PDF, autoplay e controle
          remoto pelo celular.
        </p>
        <button type="button" className="cover-action" onClick={() => setOpen(true)}>
          Abrir apresentação
        </button>
      </div>
    </main>
  );
}
