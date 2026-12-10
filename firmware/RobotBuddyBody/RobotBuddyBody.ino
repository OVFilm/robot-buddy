/*
  Robot Buddy — body firmware for the ACEBOTT ESP32 car (QD001).

  The phone is the brain. This sketch just:
    - talks to the phone over Bluetooth LE (Nordic UART service, JSON lines)
    - drives the 4 wheels (tank-style left/right)
    - moves up to 3 servos smoothly (neck, tool lift, tool action)
    - reads the ultrasonic distance sensor and the floor (line) sensors
    - reads the IR remote and tells the phone which button was pressed
    - drives on its own from the IR remote if no phone is connected
    - STOPS the motors if the phone goes quiet (heartbeat watchdog)
    - stops before driving off a table edge

  Arduino IDE setup (one time):
    1. Boards Manager: install "esp32" by Espressif (version 3.x).
    2. Library Manager: install "IRremote" (by Armin Joachimsmeyer). (ESP32Servo is no longer needed.)
    3. Board: "ESP32 Dev Module". Plug the car's board in with USB, pick its port, Upload.
    4. Open Serial Monitor at 115200 to see what it's doing.

  BOARD — confirmed from photos: ESP32-Max V1.1 + ACEBOTT-ESP32-Car-Shield-V2.0.
    That shield drives the motors with a 74HC595 shift register (direction) and two L293DD
    chips, speed on PWM pins — the shift-register method below (BOARD_V2 0).
    BOARD_V2 1 is only for the other ACEBOTT kits whose motor board talks over serial (16/17).
*/

#define BOARD_V2 0          // 0 = shift-register shield (Kaleb's kit), 1 = serial motor driver board

#include <Arduino.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>
#include <IRremote.hpp>

// ---------------- Pins (ACEBOTT QD001 / ESP32-Max) ----------------
const int IR_PIN      = 4;
const int TRIG_PIN    = 13;
const int ECHO_PIN    = 14;
const int BUZZER_PIN  = 33;
const int LINE_L_PIN  = 35;   // floor sensors (analog). High reading = no floor under it.
const int LINE_M_PIN  = 36;
const int LINE_R_PIN  = 39;
// Servo headers. The kit's own servo header is GPIO 25; the other two are set once we see the board.
const int SERVO_PINS[3] = { 25, 26, 27 };   // 0 = neck: the kit's one servo, pans the ultrasonic "ears" (pin 25, manual p.12 wiring)
const int SERVO_COUNT = 1;                  // the kit has one servo; raise to 2-3 only if extra servos are added later (26/27)
const char* SERVO_NAMES[3] = { "neck", "lift", "act" };

#if !BOARD_V2
// V1 shield: 74HC595 for direction, two PWM pins for left/right speed.
const int SR_DATA = 5, SR_CLOCK = 18, SR_LATCH = 17, SR_EN = 16;
const int PWM_LEFT = 19, PWM_RIGHT = 23;
// Fixed PWM channels so the motors, servo and buzzer never share a hardware timer
// (channels 2n and 2n+1 share one; a clash makes wheels twitch and the servo jump).
const int CH_LEFT = 0, CH_RIGHT = 1, CH_SERVO0 = 4, CH_BUZZER = 6;
// Direction bits in the shift register (worked out from ACEBOTT's own move patterns):
//   front-left fwd 0x80 / back 0x40, rear-left fwd 0x20 / back 0x10,
//   front-right fwd 0x02 / back 0x04, rear-right fwd 0x01 / back 0x08.
const uint8_t L_FWD = 0x80 | 0x20, L_BACK = 0x40 | 0x10;
const uint8_t R_FWD = 0x02 | 0x01, R_BACK = 0x04 | 0x08;
#else
// V2: motor driver board on Serial2 (ESP32 RX 16, TX 17), 9600 baud.
// Each motor command is 5 bytes: motor(1-4), direction(1/2), speed(0-100), '\r', '\n'.
// Motors: 1 front-left, 2 rear-left, 3 front-right, 4 rear-right.
// For "forward", the left motors use direction 1 and the right motors use direction 2 (mirrored).
const int DRV_RX = 16, DRV_TX = 17;
#endif

