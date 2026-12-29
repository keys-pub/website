// Check the paper markup and verify the historical example with Node's built-in Ed25519.
import assert from 'node:assert/strict'
import { createHash, createPublicKey, verify } from 'node:crypto'
import { readFileSync } from 'node:fs'

const papers = new Map()
for (const n of [1, 2]) {
  const path = '/v' + n + '/'
  const name = 'Keys.pub Protocol ' + n
  const html = readFileSync(new URL('../.vuepress/public' + path + 'index.html', import.meta.url), 'utf8')
  assert(html.includes('<title>' + name + '</title>'))
  assert(html.includes('<h1>' + name + '</h1>'))
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1])
  assert.equal(new Set(ids).size, ids.length, 'Duplicate id in ' + path)
  const toc = html.match(/<nav\b[^>]*>([\s\S]+?)<\/nav>/)[1]
  const chapters = [...html.matchAll(/<h2 id="([^"]+)"/g)].map(match => match[1])
  assert(chapters.length)
  assert.deepEqual([...toc.matchAll(/href="#([^"]+)"/g)].map(match => match[1]), chapters)
  papers.set(path, { html, ids })
}
for (const [path, { html }] of papers) {
  for (const [, href] of html.matchAll(/href="([^"]+)"/g)) {
    if (href.startsWith('https://')) continue
    const [target, id] = href.split('#')
    const other = papers.get(target || path)
    assert(other && (!id || other.ids.includes(id)), path + ' links to an unknown section at ' + href)
  }
}

const example = papers.get('/v1/').html
function field(name) {
  const tag = '<code id="example-' + name + '">'
  assert(example.includes(tag), 'Missing example ' + name)
  return example.split(tag)[1].split('</code>')[0]
}

const key = createPublicKey({
  format: 'jwk',
  key: { kty: 'OKP', crv: 'Ed25519', x: Buffer.from(field('pk'), 'hex').toString('base64url') },
})
function checkSignature(data, encoded) {
  const signature = Buffer.from(encoded, 'base64')
  assert.equal(signature.length, 64)
  assert.equal(signature.toString('base64'), encoded)
  assert(verify(null, Buffer.from(data), key, signature), 'Invalid example signature')
}

// The original Go library (58c0215) generated these encodings from the public
// test seed. Keep the printed armor and X25519 conversion in sync with that run.
assert.equal(createHash('sha256').update(field('post')).digest('hex'),
  '3369714c309856518a4f200f8c807415368071ae4249e692628d44820a6a00cf')
assert.equal(field('xpk'), '4701d08488451f545a409fb58ae3e58581ca40ac3f7f114698cd71deac73ca01')
assert.equal(field('kbx'), 'kbx1guqappygg504gkjqn76c4cl9skqu5s9v8al3z35ce4caatrnegqscphyrr')

const kid = field('kid')
const claim = { k: kid, n: 'example.org', sr: 'https' }
assert.equal(field('public'), JSON.stringify(claim))
checkSignature(field('public'), field('proof-sig'))
assert.equal(field('data'), JSON.stringify({
  k: kid, n: claim.n, sq: 1, sr: claim.sr, u: 'https://example.org/.well-known/keyspub.txt',
}))

function statement(name, fields) {
  const raw = Buffer.from(field(name))
  const sig = raw.subarray(9, 97).toString()
  const unsigned = Buffer.concat([raw.subarray(0, 9), raw.subarray(97)])
  assert.equal(unsigned.toString(), JSON.stringify({ '.sig': '', ...fields }))
  checkSignature(unsigned, sig)
  return unsigned.toString()
}

const first = statement('signed', {
  data: Buffer.from(field('data')).toString('base64'), kid, seq: 1, ts: 1700000000000, type: 'user',
})
assert.equal(first, field('unsigned'))
const prev = createHash('sha256').update(field('signed')).digest('base64')
assert.equal(prev, field('hash'))
statement('revoked', { kid, prev, revoke: 1, seq: 2, type: 'revoke' })
console.log('Both papers link correctly. Verified the post signature, both statements and the chain link.')
