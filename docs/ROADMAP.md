# ROADMAP — API Center Presentations

> Documento de planejamento (não contém código de implementação).
> Base analisada: React 19 + Vite 6 + TypeScript strict, alias `@` → `src`,
> entrada em `src/main.tsx`, deck de exemplo em `src/components/presentation/default-deck.ts`.
> Convenção de rastreabilidade: **R01–R40** (R15 **excluído** por decisão do usuário).

---

## 1. Visão geral e objetivos

O produto é um **app de apresentações** que atende dois públicos no mesmo binário:

1. **Apresentação simples (não técnica):** abrir um deck, navegar por slides com efeito de papel
   (`paper-curl-carousel.tsx`), controlar pelo celular (QR/WebRTC/MQTT), tela de apresentador,
   atalhos, cronômetro, blackout e link compartilhável. Foco em **zero fricção**: escanear QR e
   apresentar.
2. **Modo técnico:** slides com código (Shiki), fórmulas (KaTeX), fragments, sub-slides,
   whiteboard (Excalidraw), gráficos (ECharts), embed de reveal.js e import/export de formatos
   de autoria (Markdown/Slidev/Marp/PPTX).

### Objetivos mensuráveis

- **O1 — Apresentar sem instalar nada:** controle remoto funcional em < 30 s (QR + WebRTC).
- **O2 — Confiabilidade offline:** deck abre e navega 100% offline após primeira visita (R34).
- **O3 — Portabilidade:** exportar qualquer deck para PDF/PPTX/HTML/Markdown sem perder conteúdo (R25–R30).
- **O4 — Conteúdo técnico de qualidade:** código com highlight, math, diagramas e whiteboard no mesmo palco.
- **O5 — Conformidade de licenças:** bundle **sem GPL/AGPL** e sem software de licença paga (ver §8).
- **O6 — Acessibilidade:** navegação por teclado e contraste AA verificáveis por axe (R36).

### Princípios de arquitetura

- **Domínio único do slide:** `PaperCurlItem` (`paper-curl-carousel.tsx`) é o contrato canônico do
  deck; novos tipos de bloco entram em `SlideBlock`/`SlideDraft` (`editor-capture.ts`) e são
  refletidos em `PaperCurlItem`.
- **Canais desacoplados:** apresentação ↔ celular já usa `slide-remote.ts` (comandos + snapshot);
  features remotas novas estendem esse canal, não criam um segundo transporte.
- **Persistência antes de export/colaboração:** o deck precisa de uma fonte serializável (R31)
  antes de qualquer export (R25–R30) ou sincronização (R32/R33).
- **Lazy-load de motores pesados:** Shiki, ECharts, Excalidraw, reveal.js e libs de export
  entram por `import()` dinâmico (padrão já usado com `SlideCanvas` em `presentation-deck.tsx`).

---

## 2. Cobertura R01–R40

