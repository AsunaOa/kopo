import { describe, expect, it } from 'vitest'
import { describeIssue, manifestIssueCodes, type ManifestIssue } from './issues'
import { parseManifest, validateManifest, type ValidateOptions } from './validate'

// The example from the docs: every feature used once.
function timer(): Record<string, unknown> {
  return {
    id: 'dev.example.timer',
    name: 'Timer',
    version: '1.0.0',
    author: 'Example',
    description: 'Start a countdown',
    kopoApi: '^1',
    main: 'main.js',
    activation: ['onAction:start', 'onStartup'],
    permissions: ['notifications', 'network:api.example.com'],
    contributes: {
      actions: [
        { id: 'start', title: 'Timer', icon: 'icon.svg', kind: 'instant' },
        { id: 'open', title: 'Timers', icon: 'icons/list.png', kind: 'panel', panel: 'panel.html' },
      ],
      settings: [
        {
          key: 'defaultMinutes',
          type: 'number',
          label: 'Default minutes',
          default: 25,
          min: 1,
          max: 240,
        },
        { key: 'sound', type: 'boolean', label: 'Play a sound', default: true },
        { key: 'message', type: 'string', label: 'Message', default: '' },
        {
          key: 'style',
          type: 'select',
          label: 'Style',
          options: [
            { value: 'bubble', label: 'Speech bubble' },
            { value: 'quiet', label: 'Quiet' },
          ],
          default: 'bubble',
        },
        { key: 'apiKey', type: 'secret', label: 'API key', description: 'Kept encrypted' },
      ],
      tools: [],
      skins: [],
    },
  }
}

function minimal(): Record<string, unknown> {
  return { id: 'dev.example.min', name: 'Min', version: '0.1.0', kopoApi: '^1', main: 'main.js' }
}

function errorsOf(input: unknown, options?: ValidateOptions): ManifestIssue[] {
  const result = validateManifest(input, options)
  return result.ok ? [] : result.errors
}

// The errors as "path code", easy to compare.
function brief(input: unknown, options?: ValidateOptions): string[] {
  return errorsOf(input, options).map((issue) => `${issue.path} ${issue.code}`)
}

interface RawContributes {
  actions: Record<string, unknown>[]
  settings: Record<string, unknown>[]
  [key: string]: unknown
}

function contributes(manifest: Record<string, unknown>): RawContributes {
  return manifest.contributes as RawContributes
}

function settingWith(setting: Record<string, unknown>): Record<string, unknown> {
  const manifest = minimal()
  manifest.contributes = { settings: [setting] }
  return manifest
}

function actionsWith(...actions: unknown[]): Record<string, unknown> {
  const manifest = minimal()
  manifest.contributes = { actions }
  return manifest
}

describe('validateManifest: valid files', () => {
  it('accepts the full example and keeps its content', () => {
    const result = validateManifest(timer())
    expect(result).toEqual({ ok: true, manifest: timer() })
  })

  it('fills in missing lists', () => {
    const result = validateManifest(minimal())
    expect(result.ok && result.manifest).toEqual({
      ...minimal(),
      activation: [],
      permissions: [],
      contributes: { actions: [], settings: [], tools: [], skins: [] },
    })
  })

  it('returns a copy, not the input', () => {
    const input = timer()
    const result = validateManifest(input)
    expect(result.ok && result.manifest).not.toBe(input)
    expect(result.ok && result.manifest.contributes).not.toBe(input.contributes)
  })

  it('parses JSON text', () => {
    expect(parseManifest(JSON.stringify(timer()))).toEqual({ ok: true, manifest: timer() })
  })
})

