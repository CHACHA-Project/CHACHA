import { setNotice } from '../feedback'
import { t } from '../i18n'
import { el } from '../render'
import { renderServers, serverRows, type Server, type ServersView } from '../servers'
import { state } from '../state'
import { type Page, views } from '../views'
import { invoke } from '@tauri-apps/api/core'
import './servers.css'

// Opening the page again within a minute reuses the list.
const FRESH_MS = 60_000

const serversView: ServersView = { loading: false, error: '', query: '', installed: true }
let serversAt = -Infinity

function redrawServers(): void {
  if (state.tab === 'Servers') views.renderPane()
}

/** AmericasM may have been installed while the launcher was in the background. */
async function checkAmericasM(): Promise<void> {
  const installed = await invoke<boolean>('americasm_installed')
  if (installed === serversView.installed) return
  serversView.installed = installed
  redrawServers()
}

/** The list is requested when the page opens or on Refresh, never at startup. */
async function refreshServers(force = false): Promise<void> {
  if (serversView.loading) return
  const installed = checkAmericasM().catch(error => setNotice(error, true))
  if (force || performance.now() - serversAt >= FRESH_MS) {
    serversView.loading = true
    redrawServers()
    try {
      serversView.list = await invoke<Server[]>('list_servers')
      serversView.error = ''
      serversAt = performance.now()
    } catch (error) {
      serversView.error = String(error)
      serversAt = -Infinity
    } finally {
      serversView.loading = false
      redrawServers()
    }
  }
  await installed
}

function searchServers(query: string): void {
  serversView.query = query
  const rows = el('server-list')
  if (rows) rows.innerHTML = serverRows(serversView)
}

async function runServerAction(name: string, triggerBtn?: HTMLButtonElement): Promise<void> {
  try {
    if (name === 'servers-refresh') await refreshServers(true)
    else if (name === 'servers-site') await invoke('open_link', { name: 'americasm' })
    else {
      const server = serversView.list?.find(item => item.id === triggerBtn?.dataset.server)
      if (!server) return
      await invoke('join_server', { id: server.id })
      setNotice(t('Opening {0} in AmericasM…', server.name))
    }
  } catch (error) {
    setNotice(error, true)
  }
}

const serversPage: Page = {
  render: () => renderServers(serversView), restoreFocus: true,
}

export { checkAmericasM, refreshServers, runServerAction, searchServers, serversPage }
