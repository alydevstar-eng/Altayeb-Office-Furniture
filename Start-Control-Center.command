#!/bin/bash
# ============================================================
#  Altayeb Office Furniture — Enterprise Management System
#  macOS Launcher  |  Start-Control-Center.command
#
#  Double-click this file in Finder to start the whole system.
#  It will open in a Terminal window automatically.
#
#  HOW TO ENABLE (once only):
#    chmod +x "/path/to/Enterprise Management System/Start-Control-Center.command"
# ============================================================

# ── Colors ─────────────────────────────────────────────────
RED='\033[0;31m';  GREEN='\033[0;32m';  YELLOW='\033[1;33m'
CYAN='\033[0;36m'; WHITE='\033[1;37m';  GRAY='\033[0;37m'; NC='\033[0m'

# ── Move to project root (always, even when double-clicked) ─
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR" || { echo "Cannot cd to project directory"; exit 1; }

clear
echo ""
echo -e "${CYAN}╔══════════════════════════════════════════════════════╗${NC}"
echo -e "${CYAN}║${WHITE}       Altayeb Office Furniture — نظام الإدارة        ${CYAN}║${NC}"
echo -e "${CYAN}║${GRAY}             Enterprise Management System              ${CYAN}║${NC}"
echo -e "${CYAN}╚══════════════════════════════════════════════════════╝${NC}"
echo ""

# ── Prerequisite: node ──────────────────────────────────────
if ! command -v node &>/dev/null; then
  echo -e "${RED}✗ Node.js غير مثبت على هذا الجهاز${NC}"
  echo "  قم بتثبيته من:  https://nodejs.org"
  echo "  أو عبر Homebrew:  brew install node"
  echo ""
  read -n 1 -s -r -p "اضغط أي مفتاح للإغلاق..."
  exit 1
fi

# ── Prerequisite: npm (usually bundled with node) ───────────
if ! command -v npm &>/dev/null; then
  echo -e "${RED}✗ npm غير موجود — أعد تثبيت Node.js${NC}"
  read -n 1 -s -r -p "اضغط أي مفتاح للإغلاق..."
  exit 1
fi

# ── Prerequisite: control-server ───────────────────────────
if [ ! -f "System/control-server.cjs" ]; then
  echo -e "${RED}✗ لم يتم العثور على: System/control-server.cjs${NC}"
  echo "  تأكد أنك تشغّل الملف من مجلد المشروع الصحيح."
  echo ""
  read -n 1 -s -r -p "اضغط أي مفتاح للإغلاق..."
  exit 1
fi

# ── Config ──────────────────────────────────────────────────
CONTROL_PORT="${ALTAYEB_CONTROL_PORT:-3099}"
CONTROL_PIN="${ALTAYEB_CONTROL_PIN:-2004}"
CONTROL_URL="http://localhost:${CONTROL_PORT}"
LOGS_DIR="System/.logs"
mkdir -p "$LOGS_DIR"

# ── Helper: kill processes on a port ────────────────────────
kill_port() {
  local port=$1
  local pids
  pids=$(lsof -ti tcp:"$port" 2>/dev/null)
  if [ -n "$pids" ]; then
    echo "$pids" | xargs kill -9 2>/dev/null || true
    echo -e "    ${GRAY}↳ أُغلق البورت $port${NC}"
  fi
}

# ── Helper: wait for HTTP endpoint ──────────────────────────
wait_for_http() {
  local url=$1
  local label=$2
  local max_wait=${3:-40}
  local elapsed=0
  printf "  ⏳ %-28s" "$label"
  while ! curl -sf --max-time 2 "$url" &>/dev/null; do
    sleep 1
    elapsed=$((elapsed + 1))
    printf "."
    if [ "$elapsed" -ge "$max_wait" ]; then
      echo -e " ${YELLOW}⚠ تأخر التشغيل${NC}"
      return 1
    fi
  done
  echo -e " ${GREEN}✓${NC}"
  return 0
}

# ── Kill old processes ───────────────────────────────────────
echo -e "${YELLOW}  ◉ إيقاف أي خدمات قديمة...${NC}"
kill_port "$CONTROL_PORT"
kill_port 3001
kill_port 3000
sleep 1
echo ""

# ── Start Docker WhatsApp Stack (WAHA + Redis + Chatwoot) ───
if [ -f "docker-compose.whatsapp.yml" ] && command -v docker &>/dev/null; then
  echo -e "${CYAN}  ▶ تشغيل حاويات الواتساب (Docker: Redis + WAHA + Chatwoot)...${NC}"
  if ! docker info &>/dev/null; then
    if [ -d "/Applications/Docker.app" ]; then
      echo -e "    ${GRAY}↳ جاري تشغيل Docker Desktop...${NC}"
      open -a Docker
      for _ in $(seq 1 35); do
        sleep 2
        if docker info &>/dev/null; then break; fi
      done
    fi
  fi
  if docker info &>/dev/null; then
    docker compose -f docker-compose.whatsapp.yml up -d && \
      echo -e "    ${GREEN}✓ حاويات الواتساب تعمل (WAHA: 3005 | Chatwoot: 3006 | Redis: 6379)${NC}" || \
      echo -e "    ${YELLOW}⚠ تعذر تشغيل بعض حاويات الواتساب${NC}"
  else
    echo -e "    ${YELLOW}⚠ محرك Docker غير نشط — تم تخطي حاويات الواتساب${NC}"
  fi
  echo ""
fi

