import type { PaperCurlItem } from '@/components/ui/paper-curl-carousel';

const TOTAL = 14;
const BASE = '/assets/pdf/apicenter';
const VERSION = '2026-12-11-impacto-2';

const DECK_TITLE = 'Redes Sociais e Isolamento Social em Jovens Universitários';

export const DEFAULT_DECK_VERSION = VERSION;

export const DEFAULT_DECK: PaperCurlItem[] = Array.from({ length: TOTAL }, (_, offset) => {
  const page = offset + 1;
  const number = String(page).padStart(2, '0');
  return {
    id: `pdf-impacto-${number}`,
    src: `${BASE}-${number}.jpg?v=${VERSION}`,
    fit: 'contain',
    title: page === 1 ? DECK_TITLE : 'Impacto digital',
    caption: `PDF · página ${page} de ${TOTAL}`,
    alt: `Impacto digital — página ${page}`,
  };
});
