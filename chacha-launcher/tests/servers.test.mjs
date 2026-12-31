import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import { LAUNCHER_LANGUAGES, setLanguage, t } from '../src/i18n.ts'
import { launcherScript, modules } from './launcher-source.mjs'

registerHooks({
  resolve(specifier, context, next) {
    return next(/^(\.\/locales\/|\.\/(controls|ui|i18n)$)/.test(specifier) ? specifier + '.ts' : specifier, context)
  },
})
const { findServers, renderServers } = await import('../src/servers.ts')

const id = digit => 'cta:' + digit.repeat(32)
const list = () => [
  { id: id('a'), name: 'Drift <b>Club</b>', about: 'Races & "meets"', tags: ['cars', 'english'], players: 48, places: 48, whitelist: false },
  { id: id('b'), name: 'Roleplay', about: '', tags: ['deutsch'], players: 0, places: 64, whitelist: true },
]
const view = (over = {}) => ({ list: list(), loading: false, error: '', query: '', installed: true, ...over })
const joins = html => html.match(/<button[^>]*data-action="servers-join"[^>]*>/g) ?? []

test('servers show players and marks, and their texts stay plain text', () => {
  const html = renderServers(view())
  assert.match(html, /2 servers · 48 players online/)
  assert.match(html, /Drift &lt;b&gt;Club&lt;\/b&gt;/)
  assert.doesNotMatch(html, /<b>|"meets"/)
  const [first, second] = html.split('<article').slice(1)
  assert.match(first, /Server full/)
  assert.doesNotMatch(first, /Whitelist/)
  assert.match(second, /Whitelist/)
  assert.deepEqual(joins(html).map(button => /data-server="([^"]+)"/.exec(button)[1]), [id('a'), id('b')])
  assert.ok(joins(html).every(button => !button.includes('disabled')))
  assert.doesNotMatch(html, /servers-site/)
})

test('without AmericasM nothing can be joined and the page links to its site', () => {
  const html = renderServers(view({ installed: false }))
  assert.ok(joins(html).every(button => button.includes('disabled')))
  assert.match(html, /AmericasM is not installed\./)
  assert.match(html, /data-action="servers-site"/)
})

test('search needs every word in the name, tags or description', () => {
  const names = query => findServers(list(), query).map(server => server.id[4])
  assert.deepEqual(names('  '), ['a', 'b'])
  assert.deepEqual(names('ENGLISH races'), ['a'])
  assert.deepEqual(names('deutsch'), ['b'])
  assert.deepEqual(names('english deutsch'), [])
  const html = renderServers(view({ query: '"x' }))
  assert.match(html, /value="&quot;x"/)
  assert.match(html, /No server matches your search\./)
})

test('loading, failed and empty lists are told apart, and a failed refresh keeps the old list', () => {
  const error = 'Could not reach americasm.tech. Check your connection and try again.'
  assert.match(renderServers(view({ list: undefined, loading: true })), /Loading servers…/)
  const failed = renderServers(view({ list: undefined, error }))
  assert.match(failed, /role="alert">Could not reach americasm\.tech/)
  assert.match(failed, /Try again/)
  assert.match(renderServers(view({ list: [] })), /No public servers are online\./)
  assert.equal(joins(renderServers(view({ error }))).length, 2)
})

function page() {
  const calls = []
  const clock = { now: 0 }
  const replies = { list_servers: async () => list(), americasm_installed: async () => true, open_link: async () => {}, join_server: async () => {} }
  const file = modules.find(module => module.fileName === 'pages/servers.ts')
  const body = file.statements.filter(node => !ts.isImportDeclaration(node) && !ts.isExportDeclaration(node))
  const s = {
    calls, clock, replies, tab: 'Servers', notices: [], t, performance: { now: () => clock.now },
    invoke: (name, args) => { calls.push(args ? [name, { ...args }] : name); return replies[name]() },
    setNotice: (text, error = false) => s.notices.push([String(text), error]),
    renderPane() {}, renderServers, serverRows: () => 'rows', el: () => undefined,
  }
  runInNewContext(launcherScript(body.map(node => node.getText()).join('\n') + '\nObject.assign(globalThis, { serversView })'), s)
  return s
}
const lists = s => s.calls.filter(call => call === 'list_servers').length

test('the list loads when the page opens, at most once a minute unless refreshed', async () => {
  const s = page()
  assert.equal(s.calls.length, 0)
  await Promise.all([s.refreshServers(), s.refreshServers()])
  assert.equal(lists(s), 1)
  s.clock.now = 59_000
  await s.refreshServers()
  assert.equal(lists(s), 1)
  await s.runServerAction('servers-refresh')
  assert.equal(lists(s), 2)
  s.clock.now = 120_000
  s.replies.list_servers = async () => { throw 'offline' }
  await s.refreshServers()
  assert.equal(s.serversView.error, 'offline')
  assert.equal(s.serversView.list.length, 2)
  // A failed request is tried again the next time the page opens.
  await s.refreshServers()
  assert.equal(lists(s), 4)
  // Returning to the window only looks for AmericasM on this PC.
  s.replies.americasm_installed = async () => false
  await s.checkAmericasM()
  assert.equal(s.serversView.installed, false)
  assert.equal(lists(s), 4)
})

test('Join passes on only a server from the list and reports a failure', async () => {
  const s = page()
  await s.refreshServers()
  s.calls.length = 0
  await s.runServerAction('servers-join', { dataset: { server: 'cta:other' } })
  assert.deepEqual(s.calls, [])
  await s.runServerAction('servers-join', { dataset: { server: id('b') } })
  assert.deepEqual(s.calls, [['join_server', { id: id('b') }]])
  assert.deepEqual(s.notices.pop(), ['Opening Roleplay in AmericasM…', false])
  s.replies.join_server = async () => { throw 'AmericasM is not installed.' }
  await s.runServerAction('servers-join', { dataset: { server: id('b') } })
  assert.deepEqual(s.notices.pop(), ['AmericasM is not installed.', true])
  await s.runServerAction('servers-site')
  assert.deepEqual(s.calls.pop(), ['open_link', { name: 'americasm' }])
})

test('every language has the texts of the page, native messages included', async () => {
  globalThis.document = { documentElement: {} }
  const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8')
  const source = read('src/servers.ts') + read('src/pages/servers.ts')
  const texts = [...source.matchAll(/\bt\('([^']+)'/g)].map(match => match[1])
  const native = [...read('src-tauri/src/servers.rs').matchAll(/^const [A-Z_]+: &str = "([A-Za-z][^"]+\.)";$/gm)].map(match => match[1])
  assert.equal(native.length, 3)
  const keys = new Set(['Servers', ...texts, ...native])
  for (const [code] of LAUNCHER_LANGUAGES.filter(([code]) => code !== 'auto' && code !== 'en')) {
    const catalog = (await import('../src/locales/' + code + '.ts')).default
    assert.deepEqual([...keys].filter(key => !catalog[key]?.trim()), [], code)
  }
  await setLanguage('en', null)
})
