/*
  Robot Buddy (Scrappy) — body firmware v4 for the ACEBOTT ESP32 car.
  Board: ESP32-Max V1.1 + ACEBOTT-ESP32-Car-Shield-V2.0 (74HC595 direction + 2x L293DD, PWM on 19/23).

  The phone is the brain. This sketch:
    - talks to the phone over Bluetooth LE (Nordic UART service, one JSON object per line)
    - drives the 4 wheels tank-style, with a kick-start, a slow crawl and smooth ramps
    - runs 3 servos: pan (25, ultrasonic), front tool (26), rear tool (27)
        each with a home angle and limits stored on the board, one moving at a time,
        going limp 2 s after arriving unless told to hold
    - reads the ultrasonic sensor and the 3 floor sensors
    - reads the IR remote: arrows drive directly (fast), every key is also sent to the phone
    - keeps itself safe with no help from the phone:
        heartbeat stop, table-edge stop + lockout, picked-up stop, obstacle stop,
        reverse limit for phone-commanded moves, phone lockouts for the remote

  Arduino IDE (one time):
    - Boards Manager: "esp32 by Espressif Systems" version 3.3.13 (NOT 4.x: its Bluetooth library changed)
    - Library Manager: "IRremote" by Armin Joachimsmeyer
    - Board: ESP32 Dev Module. Hold BOOT at "Connecting..." if the upload stalls.
    - Serial Monitor at 115200 shows what it's doing.

  Phone -> car (JSON lines)
    {"c":"hb"}                                   heartbeat, every 400 ms
    {"c":"drive","l":-1..1,"r":-1..1,"ms":N}     wheels; ms 0 = until the next command
    {"c":"stop"}
    {"c":"servo","ch":"pan|front|rear","a":deg,"spd":deg_per_s,"hold":0|1}
    {"c":"relax"}                                all servos limp now
    {"c":"cal","ch":"front","home":deg,"min":deg,"max":deg,"up":deg}   save limits (up = "tool is up" angle)
    {"c":"speed","max":0.2..1}
    {"c":"mode","push":0|1,"trailer":0|1,"bench":0|1}   push = allow driving into things; bench = wheels in the air (test page)
    {"c":"lock","arrows":0|1}                    1 = ignore the remote's arrows (picked up, tipped, charging)
    {"c":"edge","on":0|1}                        table-edge stop on/off (dark carpet)
    {"c":"tune","kick":0..1,"run":0..1}          motor kick-start and lowest running power
    {"c":"beep","f":Hz,"ms":N}
    {"c":"loadtest","on":0|1}                    test V1: all servos + wheels working hard
  Car -> phone
    {"t":"hello","fw":4,"reset":"...","up":s,"servos":[...]}   on connect and every 30 s
    {"t":"dist","cm":N}            (-1 = no echo / unknown)
    {"t":"floor","l":N,"m":N,"r":N}  raw readings every 500 ms (for calibration)
    {"t":"ir","k":"up|down|left|right|ok|0-9|*|#"}
    {"t":"edge"}  {"t":"lifted","on":0|1}  {"t":"blocked","why":"lifted|edge|obstacle"}  {"t":"servo","ch":"front","a":deg}
*/

#include <Arduino.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>
#include <IRremote.hpp>
#include <Preferences.h>
#include <esp_system.h>

void sendLine(const String& s);

// ---------------- Pins ----------------
const int IR_PIN = 4, TRIG_PIN = 13, ECHO_PIN = 14, BUZZER_PIN = 33;
const int LINE_L_PIN = 35, LINE_M_PIN = 36, LINE_R_PIN = 39;   // floor sensors: high reading = no floor
const int SR_DATA = 5, SR_CLOCK = 18, SR_LATCH = 17, SR_EN = 16;
const int PWM_LEFT = 19, PWM_RIGHT = 23;

// PWM channels. Motors 0/1 (1 kHz). Servos 4/5/6 (50 Hz, all the same timer settings).
// Buzzer 8 (low-speed group, so changing its tone never disturbs a servo or motor).
const int CH_LEFT = 0, CH_RIGHT = 1, CH_SERVO0 = 4, CH_BUZZER = 8;

