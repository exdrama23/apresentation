

export const PRESENTER_CHANNEL = 'slides-presenter-v1';

export type PresenterItem = {
  src: string;
  title?: string;
  caption?: string;
};

export type PresenterCommand = 'next' | 'prev' | 'first' | 'last';

export type PresenterMessage =
  | { t: 'hello' }
  | {
      t: 'deck';
      items: PresenterItem[];
      index: number;
      total: number;
      auto: boolean;
      elapsedMs: number;
    }
  | { t: 'index'; index: number; total: number; elapsedMs: number }
  | { t: 'cmd'; d: PresenterCommand };


export function formatClock(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  return hours > 0 ? `${String(hours).padStart(2, '0')}:${mm}:${ss}` : `${mm}:${ss}`;
}
