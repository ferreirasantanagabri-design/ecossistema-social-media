> **Aprovação com opções sem se perder (30/12/2026):** selecionar a
> opção NÃO aprova — o portal diz isso, rola até o botão verde de
> confirmar, guarda a escolha no aparelho ao fechar/reabrir o link,
> mostra erro dentro do card (nunca só no topo) e só comemora depois
> de reler o servidor com o post fora da fila. Gestor atualiza sino,
> status e vencedora sem F5 (polling 10s + aviso do push com o app
> aberto); sino e push mostram a opção vencedora (atividade grava a
> vencedora — rodar o SQL cumulativo atualizado).
>
> **Editor Novo post equilibrado (29/12/2026, vídeo do Gabriel):** o
> modal do editor usa a largura (até 1180px), formulário e preview
> dividem o espaço em duas colunas e a preview ocupa a direita
> inteira na proporção do formato/preset, acompanhando a rolagem.
> CTA inteiro (o recolher Hashtags/CTA cortava o campo) e link do
> Canva com altura normal, sem achatamento.
>
> **Configurações em submenus (29/12/2026):** Configurações ganhou
> subáreas no mesmo segmented de Clientes — Geral (ordem dos menus,
> layout da Início, barra inferior, versículo do dia, ícones),
> Cliente (Visualização do Cliente), Textos (textos padrão),
> Conteúdo (presets de dimensionamento), Aparelhos (sessões e
> push), Automações e Espaço (gestão/limpeza do Supabase). Nenhuma
> função ou dado saiu; link antigo de Automações e
> ?view=configuracoes&config=<subárea> caem na subárea certa.
>
> **Kanban acabamento (28/12/2026, vídeo do Gabriel):** extremidades
> do board inteiras (sem margem negativa nem overflow recortando o
> anel/sombra da coluna focada, respiro interno, raio completo),
> scrollbar da coluna discreta de 4px que só aparece no hover/foco
> e transição de foco sem ghosting (saiu a animação de opacidade
> dos filhos a cada troca). Sem rolagem horizontal; dinâmica de
> foco (selecionada + vizinhas) intacta.
>
> **Kanban estilo Gestão de tarefas (28/12/2026):** o Kanban do
> Planejamento virou board com rolamento horizontal (autorizado por
> Gabriel só aqui): colunas de etapa com ícone colorido, nome,
> contagem e linha da cor da etapa; Ideia e Publicado nascem
> recolhidas nas laterais (rótulo vertical, clique expande; qualquer
> coluna recolhe pelo cabeçalho e continua recebendo arrastar).
> Cards ricos: miniatura real da arte (Canva via thumbnail oEmbed,
> imagem direta, tile CapCut/vídeo), cliente com logo/iniciais,
> redes com ícone, formato, data (atrasado em vermelho) e selo de
> opções/vencedora. Sem responsável inventado (o post não tem esse
> campo). Arrastar perto da borda do board rola pro lado; CRM,
> Cliente em foco e drag de etapa intactos.
>
> **Prévia do link com a logo do cliente (23/12/2026):** ao colar o
> link de aprovação no WhatsApp, a prévia (Open Graph) mostra a logo
> daquele cliente — logo da área do cliente se houver, senão a
> principal — composta no servidor em PNG 1200×630 na cor sólida do
> cliente (ou na cor de fundo da logo, se escolhida), com nome do
> cliente e "Portal de Aprovação"; SVG é rasterizado (WhatsApp não
> aceita SVG). Título da prévia: "Portal de Aprovação · {cliente}".
> Token inválido/sem logo cai numa prévia genérica, sem vazar dados.
> O WhatsApp cacheia a prévia por URL: link novo nasce certo, link já
> compartilhado pode manter a prévia antiga. Correção (23/12): a
> identidade do cliente no servidor é lida por REST direto com retry
> (o supabase-js no servidor falhava e a prévia saía genérica "PD"),
> prévia genérica não cacheia e a imagem OG é versionada (?v=2).
> Causa final provada nos logs (23/12): o texto padrão com negrito
> em volta do link (*{{link}}*) fazia o WhatsApp incluir o "*" final
> no endereço — token com "*" grudado = APPROVAL_LINK_INVALID e
> prévia genérica, mesmo com link válido. Correção: token é limpo
> nas bordas no servidor e no portal (src/lib/approvalToken.ts), a
> formatação em volta de {{link}} some ao renderizar a mensagem e a
> imagem OG subiu pra ?v=3. Gabriel não precisa fazer nada.
>
> **Contratos e Orçamentos unificados + miniatura real do Canva
> (23/12/2026):** menu único "Contratos e Orçamentos" (reordenável no
> desktop, configurável no mobile; ordens salvas com os itens antigos
> migram sem quebrar) com subseções internas Contratos | Orçamentos —
> CRUD, modelo personalizável, imprimir/PDF/compartilhar e ícones
> diferenciados intactos, dados existentes preservados; rotas antigas
> `?view=contratos`/`?view=orcamentos` caem na subseção certa. Nas
> listas (Postagens e banner do dia do Planejamento), a miniatura de
> post com link Canva mostra a arte real da primeira página
> pré-carregada (thumbnail oficial via oEmbed, lazy ao aproximar da
> tela, sem iframe na lista — mobile anti-crash intacto); placeholder
> só enquanto carrega ou sem link. Preview continua igual.
>
> **Textos padrão editáveis (22/12/2026):** em Configurações →
> "Textos padrão — aprovação e cobrança", Gabriel digita o texto de
> aprovação e o de cobrança/lembrete e salva — permanece no banco
> (linha reservada em `automations`, sem SQL novo, vale em todos os
> aparelhos) até ele digitar outra coisa, com restaurar padrão
> discreto. Variáveis automáticas `{{cliente}}`, `{{link}}`,
> `{{quantidade}}` e `{{conteudos}}` (lista detalhada). Os textos
> montam a mensagem pronta do link, o texto de aprovação detalhado e
> os botões "Copiar texto de cobrança" (modal do link) e "Cobrar"
> (fila de aprovação). Nada é enviado a cliente sem ação dele.
>
> **Push invertido (22/12/2026):** a pedido de Gabriel, a
> notificação de aprovação/ajuste agora tem título "Kaules Studio"
> e o nome do cliente em linha própria no corpo, antes do texto
> exato (✅ aprovado / ⚠️ ajuste). Manifest e apple title também
> "Kaules Studio", pro iOS não duplicar "from Kaules Studio" —
> app já instalado com outro nome pode precisar ser reinstalado
> (e o push reativado) pra casar.
>
> **Cofre Criativo fora da interface (22/12/2026):** a pedido de
> Gabriel, o Cofre saiu da sidebar desktop, da barra/Mais mobile,
> das listas de reordenação e da home; `?view=cofre` cai no Início.
> Dados/assets e a seção seguem preservados no código — reversível.
>
> **Senhas e Acessos (22/12/2026):** menu próprio (reordenável no
> desktop, configurável na barra/Mais do mobile, respeita o Cliente em
> foco) com os acessos das redes de cada cliente — Instagram, TikTok,
> LinkedIn, YouTube, Shorts, Facebook, E-mail ou Outro — login/@,
> senha, e-mail associado e observação/2FA opcionais. Senha sempre
> mascarada, mostrar/ocultar e copiar por item. Persistência em
> `assets` kind 'Acesso' (RLS do gestor autenticado, cascade com o
> cliente, sem SQL novo e sem localStorage); o bundle do portal só
> seleciona Roteiro/Captação, então acesso nunca vai pra área do
> cliente, documentos, push ou logs, e fica fora do Cofre. Limite
> honesto: sem chave de criptografia no código, a proteção é o login
> do gestor + RLS do Supabase.
>
> **Ajuste/aprovação dentro da tela cheia do portal (22/12/2026):**
> "Solicitar Ajuste" na tela cheia (desktop) NÃO fecha nem redireciona
> pro card — abre o modo ajuste ali mesmo: clicar na arte marca pins
> numerados por página (recado opcional por ponto, remover pelo × ou
> no pin), comentário geral e "Enviar ajuste" vermelho enviam da tela
> cheia; "Voltar" retorna aos botões sem sair. "Aprovar Post" aprova
> dali com observação opcional. Só fecha depois de concluir, com
> confirmação na própria tela cheia; erro (ex.: observação antes do
> SQL) aparece ali sem perder texto nem pins. Mobile segue decidindo
> no card (sem barra tampando a arte).
>
> **Nitidez das logos — diagnóstico avançado (22/12/2026):** causa
> raiz do serrilhamento não era CSS: o "SVG" da Kaules é raster
> embutido com máscara/filtro (não vetor) e o navegador reduzindo
> 1035/1080px direto pro tamanho pequeno (136/78/38px) aliasa os
> traços finos. Correção comprovada por medição no Chromium
> (MAE vs referência Lanczos): variantes pré-reduzidas com Lanczos
> via srcset na logo Kaules completa/navy (-272/-312/-408/-468) e
> abreviada (-186) — erro cai de 2,55→1,10 (DPR1), 1,27→0,08
> (DPR2), 0,99→0,06 (DPR3) na completa 136px; abreviada 38×62 de
> 4,27→2,59 (DPR1) e 8,05→0,07 (DPR3). Logo do cliente
> transparente/circular ganha cópia de exibição 384px reduzida em
> etapas (cache v5), desenho intacto sem moldura. Ícones SVG:
> tamanhos inteiros e stroke proporcional — serrilhamento em
> 14–16px/DPR1 é limite óptico do pixel, sem correção sem mudar o
> desenho. Nenhuma dimensão/posição/layout mudou.
>
> **Comentário para o cliente (22/12/2026):** no editor do post (todos
> os formatos), seletor "Comentário para o cliente?" Sim/Não
> pré-selecionado em Não, no padrão do "Possui Roteiro?". Sim abre o
> campo do comentário acerca do conteúdo, que aparece no portal como
> bloco sólido "Comentário" no card (coluna direita no
> desktop, abaixo da arte no mobile). Não = não aparece, texto
> preservado ao alternar. Sem SQL novo no gestor (item técnico do
> checklist, `src/lib/clientComment.ts`); como o bundle já leva o
> checklist, o comentário chega ao portal mesmo antes do SQL
> cumulativo — só o check "Comentário" da Visualização do
> Cliente depende dele para valer no link.
>
> **Páginas do Canva automáticas (22/12/2026):** ao colar/trocar o
> link do Canva no editor, o sistema detecta o nº de páginas do
> design (bootstrap do embed, via `/api/resolve-canva?pages=1`) e
> preenche "Qtd. de páginas/slides", com aviso discreto na dica.
> Ajuste manual não é sobrescrito até trocar o link; sem detecção
> (link privado/falha), mantém o valor atual. Teto de 20 páginas.
> Título do bloco no portal é só "Comentário" (pedido do Gabriel).
>
> **Preview sempre em arte limpa (21/12/2026, decisão final do
> Gabriel — "batido o martelo"):** removidos o alternador
> Arte limpa/Mockup e as pílulas de redes da preview; a visualização
> (editor, gestor e portal) é só arte limpa na proporção do formato,
> ocupando 100% da largura da preview (sem tetos antigos nem vazio
> em cima), sem distorcer/cortar. Redes constam no campo REDES e nos
> detalhes do portal.
>
> **Portal sólido no hex do cliente (21/12/2026):** banner primário e
> guia "Como decidir por aqui" com cor SÓLIDA apenas do hex estabelecido
> do cliente, sem degradê/mistura nem círculos de brilho; abas, indicador
> ativo, barra de progresso, painel de decisão, tiles e legenda vazia
> também sem degradê na cor do cliente (tons chapados legíveis claro/escuro).
> O banner primário NÃO fica fixo (correção 21/12, Gabriel): o portal
> rola como página inteira e o banner sai da frente conforme o cliente
> desce, melhorando a visibilidade (mobile segue contínuo até o topo no
> início, com safe-area, e rola junto). Sem container de rolagem
> travado; conteúdo centralizado só pelo padding (antes width+padding
> centralizavam duas vezes, espremendo o desktop); layout desktop
> 1180px restaurado, rolagem provada.
>
> **Logo do cliente — moldura primeiro (19/12/2026):** modelo do
> Gabriel: a MOLDURA é a primeira camada, a principal; a foto/logo
> fica na segunda camada, encaixada naturalmente dentro da moldura
> (cover, centrada, sem escala de erosão, sem distorção). Só logo
> COM FUNDO opaco (ex.: West Garden) ganha moldura de cantos
> arredondados; a detecção por imagem (canvas + cache) calibra o
> raio DA MOLDURA pra casar/superar levemente a curva da forma do
> arquivo, e o branco dos cantos fica fora da moldura, sem linha.
> Transparente/circular/irregular (Big) fica intacta, sem moldura.
> No cadastro, xadrez só pra transparente de verdade — logo com
> fundo preenche o preview sem xadrez vazando nos cantos. Vale em
> portal, mockups/Stories, Cliente em foco, seletores, Clientes/CRM,
> fila/modal e cadastro.
>
> **Canva mobile otimizado de verdade (16/12/2026, noite):** no celular o
> preview/portal usa **um único iframe** do Canva por post — trocar de
> página muda só o hash da URL e o player navega internamente, sem pool de
> iframes vivos, sem remontar e sem crash ao arrastar na tela cheia
> (provado no design real de Stories, 5 páginas). Tela cheia mobile sem
> backdrop em portal (ele pintava acima da arte e a tela ficava preta só
> com título/X; o fundo preto vem do box-shadow da própria arte), Stories
> 9:19.5 na largura certa, supersampling mobile constante 2x (sem salto
> pra 3x ao abrir a tela cheia) e o aviso de compartilhamento só aparece
> se a arte realmente não carregar. Desktop intocado (pool amplo segue).
>
> **Refinamentos desktop (16/12/2026):** dropdown **Cliente em foco** no
> desktop sem sobreposição — menu mais largo (430px), nome em até 2 linhas,
> @/nicho contidos na própria coluna (até 3 linhas), selo "aguardando" ao
> lado com respiro e check alinhado (antes o selo ficava sobre o @ e o nome
> quebrava estreito). Auditoria desktop 1280/1440px, claro/escuro, com nomes
> longos em todas as seções/modais/seletores: @ do preview trunca elegante,
> Lista do Planejamento com respiro entre STATUS/CHECKLIST, coluna Cliente
> mais larga em Métricas, coluna Serviço/item com largura real na folha A4
> de Contratos/Orçamentos e URL do Cofre em uma linha. Tudo só em
> `@media(min-width:768px)` no fim de `globals.css` — mobile intocado.
>
> **Mobile sem sobreposição + Canva nítido (16/12/2026):** checkup geral
> 360/390px em todas as áreas/modais. Modal Gerar Link: no mobile o card do
> cliente empilha avatar+nome/@/nicho e os selos (Ativo/aguardando/revisão)
> descem pra fileira própria — nada sobre o @. Mesmo padrão no menu Cliente
> em foco e nas linhas de seleção; cards de Configurações empilham o botão
> abaixo da descrição. Canva: supersampling agora pelo devicePixelRatio
> real via JS (DPR+1, teto 4x; iPhone DPR 3 = 4x) com fallback -webkit-,
> sem depender da media query de resolução do Safari — foto do design
> nítida no preview e na tela cheia mobile, enquadramento intacto.
>
> **Roteiros + CapCut (16/12/2026):** nova seção **Roteiros** (menu próprio,
> reordenável, respeita o cliente em foco) com editor de seções personalizáveis
> (nasce com Objetivo, Gancho/Abertura, Desenvolvimento/Cenas, Fala/Texto na
> tela, CTA e Observações de produção), associação a cliente e a post,
> Imprimir/PDF A4 e compartilhar. No editor de post de Stories/vídeo, seletor
> **Possui Roteiro?** (Não pré-selecionado; Sim associa um existente ou cria um
> novo ali). No portal, o card mostra **Roteiro Associado** — ligável/desligável
> por cliente em Configurações → Visualização do Cliente. Ícones de Contratos
> (assinatura) e Orçamentos (calculadora) diferenciados; rodapé da sidebar
> recolhida: Configurações, recolher/expandir, Sair por último.
> **Vídeo do CapCut:** cole o link de compartilhamento no campo de arte de um
> post de vídeo — o preview toca o vídeo rodando (autoplay mudo em loop, botão
> de som, tela cheia) no editor, no gestor e no portal. A página do CapCut
> bloqueia iframe de terceiros, então o servidor resolve o arquivo público do
> próprio link (`/api/resolve-capcut`) e o player é nativo. Use Compartilhar →
> Copiar link ou Exportar → Compartilhar como apresentação, visível para
> qualquer pessoa com o link.
> Para o roteiro constar no portal em banco já existente, rode **uma vez**
> `supabase/roteiros-portal-2026-12-16.sql` (cumulativo: inclui observação ao
> aprovar + Visualização do Cliente; idempotente, sem segredos). Antes disso,
> nada quebra — só o roteiro não aparece no card do cliente.
>
> **Visualização do Cliente (16/12/2026):** em Configurações, por cliente,
> checks do que consta no portal dele — Para Aprovar, Aprovações do Mês,
> Relatórios e botão Imprimir/PDF (pelo menos uma aba sempre visível).
> Para ativar em banco já existente, rode **uma vez**
> `supabase/visualizacao-cliente-2026-12-16.sql` no SQL Editor do Supabase
> (idempotente, sem segredos). Antes disso, o portal segue como hoje,
> tudo visível. Aba oculta nem viaja no bundle do portal.
>

