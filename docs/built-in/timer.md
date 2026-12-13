# Timer

A timer in the arc menu. Kopo tells you when time is up, with a speech bubble
and, if you want, a system notification.

## Use it

- **Quick timer** starts a timer of the length set in the Hub (25 minutes by
  default). If a timer is already running, Kopo says how much time is left
  instead.
- **Timer** opens a small kitchen timer next to Kopo, drawn in pixels in
  one of its speech bubbles: four digits (mm:ss, up to 99:59) that you turn with +
  and −, a start/pause button and a stop button. It starts on the length set
  in the Hub. While a timer runs, the digits count down. It stays open while
  you work elsewhere; close it with its ×, Escape, or by picking Timer again.

While a timer runs, Kopo shows the time left in a small pixel bubble above
its head and waits: it stays where it is, looks focused, glances up at the
bubble and taps its foot now and then. Paused, the bubble says so and Kopo is
free again. When time is up, Kopo says so and looks surprised.

A timer keeps running when the panel is closed, and after Kopo restarts. If it ended while Kopo was not
running, Kopo says so when it starts again.

There is one timer at a time.

## Settings

In Kopo Hub, Plugins, Timer, Settings:

| Setting                             | Default |                                             |
| ----------------------------------- | ------- | ------------------------------------------- |
| Quick timer length (minutes)        | 25      | 1 to 99. Also the start value of the panel. |
| Show a notification when time is up | on      | The bubble is always shown.                 |

## Permissions

- `notifications`, for the notification when time is up. Untick it in the Hub
  and the timer still works, with the bubble only.

## With Kopo's assistant

When you [talk with Kopo](../assistant.md), you can ask it to start a timer
(minutes, seconds or both, up to 99 min 59 s, as in the panel), tell you the
time left, or stop the timer. Kopo asks before it starts or stops one, unless
you ticked "Always allow" for it. Starting fails while a timer already runs:
ask Kopo to stop it first.

## How it works

The plugin uses only the public plugin API (1.2: `kopo.ui.setStatus` and
`kopo.ui.setActivity`; 1.4: tools for the assistant). The timer is kept in the
plugin's storage as its end time (or the time left, when paused). The main
script starts with Kopo and checks it four times a second, updating Kopo's
status bubble and activity; the panel reads and
changes the same value. The code is in `plugins/timer/`, with the timer logic
in `src/timer.js` and its tests next to it.