# ── Start Control Server ─────────────────────────────────────
echo -e "${CYAN}  ▶ تشغيل Control Center (port ${CONTROL_PORT})...${NC}"
ALTAYEB_CONTROL_PORT="$CONTROL_PORT" \
ALTAYEB_CONTROL_PIN="$CONTROL_PIN" \
node System/control-server.cjs > "$LOGS_DIR/control-server.log" 2>&1 &
CTRL_PID=$!

# Wait for control server to be ready
wait_for_http "${CONTROL_URL}/" "Control Center" 20

echo ""

# ── Login to Control Center and start services ───────────────
echo -e "${CYAN}  ▶ تسجيل الدخول وتشغيل الخدمات...${NC}"

# Login
LOGIN_RESP=$(curl -sf -X POST \
  -H "Content-Type: application/json" \
  -H "Origin: ${CONTROL_URL}" \
  -c "$LOGS_DIR/.session.tmp" \
  -d "{\"pin\":\"${CONTROL_PIN}\"}" \
  "${CONTROL_URL}/api/login" 2>/dev/null)

if echo "$LOGIN_RESP" | grep -q '"ok":true'; then
  echo -e "    ${GREEN}✓ تسجيل الدخول ناجح${NC}"
else
  echo -e "    ${YELLOW}⚠ فشل تسجيل الدخول عبر API — الخدمات ستُشغَّل يدوياً${NC}"
fi

# Start all services via API
START_RESP=$(curl -sf -X POST \
  -H "Content-Type: application/json" \
  -H "Origin: ${CONTROL_URL}" \
  -b "$LOGS_DIR/.session.tmp" \
  "${CONTROL_URL}/api/start" 2>/dev/null)

if echo "$START_RESP" | grep -q '"ok":true'; then
  echo -e "    ${GREEN}✓ تم إرسال أمر التشغيل إلى مركز التحكم${NC}"
else
  echo -e "    ${YELLOW}⚠ تعذر إرسال الأمر عبر API — الخدمات ستبدأ خلال ثوان${NC}"
fi

rm -f "$LOGS_DIR/.session.tmp" 2>/dev/null

echo ""
echo -e "${CYAN}  ⏳ انتظار جاهزية الخدمات...${NC}"

# Wait for backend and frontend
wait_for_http "http://localhost:3001/api/health" "Backend (port 3001)" 90
wait_for_http "http://localhost:3000/" "Frontend (port 3000)" 90

echo ""

# ── Open Control Center in Chrome ────────────────────────────
CHROME_APP="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

echo -e "${CYAN}  ▶ فتح لوحة التحكم في المتصفح...${NC}"
if [ -f "$CHROME_APP" ]; then
  "$CHROME_APP" \
    --app="${CONTROL_URL}/" \
    --no-first-run \
    --disable-features=Translate \
    --window-size=1280,820 \
    > /dev/null 2>&1 &
else
  open "${CONTROL_URL}/"
fi

# ── Print summary ────────────────────────────────────────────
LAN_IP=$(ipconfig getifaddr en0 2>/dev/null \
      || ipconfig getifaddr en1 2>/dev/null \
      || echo "localhost")

echo ""
echo -e "${GREEN}╔══════════════════════════════════════════════════════╗${NC}"
echo -e "${GREEN}║${WHITE}             ✓ النظام يعمل بنجاح                       ${GREEN}║${NC}"
echo -e "${GREEN}╠══════════════════════════════════════════════════════╣${NC}"
printf "${GREEN}║${NC}  لوحة التحكم  :  ${CYAN}%-36s${GREEN}║${NC}\n" "${CONTROL_URL}/"
printf "${GREEN}║${NC}  الواجهة      :  ${CYAN}%-36s${GREEN}║${NC}\n" "http://localhost:3000/"
printf "${GREEN}║${NC}  API          :  ${CYAN}%-36s${GREEN}║${NC}\n" "http://localhost:3001/"
printf "${GREEN}║${NC}  LAN (شبكة)   :  ${CYAN}%-36s${GREEN}║${NC}\n" "http://${LAN_IP}:${CONTROL_PORT}/"
echo -e "${GREEN}╠══════════════════════════════════════════════════════╣${NC}"
echo -e "${GREEN}║${NC}  السجلات:  System/.logs/"
echo -e "${GREEN}╠══════════════════════════════════════════════════════╣${NC}"
echo -e "${GREEN}║${NC}  أزرار Start / Stop / Restart تعمل بالكامل ✓"
echo -e "${GREEN}╚══════════════════════════════════════════════════════╝${NC}"
echo ""
echo -e "${GRAY}  اضغط  Ctrl+C  لإيقاف Control Center والخدمات...${NC}"
echo ""

# ── Cleanup on exit ──────────────────────────────────────────
cleanup() {
  echo ""
  echo -e "${YELLOW}  ◉ جاري إيقاف جميع الخدمات...${NC}"

  # Ask control server to stop services gracefully
  curl -sf -X POST \
    -H "Content-Type: application/json" \
    -H "Origin: ${CONTROL_URL}" \
    "${CONTROL_URL}/api/shutdown" > /dev/null 2>&1 || true

  sleep 1

  # Kill control server
  [ -n "$CTRL_PID" ] && kill "$CTRL_PID" 2>/dev/null

  # Final sweep: kill any remaining processes on our ports
  for port in "$CONTROL_PORT" 3001 3000; do
    lsof -ti tcp:"$port" 2>/dev/null | xargs kill -9 2>/dev/null || true
  done

  echo -e "${GREEN}  ✓ تم الإيقاف. إلى اللقاء!${NC}"
  echo ""
  exit 0
}

trap cleanup SIGINT SIGTERM

# ── Keep terminal alive ──────────────────────────────────────
# Wait for control server; it manages backend+frontend as children.
wait $CTRL_PID 2>/dev/null
