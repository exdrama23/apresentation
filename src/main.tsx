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

const BUILD_ID = '2026-12-12-3';
const BUILD_CACHE_KEY = 'aiox-build';

async function clearStaleBuildCache(): Promise<void> {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(BUILD_CACHE_KEY);
  } catch {
    return;
  }
  if (stored === BUILD_ID) return;
  let hasCache = false;
  try {
    if ('caches' in window) hasCache = (await caches.keys()).length > 0;
  } catch {
    hasCache = false;
  }
  try {
    localStorage.setItem(BUILD_CACHE_KEY, BUILD_ID);
  } catch {
    return;
  }
  if (!hasCache) return;
  try {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((registration) => registration.unregister()));
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
    }
  } catch {

  }
  window.location.reload();
}

void (async () => {
  await clearStaleBuildCache();
  if ('serviceWorker' in navigator) {
    const hadController = !!navigator.serviceWorker.controller;
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloading) return;
      reloading = true;
      window.location.reload();
    });
  }
  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      const check = (): void => {
        if (navigator.onLine) void registration.update();
      };
      window.addEventListener('focus', check);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check();
      });
      window.setInterval(check, 5 * 60 * 1000);
    },
  });
})();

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
