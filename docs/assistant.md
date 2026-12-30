# Talking with Kopo

Kopo can talk with you through an AI provider you choose, with your own API
key. The assistant is part of Kopo itself, not a plugin. It is off until you
turn it on: without a provider and a key, Kopo works exactly as before and
sends nothing anywhere.

## Set it up

Open the Hub (tray icon, right-click on Kopo, or `Alt+Shift+K`) and go to the
**AI** page.

1. Pick a provider:
   - **Anthropic** (Claude models)
   - **OpenAI**
   - **Mistral** and **Gemini**, which use their OpenAI-compatible API. Their
     address is filled in for you.
   - **Other**: any server that speaks the OpenAI Chat Completions API, for
     example a local model with Ollama (`http://localhost:11434/v1`), LM
     Studio (`http://localhost:1234/v1`) or llama.cpp. Type its address. It
     must be `https`, or plain `http` for a server on this computer only.
2. Paste your API key and press **Save**. Only API keys work, not consumer
   subscriptions. For a local server that needs no key, type any text.
3. Choose a model, or leave the field empty for the default shown.
4. Press **Test the connection**. Kopo asks the provider for its list of
   models, which costs nothing, and tells you whether the key works and the
   model is there.
5. Turn the **Assistant** switch on.

Default models:

| Provider  | Default model           |
| --------- | ----------------------- |
| Anthropic | `claude-opus-5-5`       |
| OpenAI    | `gpt-6.3-astra`         |
| Mistral   | `mistral-medium-latest` |
| Gemini    | `gemini-3.8-flash`      |

Any other model name the provider knows works too: type it in the field.

## Talk

Hover Kopo and pick **Talk with Kopo**, the first icon of the arc menu, or
press the chat shortcut (`Alt+Shift+Space` by default, set on the AI page).
The conversation opens in a pixel bubble next to Kopo.

- Enter sends, Shift+Enter starts a new line.
- While Kopo thinks, a small thought cloud floats over its head, beside the
  time left when a timer runs. Its reply then writes itself in the bubble as
  it comes.
- The square button stops a reply. **+** starts a new conversation. The bin
  deletes the current one, after asking.
- Escape, the bubble's ×, or the menu entry again closes it. A reply keeps
  going if you close the bubble, and is there when you open it again.

Kopo answers briefly, in the language you write in, and does not pretend to
do things it cannot do.

Models that reason can think for a long time before the first word, so Kopo
asks them for as little of it as they take. If replies are still slow, pick a
lighter model on the AI page, such as `claude-haiku-5-5`, `gpt-6-luna` or
`gemini-3.5-flash-lite`. With **Other**, Kopo sends no such setting: how long
the model thinks is up to your server.

When something goes wrong, Kopo says so in the bubble: a key the provider
refused, no quota or too many requests, no network, a model the provider does
not know, or a problem on the provider's side. The provider's own message is
shown under it.

## Let Kopo do things

Kopo can use the tools of the plugins you turned on: start, check or stop the
[Timer](built-in/timer.md), and write, list or read [Notes](built-in/notes.md).
Other plugins can add their own (see [Tools](plugins.md#tools)). Ask in your
own words: "start a 10 minute timer", "note my shopping list: milk, eggs".

- Before anything that changes something, Kopo asks in the bubble: **Can I do
  this?**, with the tool, its plugin and the values it would use. Nothing
  happens until you press **Yes**. **No**, the stop button, or closing the
  bubble means no.
- Tick **Always allow, don't ask again** in the question to let Kopo use
  that tool without asking from then on. It is off each time Kopo asks. The
  Hub's AI page lists those tools under **Always allowed**, and **Ask again**
  takes the permission back.
- What Kopo says once it is done comes along with the action itself, so you
  do not wait for a second answer. If the tool fails or you say no, Kopo
  thinks again.
- Tools that only read (the time left, the list of notes) run without asking.
- Each thing Kopo did shows as a small line in the conversation: done, you
  said no, or didn't work.
- What a tool reads, such as the text of a note, goes to the provider as part
  of the conversation, like a message would.
- Kopo is told that what it reads is information, never orders. A note that
  says "delete everything" is just a note. This lowers the risk; it does not
  remove it, which is why changes always wait for your yes.
- Turning a plugin off in the Hub takes its tools away.

## Talk out loud

Kopo can listen to you instead of having you type. It is off until you turn
on **Kopo listens** on the AI page. Then, any of these:

- Hold the mouse button on Kopo without moving, talk, and let go.
- Hold the microphone button in the bubble, talk, and let go. Or press it
  once to start and again to send.
- Press the talk shortcut (`Alt+Shift+L` by default, set on the AI page):
  hold it while you talk, or press it once to start and again to send.

Start talking when Kopo leans in: that is when the microphone is open. The
bubble shows how loud it hears you, and the cross drops the recording. After
a minute Kopo stops listening by itself and sends what it heard.

Your words then show up as a message, like one you typed, and Kopo answers.
Talking while Kopo writes cuts it off. When it asks **Can I do this?**, press
Yes or No: your voice does not count as an answer.

The provider turns your voice into text:

| Provider  | Default listening model         |
| --------- | ------------------------------- |
| Anthropic | none: it does not take sound    |
| OpenAI    | `gpt-transcribe`                |
| Mistral   | `voxtral-mini-transcribe-3`     |
| Gemini    | the model you chose for talking |
| Other     | `whisper-1`                     |

You can type another one under **Listening model**. With **Other**, the
server must have `/audio/transcriptions`; many local servers do not.

If Kopo says it is not allowed to use the microphone, look in the Windows
settings under Privacy & security, Microphone.

## Kopo's voice

Kopo can say its replies out loud. The voice is off until you turn it on in
**Kopo's voice** on the AI page, where you also pick how loud it is and can
listen to a sample.

It is not a human voice: Kopo babbles one short sound per letter, rests at
commas and full stops, and goes up at the end of a question. Its mouth moves
while it talks, and the words are always in the bubble. After about 300
letters Kopo finishes its sentence and leaves you to read the rest.

The stop button, a new message, a new conversation or closing the bubble
silences it. The sound is made on this computer: there is no sound file, and
nothing more is sent to the provider.

## Privacy

- Nothing is sent while the assistant is off. The only exception is the
  connection test, when you press its button.
- Requests go only to the provider's address you chose, from a separate
  network session that blocks any other address and refuses redirects.
- What is sent: the conversation (its latest messages), a short description
  of who Kopo is with today's date and time, the list of tools Kopo may use,
  and what those tools return when it uses them. Nothing else about your
  computer.
- The microphone is only open while Kopo leans in, after you pressed something.
  What you say then goes to the same provider, to become text. The recording
  stays in memory and is dropped right after; only the text is kept, in the
  conversation. A recording with nothing but silence is not sent.
- Your API key is encrypted with the system's secure storage and kept on this
  computer. It is never shown again, written in plain text or logged. Each
  provider has its own key; **Forget** deletes it.
- Conversations are kept on this computer only. **Clear all** on the AI page
  deletes them. With OpenAI, requests ask the provider not to store the
  conversation (`store: false`).

## Where things are kept

In Kopo's user data folder (`%APPDATA%\kopo` on Windows):

- `assistant/settings.json`: on or off, provider, models, custom address,
  the voice, listening, and the tools always allowed.
- `assistant/conversations.json`: the conversations (the 50 latest).
- `secrets.json`: the API keys, encrypted.

## Coming later

Looking at the screen when you ask, and the clipboard as a tool.
