#!/bin/bash
# ============================================================
#  Altayeb Office Furniture — Enterprise Management System
#  macOS Launcher  |  Start-Control-Center.command
#
#  Double-click this file in Finder to start the whole system:
#    • Docker Desktop (auto-launch when installed)
#    • WhatsApp stack  (Redis + WAHA + Chatwoot)
#    • Jitsi Meet      (video meetings, optional recording)
#    • Control Center  (port 3099)
#    • Backend         (port 3001)
#    • Frontend        (port 3000)
#
#  HOW TO ENABLE (once only):
#    chmod +x "/path/to/Enterprise Management System/Start-Control-Center.command"
#
#  Optional environment variables (prefix the command in Terminal):
#    ALTAYEB_CONTROL_PORT=3099    Control Center port
#    ALTAYEB_CONTROL_PIN=2004     Control Center PIN
#    ALTAYEB_SKIP_DOCKER=1        Skip all Docker containers
#    ALTAYEB_JITSI_RECORDING=1    Also start the Jibri recording profile
#    ALTAYEB_STOP_DOCKER=1        Stop Docker containers when this launcher exits
#    ALTAYEB_REBUILD=1            Build backend + frontend before starting
#    ALTAYEB_TAILSCALE_FUNNEL=1   Enable Tailscale Funnel for remote access
# ============================================================

set -o pipefail

# ── Colors ─────────────────────────────────────────────────
RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'
CYAN='\033[0;36m'; WHITE='\033[1;37m'; GRAY='\033[0;37m'; NC='\033[0m'

print_step() { echo -e "${CYAN}  ▶ $*${NC}"; }
print_ok()   { echo -e "    ${GREEN}✓ $*${NC}"; }
print_warn() { echo -e "    ${YELLOW}⚠ $*${NC}"; }
print_fail() { echo -e "    ${RED}✗ $*${NC}"; }
print_info() { echo -e "    ${GRAY}$*${NC}"; }

pause_exit() {
  echo ""
  read -n 1 -s -r -p "اضغط أي مفتاح للإغلاق..."
  echo ""
  exit "${1:-1}"
}

# ── Move to project root (always, even when double-clicked) ─
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR" || { echo "Cannot cd to project directory"; exit 1; }

# ── Config ──────────────────────────────────────────────────
CONTROL_PORT="${ALTAYEB_CONTROL_PORT:-3099}"
CONTROL_PIN="${ALTAYEB_CONTROL_PIN:-2004}"
CONTROL_URL="http://localhost:${CONTROL_PORT}"
LOGS_DIR="System/.logs"
SESSION_JAR="$LOGS_DIR/.session.tmp"
DOCKER_READY=0
DOCKER_STACKS_READY=0
COMPOSE_CMD=()
CTRL_PID=""
CLEANED=0
mkdir -p "$LOGS_DIR"