> **Observação ao aprovar (16/12/2026):** no portal, o cliente pode escrever
> uma **observação opcional** junto com a aprovação (não só ao pedir ajuste).
> Ela fica registrada em “Comentários na peça” identificada como
> “✅ Observação da aprovação”, sem virar ajuste. Para ativar em banco já
> existente, rode **uma vez** `supabase/observacao-aprovacao-2026-12-16.sql`
> no SQL Editor do Supabase (idempotente, sem segredos). Antes disso,
> aprovar sem observação funciona normalmente; aprovar **com** observação
> é segurado com aviso claro, para a observação nunca se perder.
> Sidebar recolhida: Configurações/Sair/Expandir centrados no mesmo eixo
> dos ícones dos menus.

Este pacote é o Ecossistema Social Media externo e publicável, com a
experiência completa portada para Next.js + Supabase: Dashboard/Visão Agência,
CRM/onboarding/briefing/brandbook, planejamento em calendário mensal/semanal
(domingo primeiro), kanban arrastável e lista, editor completo de post,
aprovações com Link Mágico para WhatsApp, cofre de ativos e prompts, métricas
com resumo executivo e automações Se → Então que disparam no fluxo. O portal
público em `/aprovar/[token]` funciona sem senha para o cliente e sem expor
dados de outros clientes.

