'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const { spawn, execFileSync } = require('child_process');

// This folder should be named "System" and sit beside backend/ and frontend/.
const SYSTEM_DIR = __dirname;
const ROOT_DIR = path.resolve(SYSTEM_DIR, '..');
const BACKEND_DIR = path.join(ROOT_DIR, 'backend');
const FRONTEND_DIR = path.join(ROOT_DIR, 'frontend');
const LOGS_DIR = path.join(SYSTEM_DIR, '.logs');
const EVENTS_LOG = path.join(LOGS_DIR, 'events.log');
const PANEL_FILE = path.join(SYSTEM_DIR, 'control-panel.html');
const PORT = Number(process.env.ALTAYEB_CONTROL_PORT || 3099);
const HOST = '0.0.0.0';
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const MAX_LOG_LINES = 1600;
const MAX_BODY_BYTES = 4096;
const CONTROL_PIN = String(process.env.ALTAYEB_CONTROL_PIN || '2004');

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error('ALTAYEB_CONTROL_PORT must be a valid TCP port.');
}
if (!fs.existsSync(LOGS_DIR)) fs.mkdirSync(LOGS_DIR, { recursive: true });

function localIpAddresses() {
  const preferred = [];
  const others = [];
  for (const [name, entries] of Object.entries(os.networkInterfaces())) {
    const virtual = /vethernet|vmware|virtual|loopback|wsl|hyper-v|tap/i.test(name);
    for (const entry of entries || []) {
      if (entry.family !== 'IPv4' || entry.internal) continue;
      const ip = entry.address;
      if (ip.startsWith('169.254.')) continue; // Windows APIPA fallback, not a real LAN.
      const privateLan = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
      if (privateLan && !virtual) preferred.push(ip);
      else others.push(ip);
    }
  }
  return [...new Set([...preferred, ...others])];
}
const LAN_IPS = localIpAddresses();
// The Next.js dev server reads this when it starts, so dev assets are allowed from LAN hosts.
process.env.ALTAYEB_LAN_IPS = LAN_IPS.join(',');

const hasBackendBuild = fs.existsSync(path.join(BACKEND_DIR, 'dist', 'main.js'));
const hasFrontendBuild = fs.existsSync(path.join(FRONTEND_DIR, '.next', 'BUILD_ID'));

const definitions = {
  backend: {
    key: 'backend', label: 'Backend', cwd: BACKEND_DIR,
    port: 3001, healthUrl: 'http://127.0.0.1:3001/api/health',
    command: hasBackendBuild ? 'npm run start:prod' : 'npm run start:dev',
    logFile: path.join(LOGS_DIR, 'backend.log'),
    expectedScript: hasBackendBuild ? 'start:prod' : 'start:dev',
  },
  frontend: {
    key: 'frontend', label: 'Frontend', cwd: FRONTEND_DIR,
    port: 3000, healthUrl: 'http://127.0.0.1:3000/',
    command: hasFrontendBuild
      ? 'npm run start -- -H 0.0.0.0 -p 3000'
      : 'npm run dev -- --hostname 0.0.0.0 --port 3000',
    logFile: path.join(LOGS_DIR, 'frontend.log'),
    expectedScript: hasFrontendBuild ? 'start' : 'dev',
  },
};

