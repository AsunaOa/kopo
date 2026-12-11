// Security check for the plugin runtime, run in a real Electron:
//   npm run test:security
// It loads test plugins through the real plugin host and checks that they
// get no Node, no network, nothing outside their folder, and no call that
// needs a permission they do not hold. Then it loads and unloads a plugin.

import { app, BrowserWindow } from 'electron'
import { mkdtempSync } from 'node:fs'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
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

  const pluginsDir = join(base, 'plugins')
  const outside = join(base, 'secret.txt')
  await writeFile(outside, `${secretMarker}OUTSIDE`)
  await writeFile(join(pluginsDir, '..', 'plugins-secret.txt'), `${secretMarker}NEXT-TO-PLUGINS`)
  for (const fixture of fixtures(port, pathToFileURL(outside).href)) {
    const dir = join(pluginsDir, fixture.folder)
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, 'kopo-plugin.json'), JSON.stringify(fixture.manifest))
    for (const [name, content] of Object.entries(fixture.files)) {
      await writeFile(join(dir, name), content)
    }
  }
  const statePath = join(base, 'plugin-state.json')
  await writeFile(statePath, JSON.stringify(pluginState))

  const host = createPluginHost({
    sources: [{ dir: pluginsDir, builtIn: false }],
    statePath,
    preload: join(__dirname, '../preload/plugin.js'),
    devTools: false,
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
        'actions,clipboard,events,net,notifications,secrets,settings,storage,timers,ui',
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
    granted?.notifications?.startsWith('error: [unavailable]') === true,
    granted?.notifications,
  )
  check(
    'calls that need no permission pass the broker',
    granted?.storage?.startsWith('error: [unavailable]') === true,
    granted?.storage,
  )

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
  check('the main runtimes still run', host.isRunning(probeId) && host.isRunning(grantedId))

  host.stop()
  check('stopping the host closes every runtime', BrowserWindow.getAllWindows().length === 0)
  server.close()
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
  const summary = failures === 0 ? 'All security checks passed.' : `${failures} check(s) failed.`
  // app.exit does not wait for stdout, so wait for the last line first.
  await new Promise<void>((resolve) => process.stdout.write(`\n${summary}\n`, () => resolve()))
  app.exit(failures === 0 ? 0 : 1)
})