| ID | Título | Grupo | Status | Fase |
|----|--------|-------|--------|------|
| R01 | Tela de apresentador em janela separada (BroadcastChannel) | A | **Concluído** | F1 |
| R02 | Cronômetro + contagem regressiva persistida | A | **Concluído** | F1 |
| R03 | Blackout (B) / tela branca (.) com dismiss | A | **Concluído** | F1 |
| R04 | Overlay de atalhos (?) | A | **Concluído** | F1 |
| R05 | Grade/overview (G/O) + pular por número | A | **Concluído** | F1 |
| R06 | Deep-link #slide=N + copiar link | A | **Concluído** | F1 |
| R07 | Barra de progresso + seção do slide | A | **Concluído** | F1 |
| R08 | Laser pointer local (L) | A | **Concluído** | F1 |
| R09 | Syntax highlight de código (Shiki) | B | **Concluído** | F2 |
| R10 | Fórmulas matemáticas (KaTeX) | B | **Concluído** | F2 |
| R11 | Fragments / animações por passo | B | **Concluído** | F2 |
| R12 | Slides aninhados / verticais | B | **Concluído** | F2 |
| R13 | Whiteboard livre (Excalidraw) | B | **Concluído** | F2 |
| R14 | Gráficos de dados (ECharts) | B | **Concluído** | F2 |
| R15 | Celular como mouse/trackpad | — | **EXCLUÍDO (fora de escopo)** | — |
| R16 | Code runner / snippet demonstrativo seguro | B | **Concluído** | F2 |
| R17 | Laser remoto (dedo no celular → dot no desktop) | C | **Concluído** | F5 |
| R18 | Teleprompter/notas no celular (privado) | C | **Concluído** | F5 |
| R19 | Miniatura do próximo slide no celular | C | **Concluído** | F5 |
| R20 | Enviar texto/link do celular para o desktop | C | **Concluído** | F5 |
| R21 | Enviar arquivo do celular (canal binário) | C | **Concluído** | F5 |
| R22 | Múltiplos celulares (papéis por peer) | C | **Concluído** | F5 |
| R23 | Enquetes/Q&A da plateia (segundo QR) | C | **Concluído** | F5 |
| R24 | Telestrator (rabisco sobre o slide pelo celular) | C | **Concluído** | F5 |
| R25 | Exportar deck para PDF | D | **Concluído** | F3 |
| R26 | Exportar PNG por slide + PPTX | D | **Concluído** | F3 |
| R27 | Exportar HTML standalone | D | **Concluído** | F3 |
| R28 | Importar Markdown / Slidev / Marp | D | **Concluído** | F4 |
| R29 | Importar PPTX (via PDF) e imagens em lote | D | **Concluído** | F4 |
| R30 | Exportar para Slidev (.md) | D | **Concluído** | F4 |
| R31 | Persistência IndexedDB (idb) + import/export .json | E | **Concluído** | F3 |
| R32 | Colaboração ao vivo (Yjs + y-webrtc) | E | **Concluído** | F6 |
| R33 | Nuvem opcional (Supabase/Firebase) | E | **Não implementado (opcional)** | F6 |
| R34 | PWA offline (vite-plugin-pwa) + instalar no celular | E | **Concluído** | F6 |
| R35 | Temas / templates de slide | E | **Concluído** | F3 |
| R36 | Acessibilidade (axe) + alto contraste | E | **Concluído** | F7 |
| R37 | Gravação com narração (getDisplayMedia + MediaRecorder) | E | **Concluído** | F7 |
| R38 | Broker MQTT próprio/configurável + rate limit | E | **Concluído** | F5 |
| R39 | reveal.js como motor técnico embedável (iframe + postMessage) | Extra | **Concluído** | F2 |
| R40 | Analytics de tempo por slide | Extra | **Concluído** | F3 |

**Legenda de status:** *Concluído* = implementado, com build verde e publicado.
*Não implementado (opcional)* = fora do escopo atual por decisão do usuário. *Excluído* = não será implementado.

**Situação em 13/12/2026:** R01–R40 implementados, com exceção de R15 (excluído por decisão do usuário)
e R33 (nuvem opcional, mantida fora do escopo).

---

## 3. Fases / milestones

Estimativas em **dias-dev** (1 dev sênior, incluindo testes manuais da fase).

### Fase 1 — MVP de apresentação (R01–R08) · ~6 dias · **CONCLUÍDA**

- **Objetivo:** apresentar de forma confiável com atalhos, cronômetro, blackout, overview,
  deep-link, progresso, laser e janela de apresentador.
- **Itens:** R01, R02, R03, R04, R05, R06, R07, R08.
- **Dependências:** deck existente (`presentation-deck.tsx`) e carrossel (`paper-curl-carousel.tsx`).
- **Riscos:** sincronização da janela do apresentador (BroadcastChannel entre abas); conflito de
  atalhos com inputs de editor; resize do canvas em janelas separadas.
