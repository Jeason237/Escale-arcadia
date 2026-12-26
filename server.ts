import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import crypto from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';

interface ChatMessage {
  id: string;
  clientMsgId?: string;
  authorName: string;
  authorCode: string;
  authorAvatar?: string;
  text: string;
  createdAt: number;
}

interface IncomingSendPayload {
  type: string;
  clientMsgId?: unknown;
  authorName?: unknown;
  authorCode?: unknown;
  authorAvatar?: unknown;
  text?: unknown;
}

function readCliArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  const prefixed = process.argv.find((arg) => arg.startsWith(`${flag}=`));
  return prefixed ? prefixed.slice(flag.length + 1) : undefined;
}

const CLI_PORT = Number(readCliArg('--port'));
const PORT = Number.isFinite(CLI_PORT) && CLI_PORT > 0 ? CLI_PORT : Number(process.env.PORT) || 3000;
const HOST = readCliArg('--host') || '0.0.0.0';
const MAX_MESSAGES = 100;
const MAX_TEXT_LENGTH = 300;
const MAX_NAME_LENGTH = 18;
const DATA_DIR = path.resolve(import.meta.dirname, '.data');
const HISTORY_FILE = path.resolve(DATA_DIR, 'chat-history.json');

const RATE_WINDOW_MS = 5000;
const RATE_MAX_MESSAGES = 6;

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function sanitizeAuthorName(raw: unknown): string {
  const cleaned = sanitizeText(raw, MAX_NAME_LENGTH);
  return cleaned || 'Joueur';
}

function sanitizeAuthorCode(raw: unknown): string {
  if (typeof raw !== 'string') return 'EA-0000';
  const trimmed = raw.trim().toUpperCase();
  return /^EA-\d{4,6}$/.test(trimmed) ? trimmed : 'EA-0000';
}

function sanitizeClientMsgId(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return /^[a-zA-Z0-9_-]{1,64}$/.test(trimmed) ? trimmed : undefined;
}

function sanitizeAuthorAvatar(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().toLowerCase();
  return /^[a-z0-9_-]{1,24}$/.test(trimmed) ? trimmed : undefined;
}

function loadHistory(): ChatMessage[] {
  try {
    if (!fs.existsSync(HISTORY_FILE)) return [];
    const raw = fs.readFileSync(HISTORY_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is ChatMessage =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          typeof item.authorName === 'string' &&
          typeof item.authorCode === 'string' &&
          typeof item.text === 'string' &&
          typeof item.createdAt === 'number',
      )
      .slice(-MAX_MESSAGES);
  } catch {
    return [];
  }
}

