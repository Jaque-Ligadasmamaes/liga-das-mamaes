import { defineConfig } from 'vite';
// Sai como página estática em ../public/jogos/corridas e o app abre dentro de uma moldura.
export default defineConfig({ base: './', build: { outDir: '../public/jogos/corridas', emptyOutDir: true, chunkSizeWarningLimit: 3000 } });
