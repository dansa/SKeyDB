import assert from 'node:assert/strict'
import test from 'node:test'
import {fileURLToPath} from 'node:url'

import {build} from 'vite'

const configFile = fileURLToPath(new URL('../vite.config.ts', import.meta.url))
const entry = 'virtual:skeydb-build-id'

async function buildVersion() {
  const {output} = await build({
    configFile,
    input: entry,
    logLevel: 'silent',
    publicDir: false,
    build: {write: false},
    plugins: [
      {
        name: 'skeydb-build-id-test',
        resolveId(id) {
          if (id === entry) return `\0${entry}`
        },
        load(id) {
          if (id === `\0${entry}`) return 'console.log(import.meta.env.VITE_SKEYDB_BUILD_ID)'
        },
      },
    ],
  })

  const manifest = output.find((file) => file.fileName === 'version.json')
  const entryChunk = output.find((file) => file.type === 'chunk' && file.isEntry)
  assert.ok(manifest)
  assert.ok(entryChunk)
  const {buildId} = JSON.parse(manifest.source)
  assert.ok(entryChunk.code.includes(buildId), 'The entry chunk must contain the emitted build ID')
  return buildId
}

test('two Cloudflare Pages builds of the same commit produce distinct matching build IDs', async (t) => {
  const previousCommit = process.env.CF_PAGES_COMMIT_SHA
  const commitSha = 'a'.repeat(40)
  process.env.CF_PAGES_COMMIT_SHA = commitSha
  t.after(() => {
    if (previousCommit === undefined) delete process.env.CF_PAGES_COMMIT_SHA
    else process.env.CF_PAGES_COMMIT_SHA = previousCommit
  })

  const firstBuildId = await buildVersion()
  const secondBuildId = await buildVersion()

  assert.notEqual(firstBuildId, secondBuildId)
  assert.ok(firstBuildId.startsWith(`${commitSha}-`))
  assert.ok(secondBuildId.startsWith(`${commitSha}-`))
})
