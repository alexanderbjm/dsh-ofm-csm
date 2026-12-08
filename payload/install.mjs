// OFM Extras installer: adds dst-ofm, patches OFM 2.9.3, merges ranked combos, checks Bun.
// usage: node install.mjs [--uninstall] [--components=dst-ofm,ofm-patch,combos,bun] [--log=<file>]
// Safe to re-run. Every touched file gets a one-time *.ofmx-backup copy first.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ALL = ['dst-ofm', 'ofm-patch', 'combos', 'bun']
const args = Object.fromEntries(process.argv.slice(2).map(arg => {
  const [key, value = 'true'] = arg.replace(/^--/, '').split('=')
  return [key, value]
}))
const uninstall = args.uninstall === 'true'
// --components=@<file> reads the list saved at install, so uninstall undoes only what was chosen.
const componentList = args.components?.startsWith('@')
  ? (fs.existsSync(args.components.slice(1)) ? fs.readFileSync(args.components.slice(1), 'utf8') : 'dst-ofm,ofm-patch')
  : args.components ?? ALL.join(',')
const components = new Set(componentList.split(',').map(s => s.trim()).filter(Boolean))
const BACKUP = '.ofmx-backup'
const MARKER = '.ofmx-installed'

const lines = []
const log = message => { lines.push(message); console.log(message) }
let failures = 0
const fail = message => { failures++; log(`  ✗ ${message}`) }

const count = (text, part) => part === '' ? 0 : text.split(part).length - 1
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''))
const writeJson = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n')
const backupOnce = file => { if (fs.existsSync(file) && !fs.existsSync(file + BACKUP)) fs.copyFileSync(file, file + BACKUP) }
const isLink = p => { try { return fs.lstatSync(p).isSymbolicLink() } catch { return false } }
const exists = p => { try { fs.lstatSync(p); return true } catch { return false } }
function realDir(p) {
  try { return fs.realpathSync(p) } catch (error) {
    // realpath fails with UNKNOWN on junctions when started from the Inno setup; follow the links by hand.
    try {
      let current = path.resolve(p)
      for (let hops = 0; hops < 16; hops++) {
        if (!fs.lstatSync(current).isSymbolicLink()) return fs.statSync(current).isDirectory() ? current : null
        current = path.resolve(path.dirname(current), fs.readlinkSync(current).replace(/^\\\\\?\\/, ''))
      }
    } catch { /* missing or unreadable */ }
    if (process.env.OFMX_DEBUG) log(`  (debug) ${p}: ${error.code}`)
    return null
  }
}

// ── where dsh keeps its homes and profiles ───────────────────────────────────
function homes() {
  const roots = process.env.OFMX_HOME_ROOTS
    ? process.env.OFMX_HOME_ROOTS.split(';')
    : [process.env.DSH_HOME, path.join(os.homedir(), '.dsh'), path.join(os.homedir(), '.dst', 'home')]
  const seen = new Map()
  for (const root of roots.filter(Boolean)) {
    const real = realDir(root)
    if (real && !seen.has(real.toLowerCase())) seen.set(real.toLowerCase(), real)
  }
  return [...seen.values()]
}
function profiles(home) {
  const dir = path.join(home, 'profiles')
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && !entry.name.includes('.old') && fs.existsSync(path.join(dir, entry.name, 'package.json')))
    .map(entry => path.join(dir, entry.name))
}

// ── OFM patch ────────────────────────────────────────────────────────────────
function patchOfm(ofmDir, reverse) {
  const spec = readJson(path.join(HERE, 'ofm-hunks.json'))
  const version = readJson(path.join(ofmDir, 'package.json')).version
  if (version !== spec.ofmVersion) { log(`  - skipped: OFM ${version} (this patch is for ${spec.ofmVersion})`); return }
  const planned = []
  for (const [file, hunks] of Object.entries(spec.files)) {
    const full = path.join(ofmDir, file)
    const original = fs.readFileSync(full, 'utf8')
    const crlf = original.includes('\r\n')
    const eol = s => crlf ? s.replace(/\r?\n/g, '\r\n') : s
    let text = original
    for (const hunk of hunks) {
      const [from, to] = reverse ? [eol(hunk.new), eol(hunk.old)] : [eol(hunk.old), eol(hunk.new)]
      // Already in the wanted state (also when the new text contains the old, so a re-run never doubles it).
      if (count(text, to) === 1 && (count(text, from) === 0 || to.includes(from))) continue
      if (count(text, from) !== 1) { fail(`${file} does not match OFM ${spec.ofmVersion} (edited or another build); left untouched`); return }
      text = text.replace(from, () => to)
    }
    if (text !== original) planned.push([full, text])
  }
  // Every file matched: only now write anything.
  for (const [full, text] of planned) { if (!reverse) backupOnce(full); fs.writeFileSync(full, text) }
  log(planned.length ? `  ✓ ${reverse ? 'restored' : 'patched'} ${planned.map(([f]) => path.relative(ofmDir, f)).join(', ')}` : `  ✓ already ${reverse ? 'original' : 'patched'}`)
}

