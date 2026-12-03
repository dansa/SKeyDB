import {randomUUID} from 'node:crypto'
import path from 'path'

import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import {defineConfig, loadEnv, type Plugin, type ProxyOptions} from 'vite'

import {PRODUCTION_BUILD_TARGETS} from './src/domain/browser-support.ts'

interface AppVersionSnapshot {
  buildId: string
  generatedAt: string
}

function getBasePath(): string {
  const configured = process.env.VITE_BASE_PATH?.trim()
  if (!configured) {
    return '/'
  }
  const withLeadingSlash = configured.startsWith('/') ? configured : `/${configured}`
  return withLeadingSlash.endsWith('/') ? withLeadingSlash : `${withLeadingSlash}/`
}

function createAppVersionSnapshot(): AppVersionSnapshot {
  const commitSha = getNonEmptyEnv('CF_PAGES_COMMIT_SHA') ?? getNonEmptyEnv('GITHUB_SHA')
  const generatedAt = new Date().toISOString()
  // A new build of the same commit can produce different hashed assets.
  const buildId = commitSha
    ? `${commitSha}-${randomUUID()}`
    : (getNonEmptyEnv('SKEYDB_BUILD_ID') ?? generatedAt)

  return {buildId, generatedAt}
}

function getNonEmptyEnv(name: string, env = process.env): string | undefined {
  const value = env[name]?.trim()
  if (value) return value
  return undefined
}

function appVersionPlugin(snapshot: AppVersionSnapshot): Plugin {
  return {
    name: 'skeydb-app-version',
    generateBundle() {
      this.emitFile({
        fileName: 'version.json',
        source: `${JSON.stringify(snapshot, null, 2)}\n`,
        type: 'asset',
      })
    },
  }
}

const appVersion = createAppVersionSnapshot()
const basePath = getBasePath()
const defaultSpriteAssets = 'https://assets.skeydb.com/sprites/2026-11-22-4d71009f82a5/'

function spriteDevProxy(mode: string): Record<string, ProxyOptions> {
  const env = loadEnv(mode, process.cwd(), 'VITE_SPRITE_ASSET_BASE_URL')
  const upstream = new URL(getNonEmptyEnv('VITE_SPRITE_ASSET_BASE_URL', env) ?? defaultSpriteAssets)
  if (
    (upstream.protocol !== 'https:' && upstream.protocol !== 'http:') ||
    upstream.username ||
    upstream.password ||
    upstream.search ||
    upstream.hash
  ) {
    throw new Error('Invalid sprite asset origin')
  }

  const proxyPath = `${basePath}__sprite-assets/`
  const upstreamPath = upstream.pathname.endsWith('/') ? upstream.pathname : `${upstream.pathname}/`
  return {
    [proxyPath]: {
      target: upstream.origin,
      changeOrigin: true,
      rewrite: (url) => `${upstreamPath}${url.slice(proxyPath.length)}`,
      configure: (proxy) => {
        proxy.on('proxyReq', (request) => {
          request.removeHeader('cookie')
          request.removeHeader('authorization')
        })
        proxy.on('proxyRes', (response) => {
          response.headers['cache-control'] = 'no-store'
        })
      },
    },
  }
}

export default defineConfig(({command, mode, isPreview}) => ({
  base: basePath,

  build: {
    assetsInlineLimit: 0,
    target: [...PRODUCTION_BUILD_TARGETS],
  },

  define: {
    'import.meta.env.VITE_SKEYDB_BUILD_ID': JSON.stringify(appVersion.buildId),
  },

  plugins: [react(), tailwindcss(), appVersionPlugin(appVersion)],

  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },

  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: command === 'serve' && !isPreview ? spriteDevProxy(mode) : undefined,
  },

  preview: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
}))
