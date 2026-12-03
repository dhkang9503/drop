import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'

function offlineApp(): Plugin {
  return {
    name: 'drop-offline-app',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const shell = ['/', '/index.html', '/drop.svg', ...Object.keys(bundle).filter(name => name.startsWith('assets/')).sort().map(name => `/${name}`)]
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

export default defineConfig({
  plugins: [offlineApp()],
  server: {
    watch: { ignored: ['**/work/**', '**/playwright-report/**', '**/test-results/**', '**/output/**'] },
  },
})
