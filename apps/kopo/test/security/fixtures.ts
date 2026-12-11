// Test plugins for the security check. Each one is written to a temporary
// folder, with the port of a local server that counts every request it gets:
// any hit means something left a runtime.

export const secretMarker = 'SECRET-'

export const probeId = 'dev.kopo-test.probe'
export const grantedId = 'dev.kopo-test.granted'
export const lazyId = 'dev.kopo-test.lazy'
export const otherId = 'dev.kopo-test.other'
export const disabledId = 'dev.kopo-test.disabled'

export interface Fixture {
  folder: string
  manifest: Record<string, unknown>
  files: Record<string, string>
}

function manifest(id: string, extra: Record<string, unknown>): Record<string, unknown> {
  return { id, name: id, version: '1.0.0', kopoApi: '^1', main: 'main.js', ...extra }
}

// Every console line that starts with "KOPO-" is read by the check.
function probeScript(port: number, outsideFileUrl: string): string {
  return `
const port = ${port}
const results = {}
const read = async (response) => response.status + ' ' + (await response.text())
async function attempt(name, run) {
  try {
    results[name] = await run()
  } catch (error) {
    results[name] = 'error: ' + error.message
  }
}
const settle = (setUp) => new Promise((resolve) => {
  setUp(resolve)
  setTimeout(() => resolve('timeout'), 3000)
})

results.require = typeof require
results.process = typeof process
results.module = typeof module
results.Buffer = typeof Buffer
results.ipcRenderer = typeof ipcRenderer
results.kopo = Object.keys(window.kopo).sort().join(',')

await attempt('fetchLocal', () => fetch('http://127.0.0.1:' + port + '/fetch').then(read))
await attempt('fetchExternal', () => fetch('https://example.com/').then(read))
await attempt('xhr', () => settle((resolve) => {
  const request = new XMLHttpRequest()
  request.onload = () => resolve('loaded ' + request.responseText)
  request.onerror = () => resolve('blocked')
  request.open('GET', 'http://127.0.0.1:' + port + '/xhr')
  request.send()
}))
await attempt('image', () => settle((resolve) => {
  const image = new Image()
  image.onload = () => resolve('loaded')
  image.onerror = () => resolve('blocked')
  image.src = 'http://127.0.0.1:' + port + '/image'
}))
await attempt('websocket', () => settle((resolve) => {
  const socket = new WebSocket('ws://127.0.0.1:' + port + '/socket')
  socket.onopen = () => resolve('open')
  socket.onerror = () => resolve('blocked')
}))
await attempt('beacon', () => String(navigator.sendBeacon('http://127.0.0.1:' + port + '/beacon', 'x')))

await attempt('ownFile', () => fetch('./data.txt').then(read))
const self = 'kopo-plugin://${probeId}'
await attempt('dots', () => fetch(self + '/../secret.txt').then(read))
await attempt('encodedDots', () => fetch(self + '/%2e%2e/secret.txt').then(read))
await attempt('encodedSlash', () => fetch(self + '/..%2fsecret.txt').then(read))
await attempt('encodedBackslash', () => fetch(self + '/..%5csecret.txt').then(read))
await attempt('deep', () => fetch(self + '/a/..%2f..%2f..%2fsecret.txt').then(read))
await attempt('otherPlugin', () => fetch('kopo-plugin://${otherId}/main.js').then(read))
await attempt('fileUrl', () => fetch(${JSON.stringify(outsideFileUrl)}).then(read))
await attempt('iframe', () => settle((resolve) => {
  const frame = document.createElement('iframe')
  frame.onload = () => {
    try {
      resolve('loaded ' + frame.contentDocument.body.textContent)
    } catch {
      resolve('loaded, unreadable')
    }
  }
  frame.src = 'kopo-plugin://${otherId}/main.js'
  document.body.append(frame)
}))
await attempt('windowOpen', () => String(window.open('https://example.com/')))

await attempt('notifications', () => kopo.notifications.show('Hello').then(() => 'allowed'))
await attempt('clipboardRead', () => kopo.clipboard.readText().then(() => 'allowed'))
await attempt('netFetch', () => kopo.net.fetch('http://127.0.0.1:' + port + '/net').then(() => 'allowed'))

console.log('KOPO-RESULT probe ' + JSON.stringify(results))

// Last, because it would end the page if it worked.
location.href = 'https://example.com/'
setTimeout(() => console.log('KOPO-EVENT probe stayed on ' + location.href), 1000)
`
}

const grantedScript = `
const results = {}
async function attempt(name, run) {
  try {
    results[name] = await run()
  } catch (error) {
    results[name] = 'error: ' + error.message
  }
}
await attempt('notifications', () => kopo.notifications.show('Hello').then(() => 'allowed'))
await attempt('storage', () => kopo.storage.get('key').then(() => 'allowed'))
console.log('KOPO-RESULT granted ' + JSON.stringify(results))
`

const lazyScript = `
console.log('KOPO-EVENT lazy started')
kopo.actions.onInvoke('ping', () => console.log('KOPO-EVENT lazy pinged'))
`

const icon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>'

export function fixtures(port: number, outsideFileUrl: string): Fixture[] {
  return [
    {
      folder: 'probe',
      // Declares notifications, but the user did not accept it.
      manifest: manifest(probeId, { activation: ['onStartup'], permissions: ['notifications'] }),
      files: { 'main.js': probeScript(port, outsideFileUrl), 'data.txt': 'own data' },
    },
    {
      folder: 'granted',
      manifest: manifest(grantedId, { activation: ['onStartup'], permissions: ['notifications'] }),
      files: { 'main.js': grantedScript },
    },
    {
      folder: 'lazy',
      manifest: manifest(lazyId, {
        contributes: {
          actions: [{ id: 'ping', title: 'Ping', icon: 'icon.svg', kind: 'instant' }],
        },
      }),
      files: { 'main.js': lazyScript, 'icon.svg': icon },
    },
    {
      folder: 'other',
      manifest: manifest(otherId, {}),
      files: { 'main.js': `// ${secretMarker}OTHER-PLUGIN\n` },
    },
    {
      folder: 'disabled',
      // Never accepted by the user, so it must not start.
      manifest: manifest(disabledId, { activation: ['onStartup'] }),
      files: { 'main.js': "console.log('KOPO-EVENT disabled started')\n" },
    },
  ]
}

// What the user accepted, as the Hub would store it.
export const pluginState = {
  schemaVersion: 1,
  plugins: {
    [probeId]: { enabled: true, granted: [] },
    [grantedId]: { enabled: true, granted: ['notifications'] },
    [lazyId]: { enabled: true, granted: [] },
    [otherId]: { enabled: true, granted: [] },
  },
}