// What this suit can do. The phone reads this when it connects and adapts.
// Any future creation (a LEGO crane, a catapult...) runs this same sketch with its own list.
const char* SUIT_KIND = "car";
const char* SUIT_CAPS = "\"drive\",\"neck\",\"dist\",\"edge\",\"ir\",\"buzzer\"";

// If a side spins the wrong way once built, flip it here instead of rewiring.
bool INVERT_LEFT = false;
bool INVERT_RIGHT = false;

// ---------------- Settings ----------------
const uint32_t HEARTBEAT_TIMEOUT_MS = 1200;   // no heartbeat for this long -> stop
const float SPEED_WHEN_ARM_UP = 0.5;           // drive slower when the tool arm is raised (less tippy)
const int EDGE_THRESHOLD = 3900;               // floor sensor reading that means "no floor" (0-4095)
bool edgeStop = true;                          // phone can turn this off ({"c":"edge","on":0}) if dark carpet confuses it
float maxSpeed = 0.7;                          // phone sets this (parent menu)

// ---------------- BLE (Nordic UART) ----------------
#define SERVICE_UUID "6e400001-b5a3-f393-e0a9-e50e24dcca9e"
#define RX_UUID      "6e400002-b5a3-f393-e0a9-e50e24dcca9e"   // phone -> robot (write)
#define TX_UUID      "6e400003-b5a3-f393-e0a9-e50e24dcca9e"   // robot -> phone (notify)

BLECharacteristic* txChar = nullptr;
volatile bool phoneConnected = false;
String rxBuffer;
portMUX_TYPE rxMux = portMUX_INITIALIZER_UNLOCKED;
String rxQueue;   // filled from the BLE callback, drained in loop()

// ---------------- State ----------------
uint32_t lastHeartbeat = 0;
float curL = 0, curR = 0;          // current wheel power -1..1
uint32_t driveUntil = 0;            // 0 = no time limit
bool driving = false;
uint32_t lastDistSend = 0, lastBatSend = 0, lastEdgeSend = 0;
int lastDistance = -1;
uint32_t lastDistFull = 0;

// Servos move smoothly toward a target at a set speed (degrees per second).
float servoPos[3] = { 90, 90, 90 };
float servoTarget[3] = { 90, 90, 90 };
float servoSpeed[3] = { 120, 120, 120 };
bool servoAttached[3] = { false, false, false };
uint32_t lastServoStep = 0;

// IR remote "drive by itself" mode when no phone is connected.
uint32_t irDriveUntil = 0;

// ================================================================
// Motors
// ================================================================
#if !BOARD_V2
void shiftDir(uint8_t bits) {
  digitalWrite(SR_LATCH, LOW);
  shiftOut(SR_DATA, SR_CLOCK, MSBFIRST, bits);
  digitalWrite(SR_LATCH, HIGH);
}
void motorsBegin() {
  pinMode(SR_DATA, OUTPUT); pinMode(SR_CLOCK, OUTPUT); pinMode(SR_LATCH, OUTPUT); pinMode(SR_EN, OUTPUT);
  digitalWrite(SR_EN, LOW);  // enable outputs (active low)
  ledcAttachChannel(PWM_LEFT, 1000, 10, CH_LEFT);
  ledcAttachChannel(PWM_RIGHT, 1000, 10, CH_RIGHT);
  shiftDir(0);
}
// Small yellow gear motors won't start below roughly half power (they just hum),
// so any non-zero speed starts at MIN_DUTY and scales up to full from there.
const float MIN_DUTY = 0.55;
int dutyFor(float v) {
  float a = fabs(v);
  if (a <= 0.02) return 0;
  return (int)((MIN_DUTY + (1.0 - MIN_DUTY) * a) * 1023);
}
void motorsWrite(float l, float r) {
  uint8_t bits = 0;
  if (l > 0.02) bits |= L_FWD; else if (l < -0.02) bits |= L_BACK;
  if (r > 0.02) bits |= R_FWD; else if (r < -0.02) bits |= R_BACK;
  shiftDir(bits);
  ledcWrite(PWM_LEFT, dutyFor(l));
  ledcWrite(PWM_RIGHT, dutyFor(r));
}
#else
void sendMotor(uint8_t motor, bool leftSide, float power) {
  int spd = (int)(fabs(power) * 100 + 0.5);
  if (spd > 100) spd = 100;
  // Never send bytes that look like the end-of-command markers, and skip the value
  // ACEBOTT's sample treats specially.
  if (spd == 10 || spd == 13) spd += 1;
  if (spd == 40) spd = 41;
  bool forward = power >= 0;
  uint8_t dir = leftSide ? (forward ? 1 : 2) : (forward ? 2 : 1);
  Serial2.write(motor);
  Serial2.write(dir);
  Serial2.write((uint8_t)(power == 0 ? 0 : spd));
  Serial2.write('\r');
  Serial2.write('\n');
}
void motorsBegin() {
  Serial2.begin(9600, SERIAL_8N1, DRV_RX, DRV_TX);
  delay(50);
}
void motorsWrite(float l, float r) {
  sendMotor(1, true, l);
  sendMotor(2, true, l);
  sendMotor(3, false, r);
  sendMotor(4, false, r);
  Serial2.flush();
}
#endif

