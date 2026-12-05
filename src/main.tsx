import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { mountPresenterPage } from '@/components/presentation/mount-presenter';
import { mountRemotePage } from '@/components/presentation/mount-remote';
import { networkFromUrl } from '@/components/presentation/slide-remote';
import 'katex/dist/katex.min.css';
import './tokens.css';
import './views/docs/docs.css';
import './style.css';

const root = document.getElementById('root');

if (root) {
  const params = new URLSearchParams(window.location.search);
  const remoteCode = params.get('remote');
  if (params.get('presenter') === '1') {
    
    mountPresenterPage(root);
  } else if (remoteCode) {
    mountRemotePage(remoteCode, root, networkFromUrl(window.location.search));
  } else {
    root.className = 'app-root';
    createRoot(root).render(createElement(App));
  }
}
