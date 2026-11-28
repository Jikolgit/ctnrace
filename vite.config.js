import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// Trois pages : le jeu (index.html), l'interface admin (admin/index.html, servie à /admin, voir vercel.json) et le
// visualiseur de modèles 3D (modeles/index.html, servi à /modeles)
//
// Vercel applique les rewrites de vercel.json, mais le serveur Vite local ne les connaît pas : sans cela,
// http://127.0.0.1:5175/admin retombait sur le jeu (index.html). Ce middleware applique les mêmes URLs
// propres en développement et en preview.
const REWRITES = {
  '/admin': '/admin/index.html',
  '/modeles': '/modeles/index.html',
};

function prettyUrls() {
  const rewrite = (req, _res, next) => {
    const [pathname] = req.url.split('?');
    const target = REWRITES[pathname.replace(/\/$/, '')];
    if (target) req.url = target + req.url.slice(pathname.length);
    next();
  };
  return {
    name: 'pretty-urls',
    configureServer(server) {
      server.middlewares.use(rewrite);
    },
    configurePreviewServer(server) {
      server.middlewares.use(rewrite);
    },
  };
}

export default defineConfig({
  plugins: [prettyUrls()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        admin: resolve(import.meta.dirname, 'admin/index.html'),
        modeles: resolve(import.meta.dirname, 'modeles/index.html'),
      },
    },
  },
});