function loadTail(filePath, maxLines = 120) {
  try {
    if (!fs.existsSync(filePath)) return [];
    const fd = fs.openSync(filePath, 'r');
    try {
      const stat = fs.fstatSync(fd);
      const bytes = Math.min(stat.size, 256 * 1024);
      const buffer = Buffer.alloc(bytes);
      fs.readSync(fd, buffer, 0, bytes, stat.size - bytes);
      return buffer.toString('utf8').split(/\r?\n/).filter(Boolean).slice(-maxLines);
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return [];
  }
}

function makeService(definition) {
  return {
    ...definition,
    child: null,
    pid: null,
    managed: false,
    phase: 'stopped',
    message: 'الخدمة متوقفة.',
    startedAt: null,
    lastExitCode: null,
    lastExitSignal: null,
    lastError: null,
    logLines: loadTail(definition.logFile),
    outputStream: null,
    stopRequested: false,
  };
}

const services = {
  backend: makeService(definitions.backend),
  frontend: makeService(definitions.frontend),
};

const state = {
  running: false,
  startedAt: null,
  statusLogs: [],
};
const sessions = new Map();
const serverStartedAt = Date.now();
let pendingClose = null;

function timestamp() {
  return new Date().toLocaleTimeString('en-GB', { hour12: false });
}

function addStatus(message, type = 'info') {
  const line = `[${timestamp()}] [${type.toUpperCase()}] ${message}`;
  state.statusLogs.push(line);
  if (state.statusLogs.length > MAX_LOG_LINES) state.statusLogs.splice(0, state.statusLogs.length - MAX_LOG_LINES);
  return line;
}

function addEvent(message) {
  const line = `[${new Date().toISOString()}] ${message}`;
  addStatus(message, 'warn');
  try {
    const previous = fs.existsSync(EVENTS_LOG)
      ? fs.readFileSync(EVENTS_LOG, 'utf8').replace(/^\uFEFF/, '')
      : '';
    fs.writeFileSync(EVENTS_LOG, `\uFEFF${previous}${line}\n`, 'utf8');
  } catch {}
  return line;
}

function addServiceLog(service, line) {
  const clean = String(line).replace(/\u0000/g, '').trimEnd();
  if (!clean) return;
  service.logLines.push(clean);
  if (service.logLines.length > MAX_LOG_LINES) {
    service.logLines.splice(0, service.logLines.length - MAX_LOG_LINES);
  }
}

function addLogChunk(service, fileStream, chunk, pendingRef) {
  const data = chunk.toString('utf8');
  fileStream.write(data);
  pendingRef.value += data;
  const parts = pendingRef.value.split(/\r?\n/);
  pendingRef.value = parts.pop() || '';
  for (const line of parts) addServiceLog(service, line);
}

function attachOutput(child, service) {
  const fileStream = fs.createWriteStream(service.logFile, { flags: 'a' });
  const pendingBuffers = [];
  service.outputStream = fileStream;
  for (const stream of [child.stdout, child.stderr]) {
    if (!stream) continue;
    const pending = { value: '' };
    pendingBuffers.push(pending);
    stream.on('data', chunk => addLogChunk(service, fileStream, chunk, pending));
  }
  child.once('close', () => {
    for (const pending of pendingBuffers) {
      if (pending.value.trim()) addServiceLog(service, pending.value);
    }
    fileStream.end();
    if (service.outputStream === fileStream) service.outputStream = null;
  });
  child.once('error', error => {
    addServiceLog(service, `[control-center] Process error: ${error.message}`);
  });
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function parseCookies(header = '') {
  const result = {};
  for (const item of header.split(';')) {
    const index = item.indexOf('=');
    if (index < 0) continue;
    const key = item.slice(0, index).trim();
    const value = item.slice(index + 1).trim();
    try { result[key] = decodeURIComponent(value); } catch { result[key] = value; }
  }
  return result;
}

function getSession(req) {
  const token = parseCookies(req.headers.cookie).altayeb_session;
  if (!token) return null;
  const session = sessions.get(token);
  if (!session) return null;
  if (session.expiresAt < Date.now()) {
    sessions.delete(token);
    return null;
  }
  session.expiresAt = Date.now() + SESSION_TTL_MS;
  return { token, session };
}

function setSessionCookie(res, token) {
  res.setHeader('Set-Cookie', `altayeb_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`);
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', 'altayeb_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
}

const allowedHostnames = new Set(['localhost', '127.0.0.1', '::1', ...LAN_IPS]);

function isSameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin || origin === 'null') return true; // Local commands and beacon requests may omit Origin.
  try {
    const parsed = new URL(origin);
    const hostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    const originPort = parsed.port || (parsed.protocol === 'https:' ? '443' : '80');
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:')
      && Number(originPort) === PORT
      && allowedHostnames.has(hostname);
  } catch {
    return false;
  }
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, max-age=0',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    let total = 0;
    req.on('data', chunk => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('Request body is too large.'));
        req.destroy();
        return;
      }
      body += chunk.toString('utf8');
    });
    req.on('end', () => {
      if (!body) return resolve({});
      try { resolve(JSON.parse(body)); } catch { reject(new Error('Invalid JSON body.')); }
    });
    req.on('error', reject);
  });
}

function probeHttp(url, timeoutMs = 1100) {
  return new Promise(resolve => {
    const started = Date.now();
    let finished = false;
    const finish = result => {
      if (finished) return;
      finished = true;
      resolve({
        online: Boolean(result.online),
        healthy: Boolean(result.healthy),
        statusCode: result.statusCode || null,
        latencyMs: result.latencyMs ?? null,
        detail: result.detail || '',
      });
    };
    const request = http.get(url, { timeout: timeoutMs, headers: { 'User-Agent': 'Altayeb-Control-Center/2.0' } }, response => {
      const statusCode = response.statusCode || 0;
      response.resume();
      response.once('end', () => finish({
        online: true,
        healthy: statusCode >= 200 && statusCode < 400,
        statusCode,
        latencyMs: Date.now() - started,
        detail: statusCode >= 200 && statusCode < 400
          ? 'الخدمة تستجيب لطلبات HTTP.'
          : `الخادم يستجيب، لكن أعاد HTTP ${statusCode}.`,
      }));
    });
    request.on('timeout', () => request.destroy(new Error('Request timeout')));
    request.on('error', error => finish({
      online: false,
      healthy: false,
      latencyMs: Date.now() - started,
      detail: error.code === 'ECONNREFUSED' ? 'لا يوجد خادم يستجيب على هذا المنفذ.' : `تعذر الاتصال: ${error.message}`,
    }));
  });
}

function runShellCommand(command, cwd, service, { capture = true } = {}) {
  return new Promise((resolve, reject) => {
    let child;
    if (process.platform === 'win32') {
      child = spawn('cmd.exe', ['/d', '/s', '/c', command], {
        cwd,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: process.env,
      });
    } else {
      // macOS / Linux: use /bin/sh
      child = spawn('/bin/sh', ['-c', command], {
        cwd,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: process.env,
      });
    }
    if (capture) attachOutput(child, service);
    child.once('error', reject);
    child.once('close', (code, signal) => resolve({ code, signal }));
  });
}
// Alias kept for any old callers that may reference it.
const runWindowsCommand = runShellCommand;

function killProcessTree(pid) {
  if (!pid) return;
  try {
    if (process.platform === 'win32') {
      execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    } else {
      // Kill the whole process group if possible, fall back to single PID.
      try { process.kill(-pid, 'SIGKILL'); } catch { process.kill(pid, 'SIGKILL'); }
    }
  } catch {
    // A process that has already exited needs no further action.
  }
}