// Motor direction bits in the 74HC595 (worked out from ACEBOTT's own patterns, tested Dec 2026).
const uint8_t L_FWD = 0x80 | 0x20, L_BACK = 0x40 | 0x10;
const uint8_t R_FWD = 0x02 | 0x01, R_BACK = 0x04 | 0x08;
bool INVERT_LEFT = false, INVERT_RIGHT = false;   // flip here if a side runs backwards

// ---------------- Servos ----------------
const int SERVO_COUNT = 3;
const int SERVO_PINS[SERVO_COUNT] = { 25, 26, 27 };
const char* SERVO_NAMES[SERVO_COUNT] = { "pan", "front", "rear" };
// Defaults until calibrated from the parent menu. Pan: full sweep, faces forward at 90.
// Tools: a narrow, safe range around 90 until their real limits are set.
struct ServoCal { float home, minA, maxA, upA; };
ServoCal cal[SERVO_COUNT] = { { 90, 20, 160, 999 }, { 90, 60, 120, 999 }, { 90, 60, 120, 999 } };
float servoPos[SERVO_COUNT], servoTarget[SERVO_COUNT], servoSpeed[SERVO_COUNT] = { 120, 90, 90 };
bool servoAttached[SERVO_COUNT] = { false, false, false };
bool servoHold[SERVO_COUNT] = { false, false, false };
bool servoPending[SERVO_COUNT] = { false, false, false };   // has a move waiting
uint32_t servoArrivedAt[SERVO_COUNT] = { 0, 0, 0 };
int activeServo = -1;                                         // the one servo allowed to move right now
const uint32_t LIMP_AFTER_MS = 2000;
Preferences prefs;

// ---------------- Settings ----------------
const uint32_t HEARTBEAT_TIMEOUT_MS = 1200;
const int EDGE_THRESHOLD = 3900;          // 0-4095; above = no floor
const int OBSTACLE_CM = 8;
const float TOOL_UP_SPEED = 0.5;          // speed factor while a tool is raised
const float TRAILER_SPEED = 0.6;
const uint32_t PHONE_REVERSE_MAX_MS = 700;   // a reverse the robot does by itself: short and slow
const float PHONE_REVERSE_MAX_POWER = 0.5;
float maxSpeed = 0.7;
float KICK = 0.60, RUN_MIN = 0.38;        // kick-start power for 80 ms, then the lowest power that keeps turning
const uint32_t KICK_MS = 80;
const float RAMP_PER_S = 3.0;             // how fast power can change (full scale in ~0.33 s)

// ---------------- State ----------------
BLECharacteristic* txChar = nullptr;
volatile bool phoneConnected = false;
portMUX_TYPE rxMux = portMUX_INITIALIZER_UNLOCKED;
String rxQueue, rxBuffer;
uint32_t lastHeartbeat = 0;

float wantL = 0, wantR = 0;      // what we've been asked for (after limits)
float curL = 0, curR = 0;        // what the wheels are doing now (ramped)
uint32_t driveUntil = 0;
uint32_t kickUntilL = 0, kickUntilR = 0;
bool fromIr = false;             // current drive came from the remote
uint32_t irDriveUntil = 0;

bool edgeStopOn = true, pushMode = false, trailerMode = false, arrowsLocked = false;
bool edgeLock = false;           // after a table-edge stop: no forward until released + floor OK
uint32_t floorOkSince = 0;
bool lifted = false;
uint32_t allOffSince = 0;
int lastDistance = -1;
uint32_t lastDistRead = 0, lastDistSend = 0, lastFloorSend = 0, lastHello = 0;
bool loadTest = false;
bool benchMode = false;          // test bench: wheels in the air, so no picked-up / edge / obstacle stops
uint32_t loadTestPhaseAt = 0;
int loadTestPhase = 0;
const char* resetReason = "unknown";

