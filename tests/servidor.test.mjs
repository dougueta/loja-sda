// node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { novaLoja, ESTOQUE } from './planilha-falsa.mjs';

const it = (modelo, tamanho, qtd = 1, tipo = 'regata', extra = {}) => ({ tipo, modelo, tamanho, qtd, ...extra });
const pedir = (l, itens, mais = {}) => l.post({ action: 'submit', order: { nome: 'Pessoa Teste', whats: '11999999999', itens: [].concat(itens), ...mais } });
const fora = (l, chave) => l.config().esgotados.includes(chave);
const G = 'Verde|regata|G';

test('E01 estoque inicial: 120 peças, e só os tamanhos da tabela à venda', () => {
  const l = novaLoja(), e = l.config().esgotados;
  let soma = 0;
  for (const c in ESTOQUE) for (const t in ESTOQUE[c]) for (const z in ESTOQUE[c][t]) { soma += ESTOQUE[c][t][z]; assert.ok(!e.includes(`${c}|${t}|${z}`)); }
  assert.equal(soma, 120);
  for (const c of ['Verde', 'Branca']) { for (const z of ['P', 'G2']) assert.ok(e.includes(`${c}|regata|${z}`)); for (const z of [2, 4, 6, 8, 10, 12, 14]) assert.ok(e.includes(`${c}|infantil|${z}`)); }
});
test('E02 última peça: 1º pedido leva, tamanho desabilita, 2º é recusado', () => {
  const l = novaLoja();
  assert.ok(pedir(l, it('Verde', 'G')).ok); assert.ok(fora(l, G));
  const r = pedir(l, it('Verde', 'G')); assert.equal(r.ok, false); assert.match(r.error, /esgotou/);
  assert.equal(l.d.Pedidos.length, 2); assert.equal(l.d.Itens.length, 2);
});
test('E03 esgotar uma cor não afeta a outra', () => {
  const l = novaLoja(); pedir(l, it('Verde', 'G')); assert.ok(!fora(l, 'Branca|regata|G')); assert.ok(pedir(l, it('Branca', 'G')).ok);
});
for (const s of ['Aguardando comprovante', 'Conferir pagamento', 'Problema', 'Pago'])
  test(`E04 status "${s}" mantém a peça presa`, () => {
    const l = novaLoja(), { id } = pedir(l, it('Verde', 'G')); l.status(id, s);
    assert.ok(fora(l, G)); assert.equal(pedir(l, it('Verde', 'G')).ok, false);
  });
