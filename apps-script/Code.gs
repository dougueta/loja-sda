/**
 * Loja das Camisas 2026 · Samba da Árvore
 * Cole este arquivo em Extensões > Apps Script da planilha "Pedidos Camisas 2026 · Samba da Árvore".
 * Preços, chave PIX e avisos ficam na aba Config da planilha: não precisa mexer aqui.
 */

const ABA_PEDIDOS = 'Pedidos';
const ABA_ITENS = 'Itens';
const ABA_CONFIG = 'Config';
const ABA_ESTOQUE = 'Estoque';
const NOME_PASTA = 'Comprovantes · Camisas 2026 SDA';

const TIPOS = {
  regata:   { nome: 'Regata NBA', tamanhos: ['P', 'M', 'G', 'GG', 'XG', 'G1', 'G2', 'G3'] },
  infantil: { nome: 'Infantil',   tamanhos: ['2', '4', '6', '8', '10', '12', '14', '16'] }
};
const MODELOS = ['Verde', 'Branca'];

/** Resposta JSON para o site (GitHub Pages). */
function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/** Pedidos e comprovantes vindos do site. */
function doPost(e) {
  try {
    const d = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (d.action === 'submit') { const r = submitOrder(d.order); r.ok = true; return json_(r); }
    if (d.action === 'upload') { return json_(uploadReceipt(d.ref, d.file)); }
    return json_({ ok: false, error: 'ação desconhecida' });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

/** Abre a loja (ou devolve a configuração para o site, com ?action=config). */
function doGet(e) {
  if (e && e.parameter && e.parameter.action === 'config') return json_(getConfig_());
  const cfg = JSON.stringify(getConfig_()).replace(/</g, '\\u003c');
  const html = HtmlService.createHtmlOutputFromFile('Index').getContent()
    .replace('/*CONFIG*/', 'window.SDA_CONFIG=' + cfg + ';');
  return HtmlService.createHtmlOutput(html)
    .setTitle('Camisas 2026 · Samba da Árvore')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/** Lê a aba Config. */
function getConfig_() {
  const rows = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ABA_CONFIG).getRange('A2:B20').getValues();
  const m = {};
  rows.forEach(function (r) { if (r[0]) m[String(r[0]).trim()] = r[1]; });
  const num = function (v) { return Number(String(v).replace(',', '.')) || 0; };
  return {
    pix: String(m['Chave PIX'] || '').trim(),
    nome: String(m['Nome do recebedor'] || 'SAMBA DA ARVORE'),
    cidade: String(m['Cidade do recebedor'] || 'SAO PAULO'),
    precos: {
      regata: num(m['Preço Regata NBA']),
      infantil: num(m['Preço Infantil'])
    },
    aberta: !/^n/i.test(String(m['Vendas abertas'] || 'SIM').trim()),
    whats: String(m['WhatsApp para dúvidas'] || ''),
    aviso: String(m['Aviso no topo da loja'] || ''),
    esgotados: esgotados_()
  };
}

/** Estoque inicial por cor, tipo e tamanho, usado só na criação da aba. Depois disso vale o que estiver na planilha. */
const ESTOQUE_INICIAL = {
  Branca: {
    regata:   { M: 9, G: 1, GG: 30, XG: 16, G1: 7, G3: 4 },
    infantil: { '16': 4 }
  },
  Verde: {
    regata:   { M: 6, G: 1, GG: 20, XG: 11, G1: 5, G3: 3 },
    infantil: { '16': 3 }
  }
};

/** Pedidos que ocupam estoque: os que existem na aba Pedidos e não estão como Cancelado ou Teste. */
function pedidosAtivos_(ss) {
  const ped = ss.getSheetByName(ABA_PEDIDOS), ativos = {};
  if (ped.getLastRow() < 2) return ativos;
  ped.getRange(2, 1, ped.getLastRow() - 1, 11).getValues().forEach(function (r) {
    if (r[0] && !/^(cancel|teste)/i.test(String(r[10]).trim())) ativos[String(r[0])] = true;
  });
  return ativos;
}

/** Lê a aba Estoque e calcula o disponível (estoque inicial menos os pedidos ativos). */
function estoque_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(ABA_ESTOQUE);
  if (!sh || sh.getLastRow() < 2) return [];
  const idDe = {};
  Object.keys(TIPOS).forEach(function (k) { idDe[TIPOS[k].nome] = k; });
  const linhas = sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues()
    .filter(function (r) { return r[0] !== '' && r[2] !== '' && idDe[String(r[1]).trim()]; })
    .map(function (r) {
      return { modelo: String(r[0]).trim(), tipo: idDe[String(r[1]).trim()], tam: String(r[2]).trim(), disp: Number(r[3]) || 0 };
    });
  const it = ss.getSheetByName(ABA_ITENS);
  const ativos = pedidosAtivos_(ss);
  const vend = it.getLastRow() > 1 ? it.getRange(2, 1, it.getLastRow() - 1, 7).getValues() : [];
  vend.forEach(function (v) {
    if (!ativos[String(v[0])]) return;
    const modelo = String(v[3]).trim(), tipo = idDe[String(v[4]).trim()], tam = String(v[5]).trim(), q = Number(v[6]) || 0;
    linhas.forEach(function (l) {
      if (l.tipo === tipo && l.tam === tam && (l.modelo === 'Ambas' || l.modelo === modelo)) l.disp -= q;
    });
  });
  return linhas;
}

/** Menu na planilha. */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Samba da Árvore').addItem('Criar aba Estoque', 'criarEstoque').addToUi();
}

