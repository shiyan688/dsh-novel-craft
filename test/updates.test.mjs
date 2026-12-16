import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { compatibility, createUpdateCheck, runningHost } from '../lib/core/updates.js'

const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
const web = { version: '0.3.0-rc.3', platform: 'web' }
const ctx = { get: (name) => name === 'profileContext' ? { name: 'web', runtimeVersion: web.version } : null }
const npm = 'https://registry.npmjs.org/dsh-novel-craft/latest'
const gh = 'https://api.github.com/repos/shiyan688/dsh-novel-craft/releases/latest'
const dsh = 'https://registry.npmjs.org/@deepseek-ai%2Fdsh/latest'
const raw = 'https://raw.githubusercontent.com/shiyan688/dsh-novel-craft/v5.0.0/package.json'
const check = { action: 'check' }
const release = { name: pkg.name, version: '5.0.0', engines: { dsh: '>=0.4.0' } }
const sources = {
  [npm]: { ...release, version: '4.0.0' },
  [gh]: { tag_name: 'v5.0.0' },
  [raw]: release,
  [dsh]: { name: '@deepseek-ai/dsh', version: '0.3.0-rc.10', engines: { node: '>=24' } },
}

function mock(overrides = {}, calls = []) {
  const replies = { ...sources, ...overrides }
  return createUpdateCheck(ctx, async (url, options) => {
    calls.push({ url, options })
    return Response.json(replies[url] ?? {}, { status: replies[url] ? 200 : 404 })
  })
}

test('runtime version takes priority, never guess from a peer or unrelated CLI', async () => {
  assert.deepEqual(await runningHost(ctx), web)
  assert.deepEqual(await runningHost({ get: () => undefined }, import.meta.filename), { version: null, platform: null })
  assert.equal((await runningHost({ get: () => ({ runtimeVersion: 'bogus' }) })).version, null)
})

test('only the named Web versions are verified, declarations do not verify future releases or Desktop', () => {
  assert.equal(compatibility(pkg, web).status, 'tested')
  assert.equal(compatibility(pkg, { ...web, platform: 'desktop' }).status, 'declared')
  assert.equal(compatibility(pkg, { ...web, version: '0.8.0-rc.1' }).status, 'declared')
  assert.equal(compatibility(pkg, { ...web, version: '0.1.2-rc.0' }).status, 'incompatible')
  assert.equal(compatibility(pkg, { version: null }).status, 'unknown')
  assert.equal(compatibility({ engines: { dsh: '???' } }, web).status, 'unknown')
  assert.equal(compatibility({ engines: { dsh: '*' } }, web).status, 'unknown')
  assert.equal(compatibility({ engines: { node: '>1000' } }, web).nodeOk, false)
})

test('DSH includes prereleases, prefers engines.dsh, and checks every applicable peer', () => {
  const peerDependencies = { '@deepseek-ai/dsh-llm': '>=0.3.0-rc.2', '@deepseek-ai/dsh': '<0.3.0-rc.3', react: '>999' }
  assert.equal(compatibility({ peerDependencies }, web).status, 'incompatible')
  assert.equal(compatibility({ engines: { dsh: '>=0.2.0 <0.4.0' }, peerDependencies }, web).status, 'declared')
  assert.equal(compatibility({ peerDependencies: { '@deepseek-ai/dsh-llm': '*' } }, web).status, 'unknown')
  assert.equal(compatibility({ peerDependencies: { '@deepseek-ai/dsh': 'workspace:^' } }, web).status, 'unknown')
})

test('an explicit manual check is required, outgoing URLs and headers contain no local data', async () => {
  const calls = []
  const handler = mock({}, calls)
  assert.equal((await handler({ action: 'status' })).pluginVersion, pkg.version)
  assert.equal((await handler()).hostVersion, web.version)
  await handler({ action: 'other' })
  assert.equal(calls.length, 0)
  const result = await handler({ ...check, url: 'https://invalid.local/', draft: 'private' })
  assert.equal(result.plugin.source, 'github')
  assert.equal(result.plugin.version, '5.0.0')
  assert.equal(result.plugin.compatibility.status, 'incompatible')
  assert.equal(result.dsh.newer, true)
  assert.equal(result.dsh.compatibility.status, 'declared')
  assert.equal(result.dsh.nodeRange, '>=24')
  assert.deepEqual(calls.map(({ url }) => url).sort(), Object.keys(sources).sort())
  for (const { options } of calls) {
    assert.equal(options.body, undefined)
    assert.equal(options.redirect, 'error')
    assert.ok(options.signal instanceof AbortSignal)
    assert.deepEqual(options.headers, { accept: 'application/json', 'user-agent': pkg.name })
  }
})

test('a GitHub-only update needs a matching tag manifest, and the newer npm release uses its own range', async () => {
  for (const bad of [null, { ...release, name: 'other' }, { ...release, version: '3.0.0' }]) {
    const result = await mock({ [raw]: bad })(check)
    assert.equal(result.plugin.newer, true)
    assert.equal(result.plugin.compatibility.status, 'unknown')
  }
  const npmNew = { ...pkg, version: '10.0.0' }
  const result = await mock({ [npm]: npmNew })(check)
  assert.equal(result.plugin.source, 'npm')
  assert.equal(result.plugin.compatibility.status, 'tested')
})

test('failed sources, prerelease tags and invalid metadata cannot produce a downgrade or arbitrary URL', async () => {
  for (const tag of ['v1.0.0-rc.1', 'v1.0.0/../other', 'not-a-version']) {
    const calls = []
    const result = await mock({ [gh]: { tag_name: tag }, [npm]: pkg, [dsh]: { name: 'other', version: '3.0.0' } }, calls)(check)
    assert.equal(result.partial, true)
    assert.equal(result.plugin.newer, false)
    assert.equal(result.dsh, null)
    assert.equal(calls.length, 3)
  }
  const older = await mock({ [npm]: { ...pkg, version: '0.1.0' }, [gh]: { tag_name: 'v0.1.0' } })(check)
  assert.equal(older.plugin.newer, false)
  const offline = await createUpdateCheck(ctx, async () => { throw new Error('timeout') })(check)
  assert.equal(offline.plugin, null)
  assert.equal(offline.dsh, null)
  assert.equal(offline.hostVersion, web.version)
})

test('concurrent checks share requests and a retry can query again', async () => {
  let requests = 0
  const handler = createUpdateCheck(ctx, async () => {
    requests++
    await new Promise((resolve) => setTimeout(resolve, 40))
    return Response.json(null)
  })
  await Promise.all([handler(check), handler(check)])
  assert.equal(requests, 3)
  await handler(check)
  assert.equal(requests, 6)
})
