// Node 24.6+ with ML-DSA support. Check both papers and their public examples offline.
import assert from 'node:assert/strict'
import { createHash, createHmac, createPublicKey, timingSafeEqual, verify } from 'node:crypto'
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
  if (n === 2) {
    const numbers = [...html.matchAll(/<h2 id="[^"]+">(\d+)\. /g)].map(m => Number(m[1]))
    assert.deepEqual(numbers, chapters.map((_, i) => i + 1))
    assert.equal(chapters[6], 'delivery')
  }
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
const i3 = Buffer.of(3)
const a2 = Buffer.of(2)
const s3 = Buffer.of(3)
const owner = sample('owner')
assert.equal(owner, 'keys1e23c6zv6vpme3gmrk67j9rmqel66vgtrck5cxphdv09nuf00l5hkaa7jyr2xqsdrxla5hz7rz5l0jknp3nn')
const identity = decode('yqONCZpgd5ijY7a9Io9gz_WmIWPFqYMG7WPLPiXv_S9u99Ig1GBBozf7S4vDFT75', 48)
const contact = sample('contact')
assert(contact.startsWith(owner + '.'))
const bundle = Buffer.concat([identity, decode(contact.slice(owner.length + 1), 5834 - 48)])
assert.equal(bundle[48], 3)
const publicKey = bundle.subarray(49, 2001)
assert.deepEqual(digest(domain('identity'), i3, publicKey), identity)
assert.equal(bundle.readUInt16BE(2001), 3831)

// RFC 9881 SubjectPublicKeyInfo with an absent parameters field and the
// 1,952-byte raw ML-DSA-65 public key as the BIT STRING's contents.
function key65(raw) {
  assert.equal(raw.length, 1952)
  return createPublicKey({
    format: 'der', type: 'spki',
    key: Buffer.concat([Buffer.from('308207b2300b0609608648016503040312038207a100', 'hex'), raw]),
  })
}
const ownerKey = key65(publicKey)
function authenticate(record, label, key = ownerKey) {
  const prefix = record.subarray(0, -3309)
  assert(verify(null, Buffer.concat([domain(label), prefix]), key, record.subarray(-3309)),
    'Invalid ML-DSA-65 signature on ' + label)
  return prefix
}

const create = authenticate(bundle.subarray(2003), 'history')
assert.deepEqual(create.subarray(0, 106), Buffer.concat([identity, i3, Buffer.alloc(7), Buffer.of(1), identity, Buffer.of(1)]))
const head = digest(domain('head'), create)
assert.deepEqual(head, decode(sample('head'), 48))

const armor = 'keys.pub/2/signature '
assert(sample('signature').startsWith(armor))
const record = decode(sample('signature').slice(armor.length), 5512)
const signer = digest(domain('signer'), i3, publicKey)
assert.deepEqual(record.subarray(0, 50), Buffer.concat([signer, s3, i3]))
assert.deepEqual(record.subarray(50, 2002), publicKey)
const signed = authenticate(record, 'content')
assert.equal(signed.length, 2203)
assert(!paper.includes('the last 3,309 bytes are always the signature'))
assert(paper.includes('<th scope="row">S3</th>'))
assert(paper.includes('<th scope="row">D2</th>'))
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
for (const section of [
  'history.md#padded-device-registry', 'conformance/registry.rs', 'conformance/registry_tests.rs',
  'messages.md#verify-the-header-first', 'delivery.md#exchange', 'delivery.md#resource-limits',
  'conformance/README.md#delivery-before-data', 'conformance/delivery.rs', 'conformance/vectors.rs',
  'macos.md#receive-a-network-transfer',
  'conformance/permissions.rs', 'conformance/mls/recovery.rs', 'conformance/claims.rs',
  'devices.md#private-permissions', 'devices.md#sharing-and-checking-permissions',
  'conformance/mls/evidence.rs', 'conformance/mls/commit.rs', 'conformance/mls/lifecycle.rs',
  'conformance/decisions.rs', 'conformance/repair.rs', 'conformance/admission.rs',
  'reconnect.md#decisions-alongside-the-path', 'reconnect.md#ordinary-catch-up',
  'reconnect.md#one-replacement-procedure', 'groups.md#one-durable-join',
  'conformance/mls/delivery.rs', 'conformance/release.rs', 'conformance/retention.rs',
  'groups.md#one-acceptance-frame', 'groups.md#delayed-generations',
  'messages.md#saving-after-a-group-change', 'reconnect.md#interrupted-re-entry',
  'reconnect.md#peer-exchange', 'reconnect.md#one-action-record', 'transitions.md#one-release-check',
]) assert(specLinks.some(([, , path]) => path === section), 'Missing pinned source for ' + section)
const c2 = paper.match(/<tr><th scope="row">C2<\/th>.*?<\/tr>/)[0]
assert(c2.includes('0x0020') && c2.includes('ML-DSA-44') && !c2.includes('ML-DSA-65'))

function count(name) {
  const s = sample(name)
  assert.match(s, /^[1-9]\d{0,2}(,\d{3})*$/)
  return Number(s.replaceAll(',', ''))
}
// The Gist example uses a Create followed by claim-sized events with a 2-byte framing length.
// A shorter registry-only update can shift the boundary. Only bytes after the ID use Base64url.
const fullSize = events => owner.length + 1 + Math.ceil(4 * (bundle.length + (events - 1) * (3879 + 2) - 48) / 3)
assert.equal(count('claim-contact'), fullSize(193))
assert.equal(count('claim-part') + 2, 1_000_000)
assert(fullSize(192) < count('claim-part') && fullSize(193) > count('claim-part'))
const maxContact = 2001 + 2 * (2 + 3831) + 1022 * (2 + 3879)
const maxFull = owner.length + 1 + Math.ceil(4 * (maxContact - 48) / 3)
const maxPost = Buffer.byteLength('keys.pub/2/claim ') + maxFull + 1 + Math.ceil(4 * 287 / 3) + 2
assert.equal(count('max-contact'), maxContact)
assert.equal(count('max-post'), maxPost)
assert.equal(count('max-parts'), Math.ceil(maxPost / count('claim-part')))

// Check each private frame against the owner key in the public contact.
// A signed grant alone does not establish current registration.
function permission(name, size, kind) {
  const frame = decode(sample(name), size)
  const p = authenticate(frame, 'permission')
  assert.deepEqual(p.subarray(0, 50), Buffer.concat([identity, i3, Buffer.of(kind)]))
  return p
}
const deviceSize = 50 + 1 + 1952 + 48 + 3309
const recipientSize = 50 + 1 + 48 + 1216 + 3309
const withdrawalSize = 50 + 48 + 3309
assert.equal(count('device-size'), deviceSize)
assert.equal(count('linked-size'), recipientSize)
assert.equal(count('withdraw-size'), withdrawalSize)
const mac = permission('mac', deviceSize, 1)
const phone = permission('phone', deviceSize, 1)
assert.equal(mac[50], 3)
assert.equal(phone[50], 2)
const macKey = mac.subarray(51, -48)
assert(!macKey.equals(publicKey))
assert(!phone.subarray(51, -48).equals(publicKey))
assert(!phone.subarray(51, -48).equals(macKey))
const grant = p => digest(domain('grant'), p)
const linked = permission('linked', recipientSize, 2)
assert.deepEqual(linked.subarray(50, 99), Buffer.concat([a2, grant(mac)]))
const closed = permission('withdraw-mac', withdrawalSize, 3).subarray(50)
assert.deepEqual(closed, grant(mac))
assert(!closed.equals(grant(phone)) && !closed.equals(head))
const macDocument = authenticate(decode(sample('mac-signature'), 5512), 'content', key65(macKey))
assert.deepEqual(macDocument, Buffer.concat([
  digest(domain('signer'), i3, macKey), s3, i3, macKey,
  identity, grant(mac), signed.subarray(2098),
]))
assert.equal(bundle.length, 2003 + create.length + 3309)
assert(!/GrantDevice|RevokeDevice|GrantArchive|RevokeArchive/.test(paper))
console.log('Verified the two private device certificates, linked Archive, Mac document and exact withdrawal.')

// Replay the original signed public records. A reader of the chain can
// check its shape and linkage without any of the private certificates.
const history = Buffer.concat([bundle, decode(sample('suffix'), 21262 - 5834)])
function snapshots(bytes) {
  assert.deepEqual(bytes.subarray(0, 2001), bundle.subarray(0, 2001))
  const result = []
  const nonces = new Set()
  const seen = new Set()
  const ops = [1, 9, 10, 11, 3]
  let previous = identity
  let introduction
  let offset = 2001
  for (const [i, op] of ops.entries()) {
    assert(offset + 2 <= bytes.length)
    const size = bytes.readUInt16BE(offset)
    offset += 2
    assert([3831, 3879].includes(size) && offset + size <= bytes.length)
    const frame = bytes.subarray(offset, offset + size)
    assert.deepEqual(frame.subarray(0, 49), Buffer.concat([identity, i3]))
    const event = authenticate(frame, 'history')
    offset += size
    assert.equal(event.readBigUInt64BE(49), BigInt(i + 1))
    assert.deepEqual(event.subarray(57, 105), previous)
    assert.equal(event[105], op)
    assert.equal(size, [9, 10].includes(op) ? 3879 : 3831)
    if (op === 9) introduction = event.subarray(106, 154)
    if (op === 10) assert.deepEqual(event.subarray(106, 154), introduction)
    previous = digest(domain('head'), event)
    const snapshot = event.subarray(-416)
    const nonce = snapshot.subarray(0, 32)
    const slots = Array.from({ length: 8 }, (_, j) => snapshot.subarray(32 + j * 48, 80 + j * 48))
    assert(!nonces.has(nonce.toString('hex')))
    nonces.add(nonce.toString('hex'))
    for (const [j, value] of slots.entries()) {
      assert.equal(value.length, 48)
      if (j) assert(Buffer.compare(slots[j - 1], value) < 0)
      assert(!seen.has(value.toString('hex')))
      seen.add(value.toString('hex'))
    }
    result.push({ context: event.subarray(0, 105), nonce, slots })
  }
  assert.equal(offset, bytes.length)
  return result
}
const entries = snapshots(history)
const show = bytes => bytes.subarray(0, 4).toString('hex')
for (const [i, entry] of entries.entries()) {
  assert.equal(sample('slots-' + (i + 1)), entry.slots.map(show).join(' '))
}
for (const offset of [2001, 2003 + 106, 5834 + 2 + 154, 13596 + 2 + 106 + 32, history.length - 1]) {
  const bad = Buffer.from(history)
  bad[offset] ^= 1
  assert.throws(() => snapshots(bad), assert.AssertionError)
}
assert.throws(() => snapshots(history.subarray(0, -1)), assert.AssertionError)

// Check just one authorization at a time. A known private denial always
// overrides registration. Omission after enrollment needs no such notice.
function lookup({ context, nonce, slots }, p) {
  const expected = createHmac('sha384', p.subarray(-48))
    .update(Buffer.concat([domain('device-slot'), context, nonce, grant(p)])).digest()
  const matches = slots.filter(value => timingSafeEqual(value, expected))
  assert(matches.length <= 1)
  return matches[0]
}
function states(p, events, denied = false) {
  let status = 'pending'
  return events.map(entry => {
    if (lookup(entry, p)) {
      assert.notEqual(status, 'closed', 'a removed grant reappeared')
      status = 'active'
    } else if (status === 'active') {
      status = 'closed'
    }
    return denied ? 'closed' : status
  })
}
for (const [name, p] of [['mac', mac], ['phone', phone]]) {
  for (const secret of [p.subarray(51, -48), p.subarray(-48), grant(p)]) {
    assert(!history.includes(secret))
  }
  for (const [i, entry] of entries.entries()) {
    const match = lookup(entry, p)
    assert.equal(sample(name + '-' + (i + 1)), match ? show(match) : '—')
  }
}
assert(!mac.subarray(-48).equals(phone.subarray(-48)))
assert.deepEqual(states(mac, entries), ['pending', 'active', 'active', 'closed', 'closed'])
assert.deepEqual(states(phone, entries), ['pending', 'active', 'active', 'active', 'closed'])
assert(states(mac, entries, closed.equals(grant(mac))).every(state => state === 'closed'))
assert.throws(() => states(mac, [entries[1], entries[3], entries[2]]), /reappeared/)
assert(!lookup(entries[1], Buffer.concat([mac.subarray(0, -48), phone.subarray(-48)])))
assert(!lookup({ ...entries[1], nonce: entries[2].nonce }, mac))
console.log('Verified five signed registries, all forty displayed slots, both private grant histories and removal without a private notice.')

// Verify the separate upload example as a relay. No private certificate or
// plaintext descriptor is needed. Ready itself needs the authenticated session.
const routeKey = decode(sample('route-key'), 1952)
for (const other of [publicKey, macKey, phone.subarray(51, -48)]) assert(!routeKey.equals(other))
const challenge = decode(sample('challenge'), 82)
const request = decode(sample('request'), 3439)
const ready = decode(sample('ready'), 82)
const blob = decode(sample('blob'), 29)
assert.equal(count('challenge-size'), challenge.length)
assert.equal(count('request-size'), request.length)
assert.equal(count('ready-size'), ready.length)
assert.equal(count('document-header'), record.length)
assert.equal(count('preflight-size'), request.length + record.length)
assert.equal(count('attached-size'), record.length + message.length)
assert.deepEqual(challenge.subarray(0, 66), Buffer.concat([Buffer.of(2, 3), Buffer.alloc(32, 92), Buffer.alloc(32, 93)]))
assert.equal(challenge.readBigUInt64BE(66), 1_800_000_120n)
assert.equal(challenge.readBigUInt64BE(74), 4096n)
const transfer = authenticate(request, 'delivery', key65(routeKey))
assert.equal(transfer.length, 130)
assert.deepEqual(transfer.subarray(0, 74), challenge.subarray(0, 74))
assert.equal(transfer.readBigUInt64BE(74), BigInt(blob.length))
assert(transfer.readBigUInt64BE(74) <= challenge.readBigUInt64BE(74))
assert.equal(blob.length, message.length + 16)
assert.deepEqual(transfer.subarray(82), digest(blob))
assert.deepEqual(ready, Buffer.concat([Buffer.of(2, 1), challenge.subarray(34, 66), digest(domain('ready'), transfer)]))
// A valid signature from the author cannot stand in for the route key.
assert(!verify(null, Buffer.concat([domain('delivery'), transfer]), ownerKey, request.subarray(130)))
const changedLength = Buffer.from(transfer)
changedLength[81] ^= 1
assert(!verify(null, Buffer.concat([domain('delivery'), changedLength]), key65(routeKey), request.subarray(130)))
console.log('Verified S3 sizes, the D2 ticket, uploader signature, ciphertext commitment and Ready.')

const recipients = count('seats') - 1
const common = count('common')
const slot = count('welcome') - common
assert.equal(recipients, 255)
assert.equal(slot, 1297)
assert.equal(count('with-commit'), count('stored') + count('commit'))
assert.equal(count('stored'), common + recipients * slot)
assert.equal(count('sent'), count('welcome') * recipients)
const outbox = 256 * 1024 * 1024
assert(count('with-commit') < outbox && count('sent') > outbox)
console.log('Verified the pinned draft, MLS suite, Gist boundary and Welcome storage and traffic totals.')

// Recompute the joint replacement binding independently of the Rust reader.
// This is a public offer with a synthetic point. The binding by itself cannot
// prove consent, a valid MLS signature, prior membership or installation.
const endpoint = 2 * identity.length
const policySize = 36 + 2 * identity.length
const throughRoster = 2 + 32 + 2 + policySize + 56 + 1 + 3 * endpoint + 2 + 3 * endpoint
assert.equal(count('one-offer'), throughRoster + 2 + endpoint)
assert.equal(count('pair-offer'), throughRoster + 2 + 2 * endpoint)
assert.equal(count('binding'), 2 + 32 + identity.length)
const offer = decode(sample('offer'), count('pair-offer'))
const binding = decode(sample('offer-binding'), count('binding'))
const bind = bytes => Buffer.concat([bytes.subarray(0, 34), digest(domain('invite'), bytes)])
assert.deepEqual(bind(offer), binding)
let cursor = 0
function take(n) {
  assert(cursor + n <= offer.length)
  const value = offer.subarray(cursor, cursor + n)
  cursor += n
  return value
}
assert.deepEqual(take(2), Buffer.of(2, 5)) // C2, Repair
assert.deepEqual(take(32), Buffer.alloc(32, 96))
assert.equal(take(2).readUInt16BE(), policySize)
assert.deepEqual(take(3), Buffer.of(2, 3, 0)) // Direct at formation
take(32)
assert.equal(take(1)[0], 2)
const admins = [take(48), take(48)]
assert(Buffer.compare(...admins) < 0)
assert.equal(take(8).readBigUInt64BE(), 7n)
take(48)
assert.equal(take(1)[0], 1) // Expanded to group
const sponsor = take(endpoint)
assert.deepEqual(sponsor, Buffer.concat([identity, grant(phone)]))
assert.deepEqual(take(endpoint), sponsor)
const target = take(endpoint)
assert.deepEqual([identity, target.subarray(0, 48)].sort(Buffer.compare), admins)
assert.equal(take(2).readUInt16BE(), 3)
const roster = [take(endpoint), take(endpoint), take(endpoint)]
assert(Buffer.compare(roster[0], roster[1]) < 0 && Buffer.compare(roster[1], roster[2]) < 0)
assert.equal(cursor, throughRoster)
assert.equal(take(2).readUInt16BE(), 2)
const replacements = [take(endpoint), take(endpoint)]
assert.equal(cursor, offer.length)
assert.deepEqual(replacements, roster.filter(e => !e.equals(sponsor)))
assert(replacements.some(e => e.equals(target)))

// Isolate the effect of changing the set. Leave the whole prefix fixed
// for this check only. A new real operation would also need a new nonce.
const justBob = Buffer.concat([offer.subarray(0, throughRoster), Buffer.of(0, 1), target])
assert.equal(justBob.length, count('one-offer'))
assert.notDeepEqual(bind(justBob), binding)
console.log('Verified the three-device offer, complete replacement set and 82-byte KeyPackage binding.')

// Rebuild the public synchronization examples from the same policy, sponsor
// and synthetic epoch as the offer. This exchange has its own nonce. Comparing
// points here only checks the encoding of the request and response.
const policy = offer.subarray(36, 36 + policySize)
const group = digest(domain('mls-group'), policy)
const point = offer.subarray(36 + policySize, 36 + policySize + 56)
assert.deepEqual(point.subarray(8), Buffer.alloc(48, 87))
const probe = decode(sample('probe'), count('probe-bytes'))
const probeMessageID = Buffer.alloc(32, 38)
const exchange = Buffer.alloc(32, 37)
const prefix = Buffer.concat([Buffer.of(2, 7), probeMessageID])
const header = Buffer.concat([group, sponsor, exchange, Buffer.of(1), Buffer.of(0, 0, 0, 56), Buffer.alloc(4)])
assert.equal(prefix.length, 34)
assert.equal(header.length, 185)
assert.deepEqual(probe, Buffer.concat([prefix, header, point]))

// One unknown expulsion. Even an empty path requests its proof. Trimming
// the point list must preserve both the reference and the confirmation tag.
const one = Buffer.of(0, 1)
const reference = Buffer.alloc(48, 98)
const tag = Buffer.alloc(48, 99)
const inventory = Buffer.concat([one, reference, tag])
const short = decode(sample('heads'), count('short-heads'))
assert.deepEqual(short, Buffer.concat([one, point, inventory]))
assert.equal(count('full-heads'), one.length + 1025 * point.length + inventory.length)
assert.equal(count('near-heads'), one.length + 2 * point.length + inventory.length)
assert.equal(count('comparisons'), 1025 * 2 * 3)
const fetchPayload = decode(sample('fetch'), count('fetch-size'))
assert.deepEqual(fetchPayload, Buffer.concat([point, point, one, reference]))

// The package is a measurement from the two provider runs. The application
// prefix and nonce must leave space for even the largest permitted package.
const overhead = prefix.length + exchange.length
assert.equal(count('package'), 12_226)
assert.equal(count('acceptance'), overhead + count('package'))
assert.equal(count('max-acceptance'), overhead + 65_536)
assert(count('max-acceptance') <= 128 * 1024)
console.log('Verified the Probe frame, equal-point Heads, proof request and Acceptance sizes.')
