export type RunLog = {
  level: 'log' | 'warn' | 'error' | 'info';
  args: string[];
  at: number;
};

export type RunResult = {
  logs: RunLog[];
  error: string | null;
  timedOut: boolean;
  durationMs: number;
};

const MAX_LOGS = 200;
const WORKER_BOOTSTRAP = `
var MAX_ARGS = 200;
var MAX_LEN = 2000;
var MAX_DEPTH = 4;
var startedAt = performance.now();
var sent = 0;

function safeString(value, depth, ancestors) {
  try {
    if (value === null) return 'null';
    if (value === undefined) return 'undefined';
    var type = typeof value;
    if (type === 'string') return value.length > MAX_LEN ? value.slice(0, MAX_LEN) + '...' : value;
    if (type === 'number' || type === 'boolean' || type === 'bigint') return String(value);
    if (type === 'symbol') return value.toString();
    if (type === 'function') return '[Function ' + (value.name || 'anonymous') + ']';
    if (type !== 'object') return String(value);
    if (ancestors.indexOf(value) !== -1) return '[Circular]';
    if (depth >= MAX_DEPTH) return Array.isArray(value) ? '[Array]' : '[Object]';
    var next = ancestors.concat([value]);
    if (value instanceof Error) return value.name + ': ' + value.message;
    if (value instanceof Date) return value.toISOString();
    var i;
    if (Array.isArray(value)) {
      var items = [];
      for (i = 0; i < value.length && i < 50; i++) items.push(safeString(value[i], depth + 1, next));
      if (value.length > 50) items.push('... +' + (value.length - 50));
      return '[' + items.join(', ') + ']';
    }
    var keys = Object.keys(value);
    var parts = [];
    for (i = 0; i < keys.length && i < 50; i++) {
      var key = keys[i];
      parts.push(key + ': ' + safeString(value[key], depth + 1, next));
    }
    if (keys.length > 50) parts.push('... +' + (keys.length - 50));
    return '{ ' + parts.join(', ') + ' }';
  } catch (error) {
    return '[valor nao serializavel]';
  }
}

function emit(level, args) {
  if (sent >= MAX_ARGS) return;
  sent++;
  var parts = [];
  for (var i = 0; i < args.length; i++) parts.push(safeString(args[i], 0, []));
  postMessage({ type: 'log', log: { level: level, args: parts, at: performance.now() - startedAt } });
}

['log', 'info', 'warn', 'error'].forEach(function (level) {
  console[level] = function () {
    emit(level, Array.prototype.slice.call(arguments));
  };
});

function formatError(error) {
  try {
    if (error && typeof error === 'object' && error.stack) {
      var stack = String(error.stack);
      var header = (error.name ? error.name + ': ' : '') + (error.message || '');
      return header + (stack ? '\\n' + stack.slice(0, 1500) : '');
    }
    return safeString(error, 0, []);
  } catch (inner) {
    return 'Erro desconhecido';
  }
}

self.addEventListener('error', function (event) {
  postMessage({ type: 'fatal', error: event.message || 'Erro no worker' });
});

self.addEventListener('unhandledrejection', function (event) {
  postMessage({ type: 'fatal', error: formatError(event.reason) });
});

self.onmessage = function (event) {
  var code = event && event.data && typeof event.data.code === 'string' ? event.data.code : '';
  var finish = function (error) {
    postMessage({ type: 'done', error: error, durationMs: performance.now() - startedAt });
  };
  try {
    var runner = new Function('"use strict"; return (async function () {\\n' + code + '\\n})();');
    Promise.resolve(runner()).then(function () {
      finish(null);
    }, function (error) {
      finish(formatError(error));
    });
  } catch (error) {
    finish(formatError(error));
  }
};
`;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isLevel(value: unknown): value is RunLog['level'] {
  return value === 'log' || value === 'warn' || value === 'error' || value === 'info';
}

function toLog(value: unknown): RunLog | null {
  if (!isRecord(value)) return null;
  const level = value.level;
  const args = value.args;
  if (!isLevel(level) || !Array.isArray(args)) return null;
  return {
    level,
    args: args.filter((arg): arg is string => typeof arg === 'string'),
    at: typeof value.at === 'number' && Number.isFinite(value.at) ? value.at : 0,
  };
}