/** Cria a aba Estoque. Rode uma vez. Se a aba já existir, não mexe em nada. */
function criarEstoque() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss.getSheetByName(ABA_ESTOQUE)) throw new Error('A aba Estoque já existe. Para recriar, renomeie a atual primeiro.');
  const dados = [];
  Object.keys(TIPOS).forEach(function (k) {
    MODELOS.forEach(function (m) {
      TIPOS[k].tamanhos.forEach(function (t) {
        dados.push([m, TIPOS[k].nome, t, ((ESTOQUE_INICIAL[m] || {})[k] || {})[t] || 0]);
      });
    });
  });
  const n = dados.length, fim = n + 1, sh = ss.insertSheet(ABA_ESTOQUE);
  sh.getRange(1, 1, 1, 7).setValues([['Modelo', 'Tipo', 'Tamanho', 'Estoque inicial', 'Vendido', 'Disponível', 'Situação']])
    .setFontWeight('bold').setBackground('#1E6B34').setFontColor('#FFFFFF');
  sh.getRange(2, 3, n, 1).setNumberFormat('@');
  sh.getRange(2, 1, n, 4).setValues(dados);
  const f = [];
  for (let r = 2; r <= fim; r++) {
    f.push([
      '=SUMPRODUCT((($A' + r + '="Ambas")+(Itens!$D$2:$D=$A' + r + ')>0)*(Itens!$E$2:$E=$B' + r + ')*(Itens!$F$2:$F&""=$C' + r + '&"")' +
        '*(COUNTIFS(Pedidos!$A$2:$A;Itens!$A$2:$A)>0)*(COUNTIFS(Pedidos!$A$2:$A;Itens!$A$2:$A;Pedidos!$K$2:$K;"cancel*")=0)' +
        '*(COUNTIFS(Pedidos!$A$2:$A;Itens!$A$2:$A;Pedidos!$K$2:$K;"teste*")=0);Itens!$G$2:$G)',
      '=D' + r + '-E' + r,
      '=IF(F' + r + '>0;"Disponível";"Esgotado")'
    ]);
  }
  sh.getRange(2, 5, n, 3).setFormulas(f);
  // Total fica ao lado da tabela, para não ser lido como mais um tamanho.
  sh.getRange('I1:K1').setValues([['Total inicial', 'Total vendido', 'Total disponível']]).setFontWeight('bold').setBackground('#B8652A').setFontColor('#FFFFFF');
  sh.getRange('I2:K2').setFormulas([['=SUM(D2:D)', '=SUM(E2:E)', '=SUM(F2:F)']]).setFontSize(14).setFontWeight('bold');
  sh.getRange('I4').setValue('Edite só a coluna D. Vendido e Disponível se atualizam sozinhos.');
  sh.getRange('I5').setValue('Pedido com status Cancelado ou Teste, ou apagado da aba Pedidos, devolve as peças.');
  sh.getRange(2, 4, n, 1).setBackground('#FFF4D6');
  sh.getRange(1, 3, fim, 5).setHorizontalAlignment('center');
  sh.setConditionalFormatRules([SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=$G2="Esgotado"')
    .setBackground('#F9DEDA').setFontColor('#A32A17').setRanges([sh.getRange(2, 1, n, 7)]).build()]);
  sh.setFrozenRows(1);
  sh.setColumnWidths(1, 7, 115);
  sh.setColumnWidths(9, 3, 130);
}

