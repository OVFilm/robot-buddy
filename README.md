# Robot Buddy

Kaleb's robot companion. The phone (Galaxy Note 10) is the robot's face and brain; an ESP32 robot car is its body.

## Turn on the website (one time)
1. On GitHub, open this repo, then **Settings → Pages**.
2. Under **Build and deployment**, set **Source: Deploy from a branch**, **Branch: `main`**, folder **`/ (root)`**, then **Save**.
3. After a minute, the app is live at **https://ovfilm.github.io/robot-buddy/**

## Put it on the Note 10
1. Open **https://ovfilm.github.io/robot-buddy/** in **Chrome**.
2. Chrome menu (⋮) → **Add to Home screen** → **Install**. Open it from the new icon. It runs full screen.
3. Tap **"Tap to wake me up!"** and allow the **camera** and **microphone**.
4. Fill in the names. The robot says hello.

### Lock it for a 5-year-old
- **Screen pinning:** Settings → Security → Other security settings → **Pin windows** (on). Open the robot, tap the Recents button, tap the app icon → **Pin this app**. Unpin by holding Back + Recents.
- **Stay awake:** the app keeps the screen on while it's open. Also set Settings → Display → Screen timeout to the longest option as a backup.
- **Voice:** Settings → General management → Text-to-speech → use **Speech Recognition and Synthesis from Google**, and download the English voice data so it can talk offline.