- **Critérios de aceite:**
  - `npm run build` sem erros de `tsc`.
  - Janela de apresentador reflete slide atual/próximo/notas em < 100 ms.
  - B oculta o palco e qualquer tecla/clique restaura; `.` mostra tela branca.
  - `?` lista todas as teclas; G/G novamente fecha; dígitos + Enter pulam para N.
  - `#slide=N` abre no slide N e "copiar link" gera URL correta.
  - Barra mostra `N/total` + rótulo de seção; laser segue o mouse só com L ativo.

### Fase 2 — Motor técnico de slides (R09, R10, R11, R12, R13, R14, R16, R39) · ~13,5 dias

- **Objetivo:** permitir conteúdo técnico de alta qualidade no mesmo palco.
- **Dependências:** Fase 1 (navegação/atalhos estáveis) e contrato `SlideBlock` (`editor-capture.ts`).
- **Riscos:** peso do bundle (Shiki/ECharts/Excalidraw) degrada primeira carga → lazy + code-split;
  fragments interagem com autoplay; sub-slides mudam o cálculo de índice (progresso/deep-link);
  code runner é vetor de execução arbitrária → sandbox isolado e opcional.
- **Critérios de aceite:**
  - Bloco `code` renderiza highlight Shiki em editor e canvas; tema claro/escuro.
  - `$...$`/`$$...$$` renderiza KaTeX; falha de parse mostra texto puro sem quebrar slide.
  - Fragmentos avançam com → antes de trocar de slide; autoplay respeita steps.
  - Navegação vertical (sub-slides) com setas ↑/↓ e índice composto correto na barra.
  - Excalidraw abre como whiteboard e persiste no `SlideDraft`; nada de tldraw/PlantUML.
  - ECharts renderiza a partir de spec JSON embutida no bloco.
  - reveal.js embutido via iframe `sandbox` + `postMessage` sem substituir o painel.
  - Code runner (R16) desabilitado por padrão; quando ativo, roda em iframe sandbox sem acesso ao DOM pai.

### Fase 3 — Persistência, export e telemetria (R31, R35, R25, R26, R27, R40) · ~10 dias

- **Objetivo:** deck editável sobrevive a reload e pode ser exportado.
- **Dependências:** R31 **antes** de R25/R26/R27/R40 (export lê o modelo persistido);
  R35 depende do schema de blocos da Fase 2.
- **Riscos:** fidelidade visual do PDF/PPTX vs. WebGL do carrossel (renderizar por `html-to-image`
  / snapshot, não WebGL); tamanho de armazenamento; migração de versão do schema.
- **Critérios de aceite:**
  - Deck persiste em IndexedDB e reabre idêntico; export/import `.json` faz round-trip fiel.
  - PDF tem 1 página por slide, proporção 1440×900; PNG por slide exportável.
  - PPTX abre no PowerPoint/LibreOffice com imagens posicionadas.
  - HTML standalone funciona offline, sem servidor e sem CDN.
  - Temas aplicáveis a todo o deck e persistidos.
  - R40 registra tempo por slide e exibe relatório; dados sobrevivem ao reload.

### Fase 4 — Importação avançada (R28, R29, R30) · ~7 dias

- **Objetivo:** trazer autoria externa para o deck e devolver para Slidev.
- **Dependências:** **R09 antes de R28** (fences de código precisam de highlight); R31 (modelo
  serializável) e R25/R29 (PPTX→PDF reaproveita pipeline de PDF).
- **Riscos:** Markdown/Slidev/Marp têm dialetos divergentes; PPTX→PDF perde editabilidade;
  imagens em lote podem estourar memória.
- **Critérios de aceite:**
  - Importa `.md` (Slidev/Marp) mapeando `---` em slides, headings em título e fences em `code`.
  - Importa PPTX convertido para PDF via `pdfjs-dist` (pipeline de `pdf-import.ts`).
  - Importa lote de imagens como slides na ordem escolhida.
  - R30 gera `.md` compatível com Slidev que reabre o deck no próprio Slidev.

### Fase 5 — Controle remoto estendido (R38, R17–R24) · ~15 dias