# ── Helper: does a PID belong to this project? ──────────────
pid_belongs_to_project() {
  local pid="$1"
  [ -z "$pid" ] && return 1

  local cmd
  cmd=$(ps -p "$pid" -o command= 2>/dev/null || true)
  case "$cmd" in
    *"$SCRIPT_DIR"*|*"control-server.cjs"*) return 0 ;;
  esac

  local cwd
  cwd=$(lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | awk '/^n/ { sub(/^n/, ""); print; exit }')
  case "$cwd" in
    "$SCRIPT_DIR"|"$SCRIPT_DIR"/*) return 0 ;;
  esac
  return 1
}

# ── Helper: free a port (only kills this project's processes) ─
free_port() {
  local port="$1"
  local label="${2:-port $port}"
  local pids
  pids=$(lsof -nP -iTCP:"$port" -sTCP:LISTEN -t 2>/dev/null || true)
  [ -z "$pids" ] && return 0

  local foreign=""
  local pid
  for pid in $pids; do
    if pid_belongs_to_project "$pid"; then
      kill -9 "$pid" 2>/dev/null && print_info "↳ أُغلق $label (PID $pid)"
    else
      foreign="$foreign $pid"
    fi
  done

  if [ -n "$foreign" ]; then
    print_fail "$label مستخدم بواسطة تطبيق آخر (PID:$foreign)."
    print_info "أغلق التطبيق الذي يستخدم هذا المنفذ ثم أعد المحاولة."
    return 1
  fi

  local waited=0
  while lsof -nP -iTCP:"$port" -sTCP:LISTEN -t >/dev/null 2>&1; do
    sleep 0.5
    waited=$((waited + 1))
    [ "$waited" -ge 10 ] && break
  done
  return 0
}

# ── Helper: wait for HTTP endpoint ──────────────────────────
wait_for_http() {
  local url="$1"
  local label="$2"
  local max_wait="${3:-60}"
  local elapsed=0
  printf "  ⏳ %-32s" "$label"
  while ! curl -fsS --max-time 3 -o /dev/null "$url" 2>/dev/null; do
    sleep 1
    elapsed=$((elapsed + 1))
    printf "."
    if [ "$elapsed" -ge "$max_wait" ]; then
      echo -e " ${YELLOW}⚠${NC}"
      return 1
    fi
  done
  echo -e " ${GREEN}✓${NC}"
  return 0
}

# ── Helper: install npm dependencies when missing/stale ─────
ensure_node_modules() {
  local dir="$1"
  local label="$2"
  local need_install=0

  if [ ! -d "$dir/node_modules" ]; then
    need_install=1
  elif [ -f "$dir/package-lock.json" ] && [ ! -f "$dir/node_modules/.package-lock.json" ]; then
    need_install=1
  elif [ -f "$dir/package-lock.json" ] && [ "$dir/package-lock.json" -nt "$dir/node_modules/.package-lock.json" ]; then
    print_info "$label: package-lock.json أحدث من الاعتماديات المثبتة."
    need_install=1
  elif [ "$dir" = "frontend" ]; then
    # Next.js ships platform-specific SWC binaries. A node_modules copied from
    # Windows (e.g. via OneDrive) will not work on macOS, so reinstall it.
    local arch swc_pkg
    arch="$(node -p 'process.arch' 2>/dev/null || echo '')"
    if [ "$arch" = "arm64" ]; then
      swc_pkg="$dir/node_modules/@next/swc-darwin-arm64"
    else
      swc_pkg="$dir/node_modules/@next/swc-darwin-x64"
    fi
    if [ ! -d "$swc_pkg" ]; then
      print_info "$label: حزم Next.js غير مطابقة لمنصة macOS — إعادة التثبيت..."
      need_install=1
    fi
  fi

  if [ "$need_install" = "0" ]; then
    print_ok "$label: الاعتماديات موجودة."
    return 0
  fi

  print_step "تثبيت اعتماديات $label (قد يستغرق دقائق)..."
  if (cd "$dir" && npm install --no-audit --no-fund); then
    print_ok "$label: تم تثبيت الاعتماديات."
    return 0
  fi
  print_fail "$label: فشل npm install."
  return 1
}

# ── Helper: optional production rebuild ─────────────────────
build_projects() {
  [ "${ALTAYEB_REBUILD:-0}" = "1" ] || return 0

  print_step "بناء Backend..."
  if ! (cd backend && npm run build); then
    print_fail "فشل بناء Backend."
    return 1
  fi

  print_step "بناء Frontend..."
  if ! (cd frontend && npm run build); then
    print_fail "فشل بناء Frontend."
    return 1
  fi

  print_ok "تم بناء المشروعين."
  return 0
}

# ── Helper: docker compose detection ────────────────────────
detect_compose() {
  COMPOSE_CMD=()
  if docker compose version >/dev/null 2>&1; then
    COMPOSE_CMD=(docker compose)
    return 0
  fi
  if command -v docker-compose >/dev/null 2>&1; then
    COMPOSE_CMD=(docker-compose)
    return 0
  fi
  return 1
}

# ── Helper: ensure Docker daemon is running ─────────────────
ensure_docker() {
  if [ "${ALTAYEB_SKIP_DOCKER:-0}" = "1" ]; then
    print_warn "تم تخطي Docker (ALTAYEB_SKIP_DOCKER=1)."
    return 1
  fi

  if ! command -v docker >/dev/null 2>&1; then
    print_warn "Docker CLI غير مثبت — تم تخطي الحاويات."
    print_info "ثبّت Docker Desktop من: https://www.docker.com/products/docker-desktop/"
    return 1
  fi

  if docker info >/dev/null 2>&1; then
    DOCKER_READY=1
    print_ok "Docker يعمل بالفعل."
    return 0
  fi

  print_step "Docker غير نشط — جارٍ تشغيل Docker Desktop..."
  if [ -d "/Applications/Docker.app" ]; then
    open -a Docker >/dev/null 2>&1 || open "/Applications/Docker.app" >/dev/null 2>&1 || true
  elif command -v colima >/dev/null 2>&1; then
    print_info "لم يتم العثور على Docker Desktop — تشغيل Colima كبديل..."
    colima start >/dev/null 2>&1 &
  else
    print_warn "Docker Desktop غير موجود. ثبّته ثم أعد تشغيل هذا الملف."
    return 1
  fi

  local elapsed=0
  printf "  ⏳ %-32s" "انتظار Docker"
  while ! docker info >/dev/null 2>&1; do
    sleep 2
    elapsed=$((elapsed + 2))
    printf "."
    if [ "$elapsed" -ge 180 ]; then
      echo -e " ${YELLOW}⚠${NC}"
      print_warn "لم يصبح Docker جاهزًا خلال 3 دقائق — تم تخطي الحاويات."
      return 1
    fi
  done
  echo -e " ${GREEN}✓${NC}"
  DOCKER_READY=1
  print_ok "Docker جاهز."
  return 0
}

# ── Helper: run one compose stack ───────────────────────────
run_compose() {
  local file="$1"
  local label="$2"
  local env_file="${3:-}"
  local extra_profile="${4:-}"

  if [ ! -f "$file" ]; then
    print_warn "ملف $file غير موجود — تم تخطي $label."
    return 0
  fi

  local args=(-f "$file")
  if [ -n "$env_file" ]; then
    if [ ! -f "$env_file" ] && [ -f "${env_file}.example" ]; then
      cp "${env_file}.example" "$env_file"
      print_info "أُنشئ $env_file من المثال."
    fi
    [ -f "$env_file" ] && args+=(--env-file "$env_file")
  fi
  [ -n "$extra_profile" ] && args+=(--profile "$extra_profile")
  args+=(up -d --remove-orphans)

  print_step "تشغيل $label..."
  if "${COMPOSE_CMD[@]}" "${args[@]}"; then
    print_ok "$label جاهز."
    return 0
  fi
  print_warn "تعذر تشغيل $label — راجع مخرجات Docker أعلاه."
  return 1
}

# ── Helper: start WhatsApp + Jitsi stacks ───────────────────
start_docker_stacks() {
  if ! ensure_docker; then
    return 1
  fi
  if ! detect_compose; then
    print_warn "docker compose غير متاح — تم تخطي الحاويات."
    return 1
  fi

  local jitsi_profile=""
  if [ "${ALTAYEB_JITSI_RECORDING:-0}" = "1" ]; then
    jitsi_profile="recording"
  fi

  run_compose "docker-compose.whatsapp.yml" "حاويات الواتساب (Redis + WAHA + Chatwoot)" "" || true
  run_compose "docker-compose.jitsi.yml" "خادم الاجتماعات (Jitsi)" "docker/jitsi/.env" "$jitsi_profile" || true

  echo ""
  print_step "انتظار جاهزية الحاويات (حتى 90 ثانية)..."
  local elapsed=0
  local all_ready=0
  local port
  while [ "$elapsed" -lt 90 ]; do
    all_ready=1
    for port in 6379 3005 3006 8440; do
      lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1 || all_ready=0
    done
    [ "$all_ready" = "1" ] && break
    sleep 2
    elapsed=$((elapsed + 2))
    printf "."
  done
  echo ""
  if [ "$all_ready" = "1" ]; then
    DOCKER_STACKS_READY=1
    print_ok "كل الحاويات جاهزة."
  else
    print_warn "بعض الحاويات ما زالت قيد التشغيل — تابعها من لوحة التحكم."
  fi
  return 0
}

# ── Helper: optional Tailscale Funnel ───────────────────────
setup_tailscale_funnel() {
  [ "${ALTAYEB_TAILSCALE_FUNNEL:-0}" = "1" ] || return 0

  local ts_bin
  ts_bin="$(command -v tailscale 2>/dev/null || true)"
  if [ -z "$ts_bin" ] && [ -x "/Applications/Tailscale.app/Contents/MacOS/Tailscale" ]; then
    ts_bin="/Applications/Tailscale.app/Contents/MacOS/Tailscale"
  fi
  if [ -z "$ts_bin" ]; then
    print_warn "Tailscale غير مثبت — تم تخطي Funnel."
    return 0
  fi

  local status_json
  status_json="$("$ts_bin" status --json 2>/dev/null || true)"
  if ! printf '%s' "$status_json" | grep -Eq '"BackendState"[[:space:]]*:[[:space:]]*"Running"'; then
    print_warn "Tailscale غير متصل — تم تخطي Funnel."
    return 0
  fi

  local dns_name
  dns_name=$(printf '%s' "$status_json" | sed -n 's/.*"DNSName"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n 1 | sed 's/\.$//')

  print_step "تفعيل Tailscale Funnel..."
  "$ts_bin" funnel --bg --yes 3000 >/dev/null 2>&1 || true
  "$ts_bin" funnel --bg --https=8443 --yes https+insecure://127.0.0.1:8443 >/dev/null 2>&1 || true

  if [ -n "$dns_name" ]; then
    print_ok "رابط التطبيق: https://$dns_name/"
    print_ok "رابط Jitsi : https://$dns_name:8443/"
  else
    print_ok "تم إرسال أوامر Funnel."
  fi
  return 0
}

# ── Helper: open Control Center in Chrome app mode ──────────
open_control_center() {
  local url="$1"
  local chrome=""
  local candidate
  for candidate in \
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
    "/Applications/Chromium.app/Contents/MacOS/Chromium" \
    "$HOME/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"; do
    if [ -x "$candidate" ]; then
      chrome="$candidate"
      break
    fi
  done

  print_step "فتح لوحة التحكم في المتصفح..."
  if [ -n "$chrome" ]; then
    "$chrome" --app="$url" --no-first-run --disable-features=Translate --window-size=1280,820 >/dev/null 2>&1 &
    print_ok "تم فتح مركز التحكم."
  else
    open "$url" >/dev/null 2>&1 || print_warn "تعذر فتح المتصفح تلقائيًا — افتح الرابط يدويًا: $url"
  fi
}

# ── Cleanup on exit ─────────────────────────────────────────
cleanup() {
  [ "$CLEANED" = "1" ] && return 0
  CLEANED=1
  trap - SIGINT SIGTERM

  echo ""
  echo -e "${YELLOW}  ◉ جاري إيقاف الخدمات...${NC}"

  # Ask the control server to stop its children gracefully.
  if [ -f "$SESSION_JAR" ]; then
    curl -sS --max-time 5 -X POST \
      -H "Content-Type: application/json" \
      -H "Origin: ${CONTROL_URL}" \
      -b "$SESSION_JAR" \
      "${CONTROL_URL}/api/shutdown" >/dev/null 2>&1 || true
  else
    curl -sS --max-time 5 -X POST \
      -H "Content-Type: application/json" \
      -H "Origin: ${CONTROL_URL}" \
      "${CONTROL_URL}/api/shutdown" >/dev/null 2>&1 || true
  fi

  sleep 1

  if [ -n "${CTRL_PID:-}" ] && kill -0 "$CTRL_PID" 2>/dev/null; then
    kill "$CTRL_PID" 2>/dev/null || true
  fi

  # Final sweep: only processes that belong to this project.
  local port pid pids
  for port in "$CONTROL_PORT" 3001 3000; do
    pids=$(lsof -nP -iTCP:"$port" -sTCP:LISTEN -t 2>/dev/null || true)
    for pid in $pids; do
      if pid_belongs_to_project "$pid"; then
        kill -9 "$pid" 2>/dev/null || true
      fi
    done
  done

  rm -f "$SESSION_JAR" 2>/dev/null || true

  if [ "${ALTAYEB_STOP_DOCKER:-0}" = "1" ] && [ "${DOCKER_READY:-0}" = "1" ] && [ "${#COMPOSE_CMD[@]}" -gt 0 ]; then
    print_step "إيقاف حاويات Docker..."
    "${COMPOSE_CMD[@]}" -f docker-compose.whatsapp.yml down >/dev/null 2>&1 || true
    if [ -f "docker/jitsi/.env" ]; then
      "${COMPOSE_CMD[@]}" -f docker-compose.jitsi.yml --env-file docker/jitsi/.env down >/dev/null 2>&1 || true
    else
      "${COMPOSE_CMD[@]}" -f docker-compose.jitsi.yml down >/dev/null 2>&1 || true
    fi
    print_ok "تم إيقاف الحاويات."
  else
    print_info "حاويات Docker تُركت قيد التشغيل (restart: unless-stopped)."
    print_info "لإيقافها: docker compose -f docker-compose.whatsapp.yml down"
    print_info "          docker compose -f docker-compose.jitsi.yml --env-file docker/jitsi/.env down"
  fi

  echo -e "${GREEN}  ✓ تم الإيقاف. إلى اللقاء!${NC}"
  echo ""
  exit 0
}

trap cleanup SIGINT SIGTERM

# ── Header ─────────────────────────────────────────────────
clear
echo ""
echo -e "${CYAN}╔══════════════════════════════════════════════════════╗${NC}"
echo -e "${CYAN}║${WHITE}       Altayeb Office Furniture — نظام الإدارة        ${CYAN}║${NC}"
echo -e "${CYAN}║${GRAY}             Enterprise Management System              ${CYAN}║${NC}"
echo -e "${CYAN}╚══════════════════════════════════════════════════════╝${NC}"
echo ""

# ── Prerequisites ──────────────────────────────────────────
if ! command -v node &>/dev/null; then
  print_fail "Node.js غير مثبت على هذا الجهاز"
  echo "  قم بتثبيته من:  https://nodejs.org"
  echo "  أو عبر Homebrew:  brew install node"
  pause_exit 1
fi

if ! command -v npm &>/dev/null; then
  print_fail "npm غير موجود — أعد تثبيت Node.js"
  pause_exit 1
fi

if ! command -v curl &>/dev/null; then
  print_fail "curl غير موجود — لا يمكن فحص الخدمات."
  pause_exit 1
fi

for required in "System/control-server.cjs" "System/control-panel.html"; do
  if [ ! -f "$required" ]; then
    print_fail "لم يتم العثور على: $required"
    echo "  تأكد أنك تشغّل الملف من مجلد المشروع الصحيح."
    pause_exit 1
  fi
done

NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
if [ "$NODE_MAJOR" -lt 20 ] 2>/dev/null; then
  print_warn "إصدار Node.js قديم (${NODE_MAJOR}) — يُنصح بـ Node.js 20 أو أحدث."
fi

if [ ! -f "backend/.env" ] && [ -z "${DATABASE_URL:-}" ]; then
  print_warn "لم يتم العثور على backend/.env — قد يفشل الاتصال بقاعدة البيانات."
fi

# ── Stop stale project services ────────────────────────────
echo -e "${YELLOW}  ◉ إيقاف أي خدمات قديمة تابعة للمشروع...${NC}"
free_port "$CONTROL_PORT" "Control Center ($CONTROL_PORT)" || pause_exit 2
free_port 3001 "Backend (3001)" || pause_exit 3
free_port 3000 "Frontend (3000)" || pause_exit 4
echo ""

# ── Dependencies & optional build ──────────────────────────
ensure_node_modules "backend" "Backend" || pause_exit 5
ensure_node_modules "frontend" "Frontend" || pause_exit 6
build_projects || pause_exit 7
echo ""

# ── Docker stacks ──────────────────────────────────────────
start_docker_stacks || true
echo ""

# ── Optional Tailscale Funnel ──────────────────────────────
setup_tailscale_funnel
echo ""

# ── Start Control Server ───────────────────────────────────
print_step "تشغيل Control Center (port ${CONTROL_PORT})..."
ALTAYEB_CONTROL_PORT="$CONTROL_PORT" \
ALTAYEB_CONTROL_PIN="$CONTROL_PIN" \
node System/control-server.cjs > "$LOGS_DIR/control-server.log" 2>&1 &
CTRL_PID=$!

if ! wait_for_http "${CONTROL_URL}/" "Control Center (${CONTROL_PORT})" 30; then
  print_fail "مركز التحكم لم يستجب."
  print_info "راجع السجل: $LOGS_DIR/control-server.log"
  if [ -n "$CTRL_PID" ] && kill -0 "$CTRL_PID" 2>/dev/null; then
    kill "$CTRL_PID" 2>/dev/null || true
  fi
  pause_exit 8
fi
echo ""

# ── Login and start Backend + Frontend ─────────────────────
print_step "تسجيل الدخول وتشغيل الخدمات..."
rm -f "$SESSION_JAR"

LOGIN_RESP=$(curl -sS --max-time 15 -X POST \
  -H "Content-Type: application/json" \
  -H "Origin: ${CONTROL_URL}" \
  -c "$SESSION_JAR" \
  -d "{\"pin\":\"${CONTROL_PIN}\"}" \
  "${CONTROL_URL}/api/login" 2>/dev/null || true)

if echo "$LOGIN_RESP" | grep -q '"ok":true'; then
  print_ok "تم تسجيل الدخول."
else
  print_warn "تعذر تسجيل الدخول عبر API — يمكنك تشغيل الخدمات من لوحة التحكم."
fi

START_RESP=$(curl -sS --max-time 20 -X POST \
  -H "Content-Type: application/json" \
  -H "Origin: ${CONTROL_URL}" \
  -b "$SESSION_JAR" \
  "${CONTROL_URL}/api/start" 2>/dev/null || true)

if echo "$START_RESP" | grep -q '"ok":true'; then
  print_ok "تم إرسال أمر تشغيل Backend و Frontend."
else
  print_warn "تعذر إرسال أمر التشغيل عبر API — راقب الحالة في لوحة التحكم."
fi

echo ""
print_step "انتظار جاهزية الخدمات..."
wait_for_http "http://127.0.0.1:3001/api/health" "Backend (3001)" 240 \
  || print_warn "Backend لم يجهز بعد — راجع سجله في لوحة التحكم."
wait_for_http "http://127.0.0.1:3000/" "Frontend (3000)" 240 \
  || print_warn "Frontend لم يجهز بعد — راجع سجله في لوحة التحكم."
echo ""

# ── Open Control Center ────────────────────────────────────
open_control_center "${CONTROL_URL}/"

# ── Summary ────────────────────────────────────────────────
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
if [ "$DOCKER_STACKS_READY" = "1" ]; then
  printf "${GREEN}║${NC}  WAHA         :  ${CYAN}%-36s${GREEN}║${NC}\n" "http://localhost:3005/"
  printf "${GREEN}║${NC}  Chatwoot     :  ${CYAN}%-36s${GREEN}║${NC}\n" "http://localhost:3006/"
  printf "${GREEN}║${NC}  Jitsi        :  ${CYAN}%-36s${GREEN}║${NC}\n" "http://localhost:8440/"
else
  printf "${GREEN}║${NC}  Docker       :  ${CYAN}%-36s${GREEN}║${NC}\n" "not ready (see panel)"
fi
printf "${GREEN}║${NC}  LAN (شبكة)   :  ${CYAN}%-36s${GREEN}║${NC}\n" "http://${LAN_IP}:${CONTROL_PORT}/"
echo -e "${GREEN}╠══════════════════════════════════════════════════════╣${NC}"
echo -e "${GREEN}║${NC}  السجلات:  System/.logs/"
echo -e "${GREEN}╠══════════════════════════════════════════════════════╣${NC}"
echo -e "${GREEN}║${NC}  أزرار Start / Stop / Restart تعمل بالكامل ✓"
echo -e "${GREEN}╚══════════════════════════════════════════════════════╝${NC}"
echo ""
echo -e "${GRAY}  اضغط  Ctrl+C  لإيقاف Control Center وخدمات التطبيق...${NC}"
echo -e "${GRAY}  حاويات Docker تبقى تعمل افتراضيًا (ALTAYEB_STOP_DOCKER=1 لإيقافها).${NC}"
echo ""

# ── Keep terminal alive while the control server runs ──────
wait "$CTRL_PID" 2>/dev/null

# The control server exited on its own; clean up anything left behind.
cleanup
