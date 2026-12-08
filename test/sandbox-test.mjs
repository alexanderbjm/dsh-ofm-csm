// End-to-end test of payload/install.mjs in a throwaway fake home.
// usage: node test/sandbox-test.mjs [installer-command...]
//   default runs `node payload/install.mjs`; pass e.g. `dist\OFM-Extras-Setup.exe` checks are separate.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
// A patched OFM 2.9.3 with the untouched originals beside it as <file>.bak-20261205 or .bak-20261207 (see tools/make-hunks.mjs).
const OFM = process.env.OFMX_SOURCE_OFM
if (!OFM) { console.error('Set OFMX_SOURCE_OFM to a patched OFM 2.9.3 folder that has the originals beside it.'); process.exit(2) }
const FILES = ['index.js', 'src/adapter.js', 'src/core.js', 'src/kilo.js', 'src/model-test.js']
const orig = file => ['.bak-20261205', '.bak-20261207'].map(s => path.join(OFM, file + s)).find(p => fs.existsSync(p))
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')

const box = fs.mkdtempSync(path.join(os.tmpdir(), 'ofmx-'))
const dshHome = path.join(box, 'home-dsh'), home2 = path.join(box, 'home-2')

function fakeOfm(dir, { corrupt = false } = {}) {
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true })
  fs.copyFileSync(path.join(OFM, 'package.json'), path.join(dir, 'package.json'))
  for (const file of FILES) fs.copyFileSync(orig(file), path.join(dir, file))
  if (corrupt) { const f = path.join(dir, 'src/core.js'); fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('Reply with exactly: OK', 'Reply OK')) }
}
function profile(home, name, bundles, ofmTarget) {
  const dir = path.join(home, 'profiles', name)
  fs.mkdirSync(path.join(dir, 'node_modules'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: `dsh-profile-${name}`, private: true, dsh: { profile: { bundles } }, dependencies: { 'dsh-our-free-model': '2.9.3' } }, null, 2))
  fs.symlinkSync(ofmTarget, path.join(dir, 'node_modules', 'dsh-our-free-model'), 'junction')
  return dir
}