/** Lista "Cor|tipo|tamanho" do que acabou (sem mostrar quantidades). */
function esgotados_() {
  const out = [];
  estoque_().forEach(function (l) {
    if (l.disp > 0) return;
    (l.modelo === 'Ambas' ? MODELOS : [l.modelo]).forEach(function (m) { out.push(m + '|' + l.tipo + '|' + l.tam); });
  });
  return out;
}

/** Confere se o pedido cabe no estoque. */
function checaEstoque_(itens) {
  estoque_().forEach(function (l) {
    const pede = itens.filter(function (i) {
      return i.tipoId === l.tipo && i.tamanho === l.tam && (l.modelo === 'Ambas' || l.modelo === i.modelo);
    });
    const q = pede.reduce(function (a, i) { return a + i.qtd; }, 0);
    if (q > 0 && q > l.disp) {
      const i = pede[0];
      throw new Error(i.tipo + ' ' + i.modelo.toLowerCase() + ' ' + i.tamanho + (l.disp > 0 ? ' não tem estoque para essa quantidade' : ' esgotou') + '. Ajuste o pedido e tente de novo.');
    }
  });
}

/** Evita que um texto digitado vire fórmula na planilha. */
function txt_(v, max) {
  let s = String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max || 200);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
}

/** Recebe o pedido da loja e grava nas abas Pedidos e Itens. */
function submitOrder(o) {
  const cfg = getConfig_();
  if (!cfg.aberta) throw new Error('as vendas estão encerradas');
  if (!o || typeof o !== 'object') throw new Error('pedido vazio');
  const nome = txt_(o.nome, 80);
  const whats = String(o.whats || '').replace(/\D/g, '');
  const email = txt_(o.email, 80);
  const obs = txt_(o.obs, 300);
  if (nome.length < 3) throw new Error('faltou o nome');
  if (whats.length < 10 || whats.length > 11) throw new Error('WhatsApp inválido');
  if (!Array.isArray(o.itens) || !o.itens.length || o.itens.length > 30) throw new Error('pedido sem itens');

  const itens = o.itens.map(function (i) {
    const t = TIPOS[i.tipo];
    const qtd = Math.floor(Number(i.qtd));
    if (!t || MODELOS.indexOf(i.modelo) < 0 || t.tamanhos.indexOf(String(i.tamanho)) < 0 || !(qtd >= 1 && qtd <= 50)) {
      throw new Error('item inválido');
    }
    const preco = cfg.precos[i.tipo];
    return { tipoId: i.tipo, tipo: t.nome, modelo: i.modelo, tamanho: String(i.tamanho), qtd: qtd, preco: preco, sub: preco * qtd };
  });
  const pecas = itens.reduce(function (a, i) { return a + i.qtd; }, 0);
  const total = itens.reduce(function (a, i) { return a + i.sub; }, 0);
  const resumo = itens.map(function (i) { return i.qtd + 'x ' + i.tipo + ' ' + i.modelo.toLowerCase() + ' ' + i.tamanho; }).join('\n');

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    checaEstoque_(itens);
    const props = PropertiesService.getScriptProperties();
    const n = Number(props.getProperty('seq') || 0) + 1;
    props.setProperty('seq', String(n));
    const id = 'SDA-' + ('000' + n).slice(-4);
    const token = Utilities.getUuid();
    const agora = new Date();
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    const ped = ss.getSheetByName(ABA_PEDIDOS);
    const row = ped.getLastRow() + 1;
    const fone = '(' + whats.slice(0, 2) + ') ' + whats.slice(2, -4) + '-' + whats.slice(-4);
    ped.getRange(row, 1, 1, 13).setValues([[id, agora, nome, fone, email, obs, resumo, pecas, total, '', 'Aguardando comprovante', 'A combinar', '']]);
    ped.getRange(row, 2).setNumberFormat('dd/MM/yyyy HH:mm');
    const msg = encodeURIComponent('Oi ' + nome.split(' ')[0] + '! Aqui é do Samba da Árvore, sobre o seu pedido ' + id + ' das camisas 2026.');
    ped.getRange(row, 14).setRichTextValue(SpreadsheetApp.newRichTextValue().setText('Abrir conversa')
      .setLinkUrl('https://wa.me/55' + whats + '?text=' + msg).build());
    ped.getRange(row, 15).setValue(token);

    const it = ss.getSheetByName(ABA_ITENS);
    it.getRange(it.getLastRow() + 1, 1, itens.length, 9).setValues(itens.map(function (i) {
      return [id, agora, nome, i.modelo, i.tipo, i.tamanho, i.qtd, i.preco, i.sub];
    }));
    SpreadsheetApp.flush();
    return { id: id, token: token, total: total };
  } finally {
    lock.releaseLock();
  }
}

