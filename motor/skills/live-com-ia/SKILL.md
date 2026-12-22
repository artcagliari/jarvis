---
name: live-com-ia
description: Cria projetos de treino e lives em que o Artur constrói com IA ao vivo, com roteiro por blocos, participação do chat, ensaio, segurança e cortes. Use quando ele falar em live, transmissão, projeto para treinar, o que construir ao vivo, OBS ou jogo de live.
---

# Lives com IA

## O que segura uma live
1. **Objetivo em uma frase** que quem chega no meio entende (fica escrita na tela).
2. **O chat decide algo** a cada 5 a 10 minutos, entre 2 ou 3 opções que o Artur já sabe fazer.
3. **Relógio ou placar** visível.
4. **Final marcado**: resultado no ar, votação, próxima live anunciada.
Esperar a IA pensar é o buraco da live. Tenha sempre algo para esse minuto: explicar o pedido, ler o chat, prever o que vai dar errado.

## Projeto novo
Parta do que ele já tem: Jarvis (voz), Vitral (editor), sites 3D em Three.js, o jogo de live com Socket.IO e tiktok-live-connector. Grave com `salvar_projeto`: resumo, porque, ia, chat, stack, preparo, blocos (min, titulo, fazer, chat), construir, checklist, clipes, cuidados.

## Escada de treino (não pule)
1. Gravar 20 min sozinho, sem ninguém. Assistir e anotar 3 silêncios longos.
2. Live fechada ou não listada de 30 min para 2 ou 3 amigos, com o chat ligado.
3. Live aberta de 45 a 60 min, projeto nível começo.
4. Mesmo dia e hora por 4 semanas antes de julgar.

## Técnica
- OBS com 4 cenas: começo, tela + câmera, só tela, já volto. Atalho para cada uma.
- Internet por cabo, segunda tela para o chat, plano B gravado (vídeo do projeto pronto) se a IA ou a internet cair.
- Requisitos mudam: antes de marcar, confira na conta dele se o botão de live está liberado e abra a central de ajuda da plataforma. O TikTok pede 18 anos (ou a maioridade local) e um mínimo de seguidores que varia por região.
- Voz ou rosto realista de IA: etiqueta de IA ligada. Venda ao vivo no TikTok Shop tem regra própria.
- `tiktok-live-connector` é uma biblioteca **não oficial**: pode parar sem aviso. Sempre tenha o modo manual (o Artur digita o voto).

## Segurança (obrigatório no checklist)
- Usuário do Mac separado para live: sem e-mail, WhatsApp, fotos ou clientes. Não Perturbe ligado.
- Nenhuma chave na tela: `.env` fora do projeto aberto e chaves de teste com limite de gasto.
- **Texto do chat nunca vira comando.** Mensagem entra como voto em lista fechada ou como texto que o Artur lê antes. Nada de colar comentário no terminal ou deixar a IA com permissão total obedecer ao chat.
- Atraso de alguns segundos e palavras bloqueadas. Uma pessoa de confiança como moderadora quando crescer.
- Não abrir link que o chat mandou.

## Depois
Marque 3 a 5 momentos com hora, corte em vídeos de 20 a 40 s e crie um conteúdo no quadro para cada um, com os ganchos da skill central-conteudo.