float lastSentL = 99, lastSentR = 99;
uint32_t lastMotorSend = 0;
void setWheels(float l, float r) {
  if (INVERT_LEFT) l = -l;
  if (INVERT_RIGHT) r = -r;
  // Only resend when something changed (or every 300 ms to be safe).
  if (fabs(l - lastSentL) < 0.01 && fabs(r - lastSentR) < 0.01 && millis() - lastMotorSend < 300) return;
  lastSentL = l; lastSentR = r; lastMotorSend = millis();
  motorsWrite(l, r);
}

void stopMotors() {
  curL = curR = 0;
  driving = false;
  driveUntil = 0;
  setWheels(0, 0);
}

float speedLimit() {
  float lim = maxSpeed;
  if (servoTarget[1] >= 115 || servoPos[1] >= 115) lim *= SPEED_WHEN_ARM_UP;   // tool arm raised
  return lim;
}

void drive(float l, float r, uint32_t ms) {
  float lim = speedLimit();
  curL = constrain(l, -1, 1) * lim;
  curR = constrain(r, -1, 1) * lim;
  driving = (curL != 0 || curR != 0);
  driveUntil = ms > 0 ? millis() + ms : 0;
  setWheels(curL, curR);
}

// ================================================================
// Servos
// ================================================================
// Angle 0-180 -> pulse 500-2400 us inside a 20 ms frame (14-bit = 16384 steps).
void servoWrite(int i, float deg) {
  if (!servoAttached[i]) return;
  deg = constrain(deg, 0, 180);
  float us = 500 + (2400 - 500) * deg / 180.0;
  ledcWrite(SERVO_PINS[i], (uint32_t)(us * 16384.0 / 20000.0));
}
void servoAttach(int i) {
  if (i >= SERVO_COUNT || servoAttached[i]) return;
  ledcAttachChannel(SERVO_PINS[i], 50, 14, CH_SERVO0 + i);   // 50 Hz servo pulses, own timer
  servoAttached[i] = true;
  servoWrite(i, servoPos[i]);
}
void servoRelaxAll() {
  for (int i = 0; i < 3; i++) if (servoAttached[i]) { ledcDetach(SERVO_PINS[i]); servoAttached[i] = false; }
}
void servoStep() {
  uint32_t now = millis();
  float dt = (now - lastServoStep) / 1000.0;
  if (dt < 0.02) return;   // 50 updates a second
  lastServoStep = now;
  for (int i = 0; i < 3; i++) {
    if (!servoAttached[i]) continue;
    float diff = servoTarget[i] - servoPos[i];
    float maxStep = servoSpeed[i] * dt;
    if (fabs(diff) <= maxStep) servoPos[i] = servoTarget[i];
    else servoPos[i] += diff > 0 ? maxStep : -maxStep;
    servoWrite(i, servoPos[i]);
  }
}
int servoIndex(const String& name) {
  for (int i = 0; i < 3; i++) if (name == SERVO_NAMES[i]) return i;
  if (name.length() == 1 && isDigit(name[0])) return constrain(name.toInt(), 0, 2);
  return -1;
}