/** Guarda o comprovante no Drive e liga ao pedido. */
function uploadReceipt(ref, file) {
  if (!ref || !file || !file.data) throw new Error('arquivo vazio');
  if (!/^image\/|^application\/pdf$/.test(String(file.mimeType))) throw new Error('envie imagem ou PDF');
  const bytes = Utilities.base64Decode(file.data);
  if (bytes.length > 8 * 1024 * 1024) throw new Error('arquivo maior que 8 MB');

  const ped = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ABA_PEDIDOS);
  const hit = ped.getRange('A:A').createTextFinder(String(ref.id)).matchEntireCell(true).findNext();
  if (!hit) throw new Error('pedido não encontrado');
  const row = hit.getRow();
  if (String(ped.getRange(row, 15).getValue()) !== String(ref.token)) throw new Error('pedido não confere');

  const ext = (String(file.name).match(/\.[A-Za-z0-9]{2,5}$/) || [''])[0];
  const nomeCliente = String(ped.getRange(row, 3).getValue()).slice(0, 40);
  const blob = Utilities.newBlob(bytes, file.mimeType, ref.id + ' - ' + nomeCliente + ext);
  const arq = pasta_().createFile(blob);

  ped.getRange(row, 10).setRichTextValue(SpreadsheetApp.newRichTextValue().setText('Ver comprovante').setLinkUrl(arq.getUrl()).build());
  const st = ped.getRange(row, 11);
  if (st.getValue() === 'Aguardando comprovante') st.setValue('Conferir pagamento');
  return { ok: true };
}

/** Pasta dos comprovantes no Drive (criada na primeira vez). */
function pasta_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('pasta');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const p = DriveApp.createFolder(NOME_PASTA);
  props.setProperty('pasta', p.getId());
  const cfg = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ABA_CONFIG);
  const cel = cfg.createTextFinder('Pasta dos comprovantes').matchEntireCell(true).findNext();
  if (cel) cfg.getRange(cel.getRow(), 2).setRichTextValue(SpreadsheetApp.newRichTextValue().setText('Abrir pasta').setLinkUrl(p.getUrl()).build());
  return p;
}

/** Rode uma vez pelo editor (botão Executar) para autorizar e criar a pasta antes de publicar. */
function configurar() {
  const ped = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ABA_PEDIDOS);
  ped.getRange(1, 15).setValue('token (não mexer)');
  ped.hideColumns(15);
  pasta_();
  Logger.log('Tudo pronto. Agora publique em Implantar > Nova implantação > App da Web.');
}
