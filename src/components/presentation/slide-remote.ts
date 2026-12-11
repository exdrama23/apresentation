

export type RemoteCommand =
  | 'next'
  | 'prev'
  | 'first'
  | 'last'
  | 'auto-on'
  | 'auto-off'
  | 'fullscreen'
  | 'close'
  | 'video'
  | 'canvas-open'
  | 'canvas-close'
  | 'canvas-request';

export type RemoteCommandEnvelope = RemoteCommand | { cmd: RemoteCommand; from?: string };

export type RemoteCapabilities = {
  nav: boolean;
  laser: boolean;
  draw: boolean;
  teleprompter: boolean;
  text: boolean;
  file: boolean;
  video: boolean;
  canvas: boolean;
  auto: boolean;
  fullscreen: boolean;
  close: boolean;
};

export const DEFAULT_REMOTE_CAPABILITIES: RemoteCapabilities = {
  nav: true,
  laser: true,
  draw: true,
  teleprompter: true,
  text: true,
  file: true,
  video: true,
  canvas: true,
  auto: true,
  fullscreen: true,
  close: true,
};

export function normalizeRemoteCapabilities(raw: unknown): RemoteCapabilities {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Partial<RemoteCapabilities>;
  const next = { ...DEFAULT_REMOTE_CAPABILITIES };
  for (const key of Object.keys(next) as Array<keyof RemoteCapabilities>) {
    if (typeof input[key] === 'boolean') next[key] = input[key] as boolean;
  }
  return next;
}

export type RemoteSnapshot = {
  index: number;
  total: number;
  auto: boolean;
  video: boolean;
  videoOpen: boolean;
  canvas: boolean;
  canvasOpen: boolean;
  title: string | null;
  notes: string | null;
  nextThumb: string | null;
  caps: RemoteCapabilities;
};

export type RemoteLaser = { x: number; y: number; on: boolean; from?: string };

export type RemoteText = { text: string; from?: string };

export type RemoteFilePayload = { name: string; type: string; data: string; from?: string };

export type RemoteStroke = {
  points: Array<[number, number]>;
  color: string;
  width: number;
  clear?: boolean;
  from?: string;
};

export type RemoteCanvasDiagram = { svg: string; title?: string } | { src: string; title?: string };

export type RemoteCanvasPayload = {
  title: string | null;
  diagrams: RemoteCanvasDiagram[];
};


export type RemoteView = {
  scale: number;
  positionX: number;
  positionY: number;
};

export type RemoteStatus = 'connecting' | 'waiting' | 'connected' | 'error';


export type RemoteNetwork = 'local' | 'relay';


export const APP_ID = 'microfrontend-docs-slides';


export const DEFAULT_RELAY_BROKER = 'wss://broker.hivemq.com:8884/mqtt';

const RELAY_BROKER_KEY = 'slides-relay-broker';

const RELAY_BROKER_PROTOCOLS = ['ws:', 'wss:', 'http:', 'https:'];

function normalizeRelayBroker(raw: string | null | undefined): string | null {
  const value = (raw ?? '').trim();
  if (!value) return null;
  try {
    const parsed = new URL(value);
    if (!RELAY_BROKER_PROTOCOLS.includes(parsed.protocol)) return null;
    return value;
  } catch {
    return null;
  }
}

function readStoredRelayBroker(): string | null {
  try {
    return normalizeRelayBroker(window.localStorage.getItem(RELAY_BROKER_KEY));
  } catch {
    return null;
  }
}

export function getRelayBrokerUrl(): string {
  const stored = readStoredRelayBroker();
  if (stored) return stored;
  const fromEnv = normalizeRelayBroker(import.meta.env.VITE_RELAY_MQTT_URL as string | undefined);
  return fromEnv ?? DEFAULT_RELAY_BROKER;
}

export function setRelayBrokerUrl(url: string | null): boolean {
  try {
    if (url === null || url.trim() === '') {
      window.localStorage.removeItem(RELAY_BROKER_KEY);
      return true;
    }
    const normalized = normalizeRelayBroker(url);
    if (!normalized) return false;
    window.localStorage.setItem(RELAY_BROKER_KEY, normalized);
    return true;
  } catch {
    return false;
  }
}

export function isRelayBrokerCustom(): boolean {
  return getRelayBrokerUrl() !== DEFAULT_RELAY_BROKER;
}

export function applyRelayBrokerFromUrl(search: string): void {
  const broker = new URLSearchParams(search).get('broker');
  if (broker) setRelayBrokerUrl(broker);
}

export const RELAY_ROOT = 'aiox-slides-v1';

