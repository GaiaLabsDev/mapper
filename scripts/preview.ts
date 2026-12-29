// Serves dist/ at http://localhost:4175/mapper/, the path it will have on GitHub Pages: npm run preview
// With --lan other devices of your network can open it too, for example a phone.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize } from 'node:path';

const dist = join(import.meta.dirname, '../dist'), port = Number(process.env.PORT ?? 4175), lan = process.argv.includes('--lan');
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.ico': 'image/x-icon', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };

createServer((request, response) => {
    let path = decodeURIComponent(new URL(request.url!, 'http://x').pathname);
    if (!path.startsWith('/mapper/')) return void response.writeHead(302, { location: '/mapper/' }).end();
    path = normalize(path.slice('/mapper'.length)).replace(/^(\.\.[\\/])+/, '');
    let file = join(dist, path);
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!file.startsWith(dist) || !existsSync(file)) return void response.writeHead(404).end('Not found');
    response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(readFileSync(file));
}).listen(port, lan ? undefined : '127.0.0.1', () => {
    console.log(`http://localhost:${port}/mapper/`);
    if (lan) for (const a of Object.values(networkInterfaces()).flat()) if (a?.family === 'IPv4' && !a.internal) console.log(`http://${a.address}:${port}/mapper/`);
});