describe('validateManifest: the file itself', () => {
  it('reports JSON syntax errors', () => {
    const result = parseManifest('{ "id": ')
    expect(result.ok).toBe(false)
    expect(!result.ok && result.errors[0]?.code).toBe('json.syntax')
    expect(!result.ok && result.errors[0]?.path).toBe('')
  })

  it('needs an object', () => {
    for (const input of [null, [], 'x', 3]) expect(brief(input)).toEqual([' expected.object'])
  })

  it('reports every missing required field', () => {
    expect(brief({})).toEqual([
      'id field.missing',
      'name field.missing',
      'version field.missing',
      'kopoApi field.missing',
      'main field.missing',
    ])
  })

  it('reports unknown fields at every level', () => {
    const manifest = timer()
    manifest.permision = ['notifications']
    contributes(manifest).themes = []
    ;(contributes(manifest).actions[1] as Record<string, unknown>).shortcut = 'Ctrl+T'
    ;(contributes(manifest).settings[3] as Record<string, unknown[]>).options![0] = {
      value: 'a',
      label: 'A',
      icon: 'a.svg',
    }
    expect(brief(manifest)).toEqual([
      'permision field.unknown',
      'contributes.themes field.unknown',
      'contributes.actions[1].shortcut field.unknown',
      'contributes.settings[3].options[0].icon field.unknown',
      // The default no longer matches an option.
      'contributes.settings[3].default setting.defaultOption',
    ])
  })

  it('does not let __proto__ through', () => {
    const manifest = JSON.parse(`{"__proto__": {"x": 1}, ${JSON.stringify(minimal()).slice(1)}`)
    expect(brief(manifest)).toEqual(['__proto__ field.unknown'])
  })

  it('checks field types', () => {
    const manifest = minimal()
    manifest.name = 3
    manifest.activation = 'onStartup'
    manifest.permissions = { notifications: true }
    manifest.contributes = []
    expect(brief(manifest)).toEqual([
      'name expected.string',
      'contributes expected.object',
      'activation expected.array',
      'permissions expected.array',
    ])
  })

  it('checks empty and long strings', () => {
    const manifest = minimal()
    manifest.name = '   '
    manifest.description = 'x'.repeat(301)
    const errors = errorsOf(manifest)
    expect(errors).toEqual([
      { path: 'name', code: 'string.empty' },
      { path: 'description', code: 'string.tooLong', params: { max: 300 } },
    ])
  })
})

describe('validateManifest: id and version', () => {
  it('accepts reverse domain ids', () => {
    for (const id of ['dev.example.timer', 'io.github.someone.my-plugin', 'a.b', 'org.x2.y3']) {
      expect(brief({ ...minimal(), id }), id).toEqual([])
    }
  })

  it('refuses other ids', () => {
    const bad = [
      'timer',
      'Dev.example.timer',
      'dev.example.Timer',
      'dev..timer',
      '.dev.timer',
      'dev.timer.',
      'dev.2timer',
      'dev.-timer',
      'dev.my_timer',
      'dev/timer',
      'dev.example timer',
    ]
    for (const id of bad) expect(brief({ ...minimal(), id }), id).toEqual(['id id.format'])
  })

  it('limits the id length', () => {
    expect(brief({ ...minimal(), id: 'dev.' + 'a'.repeat(97) })).toEqual(['id string.tooLong'])
  })

  it('keeps "kopo." for built-in plugins', () => {
    expect(brief({ ...minimal(), id: 'kopo.timer' })).toEqual(['id id.reserved'])
    expect(brief({ ...minimal(), id: 'kopo.timer' }, { builtIn: true })).toEqual([])
    expect(brief({ ...minimal(), id: 'kopofan.timer' })).toEqual([])
  })

  it('needs an x.y.z version', () => {
    for (const version of ['1', '1.0', 'v1.0.0', '1.0.0-beta', '1.0.0.0']) {
      expect(brief({ ...minimal(), version }), version).toEqual(['version version.format'])
    }
  })
})

describe('validateManifest: kopoApi', () => {
  it('accepts supported ranges', () => {
    for (const kopoApi of [
      '^1',
      '^1.1',
      '~1.4',
      '^1.2',
      '1.x',
      '1',
      '>=1.0.0 <2.0.0',
      '^1 || ^2',
    ]) {
      expect(brief({ ...minimal(), kopoApi }), kopoApi).toEqual([])
    }
  })

  it('refuses ranges outside the subset', () => {
    for (const kopoApi of ['*', 'latest', '>= 1', '1.0.0 - 2.0.0', '^1.0.0-beta']) {
      expect(errorsOf({ ...minimal(), kopoApi }), kopoApi).toEqual([
        { path: 'kopoApi', code: 'kopoApi.syntax', params: { range: kopoApi, supported: '1.4.0' } },
      ])
    }
  })

  it('refuses a newer major version and says which version Kopo supports', () => {
    expect(errorsOf({ ...minimal(), kopoApi: '^2' })).toEqual([
      { path: 'kopoApi', code: 'kopoApi.newerMajor', params: { range: '^2', supported: '1.4.0' } },
    ])
  })

  it('refuses a newer minor version or an older major', () => {
    expect(brief({ ...minimal(), kopoApi: '^1.5' })).toEqual(['kopoApi kopoApi.unsupported'])
    // ~1.0 means 1.0.x only.
    expect(brief({ ...minimal(), kopoApi: '~1.3' })).toEqual(['kopoApi kopoApi.unsupported'])
    expect(brief({ ...minimal(), kopoApi: '^0.9' })).toEqual(['kopoApi kopoApi.unsupported'])
  })

  it('checks against the version given by the core', () => {
    expect(brief({ ...minimal(), kopoApi: '^1.1' }, { apiVersion: '1.3.0' })).toEqual([])
    expect(brief({ ...minimal(), kopoApi: '^1' }, { apiVersion: '2.0.0' })).toEqual([
      'kopoApi kopoApi.unsupported',
    ])
  })
})