type RelayEnvelope =
  | { t: 'cmd'; d: RemoteCommand; from?: string }
  | { t: 'state'; d: RemoteSnapshot; from?: string }
  | { t: 'canvas'; d: RemoteCanvasPayload; from?: string }
  | { t: 'view'; d: RemoteView; from?: string }
  | { t: 'laser'; d: RemoteLaser; from?: string }
  | { t: 'text'; d: RemoteText; from?: string }
  | { t: 'file'; d: RemoteFilePayload; from?: string }
  | { t: 'stroke'; d: RemoteStroke; from?: string }
  | { t: 'err'; d: { message: string }; from?: string }
  | { t: 'hello'; d?: undefined; from?: string }
  | { t: 'hi'; d?: undefined; from?: string };

export const RELAY_MAX_CHARS = 900_000;
const RELAY_FILE_MAX_CHARS = 600_000;

export const REMOTE_FILE_MAX_BYTES = 8 * 1024 * 1024;

const P2P_FILE_MAX_CHARS = Math.ceil((REMOTE_FILE_MAX_BYTES * 4) / 3);

export function remoteFileLimit(network: RemoteNetwork): number {
  return network === 'relay' ? RELAY_FILE_MAX_CHARS : REMOTE_FILE_MAX_BYTES;
}

export function base64Bytes(base64: string): number {
  const clean = base64.replace(/=+$/, '');
  return Math.floor((clean.length * 3) / 4);
}

