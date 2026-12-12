// Notes: the main script only handles "New note": it asks the panel to open
// on a new note, then opens it. Everything else happens in the panel.

kopo.actions.onInvoke('new', async () => {
  await kopo.storage.set('open', 'new')
  await kopo.ui.openPanel('list')
})