// ================================================================
// Sensors
// ================================================================
int readDistanceCm() {
  digitalWrite(TRIG_PIN, LOW); delayMicroseconds(2);
  digitalWrite(TRIG_PIN, HIGH); delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);
  unsigned long us = pulseIn(ECHO_PIN, HIGH, 25000);   // ~4 m max, short timeout so we don't stall
  if (us == 0) return -1;
  return (int)(us / 58);
}
int edgeHits = 0;
bool noFloorAhead() {
  if (!edgeStop) return false;
  int l = analogRead(LINE_L_PIN), m = analogRead(LINE_M_PIN), r = analogRead(LINE_R_PIN);
  // Two of the three see no floor (a table edge or the top of the stairs, even at an angle),
  // several readings in a row so one dark spot on the floor doesn't stop it.
  int off = (l > EDGE_THRESHOLD) + (m > EDGE_THRESHOLD) + (r > EDGE_THRESHOLD);
  bool none = off >= 2;
  edgeHits = none ? edgeHits + 1 : 0;
  return edgeHits >= 3;
}

// ================================================================
// Buzzer (little beeps for no-phone mode)
// ================================================================
uint32_t beepUntil = 0;
bool buzzerReady = false;
void beep(int freq, int ms) {
  if (!buzzerReady) { ledcAttachChannel(BUZZER_PIN, 2000, 10, CH_BUZZER); buzzerReady = true; }
  ledcWriteTone(BUZZER_PIN, freq);
  beepUntil = millis() + ms;
}
void beepStep() {
  if (beepUntil && millis() >= beepUntil) { ledcWriteTone(BUZZER_PIN, 0); beepUntil = 0; }
}

// ================================================================
// Talking to the phone
// ================================================================
void sendLine(const String& s) {
  Serial.println(String("-> ") + s);
  if (!phoneConnected || !txChar) return;
  String line = s + "\n";
  // BLE packets are small; send in 20-byte pieces.
  for (size_t i = 0; i < line.length(); i += 20) {
    String part = line.substring(i, min(line.length(), i + 20));
    txChar->setValue((uint8_t*)part.c_str(), part.length());
    txChar->notify();
    delay(4);
  }
}

// Tiny JSON helpers: our messages are flat and simple, so no JSON library needed.
String jsonStr(const String& j, const char* key) {
  String k = String("\"") + key + "\"";
  int i = j.indexOf(k); if (i < 0) return "";
  i = j.indexOf(':', i); if (i < 0) return "";
  i++; while (i < (int)j.length() && j[i] == ' ') i++;
  if (j[i] == '"') { int e = j.indexOf('"', i + 1); return j.substring(i + 1, e); }
  int e = i; while (e < (int)j.length() && j[e] != ',' && j[e] != '}') e++;
  return j.substring(i, e);
}
float jsonNum(const String& j, const char* key, float def) {
  String v = jsonStr(j, key); if (v.length() == 0) return def;
  return v.toFloat();
}

void handleCommand(const String& j) {
  String c = jsonStr(j, "c");
  if (c == "hb") { lastHeartbeat = millis(); return; }
  lastHeartbeat = millis();
  Serial.println(String("<- ") + j);
  if (c == "drive") {
    drive(jsonNum(j, "l", 0), jsonNum(j, "r", 0), (uint32_t)jsonNum(j, "ms", 0));
  } else if (c == "stop") {
    stopMotors();
  } else if (c == "servo") {
    int i = servoIndex(jsonStr(j, "ch"));
    if (i >= 0) {
      servoAttach(i);
      servoTarget[i] = constrain(jsonNum(j, "a", 90), 0, 180);
      servoSpeed[i] = constrain(jsonNum(j, "spd", 120), 10, 600);
    }
  } else if (c == "relax") {
    servoRelaxAll();
  } else if (c == "speed") {
    maxSpeed = constrain(jsonNum(j, "max", 0.7), 0.2, 1.0);
  } else if (c == "edge") {
    edgeStop = jsonNum(j, "on", 1) != 0;
  } else if (c == "beep") {
    beep((int)jsonNum(j, "f", 1500), (int)jsonNum(j, "ms", 100));
  }
}

class RxCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic* ch) override {
    String v = ch->getValue();
    portENTER_CRITICAL(&rxMux);
    rxQueue += v;
    portEXIT_CRITICAL(&rxMux);
  }
};
class ServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer* s) override {
    phoneConnected = true;
    lastHeartbeat = millis();
  }
  void onDisconnect(BLEServer* s) override {
    phoneConnected = false;
    BLEDevice::startAdvertising();   // let the phone reconnect
  }
};

void bleBegin() {
  // Unique-ish name so two robots in one house don't get mixed up.
  uint64_t mac = ESP.getEfuseMac();
  char name[24];
  snprintf(name, sizeof(name), "RobotBuddy-%04X", (uint16_t)(mac >> 32));
  BLEDevice::init(name);
  BLEServer* server = BLEDevice::createServer();
  server->setCallbacks(new ServerCallbacks());
  BLEService* svc = server->createService(SERVICE_UUID);
  txChar = svc->createCharacteristic(TX_UUID, BLECharacteristic::PROPERTY_NOTIFY);
  txChar->addDescriptor(new BLE2902());
  BLECharacteristic* rx = svc->createCharacteristic(RX_UUID, BLECharacteristic::PROPERTY_WRITE | BLECharacteristic::PROPERTY_WRITE_NR);
  rx->setCallbacks(new RxCallbacks());
  svc->start();
  BLEAdvertising* adv = BLEDevice::getAdvertising();
  adv->addServiceUUID(SERVICE_UUID);
  adv->setScanResponse(true);
  BLEDevice::startAdvertising();
  Serial.printf("Bluetooth name: %s\n", name);
}

void drainRx() {
  String chunk;
  portENTER_CRITICAL(&rxMux);
  chunk = rxQueue; rxQueue = "";
  portEXIT_CRITICAL(&rxMux);
  if (chunk.length() == 0) return;
  rxBuffer += chunk;
  int nl;
  while ((nl = rxBuffer.indexOf('\n')) >= 0) {
    String line = rxBuffer.substring(0, nl);
    rxBuffer = rxBuffer.substring(nl + 1);
    line.trim();
    if (line.length()) handleCommand(line);
  }
  if (rxBuffer.length() > 512) rxBuffer = "";   // garbage protection
}

// ================================================================
// IR remote
// ================================================================
// Standard 21-key NEC remote codes (the ACEBOTT remote). Some library versions report the
// bits reversed, so we also check the reversed value.
struct IrKey { uint8_t code; const char* name; };
const IrKey IR_KEYS[] = {
  {0x46, "up"}, {0x15, "down"}, {0x44, "left"}, {0x43, "right"}, {0x40, "ok"},
  {0x16, "1"}, {0x19, "2"}, {0x0D, "3"}, {0x0C, "4"}, {0x18, "5"}, {0x5E, "6"},
  {0x08, "7"}, {0x1C, "8"}, {0x5A, "9"}, {0x52, "0"}, {0x42, "*"}, {0x4A, "#"},
};
uint8_t reverseBits(uint8_t b) {
  b = (b & 0xF0) >> 4 | (b & 0x0F) << 4;
  b = (b & 0xCC) >> 2 | (b & 0x33) << 2;
  b = (b & 0xAA) >> 1 | (b & 0x55) << 1;
  return b;
}
const char* irName(uint8_t code) {
  for (auto& k : IR_KEYS) if (k.code == code) return k.name;
  uint8_t rc = reverseBits(code);
  for (auto& k : IR_KEYS) if (k.code == rc) return k.name;
  return nullptr;
}

