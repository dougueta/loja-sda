// Loja local para os testes de navegador: arquivos do site + Code.gs em memória.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import { fileURLToPath } from 'node:url'; import { novaLoja } from './planilha-falsa.mjs';
const raiz = fileURLToPath(new URL('..', import.meta.url)); let l = novaLoja(), falhar = false;
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg' };
http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'); let b = ''; q.on('data', x => b += x); q.on('end', () => {
    const j = o => { r.setHeader('Content-Type', 'application/json'); r.end(JSON.stringify(o)); };
    if (u.pathname === '/api') { if (falhar) { r.statusCode = 500; return r.end('erro'); } return j(q.method === 'POST' ? l.post(b) : l.config()); }
    if (u.pathname === '/_novo') { l = novaLoja(); falhar = false; return j(1); }
    if (u.pathname === '/_status') { l.status(u.searchParams.get('id'), u.searchParams.get('s')); return j(1); }
    if (u.pathname === '/_conf') { l.conf(u.searchParams.get('k'), u.searchParams.get('v')); return j(1); }
    if (u.pathname === '/_falhar') { falhar = u.searchParams.get('v') === '1'; return j(1); }
    if (u.pathname === '/_dados') return j(l.d);
    if (u.pathname === '/config.js') { r.setHeader('Content-Type', 'text/javascript'); return r.end("window.SDA_API='/api';"); }
    const f = path.join(raiz, u.pathname === '/' ? 'index.html' : u.pathname);
    if (!f.startsWith(raiz) || !fs.existsSync(f)) { r.statusCode = 404; return r.end(); }
    r.setHeader('Content-Type', mime[path.extname(f)] || 'text/plain'); r.end(fs.readFileSync(f));
  });
}).listen(8799, '127.0.0.1', () => console.log('http://127.0.0.1:8799'));
