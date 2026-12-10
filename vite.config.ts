import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// `npm run build:artifact` produit un fichier HTML unique (dist-artifact/index.html)
// publiable comme artefact Claude : stockage dans l'espace privé Claude de l'utilisateur.
export default defineConfig(({ mode }) => ({
  // Chemins relatifs : l'application marche à n'importe quelle adresse (ex. GitHub Pages).
  base: './',
  plugins: mode === 'artifact' ? [react(), viteSingleFile()] : [react()],
  build: mode === 'artifact' ? { outDir: 'dist-artifact' } : {},
}))