export function runJavaScript(code: string, timeoutMs = 2000): Promise<RunResult> {
  const logs: RunLog[] = [];
  const startedAt = performance.now();
  const limit = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 2000;

  if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') {
    return Promise.resolve({
      logs,
      error: 'Web Worker não está disponível neste navegador.',
      timedOut: false,
      durationMs: 0,
    });
  }

  return new Promise<RunResult>((resolve) => {
    let settled = false;
    let worker: Worker | null = null;
    let blobUrl = '';
    let timer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = (): void => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      if (worker) {
        worker.terminate();
        worker = null;
      }
      if (blobUrl) {
        URL.revokeObjectURL(blobUrl);
        blobUrl = '';
      }
    };

    const finish = (error: string | null, durationMs: number, timedOut: boolean): void => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({ logs: logs.slice(0, MAX_LOGS), error, timedOut, durationMs });
    };

    const fail = (message: string): void => finish(message, performance.now() - startedAt, false);

    try {
      blobUrl = URL.createObjectURL(new Blob([WORKER_BOOTSTRAP], { type: 'text/javascript' }));
      worker = new Worker(blobUrl);
    } catch {
      fail('Não foi possível criar o Worker (verifique a política de segurança de conteúdo).');
      return;
    }

    worker.onmessage = (event: MessageEvent) => {
      const data: unknown = event.data;
      if (!isRecord(data)) return;
      if (data.type === 'log') {
        const entry = toLog(data.log);
        if (entry && logs.length < MAX_LOGS) logs.push(entry);
        return;
      }
      if (data.type === 'done') {
        const error = typeof data.error === 'string' && data.error.length > 0 ? data.error : null;
        const durationMs =
          typeof data.durationMs === 'number' && Number.isFinite(data.durationMs)
            ? data.durationMs
            : performance.now() - startedAt;
        finish(error, durationMs, false);
        return;
      }
      if (data.type === 'fatal') {
        const error = typeof data.error === 'string' ? data.error : 'Erro desconhecido no worker.';
        finish(error, performance.now() - startedAt, false);
      }
    };

    worker.onerror = (event: ErrorEvent) => {
      event.preventDefault();
      finish(event.message || 'Erro ao executar o código no worker.', performance.now() - startedAt, false);
    };

    timer = setTimeout(() => {
      finish(null, limit, true);
    }, limit);

    try {
      worker.postMessage({ code });
    } catch {
      fail('Não foi possível enviar o código para o Worker.');
    }
  });
}

const SANDBOX_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:;";

const PREVIEW_BASE_STYLE =
  '<style>html,body{margin:0;padding:16px;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#ffffff;color:#0b1118;line-height:1.5;}</style>';

export function buildSandboxSrcdoc(html: string): string {
  const meta = '<meta http-equiv="Content-Security-Policy" content="' + SANDBOX_CSP + '">';
  if (/<html[\s>]/i.test(html)) {
    if (/<head[\s>]/i.test(html)) {
      return html.replace(/<head([^>]*)>/i, '<head$1>' + meta + PREVIEW_BASE_STYLE);
    }
    return html.replace(/<html([^>]*)>/i, '<html$1><head>' + meta + PREVIEW_BASE_STYLE + '</head>');
  }
  return (
    '<!doctype html><html><head><meta charset="utf-8">' +
    meta +
    PREVIEW_BASE_STYLE +
    '</head><body>' +
    html +
    '</body></html>'
  );
}

export const DEFAULT_JS_SNIPPET = `const numeros = [1, 2, 3, 4, 5];
console.log('Lista inicial:', numeros);

const dobrados = numeros.map((n) => n * 2);
console.info('Dobrados:', dobrados);

const total = dobrados.reduce((soma, n) => soma + n, 0);
console.warn('Soma total:', total);

console.error('Este é um erro de exemplo, apenas registrado no console.');
`;

export const DEFAULT_HTML_SNIPPET = `<style>
  .cartao {
    padding: 24px;
    border-radius: 16px;
    background: linear-gradient(135deg, #0b1118, #1558c0);
    color: #f2f7fc;
  }
  .cartao h1 {
    margin: 0 0 8px;
    font-size: 22px;
  }
  .cartao p {
    margin: 0;
    opacity: 0.85;
  }
</style>
<div class="cartao">
  <h1>Olá, apresentação!</h1>
  <p>Este conteúdo roda em um iframe isolado, sem acesso à página.</p>
</div>
<script>
  console.log('Script do preview em execução');
</script>`;