describe('validateManifest: file paths', () => {
  it('keeps main inside the plugin folder', () => {
    const cases: Array<[string, string]> = [
      ['/main.js', 'path.absolute'],
      ['C:\\plugins\\main.js', 'path.absolute'],
      ['https://example.com/main.js', 'path.url'],
      ['../main.js', 'path.parent'],
      ['lib/../../main.js', 'path.parent'],
      ['lib\\main.js', 'path.invalid'],
      ['main.ts', 'path.extension'],
    ]
    for (const [main, code] of cases) {
      expect(brief({ ...minimal(), main }), main).toEqual([`main ${code}`])
    }
    expect(brief({ ...minimal(), main: 'dist/main.js' })).toEqual([])
  })

  it('takes groups of 2 to 4 instant or panel actions, each in one group', () => {
    const base = [
      { id: 'a', title: 'A', icon: 'icon.svg', kind: 'instant' },
      { id: 'b', title: 'B', icon: 'icon.svg', kind: 'panel', panel: 'p.html' },
      { id: 'c', title: 'C', icon: 'icon.svg', kind: 'instant' },
    ]
    const good = { id: 'g', title: 'G', icon: 'icon.svg', kind: 'group', items: ['a', 'b'] }
    const ok = validateManifest({ ...minimal(), contributes: { actions: [...base, good] } })
    expect(ok.ok && ok.manifest.contributes.actions[3]).toEqual(good)
    const actions = [
      ...base,
      good,
      { id: 'h', title: 'H', icon: 'icon.svg', kind: 'group', items: ['b', 'g', 'zz'] },
      { id: 'i', title: 'I', icon: 'icon.svg', kind: 'group', items: ['c'] },
      { id: 'j', title: 'J', icon: 'icon.svg', kind: 'group' },
      { id: 'k', title: 'K', icon: 'icon.svg', kind: 'group', items: ['c', 'c'], panel: 'p.html' },
    ]
    expect(brief({ ...minimal(), contributes: { actions } })).toEqual([
      'contributes.actions[5].items group.size',
      'contributes.actions[6].items field.missing',
      'contributes.actions[7].panel field.notAllowed',
      'contributes.actions[4].items[0] group.twice',
      'contributes.actions[4].items[1] group.noAction',
      'contributes.actions[4].items[2] group.noAction',
      'contributes.actions[7].items[0] group.twice',
      'contributes.actions[7].items[1] group.twice',
    ])
  })

  it('takes a size for panels only', () => {
    const actions = [
      {
        id: 'a',
        title: 'A',
        icon: 'icon.svg',
        kind: 'panel',
        panel: 'p.html',
        width: 260,
        height: 150,
      },
      { id: 'b', title: 'B', icon: 'icon.svg', kind: 'instant', width: 260 },
      { id: 'c', title: 'C', icon: 'icon.svg', kind: 'panel', panel: 'p.html', height: 'tall' },
      { id: 'd', title: 'D', icon: 'icon.svg', kind: 'panel', panel: 'p.html', frame: 'glass' },
      { id: 'e', title: 'E', icon: 'icon.svg', kind: 'panel', panel: 'p.html', frame: 'none' },
    ]
    expect(brief({ ...minimal(), contributes: { actions } })).toEqual([
      'contributes.actions[1].width field.notAllowed',
      'contributes.actions[2].height expected.number',
      'contributes.actions[3].frame value.notAllowed',
    ])
    const ok = validateManifest({ ...minimal(), contributes: { actions: [actions[0]] } })
    expect(ok.ok && ok.manifest.contributes.actions[0]).toMatchObject({ width: 260, height: 150 })
  })

  it('keeps icons and panels inside the plugin folder', () => {
    const manifest = actionsWith(
      { id: 'a', title: 'A', icon: '/icon.svg', kind: 'instant' },
      { id: 'b', title: 'B', icon: 'icon.svg', kind: 'panel', panel: 'https://example.com/' },
      { id: 'c', title: 'C', icon: '../icon.svg', kind: 'panel', panel: '../panel.html' },
    )
    expect(brief(manifest)).toEqual([
      'contributes.actions[0].icon path.absolute',
      'contributes.actions[1].panel path.url',
      'contributes.actions[2].icon path.parent',
      'contributes.actions[2].panel path.parent',
    ])
  })

  it('names the expected file types', () => {
    const manifest = actionsWith({
      id: 'a',
      title: 'A',
      icon: 'icon.gif',
      kind: 'panel',
      panel: 'panel.htm',
    })
    expect(errorsOf(manifest)).toEqual([
      {
        path: 'contributes.actions[0].icon',
        code: 'path.extension',
        params: { expected: '.svg, .png' },
      },
      {
        path: 'contributes.actions[0].panel',
        code: 'path.extension',
        params: { expected: '.html' },
      },
    ])
  })
})

