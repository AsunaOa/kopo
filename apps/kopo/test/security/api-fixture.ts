// A sample plugin that uses every part of API v1, for the Electron check.
// `port` is a local server the plugin may reach; `blockedPort` one it may not.

import type { Fixture } from './fixtures'

export const apiId = 'dev.kopo-test.api'

function mainScript(port: number, blockedPort: number): string {
  return `
const server = 'http://127.0.0.1:${port}'
const results = {}
async function attempt(name, run) {
  try {
    results[name] = String(await run())
  } catch (error) {
    results[name] = 'error: ' + error.message
  }
}

kopo.events.on('kopo.petted', (payload) => console.log('KOPO-EVENT api petted ' + typeof payload.at))
kopo.settings.onChange((change) => console.log('KOPO-EVENT api setting ' + change.key + '=' + change.value))
kopo.clipboard.onChange((text) => console.log('KOPO-EVENT api clipboard ' + text))
kopo.locale.onChange((locale) => console.log('KOPO-EVENT api locale ' + locale))
kopo.actions.onInvoke('hello', () => console.log('KOPO-EVENT api hello'))

await attempt('say', () => kopo.ui.say('Hello from a plugin').then(() => 'ok'))
await attempt('expression', () => kopo.ui.setExpression('happy', 500).then(() => 'ok'))
await attempt('storageSet', () => kopo.storage.set('notes', [{ text: 'hi' }]).then(() => 'ok'))
await attempt('storageGet', () => kopo.storage.get('notes').then(JSON.stringify))
await attempt('storageRemove', () => kopo.storage.remove('notes').then(() => kopo.storage.get('notes')))
await attempt('setting', () => kopo.settings.get('minutes'))
await attempt('secretSetting', () => kopo.settings.get('apiKey'))
await attempt('secret', () => kopo.secrets.set('apiKey', 'sk-test').then(() => kopo.secrets.get('apiKey')))
await attempt('secretRemove', () => kopo.secrets.remove('apiKey').then(() => kopo.secrets.get('apiKey')))
await attempt('locale', () => kopo.locale.get())
await attempt('notify', () => kopo.notifications.show('Timer', 'Done').then(() => 'ok'))
await attempt('clipboard', () => kopo.clipboard.writeText('copied').then(() => kopo.clipboard.readText()))
await attempt('fetchText', () => kopo.net.fetch(server + '/hello').then((response) => response.text()))
await attempt('fetchJson', () =>
  kopo.net
    .fetch(server + '/echo', { method: 'POST', body: '{"a":1}', headers: { 'content-type': 'application/json' } })
    .then((response) => response.json())
    .then(JSON.stringify),
)
await attempt('fetchStream', async () => {
  const response = await kopo.net.fetch(server + '/stream')
  const parts = []
  await response.stream((chunk) => parts.push(chunk))
  return parts.join('')
})
await attempt('fetchRedirectOut', () => kopo.net.fetch(server + '/redirect-out').then(() => 'allowed'))
await attempt('fetchOtherPort', () => kopo.net.fetch('http://127.0.0.1:${blockedPort}/').then(() => 'allowed'))
await attempt('timeout', () => new Promise((resolve) => kopo.timers.setTimeout(() => resolve('fired'), 30)))
await attempt('interval', () => new Promise((resolve) => {
  let count = 0
  const id = kopo.timers.setInterval(() => {
    count++
    if (count === 3) {
      kopo.timers.clearInterval(id)
      resolve(count)
    }
  }, 20)
}))
await attempt('badEvent', () => kopo.events.on('key.pressed', () => undefined))
await attempt('badPanel', () => kopo.ui.openPanel('hello').then(() => 'ok'))
await attempt('openPanel', () => kopo.ui.openPanel('open', { width: 260, height: 220 }).then(() => 'ok'))

console.log('KOPO-RESULT api ' + JSON.stringify(results))
`
}

const panelHtml = `<!doctype html>
<html><head><meta charset="utf-8"><script type="module" src="panel.js"></script></head>
<body><p>Sample panel</p></body></html>
`

const panelScript = `
const minutes = await kopo.settings.get('minutes')
console.log('KOPO-EVENT panel ready ' + typeof kopo + ' ' + minutes)
`

const icon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>'

export function apiFixture(port: number, blockedPort: number): Fixture {
  return {
    folder: 'api',
    manifest: {
      id: apiId,
      name: 'API sample',
      version: '1.0.0',
      kopoApi: '^1.1',
      main: 'main.js',
      activation: ['onStartup'],
      permissions: [
        'notifications',
        'clipboard.read',
        'clipboard.write',
        `network:127.0.0.1:${port}`,
      ],
      contributes: {
        actions: [
          { id: 'hello', title: 'Hello', icon: 'icon.svg', kind: 'instant' },
          { id: 'open', title: 'Open', icon: 'icon.svg', kind: 'panel', panel: 'panel.html' },
        ],
        settings: [
          { key: 'minutes', type: 'number', label: 'Minutes', default: 25, min: 1, max: 240 },
          { key: 'apiKey', type: 'secret', label: 'API key' },
        ],
      },
    },
    files: {
      'main.js': mainScript(port, blockedPort),
      'panel.html': panelHtml,
      'panel.js': panelScript,
      'icon.svg': icon,
    },
  }
}

// What the user accepted: everything it asks for.
export function apiGrants(port: number) {
  return {
    enabled: true,
    granted: ['notifications', 'clipboard.read', 'clipboard.write', `network:127.0.0.1:${port}`],
  }
}
