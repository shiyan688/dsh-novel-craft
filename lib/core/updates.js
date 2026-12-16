/** Read-only release checks. Only an explicit check can contact public registries. */
import { readFile, realpath } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import semver from 'semver'

const PLUGIN = 'dsh-novel-craft'
const CLI = '@deepseek-ai/dsh'
const REPO = 'shiyan688/dsh-novel-craft'
const OPTIONS = { includePrerelease: true }
const manifestAt = async (path) => JSON.parse(await readFile(path, 'utf8'))
const manifestPath = fileURLToPath(new URL('../../package.json', import.meta.url))

/** Older launchers do not provide profileContext. Never infer DSH from a client or LLM peer. */
export async function runningHost(ctx, entry = process.argv[1]) {
  const profile = ctx.get('profileContext')
  const platform = ['web', 'desktop'].includes(profile?.name) ? profile.name : null
  if (profile?.runtimeVersion != null) {
    return { platform, version: semver.valid(profile.runtimeVersion) }
  }
  if (entry) {
    try {
      const cli = await manifestAt(join(dirname(await realpath(entry)), '..', 'package.json'))
      if (cli.name === CLI) {
        return { platform: platform ?? (process.argv[2] === 'web' ? 'web' : null), version: semver.valid(cli.version) }
      }
    } catch {
      // Bundled launchers may have no physical CLI entry point.
    }
  }
  return { platform, version: null }
}

function validRange(value) {
  return typeof value === 'string' && value.trim() && value.length <= 256 &&
    semver.validRange(value, OPTIONS) !== null
}

/** Match app-boot: engines.dsh takes precedence, otherwise all DSH peers must match.
 * A permissive or missing range alone is no evidence of a successful Web test. */
export function compatibility(pkg, host) {
  const engines = pkg?.engines
  const peers = pkg?.peerDependencies
  const ranges = engines && Object.hasOwn(engines, 'dsh')
    ? [engines.dsh]
    : Object.entries(peers ?? {}).filter(([name]) => name === CLI || name.startsWith(CLI + '-'))
      .map(([, range]) => range).filter((range) => !['workspace:*', 'workspace:^', 'workspace:~'].includes(range))
  const valid = ranges.every(validRange)
  const declared = valid && ranges.some((range) => semver.validRange(range, OPTIONS) !== '*')
  const requires = declared ? [...new Set(ranges)].join(' & ') : null
  const node = engines?.node
  const nodeRange = validRange(node) ? node : null
  const nodeOk = nodeRange ? semver.satisfies(process.versions.node, nodeRange) : null
  let status = 'unknown'
  const version = semver.valid(host.version)
  if (version && valid) {
    if (!ranges.every((range) => semver.satisfies(version, range, OPTIONS))) status = 'incompatible'
    else if (host.platform === 'web' && Array.isArray(pkg?.dshWebTested) && pkg.dshWebTested.includes(version)) status = 'tested'
    else if (declared) status = 'declared'
  }
  return { status, requires, nodeRange, nodeOk }
}

async function json(fetcher, url, signal) {
  try {
    const response = await fetcher(url, {
      signal, redirect: 'error', headers: { accept: 'application/json', 'user-agent': PLUGIN },
    })
    return response.ok ? await response.json() : null
  } catch {
    return null
  }
}

async function releases(fetcher, local, host) {
  const signal = AbortSignal.timeout(8000)
  const get = (url) => json(fetcher, url, signal)
  const [npm, release, cli] = await Promise.all([
    get('https://registry.npmjs.org/dsh-novel-craft/latest'),
    get('https://api.github.com/repos/' + REPO + '/releases/latest'),
    get('https://registry.npmjs.org/@deepseek-ai%2Fdsh/latest'),
  ])
  const npmVersion = npm?.name === PLUGIN ? semver.valid(npm.version) : null
  const tag = release?.tag_name
  const githubVersion = !release?.draft && !release?.prerelease && typeof tag === 'string' &&
    /^v\d+\.\d+\.\d+$/.test(tag) ? semver.valid(tag) : null
  const hostVersion = cli?.name === CLI ? semver.valid(cli.version) : null
  const fromGithub = githubVersion && (!npmVersion || semver.gt(githubVersion, npmVersion))
  const version = fromGithub ? githubVersion : npmVersion
  let target = fromGithub ? null : npm
  if (fromGithub && semver.gt(version, local.version)) {
    // A tag is never evaluated as code. Missing or inconsistent metadata leaves the verdict unknown.
    const manifest = await get('https://raw.githubusercontent.com/' + REPO + '/' + tag + '/package.json')
    if (manifest?.name === PLUGIN && manifest.version === version) target = manifest
  }
  const newer = !!version && semver.gt(version, local.version)
  const plugin = version && {
    version, source: fromGithub ? 'github' : 'npm',
    newer, compatibility: newer ? compatibility(target, host) : null,
  }
  const nodeRange = validRange(cli?.engines?.node) ? cli.engines.node : null
  const dsh = hostVersion && {
    version: hostVersion,
    newer: host.version ? semver.gt(hostVersion, host.version) : null,
    compatibility: compatibility(local, { ...host, version: hostVersion }),
    nodeRange,
    nodeOk: nodeRange && host.platform === 'web' ? semver.satisfies(process.versions.node, nodeRange) : null,
  }
  return { plugin, dsh, partial: !githubVersion || !npmVersion }
}

/** Each plugin instance shares a single in-flight check. No background polling or install. */
export function createUpdateCheck(ctx, fetcher = globalThis.fetch) {
  let pending
  let local
  return async (body) => {
    local ??= Promise.all([runningHost(ctx), manifestAt(manifestPath)]).catch((error) => {
      local = undefined
      throw error
    })
    const [host, installed] = await local
    const current = {
      pluginVersion: installed.version, hostVersion: host.version, platform: host.platform,
      nodeVersion: process.versions.node, compatibility: compatibility(installed, host),
    }
    if (body?.action !== 'check') return current
    pending ??= releases(fetcher, installed, host).finally(() => { pending = undefined })
    return { ...current, ...(await pending) }
  }
}
