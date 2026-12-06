import { resolve } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { defineConfig } from 'vite';
import { cleanSettings } from './src/gameSettings.js';
import { cleanCircuitDecor } from './src/circuitDecorData.js';
import { cleanCircuitCinematics } from './src/circuitCinematicData.js';
import { validCredentials } from './api/_lib/auth.js';

// Quatre pages : le jeu (index.html), l'interface admin (admin/index.html, servie à /admin, voir vercel.json), le
// visualiseur de modèles 3D (modeles/index.html, servi à /modeles) et celui des circuits du mode Défi
// (circuits/index.html, servi à /circuits)
//
// Vercel applique les rewrites de vercel.json, mais le serveur Vite local ne les connaît pas : sans cela,
// http://127.0.0.1:5175/admin retombait sur le jeu (index.html). Ce middleware applique les mêmes URLs
// propres en développement et en preview.
const REWRITES = {
  '/admin': '/admin/index.html',
  '/modeles': '/modeles/index.html',
  '/circuits': '/circuits/index.html',
  '/circuits/editor': '/circuits/editor.html',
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

// En production, /api/config, /api/admin et /api/circuit sont des fonctions Vercel (Firebase). En développement et
// en preview, elles n'existent pas : ce middleware local offre les mêmes réponses, avec les mêmes identifiants et la
// même validation, mais stocke tout dans des fichiers temporaires de la machine (rien n'est ajouté au dépôt).
const DEV_CONFIG = resolve(tmpdir(), 'ctnrace-dev-config.json');
const DEV_CIRCUIT = resolve(tmpdir(), 'ctnrace-dev-circuit.json');

function readDevSettings() {
  try {
    return cleanSettings(JSON.parse(readFileSync(DEV_CONFIG, 'utf8')));
  } catch {
    return cleanSettings(null);
  }
}

function readDevCircuit() {
  try {
    const raw = JSON.parse(readFileSync(DEV_CIRCUIT, 'utf8'));
    return {
      items: cleanCircuitDecor(raw?.items),
      cinematics: cleanCircuitCinematics(raw?.cinematics),
    };
  } catch {
    return { items: [], cinematics: {} };
  }
}

function devApi() {
  const handle = (req, res, next) => {
    const pathname = req.url.split('?')[0].replace(/\/$/, '');
    if (!['/api/admin', '/api/config', '/api/circuit'].includes(pathname)) return next();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');

    if (pathname === '/api/config') {
      res.statusCode = 200;
      res.end(JSON.stringify(readDevSettings()));
      return;
    }
    if (pathname === '/api/circuit' && req.method === 'GET') {
      res.statusCode = 200;
      res.end(JSON.stringify(readDevCircuit()));
      return;
    }
    if (req.method !== 'POST') {
      res.statusCode = 405;
      res.end(JSON.stringify({ error: 'Méthode non permise' }));
      return;
    }
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      let body;
      try {
        body = JSON.parse(raw || '{}');
      } catch {
        body = {};
      }
      if (!validCredentials(body.user ?? '', body.password ?? '')) {
        res.statusCode = 401;
        res.end(JSON.stringify({ error: 'Identifiants incorrects' }));
        return;
      }
      if (pathname === '/api/circuit') {
        const saved = readDevCircuit();
        if ('items' in body) saved.items = cleanCircuitDecor(body.items);
        if ('cinematics' in body) saved.cinematics = cleanCircuitCinematics(body.cinematics);
        writeFileSync(DEV_CIRCUIT, JSON.stringify(saved, null, 2));
        res.statusCode = 200;
        res.end(JSON.stringify({ saved: true, ...saved }));
        return;
      }
      if (body.settings) {
        const settings = cleanSettings(body.settings);
        writeFileSync(DEV_CONFIG, JSON.stringify(settings, null, 2));
        res.statusCode = 200;
        res.end(JSON.stringify({ saved: true, settings }));
        return;
      }
      res.statusCode = 200;
      res.end(JSON.stringify({ settings: readDevSettings() }));
    });
  };
  return {
    name: 'dev-api',
    configureServer(server) {
      server.middlewares.use(handle);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handle);
    },
  };
}

export default defineConfig(({ command, isPreview }) => {
  // Authentification de l'admin désactivée en développement local (jamais en production Vercel) : on arrive
  // directement sur /admin et les sauvegardes locales passent sans identifiants.
  if (command === 'serve' && !isPreview) process.env.CTN_DEV_NO_AUTH = '1';
  return {
    plugins: [devApi(), prettyUrls()],
    build: {
      rollupOptions: {
        input: {
          main: resolve(import.meta.dirname, 'index.html'),
          admin: resolve(import.meta.dirname, 'admin/index.html'),
          modeles: resolve(import.meta.dirname, 'modeles/index.html'),
          circuits: resolve(import.meta.dirname, 'circuits/index.html'),
          circuitEditor: resolve(import.meta.dirname, 'circuits/editor.html'),
        },
      },
    },
  };
});
