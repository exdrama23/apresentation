# API Center - Apresentação

App de apresentações com dois modos no mesmo binário: apresentação simples com carrossel de papel e controle pelo celular, e modo técnico com código, fórmulas, gráficos, quadro branco e motor reveal.js.

## Requisitos

- Node 20 ou superior

## Comandos

```bash
npm install
npm run dev       # http://localhost:4300 (expõe também na rede local)
npm run dev:phone # mesmo dev com HTTPS, necessário para WebRTC fora de localhost
npm run build     # gera dist/ com tsc + vite (inclui service worker e manifest)
npm run preview   # serve o build em http://localhost:4300
```

## Recursos

### Apresentação

- Carrossel de slides com efeito de papel, autoplay e transições.
- Modo apresentador em janela separada, com cronômetro, contagem regressiva, blackout, tela branca e notas.
- Atalhos de teclado (`?` mostra a lista), grade de slides (`G`), ir para número, deep-link `#slide=N` e barra de progresso.
- Laser pointer local, laser remoto pelo celular e telestrator (rabisco sobre o slide).
- Gravação da apresentação em `.webm` com narração do microfone.
- Quatro temas visuais: escuro, claro, alto contraste e azul institucional.
- Analytics de tempo por slide com painel de estatísticas.

### Conteúdo técnico

- Editor de slides por blocos: texto, imagem, vídeo, Mermaid, código (Shiki), fórmula (KaTeX), gráfico (ECharts) e fundo.
- Quadro branco livre (Excalidraw) com persistência e exportação em PNG.
- Modo técnico com reveal.js: fragments, sub-slides verticais, highlight de código e edição de Markdown.
- Code runner seguro: JavaScript em Web Worker isolado com timeout e HTML/CSS em iframe com sandbox e CSP.

### Arquivos e integrações

- Persistência do deck em IndexedDB e exportação/importação `.json`.
- Exportação para PDF, PNG (zip), PPTX, HTML autocontido e Markdown do Slidev.
- Importação de PDF, Markdown (Slidev/Marp) e imagens em lote.
- PWA instalável com funcionamento offline.
- Colaboração ao vivo do deck (Yjs + y-webrtc) com presença e link de convite.

### Controle remoto pelo celular

- QR code para conectar na mesma rede (WebRTC) ou em redes diferentes (relay MQTT).
- Múltiplos celulares simultâneos, teleprompter privado, miniatura do próximo slide e envio de texto/link.
- Envio de arquivo do celular para o desktop.
- Enquetes e Q&A da plateia por um segundo QR.

Para WebRTC fora de `localhost` o navegador exige contexto seguro:

```powershell
$env:VITE_HTTPS=1; npm run dev
```

O modo "Redes diferentes" usa um broker MQTT público por padrão. O broker pode ser trocado no próprio modal do controle remoto (o valor vai para o celular pelo QR) ou em tempo de build:

```powershell
$env:VITE_RELAY_MQTT_URL='wss://seu-broker:8884/mqtt'; npm run build
```

## Estrutura

```
public/assets/pdf/           slides em JPEG e diagramas em SVG
src/components/presentation  módulo completo (deck, editor, captura, remoto, export, colaboração)
src/components/ui            carrossel de papel
src/views/docs               diagramas Mermaid e estilos do deck
src/App.tsx                  entra no deck e mostra a capa ao fechar
src/main.tsx                 monta o app ou as páginas de controle, plateia e apresentador
docs/ROADMAP.md              roadmap completo de implementação
```

O deck abre com os slides padrão definidos em `src/components/presentation/default-deck.ts`. Para trocar o conteúdo, edite esse arquivo mantendo as imagens em `public/assets/pdf/`, ou use o editor, a importação de arquivos e a persistência em IndexedDB.

## Rotas

| URL | Função |
|---|---|
| `/` | Apresentação |
| `?presenter=1` | Tela do apresentador |
| `?remote=CODIGO&net=lan\|relay` | Controle remoto no celular |
| `?audience=CODIGO&net=lan\|relay` | Enquetes e Q&A da plateia |
| `?collab=CODIGO` | Entrar na sessão de colaboração |

## Licenças

Todas as dependências usam licenças permissivas (MIT, Apache-2.0, ISC, BSD). Não há GPL/AGPL nem componentes pagos no bundle.

## Origem

Cópia do módulo de apresentação do projeto MicroFrontend. O original continua no repositório e não depende deste projeto.