uint32_t lastIrKeyAt = 0;
const char* lastIrKey = nullptr;
void handleIr() {
  if (!IrReceiver.decode()) return;
  uint8_t code = IrReceiver.decodedIRData.command;
  bool repeat = IrReceiver.decodedIRData.flags & IRDATA_FLAGS_IS_REPEAT;
  IrReceiver.resume();
  const char* k = irName(code);
  if (!k && repeat) k = lastIrKey;
  if (!k) { Serial.printf("IR unknown code 0x%02X\n", code); return; }
  bool isArrow = !strcmp(k, "up") || !strcmp(k, "down") || !strcmp(k, "left") || !strcmp(k, "right");
  // Tell the phone (once per press; holding an arrow repeats, which the phone doesn't need).
  if (!repeat || millis() - lastIrKeyAt > 600) sendLine(String("{\"t\":\"ir\",\"k\":\"") + k + "\"}");
  lastIrKey = k; lastIrKeyAt = millis();

  // Arrows drive directly from the remote (works with or without the phone) while held.
  if (isArrow) {
    float f = 0.8;
    if (!strcmp(k, "up"))    drive(f, f, 0);
    if (!strcmp(k, "down"))  drive(-f, -f, 0);
    if (!strcmp(k, "left"))  drive(-f * 0.7, f * 0.7, 0);
    if (!strcmp(k, "right")) drive(f * 0.7, -f * 0.7, 0);
    irDriveUntil = millis() + 250;   // keep going while the button is held (repeats every ~110 ms)
  } else if (!strcmp(k, "ok")) {
    stopMotors();
    irDriveUntil = 0;
  } else if (!phoneConnected) {
    beep(1800, 60);   // no phone: at least make a happy little noise
  }
}

// ================================================================
// Setup / loop
// ================================================================
void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.println("\nRobot Buddy body starting...");
  motorsBegin();
  stopMotors();
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
  analogReadResolution(12);
  IrReceiver.begin(IR_PIN, DISABLE_LED_FEEDBACK);
  bleBegin();
  beep(1200, 80); delay(85); beepStep(); delay(20); beep(1800, 120); delay(125); beepStep();
  Serial.println("Ready. Waiting for the phone.");
}

void loop() {
  uint32_t now = millis();
  drainRx();
  handleIr();
  servoStep();
  beepStep();

  // --- Safety: the phone went quiet -> stop (unless the IR remote is driving right now).
  bool irDriving = irDriveUntil && now < irDriveUntil;
  if (irDriveUntil && now >= irDriveUntil) { irDriveUntil = 0; stopMotors(); }
  if (driving && !irDriving && (!phoneConnected || now - lastHeartbeat > HEARTBEAT_TIMEOUT_MS)) {
    Serial.println("Heartbeat lost -> stop");
    stopMotors();
  }
  // --- Timed drive finished.
  if (driving && driveUntil && now >= driveUntil) stopMotors();

  // --- Don't drive off a table, and don't ram into things going forward.
  // Floor sensors are at the front: check going forward and while turning on the spot.
  bool goingForward = driving && (curL + curR) > -0.05 && (fabs(curL) + fabs(curR)) > 0.05;
  static uint32_t lastEdgeCheck = 0;
  bool checkEdge = now - lastEdgeCheck >= 20; if (checkEdge) lastEdgeCheck = now;
  if (goingForward && checkEdge && noFloorAhead()) {
    stopMotors();
    drive(-0.5, -0.5, 250);   // little back-off
    if (now - lastEdgeSend > 1000) { sendLine("{\"t\":\"edge\"}"); lastEdgeSend = now; }
  }

  // --- Telemetry.
  if (now - lastDistSend > 200) {
    lastDistSend = now;
    int d = readDistanceCm();
    // The phone decides what to do about obstacles (pushing blocks is part of the fun).
    if (d > 0 && (abs(d - lastDistance) >= 2 || now - lastDistFull > 1000)) {
      lastDistance = d; lastDistFull = now;
      sendLine(String("{\"t\":\"dist\",\"cm\":") + d + "}");
    }
  }
  // Say hello when the phone connects (and now and then after).
  static bool wasConnected = false;
  if (phoneConnected && (!wasConnected || now - lastBatSend > 30000)) {
    lastBatSend = now;
    sendLine(String("{\"t\":\"hello\",\"fw\":2,\"body\":\"") + SUIT_KIND + "\",\"caps\":[" + SUIT_CAPS + "]}");
  }
  if (!phoneConnected && wasConnected) stopMotors();
  wasConnected = phoneConnected;
}