A linha de UI/UX segue a do Ecossistema Social Media interno criado no Muse:
navy `#11114e` sobre fundo lavanda `#f4f4fa`, Manrope, cards brancos muito
arredondados e praticamente sem sombra, sidebar navy com item ativo branco,
pill “Cliente em foco”, verde `#16a34a` para Link Mágico/aprovar, rosa
`#db2777` para aprovação pendente/ajuste, cor dinâmica por cliente, bottom
nav mobile de 5 itens e preview em moldura de celular. O editor de post
atualiza o preview em tempo real conforme digita (título, legenda, hashtags,
CTA, cliente, etapa, rede, formato, data, hora e arte por URL); todos os
seletores são próprios do sistema (sem dropdown nativo), com calendariozinho
visual para a data, seleção de hora com digitação manual discreta e barras
de rolagem finas e arredondadas na paleta navy/violeta em todo o sistema
(página, sidebar, modais, dropdowns, listas e portal, light e dark).
No mobile a interface é fixa: sem zoom in/out, sem arrastar para os lados e
sem sobreposições (viewport com escala fixa, overflow horizontal travado e
inputs em 16px). Quem aprova ou pede ajuste é o cliente pelo link — na área
Aprovação do gestor não há botões grandes de decisão, só um “registrar
decisão manual” discreto, com confirmação e registro no histórico como
manual. O botão do topo é “Gerar Link de Aprovação” (no mobile, “Gerar
Link”): com cliente em foco abre o modal dele; em Agência/Geral abre o
seletor de cliente. Cards do CRM e do Kanban podem ser arrastados de verdade
(mouse e toque, pela alça ⠿ ou pressionando e segurando), com fantasma,
realce da coluna destino, auto-scroll nas bordas, salvamento otimista no
Supabase e rollback em erro. Não há setinhas de etapa: status só muda
arrastando ou editando o cliente/post. O sino no topo mostra notificações
quando o cliente aprova ou solicita ajuste pelo link (badge de não lidas,
painel com marcar todas como lidas — que exclui todas da lista —,
lixeirinha discreta em cada notificação pra excluir individualmente e
clique que leva à Aprovação; estado lido fica no navegador e lida não
volta ao reabrir/recarregar, sem apagar post nem decisão; atualização
por polling leve e ao voltar
para a aba). Além do sino, há **Web Push de verdade**: com o app
instalado na tela inicial e ativado em Configurações → Notificações push,
a aprovação/ajuste do cliente chega como notificação na tela do aparelho
**mesmo com o app fechado**, e o toque abre a Aprovação no post certo
(decisão manual do gestor não notifica). Cliente pode ser editado e excluído livremente
— excluir pede digitar o nome e mostra o que cai em cascata (posts, ativos,
métricas, links/comentários de aprovação e automações do cliente). Na
A Início é um dashboard completo: faixa hero navy/violeta com saudação e
contexto (Agência ou cliente em foco), KPIs grandes animados (aguardando
aprovação, ajustes, próximos 7 dias, atrasados), alerta de gargalo, funil de
clientes e pipeline editorial em blocos gráficos separados, gráfico dos
próximos 7 dias, fila de aprovação resumida, saúde dos clientes ativos e
atividade recente — tudo clicável e respeitando o cliente em foco: cada
bloco/dado abre a seção respectiva (etapa do funil abre o CRM com a coluna
destacada, etapa do pipeline abre o Kanban destacado, dia abre o calendário
naquele dia, KPI/fila/atividade abrem a Aprovação com o post certo), sem os
botões internos dispararem a navegação do bloco. Os blocos da Início também
são reposicionáveis arrastando pela alça ⠿ (mouse ou toque; hero fixo no
topo), com ordem salva no navegador e "Restaurar layout padrão" discreto na
própria Início e em Configurações. A faixa do cliente em foco mostra só
cores/fonte/tom de voz — editar briefing, gerar link, editar e excluir
cliente vivem na seção Clientes e no CRM. Há uma
seção dedicada **Clientes** (cadastro completo de todas as etapas, com busca,
filtro por etapa, onboarding, contagens e ações; no mobile fica no menu Mais)
e o seletor **Cliente em foco** lista exclusivamente clientes em **Ativo**
(com contador, busca quando há muitos e atalho "Ver todos / cadastrar
clientes"); quem está em outra etapa continua acessível em Clientes/CRM, e
se o cliente em foco sair de Ativo o foco volta para Agência / Geral com
aviso. O Kanban é despoluído
(card só com o primordial: título, cliente, data e rede/formato; o resto vive
na edição). Artes podem ser enviadas do aparelho com compressão automática
antes do upload (máx. 1440px, WebP/JPEG qualidade alta, mirando menos de 800 KB) para o
bucket `media` do Supabase Storage, e Configurações → Gestão de Espaço traz
limpeza manual com prévia/confirmação e rotina automática silenciosa
(1x/24h) de mídias de posts publicados há +30 dias e links expirados há
+15 dias. O preview do post é unificado entre editor, gestor e portal:
Feed/Carrossel em 1080×1440 (3:4) e Reels/Stories em 9:16; sem arte, o
cartão navy simulado mostra título/legenda/CTA; com arte real, os textos
simulados somem e a arte preenche a área — link do Canva vira embed limpo
`view?embed` com troca de página por `#1`, `#2`…: vale o link longo
(`/design/ID/view|edit` e `/design/ID/TOKEN/view|edit`, preservando o token
de compartilhamento, sem o qual o embed responde 403) e o link curto
`canva.link/CODIGO` do botão Compartilhar, resolvido no servidor pela rota
`/api/resolve-canva` (allowlist estrita anti-SSRF: só hosts do Canva, cada
redirect revalidado). O post guarda o link como foi colado; a resolução é
cacheada. Imagens diretas aceitam várias URLs separadas por vírgula/linha. O campo
“Qtd. de páginas/slides” ao lado da URL (número central digitável direto, além dos botões −/+; clamp 1–20) define o total do Canva (múltiplas
imagens mandam no total) e é salvo sem SQL novo, num item técnico escondido
do checklist. Carrossel tem dots, setas, swipe no mobile e selo
“Carrossel • 1/5 páginas”; no portal, aviso de múltiplas páginas antes de
aprovar e pin de ajuste por toque parado (arrastar troca de página).

> **Banco:** esta versão reaproveita integralmente as tabelas e RPCs do SQL
> já executado (briefing/brandbook/onboarding em JSON versionado dentro de
> `clients.notes`; automações em `automations` + `activity`). A única ativação
> nova é o **Storage**: rode `supabase/storage-setup.sql` uma vez no SQL
> Editor do Supabase para criar o bucket `media` (leitura pública da arte;
> envio/remoção só na pasta do próprio usuário). Sem ele, o sistema segue
> funcionando com arte por URL e avisa em Configurações o que falta.

## Estrutura

```text
src/
  app/
    page.tsx                 página inicial
    login/page.tsx           login do gestor (Supabase Auth)
    gestor/page.tsx          ecossistema completo do gestor (7 módulos)
    aprovar/[token]/page.tsx portal público do cliente (sem login)
    api/push/dispatch/       disparo do push (trigger do banco → site)
    api/push/test/           notificação de teste (sessão do gestor)
    pwa-icons/[name]/        ícones PWA Kaules em PNG (192/512/maskable)
  components/PushSettings.tsx Configurações → Notificações push
  lib/push.ts                assinatura push no navegador
  lib/pushServer.ts          envio Web Push (VAPID) no servidor
  components/PostPreview.tsx preview em moldura de celular
  components/controls.tsx    seletores próprios (lista/data/hora/mês/cor)
  components/icons.tsx       ícones outline (linha Lucide)
  lib/media.ts               arte do post: Canva, imagens, páginas/carrossel
  lib/supabase/              clientes browser/server (só anon key)
  services/                  data (CRUD completo + automações + demo),
                             approvals, storage (upload comprimido +
                             limpeza de espaço), auth e serviços por entidade
  components/ImageUpload.tsx envio de imagem com compressão no navegador
  types/domain.ts            tipos e status oficiais
public/
  manifest.webmanifest       PWA (standalone, ícones Kaules, navy)
  sw.js                      service worker do push (sem cache do app)
supabase/
  schema.sql                 SQL completo para colar no Supabase
                             (inclui Web Push com placeholder de segredo)
  storage-setup.sql          ativação do bucket media (rodar 1 vez)
  seed-demo-opcional.sql     exemplo opcional, separado do schema
.env.example                 modelo das variáveis
```

## Passo a passo

### 1. Criar o projeto no Supabase

1. Entre em <https://supabase.com> e crie uma conta, se ainda não tiver.
2. Clique em **New project**, escolha nome, senha do banco e região.
3. Aguarde o projeto ficar pronto.

### 2. Colar o SQL completo

1. No projeto, abra **SQL Editor** no menu lateral.
2. Clique em **New query**.
3. Abra o arquivo `supabase/schema.sql` deste pacote, copie **tudo** e cole.
4. Clique em **Run**.
5. Se rodar de novo depois, tudo bem: o arquivo foi feito para ser reexecutável
   sem apagar seus dados.

Esse SQL cria tabelas, índices, RLS, políticas do dono dos dados e as funções
públicas do portal. Visitante sem login **não** acessa tabelas direto: ele só
executa as funções controladas do Link Mágico, e o token fica guardado no
banco apenas como hash SHA-256.

### 3. Criar seu usuário de gestor

1. No Supabase, abra **Authentication > Users**.
2. Clique em **Add user > Create new user**.
3. Cadastre seu e-mail e uma senha forte e confirme o usuário.
4. É esse e-mail/senha que você usa em `/login` no site publicado.

Opcional: em **Authentication > Providers > Email**, você pode desligar novos
cadastros públicos depois de criar seu usuário, para ninguém criar conta
sozinho no seu sistema.

### 4. Pegar a URL e a anon key

1. No Supabase, abra **Project Settings > API** (em versões novas:
   **Settings > API Keys**).
2. Copie **Project URL**.
3. Copie a chave **anon / public**.
4. **Nunca** copie a `service_role` para o site, para o GitHub ou para a
   Vercel neste projeto. Ela não é necessária: o portal público usa só a anon
   key + funções RPC protegidas por token, e o gestor usa login + RLS.

### 5. Rodar localmente (opcional, recomendado)

Pré-requisito: Node.js 20 ou mais novo.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Edite o `.env.local` com seus valores:

```env
NEXT_PUBLIC_SUPABASE_URL=https://SEU-PROJETO.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=cole-a-anon-public-key-aqui
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

Abra <http://localhost:3000>, entre em **Entrar**, cadastre um cliente, crie
um post com status **Aguardando Aprovação** e clique em
**Gerar Link de Aprovação (WhatsApp)**. O link é copiado pronto para colar no
WhatsApp. Gerar um link novo revoga automaticamente o anterior daquele cliente.

> **Quais posts constam no link:** em “Para Aprovar” só aparecem os posts
> **daquele cliente** com status exatamente **Aguardando Aprovação**. Posts em
> Ideia, Roteiro/Copy, Design/Vídeo, Revisão Interna ou Em Revisão (Ajuste
> Solicitado) não aparecem; Aprovado/Agendado/Publicado vão para “Calendário
> Aprovado”. A etapa do cliente no CRM não influencia. O modal do link e a
> área Aprovação mostram quantos posts entrarão.

### 6. Subir para o GitHub

1. Crie um repositório novo no GitHub (pode ser privado).
2. Envie os arquivos deste pacote para ele.
3. Confira que **não** foram enviados: `.env.local`, `node_modules` e `.next`.
   O `.gitignore` incluído já bloqueia esses itens.

### 7. Publicar na Vercel

1. Entre em <https://vercel.com> e clique em **Add New > Project**.
2. Importe o repositório do GitHub.
3. Framework: **Next.js** (a Vercel detecta sozinha). Não mude os comandos.
4. Antes de clicar em Deploy, abra **Environment Variables** e cadastre:

   | Nome | Valor |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL do Supabase |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | chave anon/public do Supabase |
   | `NEXT_PUBLIC_SITE_URL` | URL final do site, ex.: `https://seu-projeto.vercel.app` |

5. Marque os ambientes **Production**, **Preview** e **Development** para as
   três variáveis (ou pelo menos Production + Preview).
6. Clique em **Deploy** e aguarde terminar.
7. Se você só souber a URL final depois do primeiro deploy, volte em
   **Settings > Environment Variables**, ajuste `NEXT_PUBLIC_SITE_URL` para a
   URL real e faça **Deployments > ⋯ > Redeploy**. Variável nova/alterada só
   vale depois de um novo deploy.

### 8. Testar de verdade

1. Abra o site publicado e entre em `/login` com seu usuário do Supabase.
2. Cadastre um cliente de teste e um post **Aguardando Aprovação**.
3. Clique em **Gerar Link de Aprovação (WhatsApp)** e cole o link numa
   **aba anônima** ou no celular, sem estar logado.
4. Confira as 3 abas: **Para Aprovar**, **Aprovações do Mês** e
   **Relatórios**.
5. Aprove um post pelo celular e volte ao gestor: o status deve estar
   **Aprovado**.
6. Gere outro link, peça um ajuste com comentário (toque na arte para marcar
   o ponto) e confira o status **Em Revisão (Ajuste Solicitado)** no gestor.
7. Teste também abrir o link antigo: ele deve mostrar que foi revogado.

## Variáveis de ambiente

| Variável | Onde pega | Para que serve |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase > Project Settings > API | endereço do seu banco |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase > Project Settings > API | chave pública; a segurança vem do RLS + RPC |
| `NEXT_PUBLIC_SITE_URL` | URL do site na Vercel (ou localhost) | montar o link `/aprovar/[token]` copiado |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | `npx web-push generate-vapid-keys` | chave pública do Web Push (vai pro navegador) |
| `VAPID_PRIVATE_KEY` | idem (par da pública) | chave privada do Web Push — **só servidor** |
| `VAPID_SUBJECT` | URL do site (ou `mailto:`) | identificação do remetente push |
| `PUSH_DISPATCH_SECRET` | segredo forte inventado por você | autentica o disparo banco → site; o mesmo valor vai em `push_dispatch_config` pelo SQL — **só servidor** |

Não há variável de `service_role` neste pacote, de propósito — nem para o
push: o disparo usa RPCs `security definer` que conferem o
`PUSH_DISPATCH_SECRET` dentro do banco. Chave privada VAPID e segredo do
dispatch ficam só em variável de servidor na Vercel, nunca com prefixo
`NEXT_PUBLIC_`, nunca no navegador e nunca no Git/ZIP.

## Notificações push (app fechado)

Como funciona: cliente aprova/pede ajuste pelo link → a RPC do portal grava
em `activity` → um trigger no Supabase (pg_net) chama
`POST /api/push/dispatch` com o segredo → o site reivindica o evento de
forma idempotente (RPC `claim_push_dispatch`, sem duplicar), envia via
Web Push (VAPID) para todos os aparelhos ativados do gestor, apaga
assinaturas mortas (404/410) e marca o evento como despachado. O toque na
notificação abre `/gestor?view=aprovacoes&post=…&client=…`, direto no post.

Para ativar numa instalação:

1. Rode o SQL (instalação nova: `supabase/schema.sql` trocando o
   placeholder do segredo/endpoint na seção Web Push; instalação
   existente: o SQL privado de ativação entregue pelo Muse, que já traz
   os valores reais — **esse arquivo não vai pro GitHub nem pro ZIP**).
2. Cadastre as 4 variáveis de push na Vercel e faça redeploy.
3. No aparelho: adicione o Ecossistema à tela inicial (no iPhone é
   obrigatório, iOS 16.4+; se já tinha atalho antigo, apague e adicione
   de novo), abra pelo ícone, entre e ative em **Configurações →
   Notificações push → Ativar neste aparelho**. Envie o teste.
4. Feche o app e aprove um post por um link real: a notificação chega na
   tela do aparelho.

Sem o SQL rodado, a seção de push avisa o que falta e o resto do sistema
(inclusive o sino interno) segue normal. Vários aparelhos por usuário são
suportados; desativar é por aparelho. O ícone personalizado de
Configurações → Identidade/Ícones continua valendo na tela inicial; o
manifest mantém o ícone Kaules padrão.

## Segurança do Link Mágico

- O token tem 32 bytes aleatórios e validade padrão de 30 dias.
- No banco fica só o hash SHA-256 do token; vazar a tabela não revela links.
- Gerar link novo revoga o anterior do mesmo cliente.
- O portal só enxerga posts/métricas daquele cliente, via funções
  `security definer` com `search_path` travado.
- Aprovar/ajustar só funciona em post **Aguardando Aprovação** daquele cliente.
- Trate o link como senha do cliente: envie só para ele, pelo WhatsApp dele.

## Problemas comuns

- **“Configure NEXT_PUBLIC_SUPABASE_URL…”** — faltou cadastrar variável na
  Vercel ou faltou redeploy depois de cadastrar.
- **Login não entra** — confira se o usuário foi criado e confirmado em
  Authentication > Users e se URL/anon key são do mesmo projeto Supabase.
- **Cliente/post não salva** — quase sempre é SQL não executado ou executado
  em outro projeto. Rode o `supabase/schema.sql` no SQL Editor do projeto
  certo.
- **Link abre “inválido”** — link copiado incompleto, ou você gerou um link
  novo depois (o antigo é revogado). Gere e envie o mais recente.
- **Link abre localhost no celular** — `NEXT_PUBLIC_SITE_URL` ficou como
  localhost na Vercel. Corrija para a URL pública e faça redeploy.
- **Mudei variável e nada mudou** — variável de ambiente só entra em deploy
  novo: Deployments > ⋯ > Redeploy.
- **Push não ativa / “falta rodar o SQL”** — a tabela `push_subscriptions`
  ainda não existe: rode o SQL de ativação no projeto Supabase certo e
  toque em “Já rodei o SQL — verificar de novo” em Configurações →
  Notificações push.
- **No iPhone não aparece o botão de ativar** — push no iOS só existe com
  o app na Tela de Início (iOS 16.4+), aberto pelo ícone. Adicione pelo
  Safari (Compartilhar → Adicionar à Tela de Início) e volte às
  Configurações por dentro do app.
- **Teste não chega** — confira permissão de notificações do aparelho,
  desative e ative de novo neste aparelho e veja se as variáveis VAPID
  estão na Vercel com redeploy feito.

## Módulos do gestor

- **Dashboard / Visão Agência** — hero navy/violeta com saudação/contexto,
  KPIs grandes animados, alerta de gargalo/atrasos, funil de clientes e
  pipeline editorial gráficos, próximos 7 dias, fila de aprovação resumida,
  saúde dos clientes ativos, próximos conteúdos, atividade recente e
  importação opcional de dados fictícios de demonstração (um clique, sem
  duplicar em cliques seguintes). Sino de notificações no topo para
  aprovações/ajustes dos clientes pelo link.
- **Clientes** — seção dedicada de cadastro (desktop e mobile via Mais):
  todos os clientes/leads com logo sem moldura, etapa, contato, onboarding,
  contagem de posts/aguardando, busca, filtro por etapa e ações (novo,
  editar, excluir com confirmação forte, abrir workspace, gerar link). O
  seletor Cliente em foco mostra só os Ativos.
- **CRM & Onboarding** — funil por etapas Lead → Renovação, contato/WhatsApp, objetivos,
  público, persona, tom de voz, briefing, brandbook e checklist de onboarding
  com progresso.
- **Planejamento** — calendário mensal e semanal começando no domingo,
  kanban enxuto com arrastar entre as 9 etapas (card só com título, cliente,
  data e rede/formato), lista, busca e editor completo de post (rede, formato,
  data/hora, legenda, hashtags, CTA, arte por URL ou enviada do aparelho com
  compressão automática e checklist de produção).
- **Aprovações** — modal Gerar Link de Aprovação (WhatsApp) com copiar link,
  copiar mensagem pronta, copiar texto de aprovação, regenerar e revogar;
  comentários do cliente com ponto na arte e marcar como resolvido.
- **Cofre & Prompts** — brandbook, logos, referências, artes por URL ou
  enviadas do aparelho (comprimidas) e prompts de IA por cliente, com busca
  e copiar.
- **Identidade Kaules Marketing** — a logo (PNG transparente em alta resolução,
  `/brand/kaules-logo-v3.png`, 1035px, recortada no conteúdo) é a marca padrão do sistema, discreta e
  elegante: reduzida (~136px) e sozinha no topo da barra lateral do
  desktop expandida, com respiro ao redor (sem texto “Ecossistema /
  Social Media OS”); com a barra recolhida (visualização simples),
  entra a logo abreviada (`/brand/kaules-logo-abreviada-v3.png`, símbolo
  K, ~38px centralizada na área estreita, crossfade suave ao
  recolher/expandir; ícone personalizado vale nos dois estados),
  pequena (~78px) e centralizada
  no topo do mobile acima da fileira de ações, com respiro equilibrado
  acima/abaixo e o conjunto do topo um pouco mais pra cima, sem roubar área de
  visualização — no mobile a logo acompanha o tema com crossfade
  automático, no mesmo tamanho/posição: branca no tema escuro e navy
  (`/brand/kaules-logo-escura-v3.png`, recortada no conteúdo) direto sobre
  o fundo claro, sem placa; ícone personalizado salvo continua valendo
  nos dois temas (mantendo a placa navy no claro, pois a arte enviada
  pode ser clara) — e sem placa no login e na página inicial (navy no
  claro, branca no escuro). As logos são PNG em alta resolução
  servidos pela rota `/brand/[name]` (base64 em
  `src/lib/brandLogos.ts`, mesmo motivo dos ícones PWA: o push pelo
  conector só aceita texto), com nome versionado `-v3` como
  cache-bust e alpha do raminho no topo do K reforçado na geração,
  sem mudar geometria/cor/posição/dimensão. Ícone do sistema salvo
  em chave antiga é migrado com segurança: personalizado de verdade
  é preservado; a própria logo Kaules antiga salva como
  "personalizado" (SVG com máscara/filtro) é descartada pra valer o
  padrão em PNG nítido.
- **Configurações → Identidade / Ícones** — dois ícones personalizados
  independentes, por upload do aparelho ou URL, com preview e restaurar
  padrão: (1) **Ícone do sistema (desktop)**, que substitui a logo
  Kaules nos lugares acima (restaurar volta pra Kaules), com
  transparência preservada e sem moldura; (2) **Ícone do web app
  (Safari)**, o apple-touch-icon ao adicionar à tela inicial (e o
  favicon), gerado quadrado 512×512 a partir da imagem. Ficam salvos
  neste navegador/aparelho (localStorage, sem SQL novo) e valem na hora;
  no Safari, depois de trocar é preciso remover o atalho antigo e
  adicionar de novo para o iOS pegar o ícone novo.
- **Movimento (animações)** — sistema coeso de animação em todo o
  Ecossistema (desktop e mobile), com tokens únicos de duração
  (180/240/320ms) e easing suave (`cubic-bezier(.22,1,.36,1)`), só
  `transform`/`opacity`, sem bounce e sem atrasar o uso: troca de
  seção/aba com fade + deslize sutil e stagger discreto dos
  cards/blocos; modais/sheets com scale/fade + backdrop e saída
  animada (Esc também fecha); dropdowns/seletores nascendo do botão
  que os abriu (origem no campo, opções em cascata curta); hover com
  elevação leve e press com scale em botões/cards; item ativo
  deslizando na sidebar, na barra inferior do mobile, no segmented
  do Planejamento e nas abas do portal; card do Kanban/CRM assentando
  ao soltar (com a coluna destino destacada durante o arrasto);
  toasts entrando e saindo; KPIs com count-up e barras/colunas dos
  gráficos crescendo em cascata; skeleton com shimmer no
  carregamento do gestor e do portal; troca de tema com transição de
  cores e ícone sol/lua animado (o portal também acompanha o tema do
  aparelho); crossfade refinado entre redes no preview (rotação de
  5s mantida); e, no portal, feedback animado ao aprovar (selo com
  check desenhado) e ao solicitar ajuste, antes de o card sair da
  fila. `prefers-reduced-motion` é respeitado em tudo (animações e
  transições desligadas, count-up e fechamentos imediatos). O ícone
  de Configurações é a engrenagem clássica, no mesmo traço dos
  demais e distinta do sol/lua do tema.
- **Configurações → Gestão de Espaço** — botão no rodapé do menu desktop
  (no mobile, dentro de “Mais”): estimativa do que pode limpar, botão
  “Liberar Espaço Agora” com prévia e confirmação (arquivos de posts
  Publicado há +30 dias e links expirados/revogados há +15 dias, com resumo
  do que foi removido) e limpeza automática silenciosa ao abrir o painel,
  no máximo 1 vez a cada 24 horas. Texto/histórico dos posts e URLs
  externas nunca são apagados.
- **Métricas** — CRUD mensal, evolução do alcance em barras, resumo executivo
  copiável e imprimir/salvar PDF.
- **Automações (em Configurações)** — regras Se → Então por cliente ou para
  todos, com disparo real nos eventos do fluxo (post criado, mudança de
  etapa, aprovação, ajuste, cliente criado, métricas salvas) e histórico de
  disparos. Saíram dos menus (sidebar, barra inferior, Mais e listas de
  reordenação); link antigo `?view=automacoes` cai em Configurações.
- **Contratos e Orçamentos** — dois menus próprios (reordenáveis no desktop,
  configuráveis na barra inferior mobile), respeitando o cliente em foco.
  CRUD completo: cliente com logo, título, status (contrato
  Rascunho/Enviado/Aprovado/Ativo/Vencido; orçamento
  Rascunho/Enviado/Aprovado/Recusado/Vencido), itens de serviço
  (descrição/qtd/valor unitário, total ao vivo), desconto %, vigência ou
  validade com calendariozinho, condições de pagamento, cláusulas/termos e
  observações internas que **nunca imprimem**. Busca e filtro por status.
  Folha A4 limpa pra imprimir/salvar PDF (logo Kaules, cliente, tabela,
  subtotal/desconto/total, validade/vigência, pagamento, cláusulas e
  assinatura nos contratos), compartilhar (Web Share ou cópia) e texto
  pronto pra WhatsApp. Painel **Modelo do documento** por tipo: fonte,
  posição/tamanho da logo, cor de destaque, cabeçalho/rodapé, emissor,
  cláusulas e pagamento padrão, com preview ao vivo — e campo de
  texto-modelo com variáveis (`{{cliente}}`, `{{total}}`, `{{validade}}`…)
  preenchidas automaticamente, pronto pra receber o modelo do Gabriel.
  **Sem SQL novo**: documento é linha em `assets` (kind
  Contrato/Orçamento, JSON tipado no content, RLS do dono, cascade com o
  cliente) e o modelo padrão é linha reservada em `automations`
  (trigger `document_template`, filtrada da UI de Automações e sem
  disparo). Começa vazio, sem dados inventados.

- **Preview dinâmico por rede** — no editor e no Portal de Aprovação, um post
  pode ter várias redes marcadas no seletor dropdown "Redes sociais" (mesmo
  formato dos demais campos, com logo de cada rede e marcação múltipla,
  mínimo 1; gravado na coluna `network` como lista separada por vírgula, sem
  SQL novo). Opções: Instagram, TikTok, LinkedIn, YouTube (player horizontal
  16:9), Shorts (YouTube) (sempre vertical 9:16) e Facebook. Threads saiu
  das opções: posts antigos com Threads são lidos como Instagram. No TikTok a tela é sempre 9:16 com rail, legenda e áudio original sobrepostos, pra qualquer formato: arte 1080×1440 (3:4) de Post/Carrossel/Mini-carrossel entra centralizada com barras pretas em cima e embaixo (letterbox), e vídeo 9:16 preenche a tela toda, sem barras. O preview
  alterna o layout a cada 5 segundos, com pílulas centralizadas no topo para
  fixar uma rede; hover, toque, carrossel e pin pausam a rotação (retoma após
  alguns segundos sem interação) e `prefers-reduced-motion` desliga a rotação.
  URL direta de vídeo (.mp4/.mov/.webm) toca de verdade no mockup (mudo, em
  loop, com botão de som); Canva/link externo em formato de vídeo ganha
  overlay de player. Sem números inventados de curtidas/seguidores.
- **Arte limpa, carrossel clicável e tela cheia** — nenhum selo de etapa nem
  faixa de instrução sobre o design: a etapa fica fora da arte e a instrução
  do pin aparece abaixo do mockup, só no modo ajuste (o pin só marca depois
  de clicar em "Solicitar Ajuste"). O iframe do Canva é apenas visual
  (`pointer-events: none`); toque, swipe, setas e bolinhas são tratados pela
  nossa camada de captura acima dele, com alvos de toque de 44px. Como o
  Canva não expõe a quantidade de páginas, um design sem "Qtd. de
  páginas/slides" informada continua navegável pelas setas/swipe; informar a
  quantidade libera as bolinhas e o selo "Carrossel • 1/5 páginas". O botão
  de expandir no canto da arte abre o design em tela cheia de verdade
  (Fullscreen API quando o navegador permite; overlay 100dvw/100dvh sem
  margens/raios, fundo preto e design no maior tamanho da tela; no iPhone o
  Safari não libera fullscreen de elemento, então o overlay cobre a tela
  inteira com scroll travado — limite do iOS). Bolinhas, setas, swipe, pin
  no modo ajuste e Aprovar/Solicitar Ajuste flutuam transparentes sobre a
  imagem; fechar no X/Esc sai também do fullscreen nativo. Os controles
  sobre a arte (selo de página, setas, expandir, fechar e bolinhas) têm
  ZERO borda/fundo/halo — sem círculo, pílula, mancha translúcida,
  pseudo-elemento, backdrop ou anel de foco sobre o design; só o
  glifo/texto branco com drop-shadow sutil no próprio ícone, alvo de
  toque invisível de 44px mantido e hover apenas reforçando o ícone.
- **Qualidade da arte do Canva (supersampling adaptativo ao DPR)** — o
  player do Canva renderiza via WebGL com `devicePixelRatio` forçado em 1
  (verificado no bundle do embed), ou seja, desenha 1 pixel por pixel CSS
  do iframe e ignora a tela retina. Com fator fixo 2x, num iPhone (DPR 3)
  a prévia de ~350px CSS (1050px físicos) recebia canvas de ~700px:
  upscale de 1,5x e texto macio. O fator agora acompanha o DPR da tela
  (2x no mínimo, 3x em DPR 3, 4x acima disso) via media queries de
  resolução, então o canvas nasce com pelo menos a largura física da arte
  e o navegador só reduz, com nitidez — mantendo recorte da toolbar,
  proporção e design inteiro. Teto da fonte: o design nativo tem 1080px
  de largura, então a prévia fica ~1:1 com a fonte e a tela cheia do
  iPhone (1170px físicos) fica a ~8% acima dela. Imagens diretas entram
  sem compressão nossa no preview.
- **Toolbar do Canva recortada** — a barra de controles interna do embed
  (progresso, setas, zoom e o degradê escuro sobre a base da arte) é UI do
  iframe cross-origin e não pode ser removida por CSS/JS externo. O iframe é
  renderizado mais alto que a área da arte (96px de excesso em cima e embaixo)
  e deslocado para cima, de modo que a faixa da toolbar cai fora da área
  visível; como o Canva centraliza o design preservando a proporção, a arte
  continua inteira e sem distorção em 3:4, 9:16, 4:3 e 16:9, no editor,
  gestor, portal e tela cheia. Limite: design com proporção bem mais alta que
  o formato do post pode ter topo/base recortados — o formato deve casar com
  o do design.

- **Barras de navegação mobile na UI do sistema** — header numa linha só
  (seletor Cliente em foco navy, Gerar Link verde, sino com badge e + violeta,
  todos com 46px de altura e raio 16, busca integrada abaixo no mesmo raio) e
  bottom nav (Início/CRM/Planejar/Aprovar/Mais) com itens de 56px, ativo em
  pílula violeta suave, badges alinhados e safe-area inferior; claro e escuro
  coerentes, sem corte/overflow em 360/390px. Desktop intacto.

- **Abrir post rápido na Aprovação** — botão "Abrir post" em cada card da
  fila e "Abrir post — instruções e design" logo acima do preview, abrindo o
  editor completo em um clique (sem rolar até o fim). Coluna de comentários
  sem corte em 1280/1440/mobile e X da tela cheia alinhado no canto superior
  direito (margens iguais, ícone centrado, sem halo).

- **Logo do cliente com fundo transparente, sem moldura** — no formulário do
  cliente, a logo entra por URL ou upload do aparelho (PNG/WebP/SVG; o upload
  preserva a transparência — WebP/PNG com alpha ou SVG como está, nunca JPEG
  nem fundo branco — e usa o mesmo bucket `media` do Storage, cujo
  `allowed_mime_types` inclui `image/svg+xml`; quem já tinha ativado o bucket
  antes disso roda o SQL de ativação de novo, sem apagar nada). Preview sobre
  fundo xadrez e botão "Remover logo". Com logo, ela aparece **sem tile
  colorido, sem borda e sem raio** (object-fit: contain sobre o fundo do
  sistema) no seletor de clientes, pill Cliente em foco, cards do CRM e do
  dashboard, fila de aprovação, modal do link, avatar do preview e em todo
  seletor de cliente (editor de post, Cofre, métricas, automações — nas
  opções do painel e no campo fechado); sem logo, continuam as iniciais no
  tile colorido. Painéis de seletor no desktop são mais largos/respiráveis
  (cliente ~340px, nome numa linha com @ abaixo), sem mudar o mobile.
  **Caneta seletora de cor**: no campo Cor do cliente, o botão "Pegar cor da
  logo" usa a EyeDropper API (Chrome/Edge) e, em qualquer navegador, tocar
  num ponto da logo no preview amostra a cor daquele pixel (transparente
  avisa; URL externa sem CORS mostra mensagem clara). No portal público a logo aparece
  após rodar uma vez o SQL opcional
  `ecossistema-social-media-logo-portal.sql` (ou o `supabase/schema.sql`
  atualizado); sem ele, o portal mostra a inicial.

- **Menus reordenáveis** — no desktop, arraste os itens da barra lateral
  (expandida ou recolhida) para a posição que quiser, com fantasma e linha de
  inserção violeta; clique curto continua navegando e Alt + ↑/↓ move o item
  focado. Configurações/Recolher/Sair ficam fixos no rodapé. A ordem fica
  salva no navegador (localStorage), vale também para a barra inferior e o
  menu Mais do celular, e pode ser restaurada em Configurações → Ordem dos
  menus → "Restaurar ordem padrão".

Sidebar retrátil no desktop, navegação inferior no mobile, modo claro/escuro e
seletor global de cliente com Visão Agência.

## Próximos passos sugeridos

1. Rodar `supabase/storage-setup.sql` uma vez e testar o upload de uma arte.
2. Testar com um cliente real: gerar o Link Mágico e aprovar pelo celular.
3. Ativar o Web Push no aparelho (Configurações → Notificações push) e testar com o app fechado; e-mail/WhatsApp seguem como ideia futura.

- **Correção do portal (15/12/2026)** — link válido caía em "Não foi
  possível carregar agora": `get_approval_bundle` extraía a logo com
  `substring(notes from 23)`, mas o prefixo de metadados tem 23 caracteres
  e o JSON começa no 24; o `_` extra quebrava o cast (erro 22P02) para todo
  cliente com metadados. `supabase/schema.sql` e o SQL da logo já nascem
  corrigidos (offset 24 + extração protegida: notes malformado vira logo
  null, nunca derruba o portal). Quem já tinha rodado o SQL antigo roda uma
  vez o SQL unificado `supabase/correcao-portal-2026-12-15.sql` (arquivo
  avulso `ecossistema-social-media-correcao-portal.sql`) no SQL Editor —
  links já gerados voltam a funcionar, sem gerar link novo. Esse mesmo SQL
  também libera a **seleção de conteúdos por link** (coluna
  `approval_links.post_ids`): no modal do link dá para marcar quais posts
  "Aguardando Aprovação" vão neste link e incluir posts em "Revisão
  Interna" (com aviso âmbar; ao gerar, eles viram "Aguardando Aprovação"
  no Kanban). O portal mostra em "Para Aprovar" só os selecionados, cada
  um em seu card numerado ("Conteúdo 1 de N"), com aprovação/ajuste
  individual. Links antigos sem seleção continuam mostrando todos os
  aguardando. Sem o SQL rodado, gerar link com seleção avisa e não revoga
  nem gera nada. No front, o portal
  normaliza o bundle (campo opcional ausente não quebra), tenta de novo
  automaticamente uma vez em falha temporária e mostra botão "Tentar de
  novo"; inválido/expirado/revogado continuam com mensagem própria.

