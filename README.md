# Skybirds Prototype

Protótipo mobile-first inspirado em **Steambirds Alliance** — exploração aérea livre em um mundo aberto procedural infinito com estética *dieselpunk* em horário dourado.

## Jogar Online
Acesse diretamente no celular ou navegador:
**https://seytanir.github.io/skybirds-prototype/**

> Dica no celular: abra no Chrome/Safari e use **Adicionar à tela inicial** para uma experiência mais limpa em tela cheia.

## Artes Conceituais

| Mundo (Arquipélago Dieselpunk) | Biplano Albatroz Mk.I |
| :---: | :---: |
| ![Mundo conceitual](assets/concept/world-concept.jpg) | ![Folha de poses do avião](assets/concept/plane-sheet.jpg) |

## Controles
- **Mobile:** toque e arraste em qualquer lugar da tela (analógico virtual flutuante) + botão **TURBO** no canto inferior direito.
- **Desktop:** `WASD` / Setas para voar (ou alterne para seguir o **Mouse**), `Espaço` / `Shift` para Turbo, scroll ou botão de Zoom, `R` para gerar um novo mapa (*seed*), `M` para som e `H` para o **Modo Arte** (esconde a HUD).

## Recursos Implementados
- **Mundo procedural infinito** em 6 biomas (*Mar de Cobalto*, *Arquipélago Esmeralda*, *Serras de Bronze*, *Dunas de Âmbar*, *Pântano de Vapor* e *Picos Nebulosos*) com chunks sem emendas, *hillshading* direcional e marcos animados (moinhos de latão, faróis, gêiseres de vapor e veleiros).
- **Avião animado Albatroz Mk.I** com *banking*, hélice em rotação, sombra projetada, cachecol com física, rastros nas asas e pós-combustão no turbo.
- **Atmosfera em paralaxe** com nuvens *cumulus*, sombras no solo, partículas de vento reativas à velocidade e vinheta dourada.
- **Áudio procedural (Web Audio API)** com ronco de hélice modulado pela velocidade, vento ambiente e acorde ao descobrir um novo bioma.
- **Minimapa radar circular**, telemetria (`kt`, coordenadas), troca de *seed* e **Modo Arte**.

## Estrutura
```text
index.html              # Interface HUD + carregamento modular
src/
  noise.js              # PRNG semeado + Simplex 2D / fBM / ridged / warp
  biomes.js             # Biomas, cores e geração determinística de props
  world.js              # Chunks infinitos, hillshading, overlay sem cortes e animações
  aircraft.js           # Física de voo e renderização animada do Albatroz Mk.I
  atmosphere.js         # Nuvens em paralaxe, sombras e partículas de vento
  audio.js              # Sintetizador procedural Web Audio
  controls.js           # Analógico touch flutuante, teclado e mouse-follow
  hud.js                # Minimapa radar, banner de bioma e controles da interface
  main.js               # Loop principal, câmera e zoom dinâmico
bundle.mjs              # Empacotador para versão HTML única autocontida
dist-standalone.html    # Versão offline em arquivo único
```

Para regenerar a versão única autocontida:
```bash
node bundle.mjs
```
