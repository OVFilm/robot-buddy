# Robot body firmware v4 (ESP32)

Runs on the ACEBOTT car: ESP32-Max V1.1 + ACEBOTT-ESP32-Car-Shield-V2.0. The phone is the brain; this does the driving, servos, sensors and safety.

## Upload (Arduino IDE)
1. Boards Manager: **esp32 by Espressif Systems, version 3.3.13**. Not 4.x (its Bluetooth library changed and this won't compile).
2. Library Manager: **IRremote** (Armin Joachimsmeyer). No servo library is needed.
3. Open `RobotBuddyBody/RobotBuddyBody.ino`. Board: **ESP32 Dev Module**. Port: the CH340 port (install the CH340 driver if none shows).
4. Upload. Hold **BOOT** at "Connecting…" if it stalls. A first build after changing versions can take 5–10 minutes.
5. Serial Monitor at 115200: `Robot Buddy body v4 starting (last reset: …)`, then `Bluetooth name: RobotBuddy-E0BE`, and two beeps.

## Pins
Servos 25 pan (kit SG90 on the ultrasonic) · 26 front tool · 27 rear tool · ultrasonic 13/14 · floor sensors 35/36/39 · IR 4 · buzzer 33 · motor PWM 19/23, direction via 74HC595 (5/18/17, enable 16).
PWM channels: motors 0/1, servos 4/5/6, buzzer 8.

## What's new in v4
- Three servos, each with home/min/max/"up" angles saved on the board (set from the test page or parent menu). Servos start at home, commands are clamped, one moves at a time, and they go limp 2 s after arriving unless told to hold.
- Kick-start then a slow crawl, and smooth speed ramps (tunable: `{"c":"tune","kick":0.6,"run":0.38}`).
- Safety without the phone: heartbeat stop, table-edge stop with a lockout until the button is released and the floor reads normal, picked-up stop (all three floor sensors see nothing), forward obstacle stop under 8 cm (off in push mode or with a tool up), phone-commanded reverse limited to 0.7 s at half power, and a phone lock for the remote's arrows.
- Trailer mode: speed cap and gentler turns.
- The hello message reports firmware version, last reset reason (BROWNOUT shows a power dip) and uptime.
- Load test for check V1: `{"c":"loadtest","on":1}`.

The full command list is at the top of the sketch.
