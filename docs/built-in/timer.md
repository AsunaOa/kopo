# Timer

A timer in the arc menu. Kopo tells you when time is up, with a speech bubble
and, if you want, a system notification.

## Use it

- **Quick timer** starts a timer of the length set in the Hub (25 minutes by
  default). If a timer is already running, Kopo says how much time is left
  instead.
- **Timer** opens a panel with the time left, Pause or Resume, Stop, and a
  new timer: 5, 10, 15, 25, 45 or 60 minutes, or any number of minutes from 1
  to 600. Starting a new timer replaces the one running.

When time is up, Kopo says so and looks surprised. A timer keeps running when
the panel is closed, and after Kopo restarts. If it ended while Kopo was not
running, Kopo says so when it starts again.

There is one timer at a time.

## Settings

In Kopo Hub, Plugins, Timer, Settings:

| Setting                             | Default |                                     |
| ----------------------------------- | ------- | ----------------------------------- |
| Quick timer length (minutes)        | 25      | 1 to 600. Also filled in the panel. |
| Show a notification when time is up | on      | The bubble is always shown.         |

## Permissions

- `notifications`, for the notification when time is up. Untick it in the Hub
  and the timer still works, with the bubble only.

## How it works

The plugin uses only the public plugin API. The timer is kept in the
plugin's storage as its end time (or the time left, when paused). The main
script starts with Kopo and checks it every second; the panel reads and
changes the same value. The code is in `plugins/timer/`, with the timer logic
in `src/timer.js` and its tests next to it.
