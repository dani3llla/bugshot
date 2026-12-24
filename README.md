# BugShot

Captura de tela, editor de anotações vetoriais não-destrutivo e workspace local moderno para Windows — construído com **Electron + React + TypeScript + Vite + Canvas 2D**.

## Funcionalidades (v1.0)

- **Captura de tela (DPI-aware):**
  - **Região** (`Ctrl+Shift+S` ou `PrintScreen`): overlay em tela cheia congelada com lupa de pixels (`8×`), coordenadas, leitor `#HEX` e dimensões em tempo real.
  - **Tela Inteira** (`Ctrl+Shift+F`): captura instantânea do monitor ativo.
  - **Janela** (`Ctrl+Shift+W`): seletor visual com miniaturas das janelas abertas.
  - **Importar / Arrastar e Soltar**: abra qualquer PNG/JPG local direto no editor.
- **Editor vetorial não-destrutivo (Canvas 2D):**
  - Ferramentas: Selecionar (`V`), Seta (`A`), Retângulo (`R`), Elipse (`O`), Marca-texto (`H`), Passo Numerado automático (`N`), Texto (`T`), Blur / Pixelizar real (`B`), Desenho Livre (`P`) e Recorte (`C`).
  - Undo/Redo completo (`Ctrl+Z` / `Ctrl+Y`), duplicar (`Ctrl+D`), mover e redimensionar por alças.
  - **Moldura & Fundo moderno**: espaçamento, cantos arredondados, sombras e gradientes estilizados prontos para relatórios de bug e documentação.
- **Workspace local & Bandeja do sistema:**
  - Histórico persistido em `%APPDATA%\BugShot\captures` com imagem original + anotações editáveis + prévia renderizada.
  - Busca, filtro por tipo, cópia em 1 clique (`Ctrl+C`), exportação PNG/JPG e ícone persistente na bandeja do Windows.

## Como executar

```powershell
$env:PATH = "C:\Users\znowf\.local\nodejs\node-v24.24.0-win-x64;$env:PATH"
npm.cmd run start   # build + abre o BugShot
npm.cmd run dev     # modo desenvolvimento com Vite HMR + Electron
npm.cmd run test    # testes unitários (Vitest)
npm.cmd run typecheck
```
