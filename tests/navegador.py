"""Testes da loja no Chrome, contra o servidor local. Uso: python tests/navegador.py
Precisa de: pip install playwright opencv-python, e Google Chrome instalado."""
import atexit, json, os, subprocess, sys, tempfile, time, traceback, urllib.parse, urllib.request
import cv2
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); U = 'http://127.0.0.1:8799'; TMP = tempfile.mkdtemp()
sv = subprocess.Popen(['node', os.path.join(AQUI, 'servidor-local.mjs')], stdout=subprocess.PIPE, text=True); atexit.register(sv.kill); sv.stdout.readline()
def srv(p, **k): return json.load(urllib.request.urlopen(U + '/' + p + ('?' + urllib.parse.urlencode(k) if k else '')))
def comprar(modelo='Verde', tam='G', qtd=1):
    r = urllib.request.Request(U + '/api', json.dumps(dict(action='submit', order=dict(nome='Outra Pessoa', whats='11988888888', itens=[dict(tipo='regata', modelo=modelo, tamanho=tam, qtd=qtd)]))).encode())
    return json.load(urllib.request.urlopen(r))
class Loja:
    def __init__(s, b, larg=1280, relogio=False):
        s.ctx = b.new_context(viewport=dict(width=larg, height=900)); s.p = s.ctx.new_page(); s.erros = []
        s.p.on('pageerror', lambda e: s.erros.append(str(e))); s.relogio = relogio
        if relogio: s.p.clock.install()
        s.abrir()
    def abrir(s):
        s.p.goto(U)
        if s.relogio: s.p.wait_for_timeout(300); s.p.clock.run_for(3000)
        s.p.wait_for_selector('#loader', state='detached', timeout=15000)
    def cor(s, c): s.p.click(f'#optCor [data-c={c}]')
    def tipo(s, t): s.p.click(f'#optTipo [data-t={t}]')
    def tam(s, z): s.p.click(f'#optTam [data-z="{z}"]')
    def add(s): s.p.click('#btnAdd')
    def tams(s): return s.p.eval_on_selector_all('#optTam button', 'x=>x.map(e=>e.textContent+(e.disabled?"x":""))')
    def enviar(s):
        s.p.fill('#nome', 'Pessoa Teste'); s.p.fill('#whats', '11999999999'); s.p.click('#btnSend')
    def pagou(s): s.p.wait_for_selector('#pagar:not(.hide)'); return s.p.locator('#pId').text_content()
    def erro(s):
        s.p.wait_for_function("document.querySelector('#formErr').textContent"); return s.p.locator('#formErr').text_content()
    def passa(s, seg): s.p.clock.run_for(seg * 1000); s.p.wait_for_timeout(400)
T = []
def cenario(f): T.append(f); return f
ADULTO = ['M', 'G', 'GG', 'XG', 'G1', 'G3']

@cenario
def N01_tamanhos_por_cor_e_tipo(b):
    l = Loja(b)
    for c in ('Verde', 'Branca'):
        l.cor(c); l.tipo('regata'); assert l.tams() == ADULTO, l.tams()
        l.tipo('infantil'); assert l.tams() == ['16'], l.tams()
    assert not l.erros, l.erros
@cenario
def N02_fotos_frente_e_costas(b):
    l = Loja(b)
    for c in ('Verde', 'Branca'):
        l.cor(c)
        for lado in ('frente', 'costas'):
            l.p.click(f'[data-l={lado}]'); l.p.wait_for_function("(()=>{const i=document.querySelector('#stShirt');return i.complete&&i.naturalWidth>0})()")
            assert f'{c.lower()}-{lado}' in l.p.get_attribute('#stShirt', 'src')
@cenario
def N03_compra_completa_com_comprovante(b):
    l = Loja(b); l.tam('GG'); l.add(); l.enviar(); i = l.pagou()
    assert '89,99' in l.p.locator('#pTot').text_content()
    f = os.path.join(TMP, 'comp.png'); cv2.imwrite(f, __import__("numpy").zeros((20, 20, 3), "uint8")); l.p.set_input_files('#file', f); l.p.click('#btnUp'); l.p.wait_for_selector('#doneCard:not(.hide)')
    ped = srv('_dados')['Pedidos'][1]; assert ped[0] == i and ped[10] == 'Conferir pagamento', ped
    assert not l.erros, l.erros
@cenario
def N04_qr_code_confere_com_copia_e_cola(b):
    for larg in (360, 1280):
        l = Loja(b, larg); l.tam('GG'); l.add(); l.enviar(); l.pagou(); l.p.wait_for_selector('#qr img'); f = os.path.join(TMP, 'qr.png'); l.p.locator('#qr').screenshot(path=f)
        cc = l.p.locator('#pCc').text_content(); assert cv2.QRCodeDetector().detectAndDecode(cv2.imread(f))[0] == cc
        assert '540589.99' in cc and '0503***' in cc and 'loja@exemplo.com' in cc; l.ctx.close(); srv('_novo')
@cenario
def N05_duas_pessoas_mesma_ultima_peca(b):
    x, y = Loja(b), Loja(b)
    for l in (x, y): l.tam('G'); l.add()
    x.enviar(); x.pagou(); y.enviar(); assert 'esgotou' in y.erro(); assert len(srv('_dados')['Pedidos']) == 2
@cenario
def N06_tela_aberta_atualiza_sozinha(b):
    l = Loja(b, relogio=True); l.tam('G'); comprar(); l.passa(31)
    assert 'Gx' in l.tams(), l.tams(); assert 'acabou de esgotar' in l.p.locator('#toast').text_content()