describe('validateManifest: permissions', () => {
  it('accepts known permissions and network hosts', () => {
    const permissions = [
      'notifications',
      'clipboard.read',
      'clipboard.write',
      'network:localhost:11434',
    ]
    expect(brief({ ...minimal(), permissions })).toEqual([])
  })

  it('names the unknown, unavailable, badly written and repeated ones', () => {
    const permissions = [
      'camera',
      'system.wallpaper',
      'network:*.example.com',
      'network:https://api.example.com',
      'notifications',
      'notifications',
      7,
    ]
    expect(errorsOf({ ...minimal(), permissions })).toEqual([
      { path: 'permissions[0]', code: 'permission.unknown', params: { permission: 'camera' } },
      {
        path: 'permissions[1]',
        code: 'permission.notAvailable',
        params: { permission: 'system.wallpaper' },
      },
      { path: 'permissions[2]', code: 'permission.host', params: { host: '*.example.com' } },
      {
        path: 'permissions[3]',
        code: 'permission.host',
        params: { host: 'https://api.example.com' },
      },
      { path: 'permissions[5]', code: 'value.duplicate', params: { value: 'notifications' } },
      { path: 'permissions[6]', code: 'expected.string' },
    ])
  })
})

describe('validateManifest: actions', () => {
  it('needs the common fields', () => {
    expect(brief(actionsWith({}))).toEqual([
      'contributes.actions[0].id field.missing',
      'contributes.actions[0].title field.missing',
      'contributes.actions[0].icon field.missing',
      'contributes.actions[0].kind field.missing',
    ])
    expect(brief(actionsWith('start'))).toEqual(['contributes.actions[0] expected.object'])
  })

  it('checks action ids and finds repeated ones', () => {
    const manifest = actionsWith(
      { id: 'start', title: 'A', icon: 'a.svg', kind: 'instant' },
      { id: 'start', title: 'B', icon: 'b.svg', kind: 'instant' },
      { id: '1st', title: 'C', icon: 'c.svg', kind: 'instant' },
      { id: 'has space', title: 'D', icon: 'd.svg', kind: 'instant' },
    )
    expect(brief(manifest)).toEqual([
      'contributes.actions[1].id value.duplicate',
      'contributes.actions[2].id name.format',
      'contributes.actions[3].id name.format',
    ])
  })

  it('needs a known kind', () => {
    const manifest = actionsWith({ id: 'a', title: 'A', icon: 'a.svg', kind: 'popup' })
    expect(errorsOf(manifest)).toEqual([
      {
        path: 'contributes.actions[0].kind',
        code: 'value.notAllowed',
        params: { value: 'popup', allowed: 'instant, panel, group' },
      },
    ])
  })

  it('needs "panel" with "kind": "panel"', () => {
    const manifest = actionsWith({ id: 'a', title: 'A', icon: 'a.svg', kind: 'panel' })
    expect(brief(manifest)).toEqual(['contributes.actions[0].panel field.missing'])
  })

  it('refuses "panel" on an instant action', () => {
    const manifest = actionsWith({
      id: 'a',
      title: 'A',
      icon: 'a.svg',
      kind: 'instant',
      panel: 'p.html',
    })
    expect(brief(manifest)).toEqual(['contributes.actions[0].panel field.notAllowed'])
  })

  it('limits the title length', () => {
    const manifest = actionsWith({ id: 'a', title: 'x'.repeat(41), icon: 'a.svg', kind: 'instant' })
    expect(brief(manifest)).toEqual(['contributes.actions[0].title string.tooLong'])
  })
})

