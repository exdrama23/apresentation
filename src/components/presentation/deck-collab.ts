import * as Y from 'yjs';
import { WebrtcProvider } from 'y-webrtc';
import type { PaperCurlItem } from '@/components/ui/paper-curl-carousel';

export type CollabStatus = 'off' | 'connecting' | 'connected' | 'error';

export type CollabPeer = { id: string; name: string; color: string };

export type CollabOptions = {
  room: string;
  name: string;
  initialItems: PaperCurlItem[];
  onItems: (items: PaperCurlItem[]) => void;
  onPeers: (peers: CollabPeer[]) => void;
  onStatus: (status: CollabStatus) => void;
};

export type CollabHandle = {
  applyLocal: (items: PaperCurlItem[]) => void;
  destroy: () => void;
  room: string;
};

export const COLLAB_SIGNALING = ['wss://signaling.yjs.dev'];

export const COLLAB_COLORS = [
  '#7FB2F0',
  '#F0A57F',
  '#8ED9A8',
  '#D79AF0',
  '#F0D27F',
  '#7FE0E0',
] as const;

const LOCAL_ORIGIN = { source: 'deck-collab-local' };
const EMIT_DEBOUNCE_MS = 120;

function hashString(value: string): string {
  let hash = 5381;
  for (let position = 0; position < value.length; position += 1) {
    hash = ((hash << 5) + hash + value.charCodeAt(position)) | 0;
  }
  return (hash >>> 0).toString(36);
}

function pickColor(seed: number): string {
  const index = Math.abs(Math.trunc(seed)) % COLLAB_COLORS.length;
  return COLLAB_COLORS[index];
}

type NormalizedItem = { id: string; json: string };

