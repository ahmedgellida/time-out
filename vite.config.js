import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Identifiant de version : comparé à celui de la page en ligne pour proposer la mise à jour (UpdateBanner).
const BUILD_ID = Date.now().toString(36);
const buildMeta = { name: 'build-id', transformIndexHtml: (html) => html.replace('<head>', `<head>\n    <meta name="time-out-build" content="${BUILD_ID}" />`) };

// Le build produit un unique fichier dist/index.html autonome (ouvrable par double-clic).
export default defineConfig({
  base: './', // chemins relatifs : fonctionne à la racine d'un site ou dans un sous-dossier
  plugins: [react(), buildMeta, viteSingleFile()],
  define: { __BUILD_ID__: JSON.stringify(BUILD_ID) },
  build: { outDir: process.env.OUT_DIR || 'dist', emptyOutDir: true },
});