describe('validateManifest: activation', () => {
  it('accepts onStartup and actions that exist', () => {
    const manifest = timer()
    manifest.activation = ['onStartup', 'onAction:start', 'onAction:open']
    expect(brief(manifest)).toEqual([])
  })

  it('names events for actions that do not exist', () => {
    const manifest = timer()
    manifest.activation = ['onAction:stop', 'onAction:']
    expect(errorsOf(manifest)).toEqual([
      { path: 'activation[0]', code: 'activation.noAction', params: { action: 'stop' } },
      { path: 'activation[1]', code: 'activation.noAction', params: { action: '' } },
    ])
  })

  it('needs actions to refer to', () => {
    expect(brief({ ...minimal(), activation: ['onAction:start'] })).toEqual([
      'activation[0] activation.noAction',
    ])
  })

  it('does not blame activation for an action with another problem', () => {
    const manifest = timer()
    ;(contributes(manifest).actions[0] as Record<string, unknown>).icon = '../icon.svg'
    expect(brief(manifest)).toEqual(['contributes.actions[0].icon path.parent'])
  })

  it('refuses unknown and repeated events', () => {
    const manifest = timer()
    manifest.activation = ['onStartup', 'onstartup', 'onIdle', 'onStartup', null]
    expect(brief(manifest)).toEqual([
      'activation[1] activation.unknown',
      'activation[2] activation.unknown',
      'activation[3] value.duplicate',
      'activation[4] expected.string',
    ])
  })
})

