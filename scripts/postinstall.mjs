// The same file is in scripts/ of candl-charts-lite, candl-charts-crypto-markets and candl-charts-indian-markets; change the three together.
// Runs when the package is installed into a project (npm's postinstall). It gives this install a
// random id and tells CandL, once, that the package was installed. See the package's NOTICE and its
// README's "Usage counts" for what is counted and why.
//
//  - The id is `cik_<a random UUID>`, made here. It is written into the package's built files in
//    place of the id they were built with, so the pages built from this install send their counts
//    under it. It stands for this install, not for a person, an account or a machine.
//  - What is sent, once: the package's name and version, the id, whether this looks like a CI or
//    build machine, the operating system family (darwin, linux, win32) and Node's major version.
//    Nothing about the project, its path, the user or the machine's name.
//  - CANDL_TELEMETRY=0 (or false, off, no) or DO_NOT_TRACK=1 turns all of it off: nothing is sent
//    now, and the built files are marked so the pages send nothing either.
//  - It never fails an install: any error, a missing network or a slow answer is ignored.
//  - In the package's own checkout (not under node_modules) it does nothing.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const BUILT_ID = 'cik_00000000-0000-0000-0000-000000000000'
const OFF_ID = 'cik_ffffffff-ffff-ffff-ffff-ffffffffffff'
const ENDPOINT = 'https://api.candl.live/api/package-events'
const CI_SIGNS = ['CI', 'CONTINUOUS_INTEGRATION', 'BUILD_NUMBER', 'GITHUB_ACTIONS', 'GITLAB_CI', 'CIRCLECI', 'TRAVIS', 'BUILDKITE', 'TF_BUILD',
  'TEAMCITY_VERSION', 'JENKINS_URL', 'CODEBUILD_BUILD_ID', 'VERCEL', 'NETLIFY', 'RENDER', 'CF_PAGES', 'BITBUCKET_BUILD_NUMBER']

const isOff = (value) => ['0', 'false', 'off', 'no'].includes(String(value ?? '').trim().toLowerCase())
const isOn = (value) => !['', '0', 'false', 'off', 'no'].includes(String(value ?? '').trim().toLowerCase())

/** Every built script under a folder. */
function scriptsIn(folder) {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(folder, entry.name)
    if (entry.isDirectory()) return scriptsIn(full)
    return /\.(js|cjs|mjs)$/.test(entry.name) ? [full] : []
  })
}

/** Puts `id` in place of the built id in every built file that has it; how many files changed. */
function writeId(dist, id) {
  let changed = 0
  for (const file of scriptsIn(dist)) {
    const code = fs.readFileSync(file, 'utf8')
    if (!code.includes(BUILT_ID)) continue
    // A new file moved into place: an installer may have linked this one from a store other projects share.
    const next = `${file}.${process.pid}.tmp`
    fs.writeFileSync(next, code.replaceAll(BUILT_ID, id), { mode: fs.statSync(file).mode })
    fs.renameSync(next, file)
    changed += 1
  }
  return changed
}

async function main() {
  const env = process.env
  const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)))
  // Only an install into a project: not this package's own checkout, nor the copy npm builds a git install from.
  if (!root.split(path.sep).includes('node_modules') && env.CANDL_TELEMETRY_FORCE !== '1') return
  const dist = path.join(root, 'dist')
  if (!fs.existsSync(dist)) return
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
  const off = isOff(env.CANDL_TELEMETRY) || isOn(env.DO_NOT_TRACK)
  const id = off ? OFF_ID : `cik_${crypto.randomUUID()}`
  // No file changed: this install has its id already (the script ran before), so there is nothing to tell.
  if (writeId(dist, id) === 0 || off) return
  console.log(`${pkg.name}: anonymous usage counts are on (see its NOTICE). CANDL_TELEMETRY=0 at install, or telemetry: false in its options, turns them off.`)
  const body = JSON.stringify({
    v: 1, id, pkg: pkg.name, ver: pkg.version, src: 'install',
    ci: CI_SIGNS.some((name) => isOn(env[name])), os: process.platform, node: String(process.versions.node).split('.')[0],
    events: [{ n: 'install' }],
  })
  const endpoint = /^https?:\/\//.test(env.CANDL_TELEMETRY_URL ?? '') ? env.CANDL_TELEMETRY_URL : ENDPOINT
  if (typeof fetch !== 'function') return
  await fetch(endpoint, { method: 'POST', body, headers: { 'Content-Type': 'text/plain' }, signal: AbortSignal.timeout(3000) })
}

// Whatever happens, the install goes on.
main().catch(() => undefined).finally(() => process.exit(0))