// Home 1: web + tui profiles sharing one OFM (dedupe), settings with a user combo,
// and a 1.1-era dst-ofm in the tui profile (uninstall must remove it).
const sharedOfm = path.join(box, 'shared-ofm'); fakeOfm(sharedOfm)
const tui = profile(dshHome, 'dsh-tui', ['@deepseek-ai/dsh-base', '@deepseek-harness-tui/dsh-tui', 'dsh-our-free-model'], sharedOfm)
const web = profile(dshHome, 'web', ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', 'dsh-our-free-model'], sharedOfm)
{
  const legacy = path.join(tui, 'vendor', 'dst-ofm'); fs.mkdirSync(legacy, { recursive: true })
  fs.writeFileSync(path.join(legacy, '.ofmx-installed'), 'installed by OFM Extras\n')
  fs.symlinkSync(legacy, path.join(tui, 'node_modules', 'dst-ofm'), 'junction')
  const p = JSON.parse(fs.readFileSync(path.join(tui, 'package.json'), 'utf8'))
  p.dsh.profile.bundles.push('dst-ofm'); p.dependencies['dst-ofm'] = `link:${legacy.replace(/\\/g, '/')}`
  fs.writeFileSync(path.join(tui, 'package.json'), JSON.stringify(p, null, 2))
}
fs.mkdirSync(path.join(dshHome, 'our-free-model'), { recursive: true })
fs.writeFileSync(path.join(dshHome, 'our-free-model', 'settings.json'), JSON.stringify({ enabled: true, combos: [
  { id: 'combo:recommended-free', name: 'old', models: ['glm-5.3-flash-free'], strategy: 'fallback', stickyLimit: 1, enabled: true },
  { id: 'combo:mine', name: 'mine', models: ['big-pickle'], strategy: 'fallback', stickyLimit: 1, enabled: true }] }, null, 2))
// Home 2: an OFM copy a user edited by hand (must be left untouched), and no OFM settings yet.
const editedOfm = path.join(box, 'edited-ofm'); fakeOfm(editedOfm, { corrupt: true })
const web2 = profile(home2, 'web', ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', 'dsh-our-free-model'], editedOfm)
const editedBefore = FILES.map(f => hash(path.join(editedOfm, f)))

// OFMX_TEST_EXE=<setup.exe> runs the real installer silently instead of install.mjs.
const EXE = process.env.OFMX_TEST_EXE
const app = path.join(box, 'app')
const env = { ...process.env, OFMX_HOME_ROOTS: `${dshHome};${home2}` }
const run = (...extra) => {
  if (!EXE) {
    const result = spawnSync(process.execPath, [path.join(ROOT, 'payload', 'install.mjs'), '--components=ofm-extras,ofm-patch,combos', ...extra], { env, encoding: 'utf8' })
    return { code: result.status, out: result.stdout + result.stderr }
  }
  const uninstalling = extra.includes('--uninstall')
  const result = uninstalling
    ? spawnSync(path.join(app, 'unins000.exe'), ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART'], { env })
    : spawnSync(EXE, ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', `/DIR=${app}`, '/COMPONENTS=plugin,ofmpatch,combos'], { env })
  if (uninstalling) spawnSync('powershell', ['-NoProfile', '-Command', 'Start-Sleep 3']) // the uninstaller hands off to a temp copy
  const logFile = path.join(app, 'install.log')
  return { code: uninstalling ? 0 : 1, out: !uninstalling && fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8') : `(exe exit ${result.status})` }
}
const snapshot = () => [...FILES.map(f => hash(path.join(sharedOfm, f))), hash(path.join(web, 'package.json')), hash(path.join(dshHome, 'our-free-model', 'settings.json'))]

// install
let r = run()
console.log(r.out)
assert.equal(r.code, 1, 'edited OFM copy is reported as a problem')
for (const f of FILES) assert.equal(hash(path.join(sharedOfm, f)), hash(path.join(OFM, f)), `${f} patched byte-for-byte`)
assert.equal((r.out.match(/OFM .*shared-ofm/g) ?? []).length, 1, 'shared OFM patched once')
assert.deepEqual(FILES.map(f => hash(path.join(editedOfm, f))), editedBefore, 'edited OFM untouched')
assert.ok(!fs.existsSync(path.join(editedOfm, 'src/core.js.ofmx-backup')), 'no backup for an untouched copy')
const pkg = JSON.parse(fs.readFileSync(path.join(web, 'package.json'), 'utf8'))
assert.ok(pkg.dsh.profile.bundles.includes('ofm-extras')); assert.match(pkg.dependencies['ofm-extras'], /^link:.*vendor\/ofm-extras$/)
assert.equal(fs.realpathSync(path.join(web, 'node_modules', 'ofm-extras')).toLowerCase(), path.join(web, 'vendor', 'ofm-extras').toLowerCase())
for (const f of ['index.js', 'nonstop.js', 'usage.js']) assert.equal(hash(path.join(web, 'vendor', 'ofm-extras', f)), hash(path.join(ROOT, 'payload', 'ofm-extras', f)))
assert.ok(!JSON.parse(fs.readFileSync(path.join(tui, 'package.json'), 'utf8')).dsh.profile.bundles.includes('ofm-extras'), 'web only: no plugin in a tui profile')
assert.ok(JSON.parse(fs.readFileSync(path.join(web2, 'package.json'), 'utf8')).dsh.profile.bundles.includes('ofm-extras'), 'plugin still goes into the second home')
const combos = JSON.parse(fs.readFileSync(path.join(dshHome, 'our-free-model', 'settings.json'), 'utf8')).combos
assert.deepEqual(combos.map(c => c.id), ['combo:recommended-free', 'combo:long-context', 'combo:vision', 'combo:fast', 'combo:mine'])
assert.equal(combos[0].models[0], 'deepseek-v4.1-flash-free', 'old recommended-free replaced')
assert.match(r.out, /OFM has not run here yet/)

// re-run changes nothing
const before = snapshot(); r = run()
assert.deepEqual(snapshot(), before, 'second install is a no-op'); assert.match(r.out, /already patched/)

if (!EXE) {
  // A dsh process running on this home: combos must not be written (OFM would overwrite them).
  const settingsFile = path.join(dshHome, 'our-free-model', 'settings.json')
  const settingsBefore = fs.readFileSync(settingsFile, 'utf8')
  fs.writeFileSync(settingsFile, settingsBefore.replace('"combo:fast"', '"combo:fast-old"'))
  const fakeDsh = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)', path.join(dshHome, 'profiles', 'web')], { stdio: 'ignore' })
  try {
    r = run('--components=combos')
    assert.match(r.out, /combos not written: DeepSeek Harness is running/)
    assert.ok(fs.readFileSync(settingsFile, 'utf8').includes('combo:fast-old'), 'settings untouched while dsh runs')
  } finally { fakeDsh.kill() }
  fs.writeFileSync(settingsFile, settingsBefore)

  // Uninstall undoes only what was chosen at install: here only combos, so OFM stays patched.
  const chosen = path.join(box, 'components.txt'); fs.writeFileSync(chosen, 'combos')
  r = run('--uninstall', `--components=@${chosen}`)
  for (const f of FILES) assert.equal(hash(path.join(sharedOfm, f)), hash(path.join(OFM, f)), `${f} still patched`)
}

// uninstall
r = run('--uninstall'); console.log(r.out)
for (const f of FILES) assert.equal(hash(path.join(sharedOfm, f)), hash(orig(f)), `${f} restored to original`)
for (const [dir, id] of [[web, 'ofm-extras'], [tui, 'dst-ofm']]) {
  const after = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'))
  assert.ok(!after.dsh.profile.bundles.includes(id) && !after.dependencies[id], `${id} unwired`)
  assert.ok(!fs.existsSync(path.join(dir, 'node_modules', id)) && !fs.existsSync(path.join(dir, 'vendor', id)), `${id} files gone`)
}
assert.deepEqual(FILES.map(f => hash(path.join(editedOfm, f))), editedBefore, 'edited OFM still untouched')

fs.rmSync(box, { recursive: true, force: true })
console.log('\nSANDBOX TEST PASSED')
