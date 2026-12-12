import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import { mountPresenterPage } from '@/components/presentation/mount-presenter';
import { mountRemotePage } from '@/components/presentation/mount-remote';
import { mountAudiencePage } from '@/components/presentation/mount-audience';
import { applyRelayBrokerFromUrl, networkFromUrl } from '@/components/presentation/slide-remote';
import 'katex/dist/katex.min.css';
import './tokens.css';
import './views/docs/docs.css';
import './style.css';

if ('serviceWorker' in navigator) {
  registerSW({ immediate: true });
}

const root = document.getElementById('root');

if (root) {
  const params = new URLSearchParams(window.location.search);
  const remoteCode = params.get('remote');
  const audienceCode = params.get('audience');
  applyRelayBrokerFromUrl(window.location.search);
  if (params.get('presenter') === '1') {
    
    mountPresenterPage(root);
  } else if (audienceCode) {
    mountAudiencePage(audienceCode, root, networkFromUrl(window.location.search));
  } else if (remoteCode) {
    mountRemotePage(remoteCode, root, networkFromUrl(window.location.search));
  } else {
    root.className = 'app-root';
    createRoot(root).render(createElement(App));
  }
}

if (import.meta.env.DEV) {
  void import('./dev-axe').then((module) => module.auditAccessibility());
}