- **Objetivo:** transformar o celular em ferramenta completa de apresentação (sem mouse de SO).
- **Dependências:** canal remoto existente (`slide-remote.ts`, `mount-remote.ts`,
  `remote-control.tsx`, `remote-canvas.tsx`); **R38 primeiro** (broker próprio + rate limit) para
  viabilizar múltiplos peers e envio de arquivos com segurança.
- **Riscos:** latência do laser remoto; limite de tamanho do data channel para arquivos;
  múltiplos peers e papéis; Q&A exigir segundo canal/QR; telestrator precisa mapear coordenadas
  do celular para o palco.
- **Critérios de aceite:**
  - R38 usa broker configurável (`VITE_RELAY_MQTT_URL`) e aplica rate limit por peer.
  - Dedo no celular move dot no desktop com latência percebida aceitável (< 150 ms em LAN).
  - Notas privadas só aparecem no celular; miniatura do próximo slide aparece no celular.
  - Texto/link colado no desktop; arquivo chega íntegro via canal binário.
  - Dois celulares conectados com papéis distintos; Q&A recebe perguntas da plateia por segundo QR.
  - Telestrator desenha sobre o slide e limpa sob demanda.

### Fase 6 — Colaboração, nuvem e PWA (R32, R33, R34) · ~7,5 dias

- **Objetivo:** edição colaborativa, backup opcional em nuvem e uso offline instalável.
- **Dependências:** R31 (modelo) e R32 reaproveita `trystero` já presente; R33 é **opcional** e
  plugável (sem tornar a nuvem obrigatória).
- **Riscos:** conflitos de edição (Yjs resolve, mas exige bind ao editor); custo/limites de
  Supabase/Firebase; PWA cache stale após deploy.
- **Critérios de aceite:**
  - Dois navegadores editam o mesmo deck ao vivo com convergência Yjs.
  - Nuvem salva/carrega deck e gera link compartilhável; ausência de config não quebra o app.
  - PWA instalável no celular, abre offline e atualiza com versionamento de cache.

### Fase 7 — Qualidade, acessibilidade e gravação (R36, R37) · ~3,5 dias

- **Objetivo:** fechar lacunas de acessibilidade e permitir gravar a apresentação.
- **Dependências:** Fase 1 (atalhos/palco) e Fase 3 (export) para gravar/validar.
- **Riscos:** `getDisplayMedia` exige gesto e HTTPS; MediaRecorder varia por navegador; contraste
  pode conflitar com temas.
- **Critérios de aceite:**
  - axe sem violações críticas nas telas principais; modo alto contraste funcional.
  - Gravação gera `.webm` de tela + narração do microfone e baixa o arquivo.

---

## 4. Ordem sugerida de execução (e justificativa)

```
F1 (MVP)  →  F2 (motor técnico)  →  F3 (persistência+export)  →  F4 (import)
                                       │
                                       ├─→ F5 (remoto estendido; R38 primeiro)
                                       ├─→ F6 (colaboração/nuvem/PWA)
                                       └─→ F7 (qualidade/gravação)
```

Dependências que explicam a ordem:

- **R31 antes de R25/R26/R27/R30/R32/R33/R40** — todos consomem um modelo serializável persistido.
- **R09 antes de R28** — importação de Markdown precisa renderizar fences de código com highlight.
- **F2 antes de F3** — export/temas precisam do schema final de blocos (código, math, fragments, chart).
- **R25/R29 antes de R29 completo** — PPTX→PDF reaproveita o pipeline PDF (`pdf-import.ts`).
- **R38 antes de R17–R24** — broker próprio + rate limit são pré-requisito de múltiplos peers,
  arquivos e Q&A; o broker público (`broker.hivemq.com`) não deve carregar esses fluxos.
- **R17/R24 dependem do canal remoto existente** — estendem `RemoteCommand`/snapshot em `slide-remote.ts`.
- **R33/R32 depois de R31** — colaboração e nuvem operam sobre o deck persistido.
- **R37 depois de F3** — gravação usa export/snapshot para compor a captura.

