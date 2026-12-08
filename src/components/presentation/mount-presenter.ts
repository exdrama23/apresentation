import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import PresenterView from './presenter-view';


export function mountPresenterPage(container: HTMLElement): void {
  document.body.classList.add('presenter-body');
  document.title = 'Apresentador dos slides';
  createRoot(container).render(createElement(PresenterView));
}