- **Faixa do cliente em foco (15/12/2026)** — removidos os quadradinhos
  de cor da marca (swatches) da faixa abaixo do seletor "Cliente em foco":
  sem fonte/tom de voz cadastrados, sobrava um quadradinho solto sem
  rótulo. A faixa agora só aparece quando há fonte, tom de voz ou o selo
  de etapa de cliente fora de "Ativo". As cores da marca continuam no
  card do CRM e no cadastro/edição do cliente.

- **Menus da barra inferior do celular (15/12/2026)** — nas Configurações
  abertas pelo celular (seção que não aparece no desktop), todos os menus
  ficam empilhados para arrastar pela alça: os 4 primeiros formam a barra
  inferior ao lado do "Mais" fixo, o restante fica no menu Mais. Arrastar
  para dentro/fora dos 4 troca quem aparece na barra (o último desce para
  o Mais), reordenar dentro dos 4 muda a ordem, e o badge de Aprovação
  acompanha o item. A escolha é própria do celular
  (`ecossistema-mobile-nav-v1` no navegador), independente da ordem da
  sidebar do desktop, com "Restaurar padrão da barra inferior". Quem nunca
  mexeu mantém Início/CRM/Planejar/Aprovar + Mais.

- **Web Push de verdade + PWA (15/12/2026)** — manifest standalone com
  ícones Kaules 192/512 + maskable (PNG servido por `/pwa-icons/*`, pois o
  push pro GitHub pelo conector só aceita texto), service worker `sw.js`
  (push, clique que foca/abre a Aprovação no post, badge quando suportado,
  sem cache do app), seção **Configurações → Notificações push** com
  estados por aparelho (não suportado / iOS precisa da tela inicial /
  permissão negada / ativo; ativar, desativar e teste, permissão só após
  gesto), tabela `push_subscriptions` com RLS do dono e disparo automático
  por trigger pg_net → `/api/push/dispatch` autenticado por segredo forte
  (env da Vercel + tabela trancada no banco, nunca no repo/ZIP), RPCs
  idempotentes de claim/finish/fail, limpeza de assinaturas 404/410 e
  varredura de pendentes de 24h. O SQL de ativação desta instalação é o
  arquivo privado único `ecossistema-social-media-portal-e-push.sql`
  (portal + push num Run só, com o segredo real — fora do GitHub/ZIP);
  `supabase/schema.sql` traz a mesma seção com placeholder.

