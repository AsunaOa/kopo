// Hello Kopo: one action that makes Kopo say hello, by name if one is set.

import { text } from './strings.js'

// Long names are cut so the bubble stays short.
const maxName = 40

kopo.actions.onInvoke('hello', async () => {
  const name = String((await kopo.settings.get('name')) ?? '')
    .trim()
    .slice(0, maxName)
  await kopo.ui.say(name ? await text('helloName', { name }) : await text('hello'))
  await kopo.ui.setExpression('happy', 1500)
})