Paralelização possível: F4 (import) e F5 (remoto) podem correr em paralelo após F3; F6 e F7 em
paralelo ao fim de F5.

---

## 5. Arquitetura-alvo por feature (arquivos reais como base)

### Base atual (não alterar contrato sem migração)
- `src/main.tsx` — roteia app / `?remote=`; **novo:** ramo para página de apresentador.
- `src/App.tsx` — shell da aplicação.
- `src/components/presentation/presentation-deck.tsx` — deck + toolbar + autoplay + host remoto.
- `src/components/ui/paper-curl-carousel.tsx` — `PaperCurlItem` (contrato canônico), WebGL.
- `src/components/presentation/editor-capture.ts` — `SlideBlock`, `SlideDraft`, `buildSlideMarkup`.
- `src/components/presentation/slide-editor.tsx` — editor; `slide-order.tsx` — reordenação.
- `src/components/presentation/pdf-import.ts` — PDF via `pdfjs-dist`.
- `src/components/presentation/slide-canvas.tsx` — quadro Mermaid zoom/pan.
- `src/components/presentation/slide-remote.ts` — canal WebRTC/MQTT (comandos/snapshot).
- `src/components/presentation/mount-remote.ts`, `remote-control.tsx`, `remote-canvas.tsx` — página de controle.
- `src/components/presentation/default-deck.ts` — deck inicial.
- `vite.config.ts` — alias `@`, porta 4300, HTTPS opcional (`VITE_HTTPS`).

### Fase 1 (novos/alterados)
- **R01** novo `src/components/presentation/presenter-window.tsx` + `presenter-channel.ts`
  (BroadcastChannel); `presentation-deck.tsx` publica estado; `main.tsx` abre janela.
- **R02/R07** `src/components/presentation/presentation-hud.tsx` (cronômetro, progresso, seção);
  persistência em localStorage.
- **R03/R04/R05/R08** `src/components/presentation/stage-overlays.tsx` (blackout, atalhos, grade,
  laser); handler de teclado em `presentation-deck.tsx`.
- **R06** util de deep-link em `presentation-deck.tsx` + `#slide=N` no `main.tsx`.

### Fase 2
- **R09/R10/R11/R12** estender `SlideBlock` em `editor-capture.ts`
  (`code`, `math`, `fragment`, `subslide`); render em `slide-editor.tsx` e `slide-canvas.tsx`;
  novo `src/components/presentation/blocks/` (code-block, math-block, fragment-controller).
- **R13** novo `src/components/presentation/whiteboard.tsx` (Excalidraw lazy); persistir em `SlideDraft`.
- **R14** novo `src/components/presentation/blocks/chart-block.tsx` (ECharts lazy).
- **R16** novo `src/components/presentation/blocks/code-runner.tsx` (iframe sandbox opt-in).
- **R39** novo `src/components/presentation/reveal-embed.tsx` (iframe + `postMessage`).
- Necessário: `slide-canvas.tsx` e `buildSlideMarkup` em `editor-capture.ts` cientes dos novos blocos.

### Fase 3
- **R31** novo `src/lib/deck-store.ts` (idb: `openDB`, versionamento, migração) +
  `src/components/presentation/deck-io.ts` (export/import `.json`); `default-deck.ts` vira seed.
- **R35** novo `src/lib/themes.ts` + `src/components/presentation/theme-picker.tsx`.
- **R25** novo `src/lib/export/pdf-export.ts` (jsPDF/pdf-lib) usando snapshots de `html-to-image`.
- **R26** novo `src/lib/export/png-export.ts` + `src/lib/export/pptx-export.ts` (pptxgenjs).
- **R27** novo `src/lib/export/html-export.ts` (bundle estático autocontido).
- **R40** novo `src/lib/analytics.ts` (tempo por slide, persistido no mesmo store).

