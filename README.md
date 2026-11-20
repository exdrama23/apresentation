# API Center - Apresentação

Projeto independente com o módulo de apresentação do APIcenter: carrossel de slides com efeito de papel, editor, importação de PDF, autoplay e controle remoto pelo celular.

## Requisitos

- Node 20 ou superior

## Comandos

```bash
npm install
npm run dev      # http://localhost:4300 (também expõe na rede local)
npm run build    # gera dist/ com tsc + vite
npm run preview  # serve o build em http://localhost:4300
```

## Controle remoto pelo celular

Abra a apresentação, clique no ícone de celular e leia o QR. O celular precisa estar na mesma rede do computador. Para usar WebRTC fora de `localhost` o navegador exige contexto seguro, então rode com HTTPS:

```powershell
$env:VITE_HTTPS=1; npm run dev
```

A opção "Redes diferentes" usa um broker MQTT público por padrão. Para apontar para outro relay, defina `VITE_RELAY_MQTT_URL` antes do build.

## Estrutura

```
public/assets/pdf/          slides em JPEG e diagramas em SVG
src/components/presentation módulo completo (deck, editor, canvas, controle remoto)
src/components/ui/          carrossel de papel
src/views/docs/             diagramas Mermaid e estilos do deck
src/App.tsx                 entra no deck e mostra a capa ao fechar
src/main.tsx                monta o app ou a página de controle (?remote=CODIGO)
```

O deck abre com os 13 slides padrão definidos em `src/components/presentation/default-deck.ts`. Para trocar o conteúdo, edite esse arquivo mantendo as imagens em `public/assets/pdf/`.

## Origem

Cópia do módulo de apresentação do projeto MicroFrontend. O original continua no repositório e não depende deste projeto.
