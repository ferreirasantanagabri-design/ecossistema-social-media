# Ecossistema Social Media — pacote externo Next.js + Supabase

Este pacote é a base externa e publicável do Ecossistema Social Media: área do
gestor com login, clientes, posts, ativos/prompts, métricas mensais e portal
público de aprovação por Link Mágico em `/aprovar/[token]`, sem senha para o
cliente e sem expor dados de outros clientes.

> Importante: este pacote **não** é uma cópia pixel a pixel de toda a
> demonstração interna do Muse. O que está funcional aqui é o núcleo real
> para publicar: login do gestor, cadastro/listagem de clientes, cadastro de
> posts e troca de status, geração/regeneração do link de aprovação, ativos e
> métricas simples, e o portal público completo de aprovação. CRM visual
> completo, calendário/kanban arrastável, cofre avançado, relatórios ricos e
> motor visual de automações são estrutura pronta para expandir sobre os
> serviços e tabelas já criados — não estão fingidos como prontos.

## Estrutura

```text
src/
  app/
    page.tsx                 página inicial
    login/page.tsx           login do gestor (Supabase Auth)
    gestor/page.tsx          área do gestor
    aprovar/[token]/page.tsx portal público do cliente (sem login)
  components/PostPreview.tsx preview do post
  lib/supabase/              clientes browser/server (só anon key)
  services/                  clients, posts, approvals, assets, metrics,
                             automations, auth — queries só aqui
  types/domain.ts            tipos e status oficiais
supabase/
  schema.sql                 SQL completo para colar no Supabase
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
4. Confira as 3 abas: **Para Aprovar**, **Calendário Aprovado** e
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

Não há variável de `service_role` neste pacote, de propósito. Se um dia você
criar tarefas administrativas no servidor, ela deve ficar só em variável de
servidor na Vercel, nunca com prefixo `NEXT_PUBLIC_` e nunca no navegador.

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

## Próximos passos sugeridos

1. Publicar e testar com um cliente fictício em aba anônima.
2. Trocar o nome/cor da página inicial pela identidade da sua agência.
3. Expandir, nesta ordem: calendário/kanban do gestor, CRM de leads,
   relatórios com gráficos, automações e upload de artes no Supabase Storage.
