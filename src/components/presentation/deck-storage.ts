import type { PaperCurlItem } from '@/components/ui/paper-curl-carousel';

const DB_NAME = 'slides-db';
const DB_VERSION = 1;
const STORE = 'decks';
const KEY = 'current';
const FORMAT_VERSION = 1;

export type DeckFile = {
  version: number;
  savedAt: string;
  items: PaperCurlItem[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function extractList(raw: unknown): unknown[] | null {
  if (Array.isArray(raw)) return raw;
  if (isRecord(raw) && Array.isArray(raw.items)) return raw.items;
  return null;
}

function toItem(entry: unknown): PaperCurlItem | null {
  if (!isRecord(entry)) return null;
  if (typeof entry.src !== 'string' || entry.src.trim().length === 0) return null;
  return entry as unknown as PaperCurlItem;
}

async function openDb() {
  const { openDB } = await import('idb');
  return openDB(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    },
  });
}

export async function loadDeck(): Promise<PaperCurlItem[] | null> {
  try {
    const db = await openDb();
    const record = (await db.get(STORE, KEY)) as unknown;
    const list = isRecord(record) ? extractList(record.items) : extractList(record);
    if (!list) return null;
    const items = list
      .map(toItem)
      .filter((item): item is PaperCurlItem => item !== null);
    return items.length > 0 ? items : null;
  } catch {
    return null;
  }
}

export async function saveDeck(items: PaperCurlItem[]): Promise<void> {
  try {
    const db = await openDb();
    await db.put(
      STORE,
      { version: FORMAT_VERSION, savedAt: new Date().toISOString(), items },
      KEY,
    );
  } catch (errorCaught: unknown) {
    console.warn('Não foi possível salvar o deck localmente.', errorCaught);
  }
}

export async function clearDeck(): Promise<void> {
  try {
    const db = await openDb();
    await db.delete(STORE, KEY);
  } catch {
    return;
  }
}

export function exportDeckJson(items: PaperCurlItem[], filename?: string): void {
  const payload: DeckFile = {
    version: FORMAT_VERSION,
    savedAt: new Date().toISOString(),
    items,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const stamp = payload.savedAt.replace(/[:.]/g, '-');
  anchor.href = url;
  anchor.download = filename ?? `deck-${stamp}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export async function importDeckJson(file: File): Promise<PaperCurlItem[]> {
  let text: string;
  try {
    text = await file.text();
  } catch {
    throw new Error('Não foi possível ler o arquivo.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('O arquivo não é um JSON válido.');
  }

  const list = extractList(parsed);
  if (!list) {
    throw new Error('Formato inválido: esperado uma lista de slides.');
  }
  if (list.length === 0) {
    throw new Error('O arquivo não contém slides.');
  }

  const items: PaperCurlItem[] = [];
  for (let position = 0; position < list.length; position += 1) {
    const item = toItem(list[position]);
    if (!item) {
      throw new Error(`O slide ${position + 1} não possui um campo "src" válido.`);
    }
    items.push(item);
  }
  return items;
}
