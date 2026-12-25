import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const pkgJson = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf8')) as {
  version?: string;
};
const APP_VERSION = process.env.APP_VERSION_NAME || pkgJson.version || '1.0.0';

const BROWSER_SONG_CATALOG = path.resolve(__dirname, 'src/native/browserSongCatalog.ts');
const BROWSER_CHIHO_CATALOG = path.resolve(__dirname, 'src/native/browserChihoCatalog.ts');

/**
 * Redirect relative server catalog imports to browser/Capacitor-safe modules when bundling the SPA,
 * allowing server/parser.ts & server/demoData.ts to run on-device on Android without Node fs/path/url.
 */
function browserCatalogShim(): Plugin {
  return {
    name: 'browser-catalog-shim',
    enforce: 'pre',
    resolveId(source, importer) {
      if (!importer) return null;
      const normImporter = importer.replace(/\\/g, '/');
      if (!normImporter.includes('/server/')) return null;
      if (source === './songCatalog.js' || source === './songCatalog.ts' || source === './songCatalog') {
        return BROWSER_SONG_CATALOG;
      }
      if (source === './chihoCatalog.js' || source === './chihoCatalog.ts' || source === './chihoCatalog') {
        return BROWSER_CHIHO_CATALOG;
      }
      return null;
    },
  };
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
  },
  plugins: [browserCatalogShim(), react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
});
