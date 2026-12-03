import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { resolve } from 'path'
import { createRequire } from 'module'
import { readFileSync } from 'fs'

const require = createRequire(import.meta.url)
const pkg = require('./package.json')

// Publishes the editor version as datacontract-editor-version.json, so the daily
// deployment check can see which version editor.datacontract.com runs
function versionFilePlugin() {
  return {
    name: 'version-file',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'datacontract-editor-version.json',
        source: JSON.stringify({ version: pkg.version }) + '\n',
      });
    },
  };
}

// Dev-only plugin to serve dev-config.json as /config.json
function devConfigPlugin() {
  return {
    name: 'dev-config',
    configureServer(server) {
      server.middlewares.use('/config.json', (req, res) => {
        try {
          const content = readFileSync(resolve(__dirname, 'dev-config.json'), 'utf-8');
          res.setHeader('Content-Type', 'application/json');
          res.end(content);
        } catch {
          res.statusCode = 404;
          res.end();
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [
    tailwindcss(),
    react(),
    mode === 'custom' && devConfigPlugin(),
    versionFilePlugin(),
  ],
  // Use relative base for assets to support context paths
  base: './',
  define: {
    'global': 'globalThis',
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  resolve: {
    alias: {
      'path': 'path-browserify'
    }
  },
  worker: {
    format: 'es',
    // Content hashes, so an embedding page can cache workers for good: a new
    // monaco-editor or monaco-yaml release changes the hash, not just the content
    rollupOptions: {
      output: {
        entryFileNames: 'assets/[name]-[hash].js'
      }
    }
  },
  build: {
    outDir: 'dist',
    copyPublicDir: true,
    // Enable sourcemaps in debug mode
    sourcemap: mode === 'debug' ? true : false,
    // Disable minification in debug mode for easier debugging
    minify: mode === 'debug' ? false : 'oxc',
    lib: {
      entry: resolve(__dirname, 'src/embed.jsx'),
      name: 'DataContractEditor',
      formats: ['es'],
      fileName: () => `datacontract-editor.es.js`
    },
    rollupOptions: {
      output: {
        exports: 'named',
        assetFileNames: (assetInfo) => {
          if (assetInfo.name === 'style.css') return 'datacontract-editor.css';
          return assetInfo.name;
        },
        // Split Monaco into its own chunk for stable caching
        manualChunks: (id) => {
          if (/node_modules\/(monaco-editor|@monaco-editor|monaco-yaml|vscode-|yaml-language-server|jsonc-parser)/.test(id)) {
            return 'monaco';
          }
        },
        // Every chunk other than the entry gets a content hash and lives in assets/,
        // so embedding pages can cache that folder as immutable. The entry and the
        // stylesheet keep fixed names because pages import them by name.
        chunkFileNames: 'assets/[name]-[hash].js'
      }
    },
    // Increase chunk size warnings threshold for Monaco
    chunkSizeWarningLimit: 5000,
    // Ensure all assets are properly bundled
    cssCodeSplit: false,
  },
  optimizeDeps: {
    include: [
      'monaco-editor/esm/vs/editor/edcore.main.js',
      'monaco-yaml'
    ]
  }
}))
