import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Duplex } from 'node:stream';

// 1x1 transparent PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

export interface Fixture {
  /** Allowed as navigation (/wiki/*) and as resource origin. */
  readonly main: string;
  /** Not allow-listed at all. */
  readonly other: string;
  /** Allowed as resource origin only, never as navigation. */
  readonly media: string;
  close(): Promise<void>;
}

function listen(server: Server): Promise<number> {
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)));
}

export async function startFixture(): Promise<Fixture> {
  const other = createServer((req, res) => {
    if (req.url?.endsWith('.png')) return void res.writeHead(200, { 'content-type': 'image/png' }).end(PNG);
    res.writeHead(200, { 'content-type': 'text/html' }).end('<title>EVIL</title><h1>EVIL</h1>');
  });
  const media = createServer((_req, res) => res.writeHead(200, { 'content-type': 'image/png' }).end(PNG));
  const otherPort = await listen(other);
  const mediaPort = await listen(media);
  const otherOrigin = `http://127.0.0.1:${otherPort}`;
  const mediaOrigin = `http://127.0.0.1:${mediaPort}`;

  const main = createServer((req, res) => {
    const path = new URL(req.url ?? '/', 'http://x').pathname;
    const redirect = (to: string): void => {
      res.writeHead(302, { location: to }).end();
    };
    switch (path) {
      case '/wiki/redir-ok':
        redirect('/wiki/Beta');
        return;
      case '/wiki/redir-evil':
        redirect(`${otherOrigin}/wiki/Evil`);
        return;
      case '/wiki/redir-chain':
        redirect('/wiki/redir-evil');
        return;
      case '/redir-img':
        redirect(`${otherOrigin}/img.png`);
        return;
      case '/img.png': return void res.writeHead(200, { 'content-type': 'image/png' }).end(PNG);
      case '/wiki/file.bin':
        return void res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename=x.bin' }).end('x');
      case '/wiki/Alpha':
      case '/wiki/Beta':
        return void res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><title>${path.slice(6)}</title>
<body><p id="one">Industrialisierung</p><p id="two">Industrielle Revolution</p>
<input id="field" type="text">
<a id="beta" href="/wiki/Beta">beta</a><a id="evil" href="${otherOrigin}/wiki/Evil">evil</a>
<a id="redir-ok" href="/wiki/redir-ok">r</a><a id="redir-evil" href="/wiki/redir-evil">r</a><a id="redir-chain" href="/wiki/redir-chain">r</a>
<a id="blank" target="_blank" href="/wiki/Beta">blank</a><a id="media-nav" href="${mediaOrigin}/pic.png">m</a>
<a id="download" href="/wiki/file.bin">d</a><a id="download-attr" download href="/img.png">d</a>
<img id="img-main" src="/img.png"><img id="img-media" src="${mediaOrigin}/pic.png"><img id="img-other" src="${otherOrigin}/img.png"><img id="img-redir" src="/redir-img"></body>`);
      default:
        return void res.writeHead(200, { 'content-type': 'text/html' }).end('<title>NOPE</title>');
    }
  });
  // Minimal WebSocket handshake so that "denied by policy" can be told apart from "server does not speak WebSocket".
  const upgraded = new Set<Duplex>();
  main.on('upgrade', (req, socket) => {
    upgraded.add(socket);
    const key = req.headers['sec-websocket-key'] ?? '';
    const accept = createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  });
  const mainPort = await listen(main);

  return {
    main: `http://127.0.0.1:${mainPort}`,
    other: otherOrigin,
    media: mediaOrigin,
    close: async () => {
      for (const socket of upgraded) socket.destroy();
      await Promise.all(
        [main, other, media].map(
          (server) =>
            new Promise<void>((resolve) => {
              server.closeAllConnections();
              server.close(() => resolve());
            }),
        ),
      );
    },
  };
}