// ================================================================
// Motors
// ================================================================
void shiftDir(uint8_t bits) {
  digitalWrite(SR_LATCH, LOW);
  shiftOut(SR_DATA, SR_CLOCK, MSBFIRST, bits);
  digitalWrite(SR_LATCH, HIGH);
}
void motorsBegin() {
  pinMode(SR_DATA, OUTPUT); pinMode(SR_CLOCK, OUTPUT); pinMode(SR_LATCH, OUTPUT); pinMode(SR_EN, OUTPUT);
  digitalWrite(SR_EN, LOW);
  ledcAttachChannel(PWM_LEFT, 1000, 10, CH_LEFT);
  ledcAttachChannel(PWM_RIGHT, 1000, 10, CH_RIGHT);
  shiftDir(0);
  ledcWrite(PWM_LEFT, 0); ledcWrite(PWM_RIGHT, 0);
}
// Power 0..1 -> duty. A wheel that has just started gets KICK for 80 ms, then RUN_MIN..1.
int dutyFor(float v, bool kicking) {
  float a = fabs(v);
  if (a <= 0.02) return 0;
  float p = RUN_MIN + (1.0 - RUN_MIN) * a;
  if (kicking && p < KICK) p = KICK;
  return (int)(constrain(p, 0, 1) * 1023);
}
uint8_t lastBits = 0xFF; int lastDutyL = -1, lastDutyR = -1;
void motorsWrite(float l, float r) {
  if (INVERT_LEFT) l = -l;
  if (INVERT_RIGHT) r = -r;
  uint32_t now = millis();
  uint8_t bits = 0;
  if (l > 0.02) bits |= L_FWD; else if (l < -0.02) bits |= L_BACK;
  if (r > 0.02) bits |= R_FWD; else if (r < -0.02) bits |= R_BACK;
  int dl = dutyFor(l, now < kickUntilL), dr = dutyFor(r, now < kickUntilR);
  if (bits != lastBits) { shiftDir(bits); lastBits = bits; }
  if (dl != lastDutyL) { ledcWrite(PWM_LEFT, dl); lastDutyL = dl; }
  if (dr != lastDutyR) { ledcWrite(PWM_RIGHT, dr); lastDutyR = dr; }
}
void hardStop() {           // safety stops skip the ramp
  wantL = wantR = curL = curR = 0;
  driveUntil = 0; irDriveUntil = 0; fromIr = false;
  motorsWrite(0, 0);
}
bool anyToolUp() {
  for (int i = 1; i < SERVO_COUNT; i++) if (cal[i].upA < 900 && (servoPos[i] >= cal[i].upA || servoTarget[i] >= cal[i].upA)) return true;
  return false;
}
float speedLimit() {
  float lim = maxSpeed;
  if (anyToolUp()) lim *= TOOL_UP_SPEED;
  if (trailerMode) lim = min(lim, TRAILER_SPEED);
  return lim;
}
// Ask for wheel power. Applies every limit; returns false if refused.
bool requestDrive(float l, float r, uint32_t ms, bool ir) {
  l = constrain(l, -1, 1); r = constrain(r, -1, 1);
  bool forward = (l + r) > 0.05;
  bool reverse = l < -0.02 && r < -0.02;
  if (lifted && !loadTest && !benchMode) { sendLine("{\"t\":\"blocked\",\"why\":\"lifted\"}"); return false; }
  if (forward && edgeLock && !benchMode) { sendLine("{\"t\":\"blocked\",\"why\":\"edge\"}"); return false; }
  if (forward && !pushMode && !loadTest && !benchMode && !anyToolUp() && lastDistance > 0 && lastDistance < OBSTACLE_CM) { sendLine("{\"t\":\"blocked\",\"why\":\"obstacle\"}"); return false; }
  if (reverse && !ir) {   // the robot backing up by itself: short and slow (no rear sensor)
    l = max(l, -PHONE_REVERSE_MAX_POWER); r = max(r, -PHONE_REVERSE_MAX_POWER);
    if (ms == 0 || ms > PHONE_REVERSE_MAX_MS) ms = PHONE_REVERSE_MAX_MS;
  }
  if (trailerMode) {      // gentle turns with a trailer
    float avg = (l + r) / 2;
    l = avg + (l - avg) * 0.6; r = avg + (r - avg) * 0.6;
  }
  float lim = speedLimit();
  wantL = l * lim; wantR = r * lim;
  driveUntil = ms > 0 ? millis() + ms : 0;
  fromIr = ir;
  return true;
}
uint32_t lastRamp = 0;
void rampStep() {
  uint32_t now = millis();
  float dt = (now - lastRamp) / 1000.0;
  if (dt < 0.01) return;
  lastRamp = now;
  float step = RAMP_PER_S * dt;
  float nl = curL + constrain(wantL - curL, -step, step);
  float nr = curR + constrain(wantR - curR, -step, step);
  // Direction flips go through zero; starting from rest gets a kick.
  if (fabs(curL) <= 0.02 && fabs(nl) > 0.02) kickUntilL = now + KICK_MS;
  if (fabs(curR) <= 0.02 && fabs(nr) > 0.02) kickUntilR = now + KICK_MS;
  curL = nl; curR = nr;
  motorsWrite(curL, curR);
}

