# Cenários de teste da loja

Rodam contra uma planilha de mentira, com o `Code.gs` e o `index.html` deste repositório. Não criam pedidos reais.
Eles testam o código do repositório; a versão implantada no Apps Script precisa ser a mesma.

    node --test tests/servidor.test.mjs
    python tests/navegador.py

## Estoque (E): ninguém compra a mesma peça duas vezes
| Cenário | Dado | Quando | Então |
|---|---|---|---|
| E01 | Loja recém-aberta | consulto o estoque | 120 peças, só tamanhos da tabela à venda |
| E02, N05 | Última G verde | duas pessoas enviam o pedido | a 1ª leva; a 2ª recebe "esgotou" e nada é gravado |
| E03 | G verde esgotada | alguém pede G branca | aceita |
| E04 | Pedido aguardando, em conferência, com problema ou pago | alguém tenta a mesma peça | recusa: a peça segue presa |
| E05, N09 | Pedido segurando a última peça | mudo para Cancelado | a peça volta à venda |
| E06 | Pedido na planilha | apago da aba Pedidos | a peça volta à venda |
| E07, N03 | Pedido feito | a pessoa anexa o comprovante | vira "Conferir pagamento" e a peça segue presa |
| E08, E09 | Pedido maior que o saldo, mesmo dividido em linhas | envia | recusa o pedido inteiro |
| E10 | Todas as combinações | vendo até o fim | exatamente 120 vendas |
| E11 | Um pedido foi recusado | outra pessoa compra | funciona (a trava não fica presa) |
| E12 | Tamanho esgotado | aumento o estoque na planilha | reabre |
| N06, N07 | Loja já aberta na tela | a peça esgota | em até 30 s desabilita, avisa e bloqueia o item do carrinho |
| N08 | Tamanho | acaba em uma cor / nas duas | fica riscado / some |

## Pedido e preço (P)
P01 preço vem da planilha, não do navegador. P02 mudança de preço vale só para pedidos novos. P03, N13 loja fechada. P04 números únicos. P05 dados certos na planilha. N11 carrinho. N14 servidor fora do ar. N15 clique duplo.

## Pagamento e comprovante (C)
C01 recusa comprovante inválido. C02 reenvio não desfaz "Pago". N04 QR Code lido e igual ao copia e cola. N17 recarregar a página não perde o pagamento. N18 sair e fazer outro pedido.

## Segurança e tela (V, N)
V01 pedidos inválidos. V02 fórmulas. V03 envio corrompido. N01 tamanhos por cor. N02 fotos. N10 troca de cor. N12 formulário. N16 celular.

## Conferir à mão
Pagar um Pix real pelo QR e mudar um status na planilha verdadeira.