describe('validateManifest: settings', () => {
  it('needs key, type and label', () => {
    expect(brief(settingWith({}))).toEqual([
      'contributes.settings[0].key field.missing',
      'contributes.settings[0].label field.missing',
      'contributes.settings[0].type field.missing',
    ])
  })

  it('needs a known type', () => {
    expect(errorsOf(settingWith({ key: 'a', type: 'color', label: 'A', default: '#fff' }))).toEqual(
      [
        {
          path: 'contributes.settings[0].type',
          code: 'value.notAllowed',
          params: { value: 'color', allowed: 'boolean, string, number, select, secret' },
        },
      ],
    )
  })

  it('checks keys and finds repeated ones', () => {
    const manifest = minimal()
    manifest.contributes = {
      settings: [
        { key: 'a', type: 'boolean', label: 'A' },
        { key: 'a', type: 'string', label: 'B' },
        { key: 'my.key', type: 'string', label: 'C' },
      ],
    }
    expect(brief(manifest)).toEqual([
      'contributes.settings[1].key value.duplicate',
      'contributes.settings[2].key name.format',
    ])
  })

  it('gives each type its own fields', () => {
    const cases: Array<[Record<string, unknown>, string[]]> = [
      [{ type: 'boolean', min: 1 }, ['min field.notAllowed']],
      [{ type: 'string', options: [] }, ['options field.notAllowed']],
      [{ type: 'number', options: [] }, ['options field.notAllowed']],
      [{ type: 'select', options: [{ value: 'a', label: 'A' }], max: 3 }, ['max field.notAllowed']],
      [{ type: 'secret', min: 1 }, ['min field.notAllowed']],
      [{ type: 'number', step: 1 }, ['step field.unknown']],
    ]
    for (const [fields, expected] of cases) {
      const errors = brief(settingWith({ key: 'k', label: 'K', ...fields }))
      expect(errors, JSON.stringify(fields)).toEqual(
        expected.map((line) => `contributes.settings[0].${line}`),
      )
    }
  })

  it('checks the default type', () => {
    const cases: Array<[Record<string, unknown>, string]> = [
      [{ type: 'boolean', default: 'yes' }, 'expected.boolean'],
      [{ type: 'string', default: 3 }, 'expected.string'],
      [{ type: 'number', default: '25' }, 'expected.number'],
      [{ type: 'select', options: [{ value: 'a', label: 'A' }], default: 1 }, 'expected.string'],
    ]
    for (const [fields, code] of cases) {
      expect(brief(settingWith({ key: 'k', label: 'K', ...fields })), code).toEqual([
        `contributes.settings[0].default ${code}`,
      ])
    }
  })

  it('needs options for a select, with distinct values', () => {
    const base = { key: 'k', type: 'select', label: 'K' }
    expect(brief(settingWith(base))).toEqual(['contributes.settings[0].options field.missing'])
    expect(brief(settingWith({ ...base, options: [] }))).toEqual([
      'contributes.settings[0].options array.empty',
    ])
    expect(brief(settingWith({ ...base, options: 'a,b' }))).toEqual([
      'contributes.settings[0].options expected.array',
    ])
    const options = [
      { value: 'a', label: 'A' },
      { value: 'a', label: 'Again' },
      { label: 'B' },
      'c',
    ]
    expect(brief(settingWith({ ...base, options }))).toEqual([
      'contributes.settings[0].options[1].value value.duplicate',
      'contributes.settings[0].options[2].value field.missing',
      'contributes.settings[0].options[3] expected.object',
    ])
  })

  it('needs a select default to be one of the options', () => {
    const setting = {
      key: 'k',
      type: 'select',
      label: 'K',
      options: [{ value: 'a', label: 'A' }],
      default: 'b',
    }
    expect(errorsOf(settingWith(setting))).toEqual([
      {
        path: 'contributes.settings[0].default',
        code: 'setting.defaultOption',
        params: { value: 'b' },
      },
    ])
  })

  it('keeps number min, max and default consistent', () => {
    const base = { key: 'k', type: 'number', label: 'K' }
    expect(errorsOf(settingWith({ ...base, min: 10, max: 1 }))).toEqual([
      { path: 'contributes.settings[0].min', code: 'setting.minMax', params: { min: 10, max: 1 } },
    ])
    expect(brief(settingWith({ ...base, min: 1, max: 10, default: 0 }))).toEqual([
      'contributes.settings[0].default setting.defaultRange',
    ])
    expect(brief(settingWith({ ...base, min: 1, max: 10, default: 11 }))).toEqual([
      'contributes.settings[0].default setting.defaultRange',
    ])
    expect(brief(settingWith({ ...base, min: 5, default: 4 }))).toEqual([
      'contributes.settings[0].default setting.defaultRange',
    ])
    expect(brief(settingWith({ ...base, max: 5, default: 6 }))).toEqual([
      'contributes.settings[0].default setting.defaultRange',
    ])
    expect(brief(settingWith({ ...base, min: 1, max: 1, default: 1 }))).toEqual([])
    expect(brief(settingWith({ ...base, min: -1.5, default: 0.5 }))).toEqual([])
    expect(brief(settingWith(base))).toEqual([])
  })

  it('refuses a default on a secret setting', () => {
    expect(brief(settingWith({ key: 'k', type: 'secret', label: 'K', default: 'sk-123' }))).toEqual(
      ['contributes.settings[0].default setting.secretDefault'],
    )
  })
})

describe('validateManifest: skins', () => {
  it('keeps skins reserved', () => {
    const manifest = minimal()
    manifest.contributes = { skins: [] }
    expect(brief(manifest)).toEqual([])
    manifest.contributes = { skins: [{ id: 'round' }] }
    expect(brief(manifest)).toEqual(['contributes.skins skins.reserved'])
  })
})

describe('describeIssue', () => {
  it('writes a message with the path and params', () => {
    expect(
      describeIssue({
        path: 'contributes.actions[1].kind',
        code: 'value.notAllowed',
        params: { value: 'popup', allowed: 'instant, panel, group' },
      }),
    ).toBe(
      'contributes.actions[1].kind: "popup" is not allowed. Use one of: instant, panel, group.',
    )
    expect(describeIssue({ path: '', code: 'expected.object' })).toBe('Must be an object.')
  })

  it('has a message for every code', () => {
    for (const code of manifestIssueCodes) {
      expect(describeIssue({ path: '', code }), code).not.toBe('')
      expect(describeIssue({ path: '', code }), code).not.toContain('undefined')
    }
  })
})
