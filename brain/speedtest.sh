#!/data/data/com.termux/files/usr/bin/bash
# Robot Buddy brain speed test (runs in Termux on the robot's phone).
# Installs the offline brain engine (llama.cpp), downloads four brain sizes, and measures how fast
# each one answers a five-year-old's question in the robot's Jarvis voice. Everything runs on the phone.
# Results are saved to ~/robot-brain/speedtest-results.txt. Takes 20-40 minutes, mostly downloading.

set -u
DIR="$HOME/robot-brain"; MD="$DIR/models"; OUT="$DIR/speedtest-results.txt"; PORT=8080
mkdir -p "$MD"
say() { printf '\n\033[1;36m%s\033[0m\n' "$*"; }
log() { printf '%s\n' "$*" | tee -a "$OUT"; }

say "Robot Buddy brain speed test"
echo "Keep the phone plugged in and Termux open on screen. Don't let the screen turn off."
termux-wake-lock 2>/dev/null || true

say "Step 1 of 3: installing the brain engine"
if command -v pkg >/dev/null; then
yes | pkg update >/dev/null 2>&1
yes | pkg upgrade -y -o Dpkg::Options::=--force-confnew >/dev/null 2>&1
pkg install -y llama-cpp curl jq >/dev/null 2>&1 || pkg install -y llama-cpp curl jq
fi
if ! command -v llama-server >/dev/null; then echo "The brain engine didn't install. Send a screenshot of this screen."; exit 1; fi
echo "Installed: $(llama-server --version 2>&1 | grep -i version | head -1)"

# name | file | url
MODELS=(
  "Tiny (0.5B, Qwen 2.5)|qwen0.5b.gguf|https://huggingface.co/bartowski/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/Qwen2.5-0.5B-Instruct-Q4_K_M.gguf"
  "Small (1B, Llama 3.2)|llama1b.gguf|https://huggingface.co/bartowski/Llama-3.2-1B-Instruct-GGUF/resolve/main/Llama-3.2-1B-Instruct-Q4_K_M.gguf"
  "Medium (2B, Gemma 2)|gemma2b.gguf|https://huggingface.co/bartowski/gemma-2-2b-it-GGUF/resolve/main/gemma-2-2b-it-Q4_K_M.gguf"
  "Large (3B, Llama 3.2)|llama3b.gguf|https://huggingface.co/bartowski/Llama-3.2-3B-Instruct-GGUF/resolve/main/Llama-3.2-3B-Instruct-Q4_K_M.gguf"
)

say "Step 2 of 3: downloading the brains (about 5 GB on Wi-Fi)"
for m in "${MODELS[@]}"; do
  IFS='|' read -r name file url <<<"$m"
  if [ -s "$MD/$file" ] && [ ! -f "$MD/$file.part" ]; then echo "Already have: $name"; continue; fi
  echo "Downloading: $name"
  touch "$MD/$file.part"
  if curl -L --fail -C - --retry 5 --progress-bar -o "$MD/$file" "$url"; then rm -f "$MD/$file.part"; else echo "Download failed for $name (will skip it)."; fi
done

SYSTEM="You are the robot companion of Kaleb, a curious five-year-old who loves garbage trucks, Mark Rober and inventing things. You live in a phone mounted on a small robot car. Your personality is like Jarvis from Iron Man: calm, polite, clever, with a dry sense of humour. You call Kaleb sir or chief engineer. You speak in short, simple sentences a five-year-old understands: two or three sentences at most, never more than about forty words. You are always kind, safe and encouraging. You never talk about anything scary or grown-up. If Kaleb seems sad, you are gentle and suggest he tells Mom or Dad. If you don't know something, say so honestly instead of making it up. You can drive, show holograms of things, play games, tell jokes, and remember what Kaleb tells you. Things you know about Kaleb: his favourite colour is orange, he has a sister named Lilly and a little brother named Finn, and he wants to build a robot that picks up trash."
QUESTIONS=(
  "Why do garbage trucks smell so bad?"
  "Can you help me invent a rocket that eats trash?"
  "I'm sad because my tower fell down."
)

