// Build payload/ofm-hunks.json from original vs patched OFM files.
// usage: node tools/make-hunks.mjs <ofm-dir> [backup-suffix ...]   (first backup that exists per file = its original)
// Each hunk carries enough context that its old text is unique in the original
// and its new text unique in the patched file, so the installer can apply or
// reverse it by exact match.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const [ofmDir, ...given] = process.argv.slice(2)
const suffixes = given.length ? given : ['.bak-20261205', '.bak-20261207']
if (!ofmDir) throw new Error('usage: make-hunks.mjs <ofm-dir> [backup-suffix]')
const FILES = ['index.js', 'src/adapter.js', 'src/core.js', 'src/kilo.js', 'src/model-test.js']
const count = (text, part) => text.split(part).length - 1

function hunksFor(original, patched, context) {
  let diff
  try {
    diff = execFileSync('git', ['diff', '--no-index', `-U${context}`, '--no-color', original, patched], { encoding: 'utf8', maxBuffer: 64 << 20 })
  } catch (error) {
    diff = error.stdout // git diff exits 1 when files differ
  }
  const hunks = []
  let current = null
  for (const line of diff.split('\n')) {
    if (line.startsWith('@@')) { current = { old: [], new: [] }; hunks.push(current); continue }
    if (!current || line.startsWith('\\')) continue
    const [mark, text] = [line[0], line.slice(1)]
    if (mark === ' ' || mark === '-') current.old.push(text)
    if (mark === ' ' || mark === '+') current.new.push(text)
  }
  return hunks.map(h => ({ old: h.old.join('\n'), new: h.new.join('\n') }))
}

const out = { ofmVersion: JSON.parse(fs.readFileSync(path.join(ofmDir, 'package.json'), 'utf8')).version, files: {} }
for (const file of FILES) {
  const patchedPath = path.join(ofmDir, file)
  const originalPath = suffixes.map(s => patchedPath + s).find(p => fs.existsSync(p))
  if (!originalPath) throw new Error(`: no original ()`)
  const original = fs.readFileSync(originalPath, 'utf8')
  const patched = fs.readFileSync(patchedPath, 'utf8')
  let chosen
  for (let context = 3; context <= 15 && !chosen; context++) {
    const hunks = hunksFor(originalPath, patchedPath, context)
    if (hunks.every(h => count(original, h.old) === 1 && count(patched, h.new) === 1)) chosen = hunks
  }
  if (!chosen) throw new Error(`${file}: could not make unique hunks`)
  // Self-check: applying the hunks to the original must give the patched file exactly.
  let rebuilt = original
  for (const h of chosen) rebuilt = rebuilt.replace(h.old, () => h.new)
  if (rebuilt !== patched) throw new Error(`${file}: hunks do not rebuild the patched file`)
  out.files[file] = chosen
  console.log(`${file}: ${chosen.length} hunk(s)`)
}
fs.writeFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'payload', 'ofm-hunks.json'), JSON.stringify(out, null, 1))
console.log('wrote payload/ofm-hunks.json for OFM', out.ofmVersion)