// ── dst-ofm plugin ───────────────────────────────────────────────────────────
function installDstOfm(profile) {
  const pkgFile = path.join(profile, 'package.json')
  const pkg = readJson(pkgFile)
  const bundles = pkg.dsh?.profile?.bundles
  if (!Array.isArray(bundles) || !bundles.includes('@deepseek-harness-tui/dsh-tui') || !bundles.includes('dsh-our-free-model')) return false
  const dest = path.join(profile, 'vendor', 'dst-ofm')
  fs.mkdirSync(dest, { recursive: true })
  for (const file of ['index.js', 'nonstop.js', 'usage.js', 'package.json', 'cordis.patch.yml']) {
    const target = path.join(dest, file)
    const source = fs.readFileSync(path.join(HERE, 'dst-ofm', file))
    if (fs.existsSync(target) && !fs.readFileSync(target).equals(source)) backupOnce(target)
    fs.writeFileSync(target, source)
  }
  fs.writeFileSync(path.join(dest, MARKER), 'installed by OFM Extras\n')
  const link = `link:${dest.replace(/\\/g, '/')}`
  if (pkg.dependencies?.['dst-ofm'] !== link || !bundles.includes('dst-ofm')) {
    backupOnce(pkgFile)
    pkg.dependencies = { ...pkg.dependencies, 'dst-ofm': link }
    if (!bundles.includes('dst-ofm')) bundles.push('dst-ofm')
    writeJson(pkgFile, pkg)
  }
  const junction = path.join(profile, 'node_modules', 'dst-ofm')
  if (realDir(junction)?.toLowerCase() !== realDir(dest).toLowerCase()) {
    if (isLink(junction)) fs.unlinkSync(junction)
    else if (exists(junction)) fs.renameSync(junction, junction + BACKUP)
    fs.symlinkSync(dest, junction, 'junction')
  }
  log(`  ✓ dst-ofm installed in ${path.basename(profile)}`)
  return true
}
function removeDstOfm(profile) {
  const pkgFile = path.join(profile, 'package.json')
  const pkg = readJson(pkgFile)
  const bundles = pkg.dsh?.profile?.bundles ?? []
  const dest = path.join(profile, 'vendor', 'dst-ofm')
  const ours = fs.existsSync(path.join(dest, MARKER))
  if (!ours && !bundles.includes('dst-ofm')) return false
  if (!ours) { log(`  - ${path.basename(profile)}: dst-ofm was not installed by OFM Extras; left alone`); return true }
  if (pkg.dependencies?.['dst-ofm']) delete pkg.dependencies['dst-ofm']
  if (bundles.includes('dst-ofm')) bundles.splice(bundles.indexOf('dst-ofm'), 1)
  writeJson(pkgFile, pkg)
  const junction = path.join(profile, 'node_modules', 'dst-ofm')
  if (isLink(junction)) fs.unlinkSync(junction)
  fs.rmSync(dest, { recursive: true, force: true })
  log(`  ✓ dst-ofm removed from ${path.basename(profile)}`)
  return true
}

// ── combos ───────────────────────────────────────────────────────────────────
// Command lines of running processes, read once (Windows).
let processLines
function runningProcesses() {
  processLines ??= execFileSync('powershell', ['-NoProfile', '-Command',
    'Get-CimInstance Win32_Process | ForEach-Object { "$($_.Name) $($_.CommandLine)" }'], { encoding: 'utf8' }).split(/\r?\n/)
  return processLines
}
// A running OFM saves its in-memory settings back over settings.json, so combos written now would be lost.
function homeInUse(home) {
  const needle = home.toLowerCase()
  const defaultHome = path.join(os.homedir(), '.dsh').toLowerCase()
  return runningProcesses().some(line => {
    const lower = line.toLowerCase()
    return lower.includes(needle) || (needle === defaultHome && lower.startsWith('deepseek harness.exe'))
  })
}