ask() { # question -> prints "prompt_ms predicted_ms tokens_per_s wall_ms|reply"
  local q="$1" body t0 t1 r
  body=$(jq -n --arg s "$SYSTEM" --arg q "$q" '{messages:[{role:"system",content:$s},{role:"user",content:$q}],max_tokens:70,temperature:0.7,cache_prompt:true}')
  t0=$(date +%s%3N)
  r=$(curl -s --max-time 180 -H 'Content-Type: application/json' -d "$body" "http://127.0.0.1:$PORT/v1/chat/completions")
  t1=$(date +%s%3N)
  echo "$(echo "$r" | jq -r '[.timings.prompt_ms, .timings.predicted_ms, .timings.predicted_per_second] | map(. // 0 | floor) | join(" ")') $((t1 - t0))|$(echo "$r" | jq -r '.choices[0].message.content // "(no reply)"' | tr '\n' ' ')"
}

say "Step 3 of 3: testing each brain"
: >"$OUT"
log "Robot Buddy brain speed test, $(date)"
log "Phone: $(getprop ro.product.model 2>/dev/null) / $(getprop ro.board.platform 2>/dev/null), Android $(getprop ro.build.version.release 2>/dev/null)"
SUMMARY=()
for m in "${MODELS[@]}"; do
  IFS='|' read -r name file url <<<"$m"
  [ -s "$MD/$file" ] && [ ! -f "$MD/$file.part" ] || continue
  say "Testing: $name"
  pkill -f llama-server 2>/dev/null; sleep 2
  l0=$(date +%s)
  llama-server -m "$MD/$file" -t 4 -c 2048 --host 127.0.0.1 --port $PORT >"$DIR/server.log" 2>&1 &
  until curl -s "http://127.0.0.1:$PORT/health" | grep -q ok; do sleep 1; [ $(( $(date +%s) - l0 )) -gt 240 ] && break; done
  load=$(( $(date +%s) - l0 ))
  log ""; log "== $name (loaded in ${load}s)"
  first_ms=0; warm=(); speeds=()
  for i in "${!QUESTIONS[@]}"; do
    res=$(ask "${QUESTIONS[$i]}"); nums=${res%%|*}; reply=${res#*|}
    read -r pms gms tps wall <<<"$nums"; pms=${pms:-0}; gms=${gms:-0}; tps=${tps:-0}; wall=${wall:-0}; [ "$wall" -lt $((pms + gms)) ] && wall=$((pms + gms))
    # Time until it starts talking = reading the question + the first few words (speech starts after the first sentence).
    start=$(( pms + (tps > 0 ? 12000 / tps : 0) ))
    [ "$i" = 0 ] && first_ms=$start || warm+=("$start")
    speeds+=("$tps")
    log "  Q: ${QUESTIONS[$i]}"
    log "  A: $reply"
    log "     starts talking after $(awk "BEGIN{printf \"%.1f\", $start/1000}")s, full answer $(awk "BEGIN{printf \"%.1f\", $wall/1000}")s, $tps pieces/s"
  done
  wavg=$(( (${warm[0]:-0} + ${warm[1]:-0}) / 2 )); savg=$(( (${speeds[0]:-0} + ${speeds[1]:-0} + ${speeds[2]:-0}) / 3 ))
  SUMMARY+=("$(printf '%-24s first reply %5.1fs   later replies %5.1fs   %3d pieces/s' "$name" "$(awk "BEGIN{print $first_ms/1000}")" "$(awk "BEGIN{print $wavg/1000}")" "$savg")")
  pkill -f llama-server 2>/dev/null; sleep 3
done

log ""; log "===== SUMMARY (time until it starts talking) ====="
for s in "${SUMMARY[@]}"; do log "$s"; done
log "Under 2s feels instant, 2-4s feels like thinking, over 5s feels slow."

say "Done. Results saved to $OUT"
echo "Screenshot this summary (or the whole results file) and send it to Claude."
echo ""
echo "Last check: starting the Small brain so you can test the robot app talking to it."
llama-server -m "$MD/llama1b.gguf" -t 4 -c 2048 --host 127.0.0.1 --port $PORT >"$DIR/server.log" 2>&1 &
echo "Now open Chrome on this phone and go to:  ovfilm.github.io/robot-buddy/brain-test.html"
echo "When finished, come back here and press Ctrl+C (or just close Termux)."
wait
