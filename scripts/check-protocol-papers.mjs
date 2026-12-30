// Node 24.6+ with ML-DSA support. Check both papers and their public examples offline.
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
function readCode(paper, id) {
  const tag = '<code id="' + id + '">'
  assert(paper.includes(tag), 'Missing example ' + id)
  return paper.split(tag)[1].split('</code>')[0]
}
const field = name => readCode(example, 'example-' + name)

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
console.log('Verified the Protocol 1 post, both statements and the chain link.')

// Protocol 2. The public conformance fixture pins this canonical Bech32m/ID
// pair. Derive the ID again from the public key actually printed in the paper.
const paper = papers.get('/v2/').html
const sample = name => readCode(paper, 'p2-' + name)
function decode(text, length) {
  const bytes = Buffer.from(text, 'base64url')
  assert.equal(bytes.length, length)
  assert.equal(bytes.toString('base64url'), text)
  return bytes
}
function digest(...parts) {
  return createHash('sha384').update(Buffer.concat(parts)).digest()
}
const domain = label => Buffer.from('keys.pub/2/' + label + '\0')
const format = Buffer.of(2)
const owner = sample('owner')
assert.equal(owner, 'keys12dryanzatp3p4praw92azn6ks6dpchrzzlx3fmt7em42gkngpszaauj2xykgxzl6z8r0eexft3z55gzsm6x')
const identity = decode('U0ZOzF1YYhqEfXFV0U9WhpocXGIXzRTtfs7qpFpoDAXe8koxLIML-hHG_OTJXEVK', 48)
const contact = sample('contact')
assert(contact.startsWith(owner + '.'))
const bundle = Buffer.concat([identity, decode(contact.slice(owner.length + 1), 5418 - 48)])
assert.equal(bundle[48], 2)
const publicKey = bundle.subarray(49, 2001)
assert.deepEqual(digest(domain('identity'), format, publicKey), identity)
assert.equal(bundle.readUInt16BE(2001), 3415)

// RFC 9881 SubjectPublicKeyInfo with an absent parameters field and the
// 1,952-byte raw ML-DSA-65 public key as the BIT STRING's contents.
const ownerKey = createPublicKey({
  format: 'der', type: 'spki',
  key: Buffer.concat([Buffer.from('308207b2300b0609608648016503040312038207a100', 'hex'), publicKey]),
})
function authenticate(record, label) {
  const prefix = record.subarray(0, -3309)
  assert(verify(null, Buffer.concat([domain(label), prefix]), ownerKey, record.subarray(-3309)),
    'Invalid ML-DSA-65 signature on ' + label)
  return prefix
}

const create = authenticate(bundle.subarray(2003), 'history')
assert.deepEqual(create, Buffer.concat([identity, format, Buffer.alloc(7), Buffer.of(1), identity, Buffer.of(1)]))
const head = digest(domain('head'), create)
assert.deepEqual(head, decode(sample('head'), 48))

const armor = 'keys.pub/2/signature '
assert(sample('signature').startsWith(armor))
const record = decode(sample('signature').slice(armor.length), 5512)
const signer = digest(domain('signer'), format, publicKey)
assert.deepEqual(record.subarray(0, 50), Buffer.concat([signer, format, format]))
assert.deepEqual(record.subarray(50, 2002), publicKey)
const signed = authenticate(record, 'content')
const message = Buffer.from(sample('message') + '\n')
assert.equal(message.length, 13)
assert.deepEqual(signed.subarray(2002, 2147), Buffer.concat([identity, head, Buffer.alloc(49)]))
assert.equal(signed.readBigUInt64BE(2147), BigInt(message.length))
assert.deepEqual(signed.subarray(2155), digest(message))
console.log('Verified the Protocol 2 contact, Create, head and detached document signature. Both papers link correctly.')

// All chapter references and the printed revision must describe one draft.
const specLinks = [...paper.matchAll(/href="https:\/\/github\.com\/keys-pub\/keys\/blob\/([^/]+)\/docs\/spec\/([^"]+)"/g)]
const pins = new Set(specLinks.map(match => match[1]))
assert.equal(pins.size, 1)
const [revision] = pins
assert.match(revision, /^[a-f0-9]{40}$/)
assert(paper.includes('specification at revision <code>' + revision.slice(0, 7) + '</code>'))
assert(specLinks.some(([, , path]) => path === 'conformance/mls/evidence.rs'))
const c2 = paper.match(/<tr><th scope="row">C2<\/th>.*?<\/tr>/)[0]
assert(c2.includes('0x0020') && c2.includes('ML-DSA-44') && !c2.includes('ML-DSA-65'))

function count(name) {
  const s = sample(name)
  assert.match(s, /^[1-9]\d{0,2}(,\d{3})*$/)
  return Number(s.replaceAll(',', ''))
}
// A minimal, still-live contact has a 2-byte framing length before each
// subsequent commitment. Only the bytes after the ID use Base64url.
const fullSize = events => owner.length + 1 + Math.ceil(4 * (bundle.length + (events - 1) * (3463 + 2) - 48) / 3)
assert.equal(count('claim-contact'), fullSize(216))
assert.equal(count('claim-part') + 2, 1_000_000)
assert(fullSize(215) < count('claim-part') && fullSize(216) > count('claim-part'))
assert.equal(Math.ceil(7 * 1024 * 1024 / count('claim-part')), 8)

const recipients = count('seats') - 1
const common = count('common')
const slot = count('welcome') - common
assert.equal(recipients, 255)
assert(slot > 0)
assert.equal(count('stored'), common + recipients * slot)
assert.equal(count('sent'), count('welcome') * recipients)
const outbox = 256 * 1024 * 1024
assert(count('stored') < outbox && count('sent') > outbox)
console.log('Verified the pinned draft, MLS suite, Gist boundary and Welcome storage and traffic totals.')