@cenario
def N07_item_no_carrinho_que_esgotou_bloqueia_envio(b):
    l = Loja(b, relogio=True); l.tam('G'); l.add(); comprar(); l.passa(31)
    assert 'Esgotou' in l.p.locator('#lines em').text_content(); l.enviar(); assert 'esgotou' in l.erro(); assert len(srv('_dados')['Pedidos']) == 2
@cenario
def N08_tamanho_some_quando_acaba_nas_duas_cores(b):
    comprar('Verde'); l = Loja(b); assert 'Gx' in l.tams(); l.cor('Branca'); assert 'G' in l.tams()
    comprar('Branca'); l.abrir(); assert 'G' not in l.tams() and 'Gx' not in l.tams()
@cenario
def N09_cancelar_pedido_libera_tamanho(b):
    i = comprar()['id']; l = Loja(b, relogio=True); assert 'Gx' in l.tams(); srv('_status', id=i, s='Cancelado'); l.passa(31); assert 'G' in l.tams(), l.tams()
@cenario
def N10_trocar_para_cor_esgotada_avisa(b):
    comprar('Branca'); l = Loja(b); l.tam('G'); l.cor('Branca'); assert 'esgotado na cor branca' in l.p.locator('#toast').text_content()
@cenario
def N11_carrinho_soma_altera_e_sobrevive_a_recarregar(b):
    l = Loja(b); l.tam('GG'); l.add(); l.cor('Branca'); l.tipo('infantil'); l.tam('16'); l.add(); assert '139,98' in l.p.locator('#tot').text_content()
    l.p.click('[data-p="0"]'); l.abrir(); assert '229,97' in l.p.locator('#tot').text_content()
    l.p.click('[data-m="1"]'); assert '179,98' in l.p.locator('#tot').text_content()
@cenario
def N12_validacao_do_formulario(b):
    l = Loja(b); l.p.click('#btnSend'); assert 'nome' in l.p.locator('#f-nome .e').text_content(); assert 'DDD' in l.p.locator('#f-whats .e').text_content()
    l.add(); assert 'Escolha o tamanho' in l.p.locator('#toast').text_content(); l.enviar(); assert 'pelo menos uma regata' in l.erro(); assert len(srv('_dados')['Pedidos']) == 1
@cenario
def N13_loja_fechada(b):
    srv('_conf', k='Vendas abertas', v='NÃO'); l = Loja(b); assert 'Vendas encerradas' in l.p.locator('#loja').text_content()
@cenario
def N14_servidor_fora_do_ar_nao_perde_o_carrinho(b):
    l = Loja(b); l.tam('GG'); l.add(); srv('_falhar', v=1); l.enviar(); assert 'Não deu para enviar' in l.erro(); assert '1 peça' in l.p.locator('#cnt').text_content()
    srv('_falhar', v=0); l.p.click('#btnSend'); l.pagou(); assert len(srv('_dados')['Pedidos']) == 2
@cenario
def N15_clique_duplo_gera_um_pedido_so(b):
    l = Loja(b); l.tam('GG'); l.add(); l.p.fill('#nome', 'Pessoa Teste'); l.p.fill('#whats', '11999999999'); l.p.evaluate("document.querySelector('#btnSend').click();document.querySelector('#btnSend').click()"); l.pagou(); time.sleep(.5); assert len(srv('_dados')['Pedidos']) == 2
@cenario
def N16_celular_sem_rolagem_lateral(b):
    for larg in (320, 360, 390, 768):
        l = Loja(b, larg); w = l.p.evaluate('document.documentElement.scrollWidth'); assert w <= larg, (larg, w); l.ctx.close()
@cenario
def N17_recarregar_na_tela_de_pagamento_mantem_o_pedido(b):
    l = Loja(b); l.tam('GG'); l.add(); l.enviar(); i = l.pagou(); l.abrir()
    assert l.p.locator('#pagar').is_visible() and l.p.locator('#pId').text_content() == i, 'recarregou e perdeu o QR Code e o envio do comprovante'
    f = os.path.join(TMP, 'c2.png'); cv2.imwrite(f, __import__('numpy').zeros((20, 20, 3), 'uint8')); l.p.set_input_files('#file', f); l.p.click('#btnUp'); l.p.wait_for_selector('#doneCard:not(.hide)')
    assert srv('_dados')['Pedidos'][1][10] == 'Conferir pagamento'; l.abrir(); assert l.p.locator('#loja').is_visible()
@cenario
def N18_sair_do_pagamento_e_fazer_outro_pedido(b):
    l = Loja(b); l.tam('GG'); l.add(); l.enviar(); l.pagou(); l.p.click('#btnVolta'); l.abrir(); assert l.p.locator('#loja').is_visible()
    l.tam('M'); l.add(); l.enviar(); l.pagou(); assert len(srv('_dados')['Pedidos']) == 3

ok = 0
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome')
    for f in T:
        srv('_novo')
        try: f(b); ok += 1; print('PASSOU', f.__name__)
        except Exception as e: print('FALHOU', f.__name__, '->', type(e).__name__, str(e)[:300], 'linha', traceback.extract_tb(e.__traceback__)[1 if len(traceback.extract_tb(e.__traceback__)) > 1 else 0].lineno)
        for c in b.contexts: c.close()
print(f'{ok} de {len(T)}'); sys.exit(ok != len(T))
