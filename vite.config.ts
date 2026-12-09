/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, type Plugin } from 'vite'

/** Sustituye __BUILD_ID__ en sw.js por un hash del contenido del build (invalida la caché en cada versión). */
function swBuildId(): Plugin {
  return {
    name: 'sw-build-id',
    apply: 'build',
    closeBundle() {
      const dist = join(process.cwd(), 'dist')
      const hash = createHash('sha1')
      for (const f of readdirSync(join(dist, 'assets')).sort()) hash.update(f)
      hash.update(readFileSync(join(dist, 'index.html')))
      const id = hash.digest('hex').slice(0, 10)
      const p = join(dist, 'sw.js')
      writeFileSync(p, readFileSync(p, 'utf8').replace('__BUILD_ID__', id))
    },
  }
}

// base relativa: funciona en GitHub Pages bajo /<repo>/ y en localhost sin cambios.
export default defineConfig({
  base: './',
  plugins: [react(), swBuildId()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'worker/test/**/*.test.ts'],
    setupFiles: ['./src/test/setup.ts'],
  },
})
