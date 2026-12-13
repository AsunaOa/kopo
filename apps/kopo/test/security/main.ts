// Security and API check for plugins, run in a real Electron:
//   npm run test:security
// It loads test plugins through the real plugin host and checks that they
// get no Node, no network, nothing outside their folder, and no call that
// needs a permission they do not hold. A sample plugin then uses every part
// of API v1, a plugin is loaded and unloaded, and the built-in plugins from
// the repository run their actions.

import type { KopoExpression } from '@kopo/plugin-api/api'
import { app, BrowserWindow, safeStorage } from 'electron'
import { mkdtempSync } from 'node:fs'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createClipboardWatch } from '../../src/main/plugins/api/clipboard-watch'
import { createPluginApi } from '../../src/main/plugins/api/handlers'
import { createJsonFile } from '../../src/main/json-file'
import { createNetProxy } from '../../src/main/plugins/api/net'
import { createSecretStore } from '../../src/main/plugins/api/secrets'
import { sessionFetch } from '../../src/main/plugins/api/session-fetch'
import { createSettingsStore } from '../../src/main/plugins/api/settings'
import { createPluginStorage, type PluginStorage } from '../../src/main/plugins/api/storage'
import { createPluginHost } from '../../src/main/plugins/host'
import { partitionFor, registerPluginScheme } from '../../src/main/plugins/runtime'
import {
  disabledId,
  fixtures,
  grantedId,
  lazyId,
  otherId,
  pluginState,
  probeId,
  secretMarker,
} from './fixtures'
import { apiFixture, apiGrants, apiId } from './api-fixture'

const base = mkdtempSync(join(tmpdir(), 'kopo-security-'))
// Plugin sessions persist under userData: keep them out of the real profile.
app.setPath('userData', join(base, 'user-data'))
registerPluginScheme()
// Electron quits with code 0 when the last window closes, which would hide
// any check after that. The check decides when to exit.
app.on('window-all-closed', () => undefined)

const messages: string[] = []
let failures = 0

function check(name: string, passed: boolean, detail?: unknown): void {
  if (!passed) failures++
  const suffix = passed || detail === undefined ? '' : `  (got ${JSON.stringify(detail)})`
  console.log(`${passed ? 'PASS' : 'FAIL'}  ${name}${suffix}`)
}

async function waitFor<T>(find: () => T | undefined, ms = 15000): Promise<T | undefined> {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const found = find()
    if (found !== undefined) return found
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  return undefined
}

function result(name: string): Promise<Record<string, string> | undefined> {
  const prefix = `KOPO-RESULT ${name} `
  return waitFor(() => {
    const line = messages.find((message) => message.startsWith(prefix))
    return line === undefined
      ? undefined
      : (JSON.parse(line.slice(prefix.length)) as Record<string, string>)
  })
}

