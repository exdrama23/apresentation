import {
  APP_ID,
  AUDIENCE_MAX_QUESTION,
  RELAY_MAX_CHARS,
  RELAY_ROOT,
  audienceRoomId,
  fromBase64,
  getRelayBrokerUrl,
  randomId,
  relaySession,
  seal,
  toBase64,
  unseal,
  type AudienceEnvelope,
  type AudienceHandle,
  type AudienceState,
  type AudienceStatus,
  type AudienceVote,
  type RemoteNetwork,
} from '@/components/presentation/slide-remote';

export type AudienceStartOptions = {
  code: string;
  network: RemoteNetwork;
  onState: (state: AudienceState) => void;
  onStatus?: (status: AudienceStatus) => void;
};

export async function startAudience(options: AudienceStartOptions): Promise<AudienceHandle> {
  const { code, network, onState, onStatus = () => undefined } = options;
  onStatus('connecting');
  if (network === 'relay') return startAudienceRelay(code, onState, onStatus);
  return startAudienceLocal(code, onState, onStatus);
}

async function startAudienceLocal(
  code: string,
  onState: (state: AudienceState) => void,
  onStatus: (status: AudienceStatus) => void,
): Promise<AudienceHandle> {
  const { joinRoom } = await import('trystero');
  const room = joinRoom({ appId: APP_ID }, audienceRoomId(code));
  const state = room.makeAction<AudienceState>('astate');
  const vote = room.makeAction<AudienceVote>('avote');
  const question = room.makeAction<{ text: string; from: string; name?: string }>('aquestion');
  const hello = room.makeAction<{ a: number }>('ahello');
  const pid = randomId();

  state.onMessage((payload) => {
    if (payload && typeof payload === 'object') onState(payload as AudienceState);
  });
  let peers = 0;
  room.onPeerJoin(() => {
    peers += 1;
    onStatus('connected');
  });
  room.onPeerLeave(() => {
    peers = Math.max(0, peers - 1);
    onStatus(peers > 0 ? 'connected' : 'waiting');
  });
  room.onError(() => onStatus('error'));

  const ready = room.ready.then(
    () => undefined,
    () => undefined,
  );

  try {
    await room.ready;
    onStatus(peers > 0 ? 'connected' : 'waiting');
  } catch {
    onStatus('error');
  }

  const heartbeat = window.setInterval(() => {
    void hello.send({ a: Date.now() }).catch(() => undefined);
  }, 5000);
  void hello.send({ a: Date.now() }).catch(() => undefined);

  return {
    ready,
    vote(pollId, choice) {
      void vote.send({ pollId, choice, from: pid }).catch(() => undefined);
    },
    ask(text, name) {
      const clean = text.replace(/\s+/g, ' ').trim().slice(0, AUDIENCE_MAX_QUESTION);
      if (!clean) return;
      const cleanName = (name ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
      void question.send({ text: clean, from: pid, ...(cleanName ? { name: cleanName } : {}) }).catch(() => undefined);
    },
    leave() {
      window.clearInterval(heartbeat);
      void room.leave().catch(() => undefined);
    },
  };
}

async function startAudienceRelay(
  code: string,
  onState: (state: AudienceState) => void,
  onStatus: (status: AudienceStatus) => void,
): Promise<AudienceHandle> {
  const { connect } = await import('mqtt');
  const { key, channel } = await relaySession(code);
  const txTopic = `${RELAY_ROOT}/${channel}/aud-phone`;
  const rxTopic = `${RELAY_ROOT}/${channel}/aud-desk`;
  const pid = randomId();
  const client = connect(getRelayBrokerUrl(), {
    clientId: `aiox-aud-${randomId()}`,
    clean: true,
    keepalive: 30,
    reconnectPeriod: 3000,
    connectTimeout: 10000,
  });

  let heartbeat = 0;

  const publish = (envelope: AudienceEnvelope): void => {
    if (!client.connected) return;
    void seal(key, { ...envelope, from: pid })
      .then((bytes) => {
        const text = toBase64(bytes);
        if (text.length > RELAY_MAX_CHARS) return;
        client.publish(txTopic, text, { qos: 0 });
      })
      .catch(() => undefined);
  };

  const sayHello = (): void => publish({ t: 'ahello' });

  client.on('connect', () => {
    client.subscribe(rxTopic, { qos: 0 }, () => undefined);
    sayHello();
    window.clearInterval(heartbeat);
    heartbeat = window.setInterval(sayHello, 3000);
    onStatus('waiting');
  });

  client.on('message', (_topic, payload) => {
    const text = payload.toString();
    if (!text) return;
    void unseal(key, fromBase64(text))
      .then((envelope) => {
        if (!envelope || envelope.t !== 'astate') return;
        onStatus('connected');
        onState((envelope as { d: AudienceState }).d);
      })
      .catch(() => undefined);
  });

  client.on('offline', () => onStatus('connecting'));
  client.on('close', () => onStatus('connecting'));
  client.on('error', () => onStatus('error'));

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
    vote(pollId, choice) {
      publish({ t: 'avote', d: { pollId, choice, from: pid } });
    },
    ask(text, name) {
      const clean = text.replace(/\s+/g, ' ').trim().slice(0, AUDIENCE_MAX_QUESTION);
      if (!clean) return;
      const cleanName = (name ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
      publish({ t: 'aquestion', d: { text: clean, from: pid, ...(cleanName ? { name: cleanName } : {}) } });
    },
    leave() {
      window.clearInterval(heartbeat);
      client.end(true);
    },
  };
}
