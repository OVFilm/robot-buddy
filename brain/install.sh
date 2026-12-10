#!/data/data/com.termux/files/usr/bin/bash
# Robot Buddy brain: one-time install in Termux on the robot's phone.
#  - installs the offline brain engine (llama.cpp) and the chosen brain (Llama 3.2 1B, about 800 MB)
#  - installs the offline ears (whisper.cpp + Whisper base.en, about 60 MB): accurate hearing, even for a 5-year-old
#  - keeps both running (restarts them if they ever stop)
#  - with the Termux:Boot app installed: starts the brain and opens the robot whenever the phone turns on
# Run again any time to update. Nothing here talks to the internet once it's installed.

set -u
DIR="$HOME/robot-brain"; MD="$DIR/models"
mkdir -p "$MD" "$HOME/.termux/boot"
say() { printf '\n\033[1;36m%s\033[0m\n' "$*"; }

say "Robot Buddy brain install"
termux-wake-lock 2>/dev/null || true

say "1/5 Brain engine"
yes | pkg upgrade -y -o Dpkg::Options::=--force-confnew >/dev/null 2>&1
pkg install -y llama-cpp curl >/dev/null 2>&1 || pkg install -y llama-cpp curl
command -v llama-server >/dev/null || { echo "The brain engine didn't install. Send Claude a screenshot."; exit 1; }

say "2/5 Brain (Llama 3.2 1B)"
MODEL="$MD/llama1b.gguf"
if [ ! -s "$MODEL" ] || [ -f "$MODEL.part" ]; then
  touch "$MODEL.part"
  curl -L --fail -C - --retry 5 --progress-bar -o "$MODEL" "https://huggingface.co/bartowski/Llama-3.2-1B-Instruct-GGUF/resolve/main/Llama-3.2-1B-Instruct-Q4_K_M.gguf" && rm -f "$MODEL.part"
fi
[ -f "$MODEL.part" ] && { echo "Download didn't finish. Run this script again on Wi-Fi."; exit 1; }
echo "$MODEL" > "$DIR/model.txt"
# Free the space used by the speed test's other brains (keep them if you want to experiment).
for f in qwen0.5b gemma2b; do rm -f "$MD/$f.gguf"; done

say "3/5 Ears (Whisper). Building takes about 5-10 minutes the first time."
EARS="$DIR/whisper.cpp"
pkg install -y git cmake clang make >/dev/null 2>&1 || pkg install -y git cmake clang make
if [ ! -d "$EARS/.git" ]; then git clone --depth 1 https://github.com/ggml-org/whisper.cpp "$EARS"; else (cd "$EARS" && git pull --ff-only >/dev/null 2>&1); fi
( cd "$EARS" && cmake -B build -DCMAKE_BUILD_TYPE=Release -DWHISPER_BUILD_TESTS=OFF >/dev/null && cmake --build build -j4 --target whisper-server >/dev/null ) \
  || { echo "The ears didn't build. Send Claude a screenshot of the lines above."; }
WBIN="$EARS/build/bin/whisper-server"
WMODEL="$MD/whisper-base.en.bin"
if [ ! -s "$WMODEL" ] || [ -f "$WMODEL.part" ]; then
  touch "$WMODEL.part"
  curl -L --fail -C - --retry 5 --progress-bar -o "$WMODEL" "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en-q5_1.bin" \
    || { rm -f "$WMODEL"; curl -L --fail --retry 5 --progress-bar -o "$WMODEL" "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en.bin"; } && rm -f "$WMODEL.part"
fi
[ -x "$WBIN" ] && [ -s "$WMODEL" ] && echo "Ears ready." || echo "Ears not ready (the robot still works with its basic ears)."

say "4/5 Keep-running script"
cat > "$DIR/start.sh" <<'EOS'
#!/data/data/com.termux/files/usr/bin/bash
# Starts the robot's brain and ears, and restarts them if they ever stop.
termux-wake-lock 2>/dev/null
DIR="$HOME/robot-brain"
pkill -f llama-server 2>/dev/null; pkill -f whisper-server 2>/dev/null; sleep 1
WBIN="$DIR/whisper.cpp/build/bin/whisper-server"; WMODEL="$DIR/models/whisper-base.en.bin"
if [ -x "$WBIN" ] && [ -s "$WMODEL" ]; then
  ( while true; do
      "$WBIN" -m "$WMODEL" -t 4 -nt -l en --host 127.0.0.1 --port 8081 >>"$DIR/ears.log" 2>&1
      echo "$(date) ears stopped, restarting" >>"$DIR/ears.log"
      tail -c 100000 "$DIR/ears.log" > "$DIR/ears.log.tmp" && mv "$DIR/ears.log.tmp" "$DIR/ears.log"
      sleep 3
    done ) &
fi
while true; do
  MODEL=$(cat "$DIR/model.txt")
  llama-server -m "$MODEL" -t 4 -c 6144 -np 2 --host 127.0.0.1 --port 8080 >>"$DIR/server.log" 2>&1
  echo "$(date) brain stopped, restarting" >>"$DIR/server.log"
  tail -c 200000 "$DIR/server.log" > "$DIR/server.log.tmp" && mv "$DIR/server.log.tmp" "$DIR/server.log"
  sleep 3
done
EOS
chmod +x "$DIR/start.sh"
# Shortcut: type "robot" in Termux to (re)start the brain by hand.
grep -q "alias robot=" "$HOME/.bashrc" 2>/dev/null || echo "alias robot='nohup \$HOME/robot-brain/start.sh >/dev/null 2>&1 &'" >> "$HOME/.bashrc"

say "5/5 Start on boot"
cat > "$HOME/.termux/boot/robot-buddy.sh" <<'EOS'
#!/data/data/com.termux/files/usr/bin/bash
# Runs when the phone turns on (needs the Termux:Boot app, opened once).
nohup "$HOME/robot-brain/start.sh" >/dev/null 2>&1 &
sleep 25
# Open the robot (the installed app catches this address).
am start -a android.intent.action.VIEW -d "https://ovfilm.github.io/robot-buddy/" >/dev/null 2>&1
EOS
chmod +x "$HOME/.termux/boot/robot-buddy.sh"

nohup "$DIR/start.sh" >/dev/null 2>&1 &
sleep 2
for i in $(seq 1 60); do curl -s http://127.0.0.1:8080/health | grep -q ok && break; sleep 1; done
if curl -s http://127.0.0.1:8080/health | grep -q ok; then
  say "Done. The brain is running."
else
  say "Installed, still loading. Give it a minute."
fi
if curl -s http://127.0.0.1:8081/health | grep -q ok; then say "The ears are running."; else echo "(Ears still starting, or not installed.)"; fi
cat <<'EOT'
Last steps:
  1. Install "Termux:Boot" from F-Droid (same place you got Termux), open it once, then close it.
  2. Settings -> Apps -> Termux -> Battery -> Unrestricted (so Android never stops the brain).
  3. Open the Robot app. Within a few seconds the parent menu status shows Brain: ready and Ears: Whisper.
From now on, turning the phone on starts the brain and opens the robot.
If you ever need to restart the brain by hand: open Termux and type  robot
EOT
