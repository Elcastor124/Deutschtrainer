import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { existsSync, readFileSync } from 'node:fs';
import { withNotebook } from './shared/notebook-embed.ts';
import { resolve } from 'node:path';

// Publica src/design/tokens.css como /design-tokens.css para presentaciones y minijuegos independientes (una sola fuente).
const tokensFile = resolve(import.meta.dirname, 'src/design/tokens.css');
const designTokens = () => ({
  name: 'design-tokens',
  configureServer(server: { transformIndexHtml: (url: string, html: string) => Promise<string>; middlewares: { use: (fn: (req: { url?: string }, res: { setHeader: (k: string, v: string) => void; end: (b: string) => void }, next: () => void) => void) => void } }) {
    server.middlewares.use((req, res, next) => {
      // Deutsch Deck (página aparte en public/deck/): /deck abre su index.html, como en producción.
      const path = req.url?.split('?')[0];
      if (path === '/deck' || path === '/deck/') { req.url = `/deck/index.html${req.url?.slice(path.length) ?? ''}`; return next(); }
      // Presentaciones (HTML estático): se les añade la libreta de estudio, igual que hace el servidor en producción.
      if (path && /^\/presentaciones\/[\w-]+\.html$/.test(path)) {
        const file = resolve(import.meta.dirname, 'public', path.slice(1));
        if (!existsSync(file)) return next();
        void server.transformIndexHtml(req.url ?? path, withNotebook(readFileSync(file, 'utf8'), '/src/notebook/embed.tsx'))
          .then((html) => { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(html); }, () => next());
        return;
      }
      if (path !== '/design-tokens.css') return next();
      res.setHeader('content-type', 'text/css; charset=utf-8');
      res.end(readFileSync(tokensFile, 'utf8'));
    });
  },
  generateBundle(this: { emitFile: (f: { type: 'asset'; fileName: string; source: string }) => void }) {
    this.emitFile({ type: 'asset', fileName: 'design-tokens.css', source: readFileSync(tokensFile, 'utf8') });
  },
});

// En desarrollo Vite sirve el cliente (5173) y reenvía el WebSocket al servidor de juego (PORT, por defecto 4747).
export default defineConfig({
  plugins: [react(), designTokens()],
  server: {
    host: true,
    // /ws (WebSocket de práctica y salas) y /api (cuentas, Klaus, exámenes) van al servidor de juego.
    proxy: {
      '/ws': { target: `ws://localhost:${process.env.PORT || 4747}`, ws: true },
      '/api': { target: `http://localhost:${process.env.PORT || 4747}` },
    },
  },
  build: {
    outDir: 'dist', chunkSizeWarningLimit: 900,
    // Dos entradas: la web y la libreta suelta que se inyecta en las presentaciones (nombre fijo: /notebook-embed.js).
    rollupOptions: {
      input: { index: resolve(import.meta.dirname, 'index.html'), 'notebook-embed': resolve(import.meta.dirname, 'src/notebook/embed.tsx') },
      output: { entryFileNames: (chunk) => (chunk.name === 'notebook-embed' ? 'notebook-embed.js' : 'assets/[name]-[hash].js') },
    },
  },
  test: { include: ['tests/**/*.test.ts', 'src/**/*.test.ts'] },
});
