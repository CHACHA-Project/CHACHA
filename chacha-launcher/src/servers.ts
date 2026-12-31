import { icons } from './controls'
import { t } from './i18n'
import { esc } from './ui'

/** One public AmericasM server, checked and shortened by servers.rs. */
export interface Server {
  id: string
  name: string
  about: string
  tags: string[]
  players: number
  places: number
  whitelist: boolean
}

export interface ServersView {
  /** Undefined until the first list arrives. */
  list?: Server[]
  loading: boolean
  error: string
  query: string
  installed: boolean
}

/** Servers with every typed word in the name, the tags or the description. */
export function findServers(list: Server[], query: string): Server[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return list.filter(server => {
    const text = [server.name, ...server.tags, server.about].join(' ').toLowerCase()
    return words.every(word => text.includes(word))
  })
}

function serverRow(server: Server, installed: boolean): string {
  const full = server.places > 0 && server.players >= server.places
  const tags = [
    full ? `<span class="runtime-tag">${esc(t('Server full'))}</span>` : '',
    server.whitelist
      ? `<span class="runtime-tag" title="${esc(t('Only players approved by the server can join.'))}">${esc(t('Whitelist'))}</span>` : '',
    ...server.tags.map(tag => `<span class="server-tag"><bdi>${esc(tag)}</bdi></span>`),
  ].join('')
  const join = t('Join')
  return `<article class="runtime-row server-row">
    <p class="server-players${server.players ? ' is-live' : ''}" title="${esc(t('Players'))}"><strong>${server.players}</strong><span>/ ${server.places || '?'}</span></p>
    <div class="runtime-info">
      <h3 class="runtime-title"><bdi>${esc(server.name)}</bdi></h3>
      ${server.about ? `<p class="runtime-detail server-about" title="${esc(server.about)}"><bdi>${esc(server.about)}</bdi></p>` : ''}
      ${tags ? `<div class="server-tags">${tags}</div>` : ''}
    </div>
    <div class="runtime-actions">
      <button type="button" class="btn sm" id="join-${esc(server.id)}" data-action="servers-join" data-server="${esc(server.id)}"
        aria-label="${esc(join + ' · ' + server.name)}"${installed ? '' : ` disabled title="${esc(t('AmericasM is not installed.'))}"`}>${esc(join)}</button>
    </div>
  </article>`
}

/** The rows, or the reason there are none. Redrawn alone while typing in the search field. */
export function serverRows(view: ServersView): string {
  const note = (text: string) => `<p class="server-empty" role="status">${esc(text)}</p>`
  if (!view.list) {
    return view.loading ? note(t('Loading servers…')) : `<div class="callout server-error"><p role="alert">${esc(t(view.error))}</p>
      <button type="button" class="btn sm" data-action="servers-refresh">${esc(t('Try again'))}</button></div>`
  }
  if (!view.list.length) return note(t('No public servers are online.'))
  const found = findServers(view.list, view.query)
  return found.length ? found.map(server => serverRow(server, view.installed)).join('') : note(t('No server matches your search.'))
}

export function renderServers(view: ServersView): string {
  const { list = [], loading } = view
  const players = list.reduce((sum, server) => sum + server.players, 0)
  return `<div class="servers-page">
    <div class="page-head">
      <p>${view.list ? esc(t('{0} servers · {1} players online', list.length, players)) : ''}</p>
      <div class="server-tools">
        <label class="search-wrap">
          <span class="search-icon">${icons.search}</span>
          <input class="input" type="search" id="server-search" value="${esc(view.query)}" maxlength="60"
            placeholder="${esc(t('Search servers'))}" aria-label="${esc(t('Search servers'))}" autocomplete="off" spellcheck="false">
        </label>
        <button type="button" class="btn" id="servers-refresh" data-action="servers-refresh"${loading ? ' aria-disabled="true"' : ''}>${icons.refresh}${esc(t('Refresh'))}</button>
      </div>
    </div>
    <div class="page-cols">
      <div class="page-main">
        ${view.list && view.error ? `<p class="callout server-error" role="alert">${esc(t(view.error))}</p>` : ''}
        <div id="server-list" aria-busy="${loading}">${serverRows(view)}</div>
      </div>
      <aside class="side-card">
        <h2>AmericasM</h2>
        <p>${esc(t('These servers belong to AmericasM, a separate multiplayer program. Join opens it, and it starts the game itself. The settings of this launcher do not apply there.'))}</p>
        ${view.installed ? '' : `<p class="server-missing">${esc(t('AmericasM is not installed.'))}</p>
        <button type="button" class="btn" id="servers-site" data-action="servers-site" title="${esc(t('Opens americasm.tech in your browser.'))}">${esc(t('Get AmericasM'))}</button>`}
      </aside>
    </div>
  </div>`
}