// ================================================================
// Servos
// ================================================================
void servoWriteRaw(int i, float deg) {
  float us = 500 + (2400 - 500) * constrain(deg, 0, 180) / 180.0;
  ledcWrite(SERVO_PINS[i], (uint32_t)(us * 16384.0 / 20000.0));
}
void servoAttach(int i) {
  if (servoAttached[i]) return;
  ledcAttachChannel(SERVO_PINS[i], 50, 14, CH_SERVO0 + i);
  servoAttached[i] = true;
  servoWriteRaw(i, servoPos[i]);
}
void servoDetach(int i) {
  if (!servoAttached[i]) return;
  ledcDetach(SERVO_PINS[i]);
  servoAttached[i] = false;
}
void servoRelaxAll() {
  for (int i = 0; i < SERVO_COUNT; i++) { servoDetach(i); servoPending[i] = false; servoHold[i] = false; }
  activeServo = -1;
}
float clampAngle(int i, float a) { return constrain(a, cal[i].minA, cal[i].maxA); }
void servoCommand(int i, float a, float spd, bool hold) {
  servoTarget[i] = clampAngle(i, a);      // a newer command replaces the waiting one
  servoSpeed[i] = constrain(spd, 10, 400);
  servoHold[i] = hold;
  servoPending[i] = true;
}
void servoStep() {
  static uint32_t last = 0;
  uint32_t now = millis();
  float dt = (now - last) / 1000.0;
  if (dt < 0.02) return;
  last = now;
  if (loadTest) {                         // V1 test: everything moves at once, on purpose
    for (int i = 0; i < SERVO_COUNT; i++) {
      servoAttach(i);
      float span = cal[i].maxA - cal[i].minA;
      float a = cal[i].minA + span * (0.5 + 0.5 * sin(now / 700.0 + i * 2.0));
      servoPos[i] = a; servoWriteRaw(i, a);
    }
    return;
  }
  // Pick the next servo to move if none is moving.
  if (activeServo < 0) {
    for (int i = 0; i < SERVO_COUNT; i++) if (servoPending[i]) { activeServo = i; break; }
  }
  if (activeServo >= 0) {
    int i = activeServo;
    servoAttach(i);
    float diff = servoTarget[i] - servoPos[i];
    float maxStep = servoSpeed[i] * dt;
    if (fabs(diff) <= maxStep) {
      servoPos[i] = servoTarget[i];
      servoWriteRaw(i, servoPos[i]);
      servoPending[i] = false;
      servoArrivedAt[i] = now;
      activeServo = -1;
      sendLine(String("{\"t\":\"servo\",\"ch\":\"") + SERVO_NAMES[i] + "\",\"a\":" + (int)servoPos[i] + "}");
    } else {
      servoPos[i] += diff > 0 ? maxStep : -maxStep;
      servoWriteRaw(i, servoPos[i]);
    }
  }
  // Go limp after arriving, unless holding a load.
  for (int i = 0; i < SERVO_COUNT; i++) {
    if (servoAttached[i] && !servoPending[i] && i != activeServo && !servoHold[i] && now - servoArrivedAt[i] > LIMP_AFTER_MS) servoDetach(i);
  }
}
void loadCal() {
  prefs.begin("servo", true);
  for (int i = 0; i < SERVO_COUNT; i++) {
    String k = SERVO_NAMES[i];
    cal[i].home = prefs.getFloat((k + "h").c_str(), cal[i].home);
    cal[i].minA = prefs.getFloat((k + "n").c_str(), cal[i].minA);
    cal[i].maxA = prefs.getFloat((k + "x").c_str(), cal[i].maxA);
    cal[i].upA  = prefs.getFloat((k + "u").c_str(), cal[i].upA);
    servoPos[i] = servoTarget[i] = clampAngle(i, cal[i].home);
  }
  prefs.end();
}
void saveCal(int i) {
  prefs.begin("servo", false);
  String k = SERVO_NAMES[i];
  prefs.putFloat((k + "h").c_str(), cal[i].home);
  prefs.putFloat((k + "n").c_str(), cal[i].minA);
  prefs.putFloat((k + "x").c_str(), cal[i].maxA);
  prefs.putFloat((k + "u").c_str(), cal[i].upA);
  prefs.end();
}