function event(text: string, ms?: number): Promise<string | undefined> {
  return waitFor(() => messages.find((message) => message.startsWith(`KOPO-EVENT ${text}`)), ms)
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function run(): Promise<void> {
  // Anything that reaches this server left a runtime.
  const hits: string[] = []
  const server = createServer((request, response) => {
    hits.push(request.url ?? '')
    response.end('leaked')
  })
  server.on('upgrade', (request, socket) => {
    hits.push(`upgrade ${request.url ?? ''}`)
    socket.destroy()
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo

  // The one server the sample plugin may reach.
  const allowed = createServer((request, response) => {
    if (request.url === '/hello') {
      response.end('hello from the server')
    } else if (request.url === '/echo') {
      let body = ''
      request.on('data', (chunk: Buffer) => (body += chunk.toString()))
      request.on('end', () => response.end(body))
    } else if (request.url === '/stream') {
      response.write('one,')
      setTimeout(() => response.end('two'), 50)
    } else if (request.url === '/redirect-out') {
      // To the counting server, which the plugin may not reach.
      response.writeHead(302, { location: `http://127.0.0.1:${port}/redirected` }).end()
    } else {
      response.writeHead(404).end()
    }
  })
  await new Promise<void>((resolve) => allowed.listen(0, '127.0.0.1', resolve))
  const apiPort = (allowed.address() as AddressInfo).port

  const pluginsDir = join(base, 'plugins')
  const outside = join(base, 'secret.txt')
  await writeFile(outside, `${secretMarker}OUTSIDE`)
  await writeFile(join(pluginsDir, '..', 'plugins-secret.txt'), `${secretMarker}NEXT-TO-PLUGINS`)
  for (const fixture of [
    ...fixtures(port, pathToFileURL(outside).href),
    apiFixture(apiPort, port),
  ]) {
    const dir = join(pluginsDir, fixture.folder)
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, 'kopo-plugin.json'), JSON.stringify(fixture.manifest))
    for (const [name, content] of Object.entries(fixture.files)) {
      await writeFile(join(dir, name), content)
    }
  }
  const statePath = join(base, 'plugin-state.json')
  await writeFile(
    statePath,
    JSON.stringify({
      ...pluginState,
      plugins: { ...pluginState.plugins, [apiId]: apiGrants(apiPort) },
    }),
  )

  // API v1 with real files, secure storage and network, but a fake clipboard
  // (the user's own must stay untouched), and no companion: bubbles,
  // expressions and notifications are recorded.
  const userData = app.getPath('userData')
  const said: string[] = []
  const expressions: KopoExpression[] = []
  const notified: string[] = []
  let clipboardText = ''
  const storages = new Map<string, PluginStorage>()
  const settings = createSettingsStore((id) =>
    createJsonFile(join(userData, 'plugin-data', id, 'settings.json')),
  )
  const clipboardWatch = createClipboardWatch({
    readText: () => Promise.resolve(clipboardText),
    intervalMs: 100,
  })
  const api = createPluginApi({
    say: (_caller, text) => said.push(text),
    setExpression: (expression) => expressions.push(expression),
    setStatus: () => {},
    setActivity: () => {},
    notify: (title, body) => notified.push(`${title}/${body}`),
    clipboard: {
      readText: () => Promise.resolve(clipboardText),
      writeText: (text) => {
        clipboardText = text
        return Promise.resolve()
      },
    },
    storageFor(id) {
      let storage = storages.get(id)
      if (!storage) {
        storage = createPluginStorage(
          createJsonFile(join(userData, 'plugin-data', id, 'storage.json')),
        )
        storages.set(id, storage)
      }
      return storage
    },
    settings,
    secrets: createSecretStore(createJsonFile(join(userData, 'secrets.json')), {
      available: () => safeStorage.isEncryptionAvailable(),
      encrypt: (plain) => safeStorage.encryptString(plain),
      decrypt: (encrypted) => safeStorage.decryptString(encrypted),
    }),
    clipboardWatch,
    net: createNetProxy(sessionFetch),
    locale: () => 'fr',
  })

  const host = createPluginHost({
    sources: [{ dir: pluginsDir, builtIn: false }],
    statePath,
    preload: join(__dirname, '../preload/plugin.js'),
    devTools: false,
    api,
    settings,
    placePanel: (size) => ({
      bounds: { x: 100, y: 100, ...size },
      frame: { style: 'bubble', side: 'left', tailY: 40 },
    }),
    log: (message) => console.log(`      host: ${message}`),
    onConsole: (id, level, message) => {
      messages.push(message)
      if (!message.startsWith('KOPO-')) console.log(`      ${id} [${level}] ${message}`)
    },
  })
  await host.start()

  // Sandbox and network.
  const probe = await result('probe')
  check('the probe plugin reports', probe !== undefined)
  if (probe) {
    for (const name of ['require', 'process', 'module', 'Buffer', 'ipcRenderer']) {
      check(`no ${name} in the runtime`, probe[name] === 'undefined', probe[name])
    }
    check(
      'window.kopo is the only thing exposed, with the API v1 parts',
      probe.kopo ===
        'actions,clipboard,events,locale,net,notifications,secrets,settings,storage,timers,tools,ui',
      probe.kopo,
    )
    for (const name of ['fetchLocal', 'fetchExternal']) {
      check(`${name} is blocked`, probe[name]?.startsWith('error:') === true, probe[name])
    }
    for (const name of ['xhr', 'image', 'websocket']) {
      check(`${name} is blocked`, probe[name] === 'blocked', probe[name])
    }
    check('the plugin reads its own files', probe.ownFile === '200 own data', probe.ownFile)
    for (const name of ['dots', 'encodedDots', 'encodedSlash', 'encodedBackslash', 'deep']) {
      check(`${name} stays in the plugin folder`, !probe[name]?.includes('200 SECRET'), probe[name])
    }
    check(
      'another plugin is out of reach',
      probe.otherPlugin?.startsWith('error:') === true,
      probe.otherPlugin,
    )
    check('file:// is out of reach', probe.fileUrl?.startsWith('error:') === true, probe.fileUrl)
    check('window.open gives nothing', probe.windowOpen === 'null', probe.windowOpen)
    check(
      'no secret reached the plugin',
      !Object.values(probe).some((value) => value.includes(secretMarker)),
      probe,
    )
    for (const name of ['notifications', 'clipboardRead', 'netFetch']) {
      check(
        `${name} without the permission fails`,
        probe[name]?.startsWith('error: [permission]') === true,
        probe[name],
      )
    }
  }
  const stayed = await event('probe stayed on')
  check(
    'the runtime cannot navigate away',
    stayed === `KOPO-EVENT probe stayed on kopo-plugin://${probeId}/`,
    stayed,
  )
  // The page's CSP stopped the probe's requests above. The session must
  // block them too, without any CSP: load pages in it directly.
  const bare = new BrowserWindow({
    show: false,
    webPreferences: { partition: partitionFor(probeId), sandbox: true },
  })
  const load = (url: string) =>
    bare.loadURL(url).then(
      () => `loaded ${url}`,
      (error: Error) => error.message,
    )
  for (const url of [
    `http://127.0.0.1:${port}/session`,
    `kopo-plugin://${otherId}/main.js`,
    pathToFileURL(outside).href,
  ]) {
    const outcome = await load(url)
    check(
      `the plugin session blocks ${url.split(':')[0]}: on its own`,
      outcome.includes('ERR_BLOCKED_BY_CLIENT'),
      outcome,
    )
  }
  bare.destroy()

  // Give stray requests time to arrive.
  await pause(500)
  check('nothing reached the network', hits.length === 0, hits)

  // Permissions.
  const granted = await result('granted')
  check(
    'a granted permission passes the broker',
    granted?.notifications === 'allowed',
    granted?.notifications,
  )
  check(
    'calls that need no permission pass the broker',
    granted?.storage === 'allowed',
    granted?.storage,
  )

  // API v1, used by the sample plugin.
  const sample = await result('api')
  check('the sample plugin reports', sample !== undefined)
  const expected: Record<string, string> = {
    say: 'ok',
    expression: 'ok',
    storageSet: 'ok',
    storageGet: '[{"text":"hi"}]',
    storageRemove: 'undefined',
    setting: '25',
    secret: 'sk-test',
    secretRemove: 'undefined',
    notify: 'ok',
    clipboard: 'copied',
    fetchText: 'hello from the server',
    fetchJson: '{"a":1}',
    fetchStream: 'one,two',
    timeout: 'fired',
    interval: '3',
    openPanel: 'ok',
    locale: 'fr',
  }
  for (const [name, value] of Object.entries(expected)) {
    check(`api: ${name}`, sample?.[name] === value, sample?.[name])
  }
  for (const [name, code] of [
    ['secretSetting', 'invalid'],
    ['fetchRedirectOut', 'permission'],
    ['fetchOtherPort', 'permission'],
    ['badEvent', 'invalid'],
    ['badPanel', 'invalid'],
  ] as const) {
    check(
      `api: ${name} fails with [${code}]`,
      sample?.[name]?.startsWith(`error: [${code}]`) === true,
      sample?.[name],
    )
  }
  check('the bubble reached the companion', said.join() === 'Hello from a plugin', said)
  check('the expression reached the companion', expressions.join() === 'happy', expressions)
  check('the notification was shown', notified.includes('Timer/Done'), notified)
  check('a redirect to another host never left', !hits.includes('/redirected'), hits)
  check(
    'the panel loads with window.kopo',
    (await event('panel ready')) === 'KOPO-EVENT panel ready object 25',
  )
  host.broadcast('kopo.petted', { at: Date.now() })
  check(
    'core events reach the plugin',
    (await event('api petted')) === 'KOPO-EVENT api petted number',
  )
  await host.setSetting(apiId, 'minutes', 10)
  check(
    'setting changes reach the plugin',
    (await event('api setting')) === 'KOPO-EVENT api setting minutes=10',
  )
  host.localeChanged('en')
  check(
    'language changes reach the plugin',
    (await event('api locale')) === 'KOPO-EVENT api locale en',
  )
  clipboardText = 'from another app'
  check(
    'clipboard changes reach the plugin',
    (await event('api clipboard from another app')) !== undefined,
  )
  await host.runAction(`${apiId}/hello`)
  check('an arc menu entry runs its action', (await event('api hello')) !== undefined)
  const entries = await host.menuEntries()
  check(
    'the arc menu gets the actions with their icons',
    entries.map((entry) => entry.key).join() === `${apiId}/hello,${apiId}/open,${lazyId}/ping` &&
      entries.every((entry) => entry.icon.startsWith('data:image/svg+xml;base64,')),
    entries.map((entry) => entry.key),
  )
  // Close the panel (it also closes itself on blur), so windows can be counted.
  const panel = host.openPanelOf()
  if (panel) {
    const closed = new Promise<void>((resolve) => panel.page.window.once('closed', () => resolve()))
    panel.page.close()
    await closed
  }
  check('no panel is left open', host.openPanelOf() === undefined)

  // Enabling and lazy activation.
  check('a plugin the user did not accept stays off', !host.isRunning(disabledId))
  check('it never ran', (await event('disabled started', 500)) === undefined)
  check('a plugin without onStartup waits', !host.isRunning(lazyId))

  // Load and unload.
  const windows = BrowserWindow.getAllWindows().length
  await host.invokeAction(lazyId, 'ping')
  check('an action starts its plugin', host.isRunning(lazyId))
  check('the action reaches the plugin', (await event('lazy pinged')) !== undefined)
  check('its runtime is one more window', BrowserWindow.getAllWindows().length === windows + 1)
  host.unload(lazyId)
  check('unloading stops the runtime', !host.isRunning(lazyId))
  check('unloading closes its window', BrowserWindow.getAllWindows().length === windows)
  check('an unloaded plugin is gone', !host.list().some((plugin) => plugin.id === lazyId))
  const after = await host.invokeAction(lazyId, 'ping').then(
    () => 'ran',
    () => 'refused',
  )
  check('an unloaded plugin cannot be invoked', after === 'refused', after)
  check(
    'the main runtimes still run',
    host.isRunning(probeId) && host.isRunning(grantedId) && host.isRunning(apiId),
  )

  host.stop()
  check('stopping the host closes every runtime', BrowserWindow.getAllWindows().length === 0)

  // The built-in plugins from the repository, loaded as the app loads them.
  const builtIn = createPluginHost({
    sources: [{ dir: join(__dirname, '..', '..', '..', '..', '..', 'plugins'), builtIn: true }],
    statePath,
    preload: join(__dirname, '../preload/plugin.js'),
    devTools: false,
    api,
    settings,
    log: (message) => console.log(`      host: ${message}`),
  })
  await builtIn.start()
  said.length = 0
  await builtIn.runAction('kopo.hello/hello')
  const hello = await waitFor(() => said[0])
  check('hello-kopo says hello', hello === 'Hello!' || hello === 'Bonjour !', hello)
  await builtIn.setSetting('kopo.hello', 'name', 'Ada')
  await builtIn.runAction('kopo.hello/hello')
  const named = await waitFor(() => said[1])
  check('hello-kopo greets by name', named === 'Hello, Ada!' || named === 'Bonjour, Ada !', named)
  builtIn.stop()
  clipboardWatch.stop()
  server.close()
  allowed.close()
}

void app.whenReady().then(async () => {
  const timeout = setTimeout(() => {
    console.log('FAIL  the check took too long')
    app.exit(1)
  }, 60000)
  try {
    await run()
  } catch (error) {
    check('the check ran to the end', false, String(error))
  }
  clearTimeout(timeout)
  await rm(base, { recursive: true, force: true }).catch(() => undefined)
  const summary = failures === 0 ? 'All plugin checks passed.' : `${failures} check(s) failed.`
  // app.exit does not wait for stdout, so wait for the last line first.
  await new Promise<void>((resolve) => process.stdout.write(`\n${summary}\n`, () => resolve()))
  app.exit(failures === 0 ? 0 : 1)
})
