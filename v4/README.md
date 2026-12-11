# Scrappy v4 app

Open **https://ovfilm.github.io/robot-buddy/v4/** in Chrome on the Note 10 and add it to the home screen.
The test page (calibration and hardware tests) is at `v4/test.html`.

## Two bodies
- **Off the car (creature):** face, moods, needs, petting, Peekaboo, Follow my hand, Red light green light,
  dance, goodnight. The camera watches Kaleb. The remote's arrows are locked so the car can't drive off.
- **Docked on the car (work):** the car is connected and the phone sits still at its dock angle on the
  turntable for 1.5 s. Picking the phone up (or the car going off for 4 s) turns him back into the creature.
  Camera off; eyes look where he drives; the tool decides the job.

## Remote keys
| Key | On the car | Off the car |
| --- | --- | --- |
| Arrows | drive (straight from the car) | locked |
| OK | stop | stop what he's doing |
| 1 / 2 | blade up / blade down (push mode on) | "boop?" |
| 3 | back away 10 cm (blade) or dump (trailer) | "boop?" |
| 4 | dance | dance |
| 5 / 6 / 7 / 8 | "boop?" (creature games) | Peekaboo / Follow my hand / Red light green light / Freeze dance |
| 9 | goodnight / wake | goodnight / wake |
| 0 | show my friends | show my friends |
| * / # | tool is the blade / the trailer | same |

The remote's IR receiver is on the car, so off the car the remote only works if the car is on and nearby.
Without it, hold the small round badge (bottom right) for 1 second for the picture menu.

## Parent menu
Tap the four corners in order (top left, top right, bottom right, bottom left) within 5 seconds, then the
PIN (**2512** until you change it). It opens on the start checklist. First-time setup:
1. Connect car, Connect turntable (once; after that they reconnect by themselves).
2. Put the phone on the turntable at its 20° angle, facing forward: **set dock angle**, then **Head faces forward now**.
3. Blade limits come from the test page (front servo: Home = down on its stop, Up = raised).

## Background senses and memory (ported from the earlier build)
- **Voice:** the earlier build's R2-style droid voice (one recognisable voice, shaped by mood).
- **Antics:** sneezes, hiccups, tail chases, zoomies, fainting, singing, peeking out, when left alone.
- **Hearing (loudness only, never words):** two claps = "you called?"; a loud bang startles him; music playing makes him dance along. His own sounds are ignored.
- **Battery = food:** at 20% he's hungry and asks to be plugged in; charging = munching; full = burp. Docked, wheels and turntable stay still while charging.
- **Light:** a hand over the camera = mini peekaboo; a dark room = he dozes off.
- **Day:** bedtime and wake-up times (parent menu); asleep at bedtime, wakes himself in the morning; dozes after 10 minutes alone.
- **Memory:** days together and a friendship level (friends at 3 days, good friends at 10, best friends at 25), a big welcome after hours apart, milestones (7, 14, 30… days), favourite game (suggested when he's bored), best scores.
- **Faces:** teach Kaleb's face (and family) in the parent menu. Until then, any face counts as Kaleb. Unknown faces make him a bit shy.