// ================================================================
// Sensors
// ================================================================
int readDistanceCm() {
  digitalWrite(TRIG_PIN, LOW); delayMicroseconds(2);
  digitalWrite(TRIG_PIN, HIGH); delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);
  unsigned long us = pulseIn(ECHO_PIN, HIGH, 20000);   // ~3.4 m max, short wait
  if (us == 0) return -1;                               // unknown, not "clear"
  return (int)(us / 58);
}
int fl = 0, fm = 0, fr = 0;
int edgeHits = 0;
void readFloor() {
  fl = analogRead(LINE_L_PIN); fm = analogRead(LINE_M_PIN); fr = analogRead(LINE_R_PIN);
}

// ================================================================
// Buzzer
// ================================================================
uint32_t beepUntil = 0; bool buzzerReady = false;
void beep(int freq, int ms) {
  if (!buzzerReady) { ledcAttachChannel(BUZZER_PIN, 2000, 10, CH_BUZZER); buzzerReady = true; }
  ledcWriteTone(BUZZER_PIN, freq);
  beepUntil = millis() + ms;
}
void beepStep() { if (beepUntil && millis() >= beepUntil) { ledcWriteTone(BUZZER_PIN, 0); beepUntil = 0; } }

// ================================================================
// Talking to the phone
// ================================================================
void sendLine(const String& s) {
  Serial.println(String("-> ") + s);
  if (!phoneConnected || !txChar) return;
  String line = s + "\n";
  for (size_t i = 0; i < line.length(); i += 20) {
    String part = line.substring(i, min((size_t)line.length(), i + 20));
    txChar->setValue((uint8_t*)part.c_str(), part.length());
    txChar->notify();
    delay(3);
  }
}
String jsonStr(const String& j, const char* key) {
  String k = String("\"") + key + "\"";
  int i = j.indexOf(k); if (i < 0) return "";
  i = j.indexOf(':', i); if (i < 0) return "";
  i++; while (i < (int)j.length() && j[i] == ' ') i++;
  if (i < (int)j.length() && j[i] == '"') { int e = j.indexOf('"', i + 1); return j.substring(i + 1, e); }
  int e = i; while (e < (int)j.length() && j[e] != ',' && j[e] != '}') e++;
  return j.substring(i, e);
}
float jsonNum(const String& j, const char* key, float def) {
  String v = jsonStr(j, key); if (v.length() == 0) return def;
  return v.toFloat();
}
bool jsonHas(const String& j, const char* key) { return j.indexOf(String("\"") + key + "\"") >= 0; }
int servoIndex(const String& n) {
  for (int i = 0; i < SERVO_COUNT; i++) if (n == SERVO_NAMES[i]) return i;
  if (n == "neck") return 0;                      // old app name for the pan servo
  return -1;
}
void sendHello() {
  String s = String("{\"t\":\"hello\",\"fw\":4,\"reset\":\"") + resetReason + "\",\"up\":" + (millis() / 1000) + ",\"servos\":[";
  for (int i = 0; i < SERVO_COUNT; i++) {
    if (i) s += ",";
    s += String("{\"ch\":\"") + SERVO_NAMES[i] + "\",\"home\":" + (int)cal[i].home + ",\"min\":" + (int)cal[i].minA +
         ",\"max\":" + (int)cal[i].maxA + ",\"up\":" + (int)cal[i].upA + ",\"a\":" + (int)servoPos[i] + "}";
  }
  s += "]}";
  sendLine(s);
}