- **Logo nítida + login sem placa + animações sem ghosting (15/12/2026)** —
  o símbolo K + raminho era raster dentro de máscara/filtro e o Safari
  borrava/dissolvia o topo no tamanho pequeno (topo mobile); mesmo
  reconstruído sem máscara/filtro e com cache-bust, continuou borrado no
  iPhone. A renderização virou PNG transparente em alta resolução
  (`/brand/kaules-logo*-v3.png`, 1035px na completa, alpha do raminho
  reforçado), mesma geometria, tamanhos e posições aprovados (mobile 78px
  centralizada, desktop 136px/abreviada), com migração segura do ícone
  salvo antigo (personalizado de verdade preservado; Kaules antiga salva
  como personalizado descartada).
  Login, página inicial e telas de entrada do gestor perderam a placa navy:
  logo navy no tema claro e branca no escuro, com crossfade e ícone
  personalizado de Configurações respeitado. Sistema de movimento refeito
  contra o ghosting do vídeo: troca de seção com fade curto de 200ms e volta
  instantânea ao topo, cards só deslizando (transform, texto sempre 100%
  legível, sem opacidade aninhada), sidebar recolhendo com labels em
  fade/clip, dropdowns sólidos de 160ms com saída animada de 130ms (menu do
  Cliente em foco agora fecha clicando fora/Esc), indicadores deslizantes só
  com transform, durações de 140–260ms e `prefers-reduced-motion` mantido.

- **Push curto + deep link direto (15/12/2026)** — a notificação push tem
  título **só com o nome do cliente** (ex.: "Clínica Aurora (demo)"; nome
  muito longo trunca em fronteira de palavra, sem cortar emoji) e corpo
  exato, sem título do post/comentário/texto extra: aprovação
  "✅ Conteúdo aprovado pelo Cliente através do Link", ajuste
  "⚠️ Ajuste solicitado pelo Cliente através do Link." (formato em
  `src/lib/pushFormat.ts`, usado pelo `/api/push/dispatch`; sino interno e
  toast seguem o mesmo padrão, com o post citado só no sino). Teste vira
  "Teste de notificação" / "🔔 Push de teste do Ecossistema — está
  funcionando.". Toque abre **direto a Aprovação com o cliente em foco e
  o post selecionado/visível** (destaque violeta + rolagem até o preview;
  post já aprovado, fora da fila, abre no preview mesmo assim) nos três
  cenários: app fechado (URL do deep link), app aberto em outra seção ou
  em segundo plano (o service worker avisa a página por `postMessage` com
  confirmação — `WindowClient.navigate()` no web app do iOS não navegava
  e o gestor ficava na seção anterior, ex.: Configurações; sem
  confirmação, `navigate()` é a reserva) e sem login (destino preservado
  em `/login?next=…`, cai no post após entrar). Sem SQL novo. Depois de
  publicar, fechar e reabrir o web app uma vez garante service worker e
  página novos no aparelho.
- **Contenção visual + topbar sólida (15/12/2026)** — revisão geral após
  vídeo do Gabriel: card do calendário semanal vazava sobre a coluna
  vizinha (badge/chip `nowrap` + filhos de grid com `min-width:auto`).
  Agora toda trilha é `minmax(0,1fr)`, todo filho de coluna/grid pode
  encolher e texto longo quebra (título em palavra; chip/badge em
  qualquer ponto) — semanal, Kanban/CRM, Início, Clientes, Aprovação,
  Cofre, Métricas, Automações, Configurações e portal auditados em
  desktop/mobile, claro/escuro, sem overflow. A topbar virou **sólida,
  sem `backdrop-filter`**: a translucidez+blur mostrava o conteúdo
  rolando atrás do cabeçalho (fantasma nas trocas) e o Safari/iOS
  borrava o topo da logo mobile nessa camada; logo desceu levemente
  (78px, centralizada) pra sair da zona da status bar. Labels da
  sidebar só entram com a largura assentada. Sem SQL novo.
- **Blur no topo da logo mobile (15/12/2026)** — causa: duas logos
  sobrepostas com crossfade de opacidade (branca+navy) + troca de tema
  animando cores da topbar/botões/busca + header sticky e
  `apple-mobile-web-app-status-bar-style: black-translucent` (barra de
  status translúcida do iOS sobre o topo do web app). Agora é **uma
  `<img>` só** (`src/components/BrandLogo.tsx`, src troca instantâneo
  por tema; idem login/home/sidebar), tema troca sem transição, header
  mobile estático e sólido sem `backdrop-filter`/animação, bottom nav
  sólida, `overscroll-behavior-y:none`, status bar opaca (`default`) e
  logo 78px centralizada com respiro maior acima (topo a ~28px). Sem
  SQL novo. No iPhone, fechar/reabrir o web app; se a barra de status
  continuar translúcida, remover e readicionar o atalho à tela inicial.
- **Topo mobile fixo + sidebar fluida (15/12/2026)** — logo aprovada pelo
  Gabriel; header mobile voltou a ser **fixo (sticky)** mantendo a posição
  (logo 78px, topo a 28px), sem reintroduzir o blur: fundo 100% sólido,
  zero `backdrop-filter`, uma logo só, status bar opaca, sem animação no
  topo. Sidebar recolher/expandir refeita com geometria interna fixa
  (226px): ícones nunca mudam de x, labels só apagam e são recortados,
  largura da sidebar e margem do conteúdo animam sincronizadas em 300ms
  `cubic-bezier(.32,.72,0,1)`, logo troca por fade de imagem única no
  meio, badge e indicador ativo acompanham na mesma curva — sem
  duplicação nos frames, inclusive com cliques rápidos repetidos.
  Sem SQL novo.