function saveHistory(messages: ChatMessage[]): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(HISTORY_FILE, JSON.stringify(messages.slice(-MAX_MESSAGES)), 'utf8');
  } catch (err) {
    console.error('Failed to persist chat history:', err);
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  const chatHistory: ChatMessage[] = loadHistory();
  const recentClientMsgMap = new Map<string, ChatMessage>();
  for (const msg of chatHistory) {
    if (msg.clientMsgId) {
      recentClientMsgMap.set(`${msg.authorCode}:${msg.clientMsgId}`, msg);
    }
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true, maxPayload: 8192 });
  const socketRateMap = new WeakMap<WebSocket, number[]>();

  function getOnlineCount(): number {
    let count = 0;
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) count += 1;
    }
    return count;
  }

  function broadcastJson(payload: unknown, exclude?: WebSocket): void {
    const encoded = JSON.stringify(payload);
    for (const client of wss.clients) {
      if (client !== exclude && client.readyState === WebSocket.OPEN) {
        client.send(encoded);
      }
    }
  }

  function broadcastPresence(): void {
    broadcastJson({
      type: 'chat:presence',
      onlineCount: getOnlineCount(),
    });
  }

  app.get('/api/chat/messages', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      messages: chatHistory,
      onlineCount: getOnlineCount(),
    });
  });

  wss.on('connection', (ws) => {
    ws.send(
      JSON.stringify({
        type: 'chat:init',
        messages: chatHistory,
        onlineCount: getOnlineCount(),
      }),
    );
    broadcastPresence();

    ws.on('message', (rawData) => {
      let parsed: IncomingSendPayload;
      try {
        const str = typeof rawData === 'string' ? rawData : rawData.toString('utf8');
        const json = JSON.parse(str);
        if (!json || typeof json !== 'object') return;
        parsed = json as IncomingSendPayload;
      } catch {
        return;
      }

      if (parsed.type === 'chat:ping') {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'chat:pong', onlineCount: getOnlineCount() }));
        }
        return;
      }

      if (parsed.type !== 'chat:send') return;

      const text = sanitizeText(parsed.text, MAX_TEXT_LENGTH);
      if (!text) {
        ws.send(
          JSON.stringify({
            type: 'chat:error',
            message: 'Le message ne peut pas être vide.',
          }),
        );
        return;
      }

      const authorName = sanitizeAuthorName(parsed.authorName);
      const authorCode = sanitizeAuthorCode(parsed.authorCode);
      const authorAvatar = sanitizeAuthorAvatar(parsed.authorAvatar);
      const clientMsgId = sanitizeClientMsgId(parsed.clientMsgId);

      // Idempotency check so re-sent messages never duplicate
      if (clientMsgId) {
        const dedupeKey = `${authorCode}:${clientMsgId}`;
        const existing = recentClientMsgMap.get(dedupeKey);
        if (existing) {
          ws.send(JSON.stringify({ type: 'chat:message', message: existing }));
          return;
        }
      }

      // Simple per-connection sliding window rate limit
      const now = Date.now();
      const timestamps = (socketRateMap.get(ws) ?? []).filter((ts) => now - ts < RATE_WINDOW_MS);
      if (timestamps.length >= RATE_MAX_MESSAGES) {
        ws.send(
          JSON.stringify({
            type: 'chat:error',
            message: 'Doucement ! Patientez un instant avant de renvoyer un message.',
          }),
        );
        return;
      }
      timestamps.push(now);
      socketRateMap.set(ws, timestamps);

      const message: ChatMessage = {
        id: crypto.randomUUID(),
        ...(clientMsgId ? { clientMsgId } : {}),
        authorName,
        authorCode,
        ...(authorAvatar ? { authorAvatar } : {}),
        text,
        createdAt: now,
      };

      chatHistory.push(message);
      if (chatHistory.length > MAX_MESSAGES) {
        const removed = chatHistory.shift();
        if (removed?.clientMsgId) {
          recentClientMsgMap.delete(`${removed.authorCode}:${removed.clientMsgId}`);
        }
      }
      if (clientMsgId) {
        recentClientMsgMap.set(`${authorCode}:${clientMsgId}`, message);
      }
      saveHistory(chatHistory);

      broadcastJson({
        type: 'chat:message',
        message,
      });
    });

    ws.on('close', () => {
      broadcastPresence();
    });

    ws.on('error', () => {
      broadcastPresence();
    });
  });

  wss.on('error', (err) => {
    console.error('WebSocket server error:', err);
  });

  const handleUpgrade = (req: http.IncomingMessage, socket: import('stream').Duplex, head: Buffer) => {
    socket.on('error', () => {
      // Ignore transient client disconnect/ECONNRESET during handshake
    });
    let pathname = '/';
    try {
      const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      pathname = reqUrl.pathname;
    } catch {
      socket.destroy();
      return;
    }
    if (pathname === '/ws/chat') {
      wss.handleUpgrade(req, socket, head, (client) => {
        wss.emit('connection', client, req);
      });
    } else {
      socket.destroy();
    }
  };

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    httpServer.on('upgrade', handleUpgrade);
  } else {
    const distDir = path.resolve(import.meta.dirname, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders(res, filePath) {
          if (
            filePath.endsWith('index.html') ||
            filePath.endsWith('sw.js') ||
            filePath.endsWith('registerSW.js') ||
            filePath.endsWith('manifest.webmanifest')
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      }),
    );
    app.get('/{*splat}', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
    httpServer.on('upgrade', handleUpgrade);
  }

  httpServer.on('error', (err) => {
    console.error('HTTP server error:', err);
  });

  httpServer.listen(PORT, HOST, () => {
    console.log(`Escale Arcadia server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
