import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import test from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'

test('node-pre-gyp packages and reinstalls a local fixture with tar 8', { timeout: 10000 }, async (t) => {
  const adapter = createRequire(import.meta.resolve('@sveltejs/adapter-vercel'))
  const tracer = createRequire(adapter.resolve('@vercel/nft'))
  const cli = tracer.resolve('@mapbox/node-pre-gyp/bin/node-pre-gyp')
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'site-native-fixture-'))
  t.after(() => fs.rm(cwd, { recursive: true, force: true }))

  const host = pathToFileURL(path.join(cwd, 'build', 'stage') + path.sep).href
  const modulePath = path.join(cwd, 'lib', 'test-addon.node')
  await fs.mkdir(path.dirname(modulePath))
  await fs.writeFile(modulePath, 'native addon stand-in\n')
  await fs.writeFile(path.join(cwd, 'package.json'), JSON.stringify({
    name: 'site-native-fixture',
    version: '1.0.0',
    main: 'index.js',
    binary: { module_name: 'test-addon', module_path: 'lib', package_name: 'fixture.tar.gz', host },
  }))
  const run = promisify(execFile)
  const packaged = await run(process.execPath, [cli, 'package'], { cwd, timeout: 4000 })
  assert.match(packaged.stderr, /Binary staged|ok/)
  assert((await fs.stat(fileURLToPath(new URL('fixture.tar.gz', host)))).size > 0)
  await fs.unlink(modulePath)
  await run(process.execPath, [cli, 'install'], { cwd, timeout: 4000 })
  assert.equal(await fs.readFile(modulePath, 'utf8'), 'native addon stand-in\n')
})
