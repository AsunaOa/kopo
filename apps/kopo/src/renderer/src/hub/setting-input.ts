// Reads what the user typed in a number setting. Pure, so it can be tested.

export type NumberInput = { ok: true; value: number } | { ok: false; problem: 'invalid' | 'range' }

export function readNumber(raw: string, min?: number, max?: number): NumberInput {
  const text = raw.trim().replace(',', '.')
  const value = Number(text)
  if (text === '' || !Number.isFinite(value)) return { ok: false, problem: 'invalid' }
  if ((min !== undefined && value < min) || (max !== undefined && value > max)) {
    return { ok: false, problem: 'range' }
  }
  return { ok: true, value }
}