### Fase 4
- **R28** novo `src/components/presentation/import-markdown.ts` (parser Slidev/Marp) usando R09.
- **R29** estender `pdf-import.ts` + novo `src/components/presentation/import-batch.ts` (imagens).
- **R30** novo `src/lib/export/slidev-export.ts` (gera `.md`).

### Fase 5
- **R38** alterar `slide-remote.ts` (broker configurável, rate limit) + `.env`/`vite-env.d.ts`.
- **R17/R20/R21/R24** estender `RemoteCommand`/payload em `slide-remote.ts`; render no desktop
  (`presentation-deck.tsx`) e UI em `remote-control.tsx`/`remote-canvas.tsx`.
- **R18/R19** novo `src/components/presentation/remote-teleprompter.tsx` + geração de miniatura
  (canvas→dataURL) no snapshot.
- **R22** modelo de papéis por peer em `slide-remote.ts` (`hello` com role).
- **R23** novo `src/components/presentation/audience-page.tsx` (segundo QR/URL) + `mount-audience.ts`.

### Fase 6
- **R32** novo `src/lib/collab.ts` (Yjs + y-webrtc, reusa `trystero`); bind em `slide-editor.tsx`.
- **R33** novo `src/lib/cloud/supabase.ts` (opcional, lazy; sem import estático obrigatório).
- **R34** `vite.config.ts` (vite-plugin-pwa) + `public/manifest.webmanifest` + service worker.

### Fase 7
- **R36** auditoria axe + `src/style.css`/`tokens.css` com tema alto contraste + `src/lib/a11y.ts`.
- **R37** novo `src/lib/recording.ts` (`getDisplayMedia` + `MediaRecorder` → `.webm`).

---

## 6. Decisões de bibliotecas (licença e justificativa)

| Feature | Biblioteca | Licença | Justificativa |
|---------|-----------|---------|---------------|
| R09 | **Shiki** | MIT | Highlight preciso, sem runtime GPL; lazy por linguagem. |
| R10 | **KaTeX** | MIT | Math rápido, sem MathJax pesado. |
| R13 | **Excalidraw** | MIT | Substitui tldraw (paga) e PlantUML (GPL). |
| R14 | **ECharts** | Apache-2.0 | Gráficos ricos, licença compatível. |
| R25/R26 | **jspdf / pdf-lib / pptxgenjs** | MIT | Export PDF/PPTX sem GPL. |
| R29 | **pdfjs-dist** (já instalado) | Apache-2.0 | Já usado em `pdf-import.ts`. |
| R27 | build próprio + `html-to-image` | MIT / própria | HTML standalone sem runtime externo. |
| R31 | **idb** | ISC | Wrapper leve de IndexedDB. |
| R32 | **Yjs + y-webrtc** | MIT | CRDT + WebRTC; reusa `trystero`. |
| R33 | **Supabase / Firebase** | Apache-2.0 (cliente) | Nuvem opcional, plugável. |
| R34 | **vite-plugin-pwa** | MIT | Service worker + manifest. |
| R36 | **@axe-core/react** | MPL-2.0 (dev-only) | Auditoria em dev; não vai ao bundle. |
| R39 | **reveal.js** | MIT | Motor técnico embedável. |
| Ícones | **lucide-react** | ISC | Ícones leves. |

**Proibido no bundle:** PlantUML (GPL), tldraw (licença própria paga), qualquer GPL/AGPL.

### Dependências a instalar por fase

- **F1:** nenhuma (usa APIs nativas: BroadcastChannel, localStorage).
- **F2:** `shiki`, `katex`, `@excalidraw/excalidraw`, `echarts`.
- **F3:** `idb`, `jspdf`, `pdf-lib`, `pptxgenjs` (opcional p/ R27: nenhuma nova além de `html-to-image` já presente).
- **F4:** nenhuma nova (reusa `pdfjs-dist`, Shiki).
- **F5:** nenhuma nova obrigatória; broker via config (`mqtt` já instalado).
- **F6:** `yjs`, `y-webrtc`, `@supabase/supabase-js`, `vite-plugin-pwa` (dev).
- **F7:** nenhuma nova; `@axe-core/react` (dev, opcional).