void handleCommand(const String& j) {
  String c = jsonStr(j, "c");
  lastHeartbeat = millis();
  if (c == "hb") return;
  Serial.println(String("<- ") + j);
  if (c == "drive") {
    requestDrive(jsonNum(j, "l", 0), jsonNum(j, "r", 0), (uint32_t)jsonNum(j, "ms", 0), false);
  } else if (c == "stop") {
    wantL = wantR = 0; driveUntil = 0;                 // ramped stop
  } else if (c == "servo") {
    int i = servoIndex(jsonStr(j, "ch"));
    if (i >= 0) servoCommand(i, jsonNum(j, "a", cal[i].home), jsonNum(j, "spd", 90), jsonNum(j, "hold", 0) != 0);
  } else if (c == "relax") {
    servoRelaxAll();
  } else if (c == "cal") {
    int i = servoIndex(jsonStr(j, "ch"));
    if (i >= 0) {
      if (jsonHas(j, "min")) cal[i].minA = constrain(jsonNum(j, "min", cal[i].minA), 0, 180);
      if (jsonHas(j, "max")) cal[i].maxA = constrain(jsonNum(j, "max", cal[i].maxA), 0, 180);
      if (cal[i].maxA < cal[i].minA) { float t = cal[i].maxA; cal[i].maxA = cal[i].minA; cal[i].minA = t; }
      if (jsonHas(j, "home")) cal[i].home = jsonNum(j, "home", cal[i].home);
      cal[i].home = clampAngle(i, cal[i].home);
      if (jsonHas(j, "up")) cal[i].upA = jsonNum(j, "up", cal[i].upA);
      saveCal(i);
      sendHello();
    }
  } else if (c == "speed") {
    maxSpeed = constrain(jsonNum(j, "max", 0.7), 0.2, 1.0);
  } else if (c == "mode") {
    if (jsonHas(j, "push")) pushMode = jsonNum(j, "push", 0) != 0;
    if (jsonHas(j, "trailer")) trailerMode = jsonNum(j, "trailer", 0) != 0;
    if (jsonHas(j, "bench")) { benchMode = jsonNum(j, "bench", 0) != 0; if (benchMode) { lifted = false; edgeLock = false; } }
  } else if (c == "lock") {
    arrowsLocked = jsonNum(j, "arrows", 0) != 0;
    if (arrowsLocked && fromIr) hardStop();
  } else if (c == "edge") {
    edgeStopOn = jsonNum(j, "on", 1) != 0;
  } else if (c == "tune") {
    KICK = constrain(jsonNum(j, "kick", KICK), 0.3, 1.0);
    RUN_MIN = constrain(jsonNum(j, "run", RUN_MIN), 0.15, 0.9);
  } else if (c == "beep") {
    beep((int)jsonNum(j, "f", 1500), (int)jsonNum(j, "ms", 100));
  } else if (c == "loadtest") {
    bool on = jsonNum(j, "on", 0) != 0;
    if (on && !loadTest) { loadTestPhase = 3; loadTestPhaseAt = 0; }   // only a fresh start resets the sequence
    loadTest = on;
    if (!loadTest) { hardStop(); for (int i = 0; i < SERVO_COUNT; i++) servoCommand(i, cal[i].home, 90, false); }
  }
}

class RxCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic* ch) override {
    String v = ch->getValue();
    portENTER_CRITICAL(&rxMux); rxQueue += v; portEXIT_CRITICAL(&rxMux);
  }
};
class ServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer* s) override { phoneConnected = true; lastHeartbeat = millis(); }
  void onDisconnect(BLEServer* s) override { phoneConnected = false; BLEDevice::startAdvertising(); }
};
#define SERVICE_UUID "6e400001-b5a3-f393-e0a9-e50e24dcca9e"
#define RX_UUID      "6e400002-b5a3-f393-e0a9-e50e24dcca9e"
#define TX_UUID      "6e400003-b5a3-f393-e0a9-e50e24dcca9e"
void bleBegin() {
  uint64_t mac = ESP.getEfuseMac();
  char name[24];
  snprintf(name, sizeof(name), "RobotBuddy-%04X", (uint16_t)(mac >> 32));   // stays RobotBuddy-E0BE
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
  portENTER_CRITICAL(&rxMux); chunk = rxQueue; rxQueue = ""; portEXIT_CRITICAL(&rxMux);
  if (chunk.length() == 0) return;
  rxBuffer += chunk;
  int nl;
  while ((nl = rxBuffer.indexOf('\n')) >= 0) {
    String line = rxBuffer.substring(0, nl);
    rxBuffer = rxBuffer.substring(nl + 1);
    line.trim();
    if (line.length()) handleCommand(line);
  }
  if (rxBuffer.length() > 512) rxBuffer = "";
}

