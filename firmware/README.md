# Robot body firmware (ESP32)

The phone is the brain; this sketch runs on the ACEBOTT car's ESP32 and does the driving, servos and sensors.

## One-time setup (Arduino IDE)
1. Install the Arduino IDE (arduino.cc).
2. **Tools → Board → Boards Manager**: search **esp32**, install **esp32 by Espressif** (3.x).
3. **Tools → Manage Libraries**: install **IRremote** (Armin Joachimsmeyer) and **ESP32Servo** (Kevin Harrington).
4. Open `RobotBuddyBody/RobotBuddyBody.ino`.
5. Already set for Kaleb's kit (ESP32-Max V1.1 + Car Shield V2.0): `BOARD_V2 0`, one servo on pin 25. Nothing to change.
   On Windows, if no port shows up, install the CH340 USB driver (the board's USB chip is a CH340C).
6. **Tools → Board → ESP32 Dev Module**, pick the USB port, click **Upload**.
7. **Tools → Serial Monitor** at 115200: you should see `Bluetooth name: RobotBuddy-XXXX`, and it beeps twice.

## First tests (wheels off the floor!)
1. IR remote: arrows drive while held, OK stops. If a side spins backwards, set `INVERT_LEFT` / `INVERT_RIGHT` to `true` and upload again.
2. Phone: parent menu (hold the top-left corner 2 s) → Connect robot → pick `RobotBuddy-XXXX`. Then try Test drive, Test neck.
3. Pull the phone away or close the app: the wheels must stop within about a second.

## Safety built in
- Stops if the phone stops sending heartbeats (1.2 s) or disconnects.
- Stops and backs off if the floor sensors see no floor ahead (table edge). If dark carpet confuses it, the phone can turn this off.
- Drives at half speed while the tool arm is raised.
- Servos move smoothly at a set speed instead of snapping.

## Pins (ACEBOTT QD001)
IR 4 · ultrasonic trig 13 / echo 14 · buzzer 33 · floor sensors 39/36/35 · servos 25 (neck), 26 (lift), 27 (act).
Pins 26/27 are placeholders until we see the board.