- **Sidebar morph + scroll abaixo do topo (15/12)** — ícones da sidebar sempre visíveis ao recolher/expandir (rodapé com geometria fixa), logo completa↔abreviada em morph contínuo casado com a largura (340ms, mesma curva, K como âncora), e o conteúdo do gestor rola em container próprio abaixo do topo fixo — a barra de rolagem começa abaixo do header, no mobile e no desktop.
- **Rodapé mobile colado + largura restaurada (15/12)** — regressão do container de scroll: no iPhone o `100dvh` ficava mais curto que a tela e a bottom nav subia, deixando faixa preta embaixo, e o conteúdo estreitou (padding 16px + `scrollbar-gutter:stable`). Agora a `.app` é fixa em `inset:0` (viewport visual exato), a bottom nav entra no fluxo como último item colada no rodapé real com a safe-area dentro dela, a área rolável segue entre o topo fixo e a nav (scrollbar abaixo do header) e o padding lateral mobile voltou a 12px sem gutter reservado — hero numa linha em 390px.
- **Topo mobile um pouco mais alto (15/12)** — após readicionar o web app e o rodapé voltar ao lugar, a parte fixa do topo mobile subiu um pouco nos dois temas: respiro acima da logo de 28px para 16px (margem segura da status bar opaca, sem reintroduzir o blur no topo da logo), logo→ações 10px→6px, fileira→busca 8px→6px e padding inferior do header 10px→8px — header ~20px mais baixo, ganhando área de conteúdo. Logo segue 78px centralizada, header sólido sem backdrop-filter, scrollbar começando abaixo do header e bottom nav colada no rodapé.
- **Automações em Configurações + Contratos/Orçamentos (15/12)** — a pedido
  do Gabriel: Automações eliminadas dos menus e funcionando dentro de
  Configurações (ordens salvas desktop/mobile migradas sem quebrar, deep
  link antigo redirecionado); novos menus Contratos e Orçamentos com CRUD,
  folha A4 pra imprimir/PDF/compartilhar/WhatsApp e painel de modelo
  personalizável com variáveis automáticas. Sem SQL novo (assets +
  automations reservadas, RLS do dono). Testes Chromium com Supabase
  mockado desktop+mobile 31/31, overflow 0.
Stories: tela 9:19,5 com faixas pretas em cima/embaixo — progresso/avatar (logo do cliente)/X na faixa superior e responder/coração/enviar na inferior, arte 9:16 inteira entre as faixas, sem sobreposição.
- **Sidebar desktop fixa + rodapé só ícones + Stories topo sobreposto (16/12)** — sidebar desktop fixa na altura exata da viewport: logo e rodapé parados, só a lista de menus rola por dentro (scrollbar da UI) em telas baixas; texto "Arraste os menus… Atalho: tecla N" removido (arrastar e tecla N seguem funcionando); Configurações e Sair só ícones lado a lado no rodapé expandido (Recolher como ícone à direita) e um em cima do outro no recolhido. Stories: só a parte de baixo fica na tarja preta (responder/coração/enviar); progresso, avatar/logo, nome, agora, ⋯ e X sobrepostos ao design, sem faixa preta superior, arte subindo até o topo — IG/FB/TikTok, editor/gestor/portal/fullscreen.
- **Stories literalmente como o real (16/12)** — restava a tarja preta do letterbox do embed do Canva acima do chrome (moldura mais alta que 9:16 centralizava o design). Embed agora em cover na moldura (largura 110,94% centrada): arte 9:16 preenche do topo da tela até a tarja inferior, progresso bem no topo sobre a arte, recorte lateral simétrico igual ao app real, sem distorcer e com a toolbar do Canva escondida atrás da tarja. Pin remapeado pra arte do topo à tarja.
- **Stories: fileira da tarja inferior centrada (16/12)** — Gabriel aprovou o Stories ("perfeito!") e pediu só a caixa "Responder a @..." + coração/enviar perfeitamente centrados na tarja preta inferior, entre o design e a moldura branca (sobrava preto embaixo pelo padding assimétrico 4px/12px). Padding vertical simétrico, centro da fileira = centro da tarja medido; fullscreen com safe-area espelhada. Topo/arte/tarja intocados.
- **Stories do TikTok como o print real (16/12)** — dinâmica igual à do Instagram (arte até a borda superior, topo sobreposto, tarja preta só embaixo); muda o topo e a digitação: barrinha de progresso única bem no topo sobre a arte, avatar/logo + nome do cliente + "· agora", ícone TikTok/nota e X à direita; tarja inferior com caixa "Mensagem…" larga à esquerda e coração + seta curva de compartilhar à direita, centrados na tarja. Sem números/"Sua vez"/@ de terceiros do print; IG/FB intocados; editor/gestor/portal/fullscreen.
- **Expandir fixo no canto inferior direito (16/12)** — Gabriel gostou do ícone de tela cheia e da discrição (sem halo), mas ele não fica no topo dos Stories: fica fixo no canto inferior direito da arte, logo acima da tarja preta inferior, independente da rede, e na mesma região em vídeo/Reels, post, mini-carrossel, carrossel e demais formatos (editor/gestor/portal). Causa do topo era regra antiga do TikTok (`top:34px`) vazando pros Stories. Alvo invisível de 44px mantido; no TikTok/Shorts fica abaixo do rail e à direita da legenda, sem sobrepor bolinhas/setas/mute; X do fullscreen intocado.
- **Sidebar recolhida sem logout + hover quadrado (16/12)** — recolhida, o ícone de Sair some da exibição (expandido continua) e Configurações + recolher descem pro fundo do rodapé, centrados no eixo dos ícones, sem buraco (altura do logout anima na mesma curva da sidebar). Hover nos ícones recolhidos deixa de ser a pílula larga cortada (fundo do botão de 226px recortado) e vira quadrado arredondado de 44px centrado no ícone, em todos os menus e no rodapé; o indicador ativo recolhido ganha o mesmo formato 44×44. Expandido intocado. Logo abreviada do recolhido regerada do SVG como PNG transparente em alta resolução (`kaules-logo-abreviada-v4.png`, render 2160px + alpha firmado; a v3 tinha alpha intermediário e parecia borrada), mesma dimensão/posição 38×62, morph sem ghosting e sem transform no estado parado.
- **Aparelhos com acesso × push (16/12)** — a lista de aparelhos era só
  assinaturas push (desconectar não deslogava) e não atualizava ao vivo.
  Agora Configurações → "Aparelhos e notificações" separa: (1) aparelhos
  com acesso/sessões — heartbeat por navegador (device_key persistente),
  online agora/última atividade/primeiro acesso, lista ao vivo (polling
  5s + foco) e "Desconectar acesso" revogando de verdade (o aparelho cai
  pra tela de login em ≤20s ou ao focar, com aviso; restaurar disponível);
  (2) push por aparelho — pausar/retomar/testar/remover assinatura, com
  vínculo device_key. Teste push com erro honesto em português
  (expirada removida da lista, chave divergente, limite, timeout de 10s
  no envio e 25s no cliente — antes podia girar pra sempre). Requer o SQL
  idempotente `supabase/aparelhos-2026-12-16.sql` (também somado ao SQL
  cumulativo de roteiros/portal); antes dele, push segue e a tela avisa.
- **Pins múltiplos por página + portal desktop (17/12)** — cliente marca
  vários apontamentos de ajuste, cada um preso à página onde foi marcado
  (só aparece nela, preview e tela cheia, gestor e portal), numerados,
  removíveis tocando no pin ou no × da listinha, com recado próprio
  opcional por ponto além do comentário geral. Sem SQL novo: os pontos
  viajam codificados no corpo do comentário (marcador escondido na UI,
  `src/lib/pins.ts`) e o 1º também em pin_x/pin_y; comentário antigo de
  1 pin lê como página 1. Gestor lista todos os pontos com página,
  posição e recado. Portal no desktop (≥900px) aproveita a largura:
  arte à esquerda (fixa ao rolar), título/legenda/comentários/decisão à
  direita, banner/abas proporcionais, KPIs em 5 colunas; mobile
  intocado. Testes Chromium com Supabase mockado: marcar nas páginas
  1/2/3, pin só na sua página, remover pela lista e pelo pin, envio com
  páginas/recado certos, desktop 1440/1280 dark e mobile 390 sem
  overflow.
- **Coluna direita do portal desktop viva (17/12)** — a coluna não é
  mais um deserto quando o post não tem legenda (ex.: Stories): barra
  de progresso do conteúdo na cor do cliente, painel de decisão
  (observação + Aprovar verde + Solicitar Ajuste vermelho) logo abaixo
  do título, visível sem rolar, tiles de detalhes (publicação, formato
  e páginas, redes com ícones, status), legenda/hashtags/CTA ou bloco
  elegante "Sem legenda neste conteúdo", roteiro/comentários quando
  houver e guia "Como decidir por aqui" em degradê na cor do cliente
  esticando até equilibrar com a altura da arte. Só desktop (≥900px);
  mobile intocado.
- **Dia de Captação (17/12)** — Gabriel agenda o dia de gravar/fotografar
  pra se programar e o cliente fica ciente pelo portal. Gestor: botão
  "+ Captação" no Planejamento (ao lado de Novo post), câmera discreta
  em cada dia do calendário mensal e "+ captação" na semana; modal com
  cliente, título, dia, hora início/fim opcionais, local, pauta,
  observações internas, status (Agendada/Realizada/Cancelada) e
  associação opcional a roteiros/posts do cliente. Aparece no
  calendário mês/semana e na Lista com ícone de câmera e cor âmbar
  própria (cancelada riscada), respeitando o Cliente em foco, e no
  bloco "📸 Próximas captações" da Início (clicável, reordenável).
  Sem tabela nova: linha em `assets` kind 'Captação' com JSON tipado
  (`src/lib/captures.ts`, mesmo padrão dos Roteiros) — o gestor
  funciona sem SQL. Portal: card "📸 Próxima captação" (data/hora/
  local/pauta) e item no Aprovações do Mês em ordem de data, só
  captações futuras/agendadas, com check próprio "Dia de Captação" em
  Configurações → Visualização do Cliente (desligado, nem viaja no
  bundle; observações internas e status nunca viajam). O lado do
  portal entra no SQL cumulativo
  `ecossistema-social-media-roteiros-portal.sql` (rodar uma vez no
  Supabase); antes dele o portal segue como hoje e nada quebra.
  Testes Chromium com Supabase mockado 18/18: criar/editar status/
  excluir, foco escondendo outro cliente, lista/semana/mês, portal
  desktop/mobile com e sem o check, observação interna fora do
  portal, overflow 0 em 1440/390.
- **Logo do cliente com cantos arredondados (19/12)** — logo quadrada
  (ex.: West Garden, fundo verde escuro) não aparece mais com cantos
  retos/quebradões: raio proporcional elegante de 25% do tamanho
  (squircle suave) em toda exibição — banner do portal, avatar dos
  mockups/Stories, Cliente em foco, seletores, Clientes/CRM, fila/modal
  Gerar Link, Início/captação e preview no cadastro. Sem moldura/borda/
  tile novo; logo transparente continua sem placa (só o recorte da
  imagem arredonda) e as iniciais sem logo acompanham o mesmo raio.
  Kaules intocada.
- **Logo do cliente sem linha em volta (19/12)** — removida a linha
  branca/clara ao redor da logo arredondada (print West Garden): sem
  border/outline/box-shadow/fundo de container em nenhuma exibição
  (portal, mockups/Stories, Cliente em foco, seletores, Clientes/CRM,
  fila/modal, Início/captação e preview no cadastro, que perdeu a
  borda). A imagem é ampliada 4% dentro do recorte de 25%, então a
  franja clara da borda do arquivo fica fora do recorte — só a logo
  limpa, sem halo/placa, no claro e no escuro.
- **Logo do cliente sem linha — erosão forte (19/12, 2º print)** — a
  linha clara ainda seguia os arcos dos cantos da West Garden: o
  arquivo tem a forma escura arredondada sobre fundo claro, então o
  branco avança pela diagonal além da franja e o scale(1.04) não
  alcançava. Agora a imagem é ampliada 16% dentro do recorte de raio
  27% (erosão de ~7% por borda), em toda exibição. Provado com mocks
  de borda branca de 4%, forma raio 35% sobre branco e contorno claro
  desenhado: zero linha em 32–96px, claro/escuro, texto preservado.

