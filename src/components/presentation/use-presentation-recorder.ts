import { useCallback, useEffect, useRef, useState } from 'react';

const MIME_CANDIDATES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
] as const;

const FILE_NAME = 'apresentacao.webm';
const CHUNK_MS = 1000;
const TICK_MS = 250;

function supportedMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  for (const mime of MIME_CANDIDATES) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

function permissionMessage(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Permissão de captura negada. Autorize o compartilhamento de tela para gravar.';
  }
  if (name === 'NotFoundError') {
    return 'Nenhuma tela disponível para captura.';
  }
  if (name === 'NotReadableError') {
    return 'A tela não pôde ser capturada. Feche outros aplicativos que estejam usando a captura.';
  }
  return 'Não foi possível iniciar a captura de tela.';
}

export type PresentationRecorder = {
  recording: boolean;
  elapsedMs: number;
  message: string | null;
  toggle: () => void;
  dismissMessage: () => void;
};

export function usePresentationRecorder(): PresentationRecorder {
  const [recording, setRecording] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const displayRef = useRef<MediaStream | null>(null);
  const micRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef(0);
  const stoppingRef = useRef(false);
  const startingRef = useRef(false);

  const cleanup = useCallback((): void => {
    startingRef.current = false;
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    displayRef.current?.getTracks().forEach((track) => track.stop());
    micRef.current?.getTracks().forEach((track) => track.stop());
    displayRef.current = null;
    micRef.current = null;
    const context = audioContextRef.current;
    audioContextRef.current = null;
    if (context) void context.close().catch(() => undefined);
    recorderRef.current = null;
    setRecording(false);
  }, []);

  const download = useCallback((): void => {
    const chunks = chunksRef.current;
    chunksRef.current = [];
    if (chunks.length === 0) return;
    const blob = new Blob(chunks, { type: 'video/webm' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = FILE_NAME;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  }, []);

  const stop = useCallback((): void => {
    const recorder = recorderRef.current;
    if (!recorder || stoppingRef.current) return;
    stoppingRef.current = true;
    if (recorder.state === 'inactive') {
      stoppingRef.current = false;
      cleanup();
      return;
    }
    try {
      recorder.stop();
    } catch {
      stoppingRef.current = false;
      cleanup();
    }
  }, [cleanup]);

  const start = useCallback(async (): Promise<void> => {
    if (startingRef.current) return;
    startingRef.current = true;
    setMessage(null);
    const fail = (text: string): void => {
      startingRef.current = false;
      setMessage(text);
    };
    if (!window.isSecureContext) {
      fail('Gravação requer HTTPS ou localhost. Abra o site por um endereço seguro.');
      return;
    }
    const media = navigator.mediaDevices;
    if (!media?.getDisplayMedia || typeof MediaRecorder === 'undefined') {
      fail('Este navegador não suporta gravação de tela.');
      return;
    }

    let display: MediaStream;
    try {
      display = await media.getDisplayMedia({ video: { frameRate: 30 }, audio: false });
    } catch (errorCaught: unknown) {
      fail(permissionMessage(errorCaught));
      return;
    }

    let mic: MediaStream | null = null;
    try {
      mic = await media.getUserMedia({ audio: true });
    } catch {
      mic = null;
    }

    let audioContext: AudioContext | null = null;
    let destination: MediaStreamAudioDestinationNode | null = null;
    try {
      if (mic && mic.getAudioTracks().length > 0) {
        audioContext = new AudioContext();
        const source = audioContext.createMediaStreamSource(mic);
        destination = audioContext.createMediaStreamDestination();
        source.connect(destination);
        if (audioContext.state === 'suspended') void audioContext.resume().catch(() => undefined);
      }
    } catch {
      audioContext = null;
      destination = null;
    }

    const tracks: MediaStreamTrack[] = [...display.getVideoTracks()];
    if (destination) tracks.push(...destination.stream.getAudioTracks());

    if (tracks.length === 0) {
      display.getTracks().forEach((track) => track.stop());
      mic?.getTracks().forEach((track) => track.stop());
      if (audioContext) void audioContext.close().catch(() => undefined);
      fail('Nenhuma faixa de vídeo disponível para gravar.');
      return;
    }

    const composed = new MediaStream(tracks);
    const mime = supportedMime();
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(composed, mime ? { mimeType: mime } : undefined);
    } catch {
      display.getTracks().forEach((track) => track.stop());
      mic?.getTracks().forEach((track) => track.stop());
      if (audioContext) void audioContext.close().catch(() => undefined);
      fail('Não foi possível iniciar a gravação neste navegador.');
      return;
    }

    chunksRef.current = [];
    recorder.ondataavailable = (event: BlobEvent): void => {
      if (event.data.size > 0) chunksRef.current.push(event.data);
    };
    recorder.onstop = (): void => {
      stoppingRef.current = false;
      download();
      cleanup();
    };
    display.getVideoTracks().forEach((track) => {
      track.addEventListener('ended', stop, { once: true });
    });

    recorderRef.current = recorder;
    displayRef.current = display;
    micRef.current = mic;
    audioContextRef.current = audioContext;
    startedAtRef.current = Date.now();
    setElapsedMs(0);
    setRecording(true);
    try {
      recorder.start(CHUNK_MS);
    } catch {
      stoppingRef.current = false;
      cleanup();
      setMessage('Não foi possível iniciar a gravação neste navegador.');
      return;
    }
    startingRef.current = false;
    timerRef.current = window.setInterval(() => {
      setElapsedMs(Date.now() - startedAtRef.current);
    }, TICK_MS);
  }, [cleanup, download, stop]);

  const toggle = useCallback((): void => {
    if (recording) {
      stop();
      return;
    }
    void start();
  }, [recording, start, stop]);

  const dismissMessage = useCallback((): void => {
    setMessage(null);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      const recorder = recorderRef.current;
      if (recorder) recorder.onstop = null;
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
        }
      }
      displayRef.current?.getTracks().forEach((track) => track.stop());
      micRef.current?.getTracks().forEach((track) => track.stop());
      const context = audioContextRef.current;
      if (context) void context.close().catch(() => undefined);
      chunksRef.current = [];
    };
  }, []);

  return { recording, elapsedMs, message, toggle, dismissMessage };
}
