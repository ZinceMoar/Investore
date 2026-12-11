import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Politique de sécurité du contenu (CSP) de la version en ligne : la page ne peut exécuter que ses
// propres scripts et ne parle qu'à sa propre adresse (cours de bourse publics). Même si un nom de
// titre, une actualité ou un fichier importé contenait du code piégé, il ne pourrait ni s'exécuter
// ni envoyer les données du portefeuille ailleurs.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ')

const csp = (): Plugin => ({
  name: 'csp',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' },
    { tag: 'meta', attrs: { name: 'referrer', content: 'no-referrer' }, injectTo: 'head-prepend' },
  ],
})

// `npm run build:artifact` produit un fichier HTML unique (dist-artifact/index.html)
// publiable comme artefact Claude : stockage dans l'espace privé Claude de l'utilisateur.
export default defineConfig(({ mode }) => ({
  // Chemins relatifs : l'application marche à n'importe quelle adresse (ex. GitHub Pages).
  base: './',
  plugins: mode === 'artifact' ? [react(), viteSingleFile()] : [react(), csp()],
  build: mode === 'artifact' ? { outDir: 'dist-artifact' } : {},
}))