- **Cor de fundo da logo (19/12)** — no cadastro do cliente, ao lado da logo: **Transparente** (padrão, 100% transparente, sem placa) ou **Com cor** (amostras/HEX/conta-gotas da UI). A cor fica atrás da logo dentro da moldura arredondada em todas as exibições (portal, mockups/Stories, Cliente em foco, seletores, CRM, documentos, cadastro). Persistida nos metadados do cliente (`logoBg`, sem SQL novo no gestor); o portal enxerga após rodar o SQL cumulativo atualizado.
- **Logo limpa no pixel (19/12, solução completa)** — a borda clara conectada às bordas/cantos do arquivo (branco dos cantos, contorno claro, franja) é removida dos pixels em canvas (`src/lib/logoClean.ts`), com trim, e a imagem limpa encaixa na moldura arredondada (moldura = 1ª camada, foto = 2ª, cover sem deformar). Leitura via CORS ou rota same-origin `/api/logo-proxy` (anti-SSRF). Cache v3 (v2 apagado). Transparente/circular intacta.

- **Tela cheia do portal sem mockup (21/12)** — na área do cliente,
  abrir em tela cheia mostra a arte limpa, literalmente em tela cheia
  (maior possível preservando a proporção do formato: Stories/Reels
  9:16, post/carrossel 3:4 mesmo no TikTok/Shorts, vídeo 16:9/4:3),
  qualquer conteúdo/rede: sem chrome de Stories, rail/legenda,
  letterbox ou selo. Ficam título superior esquerdo, X superior
  direito, setas nos lados do conteúdo, bolinhas discretas, pin de
  ajuste sobre a arte limpa, mute do vídeo/CapCut e, no desktop, a
  barra observação + Aprovar/Solicitar Ajuste (mobile sem barra).
  Preview normal segue com mockup fiel por rede; gestor/editor
  intocados. Mobile reusa o mesmo iframe inline (sem recarregar).

## Tela cheia limpa: barra dinâmica, sem fade, ajuste vermelho (21/12)
O fade embaixo da arte era nosso (degradê da barra inferior), não do
Canva — removido na tela cheia limpa do portal. Observação e botões
Aprovar/Solicitar Ajuste aproveitam o espaço livre das laterais e
mudam de dimensão conforme o formato (Stories estreito = controles
maiores; carrossel 3:4 compacta; vídeo 16:9/4:3 = versão compacta
discreta nos cantos). Observação virou vidro escuro elegante e
discreto. Solicitar Ajuste voltou a ser VERMELHO na tela cheia (ela
é portal no body, fora do .portal, e o vermelho não alcançava).

## Auditoria de nitidez/renderização (22/12)
Sem mudar design, posição ou dimensão de nada. Causa raiz medida:
redução de imagem em canvas em UM passo (logo enviada, ícone
personalizado, logo do cliente limpa) gravava serrilhamento no
arquivo — agora redução em metades com smoothing alto
(`src/lib/downscale.ts`, erro médio contra referência Lanczos caiu
pela metade em 384/512px); cache da logo limpa v4 regenera.
Antialiasing de fonte no body (Safari). Ícones PWA regerados em
RGBA/Lanczos (eram paletizados), mesma geometria. Ícones SVG já
eram vetor limpo (viewBox 24, sem shape-rendering problemático);
logos Kaules seguem PNG alta resolução (SVG original tem
filter/mask e o Safari borra). Preview arte limpa intocada.

## Nitidez desktop das logos — variantes por tamanho (22/12)
Prints desktop do Gabriel (Cliente em foco 34px, portal 48px,
Kaules abreviada 38x62, escala ~150%): servir a cópia de 384px da
logo do cliente pra exibir em 34/48px fazia o navegador reduzir
8-11x de uma vez e serrilhar traço fino/texto circular (medido em
Chromium DPR 1: MAE 6,08 com 384px contra 5,47 com variante 68px
em 34px; Kaules abreviada 5,92 com 186px contra 4,85 com 62px).
Agora a logo do cliente nasce com variantes 68/96/136/192/384
reduzidas em etapas e srcset pelo tamanho medido x DPR (cache v6);
a abreviada ganhou variantes 62/124. SVG de cliente segue vetor
original. Nenhuma posição/dimensão/layout mudou. O texto circular
minúsculo em 34px segue no limite óptico do pixel — parte do
serrilhado é o desenho, parte era o pipeline.

## Logo SVG vetorial — qualidade no talo (22/12)
Gabriel trouxe a West Garden recriada como vetor de verdade (1 path,
sem image/filter/mask/texto vivo). Auditoria do caminho inteiro:
upload sobe o SVG byte a byte com content-type image/svg+xml
(agora também quando o sistema entrega o arquivo sem MIME, pela
extensão); ClientLogo exibe o vetor original em todo lugar (Cliente
em foco, portal, seletores, CRM/Clientes, avatar mockup/Stories,
documentos) e favicon do portal aponta pro próprio SVG. Correções:
SVG com fundo opaco não vira mais PNG "limpo" rasterizado, e URL de
SVG sem extensão .svg é detectada pelo content-type (cache v7
invalida cópias raster antigas). Cadastro avisa discretamente quando
a logo é (quase) toda branca/clara com fundo transparente, sugerindo
"Com cor" — padrão transparente intacto, nada forçado.

- Preview na proporção real da arte Canva (22/12): com link, as dimensões das páginas são detectadas no servidor (oEmbed oficial) e o preview/tela cheia limpa usam o dimensionamento do design, bordas arredondadas mantidas, sem letterbox.

- Arte sempre inteira (22/12): preview/tela cheia/portal/gestor/editor usam contain na proporção real do design Canva dentro do preset/formato; imagem/vídeo direto em contain; sem corte em nenhuma borda.

- Velocidade das artes (22/12): portal consulta a cor do cliente uma vez só no servidor (cache por requisição); preconnect com embed do Canva/Supabase; embed com cache em memória (10 min) + CDN 30 min/SWR; dimensões do design em cache de 1 dia e proporção/link curto guardados na sessão do navegador; card longe da tela não monta pool de iframes (desktop e mobile), páginas pré-carregadas em lazy. Arte inteira, qualidade e um iframe mobile intactos.

- Ordem pelo primeiro salve (22/12): conteúdos ordenam por data de
  publicação e, no empate (mesmo dia/hora ou sem data), pelo momento da
  criação (created_at) e id — editar/salvar de novo nunca reordena, nem
  na visualização de controle (lista, fila de aprovação, Planejamento
  lista/semana/mês, Kanban) nem no portal (Para Aprovar e Calendário
  Aprovado). Comparador único em src/lib/postOrder.ts; consulta do gestor
  e bundle SQL com o mesmo desempate.

- Confia no preset (22/12): o preset de dimensionamento estabelecido
  no post é a verdade absoluta da moldura/proporção (sem preset salvo,
  o padrão 1080×1440). A detecção de dimensões do Canva devolveu 0,75
  pra design 1080×1350 e encolhia a arte com faixas pretas topo/base;
  agora ela nem é consultada em post com preset — só fallback em
  formato sem preset (Stories/Reels/vídeo). Arte inteira encostando
  nas bordas arredondadas do preset, margem zero, em editor, gestor,
  portal e tela cheia.
- Tela cheia sem extremidades arredondadas (22/12): interno e cliente,
  independente de conteúdo/formato/preset — a tela cheia demonstra
  exatamente como o conteúdo consta, arte inteira encostando, cantos
  retos (caixa do Canva, imagem/vídeo direto e CapCut inclusos).
  Preview inline mantém as bordas arredondadas elegantes.
- Mobile tela cheia tudo preto ao redor (22/12): gestor e portal,
  fundo/viewport/barra do navegador preto puro, só a arte constando
  (inteira, cantos retos, preset verdade); desktop intocado.
- Banner do dia + menu Postagens (23/12): em Planejamento >
  Calendário (mensal e semanal, desktop e mobile), banner abaixo do
  calendário destrinchando o dia vigente por padrão — selecionar outra
  data destrincha aquela data (conteúdos e captações em ordem de
  horário/primeiro salve, cliente, formato/redes, status, miniatura,
  abrir/editar; dia vazio com mensagem elegante; respeita Cliente em
  foco). Novo menu dedicado Postagens (reordenável no desktop,
  configurável na barra/Mais do mobile, respeita Cliente em foco):
  Aprovado/Agendado/Publicado com filtros por status e busca, cada
  item pronto pra publicar de fato — abrir arte/link do Canva, copiar
  legenda completa (legenda + CTA + hashtags), só legenda ou só
  hashtags, preview/tela cheia, editar e marcar Agendado/Publicado.
  Nada é publicado sozinho nas redes.
- Textos padrão por cliente (23/12): em Configurações > Textos
  padrão, seletor Geral/padrão ou cliente específico — cada cliente
  pode ter seu texto de aprovação e de cobrança, persistido na mesma
  linha reservada (sem SQL novo); cliente sem texto próprio usa o
  geral. Ao gerar link, copiar texto de aprovação ou cobrar aquele
  cliente, o sistema usa automaticamente o texto dele. Prévia e
  variáveis mantidas; remover o texto próprio volta ao geral.
- Prévia do link com a logo do cliente (23/12): ao colar o link de
  aprovação no WhatsApp, a imagem da prévia (Open Graph) é a logo
  daquele cliente — logo da área do cliente se houver, senão a
  principal — composta no servidor em PNG 1200×630 na cor sólida do
  cliente (ou na cor de fundo da logo), com nome e "Portal de
  Aprovação"; SVG é rasterizado no servidor. Diagnóstico concreto da
  prévia genérica ("PD"): logs de produção mostraram o RPC público
  respondendo APPROVAL_LINK_INVALID pro token enviado (hash não
  encontrado no banco), com envs do servidor, anon key e rota OG
  provados corretos. Correção: gerar link agora insere, verifica pelo
  mesmo RPC público do portal/prévia e só então revoga os anteriores —
  link que não resolve nunca chega ao modal pra ser copiado. O
  WhatsApp cacheia a prévia por URL: link novo nasce com a logo, link
  já compartilhado pode manter a prévia antiga.

- 23/12/2026: menus da sidebar sem corte à direita; badge da subárea Aprovação rosa igual ao sino; CRM e Onboarding como subseções de Clientes; versículo do dia (NAA automático ou banco manual) no hero da Início, configurável em Configurações.
- 23/12/2026 (tarde): rodapé da sidebar expandida corrigido (ícones
  Configurações/Sair lado a lado, Recolher à direita; recolhida sem
  Sair, centrada) e hero da Início sem botões — o versículo do dia
  ocupa o lugar deles (configuração mantida em Configurações).
- 23/12/2026 (cofre do link): link de aprovação ativo dá pra acessar
  e recopiar normalmente em Posts e Aprovação > Links — o token de
  cada link novo fica guardado só na conta do gestor (assets kind
  'CofreLink', RLS do dono; portal só lê Roteiro/Captação, nunca o
  cofre; revogar/renovar apaga o token antigo). Copiar endereço,
  mensagem, Lembrete/Urgência com o link e Abrir como cliente a
  qualquer momento. Link gerado antes do cofre: gerar um novo uma
  vez. Modal alto não corta mais o título (casca limitada à viewport,
  rolagem interna).

- Post com opções de escolha (24/12): seletor Sim/Não no editor; um link só — cada página do design vira uma opção enumerada automaticamente no portal (3 páginas = Opções 1 a 3), cliente escolhe a vencedora ou pede ajuste indicando a opção. O portal abre com nenhuma opção selecionada (30/12): tocar numa opção seleciona e libera o botão verde “Aprovar Opção X”; sem toque, aprovação fica bloqueada. Modo 2 escolhas (30/12): no editor, 1 ou 2 escolhas; com 2, o cliente toca primeiro na principal (feed) e depois numa diferente pra secundária (grupos internos) — verdinho só libera com as duas, gestor/notificação mostram 🏆 principal + secundária, sem SQL novo. Post antigo com arte separada da Opção 2 continua valendo.
- Postagens mobile (24/12): card em coluna única no celular — arte inteira na proporção do preset/formato, título/badges/meta/legenda embaixo e ações em grade de largura total (Copiar legenda completa em destaque). Desktop intacto.
- Cliente em foco mobile (24/12): só ícone/logo do cliente + seletorzinho, sem texto cortado. Desktop intacto.
- Planejamento mais clean (28/12): removidos o banner explicativo de
  "Aguardando Aprovação" e a faixa "Link de aprovação por cliente" do
  topo do Planejamento, aproveitando melhor o espaço. Gerar link segue
  no botão do topo (cliente em foco) e nas áreas próprias; fila de
  aprovação intacta.
- Kanban topo fixo (28/12): cabeçalho de cada coluna parado no topo,
  cards rolando logo abaixo dele em corpo próprio, título da etapa
  inteiro sem corte quando a coluna está completa (quebra em linhas).

## Métricas sincronizadas Meta (28/12)

Métricas & Relatórios → Conectar contas: OAuth oficial da Meta
(Instagram profissional + Página do Facebook), vínculo do ativo ao
cliente, sincronização manual/automática (ao abrir e a cada 15 min
com a tela aberta), snapshots datados e posts recentes. O mês
sincronizado alimenta o relatório mensal e o portal do cliente.
Métrica que a API não entregar fica marcada como não entregue —
nunca inventada. TikTok/YouTube/LinkedIn: fase própria, OAuth de
cada rede.

