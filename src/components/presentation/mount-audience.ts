import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import AudienceView from './audience-view';
import type { RemoteNetwork } from './slide-remote';

export function mountAudiencePage(code: string, container: HTMLElement, network: RemoteNetwork = 'local'): void {
  document.body.classList.add('aud-body');
  document.title = 'Apresentação — Plateia';
  createRoot(container).render(createElement(AudienceView, { code, network }));
}