function sanitizePoint(raw: unknown): [number, number] | null {
  if (!Array.isArray(raw) || raw.length < 2) return null;
  const x = Number(raw[0]);
  const y = Number(raw[1]);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return [clamp01(x), clamp01(y)];
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function sanitizeStroke(payload: unknown): RemoteStroke | null {
  if (!payload || typeof payload !== 'object') return null;
  const raw = payload as Partial<RemoteStroke>;
  if (raw.clear === true) {
    return { points: [], color: '#ff3b30', width: 0.01, clear: true };
  }
  if (!Array.isArray(raw.points)) return null;
  const points: Array<[number, number]> = [];
  for (const point of raw.points) {
    const clean = sanitizePoint(point);
    if (clean) points.push(clean);
  }
  if (points.length < 1) return null;
  const color = typeof raw.color === 'string' ? raw.color.slice(0, 32) : '#ff3b30';
  const widthRaw = Number(raw.width);
  const width = Number.isFinite(widthRaw) ? Math.min(0.1, Math.max(0.001, widthRaw)) : 0.01;
  return { points, color, width };
}



export const randomId = (): string => Math.random().toString(36).slice(2, 10);


export async function relaySession(code: string): Promise<{ key: CryptoKey; channel: string }> {
  const digest = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${APP_ID}:${code}`)),
  );
  const channel = Array.from(digest.subarray(0, 16), (byte) => byte.toString(16).padStart(2, '0')).join('');
  const key = await crypto.subtle.importKey('raw', digest, 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { key, channel };
}

export async function seal(key: CryptoKey, envelope: RelayEnvelope | AudienceEnvelope): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new TextEncoder().encode(JSON.stringify(envelope));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data));
  const out = new Uint8Array(iv.length + cipher.length);
  out.set(iv, 0);
  out.set(cipher, iv.length);
  return out;
}

export async function unseal(key: CryptoKey, bytes: Uint8Array): Promise<RelayEnvelope | AudienceEnvelope | null> {
  try {
    const iv = bytes.slice(0, 12);
    const body = bytes.slice(12);
    const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, body);
    return JSON.parse(new TextDecoder().decode(data)) as RelayEnvelope;
  } catch {
    return null;
  }
}


export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function fromBase64(text: string): Uint8Array {
  const binary = atob(text);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}


const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function createRoomCode(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => ALPHABET[byte % ALPHABET.length]).join('');
}


export function remoteUrl(code: string, network: RemoteNetwork = 'local'): string {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('remote', code);
  if (network === 'relay') {
    url.searchParams.set('net', 'relay');
    const broker = getRelayBrokerUrl();
    if (broker !== DEFAULT_RELAY_BROKER) url.searchParams.set('broker', broker);
  }
  return url.toString();
}


export function networkFromUrl(search: string): RemoteNetwork {
  return new URLSearchParams(search).get('net') === 'relay' ? 'relay' : 'local';
}


export function audienceUrl(code: string, network: RemoteNetwork = 'local'): string {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('audience', code);
  if (network === 'relay') {
    url.searchParams.set('net', 'relay');
    const broker = getRelayBrokerUrl();
    if (broker !== DEFAULT_RELAY_BROKER) url.searchParams.set('broker', broker);
  }
  return url.toString();
}


export function isLocalHost(): boolean {
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1';
}

export type HostHandle = {
  
  ready: Promise<void>;
  update: (snapshot: RemoteSnapshot) => void;
  
  sendCanvas: (payload: RemoteCanvasPayload) => void;
  sendView: (view: RemoteView) => void;
  leave: () => void;
};


export async function startHost(
  code: string,
  onCommand: (command: RemoteCommand) => void,
  onPeers: (count: number) => void,
  onCanvasRequest: () => void,
  onView: (view: RemoteView) => void,
  onLaser: (laser: RemoteLaser) => void = () => undefined,
  onText: (payload: RemoteText) => void = () => undefined,
  network: RemoteNetwork = 'local',
  onFile: (payload: RemoteFilePayload) => void = () => undefined,
  onStroke: (stroke: RemoteStroke) => void = () => undefined,
): Promise<HostHandle> {
  if (network === 'relay') {
    return startHostRelay(code, onCommand, onPeers, onCanvasRequest, onView, onLaser, onText, onFile, onStroke);
  }
  const { joinRoom } = await import('trystero');
  const room = joinRoom({ appId: APP_ID }, `slides-${code}`);
  const command = room.makeAction<RemoteCommandEnvelope>('cmd');
  const state = room.makeAction<RemoteSnapshot>('state');
  const canvas = room.makeAction<RemoteCanvasPayload>('canvas');
  const view = room.makeAction<RemoteView>('view');
  const laser = room.makeAction<RemoteLaser>('laser');
  const text = room.makeAction<RemoteText>('text');
  const file = room.makeAction<RemoteFilePayload>('file');
  const stroke = room.makeAction<RemoteStroke>('stroke');
  const err = room.makeAction<{ message: string }>('err');

  let snapshot: RemoteSnapshot | null = null;
  let peers = 0;

  command.onMessage((payload) => {
    const next = typeof payload === 'string' ? payload : payload && typeof payload === 'object' ? payload.cmd : null;
    if (typeof next !== 'string') return;
    if (next === 'canvas-request') {
      onCanvasRequest();
      return;
    }
    onCommand(next as RemoteCommand);
  });

  view.onMessage((payload) => {
    if (payload && typeof payload === 'object') onView(payload as RemoteView);
  });

  laser.onMessage((payload) => {
    if (!payload || typeof payload !== 'object') return;
    const next = payload as RemoteLaser;
    if (!Number.isFinite(next.x) || !Number.isFinite(next.y)) return;
    onLaser({ x: next.x, y: next.y, on: !!next.on, from: next.from });
  });

  text.onMessage((payload) => {
    if (!payload || typeof payload !== 'object') return;
    const next = payload as RemoteText;
    if (typeof next.text !== 'string') return;
    onText({ text: next.text });
  });

  file.onMessage((payload) => {
    if (!payload || typeof payload !== 'object') return;
    const next = payload as RemoteFilePayload;
    if (typeof next.name !== 'string' || typeof next.data !== 'string') return;
    if (next.data.length > P2P_FILE_MAX_CHARS) {
      void err.send({ message: 'Arquivo grande demais (limite de 8 MB).' }).catch(() => undefined);
      return;
    }
    onFile({ name: next.name, type: typeof next.type === 'string' ? next.type : '', data: next.data });
  });

  stroke.onMessage((payload) => {
    const next = sanitizeStroke(payload);
    if (next) onStroke(next);
  });

  room.onPeerJoin(() => {
    peers += 1;
    onPeers(peers);
    
    if (snapshot) void state.send(snapshot).catch(() => undefined);
  });
  room.onPeerLeave(() => {
    peers = Math.max(0, peers - 1);
    onPeers(peers);
  });

  const ready = room.ready.then(
    () => undefined,
    () => undefined,
  );

  return {
    ready,
    update(next) {
      snapshot = next;
      if (peers > 0) void state.send(next).catch(() => undefined);
    },
    sendCanvas(payload) {
      if (peers > 0) void canvas.send(payload).catch(() => undefined);
    },
    sendView(next) {
      if (peers > 0) void view.send(next).catch(() => undefined);
    },
    leave() {
      void room.leave().catch(() => undefined);
    },
  };
}

export type ControllerHandle = {
  send: (command: RemoteCommand) => void;
  requestCanvas: () => void;
  sendView: (view: RemoteView) => void;
  sendLaser: (laser: RemoteLaser) => void;
  sendText: (text: string) => void;
  sendFile: (payload: RemoteFilePayload) => void;
  sendStroke: (stroke: RemoteStroke) => void;
  leave: () => void;
};


export async function startController(
  code: string,
  onSnapshot: (snapshot: RemoteSnapshot) => void,
  onStatus: (status: RemoteStatus) => void,
  onCanvas: (payload: RemoteCanvasPayload) => void,
  network: RemoteNetwork = 'local',
  onError: (message: string) => void = () => undefined,
  onView: (view: RemoteView) => void = () => undefined,
): Promise<ControllerHandle> {
  onStatus('connecting');
  if (network === 'relay') {
    return startControllerRelay(code, onSnapshot, onStatus, onCanvas, onError, onView);
  }
  const { joinRoom } = await import('trystero');
  const room = joinRoom({ appId: APP_ID }, `slides-${code}`);
  const pid = randomId();
  const command = room.makeAction<RemoteCommandEnvelope>('cmd');
  const state = room.makeAction<RemoteSnapshot>('state');
  const canvas = room.makeAction<RemoteCanvasPayload>('canvas');
  const view = room.makeAction<RemoteView>('view');
  const laser = room.makeAction<RemoteLaser>('laser');
  const text = room.makeAction<RemoteText>('text');
  const file = room.makeAction<RemoteFilePayload>('file');
  const stroke = room.makeAction<RemoteStroke>('stroke');
  const err = room.makeAction<{ message: string }>('err');

  let peers = 0;
  let lastLaser = 0;

  state.onMessage((payload) => {
    if (payload && typeof payload === 'object') onSnapshot(payload as RemoteSnapshot);
  });
  canvas.onMessage((payload) => {
    if (payload && typeof payload === 'object') onCanvas(payload as RemoteCanvasPayload);
  });
  view.onMessage((payload) => {
    if (payload && typeof payload === 'object') onView(payload as RemoteView);
  });
  err.onMessage((payload) => {
    if (!payload || typeof payload !== 'object') return;
    const message = (payload as { message?: unknown }).message;
    if (typeof message === 'string') onError(message);
  });

  room.onPeerJoin(() => {
    peers += 1;
    onStatus('connected');
  });
  room.onPeerLeave(() => {
    peers = Math.max(0, peers - 1);
    onStatus(peers > 0 ? 'connected' : 'waiting');
  });
  room.onError(() => onStatus('error'));

  try {
    await room.ready;
    if (peers === 0) onStatus('waiting');
  } catch {
    onStatus('error');
  }

  return {
    send(next) {
      void command.send({ cmd: next, from: pid }).catch(() => undefined);
    },
    requestCanvas() {
      void command.send({ cmd: 'canvas-request', from: pid }).catch(() => undefined);
    },
    sendView(next) {
      void view.send(next).catch(() => undefined);
    },
    sendLaser(next) {
      const now = Date.now();
      if (next.on && now - lastLaser < 50) return;
      lastLaser = now;
      void laser.send({ ...next, from: pid }).catch(() => undefined);
    },
    sendText(value) {
      void text.send({ text: value, from: pid }).catch(() => undefined);
    },
    sendFile(payload) {
      if (payload.data.length > P2P_FILE_MAX_CHARS) {
        onError('Arquivo grande demais (limite de 8 MB).');
        return;
      }
      void file.send({ ...payload, from: pid }).catch(() => onError('Não foi possível enviar o arquivo.'));
    },
    sendStroke(next) {
      const clean = sanitizeStroke(next);
      if (!clean) return;
      void stroke.send({ ...clean, from: pid }).catch(() => undefined);
    },
    leave() {
      void room.leave().catch(() => undefined);
    },
  };
}




async function startHostRelay(
  code: string,
  onCommand: (command: RemoteCommand) => void,
  onPeers: (count: number) => void,
  onCanvasRequest: () => void,
  onView: (view: RemoteView) => void,
  onLaser: (laser: RemoteLaser) => void,
  onText: (payload: RemoteText) => void,
  onFile: (payload: RemoteFilePayload) => void,
  onStroke: (stroke: RemoteStroke) => void,
): Promise<HostHandle> {
  const { connect } = await import('mqtt');
  const { key, channel } = await relaySession(code);
  const txTopic = `${RELAY_ROOT}/${channel}/desk`;
  const rxTopic = `${RELAY_ROOT}/${channel}/phone`;
  const client = connect(getRelayBrokerUrl(), {
    clientId: `aiox-host-${randomId()}`,
    clean: true,
    keepalive: 30,
    reconnectPeriod: 2500,
    connectTimeout: 10000,
  });

  let snapshot: RemoteSnapshot | null = null;
  let peers = 0;
  const peerSeen = new Map<string, number>();

  const touchPeer = (from: string | undefined): void => {
    const pid = typeof from === 'string' && from ? from : 'anon';
    peerSeen.set(pid, Date.now());
    if (peerSeen.size !== peers) {
      peers = peerSeen.size;
      onPeers(peers);
    }
  };

  const publish = (envelope: RelayEnvelope, notifyOverflow = true): void => {
    if (!client.connected) return;
    void seal(key, envelope)
      .then((bytes) => {
        const text = toBase64(bytes);
        if (text.length > RELAY_MAX_CHARS) {
          if (notifyOverflow && envelope.t !== 'err') {
            publish({ t: 'err', d: { message: 'Arquivo grande demais para o relay (limite de ~600 KB).' } }, false);
          }
          return;
        }
        client.publish(txTopic, text, { qos: 0 });
      })
      .catch(() => undefined);
  };

  client.on('connect', () => {
    client.subscribe(rxTopic, { qos: 0 }, () => undefined);
  });

  client.on('message', (_topic, payload) => {
    const text = payload.toString();
    if (!text) return;
    void unseal(key, fromBase64(text))
      .then((envelope) => {
        if (!envelope) return;
        touchPeer(envelope.from);
        if (envelope.t === 'hello') {
          publish({ t: 'hi' });
          if (snapshot) publish({ t: 'state', d: snapshot });
          return;
        }
        if (envelope.t === 'view') {
          onView(envelope.d);
          return;
        }
        if (envelope.t === 'laser') {
          onLaser({ ...envelope.d, from: envelope.from ?? envelope.d.from });
          return;
        }
        if (envelope.t === 'text') {
          onText(envelope.d);
          return;
        }
        if (envelope.t === 'file') {
          if (envelope.d.data.length > RELAY_FILE_MAX_CHARS) {
            publish({ t: 'err', d: { message: 'Arquivo grande demais para o relay (limite de ~600 KB).' } }, false);
            return;
          }
          onFile(envelope.d);
          return;
        }
        if (envelope.t === 'stroke') {
          const clean = sanitizeStroke(envelope.d);
          if (clean) onStroke(clean);
          return;
        }
        if (envelope.t === 'cmd') {
          if (envelope.d === 'canvas-request') onCanvasRequest();
          else onCommand(envelope.d);
        }
      })
      .catch(() => undefined);
  });

  const presence = window.setInterval(() => {
    const now = Date.now();
    let changed = false;
    for (const [pid, seen] of peerSeen) {
      if (now - seen > 9000) {
        peerSeen.delete(pid);
        changed = true;
      }
    }
    if (changed) {
      peers = peerSeen.size;
      onPeers(peers);
    }
  }, 3000);

  client.on('offline', () => {
    if (peers > 0 || peerSeen.size > 0) {
      peerSeen.clear();
      peers = 0;
      onPeers(0);
    }
  });
  client.on('error', () => undefined);

  const ready = new Promise<void>((resolve) => {
    if (client.connected) {
      resolve();
      return;
    }
    const timer = window.setTimeout(resolve, 12000);
    client.once('connect', () => {
      window.clearTimeout(timer);
      resolve();
    });
  });

  return {
    ready,
    update(next) {
      snapshot = next;
      if (peers > 0) publish({ t: 'state', d: next });
    },
    sendCanvas(payload) {
      publish({ t: 'canvas', d: payload });
    },
    sendView(next) {
      publish({ t: 'view', d: next });
    },
    leave() {
      window.clearInterval(presence);
      client.end(true);
    },
  };
}

async function startControllerRelay(
  code: string,
  onSnapshot: (snapshot: RemoteSnapshot) => void,
  onStatus: (status: RemoteStatus) => void,
  onCanvas: (payload: RemoteCanvasPayload) => void,
  onError: (message: string) => void,
  onView: (view: RemoteView) => void,
): Promise<ControllerHandle> {
  const { connect } = await import('mqtt');
  const { key, channel } = await relaySession(code);
  const txTopic = `${RELAY_ROOT}/${channel}/phone`;
  const rxTopic = `${RELAY_ROOT}/${channel}/desk`;
  const client = connect(getRelayBrokerUrl(), {
    clientId: `aiox-phone-${randomId()}`,
    clean: true,
    keepalive: 30,
    reconnectPeriod: 2500,
    connectTimeout: 10000,
  });

  let connected = false;
  let lastView = 0;
  let lastLaser = 0;
  let heartbeat = 0;
  const pid = randomId();

  const publish = (envelope: RelayEnvelope): void => {
    if (!client.connected) return;
    const stamped = { ...envelope, from: pid } as RelayEnvelope;
    void seal(key, stamped)
      .then((bytes) => {
        const text = toBase64(bytes);
        if (text.length > RELAY_MAX_CHARS) return;
        client.publish(txTopic, text, { qos: 0 });
      })
      .catch(() => undefined);
  };
  const sayHello = (): void => publish({ t: 'hello' });

  client.on('connect', () => {
    client.subscribe(rxTopic, { qos: 0 }, () => undefined);
    sayHello();
    window.clearInterval(heartbeat);
    
    heartbeat = window.setInterval(sayHello, 3000);
    if (!connected) onStatus('waiting');
  });

  client.on('message', (_topic, payload) => {
    const text = payload.toString();
    if (!text) return;
    void unseal(key, fromBase64(text))
      .then((envelope) => {
        if (!envelope) return;
        if (!connected) {
          connected = true;
          onStatus('connected');
        }
        if (envelope.t === 'state') onSnapshot(envelope.d);
        else if (envelope.t === 'canvas') onCanvas(envelope.d);
        else if (envelope.t === 'view') onView(envelope.d);
        else if (envelope.t === 'err') onError(envelope.d.message);
      })
      .catch(() => undefined);
  });

  const drop = (): void => {
    if (connected) {
      connected = false;
      onStatus('connecting');
    }
  };
  client.on('offline', drop);
  client.on('close', drop);
  client.on('error', () => {
    if (!connected) onStatus('error');
  });

  return {
    send(next) {
      publish({ t: 'cmd', d: next });
    },
    requestCanvas() {
      publish({ t: 'cmd', d: 'canvas-request' });
    },
    sendView(view) {
      const now = Date.now();
      
      if (now - lastView < 110) return;
      lastView = now;
      publish({ t: 'view', d: view });
    },
    sendLaser(laser) {
      const now = Date.now();
      if (laser.on && now - lastLaser < 50) return;
      lastLaser = now;
      publish({ t: 'laser', d: laser });
    },
    sendText(value) {
      publish({ t: 'text', d: { text: value } });
    },
    sendFile(payload) {
      if (payload.data.length > RELAY_FILE_MAX_CHARS) {
        onError('Arquivo grande demais para o relay (limite de ~600 KB).');
        return;
      }
      publish({ t: 'file', d: payload });
    },
    sendStroke(next) {
      const clean = sanitizeStroke(next);
      if (!clean) return;
      publish({ t: 'stroke', d: clean });
    },
    leave() {
      window.clearInterval(heartbeat);
      client.end(true);
    },
  };
}

export type AudiencePoll = { id: string; question: string; options: string[]; open: boolean };

export type AudienceState = {
  polls: AudiencePoll[];
  votes: Record<string, number[]>;
  questions: Array<{ id: string; text: string; at: number; name?: string }>;
  participants: number;
};

export type AudienceVote = { pollId: string; choice: number; from: string };

export type AudienceQuestion = { text: string; from: string; name?: string };

export type AudienceStatus = 'connecting' | 'waiting' | 'connected' | 'error';

export type AudienceEnvelope =
  | { t: 'astate'; d: AudienceState; from?: string }
  | { t: 'avote'; d: AudienceVote; from?: string }
  | { t: 'aquestion'; d: AudienceQuestion; from?: string }
  | { t: 'ahello'; d?: undefined; from?: string }
  | { t: 'ahi'; d?: undefined; from?: string };

export const AUDIENCE_MAX_QUESTION = 500;

export const AUDIENCE_MAX_QUESTIONS = 200;

export const AUDIENCE_MAX_POLLS = 20;

export const AUDIENCE_MAX_OPTIONS = 12;

export function audienceRoomId(code: string): string {
  return `slides-${code}-aud`;
}

export type AudienceHostHandle = {
  ready: Promise<void>;
  close: () => void;
  publishState: (state: AudienceState) => void;
  updatePolls: (polls: AudiencePoll[]) => void;
};

export type AudienceHandle = {
  ready: Promise<void>;
  vote: (pollId: string, choice: number) => void;
  ask: (text: string, name?: string) => void;
  leave: () => void;
};

type AudienceStore = {
  polls: AudiencePoll[];
  votes: Map<string, number>;
  questions: Array<{ id: string; text: string; at: number }>;
  seen: Map<string, number>;
};

function newAudienceStore(): AudienceStore {
  return { polls: [], votes: new Map(), questions: [], seen: new Map() };
}

function voteKey(pollId: string, from: string): string {
  return `${pollId}::${from}`;
}

function pollIdFromVoteKey(key: string): string {
  const at = key.indexOf('::');
  return at >= 0 ? key.slice(0, at) : key;
}

function sanitizeAudiencePoll(raw: unknown): AudiencePoll | null {
  if (!raw || typeof raw !== 'object') return null;
  const poll = raw as Partial<AudiencePoll>;
  if (typeof poll.question !== 'string' || !Array.isArray(poll.options)) return null;
  const options = poll.options
    .filter((option) => typeof option === 'string' && option.trim().length > 0)
    .slice(0, AUDIENCE_MAX_OPTIONS)
    .map((option) => option.trim().slice(0, 120));
  if (options.length < 2) return null;
  return {
    id: typeof poll.id === 'string' && poll.id ? poll.id : `poll-${Date.now().toString(36)}-${randomId()}`,
    question: poll.question.slice(0, 300),
    options,
    open: !!poll.open,
  };
}

function audienceSnapshot(store: AudienceStore): AudienceState {
  const votes: Record<string, number[]> = {};
  for (const poll of store.polls) {
    const counts = new Array<number>(poll.options.length).fill(0);
    const prefix = `${poll.id}::`;
    for (const [key, choice] of store.votes) {
      if (!key.startsWith(prefix)) continue;
      if (Number.isInteger(choice) && choice >= 0 && choice < counts.length) counts[choice] += 1;
    }
    votes[poll.id] = counts;
  }
  return {
    polls: store.polls.map((poll) => ({ ...poll, options: [...poll.options] })),
    votes,
    questions: store.questions.map((item) => ({ ...item })),
    participants: store.seen.size,
  };
}

function audienceApplyVote(store: AudienceStore, from: string, pollId: string, choice: number): boolean {
  const poll = store.polls.find((item) => item.id === pollId);
  if (!poll || !poll.open) return false;
  if (!Number.isInteger(choice) || choice < 0 || choice >= poll.options.length) return false;
  store.votes.set(voteKey(poll.id, from), choice);
  return true;
}

function audienceApplyQuestion(store: AudienceStore, from: string, text: string, name?: string): boolean {
  if (typeof text !== 'string') return false;
  const clean = text.replace(/\s+/g, ' ').trim().slice(0, AUDIENCE_MAX_QUESTION);
  if (!clean) return false;
  const cleanName =
    typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, 60) : '';
  const now = Date.now();
  store.seen.set(from, now);
  if (store.questions.length >= AUDIENCE_MAX_QUESTIONS) store.questions.shift();
  store.questions.push({
    id: `q-${now.toString(36)}-${randomId()}`,
    text: clean,
    at: now,
    ...(cleanName ? { name: cleanName } : {}),
  });
  return true;
}

function audienceSetPolls(store: AudienceStore, polls: AudiencePoll[]): void {
  const sanitized = (Array.isArray(polls) ? polls : [])
    .map(sanitizeAudiencePoll)
    .filter((poll): poll is AudiencePoll => !!poll)
    .slice(0, AUDIENCE_MAX_POLLS);
  const keep = new Set(sanitized.map((poll) => poll.id));
  for (const key of [...store.votes.keys()]) {
    if (!keep.has(pollIdFromVoteKey(key))) store.votes.delete(key);
  }
  store.polls = sanitized;
}

function audienceAdoptState(store: AudienceStore, next: AudienceState): void {
  audienceSetPolls(store, Array.isArray(next.polls) ? next.polls : []);
  if (Array.isArray(next.questions)) {
    store.questions = next.questions
      .filter((item) => item && typeof item.text === 'string')
      .slice(-AUDIENCE_MAX_QUESTIONS)
      .map((item, position) => ({
        id: typeof item.id === 'string' && item.id ? item.id : `q-adopt-${position}-${randomId()}`,
        text: item.text.trim().slice(0, AUDIENCE_MAX_QUESTION),
        at: Number.isFinite(item.at) ? item.at : Date.now(),
        ...(typeof item.name === 'string' && item.name.trim()
          ? { name: item.name.trim().slice(0, 60) }
          : {}),
      }));
  }
}

function audienceTouch(store: AudienceStore, from: string): void {
  store.seen.set(from || 'anon', Date.now());
}

export async function startAudienceHost(options: {
  code: string;
  network: RemoteNetwork;
  onState: (state: AudienceState) => void;
}): Promise<AudienceHostHandle> {
  const store = newAudienceStore();
  const emit = (): void => options.onState(audienceSnapshot(store));
  const handle =
    options.network === 'relay'
      ? await startAudienceHostRelay(options.code, store, emit)
      : await startAudienceHostLocal(options.code, store, emit);
  emit();
  return handle;
}

async function startAudienceHostLocal(
  code: string,
  store: AudienceStore,
  emit: () => void,
): Promise<AudienceHostHandle> {
  const { joinRoom } = await import('trystero');
  const room = joinRoom({ appId: APP_ID }, audienceRoomId(code));
  const state = room.makeAction<AudienceState>('astate');
  const vote = room.makeAction<AudienceVote>('avote');
  const question = room.makeAction<AudienceQuestion>('aquestion');
  const hello = room.makeAction<{ a: number }>('ahello');

  const broadcast = (): void => {
    void state.send(audienceSnapshot(store)).catch(() => undefined);
  };

  vote.onMessage((payload, context) => {
    if (!payload || typeof payload !== 'object') return;
    const peerId = context?.peerId;
    const from = typeof payload.from === 'string' && payload.from ? payload.from : peerId || 'anon';
    audienceTouch(store, from);
    if (!audienceApplyVote(store, from, String(payload.pollId ?? ''), Number(payload.choice))) return;
    emit();
    broadcast();
  });

  question.onMessage((payload, context) => {
    if (!payload || typeof payload !== 'object') return;
    const peerId = context?.peerId;
    const from = typeof payload.from === 'string' && payload.from ? payload.from : peerId || 'anon';
    if (!audienceApplyQuestion(store, from, String(payload.text ?? ''), String(payload.name ?? ''))) return;
    emit();
    broadcast();
  });

  hello.onMessage((_payload, context) => {
    audienceTouch(store, context?.peerId || 'anon');
    emit();
    broadcast();
  });

  room.onPeerJoin((context) => {
    audienceTouch(store, context.peerId);
    emit();
    broadcast();
  });
  room.onPeerLeave((context) => {
    store.seen.delete(context.peerId);
    emit();
  });

  const presence = window.setInterval(() => {
    const now = Date.now();
    let changed = false;
    for (const [id, seen] of store.seen) {
      if (now - seen > 20000) {
        store.seen.delete(id);
        changed = true;
      }
    }
    if (changed) emit();
  }, 5000);

  const ready = room.ready.then(
    () => undefined,
    () => undefined,
  );

  return {
    ready,
    close() {
      window.clearInterval(presence);
      void room.leave().catch(() => undefined);
    },
    publishState(next) {
      audienceAdoptState(store, next);
      emit();
      broadcast();
    },
    updatePolls(polls) {
      audienceSetPolls(store, polls);
      emit();
      broadcast();
    },
  };
}

async function startAudienceHostRelay(
  code: string,
  store: AudienceStore,
  emit: () => void,
): Promise<AudienceHostHandle> {
  const { connect } = await import('mqtt');
  const { key, channel } = await relaySession(code);
  const txTopic = `${RELAY_ROOT}/${channel}/aud-desk`;
  const rxTopic = `${RELAY_ROOT}/${channel}/aud-phone`;
  const client = connect(getRelayBrokerUrl(), {
    clientId: `aiox-aud-host-${randomId()}`,
    clean: true,
    keepalive: 30,
    reconnectPeriod: 3000,
    connectTimeout: 10000,
  });

  const publish = (envelope: AudienceEnvelope): void => {
    if (!client.connected) return;
    void seal(key, envelope)
      .then((bytes) => {
        const text = toBase64(bytes);
        if (text.length > RELAY_MAX_CHARS) return;
        client.publish(txTopic, text, { qos: 0 });
      })
      .catch(() => undefined);
  };

  const broadcast = (): void => publish({ t: 'astate', d: audienceSnapshot(store) });

  client.on('connect', () => {
    client.subscribe(rxTopic, { qos: 0 }, () => undefined);
  });

  client.on('message', (_topic, payload) => {
    const text = payload.toString();
    if (!text) return;
    void unseal(key, fromBase64(text))
      .then((envelope) => {
        if (!envelope) return;
        if (envelope.t === 'ahello') {
          audienceTouch(store, envelope.from ?? 'anon');
          emit();
          broadcast();
          return;
        }
        if (envelope.t === 'avote') {
          const vote = envelope.d;
          const from = typeof vote.from === 'string' && vote.from ? vote.from : envelope.from ?? 'anon';
          audienceTouch(store, from);
          if (!audienceApplyVote(store, from, String(vote.pollId ?? ''), Number(vote.choice))) return;
          emit();
          broadcast();
          return;
        }
        if (envelope.t === 'aquestion') {
          const question = envelope.d;
          const from = typeof question.from === 'string' && question.from ? question.from : envelope.from ?? 'anon';
          if (!audienceApplyQuestion(store, from, String(question.text ?? ''), String(question.name ?? ''))) return;
          emit();
          broadcast();
        }
      })
      .catch(() => undefined);
  });

  const presence = window.setInterval(() => {
    const now = Date.now();
    let changed = false;
    for (const [id, seen] of store.seen) {
      if (now - seen > 12000) {
        store.seen.delete(id);
        changed = true;
      }
    }
    if (changed) emit();
  }, 3000);

  client.on('offline', () => {
    if (store.seen.size > 0) {
      store.seen.clear();
      emit();
    }
  });
  client.on('error', () => undefined);

  const ready = new Promise<void>((resolve) => {
    if (client.connected) {
      resolve();
      return;
    }
    const timer = window.setTimeout(resolve, 12000);
    client.once('connect', () => {
      window.clearTimeout(timer);
      resolve();
    });
  });

  return {
    ready,
    close() {
      window.clearInterval(presence);
      client.end(true);
    },
    publishState(next) {
      audienceAdoptState(store, next);
      emit();
      broadcast();
    },
    updatePolls(polls) {
      audienceSetPolls(store, polls);
      emit();
      broadcast();
    },
  };
}