// ================================================================
// IR remote (21-key NEC; some library versions report the bits reversed)
// ================================================================
struct IrKey { uint8_t code; const char* name; };
const IrKey IR_KEYS[] = {
  {0x46, "up"}, {0x15, "down"}, {0x44, "left"}, {0x43, "right"}, {0x40, "ok"},
  {0x16, "1"}, {0x19, "2"}, {0x0D, "3"}, {0x0C, "4"}, {0x18, "5"}, {0x5E, "6"},
  {0x08, "7"}, {0x1C, "8"}, {0x5A, "9"}, {0x52, "0"}, {0x42, "*"}, {0x4A, "#"},
};
uint8_t reverseBits(uint8_t b) {
  b = (b & 0xF0) >> 4 | (b & 0x0F) << 4; b = (b & 0xCC) >> 2 | (b & 0x33) << 2; b = (b & 0xAA) >> 1 | (b & 0x55) << 1;
  return b;
}
const char* irName(uint8_t code) {
  for (auto& k : IR_KEYS) if (k.code == code) return k.name;
  uint8_t rc = reverseBits(code);
  for (auto& k : IR_KEYS) if (k.code == rc) return k.name;
  return nullptr;
}
uint32_t lastIrKeyAt = 0; const char* lastIrKey = nullptr;
bool irArrowHeld() { return irDriveUntil && millis() < irDriveUntil; }
void handleIr() {
  if (!IrReceiver.decode()) return;
  uint8_t code = IrReceiver.decodedIRData.command;
  bool repeat = IrReceiver.decodedIRData.flags & IRDATA_FLAGS_IS_REPEAT;
  IrReceiver.resume();
  const char* k = irName(code);
  if (!k && repeat) k = lastIrKey;
  if (!k) { Serial.printf("IR unknown code 0x%02X\n", code); return; }
  bool isArrow = !strcmp(k, "up") || !strcmp(k, "down") || !strcmp(k, "left") || !strcmp(k, "right");
  if (!repeat || millis() - lastIrKeyAt > 600) sendLine(String("{\"t\":\"ir\",\"k\":\"") + k + "\"}");
  lastIrKey = k; lastIrKeyAt = millis();
  if (isArrow) {
    if (arrowsLocked) return;
    float f = 0.8; bool ok = true;
    if (!strcmp(k, "up"))    ok = requestDrive(f, f, 0, true);
    if (!strcmp(k, "down"))  ok = requestDrive(-f * 0.7, -f * 0.7, 0, true);
    if (!strcmp(k, "left"))  ok = requestDrive(-f * 0.7, f * 0.7, 0, true);
    if (!strcmp(k, "right")) ok = requestDrive(f * 0.7, -f * 0.7, 0, true);
    if (ok) irDriveUntil = millis() + 250;     // keeps going while held (repeats every ~110 ms)
  } else if (!strcmp(k, "ok")) {
    hardStop();
  } else if (!phoneConnected) {
    beep(1800, 60);
  }
}

