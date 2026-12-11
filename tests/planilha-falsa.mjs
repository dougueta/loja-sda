// Roda o Code.gs de verdade sobre uma planilha em memória. Nada aqui toca a planilha real.
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

export const ESTOQUE = {
  Branca: { regata: { M: 9, G: 1, GG: 30, XG: 16, G1: 7, G3: 4 }, infantil: { 16: 4 } },
  Verde: { regata: { M: 6, G: 1, GG: 20, XG: 11, G1: 5, G3: 3 }, infantil: { 16: 3 } }
};
const NOMES = { regata: 'Regata NBA', infantil: 'Infantil' };
const TAMS = { regata: ['P', 'M', 'G', 'GG', 'XG', 'G1', 'G2', 'G3'], infantil: ['2', '4', '6', '8', '10', '12', '14', '16'] };

export function novaLoja() {
  const d = { Pedidos: [['Pedido']], Itens: [['Pedido']], Config: [['Campo', 'Valor'],
    ['Chave PIX', 'loja@exemplo.com'], ['Nome do recebedor', 'Loja Teste'], ['Cidade do recebedor', 'SAO PAULO'],
    ['Preço Regata NBA', 89.99], ['Preço Infantil', '49,99'], ['Vendas abertas', 'SIM']], Estoque: [['Modelo', 'Tipo', 'Tamanho', 'Estoque inicial']] };
  for (const k of ['regata', 'infantil']) for (const c of ['Branca', 'Verde']) for (const t of TAMS[k]) d.Estoque.push([c, NOMES[k], t, ESTOQUE[c][k][t] || 0]);
  let trava = false; const props = {}, arquivos = [];
  const cel = (n, r, c) => (d[n][r - 1] || [])[c - 1] ?? '';
  const por = (n, r, c, v) => { if (n === 'Pedidos' || n === 'Itens') while (d[n].length < r) d[n].push([]); (d[n][r - 1] ||= [])[c - 1] = v; };
  const aba = n => ({
    getLastRow: () => d[n].length,
    createTextFinder: () => ({ matchEntireCell: () => ({ findNext: () => null }) }),
    getRange(r, c, h = 1, w = 1) {
      if (r === 'A:A') return { createTextFinder: x => ({ matchEntireCell: () => ({ findNext: () => { const i = d[n].findIndex((l, j) => j && l[0] === x); return i < 0 ? null : { getRow: () => i + 1 }; } }) }) };
      if (r === 'A2:B20') { r = 2; c = 1; h = 19; w = 2; }
      const o = {
        getValues: () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => cel(n, r + i, c + j))),
        getValue: () => cel(n, r, c),
        setValues(v) { if (!trava) throw new Error('gravou pedido sem trava'); v.forEach((l, i) => l.forEach((x, j) => por(n, r + i, c + j, x))); return o; },
        setValue(v) { por(n, r, c, v); return o; }, setNumberFormat: () => o,
        setRichTextValue(v) { por(n, r, c, v.url); return o; }
      };
      return o;
    }
  });
  const rich = () => { const o = { setText: () => o, setLinkUrl(u) { o.url = u; return o; }, build: () => ({ url: o.url }) }; return o; };
  const pasta = { getId: () => 'p', getUrl: () => 'pasta', createFile(b) { arquivos.push(b); return { getUrl: () => 'drive/' + b.nome }; } };
  const g = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: aba }), flush() {}, newRichTextValue: rich },
    LockService: { getScriptLock: () => ({ waitLock() { trava = true; }, releaseLock() { trava = false; } }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k], setProperty: (k, v) => { props[k] = v; } }) },
    Utilities: { getUuid: () => 'tok-' + Math.random(), base64Decode: s => Buffer.from(s, 'base64'), newBlob: (bytes, tipo, nome) => ({ bytes, tipo, nome }) },
    DriveApp: { createFolder: () => pasta, getFolderById: () => pasta },
    ContentService: { MimeType: { JSON: 1 }, createTextOutput: t => ({ setMimeType: () => t }) }
  };
  vm.createContext(g);
  vm.runInContext(fs.readFileSync(fileURLToPath(new URL('../apps-script/Code.gs', import.meta.url)), 'utf8'), g);
  return {
    d, arquivos, get travada() { return trava; },
    config: () => JSON.parse(g.doGet({ parameter: { action: 'config' } })),
    post: b => JSON.parse(g.doPost({ postData: { contents: typeof b === 'string' ? b : JSON.stringify(b) } })),
    linha: id => d.Pedidos.find(l => l[0] === id),
    status(id, s) { d.Pedidos.find(l => l[0] === id)[10] = s; },
    conf(k, v) { d.Config.find(l => l[0] === k)[1] = v; }
  };
}