## Using it
- **Pet it:** stroke the face. **Poke it:** tap (poke too much and it gets grumpy).
- **Button bottom-right:** opens the picture buttons (talk, dance, copy me, feed, joke, peekaboo, freeze dance, colours, hide and seek, garbage patrol, use tool, sleep).
- **Talk button:** tap, then say a word like *dance*, *joke*, *copy me*, *peekaboo*, *sleep*. Needs Wi-Fi.
- **It notices:** faces (and greets people it's been taught), smiles, claps, being picked up, shaken or tipped over, its eyes being covered, the room going dark, bedtime.
- **Mission cards:** show a printed/vinyl card to its face to start Garbage Patrol, Dance Party, Guard Mode or Sleepy Time.
- **Tools:** show an attachment's sticker to its face before putting it on; it switches games to match.

## The face

A swarm of glowing pixels that drifts like a hive and assembles into eyes (try it on its own at `face-lab.html`). Expressions are the same pixels flowing into new shapes; it blinks, glances, breathes and follows Kaleb with its eyes. No mouth: a voice waveform forms while it talks, a ring circles the face while it listens or thinks. Touching the face scatters the pixels.

## Wardrobe
23 costumes made of the same glowing pixels as the face: Santa hat, elf, reindeer antlers, snowman, jack-o'-lantern, witch, superhero mask and cape, pirate (with eye patch), crown, party hat, wizard, astronaut helmet, hard hat, garbage-crew gear, fire helmet, chef, cowboy, bunny ears, leprechaun, heart headband, maple leaf, sunglasses, dinosaur spikes.
- It dresses for the season on its own (December rotates Santa/elf/reindeer/snowman, Santa on the 24th–25th; pumpkin and witch late October; party hat on New Year's and his birthday; bunny ears at Easter; maple leaf on Canada Day). Turn this off in the parent menu.
- Kaleb can ask: "put on your Santa hat", "be a pirate", "dress up as a superhero", "dress up" (surprise), "make your cape blue", "what are you wearing", "take off your hat". His choice sticks until he changes it.

## Routines and timers
Animated, coached routines with a countdown ring, big step labels and a hologram for each step: "brush my teeth" (2 minutes, four zones), "wash my hands" (20 seconds), "get dressed", "clean up time" (5 minutes, with the garbage truck working), "bedtime routine". Say "done" or "next" to move on, "stop" to cancel. Ordinary timers ("timer for 5 minutes") show a countdown ring in the corner.

## Smoothness
The heavy work runs in background threads so the face never waits: marker cards, hand signals, objects and sound recognition each run in their own helper, and the meaning matcher runs in another. Speech recognition was already in the background. No sound effects play while someone is talking to it, so they can't spoil what it hears.

## Holograms
The face's pixels fly together into rotating 3D wireframe holograms with moving parts, labels and a scan line; the eyes shrink into the corner and watch. The view shifts with where Kaleb stands.
- 14 animated models: garbage truck (arm lifts and dumps a bin), dump truck, excavator, bulldozer, tower crane (lifts a beam), fire truck (ladder and water), rocket (engine flame), T-rex (stomps, roars), shark, solar system, helicopter, airplane, submarine, and the robot itself.
- 17 attachments that plug into slots: lasers, rocket boosters, wings, claw, drill, propeller, jetpack, shield, antenna, spikes, horns, magnet, bin, flashing lights, wheels, ladder, crane arm.
- About 5,000 everyday things as line-drawing holograms (Tabler Icons, MIT): a hamburger, a pizza, a guitar…
- Say: "show me a crane", "build a T-rex with laser beam launchers and a hamburger", "test the lasers", "make it fly", "put the lasers on its head", "add wings", "make it red", "save it", "show me my inventions", "show me Mark 3", "put it away". Every design is saved as Mark 2, Mark 3…
- It also shows a hologram on its own when you talk about one of the models.

## Senses (all on the phone)
- Objects: "what's this?" (80 everyday things, with a fact), "find a cup", and a scavenger hunt game.
- Hand signals: wave, thumbs up/down, high five, peace, fist bump, pointing. Also Simon Says with hand signals.
- Sounds: music, laughing, dog, doorbell, crying, sirens, reversing beeps, sneezes ("bless you"), burps and toots. The sound model downloads once with internet.
- Reading: "read this" with a page held up to the screen.
- Encyclopedia: about 150 topics (everything it can see, plus trucks, dinosaurs, space, animals, weather, the body). "What is a volcano?", "tell me about Jupiter".

## Offline brain (optional, recommended)
A small language model (Llama 3.2 1B) runs in Termux on the same phone, with no internet. The script still handles reflexes, games, commands, costumes and feelings; the brain takes open questions, chit-chat, follow-ups and pretend play, using the encyclopedia and what it knows about Kaleb as background. A safety filter checks every sentence, and if the brain is off or slow, the robot uses its script.
Install once in Termux: `curl -fsSL https://ovfilm.github.io/robot-buddy/brain/install.sh -o install.sh && bash install.sh`

## Listening
- Open ears: no need to hold the screen. It answers when he says its name, when he talks right after it spoke (a follow-up, like a person), or when he's in front of the camera facing it. Words appear on screen as it hears them; what it says is captioned.
- Answers given the instant it stops talking are no longer lost.
- Hold-to-talk still works as a backup. Open ears and captions can be switched off in the parent menu.

## First meeting (Christmas morning)

The parent setup only asks for Kaleb's name. The first time the robot wakes up, it comes online in front of him and asks him to name it, pick its colour (it changes colour right there) and choose what to call him. If you test it beforehand, use **Redo first meeting** in the parent menu on Christmas Eve.

Kaleb can change it any time by voice: "turn red" / "rainbow mode", "make your eyes bigger", "your name is Bolt", "call me captain".

## Suits

The phone is the robot. When it connects to the car it "suits up" (Mark One, Mark Two… for each new body). The body firmware announces what each suit can do, so future creations use the same sketch with their own capability list.

## Toolkit

"Lights on" (screen light), "spirit level", "time me" (stopwatch), "how loud can I be" (sound meter), "scavenger hunt" (find colours with the camera), and the **invention archive**: "remember my invention" takes a photo, asks its name and what it does; "show me my inventions" shows the gallery. Parents can see and delete entries in the parent menu.

## Personality

A calm, clever assistant for a smart kid: polite, dry wit, treats him as the chief engineer. Real explanations, no baby talk, still warm when he's sad.
- **What it calls him:** parent menu, *It calls him*: sir / boss / captain / chief / just his name.
- **Voice:** picks a British voice if the phone has one (Android: *Google UK English Male*). You can choose another in the parent menu.
- **Readouts:** short on-screen lines ("Identity confirmed: Kaleb", "Battery 82%") and a scanner ring while it listens.
- **Abilities:** answers ~45 *why/how* questions (sky, rockets, magnets, volcanoes, garbage trucks…) with "want to know more?"; timers and reminders ("remind me in 10 minutes to brush my teeth"); weather (set your town in the parent menu); status report; spelling; protocols ("party protocol", "sentry mode", "scan the room", and a self-destruct that is firmly disabled).
- Questions it couldn't answer are listed in the parent menu, so you can answer them together.
- Droid beeps are still available as a talking style.

## Talking with it

- **Hold a finger still on its face** (or tap 🎤 Talk in the panel) and talk, like a walkie-talkie. When it asks a question, it listens for the answer by itself, so a chat can go back and forth.
- It starts conversations on its own when it sees Kaleb: asks about his day, his favourites, pets and friends, tells facts, riddles, would-you-rather and knock-knock jokes, and brings up the topics he talks about most.
- It remembers what he tells it ("my favourite animal is a shark", "I have a dog named Max", "my birthday is May 3") and can answer "what's my favourite animal?", "what do you know about me?", "how many sleeps until Christmas?".
- Games by voice: "let's invent something", "let's pretend", "tell me a story", "ask me a question", "what does a cow say", "what's five plus three".
- It's all built in. No AI service. Turning his voice into words uses Android's speech recognition, which usually needs Wi-Fi.
- **It gets curious about new things.** When he mentions someone or something it doesn't know ("I played with Ethan", "we went to Costco", "I watched Bluey"), it works out whether it's a person, pet, animal, place, food, show or thing (or asks), then asks questions that fit and remembers the answers. If an answer mentions something else new, it asks about that too (one level deep). Later it brings them up: "Ethan! He's your best friend, you like to play tag together!"
- You can see and delete what it has learned in the parent menu under **Things it has learned**.
- To add things for it to talk about, edit `js/chat-topics.js`.

## Parent menu
**Press and hold the top-left corner for 2 seconds.** Names, talking style (beeps only / beeps + words / mostly words), volume, voice pitch, bedtime, nap timer, max driving speed, teach faces, flip eye tracking, test expressions and motors, connect the robot body, printable markers, memory backup, reset.

**Teach faces:** have the person look at the robot, type their name, tap *Teach this face*. Do it 2–3 times in different lighting.

## Markers
Open **markers.html** (or Parent menu → *Printable markers*). Print it, or download the SVGs for the vinyl cutter.

| Marker | Meaning |
|---|---|
| 1–4 | Mission cards: Garbage Patrol, Dance Party, Guard Mode, Sleepy Time |
| 10–15 | Trash cubes |
| 20–25 | Tools: claw, forklift, bulldozer blade, pen, catapult, punch arm |
| 30 / 31 / 32 | Dumpster / dump zone / catapult target |

## Robot body protocol (for the ESP32 firmware)
Bluetooth LE, Nordic UART service (`6E400001-…`). Device name starts with `RobotBuddy`. One JSON object per line.

Phone → robot: `{"c":"hb"}` heartbeat every 400 ms (robot stops motors if none for 1.2 s) ·
`{"c":"drive","l":-1..1,"r":-1..1,"ms":N}` · `{"c":"stop"}` · `{"c":"servo","ch":"neck|lift|act","a":deg,"spd":deg/s}` ·
`{"c":"relax"}` (servos limp) · `{"c":"speed","max":0..1}`

Robot → phone: `{"t":"dist","cm":N}` · `{"t":"bat","v":7.4}` · `{"t":"ir","k":"up|down|left|right|ok|0-9|*|#"}` · `{"t":"edge"}` · `{"t":"hello"}`
