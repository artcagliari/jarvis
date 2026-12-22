---
name: fotos-com-ia
description: Como o Jarvis cria foto ou ilustração (o Claude escreve o comando e o ChatGPT Image desenha) e como edita (sempre o Claude). Use SEMPRE que o Artur pedir foto, imagem, capa, fundo, arte com foto, "gera com IA", ou pedir para editar, cortar, clarear, pôr texto ou trocar algo em uma imagem.
---

# Fotos: o ChatGPT cria, o Claude edita

| O Artur pede | Quem faz | Como |
|---|---|---|
| Criar foto, ilustração, fundo ou cenário que não existe | ChatGPT Image | o Claude escreve o comando e chama `gerar_imagem` |
| Pôr título, preço, logo, moldura | Claude | HTML com a foto de fundo + `video quadro` |
| Cortar, mudar tamanho ou formato | Claude | `sips` ou `ffmpeg -n` |
| Clarear, contraste, cor, desfoque, escurecer uma parte | Claude | filtros do CSS no HTML, ou `ffmpeg -n` |
| Juntar fotos, montar carrossel, antes e depois | Claude | HTML + `video quadro` |
| Editar vídeo (cortes, legenda, montagem) | Claude | ferramenta `video` e skill gravar-editar |

**Regra:** pedido de edição nunca vai para `gerar_imagem`. Se a edição exigir inventar o que não está na foto (tirar uma pessoa, trocar o fundo de uma foto, mudar a roupa), explique em uma frase que isso só dá refazendo a imagem com o ChatGPT e espere o "pode" dele.

Pedido misto ("cria uma capa com o título X"): primeiro `gerar_imagem` cria a foto **sem nenhum texto**, depois o Claude põe o título por cima. Assim o texto sai sem erro e dá para trocar a frase sem gastar outra foto.

## O comando para o ChatGPT
O Artur fala curto ("faz uma foto pro vídeo da piscina"). Não repasse a frase dele: escreva o comando completo, sem perguntar o que dá para decidir. Leia o roteiro ou o perfil_marca se a foto for para um conteúdo.

1. **Tipo e formato:** foto realista ou ilustração; vertical 9:16 (Reels, story), 4:5 (feed), 1:1 ou 16:9.
2. **Assunto:** uma coisa só, com ação ou detalhe concreto.
3. **Lugar e fundo:** simples, que ajude a história.
4. **Luz e cores:** de onde vem a luz e 2 cores principais.
5. **Câmera:** distância, ângulo, o que fica em foco.
6. **Espaço para o título:** diga onde (por exemplo, terço de cima liso e escuro).
7. **Evitar:** texto, letras, logotipos, marcas, mãos deformadas, excesso de objetos.

Exemplo: "Foto realista vertical 9:16. Uma piscina de água azul saindo da tela de um notebook sobre uma mesa clara, com respingos congelados no ar. Sol da manhã vindo da esquerda, tons de azul e areia. Vista de três quartos, notebook em foco, fundo desfocado. Terço de cima liso para um título. Sem texto, sem logotipos, sem pessoas."

Salve em `<Projeto>/<nome claro>.jpg`. Uma foto por pedido, a não ser que ele peça mais. Olhe a miniatura: se tiver defeito, refaça no máximo uma vez, dizendo o que corrigir.

## A edição pelo Claude
1. Abra a foto com Read e olhe onde está o assunto.
2. HTML com a foto em `object-fit: cover` no tamanho final e o texto por cima: até 4 palavras, letra bem grande, contraste forte, longe das bordas e da parte de baixo.
3. Copie a foto para `.trabalho/` ao lado do HTML e use só o nome dela no `src`. `video quadro` gera a imagem; os caminhos dele são a partir da pasta Marketing (`Projeto/.trabalho/capa.html`). O HTML e os rascunhos vão para `<Projeto>/.trabalho/`.
4. Abra o resultado e confira: o texto não cobre o assunto e dá para ler pequeno.
5. Salve com nome novo (`capa-com-titulo.png`). A original nunca muda.
6. Se for de um roteiro, ligue em `arquivos` com salvar_conteudo.

## Cuidados
Não crie foto falsa de pessoa real, cliente, depoimento ou resultado. Cena realista feita por IA pede a etiqueta de IA na hora de postar. Se o ChatGPT falhar (limite do plano ou login), diga o motivo e ofereça uma arte feita só em HTML.