Pré-requisitos (uma vez): rodar `supabase/metricas-meta-2026-12-28.sql`
no Supabase e cadastrar na Vercel `META_APP_ID`, `META_APP_SECRET`,
`META_REDIRECT_URI` (`https://SEU-SITE/api/metrics/meta/callback`) e
`METRICS_ENCRYPTION_KEY` (`openssl rand -base64 32`). Tokens ficam
criptografados AES-256-GCM no banco; a chave vive só na Vercel.
A própria tela mostra o passo a passo de criação do app da Meta e
das permissões (`pages_show_list`, `pages_read_engagement`,
`read_insights`, `instagram_basic`, `instagram_manage_insights`).

Contas de clientes em portfólios empresariais (28/12): o login
clássico com `scope` só mostra Páginas/Instagrams ligados direto ao
Facebook de quem autoriza. Pra liberar portfólio/ativos do cliente,
crie a configuração em Login do Facebook para empresas →
Configurações (segundo Configurações) → Criar configuração (token de
acesso do usuário, ativos Página + Conta do Instagram, mesmas
permissões) e cadastre o ID dela na Vercel como `META_CONFIG_ID`
(não é segredo) + redeploy. Com `META_CONFIG_ID`, a URL OAuth usa
`config_id` sem `scope`; a listagem de ativos cobre `/me/accounts`,
`/me/assigned_pages` e `/me/assigned_instagram_accounts` com dedupe
e tolerância a endpoint recusado. Erro na volta do OAuth fica em
banner dispensável na tela Conectar contas.

Foto dentro de moldura do Canva sumindo (29/12/2026): design editado
e link reaplicado mostrava o placeholder céu/grama na moldura. Causas
corrigidas na raiz: embed cacheado por até ~90 min (agora cache curto
de 2 min, editor sempre busca o design atual com `f=`, versão do embed
v=5), proxy `/_ajax/.../resources` descartando parâmetro novo do
player e recusando `blueprints` com mais de 512 caracteres (agora
repassa todos os parâmetros re-encodados, `extension` validado) e
teto de 2 MB na resposta de recursos (agora 10 MB). Testes em
`src/lib/canvaEmbed.test.mjs`.

Posts em destaque compacto (29/12/2026): número ao lado do título,
imagem maior embaixo do número na proporção do formato (4:5 feed,
9:16 vídeo, contain sem cortar) no gestor e no portal Relatórios.
Botão "Abrir" saiu do card: hover (desktop) ou pressionar (mobile)
sobre a imagem deixa ela inteira na cor do sistema com "Abrir"
sobreposto; clicar abre a publicação. Ícone de Alcance virou
barrinhas de gráfico (KPI e grade do gestor; portal/PDF não usam
ícone nessa grade).

Títulos completos + Audiência interna (29/12/2026): título das
publicações em destaque sem reticências no gestor, portal e PDF
(card do PDF cresce com as linhas). Subseção Audiência só no gestor
(fora do portal e do PDF do cliente): Instagram entrega idade,
gênero, cidade e país de seguidores e de quem engajou
(`follower_demographics`/`engaged_audience_demographics`, top 45 da
Meta, conta com menos de 100 seguidores/engajamentos pode vir vazia
com o motivo na tela) e alcance/visualizações de seguidores x não
seguidores (`follow_type`, 30 dias); Facebook Página só seguidores
por cidade e país (`page_follows_city`/`page_follows_country` — a
Meta removeu idade/gênero da Página). Leitura guardada no marcador
do snapshot (v4, sem SQL novo), backfill automático ao abrir
Métricas, cidade exibe as 8 maiores.

Audiência limpa + card no portal (29/12/2026, métricas v2026-12-29.7):
fora da tela a lista de erros crus da Meta ("Not enough users") e o
rodapé técnico — sem dado, só "Audiência disponível quando a conta
tiver volume suficiente". Audiência é sempre a leitura mais recente
da sincronização: dado antigo é irrelevante, sem preservar leitura
anterior nem histórico (sync grava a leitura de hoje mesmo vazia e a
tela lê só o snapshot mais recente). Card novo Audiência também nos
Relatórios do portal do cliente, na cor do banner, com ícones e sem
notas técnicas; SQL cumulativo atualizado expõe a audiência do
snapshot mais recente no bundle (sem `notes`) — antes de rodar, o
portal degrada sem o card.

Modo Audiência por post, só interno (29/12/2026, métricas
v2026-12-29.8): Posts em destaque nomeia o modo atual ("Engajamento")
e botão discreto no topo "Ver Audiência" muda totalmente os cards pra
audiência daquela publicação — seguidores x não seguidores de
alcance/visualizações (`breakdown=follow_type`) e idade/gênero/
cidade/país de quem foi alcançado
(`reached_audience_demographics`), do que a Meta entregar por mídia,
honesto quando não entregar; botão vira "Ver Engajamento". Portal do
cliente segue com o card Audiência separado, sem toggle. Backfill
automático: post sem a chave `audience` ressincroniza ao abrir.


Audiência de cada post concreta (29/12/2026, métricas v2026-12-29.10): auditoria da Graph vigente — `follow_type` (reach) e `follower_type` (views) são breakdowns documentados de conta (`period=day`, `metric_type=total_value`); demografia documentada é de conta (`follower/engaged_audience_demographics`, `period=lifetime` + `timeframe` + `breakdown` + `total_value`). A mídia não lista demografia nem split por seguidor, mas o sync tenta na mídia em sequência isolada com parâmetros exatos e variantes, token alternativo da conta irmã e diagnóstico com cada tentativa (sem token). Corrigido também o breakdown de views da conta (`follower_type`, antes `follow_type`). Modo Audiência por post mostra grade completa do próprio post (alcance/visualizações, split se vier, visitas/novos/link e conversões derivadas rotuladas), nota uma vez no topo da seção, sem repetir audiência da conta nem texto de desculpa por card. Backfill forçado: marcador v5 + audiência do post v2 ressincronizam ao abrir Métricas.

Audiência micro por post (29/12/2026, métricas v2026-12-29.11):
auditoria de todas as rotas oficiais (Graph com Facebook Login,
Instagram Login `instagram_business_manage_insights` em
graph.instagram.com e Unified Login) — nos três, demografia
(idade/gênero/cidade/país) e split seguidores x não seguidores são
métricas de CONTA; a lista de mídia não inclui demografia nem split.
O app mostra o micro por post (Post insights > Audience), a API não
libera. Concreto entregue: (1) sync passa a buscar também
`reached_audience_demographics` da conta — "Quem visualizou (últimos
30 dias)" na subseção Audiência do gestor e no card do portal, ao
lado de Seguidores/Quem engajou; backfill marcador v6 ao abrir
Métricas. (2) Modo Audiência por post igual ao exemplo do app:
"Importar audiência do app" em cada post pra colar os % de Quem
visualizou (seguidores x não) e Detalhes do público (Idade, País,
Gênero, Cidade), exibidos em barras % rotulados "importado do app",
guardados no JSON do post e preservados nas sincronizações. Nada
inventado nem estimado; se a Meta um dia entregar por mídia, o sync
já tenta as variantes e entra sozinho.

Audiência automática, sem manual (29/12/2026, métricas
v2026-12-29.12): Gabriel rejeitou importar do app — o botão/formulário
"Importar audiência do app" saiu da frente (dado já importado continua
guardado e visível, preservado no sync). O sync amplia as tentativas
automáticas na mídia: além de reached_audience_demographics em todos
os timeframes, tenta engaged/follower/audience_demographics e
breakdown age,gender na mídia, e split reach/views também com
period=day; cada tentativa entra no diagnóstico com a resposta exata
da Meta (sem token). Auditoria vigente: demografia e split são
documentados de conta em Graph Facebook Login, Instagram Login e
Unified Login/Business Suite — nenhuma rota oficial lista demografia
por mídia. Modo Audiência fica automático com o máximo real de cada
post + "Quem visualizou" da conta uma vez na subseção, sem enrolação
na tela. Backfill: marcador v7 + audiência do post v3.

## Linguagem macia (29/12/2026)

Nova camada visual na direção do Backoffice: Nunito, superfícies quentes, lateral/barras flutuantes em pílula, cantos generosos, hero acolhedor. Nenhuma função, dado ou preferência alterados.

## Correção de cores e lateral (29/12/2026)

Gabriel não gostou das trocas de cores: voltou o jogo anterior navy/lilás
(lateral e hero navy, fundo lavanda/escuro azulado), mantendo Nunito,
maciez e cantos generosos. Lateral recolhida centralizada com respiro
igual no topo e na base; nomes dos menus inteiros, sem reticências;
"Métricas & Relatórios" virou só "Insights". Toggle de audiência por post
removido dos Posts em destaque (só os cards de engajamento); a subseção
Audiência da conta continua.

## Busca global com pré-visualização (29/12/2026)

- Ao digitar na busca do topo, mini pré-visualização agrupada embaixo:
  Configurações e áreas, Clientes, Aprovação, Ideias, Posts, Roteiros,
  Contratos e Orçamentos, Captações, Planejamentos, Senhas e Acessos e
  Automações, com ícone ou logo/iniciais do cliente.
- Clicar leva direto ao local: configuração na subárea certa, cliente no
  cadastro com foco, aprovação na fila, post/ideia na prévia, roteiro e
  contrato/orçamento abertos no editor, captação aberta, planejamento/item
  aberto nos Destrinchados.
- Teclado: setas navegam, Enter abre, Esc fecha/limpa. Mobile: painel na
  largura do campo, sem corte lateral.

## Postagens Kanban × Geral (30/12/2026)

- Postagens abre em Kanban (Aprovado, Agendado, Publicado, Revisão)
  com a dinâmica de foco do Planejamento: selecionada + vizinhas
  completas, restante recolhido, sem rolagem horizontal, topo fixo.
- Dentro de cada coluna, o card é exatamente o card alinhado de
  Postagens (miniatura na proporção do preset/formato, ações sem
  botão Preview e sem "Só legenda"); arrastar muda de etapa, com
  confirmação ao mover para Publicado ou Revisão.
- Botão discreto Kanban × Geral no topo (preferência lembrada);
  Geral destrincha como antes, com filtro por status.
- Todos os blocos do mesmo tamanho nas duas vistas, sem sobra
  absurda: título/legenda com teto de linhas e ações embaixo.
- Correção do card no Kanban (30/12): miniatura grande à esquerda
  na proporção do preset (126×168 em coluna larga, igual à vista
  Geral), título/meta/legenda à direita e ações embaixo alinhadas,
  sem buraco entre miniatura e texto; coluna focada mais larga e,
  em coluna estreita, ações na largura toda do card sem sobrepor a
  legenda. Blocos do mesmo tamanho, sem espaçamento maluco.
- Card do Kanban compacto (30/12): preview sobe ao lado do título e
  embaixo dele ficam os ícones da próxima etapa (Aprovado →
  Agendado/Publicado, Agendado → Publicado, Revisão → Aprovado,
  Publicado → nenhum), clicáveis com tooltip e confirmação ao mover
  para Publicado/Revisão; no Kanban eles substituem os botões de
  texto "Marcar Agendado/Publicado" (a vista Geral mantém). Colunas
  laterais mais compactas, sem legenda sobrepondo o botão Copiar;
  blocos claramente separados dentro da coluna (fundo próprio, borda
  na cor da etapa, sombra e respiro).
- Ações reposicionadas (30/12, prints anotados do Gabriel — amarelo
  era só posição): Editar embaixo do preview, Legenda Completa e
  Abrir Arte na fileira e o bloco termina logo abaixo dela, sem
  sobra. Na visualização cheia (focada/Geral) os três ficam na
  mesma fileira; na compacta (lateral), Editar sob o preview e
  Legenda + Abrir na fileira seguinte. Altura natural do conteúdo,
  sem altura fixa com vão; ícones de próxima etapa, proporção do
  preset, separação e mesmo tamanho dos blocos intactos.
- Atalhos na fileira "Mover para:" (30/12, prints anotados):
  completa e compacta com ícones clicáveis mostram "Mover para:" +
  Agendado/Publicado numa fileira própria (um ícone só preenche
  uniformemente ao lado do rótulo; Publicado sem fileira, Revisão →
  Aprovado, Agendado → Publicado) e, na fileira seguinte, Editar,
  Legenda Completa e Abrir Arte preenchendo a largura sem vãos
  exagerados; o bloco termina logo abaixo. Botão Hashtags saiu do
  card (a legenda completa já leva as hashtags).
- Ícones clicáveis dentro do post idênticos aos do cabeçalho das
  colunas (círculo colorido sólido + ícone branco); só o fundo do
  botão expande pra preencher a fileira.