// ================================================================
// Safety
// ================================================================
void safetyStep() {
  uint32_t now = millis();
  bool driving = fabs(wantL) > 0.02 || fabs(wantR) > 0.02 || fabs(curL) > 0.02 || fabs(curR) > 0.02;

  // Phone went quiet: stop (the remote can still drive on its own).
  if (driving && !fromIr && (!phoneConnected || now - lastHeartbeat > HEARTBEAT_TIMEOUT_MS)) {
    Serial.println("Heartbeat lost -> stop"); hardStop();
  }
  // Remote arrow released.
  if (fromIr && irDriveUntil && now >= irDriveUntil) { irDriveUntil = 0; wantL = wantR = 0; fromIr = false; }
  // Timed move finished.
  if (driveUntil && now >= driveUntil) { wantL = wantR = 0; driveUntil = 0; }

  // Floor sensors, every 20 ms.
  static uint32_t lastFloor = 0;
  if (now - lastFloor >= 20) {
    lastFloor = now;
    readFloor();
    int off = (fl > EDGE_THRESHOLD) + (fm > EDGE_THRESHOLD) + (fr > EDGE_THRESHOLD);
    // Picked up: all three see nothing for 100 ms, whichever way it was moving.
    if (off == 3) { if (!allOffSince) allOffSince = now; } else allOffSince = 0;
    bool nowLifted = allOffSince && now - allOffSince >= 100;
    if (loadTest || benchMode) nowLifted = false;   // wheels are in the air on purpose
    if (nowLifted != lifted) {
      lifted = nowLifted;
      if (lifted) { hardStop(); for (int i = 0; i < SERVO_COUNT; i++) servoDetach(i); }
      sendLine(String("{\"t\":\"lifted\",\"on\":") + (lifted ? 1 : 0) + "}");
    }
    // Table edge going forward: 2 of 3 sensors, 3 readings in a row.
    bool goingForward = (curL + curR) > 0.05 || (wantL + wantR) > 0.05;
    edgeHits = (edgeStopOn && !lifted && !loadTest && !benchMode && goingForward && off >= 2) ? edgeHits + 1 : 0;
    if (edgeHits >= 3) {
      edgeHits = 0;
      hardStop();
      edgeLock = true; floorOkSince = 0;
      sendLine("{\"t\":\"edge\"}");
      delay(150);                                   // let it settle, then back off slowly ~5 cm
      requestDrive(-0.45, -0.45, 350, false);
    }
    // Lockout clears once the arrow is released and the floor has read normal for 300 ms.
    if (edgeLock) {
      if (off == 0) { if (!floorOkSince) floorOkSince = now; } else floorOkSince = 0;
      if (floorOkSince && now - floorOkSince >= 300 && !irArrowHeld() && wantL <= 0.02 && wantR <= 0.02) edgeLock = false;
    }
  }

  // Distance: every 100 ms while going forward, else every 250 ms.
  bool fwd = (wantL + wantR) > 0.05;
  if (now - lastDistRead >= (fwd ? 100u : 250u)) {
    lastDistRead = now;
    int d = readDistanceCm();
    lastDistance = d;
    if (fwd && !pushMode && !loadTest && !benchMode && !anyToolUp() && d > 0 && d < OBSTACLE_CM) { hardStop(); sendLine("{\"t\":\"blocked\",\"why\":\"obstacle\"}"); }
    if (now - lastDistSend >= 200) { lastDistSend = now; sendLine(String("{\"t\":\"dist\",\"cm\":") + d + "}"); }
  }
}

void loadTestStep() {
  if (!loadTest) return;
  uint32_t now = millis();
  if (now - loadTestPhaseAt < 1500) return;
  loadTestPhaseAt = now;
  loadTestPhase = (loadTestPhase + 1) % 4;
  lastHeartbeat = now;   // the test drives itself
  float p = 0.8;
  if (loadTestPhase == 0) { wantL = p; wantR = p; }
  if (loadTestPhase == 1) { wantL = -p; wantR = -p; }
  if (loadTestPhase == 2) { wantL = p; wantR = -p; }
  if (loadTestPhase == 3) { wantL = -p; wantR = p; }
  driveUntil = 0; fromIr = false;
}

const char* reasonName(esp_reset_reason_t r) {
  switch (r) {
    case ESP_RST_POWERON: return "power-on";
    case ESP_RST_BROWNOUT: return "BROWNOUT";
    case ESP_RST_SW: return "software";
    case ESP_RST_PANIC: return "crash";
    case ESP_RST_INT_WDT: case ESP_RST_TASK_WDT: case ESP_RST_WDT: return "watchdog";
    case ESP_RST_EXT: return "reset-button";
    default: return "other";
  }
}

// ================================================================
void setup() {
  Serial.begin(115200);
  delay(200);
  resetReason = reasonName(esp_reset_reason());
  Serial.printf("\nRobot Buddy body v4 starting (last reset: %s)\n", resetReason);
  motorsBegin();
  pinMode(TRIG_PIN, OUTPUT); pinMode(ECHO_PIN, INPUT);
  analogReadResolution(12);
  loadCal();
  IrReceiver.begin(IR_PIN, DISABLE_LED_FEEDBACK);
  bleBegin();
  beep(1200, 80); delay(85); beepStep(); delay(20); beep(1800, 120); delay(125); beepStep();
  Serial.println("Ready. Waiting for the phone.");
}

void loop() {
  uint32_t now = millis();
  drainRx();
  handleIr();
  loadTestStep();
  safetyStep();
  rampStep();
  servoStep();
  beepStep();
  if (now - lastFloorSend >= 500) {
    lastFloorSend = now;
    sendLine(String("{\"t\":\"floor\",\"l\":") + fl + ",\"m\":" + fm + ",\"r\":" + fr + "}");
  }
  static bool wasConnected = false;
  if (phoneConnected && (!wasConnected || now - lastHello > 30000)) { lastHello = now; sendHello(); }
  if (!phoneConnected && wasConnected && !fromIr) hardStop();
  wasConnected = phoneConnected;
}