---

## 7. Estratégia de testes / QA por fase

Regra geral: `npm run build` (`tsc && vite build`) **obrigatório** ao fim de cada fase, com
`strict` sem erros. Testes de fumaça manuais em `npm run dev` (porta 4300, LAN) e HTTPS
(`VITE_HTTPS=1`) quando a feature exigir mídia/segurança.

**Fase 1 (regressão crítica do controle remoto):**
- Apresentar deck de `default-deck.ts`; todas as teclas de R02–R08.
- Abrir apresentador em segunda janela e conferir sincronia.
- Celular via `?remote=CODIGO`: next/prev/auto/open canvas continuam funcionando (não regredir).
- Deep-link `#slide=N` em aba anônima.

**Fase 2:** code/math/fragments/sub-slides em editor e canvas; Excalidraw abre/fecha;
ECharts renderiza; reveal embed não vaza `postMessage`; code runner bloqueado por padrão.

**Fase 3:** reload preserva deck; export/import `.json` round-trip; PDF/PNG/PPTX/HTML abrem
externamente; R40 mede tempo e sobrevive ao reload.

**Fase 4:** importar `.md`, PPTX→PDF e lote de imagens; exportar Slidev e reabrir no Slidev.

**Fase 5:** broker próprio configurado; dois celulares com papéis; laser remoto; colar texto;
enviar arquivo; Q&A por segundo QR; telestrator.

**Fase 6:** dois navegadores colaborando; salvar na nuvem e link compartilhável; instalar PWA e
abrir offline.

**Fase 7:** axe sem violações críticas; alto contraste; gravar `.webm` com narração e validar
playback.

Regressões a manter em toda fase: navegação remota (WebRTC + relay), autoplay, reordenação
(`slide-order.tsx`), importação PDF existente.

---

## 8. Riscos jurídicos / técnicos e mitigações

| Risco | Tipo | Mitigação |
|-------|------|-----------|
| PlantUML/tldraw por engano | Jurídico | Bloquear no review de `package.json`; usar Excalidraw (MIT). |
| Dependência GPL/AGPL transitiva | Jurídico | `npm ls` + checagem de licença no CI antes de release. |
| Broker público `broker.hivemq.com` instável/abusável | Técnico | R38 broker configurável + rate limit; fallback WebRTC LAN. |
| **Mouse de SO pelo celular** | Técnico | Limitação de browser; já contornada por injeção no DOM (eventos sintéticos). R15 excluído — não tentar controle de SO. |
| Peso do bundle (Shiki/ECharts/Excalidraw/reveal) | Técnico | Lazy `import()`, code-split, preload sob demanda (padrão `slide-preload.ts`). |
| Fidelidade de export vs. WebGL | Técnico | Exportar por snapshot (`html-to-image`), não pelo shader do carrossel. |
| Code runner = execução arbitrária | Segurança | Opt-in, iframe `sandbox` sem `allow-same-origin`, sem acesso ao DOM pai. |
| `getDisplayMedia`/MediaRecorder exigem HTTPS e gesto | Técnico | Exigir `VITE_HTTPS=1`; tratar permissão negada com mensagem clara. |
| Conflitos de edição colaborativa | Técnico | CRDT Yjs; bind no editor, não em strings soltas. |
| Cache PWA stale após deploy | Técnico | Versionar cache; `skipWaiting` controlado + aviso de update. |
| Perda de dados no IndexedDB | Técnico | Migração versionada + export `.json` como backup. |

---

## 9. Definition of Done por fase

Uma fase está **pronta** quando:

1. Todos os itens R da fase implementados e acessíveis pela UI.
2. `npm run build` verde (`tsc` strict + `vite build`), sem `any` novo não justificado.
3. Testes de fumaça da fase executados; **controle remoto sem regressão**.
4. Critérios de aceite da fase (§3) verificados manualmente e registrados.
5. Nenhuma dependência GPL/AGPL/paga adicionada; licenças conferidas.
6. Documentação mínima atualizada (README/`docs/`) e IDs R rastreáveis no código/PR.
7. Sem `console.error` em fluxo normal; erros de permissão tratados com UI.

---

## 10. Backlog priorizado final

| ID | Título | Fase | Esforço (d) | MoSCoW | Dependências |
|----|--------|------|-------------|--------|--------------|
| R01 | Tela de apresentador (BroadcastChannel) | F1 | 2 | Must | deck atual |
| R02 | Cronômetro + contagem regressiva | F1 | 0,5 | Must | — |
| R03 | Blackout / tela branca | F1 | 0,5 | Must | — |
| R04 | Overlay de atalhos | F1 | 0,5 | Must | R02–R03 |
| R05 | Grade/overview + pular por número | F1 | 1 | Must | — |
| R06 | Deep-link #slide=N + copiar link | F1 | 0,5 | Must | — |
| R07 | Barra de progresso + seção | F1 | 0,5 | Must | R05 |
| R08 | Laser pointer local | F1 | 0,5 | Must | — |
| R09 | Syntax highlight (Shiki) | F2 | 2 | Must | F1 |
| R10 | Fórmulas (KaTeX) | F2 | 1 | Should | F1 |
| R11 | Fragments | F2 | 1,5 | Should | R09 |
| R12 | Slides aninhados/verticais | F2 | 1,5 | Could | R05 |
| R13 | Whiteboard Excalidraw | F2 | 2 | Should | — |
| R14 | Gráficos ECharts | F2 | 1,5 | Should | — |
| R15 | Celular como mouse | — | — | **Excluído** | — |
| R16 | Code runner seguro | F2 | 2 | Could | R09 |
| R17 | Laser remoto | F5 | 2 | Should | R38, canal remoto |
| R18 | Teleprompter no celular | F5 | 1 | Should | canal remoto |
| R19 | Miniatura do próximo slide | F5 | 1,5 | Should | canal remoto |
| R20 | Enviar texto/link | F5 | 0,5 | Could | canal remoto |
| R21 | Enviar arquivo (binário) | F5 | 1,5 | Could | R38 |
| R22 | Múltiplos celulares | F5 | 2 | Should | R38 |
| R23 | Enquetes/Q&A | F5 | 2,5 | Should | R22 |
| R24 | Telestrator | F5 | 2 | Could | R17 |
| R25 | Export PDF | F3 | 1,5 | Must | R31 |
| R26 | Export PNG + PPTX | F3 | 2 | Should | R31 |
| R27 | Export HTML standalone | F3 | 2 | Should | R31 |
| R28 | Import Markdown/Slidev/Marp | F4 | 3 | Should | R09, R31 |
| R29 | Import PPTX + imagens | F4 | 2,5 | Could | R25, pdf-import |
| R30 | Export Slidev | F4 | 1,5 | Could | R28 |
| R31 | Persistência IndexedDB + .json | F3 | 2 | Must | — |
| R32 | Colaboração Yjs | F6 | 3 | Could | R31 |
| R33 | Nuvem opcional | F6 | 3 | Could | R31 |
| R34 | PWA offline | F6 | 1,5 | Should | F1 |
| R35 | Temas/templates | F3 | 1,5 | Should | F2 |
| R36 | Acessibilidade + alto contraste | F7 | 1,5 | Should | F1 |
| R37 | Gravação com narração | F7 | 2 | Could | F3 |
| R38 | Broker MQTT próprio + rate limit | F5 | 2 | Must | canal remoto |
| R39 | reveal.js embed | F2 | 2 | Should | F1 |
| R40 | Analytics de tempo por slide | F3 | 1 | Could | R31 |

**Total estimado:** ~62,5 dias-dev (R15 excluído). Caminho crítico:
`F1 → F2 → R31 → F3 → F4/R38 → F5 → F6/F7`.