function mergeCombos(home) {
  const file = path.join(home, 'our-free-model', 'settings.json')
  if (!fs.existsSync(file)) { log(`  - ${home}: OFM has not run here yet; start dsh-tui once, then re-run setup for combos`); return }
  if (homeInUse(home)) { fail(`combos not written: dsh-tui / dsh web is running on ${home}. Close it, then run setup again`); return }
  const settings = readJson(file)
  const ours = readJson(path.join(HERE, 'combos.json'))
  const ids = new Set(ours.map(combo => combo.id))
  const merged = [...ours, ...(settings.combos ?? []).filter(combo => !ids.has(combo.id))]
  if (JSON.stringify(merged) === JSON.stringify(settings.combos)) { log('  ✓ combos already present'); return }
  backupOnce(file)
  writeJson(file, { ...settings, combos: merged })
  log(`  ✓ combos: ${ours.map(c => c.id).join(', ')} (${merged.length - ours.length} of your own kept)`)
}

// ── Bun (the free lane's transport) ──────────────────────────────────────────
function findBun() {
  const env = process.env
  const candidates = [env.OUR_FREE_MODEL_BUN, env.BUN_INSTALL && path.join(env.BUN_INSTALL, 'bin', 'bun.exe'), path.join(os.homedir(), '.bun', 'bin', 'bun.exe'),
    ...(env.PATH ?? '').split(';').filter(Boolean).map(dir => path.join(dir.replace(/^"|"$/g, ''), 'bun.exe')),
    env.APPDATA && path.join(env.APPDATA, 'npm', 'node_modules', 'bun', 'bin', 'bun.exe'),
    path.join(os.homedir(), 'scoop', 'apps', 'bun', 'current', 'bun.exe'),
    env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links', 'bun.exe')]
  return candidates.filter(Boolean).find(file => { try { return fs.statSync(file).isFile() } catch { return false } })
}
function ensureBun() {
  const found = findBun()
  if (found) { log(`  ✓ Bun found: ${found}`); return }
  log('  … Bun missing, installing from bun.sh')
  execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', 'irm bun.sh/install.ps1 | iex'], { stdio: 'inherit' })
  const after = path.join(os.homedir(), '.bun', 'bin', 'bun.exe')
  fs.existsSync(after) ? log(`  ✓ Bun installed: ${after}`) : fail('Bun install did not produce ~/.bun/bin/bun.exe')
}

// ── main ─────────────────────────────────────────────────────────────────────
function step(name, run) { try { run() } catch (error) { fail(`${name}: ${error.message}`) } }

log(`OFM Extras ${uninstall ? 'uninstall' : 'install'} (${[...components].join(', ')})`)
const found = homes()
if (found.length === 0) fail('no DeepSeek Harness home found (~/.dsh or ~/.dst/home). Install dsh-tui first.')
const patched = new Set()
let dstOfmTargets = 0
for (const home of found) {
  log(`\n${home}`)
  for (const profile of profiles(home)) {
    const ofm = realDir(path.join(profile, 'node_modules', 'dsh-our-free-model'))
    if (components.has('ofm-patch') && ofm && !patched.has(ofm.toLowerCase())) {
      patched.add(ofm.toLowerCase())
      log(` OFM ${ofm}`)
      step('OFM patch', () => patchOfm(ofm, uninstall))
    }
    if (components.has('dst-ofm')) step(`dst-ofm (${path.basename(profile)})`, () => { if (uninstall ? removeDstOfm(profile) : installDstOfm(profile)) dstOfmTargets++ })
  }
  if (components.has('combos') && !uninstall) step('combos', () => mergeCombos(home))
}
if (components.has('dst-ofm') && !uninstall && dstOfmTargets === 0 && found.length) log('\n - no dsh-tui profile with OFM found; dst-ofm not installed')
if (components.has('ofm-patch') && patched.size === 0 && found.length) log(' - no OFM install found')
if (components.has('bun') && !uninstall) { log('\nBun'); step('Bun', ensureBun) }
log(failures ? `\nDone with ${failures} problem(s). Nothing half-applied: each failed part was left as it was.` : '\nDone. Restart dsh-tui / dst to load the changes.')
if (args.log) fs.writeFileSync(args.log, lines.join('\r\n') + '\r\n')
process.exitCode = failures ? 1 : 0