test('E05 "Cancelado" devolve a peça e outra pessoa consegue comprar', () => {
  const l = novaLoja(), { id } = pedir(l, it('Verde', 'G')); l.status(id, 'Cancelado');
  assert.ok(!fora(l, G)); assert.ok(pedir(l, it('Verde', 'G')).ok); assert.ok(fora(l, G));
});
test('E06 pedido apagado da aba Pedidos devolve a peça', () => {
  const l = novaLoja(); pedir(l, it('Verde', 'G')); l.d.Pedidos.length = 1; assert.ok(!fora(l, G));
});
test('E07 anexar comprovante muda para Conferir pagamento e a peça continua presa', () => {
  const l = novaLoja(), p = pedir(l, it('Verde', 'G'));
  assert.ok(l.post({ action: 'upload', ref: p, file: { name: 'a.png', mimeType: 'image/png', data: 'AAAA' } }).ok);
  assert.equal(l.linha(p.id)[10], 'Conferir pagamento'); assert.ok(l.linha(p.id)[9]); assert.ok(fora(l, G));
});
test('E08 pedido acima do saldo é recusado inteiro, sem gravar nada', () => {
  const l = novaLoja(), r = pedir(l, [it('Verde', 'GG'), it('Verde', 'M', 7)]);
  assert.equal(r.ok, false); assert.match(r.error, /não tem estoque/); assert.equal(l.d.Pedidos.length, 1); assert.equal(l.d.Itens.length, 1);
});
test('E09 mesmo item em duas linhas do pedido não fura o estoque', () => {
  assert.equal(pedir(novaLoja(), [it('Verde', 'M', 4), it('Verde', 'M', 3)]).ok, false);
});
test('E10 cada combinação vende exatamente o estoque, nem uma a mais', () => {
  const l = novaLoja(); let n = 0;
  for (const c in ESTOQUE) for (const t in ESTOQUE[c]) for (const z in ESTOQUE[c][t]) {
    for (let i = 0; i < ESTOQUE[c][t][z]; i++) { assert.ok(pedir(l, it(c, z, 1, t)).ok, `${c} ${t} ${z}`); n++; }
    assert.ok(fora(l, `${c}|${t}|${z}`)); assert.equal(pedir(l, it(c, z, 1, t)).ok, false);
  }
  assert.equal(n, 120); assert.equal(l.config().esgotados.length, 32);
});
test('E11 trava é liberada mesmo quando o pedido é recusado', () => {
  const l = novaLoja(); pedir(l, it('Verde', 'G')); pedir(l, it('Verde', 'G')); assert.equal(l.travada, false); assert.ok(pedir(l, it('Verde', 'GG')).ok);
});
test('E12 repor estoque na planilha reabre o tamanho', () => {
  const l = novaLoja(); pedir(l, it('Verde', 'G')); l.d.Estoque.find(x => x[0] === 'Verde' && x[2] === 'G')[3] = 2; assert.ok(!fora(l, G));
});
test('P01 total usa o preço da planilha, e não o enviado pelo navegador', () => {
  const l = novaLoja(), r = pedir(l, [it('Verde', 'GG', 2, 'regata', { preco: 0.01 }), it('Branca', '16', 1, 'infantil')], { total: 1 });
  assert.equal(Math.round(r.total * 100), 22997);
});
test('P02 mudar o preço na planilha vale no pedido seguinte e não muda o anterior', () => {
  const l = novaLoja(), a = pedir(l, it('Verde', 'GG')); l.conf('Preço Regata NBA', '99,90');
  assert.equal(l.config().precos.regata, 99.9); assert.equal(pedir(l, it('Verde', 'GG')).total, 99.9); assert.equal(l.linha(a.id)[8], 89.99);
});
test('P03 loja fechada na planilha não aceita pedido', () => {
  const l = novaLoja(); l.conf('Vendas abertas', 'NÃO'); assert.match(pedir(l, it('Verde', 'GG')).error, /encerradas/);
});
test('P04 números de pedido não se repetem', () => {
  const l = novaLoja(), ids = Array.from({ length: 8 }, () => pedir(l, it('Verde', 'GG')).id); assert.equal(new Set(ids).size, 8);
});
test('P05 planilha recebe cor, tipo, tamanho e quantidade certos', () => {
  const l = novaLoja(), r = pedir(l, it('Branca', '16', 2, 'infantil')); const x = l.d.Itens[1];
  assert.deepEqual([x[0], x[3], x[4], x[5], x[6]], [r.id, 'Branca', 'Infantil', '16', 2]);
});
for (const [n, itens, mais] of [['sem nome', it('Verde', 'GG'), { nome: '' }], ['WhatsApp curto', it('Verde', 'GG'), { whats: '123' }], ['carrinho vazio', []], ['quantidade zero', it('Verde', 'GG', 0)], ['quantidade negativa', it('Verde', 'GG', -1)], ['cor inexistente', it('Azul', 'GG')], ['tamanho inexistente', it('Verde', 'XXL')], ['tipo inexistente', it('Verde', 'GG', 1, 'x')], ['mais de 30 linhas', Array(31).fill(it('Verde', 'GG'))]])
  test(`V01 recusa pedido inválido: ${n}`, () => { const l = novaLoja(); assert.equal(pedir(l, itens, mais).ok, false); assert.equal(l.d.Pedidos.length, 1); });
test('V02 texto digitado não vira fórmula na planilha', () => {
  const l = novaLoja(), r = pedir(l, it('Verde', 'GG'), { nome: '=IMPORTXML(1)', obs: '+1' }); assert.equal(l.linha(r.id)[2][0], "'"); assert.equal(l.linha(r.id)[5][0], "'");
});
test('V03 envio corrompido responde erro em vez de quebrar', () => { const l = novaLoja(); assert.equal(l.post('{xx').ok, false); assert.equal(l.post({ action: 'x' }).ok, false); });
for (const [n, ref, file] of [['token errado', p => ({ id: p.id, token: 'x' }), {}], ['pedido inexistente', () => ({ id: 'SDA-9999', token: 'x' }), {}], ['tipo não permitido', p => p, { mimeType: 'text/html' }], ['maior que 8 MB', p => p, { data: Buffer.alloc(8 * 1024 * 1024 + 1).toString('base64') }], ['vazio', p => p, { data: '' }]])
  test(`C01 recusa comprovante: ${n}`, () => { const l = novaLoja(), p = pedir(l, it('Verde', 'GG')); assert.equal(l.post({ action: 'upload', ref: ref(p), file: { name: 'a.png', mimeType: 'image/png', data: 'AAAA', ...file } }).ok, false); assert.equal(l.arquivos.length, 0); assert.equal(l.linha(p.id)[10], 'Aguardando comprovante'); });
test('C02 reenviar comprovante não desfaz um pedido já Pago', () => {
  const l = novaLoja(), p = pedir(l, it('Verde', 'GG')); l.status(p.id, 'Pago'); l.post({ action: 'upload', ref: p, file: { name: 'a.pdf', mimeType: 'application/pdf', data: 'AAAA' } }); assert.equal(l.linha(p.id)[10], 'Pago');
});
