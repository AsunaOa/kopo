import { describe, expect, it } from 'vitest'
import { validateManifest } from './validate'

const base = {
  id: 'dev.example.tools',
  name: 'Tools',
  version: '1.0.0',
  kopoApi: '^1.4',
  main: 'main.js',
}

function withTools(tools: unknown) {
  return validateManifest({ ...base, contributes: { tools } })
}

function brief(tools: unknown): string[] {
  const result = withTools(tools)
  return result.ok ? [] : result.errors.map((error) => `${error.path} ${error.code}`)
}

describe('contributes.tools', () => {
  it('reads a tool and fills in the defaults', () => {
    const result = withTools([
      {
        id: 'start',
        title: 'Start a timer',
        description: 'Starts a timer of some minutes.',
        input: {
          minutes: { type: 'integer', description: 'Length', required: true, min: 1, max: 99 },
          label: { type: 'string', description: 'A name' },
          sound: { type: 'string', description: 'Sound', options: ['bell', 'chime'] },
          loud: { type: 'boolean', description: 'Louder' },
        },
      },
      { id: 'status', title: 'Timer status', description: 'Time left.', changes: false },
    ])
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.manifest.contributes.tools).toEqual([
      {
        id: 'start',
        title: 'Start a timer',
        description: 'Starts a timer of some minutes.',
        changes: true,
        input: {
          minutes: { type: 'integer', description: 'Length', required: true, min: 1, max: 99 },
          label: { type: 'string', description: 'A name', required: false, maxLength: 1000 },
          sound: {
            type: 'string',
            description: 'Sound',
            required: false,
            maxLength: 1000,
            options: ['bell', 'chime'],
          },
          loud: { type: 'boolean', description: 'Louder', required: false },
        },
      },
      { id: 'status', title: 'Timer status', description: 'Time left.', changes: false, input: {} },
    ])
  })

  it('is an empty list when left out', () => {
    const result = validateManifest(base)
    expect(result.ok && result.manifest.contributes.tools).toEqual([])
  })

  it('needs an id, a title and a description', () => {
    expect(brief([{ id: 'a' }])).toEqual([
      'contributes.tools[0].title field.missing',
      'contributes.tools[0].description field.missing',
    ])
    expect(brief([{ id: 'has space', title: 't', description: 'd' }])).toEqual([
      'contributes.tools[0].id tool.idFormat',
    ])
    expect(
      brief([
        { id: 'a', title: 't', description: 'd' },
        { id: 'a', title: 't', description: 'd' },
      ]),
    ).toEqual(['contributes.tools[1].id value.duplicate'])
  })

  it('refuses unknown fields and fields of another type', () => {
    expect(
      brief([
        {
          id: 'a',
          title: 't',
          description: 'd',
          confirm: false,
          input: {
            n: { type: 'number', description: 'n', maxLength: 3 },
            s: { type: 'string', description: 's', min: 1 },
            x: { type: 'object', description: 'x' },
          },
        },
      ]),
    ).toEqual([
      'contributes.tools[0].confirm field.unknown',
      'contributes.tools[0].input.n.maxLength field.notAllowed',
      'contributes.tools[0].input.s.min field.notAllowed',
      'contributes.tools[0].input.x.type value.notAllowed',
    ])
  })

  it('checks limits', () => {
    expect(
      brief([
        {
          id: 'a',
          title: 't',
          description: 'd',
          input: {
            n: { type: 'number', description: 'n', min: 5, max: 1 },
            s: { type: 'string', description: 's', maxLength: 50_000 },
            o: { type: 'string', description: 'o', options: [] },
          },
        },
      ]),
    ).toEqual([
      'contributes.tools[0].input.n setting.minMax',
      'contributes.tools[0].input.s.maxLength tool.maxLength',
      'contributes.tools[0].input.o.options array.empty',
    ])
    const many = Object.fromEntries(
      Array.from({ length: 11 }, (_, i) => [`p${i}`, { type: 'boolean', description: 'p' }]),
    )
    expect(brief([{ id: 'a', title: 't', description: 'd', input: many }])).toEqual([
      'contributes.tools[0].input tool.tooMany',
    ])
  })
})