function normalizeItems(items: PaperCurlItem[]): NormalizedItem[] {
  const seen = new Map<string, number>();
  const result: NormalizedItem[] = [];
  for (const item of items) {
    const src = typeof item.src === 'string' ? item.src : '';
    const base = item.id && item.id.length > 0 ? item.id : `slide-${hashString(src)}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    const id = count === 0 ? base : `${base}-${count}`;
    result.push({ id, json: JSON.stringify(item) });
  }
  return result;
}

function sameOrder(current: string[], next: string[]): boolean {
  if (current.length !== next.length) return false;
  for (let position = 0; position < current.length; position += 1) {
    if (current[position] !== next[position]) return false;
  }
  return true;
}

function parseSlide(raw: string): PaperCurlItem | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const src = (parsed as { src?: unknown }).src;
    if (typeof src !== 'string' || src.length === 0) return null;
    return parsed as PaperCurlItem;
  } catch {
    return null;
  }
}

export function collabUrl(room: string): string {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('collab', room);
  return url.toString();
}

export function collabRoomFromSearch(search: string): string {
  const room = new URLSearchParams(search).get('collab');
  return room ? room.trim() : '';
}

export function startCollab(options: CollabOptions): CollabHandle {
  const doc = new Y.Doc();
  const slides = doc.getMap<string>('slides');
  const order = doc.getArray<string>('order');

  let provider: WebrtcProvider;
  try {
    provider = new WebrtcProvider(options.room, doc, {
      signaling: [...COLLAB_SIGNALING],
    });
  } catch {
    doc.destroy();
    options.onStatus('error');
    throw new Error('Não foi possível iniciar a colaboração.');
  }

  let disposed = false;
  let emitTimer: number | null = null;
  let lastSignature = '';

  const signatureOf = (ids: string[]): string =>
    ids.map((id) => `${id}\u0000${slides.get(id) ?? ''}`).join('\u0001');

  const currentSignature = (): string => signatureOf(order.toArray());

  const readRemote = (): PaperCurlItem[] => {
    const items: PaperCurlItem[] = [];
    for (const id of order.toArray()) {
      const raw = slides.get(id);
      if (typeof raw !== 'string') continue;
      const item = parseSlide(raw);
      if (item) items.push(item);
    }
    return items;
  };

  const emitRemote = (): void => {
    if (disposed) return;
    const signature = currentSignature();
    if (signature === lastSignature) return;
    lastSignature = signature;
    options.onItems(readRemote());
  };

  const scheduleEmit = (): void => {
    if (disposed) return;
    if (emitTimer !== null) window.clearTimeout(emitTimer);
    emitTimer = window.setTimeout(() => {
      emitTimer = null;
      emitRemote();
    }, EMIT_DEBOUNCE_MS);
  };

  const onSlidesChange = (_event: Y.YMapEvent<string>, transaction: Y.Transaction): void => {
    if (transaction.origin === LOCAL_ORIGIN) return;
    scheduleEmit();
  };

  const onOrderChange = (_event: Y.YArrayEvent<string>, transaction: Y.Transaction): void => {
    if (transaction.origin === LOCAL_ORIGIN) return;
    scheduleEmit();
  };

  slides.observe(onSlidesChange);
  order.observe(onOrderChange);

  const applyLocal = (items: PaperCurlItem[]): void => {
    if (disposed) return;
    const normalized = normalizeItems(items);
    const ids = normalized.map((entry) => entry.id);
    doc.transact(() => {
      const keep = new Set(ids);
      for (const key of Array.from(slides.keys())) {
        if (!keep.has(key)) slides.delete(key);
      }
      for (const entry of normalized) {
        if (slides.get(entry.id) !== entry.json) slides.set(entry.id, entry.json);
      }
      const current = order.toArray();
      if (sameOrder(current, ids)) return;
      let prefix = 0;
      while (prefix < current.length && prefix < ids.length && current[prefix] === ids[prefix]) {
        prefix += 1;
      }
      let suffix = 0;
      while (
        suffix < current.length - prefix &&
        suffix < ids.length - prefix &&
        current[current.length - 1 - suffix] === ids[ids.length - 1 - suffix]
      ) {
        suffix += 1;
      }
      const middle = current.length - prefix - suffix;
      if (middle > 0) order.delete(prefix, middle);
      const inserted = ids.slice(prefix, ids.length - suffix);
      if (inserted.length > 0) order.insert(prefix, inserted);
    }, LOCAL_ORIGIN);
    lastSignature = currentSignature();
  };

  const awareness = provider.awareness;
  const name = options.name.trim() || 'Convidado';
  const color = pickColor(doc.clientID);
  awareness.setLocalStateField('user', { name, color });

  const reportPeers = (): void => {
    if (disposed) return;
    const peers: CollabPeer[] = [];
    awareness.getStates().forEach((state, clientId) => {
      if (clientId === doc.clientID) return;
      const user = (state as { user?: { name?: unknown; color?: unknown } } | undefined)?.user;
      peers.push({
        id: String(clientId),
        name: typeof user?.name === 'string' && user.name ? user.name : 'Convidado',
        color: typeof user?.color === 'string' && user.color ? user.color : COLLAB_COLORS[0],
      });
    });
    options.onPeers(peers);
  };

  awareness.on('change', reportPeers);

  const onStatus = ({ connected }: { connected: boolean }): void => {
    if (disposed) return;
    options.onStatus(connected ? 'connected' : 'connecting');
  };

  const onSynced = ({ synced }: { synced: boolean }): void => {
    if (disposed) return;
    if (synced) options.onStatus('connected');
  };

  const onPeersEvent = (event: { added: string[]; removed: string[] }): void => {
    if (disposed) return;
    if (event.added.length > 0) options.onStatus('connected');
  };

  provider.on('status', onStatus);
  provider.on('synced', onSynced);
  provider.on('peers', onPeersEvent);

  options.onStatus('connecting');
  applyLocal(options.initialItems);
  reportPeers();

  const destroy = (): void => {
    if (disposed) return;
    disposed = true;
    if (emitTimer !== null) {
      window.clearTimeout(emitTimer);
      emitTimer = null;
    }
    slides.unobserve(onSlidesChange);
    order.unobserve(onOrderChange);
    awareness.off('change', reportPeers);
    provider.off('status', onStatus);
    provider.off('synced', onSynced);
    provider.off('peers', onPeersEvent);
    provider.disconnect();
    const disposable = provider as unknown as { destroy?: () => void };
    if (typeof disposable.destroy === 'function') disposable.destroy();
    awareness.destroy();
    doc.destroy();
    options.onStatus('off');
  };

  return { applyLocal, destroy, room: options.room };
}
