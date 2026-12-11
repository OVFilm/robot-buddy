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
| 5 / 6 / 7 | "boop?" (creature games) | Peekaboo / Follow my hand / Red light green light |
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