function killProjectProcesses(rootDir) {
  if (!rootDir) return 0;
  if (process.platform === 'win32') {
    const needle = rootDir.replace(/'/g, "''");
    const script = `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and $_.CommandLine.IndexOf('${needle}', [StringComparison]::OrdinalIgnoreCase) -ge 0 } | ForEach-Object { $_.ProcessId }`;
    let pids = [];
    try {
      const output = execFileSync('powershell.exe', ['-NoProfile', '-Command', script], {
        encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
      });
      pids = output.split(/\r?\n/).map(value => Number(value.trim())).filter(value => Number.isInteger(value) && value > 4);
    } catch {}
    for (const pid of pids) killProcessTree(pid);
    return pids.length;
  } else {
    // macOS / Linux: use lsof + grep to find processes with our project path in their command line.
    let pids = [];
    try {
      const needle = rootDir.replace(/'/g, "'\\''");
      const output = execFileSync('/bin/sh', ['-c',
        `lsof -nP 2>/dev/null | grep -F '${needle}' | awk '{print $2}' | sort -u`
      ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
      pids = output.split(/\n/).map(v => Number(v.trim())).filter(v => Number.isInteger(v) && v > 1);
    } catch {}
    for (const pid of pids) killProcessTree(pid);
    return pids.length;
  }
}

function showCloseDialog(token) {
  if (process.platform !== 'win32') return;
  const dialog = path.join(SYSTEM_DIR, 'close-confirm.ps1');
  if (!fs.existsSync(dialog)) return;
  const message = 'سيتم إيقاف خدمات النظام (Backend و Frontend) وتسجيل عملية الإغلاق في السجل.\n\nهل تريد المتابعة؟';
  const title = 'مركز الطيب للأثاث — تأكيد الإغلاق';
  try {
    const child = spawn('powershell.exe', [
      '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', dialog,
      '-Token', token,
      '-BaseUrl', `http://127.0.0.1:${PORT}`,
      '-Title', title,
      '-Message', message,
      '-YesText', 'موافق — إيقاف النظام',
      '-NoText', 'إلغاء',
    ], { detached: true, stdio: 'ignore', windowsHide: false });
    child.unref();
  } catch (error) {
    addStatus(`Could not open the close dialog: ${error.message}`, 'warn');
  }
}

function findChromeExecutable() {
  if (process.platform === 'win32') {
    const candidates = [
      path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(process.env.PROGRAMFILES || 'C:\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(process.env['PROGRAMFILES(X86)'] || 'C:\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    ].filter(Boolean);
    for (const candidate of candidates) {
      try { if (fs.existsSync(candidate)) return candidate; } catch {}
    }
    try {
      const located = execFileSync('where.exe', ['chrome.exe'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true })
        .split(/\r?\n/).map(line => line.trim()).find(Boolean);
      if (located && fs.existsSync(located)) return located;
    } catch {}
    return null;
  } else if (process.platform === 'darwin') {
    const macCandidates = [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      path.join(os.homedir(), 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome'),
    ];
    for (const candidate of macCandidates) {
      try { if (fs.existsSync(candidate)) return candidate; } catch {}
    }
    return null; // Will fall back to `open` command
  } else {
    for (const bin of ['google-chrome', 'google-chrome-stable', 'chromium-browser', 'chromium']) {
      try {
        const located = execFileSync('which', [bin], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
        if (located) return located;
      } catch {}
    }
    return null;
  }
}

async function openFrontendInChrome() {
  const health = await probeHttp(definitions.frontend.healthUrl, 1600);
  if (!health.healthy) {
    const reason = health.online ? `الخادم أعاد HTTP ${health.statusCode || 'غير معروف'}` : 'لا توجد استجابة من المنفذ 3000';
    return { ok: false, status: 409, message: `واجهة Next.js ليست جاهزة بعد (${reason}). انتظر اكتمال التحميل، ثم راجع سجل Frontend إذا استمرت المشكلة.` };
  }
  const frontendUrl = LAN_IPS.length ? `http://${LAN_IPS[0]}:3000/` : 'http://localhost:3000/';
  const chromePath = findChromeExecutable();
  try {
    if (process.platform === 'darwin') {
      if (chromePath) {
        const child = spawn(chromePath, [frontendUrl, '--new-window', '--no-first-run', '--disable-features=Translate'],
          { detached: true, stdio: 'ignore' });
        child.once('error', err => addStatus(`Chrome launch failed: ${err.message}`, 'error'));
        child.unref();
      } else {
        // Fallback: macOS built-in `open` command
        const child = spawn('open', [frontendUrl], { detached: true, stdio: 'ignore' });
        child.unref();
      }
    } else if (process.platform === 'win32') {
      if (!chromePath) return { ok: false, status: 500, message: 'لم يتم العثور على Google Chrome. ثبّت Chrome أو أضف chrome.exe إلى PATH.' };
      const child = spawn(chromePath, [frontendUrl, '--new-window', '--no-first-run', '--disable-features=Translate'],
        { detached: true, stdio: 'ignore', windowsHide: true });
      child.once('error', err => addStatus(`Chrome launch failed: ${err.message}`, 'error'));
      child.unref();
    } else {
      const opener = chromePath || 'xdg-open';
      const child = spawn(opener, [frontendUrl], { detached: true, stdio: 'ignore' });
      child.unref();
    }
    addStatus(`Opened the company frontend: ${frontendUrl}`, 'ok');
    return { ok: true, message: `تم فتح تطبيق الشركة في المتصفح على ${frontendUrl}` };
  } catch (error) {
    addStatus(`Could not open frontend in browser: ${error.message}`, 'error');
    return { ok: false, status: 500, message: `تعذر فتح المتصفح: ${error.message}` };
  }
}

async function ensureDependencies(service) {
  const packageFile = path.join(service.cwd, 'package.json');
  if (!fs.existsSync(packageFile)) throw new Error(`لم يتم العثور على الملف: ${packageFile}`);
  let packageJson;
  try { packageJson = JSON.parse(fs.readFileSync(packageFile, 'utf8')); }
  catch { throw new Error(`ملف package.json غير صالح داخل ${service.cwd}`); }
  if (!packageJson.scripts || !packageJson.scripts[service.expectedScript]) {
    throw new Error(`الأمر npm run ${service.expectedScript} غير موجود في scripts داخل ${service.label}.`);
  }
  if (fs.existsSync(path.join(service.cwd, 'node_modules'))) return;

  service.phase = 'installing';
  service.message = 'تثبيت الاعتماديات لأول مرة باستخدام npm install...';
  addStatus(`${service.label}: node_modules غير موجود؛ بدء تثبيت الاعتماديات.`, 'warn');
  addServiceLog(service, `[${timestamp()}] [CONTROL] Installing dependencies with npm install...`);
  const result = await runWindowsCommand('npm install', service.cwd, service);
  if (result.code !== 0) throw new Error(`فشل npm install في ${service.label} (exit code ${result.code}). راجع السجل.`);
}

async function startService(key) {
  const service = services[key];
  if (!state.running) return;
  if (service.child) return;
  service.lastError = null;
  service.lastExitCode = null;
  service.lastExitSignal = null;
  service.stopRequested = false;
  service.phase = 'starting';
  service.message = 'جارٍ التحقق من متطلبات التشغيل...';

  try {
    const existing = await probeHttp(service.healthUrl, 2500);
    if (existing.online) {
      service.phase = 'external';
      service.managed = false;
      service.pid = null;
      service.startedAt = null;
      service.message = 'المنفذ مستخدم بالفعل بواسطة خدمة خارج إدارة المركز؛ لن يتم إنهاء أي عملية خارجية تلقائيًا.';
      addStatus(`${service.label}: port ${service.port} is already responding; using external service without taking ownership.`, 'warn');
      return;
    }

    await ensureDependencies(service);
    if (!state.running) return;

    const portCheck = await probeHttp(service.healthUrl, 1500);
    if (portCheck.online) {
      service.phase = 'external';
      service.message = 'الخدمة بدأت من مصدر آخر أثناء تجهيز الاعتماديات.';
      addStatus(`${service.label}: port ${service.port} became active during setup.`, 'warn');
      return;
    }

    service.phase = 'starting';
    service.message = `تشغيل ${service.command}...`;
    addServiceLog(service, `\n[${timestamp()}] [CONTROL] Starting: ${service.command}`);
    let child;
    if (process.platform === 'win32') {
      child = spawn('cmd.exe', ['/d', '/s', '/c', service.command], {
        cwd: service.cwd,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: process.env,
      });
    } else {
      // macOS / Linux: spawn via /bin/sh so npm scripts resolve correctly.
      // detached:true creates a new process group → killProcessTree can kill the whole tree.
      child = spawn('/bin/sh', ['-c', service.command], {
        cwd: service.cwd,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: process.env,
        detached: true,
      });
    }
    service.child = child;
    service.pid = child.pid || null;
    service.managed = true;
    service.startedAt = Date.now();
    service.phase = 'starting';
    service.message = 'تم إطلاق العملية، في انتظار جاهزية الخدمة عبر HTTP.';
    attachOutput(child, service);
    addStatus(`${service.label}: process launched (PID ${service.pid || 'unknown'}), command: ${service.command}.`, 'info');

    child.once('error', error => {
      if (service.child === child) {
        service.phase = 'error';
        service.message = error.message;
        service.lastError = error.message;
        addStatus(`${service.label}: failed to launch: ${error.message}`, 'error');
      }
    });
    child.once('close', (code, signal) => {
      if (service.child !== child) return;
      const requested = service.stopRequested || !state.running;
      service.child = null;
      service.pid = null;
      service.managed = false;
      service.lastExitCode = code;
      service.lastExitSignal = signal;
      service.phase = requested ? 'stopped' : (code === 0 ? 'stopped' : 'error');
      service.message = requested ? 'تم إيقاف الخدمة.' : (code === 0 ? 'انتهت عملية الخدمة.' : `توقفت العملية برمز خروج ${code}.`);
      if (!requested && code !== 0) {
        service.lastError = service.message;
        addStatus(`${service.label}: process exited unexpectedly (code ${code}, signal ${signal || 'none'}).`, 'error');
      } else {
        addStatus(`${service.label}: process closed (code ${code}, signal ${signal || 'none'}).`, requested ? 'warn' : 'info');
      }
    });
  } catch (error) {
    service.phase = 'error';
    service.message = error.message || 'حدث خطأ غير معروف أثناء التشغيل.';
    service.lastError = service.message;
    addServiceLog(service, `[${timestamp()}] [CONTROL] ERROR: ${service.message}`);
    addStatus(`${service.label}: ${service.message}`, 'error');
  }
}

let dockerStarting = false;

function findDockerDesktopExe() {
  if (process.platform !== 'win32') return null;
  const candidates = [];
  if (process.env.LOCALAPPDATA) {
    candidates.push(path.join(process.env.LOCALAPPDATA, 'Programs', 'DockerDesktop', 'Docker Desktop.exe'));
  }
  if (process.env.ProgramFiles) {
    candidates.push(path.join(process.env.ProgramFiles, 'Docker', 'Docker', 'Docker Desktop.exe'));
  }
  if (process.env['ProgramFiles(x86)']) {
    candidates.push(path.join(process.env['ProgramFiles(x86)'], 'Docker', 'Docker', 'Docker Desktop.exe'));
  }
  try {
    const whereOut = execFileSync('where.exe', ['docker'], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    const first = whereOut.split(/\r?\n/).map(s => s.trim()).find(Boolean);
    if (first) {
      candidates.unshift(path.resolve(path.dirname(first), '..', '..', 'Docker Desktop.exe'));
    }
  } catch {}
  return candidates.find(p => p && fs.existsSync(p)) || null;
}

function isDockerReady() {
  try {
    execFileSync('docker', ['info'], { stdio: 'ignore', windowsHide: true, timeout: 4000 });
    return true;
  } catch {
    return false;
  }
}

async function runComposeStack(composeFile, label, { envFile, profile, forceRecreate = false } = {}) {
  if (!fs.existsSync(composeFile)) return false;
  const args = ['compose', '-f', composeFile];
  if (envFile && fs.existsSync(envFile)) args.push('--env-file', envFile);
  if (profile) args.push('--profile', profile);
  args.push('up', '-d', '--remove-orphans');
  if (forceRecreate) args.push('--force-recreate');
  addStatus(`Docker: ${forceRecreate ? 'restarting' : 'starting'} ${label}...`, 'info');
  return await new Promise(resolve => {
    const child = spawn('docker', args, {
      cwd: ROOT_DIR,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    // Drain child output so long image pulls cannot fill the pipe and deadlock.
    let stderrTail = '';
    if (child.stdout) child.stdout.resume();
    if (child.stderr) {
      child.stderr.on('data', chunk => {
        stderrTail = (stderrTail + chunk.toString('utf8')).slice(-4000);
      });
    }
    child.once('close', code => {
      if (code === 0) {
        addStatus(`Docker: ${label} is running.`, 'info');
      } else {
        const detail = stderrTail.trim().split(/\r?\n/).slice(-3).join(' | ');
        addStatus(`Docker: ${label} compose up exited with code ${code}${detail ? `: ${detail}` : ''}`, 'warn');
      }
      resolve(code === 0);
    });
    child.once('error', err => {
      addStatus(`Docker: failed to run ${label} compose: ${err.message}`, 'warn');
      resolve(false);
    });
  });
}

async function ensureDockerStacks(forceRecreate = false) {
  if (dockerStarting) return;
  const whatsappCompose = path.join(ROOT_DIR, 'docker-compose.whatsapp.yml');
  const jitsiCompose = path.join(ROOT_DIR, 'docker-compose.jitsi.yml');
  if (!fs.existsSync(whatsappCompose) && !fs.existsSync(jitsiCompose)) return;
  dockerStarting = true;
  try {
    if (!isDockerReady()) {
      if (process.platform === 'win32') {
        const exe = findDockerDesktopExe();
        if (exe) {
          addStatus(`Docker: launching Docker Desktop (${exe})...`, 'info');
          const child = spawn(exe, [], { detached: true, stdio: 'ignore', windowsHide: false });
          child.unref();
        } else {
          addStatus('Docker: Docker Desktop.exe was not found on this machine.', 'warn');
          return;
        }
      } else if (process.platform === 'darwin') {
        addStatus('Docker: launching Docker.app...', 'info');
        spawn('open', ['-a', 'Docker'], { detached: true, stdio: 'ignore' }).unref();
      }
      for (let i = 0; i < 45; i++) {
        await new Promise(r => setTimeout(r, 2000));
        if (isDockerReady()) break;
      }
    }
    if (!isDockerReady()) {
      addStatus('Docker: daemon did not become ready in time; containers were not started.', 'warn');
      return;
    }

    await runComposeStack(whatsappCompose, 'WhatsApp stack (Redis + WAHA + Chatwoot)', { forceRecreate });

    const jitsiEnvFile = path.join(ROOT_DIR, 'docker', 'jitsi', '.env');
    const jitsiEnvExample = path.join(ROOT_DIR, 'docker', 'jitsi', '.env.example');
    if (!fs.existsSync(jitsiEnvFile) && fs.existsSync(jitsiEnvExample)) {
      try { fs.copyFileSync(jitsiEnvExample, jitsiEnvFile); } catch {}
    }
    const jitsiRecording = ['1', 'true', 'yes'].includes(String(process.env.ALTAYEB_JITSI_RECORDING || '').toLowerCase());
    await runComposeStack(jitsiCompose, 'Jitsi Meet stack', {
      envFile: jitsiEnvFile,
      profile: jitsiRecording ? 'recording' : undefined,
      forceRecreate,
    });
  } finally {
    dockerStarting = false;
  }
}

function killPortListeners(portNumber) {
  try {
    if (process.platform === 'win32') {
      const script = `Get-NetTCPConnection -LocalPort ${Number(portNumber)} -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique`;
      const output = execFileSync('powershell.exe', ['-NoProfile', '-Command', script], {
        encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
      });
      const pids = output.split(/\r?\n/).map(v => Number(v.trim())).filter(v => Number.isInteger(v) && v > 4);
      for (const pid of pids) killProcessTree(pid);
      return pids.length;
    } else {
      const output = execFileSync('/bin/sh', ['-c', `lsof -ti tcp:${Number(portNumber)} 2>/dev/null || true`], {
        encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
      });
      const pids = output.split(/\r?\n/).map(v => Number(v.trim())).filter(v => Number.isInteger(v) && v > 1);
      for (const pid of pids) killProcessTree(pid);
      return pids.length;
    }
  } catch {
    return 0;
  }
}

async function waitForPortFree(portNumber, healthUrl, maxMs = 6000) {
  const start = Date.now();
  while (Date.now() - start < maxMs) {
    const p = await probeHttp(healthUrl, 500);
    if (!p.online) return true;
    killPortListeners(portNumber);
    await new Promise(r => setTimeout(r, 350));
  }
  return false;
}

async function startAll() {
  if (state.running) return { ok: true, message: 'النظام قيد التشغيل بالفعل.' };
  state.running = true;
  state.startedAt = Date.now();
  addStatus('Starting Altayeb services (Backend + Frontend + Docker stacks).', 'info');
  // Start Docker stacks (WhatsApp + Jitsi) + Backend + Frontend independently.
  void ensureDockerStacks();
  void startService('backend');
  void startService('frontend');
  return { ok: true, message: 'تم إرسال أوامر التشغيل. ستظهر حالة كل خدمة فور تحديث الفحص.' };
}

function stopOne(service) {
  if (!service.child) {
    if (service.phase !== 'external') service.phase = 'stopped';
    service.managed = false;
    service.pid = null;
    return;
  }
  const child = service.child;
  service.stopRequested = true;
  service.phase = 'stopping';
  service.message = 'جارٍ إيقاف العملية التابعة للمركز...';
  killProcessTree(child.pid);
  service.child = null;
  service.pid = null;
  service.managed = false;
  service.phase = 'stopped';
  service.message = 'تم إرسال أمر إيقاف العملية.';
}

function stopAll() {
  // Always sweep by project path + ports: services started outside this Control Center
  // must stop too when stopped or restarted.
  addStatus('Stopping all services belonging to this project.', 'warn');
  state.running = false;
  state.startedAt = null;
  stopOne(services.backend);
  stopOne(services.frontend);
  const beKilled = killProjectProcesses(BACKEND_DIR);
  const feKilled = killProjectProcesses(FRONTEND_DIR);
  killPortListeners(definitions.backend.port);
  killPortListeners(definitions.frontend.port);
  if (beKilled || feKilled) {
    addStatus(`Stopped ${beKilled} backend and ${feKilled} frontend process(s) belonging to this project.`, 'warn');
  }
  addStatus('Stop command completed. All project services were requested to stop.', 'info');
  return { ok: true, message: 'تم إيقاف خدمات المشروع وتسجيل العملية.' };
}

async function restartAll() {
  stopAll();
  await Promise.all([
    waitForPortFree(definitions.backend.port, definitions.backend.healthUrl, 6000),
    waitForPortFree(definitions.frontend.port, definitions.frontend.healthUrl, 6000),
  ]);
  return startAll();
}

async function restartService(target) {
  if (target === 'docker') {
    addStatus('Docker: manual restart requested.', 'warn');
    void ensureDockerStacks(true);
    return { ok: true, message: 'تم إرسال أمر إعادة تشغيل حاويات Docker (WAHA + Redis + Chatwoot + Jitsi).' };
  }
  const key = target === 'be' ? 'backend' : target === 'fe' ? 'frontend' : null;
  if (!key) return { ok: false, status: 400, message: 'قيمة target غير صحيحة.' };
  const service = services[key];
  state.running = true;
  if (!state.startedAt) state.startedAt = Date.now();
  addStatus(`${service.label}: real restart requested (stopping child + port ${service.port}).`, 'warn');
  stopOne(service);
  killProjectProcesses(service.cwd);
  killPortListeners(service.port);
  await waitForPortFree(service.port, service.healthUrl, 6000);
  void startService(key);
  return { ok: true, message: `تم إرسال أمر إعادة تشغيل ${service.label} بالكامل.` };
}

async function getServiceSnapshot(service) {
  const health = await probeHttp(service.healthUrl);
  let phase = service.phase;
  if (service.child && health.healthy) phase = 'running';
  else if (service.child && !health.online && service.phase !== 'installing') phase = 'starting';
  else if (!service.child && health.online && !service.managed) phase = 'external';
  else if (!service.child && !health.online && service.phase === 'external') phase = 'stopped';

  return {
    name: service.label,
    port: service.port,
    phase,
    message: service.message,
    pid: service.pid,
    managed: service.managed,
    canRestart: true,
    startedAt: service.startedAt,
    lastExitCode: service.lastExitCode,
    lastExitSignal: service.lastExitSignal,
    lastError: service.lastError,
    health,
  };
}

async function getDockerSnapshot() {
  const daemonUp = isDockerReady();
  const [waha, chatwoot, jitsi] = await Promise.all([
    probeHttp('http://127.0.0.1:3005/api/sessions', 900),
    probeHttp('http://127.0.0.1:3006/', 900),
    probeHttp('http://127.0.0.1:8440/external_api.js', 900),
  ]);
  const running = daemonUp && waha.online && chatwoot.online && jitsi.online;
  const partial = daemonUp && (waha.online || chatwoot.online || jitsi.online);
  return {
    name: 'Docker Stack',
    phase: dockerStarting ? 'starting' : running ? 'running' : partial || daemonUp ? 'starting' : 'stopped',
    message: dockerStarting
      ? 'جارٍ تشغيل / إعادة تشغيل Docker والحاويات...'
      : running
        ? 'Docker و WAHA (3005) و Chatwoot (3006) و Jitsi (8440/8443) يعملون بكفاءة.'
        : daemonUp
          ? 'Docker يعمل؛ بعض الحاويات غير مستجيبة بعد.'
          : 'محرك Docker Desktop متوقف.',
    daemonUp,
    wahaOnline: waha.online,
    chatwootOnline: chatwoot.online,
    jitsiOnline: jitsi.online,
  };
}

const execFileAsync = (cmd, args, opts = {}) =>
  new Promise((resolve, reject) => {
    const { execFile } = require('child_process');
    execFile(cmd, args, { encoding: 'utf8', windowsHide: true, timeout: 2500, ...opts }, (err, stdout) => {
      if (err) reject(err);
      else resolve(stdout || '');
    });
  });

let tailscaleCache = { at: 0, value: null };

async function getTailscaleSnapshot() {
  const now = Date.now();
  if (tailscaleCache.value && now - tailscaleCache.at < 15000) {
    return tailscaleCache.value;
  }

  const candidates = [
    'C:\\Program Files\\Tailscale\\tailscale.exe',
    'tailscale',
  ];
  let tsExe = null;
  for (const c of candidates) {
    if (c === 'tailscale') {
      try {
        await execFileAsync('where.exe', ['tailscale'], { timeout: 1200 });
        tsExe = 'tailscale';
        break;
      } catch (_) {}
    } else if (fs.existsSync(c)) {
      tsExe = c;
      break;
    }
  }

  if (!tsExe) {
    const val = {
      installed: false,
      running: false,
      funnelActive: false,
      dnsName: null,
      publicAppUrl: null,
      publicJitsiUrl: null,
      message: 'Tailscale غير مثبت بعد على الجهاز.',
    };
    tailscaleCache = { at: now, value: val };
    return val;
  }

  try {
    const raw = await execFileAsync(tsExe, ['status', '--json']);
    const st = JSON.parse(raw || '{}');
    const running = st.BackendState === 'Running';
    const dnsName = st.Self && st.Self.DNSName ? String(st.Self.DNSName).replace(/\.+$/, '') : null;
    if (!running || !dnsName) {
      const val = {
        installed: true,
        running: false,
        funnelActive: false,
        dnsName,
        publicAppUrl: null,
        publicJitsiUrl: null,
        message: 'Tailscale مثبت لكن لم يتم تسجيل الدخول بعد.',
      };
      tailscaleCache = { at: now, value: val };
      return val;
    }

    let funnelActive = false;
    try {
      const funnelRaw = await execFileAsync(tsExe, ['funnel', 'status', '--json']);
      const fj = JSON.parse(funnelRaw || '{}');
      funnelActive = Boolean(fj && fj.AllowFunnel && Object.values(fj.AllowFunnel).some(Boolean));
    } catch (_) {}

    const val = {
      installed: true,
      running: true,
      funnelActive,
      dnsName,
      publicAppUrl: `https://${dnsName}/`,
      publicJitsiUrl: `https://${dnsName}:8443/`,
      message: funnelActive
        ? 'رابط Tailscale Funnel الدائم يعمل بدون VPN.'
        : 'متصل بـ Tailscale — فعّل Funnel من لوحة Tailscale إذا لم يكن مفعّلاً.',
    };
    tailscaleCache = { at: now, value: val };
    return val;
  } catch (_) {
    const val = {
      installed: true,
      running: false,
      funnelActive: false,
      dnsName: null,
      publicAppUrl: null,
      publicJitsiUrl: null,
      message: 'تعذر قراءة حالة Tailscale حالياً.',
    };
    tailscaleCache = { at: now, value: val };
    return val;
  }
}

async function getSnapshot() {
  const [backend, frontend, docker, tailscale] = await Promise.all([
    getServiceSnapshot(services.backend),
    getServiceSnapshot(services.frontend),
    getDockerSnapshot(),
    getTailscaleSnapshot(),
  ]);
  const memoryMb = Math.round(process.memoryUsage().rss / 1024 / 1024);
  return {
    running: state.running,
    serverTime: new Date().toISOString(),
    manager: {
      uptimeSec: Math.floor((Date.now() - serverStartedAt) / 1000),
      memoryMb,
      nodeVersion: process.version,
      platform: os.platform(),
      port: PORT,
      projectRoot: ROOT_DIR,
      backendDir: BACKEND_DIR,
      frontendDir: FRONTEND_DIR,
      controlUrl: `http://127.0.0.1:${PORT}/`,
      networkUrls: LAN_IPS.slice(0, 2).map(ip => `http://${ip}:${PORT}/`),
      frontendUrl: 'http://127.0.0.1:3000/',
      frontendNetworkUrls: LAN_IPS.slice(0, 2).map(ip => `http://${ip}:3000/`),
      backendHealthUrl: definitions.backend.healthUrl,
      tailscale,
    },
    services: { backend, frontend, docker },
    logs: {
      status: state.statusLogs.slice(-220),
      be: services.backend.logLines.slice(-350),
      fe: services.frontend.logLines.slice(-350),
    },
  };
}

function securityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
}

const handleRequest = async (req, res) => {
  securityHeaders(res);
  let url;
  try { url = new URL(req.url, `http://${req.headers.host || `${HOST}:${PORT}`}`); }
  catch { return sendJson(res, 400, { ok: false, error: 'Invalid request URL.' }); }

  if (req.method === 'GET' && url.pathname === '/') {
    if (!fs.existsSync(PANEL_FILE)) return sendJson(res, 500, { ok: false, error: 'control-panel.html was not found.' });
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, max-age=0',
    });
    fs.createReadStream(PANEL_FILE).pipe(res);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/favicon.ico') {
    res.writeHead(204);
    return res.end();
  }

  if (url.pathname === '/api/login' && req.method === 'POST') {
    if (!isSameOrigin(req)) return sendJson(res, 403, { ok: false, error: 'Cross-origin request blocked.' });
    try {
      const body = await readJsonBody(req);
      if (!safeEqual(body.pin || '', CONTROL_PIN)) return sendJson(res, 401, { ok: false, error: 'رمز المرور غير صحيح.' });
      const token = crypto.randomBytes(32).toString('hex');
      sessions.set(token, { createdAt: Date.now(), expiresAt: Date.now() + SESSION_TTL_MS });
      setSessionCookie(res, token);
      return sendJson(res, 200, { ok: true, message: 'تم تسجيل الدخول بنجاح.' });
    } catch (error) {
      return sendJson(res, 400, { ok: false, error: error.message });
    }
  }

  // The native close dialog cannot carry the browser session cookie. The
  // one-time token is enough to authorise this endpoint.
  if (req.method === 'POST' && url.pathname === '/api/shutdown-confirm') {
    const token = url.searchParams.get('token');
    if (!pendingClose || !token || !safeEqual(token, pendingClose.token)) {
      return sendJson(res, 400, { ok: false, error: 'طلب إغلاق غير صالح أو منتهي.' });
    }
    pendingClose = null;
    addEvent('تم تأكيد إيقاف النظام من نافذة الإغلاق.');
    const result = stopAll();
    addEvent('تم إيقاف خدمات النظام وتسجيل عملية الإغلاق.');
    return sendJson(res, 200, { ok: true, message: result.message || 'تم إيقاف خدمات النظام وتسجيل العملية في السجل.' });
  }

  if (url.pathname.startsWith('/api/')) {
    if (!getSession(req)) return sendJson(res, 401, { ok: false, error: 'انتهت جلسة الدخول. أدخل رمز المرور مرة أخرى.' });
    if (req.method === 'POST' && !isSameOrigin(req)) return sendJson(res, 403, { ok: false, error: 'Cross-origin request blocked.' });

    if (req.method === 'POST' && url.pathname === '/api/logout') {
      const token = parseCookies(req.headers.cookie).altayeb_session;
      if (token) sessions.delete(token);
      clearSessionCookie(res);
      return sendJson(res, 200, { ok: true, message: 'تم قفل مركز التحكم.' });
    }

    if (req.method === 'GET' && url.pathname === '/api/status') {
      try { return sendJson(res, 200, await getSnapshot()); }
      catch (error) { return sendJson(res, 500, { ok: false, error: error.message }); }
    }

    if (req.method === 'POST' && url.pathname === '/api/open-frontend') {
      const result = await openFrontendInChrome();
      return sendJson(res, result.status || (result.ok ? 200 : 400), result);
    }

    if (req.method === 'POST' && url.pathname === '/api/start') {
      return sendJson(res, 200, await startAll());
    }

    if (req.method === 'POST' && url.pathname === '/api/stop') {
      return sendJson(res, 200, stopAll());
    }

    if (req.method === 'POST' && url.pathname === '/api/restart') {
      return sendJson(res, 200, await restartAll());
    }

    if (req.method === 'POST' && url.pathname === '/api/window-close') {
      const token = crypto.randomBytes(20).toString('hex');
      pendingClose = { token, at: Date.now() };
      addEvent('طلب إغلاق مركز التحكم؛ ظهرت نافذة تأكيد احترافية.');
      showCloseDialog(token);
      return sendJson(res, 200, { ok: true, token, message: 'ظهرت نافذة تأكيد الإغلاق.' });
    }

    if (req.method === 'POST' && url.pathname === '/api/shutdown') {
      pendingClose = null;
      addEvent('تم تأكيد إيقاف النظام من مركز التحكم.');
      stopAll();
      addEvent('تم إيقاف خدمات النظام وتسجيل عملية الإغلاق.');
      return sendJson(res, 200, { ok: true, message: 'تم إيقاف خدمات النظام وتسجيل العملية في السجل.' });
    }

    if (req.method === 'POST' && url.pathname === '/api/restart-service') {
      const result = await restartService(url.searchParams.get('target'));
      return sendJson(res, result.status || (result.ok ? 200 : 400), result);
    }

    if (req.method === 'POST' && url.pathname === '/api/clear-log') {
      const tab = url.searchParams.get('tab');
      if (tab === 'status') state.statusLogs = [];
      else if (tab === 'be' || tab === 'fe') {
        const service = tab === 'be' ? services.backend : services.frontend;
        service.logLines = [];
        try { fs.writeFileSync(service.logFile, '', 'utf8'); } catch (error) {
          return sendJson(res, 500, { ok: false, error: `تعذر مسح ملف السجل: ${error.message}` });
        }
      } else return sendJson(res, 400, { ok: false, error: 'مصدر السجل غير صحيح.' });
      addStatus(`Log cleared: ${tab}.`, 'info');
      return sendJson(res, 200, { ok: true, message: 'تم مسح السجل المحدد.' });
    }
  }

  return sendJson(res, 404, { ok: false, error: 'Not Found' });
};

// Bind to every IPv4 interface so other devices on the LAN can open the panel.
// A second ::1 listener keeps local "localhost" requests working on Windows.
const server = http.createServer(handleRequest);
const localhostIpv6Server = http.createServer(handleRequest);
for (const localServer of [server, localhostIpv6Server]) {
  localServer.requestTimeout = 15000;
  localServer.headersTimeout = 17000;
  localServer.keepAliveTimeout = 5000;
}

server.on('error', error => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Control Center is already running or port ${PORT} is occupied.`);
  } else {
    console.error('Control Center server error:', error);
  }
  process.exitCode = 1;
});

localhostIpv6Server.on('error', error => {
  addStatus(`IPv6 localhost binding unavailable (${error.code || error.message}); IPv4 loopback remains active.`, 'warn');
});

server.listen(PORT, HOST, () => {
  addStatus(`Control Center ready on all network interfaces at port ${PORT}.`, 'ok');
  for (const url of LAN_IPS.map(ip => `http://${ip}:${PORT}/`)) addStatus(`Network URL: ${url}`, 'ok');
  console.log('=====================================================');
  console.log(' ALTAYEB CONTROL CENTER');
  console.log(` Localhost : http://localhost:${PORT}/`);
  for (const url of LAN_IPS.map(ip => `http://${ip}:${PORT}/`)) console.log(` Network   : ${url}`);
  console.log(` Backend   : ${BACKEND_DIR}`);
  console.log(` Frontend  : ${FRONTEND_DIR}`);
  console.log(' Authentication: enabled (PIN is not displayed).');
  console.log(' Bound to all IPv4 interfaces (LAN accessible).');
  console.log('=====================================================');
});

localhostIpv6Server.listen(PORT, '::1', () => {
  addStatus(`IPv6 localhost alias ready at http://localhost:${PORT}/.`, 'ok');
});

// Expire unconfirmed close requests so old dialogs cannot stop services later.
setInterval(() => {
  if (pendingClose && Date.now() - pendingClose.at > 120000) {
    pendingClose = null;
    addEvent('انتهت صلاحية نافذة تأكيد الإغلاق دون تنفيذ.');
  }
}, 5000).unref();

function shutdown() {
  stopAll();
  for (const token of sessions.keys()) sessions.delete(token);
  try { localhostIpv6Server.close(); } catch {}
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2500).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
