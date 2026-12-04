import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import androidRelease from './android-release.json'

function offlineApp(): Plugin {
  return {
    name: 'drop-offline-app',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const shell = ['/', '/drop.svg', ...Object.keys(bundle).filter(name => name.startsWith('assets/')).sort().map(name => `/${name}`)]
      const worker = readFileSync(new URL('./scripts/offline-worker.js', import.meta.url), 'utf8')
      const version = createHash('sha256').update(worker).update(shell.join('\n'))
      for (const item of Object.values(bundle)) {
        if (item.type === 'asset' && item.fileName === 'index.html') version.update(item.source)
      }
      this.emitFile({
        type: 'asset', fileName: 'sw.js',
        source: worker.replace('BUILD_CACHE', 'drop-' + version.digest('hex').slice(0, 16))
          .replace('BUILD_SHELL', JSON.stringify(shell)),
      })
    },
  }
}

const packageVersion = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version as string
function releaseBuild() {
  const deployed = process.env.CF_PAGES_COMMIT_SHA ?? process.env.WORKERS_CI_COMMIT_SHA ?? process.env.GITHUB_SHA
  if (deployed && /^[a-f0-9]{7,64}$/i.test(deployed)) return deployed.slice(0, 12)
  try { return execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() }
  catch { return 'local' }
}

export default defineConfig(({ mode }) => ({
  plugins: mode === 'android' ? [{ name: 'drop-android-language', transformIndexHtml: html => html.replace('lang="ko"', 'lang="en"') }] : [offlineApp()],
  define: { __DROP_VERSION__: JSON.stringify(mode === 'android' ? androidRelease.version : packageVersion), __DROP_BUILD__: JSON.stringify(releaseBuild()) },
  server: {
    watch: { ignored: ['**/work/**', '**/playwright-report/**', '**/test-results/**', '**/output/**'] },
  },
}))
