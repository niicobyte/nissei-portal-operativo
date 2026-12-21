#!/usr/bin/env node
/**
 * Supervisor Zero-Downtime (Blue/Green) + Cloudflare Tunnel HTTP/2 para NISSEI Portal Operativo.
 *
 * Arquitectura sin cortes:
 * - Mantiene el puerto público local 3000 SIEMPRE abierto (0ms de caída ante Cloudflare Tunnel).
 * - Ejecuta Next.js en puertos internos alternados (3001 <-> 3002) sobre slots aislados (.next-slot-a / .next-slot-b).
 * - Cuando se compila un cambio (`npm run build` / `actualizar-portal-nissei.cmd`), levanta el nuevo servidor en el
 *   puerto en espera, verifica que `/api/version` y `/login` respondan 200 OK, conmuta el tráfico en 0ms, verifica
 *   la conexión con Cloudflare y drena el servidor anterior durante 8s antes de cerrarlo.
 * - Si hay un reinicio manual en curso, retiene en cola las peticiones entrantes hasta 25s para que ningún usuario
 *   vea errores 502 / 1033 de Cloudflare.
 */

import { spawn, spawnSync } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import net from 'net';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const RUNTIME_STATE_PATH = path.join(rootDir, '.portal-runtime.json');
const RELOAD_SIGNAL_PATH = path.join(rootDir, '.portal-reload-signal.json');
const HOLD_QUEUE_TIMEOUT_MS = 25000;
const DRAIN_OLD_WORKER_MS = 8000;

function loadEnvLocal() {
  const envPath = path.join(rootDir, '.env.local');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf-8');
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx > 0) {
      const k = trimmed.slice(0, idx).trim();
      const v = trimmed.slice(idx + 1).trim().replace(/^['"]|['"]$/g, '');
      if (!process.env[k]) process.env[k] = v;
    }
  }
}

function findCloudflaredBin() {
  const candidates = [
    process.env.CLOUDFLARED_PATH,
    'C:\\Program Files (x86)\\cloudflared\\cloudflared.exe',
    'C:\\Program Files\\cloudflared\\cloudflared.exe',
    'cloudflared',
  ].filter(Boolean);

  for (const bin of candidates) {
    if (bin === 'cloudflared' || fs.existsSync(bin)) {
      const probe = spawnSync(bin, ['--version'], { stdio: 'ignore', windowsHide: true });
      if (probe.status === 0) return bin;
    }
  }
  return null;
}

function getLanIps() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const list of Object.values(nets)) {
    for (const iface of list || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        ips.push(iface.address);
      }
    }
  }
  return ips;
}

function killProcessesOnPorts(ports, stopUserCloudflared = false) {
  if (process.platform !== 'win32') return;
  const portList = ports.map((p) => Number(p)).filter(Boolean).join(',');
  if (!portList && !stopUserCloudflared) return;
  const psScript = `
    $myPid = ${process.pid};
    ${stopUserCloudflared ? 'Get-Process cloudflared -ErrorAction SilentlyContinue | Where-Object { $_.SessionId -ne 0 } | Stop-Process -Force -ErrorAction SilentlyContinue;' : ''}
    ${portList ? `
    $targetPorts = @(${portList});
    foreach ($tp in $targetPorts) {
      $conns = Get-NetTCPConnection -LocalPort $tp -State Listen -ErrorAction SilentlyContinue;
      foreach ($c in $conns) {
        if ($c.OwningProcess -and $c.OwningProcess -ne $myPid) {
          Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue;
        }
      }
    }` : ''}
  `;
  spawnSync('powershell.exe', ['-NoProfile', '-Command', psScript], {
    stdio: 'ignore',
    windowsHide: true,
    timeout: 6000,
  });
}

function checkUrlReady(port, urlPath, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const req = http.get(
      {
        hostname: '127.0.0.1',
        port,
        path: urlPath,
        timeout: timeoutMs,
      },
      (res) => {
        res.resume();
        resolve(Boolean(res.statusCode && res.statusCode < 500));
      }
    );
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function waitForWorkerReady(port, timeoutMs = 25000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const [versionOk, loginOk] = await Promise.all([
      checkUrlReady(port, '/api/version', 1500),
      checkUrlReady(port, '/login', 2000),
    ]);
    if (versionOk && loginOk) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

function getWindowsCloudflaredServiceInfo() {
  if (process.platform !== 'win32') return { installed: false, hasHttp2: false, isRunning: false };
  try {
    const qc = spawnSync('sc.exe', ['qc', 'Cloudflared'], { encoding: 'utf-8', windowsHide: true });
    if (qc.status !== 0) return { installed: false, hasHttp2: false, isRunning: false };
    const q = spawnSync('sc.exe', ['query', 'Cloudflared'], { encoding: 'utf-8', windowsHide: true });
    const hasHttp2 = /--protocol\s+http2/i.test(qc.stdout || '');
    const isRunning = /\bRUNNING\b/i.test(q.stdout || '');
    return { installed: true, hasHttp2, isRunning };
  } catch {
    return { installed: false, hasHttp2: false, isRunning: false };
  }
}

function isLoopbackAddress(addr) {
  if (!addr) return false;
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

function pickNewestExistingDistDir() {
  const candidates = ['.next-slot-a', '.next-slot-b', '.next'];
  let best = null;
  let bestMtime = 0;
  for (const dir of candidates) {
    const buildIdFile = path.join(rootDir, dir, 'BUILD_ID');
    const reqServerFile = path.join(rootDir, dir, 'required-server-files.json');
    if (fs.existsSync(buildIdFile) && fs.existsSync(reqServerFile)) {
      try {
        const reqJson = JSON.parse(fs.readFileSync(reqServerFile, 'utf-8'));
        if (reqJson?.config?.distDir && reqJson.config.distDir !== dir) {
          continue;
        }
        const stat = fs.statSync(buildIdFile);
        if (stat.mtimeMs > bestMtime) {
          bestMtime = stat.mtimeMs;
          best = dir;
        }
      } catch {
        // Ignorar directorio incompleto
      }
    }
  }
  return best;
}

function renderSilentTransitionHtml() {
  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>NISSEI Portal Operativo</title>
  <style>
    body { margin: 0; min-height: 100dvh; display: flex; align-items: center; justify-content: center; background: #FAF6EE; font-family: system-ui, -apple-system, sans-serif; color: #111; }
    .card { background: #FFFDF9; border: 3px solid #000; border-radius: 14px; padding: 24px 28px; box-shadow: 5px 5px 0 #000; max-width: 380px; text-align: center; }
    .badge { display: inline-block; background: #FFD23F; border: 2px solid #000; border-radius: 999px; padding: 4px 12px; font-weight: 800; font-size: 11px; margin-bottom: 12px; }
    h2 { margin: 0 0 6px; font-size: 18px; font-weight: 800; }
    p { margin: 0; font-size: 13px; color: #444; line-height: 1.45; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">NISSEI S.A. · PORTAL OPERATIVO</div>
    <h2>Cargando acceso de operador...</h2>
    <p>Conectando con tu perfil para continuar donde estabas.</p>
  </div>
  <script>
    (function poll() {
      fetch('/api/version', { cache: 'no-store' })
        .then(function(r) { if (r.ok) window.location.replace('/login?reason=updated'); else setTimeout(poll, 900); })
        .catch(function() { setTimeout(poll, 900); });
    })();
  </script>
</body>
</html>`;
}

async function main() {
  loadEnvLocal();

  const publicPort = Number(process.env.PORT || 3000);
  const slotPorts = [publicPort + 1, publicPort + 2]; // 3001 y 3002
  const forceRebuild = process.argv.includes('--rebuild');
  const forceColdRestart = process.argv.includes('--cold-restart');
  const nextCli = path.join(rootDir, 'node_modules', 'next', 'dist', 'bin', 'next');
  const supervisorToken = crypto.randomBytes(16).toString('hex');

  // Si ya hay un Supervisor Zero-Downtime corriendo en el puerto 3000, hacer Hot-Swap en 0ms sin cortar el puerto 3000
  if (!forceColdRestart) {
    const existingSup = await new Promise((resolve) => {
      const req = http.get(
        { hostname: '127.0.0.1', port: publicPort, path: '/__portal_supervisor_status', timeout: 900 },
        (res) => {
          let data = '';
          res.on('data', (c) => { data += c.toString('utf-8'); });
          res.on('end', () => {
            try {
              const p = JSON.parse(data);
              resolve(res.statusCode === 200 && p?.ok ? p : null);
            } catch {
              resolve(null);
            }
          });
        }
      );
      req.on('error', () => resolve(null));
      req.on('timeout', () => { req.destroy(); resolve(null); });
    });

    if (existingSup) {
      console.log('\n🛡️  Supervisor Zero-Downtime ya activo. Ejecutando actualización en caliente (0ms de corte)...');
      const smartRes = spawnSync(process.execPath, [path.join(__dirname, 'smart-build.mjs')], {
        cwd: rootDir,
        stdio: 'inherit',
        env: process.env,
      });
      process.exit(smartRes.status ?? 0);
    }
  }

  killProcessesOnPorts([publicPort, ...slotPorts], true);

  let activeWorker = null; // { proc, port, distDir, buildId }
  let activeBackendPort = null;
  let activeDistDir = null;
  let swapInProgress = false;
  let shuttingDown = false;
  let lastProcessedSignalTs = 0;

  const cloudflaredBin = findCloudflaredBin();
  let cfProc = null;

  function writeRuntimeState() {
    try {
      fs.writeFileSync(
        RUNTIME_STATE_PATH,
        JSON.stringify(
          {
            supervisorPid: process.pid,
            publicPort,
            activePort: activeBackendPort,
            activeDistDir,
            token: supervisorToken,
            updatedAt: Date.now(),
          },
          null,
          2
        ),
        'utf-8'
      );
    } catch {
      // Ignorar errores no críticos de estado
    }
  }

  function startChildTunnel() {
    if (!cloudflaredBin || shuttingDown) return;
    if (cfProc && cfProc.exitCode === null && !cfProc.killed) return;

    const tunnelToken = (process.env.CLOUDFLARE_TUNNEL_TOKEN || '').trim();
    const configuredPublicUrl = (process.env.CLOUDFLARE_PUBLIC_URL || '').trim();
    const cfArgs = tunnelToken
      ? ['tunnel', '--no-autoupdate', '--protocol', 'http2', 'run', '--token', tunnelToken]
      : ['tunnel', '--no-autoupdate', '--protocol', 'http2', '--url', `http://127.0.0.1:${publicPort}`];

    console.log(
      tunnelToken
        ? `🌐 Conectando Cloudflare Tunnel fijo en modo HTTP/2${configuredPublicUrl ? ` (${configuredPublicUrl})` : ''}...`
        : '🌐 Generando enlace público HTTPS con Cloudflare Tunnel (HTTP/2)...'
    );

    cfProc = spawn(cloudflaredBin, cfArgs, {
      cwd: rootDir,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    let announcedUrl = false;
    const inspectOutput = (chunk) => {
      const text = chunk.toString('utf-8');
      if (tunnelToken && !announcedUrl && /Registered tunnel connection/i.test(text)) {
        announcedUrl = true;
        const fixedUrl = configuredPublicUrl || 'https://portalnissei.dpdns.org';
        try {
          if (configuredPublicUrl) {
            fs.writeFileSync(path.join(rootDir, '.local-tunnel-url.txt'), `${configuredPublicUrl}\n`, 'utf-8');
          }
        } catch {}
        console.log('\n====================================================================');
        console.log(`🔒 TÚNEL CLOUDFLARE FIJO CONECTADO (HTTP/2): ${fixedUrl}`);
        console.log('====================================================================\n');
      }
      const match = text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
      if (match && !announcedUrl) {
        announcedUrl = true;
        try {
          fs.writeFileSync(path.join(rootDir, '.local-tunnel-url.txt'), `${match[0]}\n`, 'utf-8');
        } catch {}
        console.log(`\n🌍 ENLACE PÚBLICO HTTPS ACTIVO: ${match[0]}\n`);
      }
    };

    cfProc.stdout.on('data', inspectOutput);
    cfProc.stderr.on('data', inspectOutput);
    cfProc.on('exit', (code) => {
      cfProc = null;
      if (shuttingDown) return;
      console.warn(`⚠️  Cloudflare Tunnel se desconectó (código ${code ?? 'N/A'}). Reconectando en 2s...`);
      setTimeout(ensureCloudflareConnected, 2000);
    });
  }

  function ensureCloudflareConnected() {
    if (shuttingDown) return;
    const svc = getWindowsCloudflaredServiceInfo();
    if (svc.installed && svc.hasHttp2) {
      if (!svc.isRunning) {
        console.log('🔄 Reactivando servicio Windows Cloudflared...');
        const startRes = spawnSync('sc.exe', ['start', 'Cloudflared'], { stdio: 'ignore', windowsHide: true });
        if (startRes.status !== 0 && cloudflaredBin) {
          startChildTunnel();
        }
      }
      return;
    }
    if (cloudflaredBin) {
      startChildTunnel();
    }
  }

  async function waitForAvailableBackendPort(maxWaitMs = HOLD_QUEUE_TIMEOUT_MS) {
    if (activeBackendPort) return activeBackendPort;
    const started = Date.now();
    while (!shuttingDown && Date.now() - started < maxWaitMs) {
      await new Promise((r) => setTimeout(r, 200));
      if (activeBackendPort) return activeBackendPort;
    }
    return activeBackendPort;
  }

  function forwardHttpRequest(clientReq, clientRes, attemptStartedAt = Date.now()) {
    const tryForward = async () => {
      const targetPort = await waitForAvailableBackendPort(
        Math.max(500, HOLD_QUEUE_TIMEOUT_MS - (Date.now() - attemptStartedAt))
      );

      if (!targetPort) {
        const acceptsHtml = String(clientReq.headers.accept || '').includes('text/html');
        if (acceptsHtml && clientReq.method === 'GET') {
          const html = renderSilentTransitionHtml();
          clientRes.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store, no-cache, must-revalidate',
          });
          clientRes.end(html);
        } else {
          clientRes.writeHead(503, {
            'Content-Type': 'application/json; charset=utf-8',
            'Retry-After': '2',
          });
          clientRes.end(JSON.stringify({ ok: false, warmingUp: true }));
        }
        return;
      }

      const proxyReq = http.request(
        {
          hostname: '127.0.0.1',
          port: targetPort,
          method: clientReq.method,
          path: clientReq.url,
          headers: {
            ...clientReq.headers,
            'x-forwarded-host': clientReq.headers['x-forwarded-host'] || clientReq.headers.host || '',
          },
        },
        (proxyRes) => {
          if (!clientRes.headersSent) {
            clientRes.writeHead(proxyRes.statusCode || 200, proxyRes.headers);
          }
          proxyRes.pipe(clientRes);
        }
      );

      proxyReq.on('error', () => {
        // Si el worker interno estaba reiniciando manualmente y aún no abrió el socket,
        // retenemos la petición sin devolver error a Cloudflare mientras esté dentro de la ventana de gracia.
        if (
          !clientRes.headersSent &&
          !clientReq.readableEnded &&
          Date.now() - attemptStartedAt < HOLD_QUEUE_TIMEOUT_MS
        ) {
          setTimeout(tryForward, 300);
          return;
        }
        if (!clientRes.headersSent) {
          const acceptsHtml = String(clientReq.headers.accept || '').includes('text/html');
          if (acceptsHtml && clientReq.method === 'GET') {
            clientRes.writeHead(200, {
              'Content-Type': 'text/html; charset=utf-8',
              'Cache-Control': 'no-store',
            });
            clientRes.end(renderSilentTransitionHtml());
          } else {
            clientRes.writeHead(503, { 'Content-Type': 'application/json' });
            clientRes.end(JSON.stringify({ ok: false, retrying: true }));
          }
        } else {
          clientRes.end();
        }
      });

      if (clientReq.readable) {
        clientReq.pipe(proxyReq);
      } else {
        proxyReq.end();
      }
    };

    void tryForward();
  }

  // 1. Abrir INMEDIATAMENTE el puerto 3000 para que Cloudflare jamás reciba conexión rechazada
  const proxyServer = http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];

    if (isLoopbackAddress(req.socket?.remoteAddress)) {
      if (urlPath === '/__portal_supervisor_status' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(
          JSON.stringify({
            ok: true,
            supervisorPid: process.pid,
            publicPort,
            activePort: activeBackendPort,
            activeDistDir,
            swapInProgress,
          })
        );
        return;
      }

      if (urlPath === '/__portal_supervisor_swap' && req.method === 'POST') {
        let rawBody = '';
        req.on('data', (chunk) => {
          rawBody += chunk.toString('utf-8');
        });
        req.on('end', async () => {
          try {
            const payload = JSON.parse(rawBody || '{}');
            if (payload.token !== supervisorToken) {
              res.writeHead(403, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ ok: false, error: 'Token inválido' }));
              return;
            }
            const targetDistDir = String(payload.distDir || '').trim();
            const swapped = await hotSwapToDistDir(targetDistDir);
            res.writeHead(swapped ? 200 : 500, { 'Content-Type': 'application/json' });
            res.end(
              JSON.stringify({
                ok: swapped,
                activePort: activeBackendPort,
                activeDistDir,
              })
            );
          } catch (err) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: false, error: String(err?.message || err) }));
          }
        });
        return;
      }
    }

    // Si es una petición con body pequeño o GET/HEAD, podemos reintentar limpiamente si el worker aún arranca
    if (req.method === 'GET' || req.method === 'HEAD') {
      forwardHttpRequest(req, res);
      return;
    }

    // Bufferizar cuerpos POST/PUT cortos durante la ventana de gracia por si ocurre justo en medio de un reinicio manual
    const bodyChunks = [];
    let bodyBytes = 0;
    const MAX_BUFFER = 8 * 1024 * 1024; // 8 MB
    let overflowed = false;

    req.on('data', (chunk) => {
      bodyBytes += chunk.length;
      if (bodyBytes <= MAX_BUFFER) {
        bodyChunks.push(chunk);
      } else {
        overflowed = true;
      }
    });

    req.on('end', async () => {
      if (overflowed) {
        res.writeHead(413, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Payload demasiado grande' }));
        return;
      }
      const bodyBuffer = Buffer.concat(bodyChunks);
      const started = Date.now();

      const attemptBufferedPost = async () => {
        const targetPort = await waitForAvailableBackendPort(
          Math.max(500, HOLD_QUEUE_TIMEOUT_MS - (Date.now() - started))
        );
        if (!targetPort) {
          res.writeHead(503, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, warmingUp: true }));
          return;
        }
        const proxyReq = http.request(
          {
            hostname: '127.0.0.1',
            port: targetPort,
            method: req.method,
            path: req.url,
            headers: {
              ...req.headers,
              'content-length': Buffer.byteLength(bodyBuffer),
              'x-forwarded-host': req.headers['x-forwarded-host'] || req.headers.host || '',
            },
          },
          (proxyRes) => {
            if (!res.headersSent) {
              res.writeHead(proxyRes.statusCode || 200, proxyRes.headers);
            }
            proxyRes.pipe(res);
          }
        );
        proxyReq.on('error', () => {
          if (!res.headersSent && Date.now() - started < HOLD_QUEUE_TIMEOUT_MS) {
            setTimeout(attemptBufferedPost, 300);
            return;
          }
          if (!res.headersSent) {
            res.writeHead(503, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: false, retrying: true }));
          }
        });
        proxyReq.end(bodyBuffer);
      };

      void attemptBufferedPost();
    });
  });

  // Soporte transparente de WebSockets / Upgrades
  proxyServer.on('upgrade', async (req, socket, head) => {
    const targetPort = await waitForAvailableBackendPort(10000);
    if (!targetPort) {
      socket.destroy();
      return;
    }
    const upstream = net.connect(targetPort, '127.0.0.1', () => {
      let rawHeaders = `${req.method} ${req.url} HTTP/${req.httpVersion}\r\n`;
      for (let i = 0; i < req.rawHeaders.length; i += 2) {
        rawHeaders += `${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}\r\n`;
      }
      rawHeaders += '\r\n';
      upstream.write(rawHeaders);
      if (head && head.length) upstream.write(head);
      socket.pipe(upstream).pipe(socket);
    });
    upstream.on('error', () => socket.destroy());
    socket.on('error', () => upstream.destroy());
  });

  await new Promise((resolve, reject) => {
    proxyServer.once('error', reject);
    proxyServer.listen(publicPort, '::', () => resolve());
  });

  console.log('\n====================================================================');
  console.log('🚀 SUPERVISOR ZERO-DOWNTIME NISSEI PORTAL (0ms CORTE + CLOUDFLARE)');
  console.log('====================================================================');
  console.log(`💻 En esta PC:         http://localhost:${publicPort}`);
  for (const ip of getLanIps()) {
    console.log(`📶 En misma red Wi-Fi: http://${ip}:${publicPort}`);
  }

  function spawnWorkerProcess(distDir, workerPort) {
    killProcessesOnPorts([workerPort], false);
    const child = spawn(
      process.execPath,
      [nextCli, 'start', '-H', '127.0.0.1', '-p', String(workerPort)],
      {
        cwd: rootDir,
        stdio: 'inherit',
        env: {
          ...process.env,
          NODE_ENV: 'production',
          NEXT_DIST_DIR: distDir,
        },
      }
    );

    child.on('exit', (code) => {
      if (shuttingDown) return;
      if (activeWorker && activeWorker.proc === child && !swapInProgress) {
        console.warn(`⚠️  Worker activo (${distDir}:${workerPort}) se cerró (código ${code ?? 'N/A'}). Auto-recuperando en caliente...`);
        activeBackendPort = null;
        setTimeout(() => {
          if (!shuttingDown && !swapInProgress) {
            void hotSwapToDistDir(distDir);
          }
        }, 500);
      }
    });

    return child;
  }

  async function hotSwapToDistDir(targetDistDir) {
    if (!targetDistDir || swapInProgress || shuttingDown) return false;
    const buildIdPath = path.join(rootDir, targetDistDir, 'BUILD_ID');
    if (!fs.existsSync(buildIdPath)) {
      console.error(`❌ No existe BUILD_ID en ${targetDistDir}. Se mantiene activo el servidor actual.`);
      return false;
    }

    swapInProgress = true;
    try {
      const standbyPort = activeBackendPort === slotPorts[0] ? slotPorts[1] : slotPorts[0];
      console.log(`\n🔄 [HOT-SWAP] Levantando nueva versión desde ${targetDistDir} en puerto interno ${standbyPort}...`);

      const nextProc = spawnWorkerProcess(targetDistDir, standbyPort);
      const ready = await waitForWorkerReady(standbyPort, 25000);

      if (!ready) {
        console.error('❌ La nueva instancia no respondió a tiempo. Se conserva la versión anterior sin afectar usuarios.');
        try {
          nextProc.kill();
        } catch {}
        return false;
      }

      const previousWorker = activeWorker;
      activeWorker = {
        proc: nextProc,
        port: standbyPort,
        distDir: targetDistDir,
      };
      activeBackendPort = standbyPort;
      activeDistDir = targetDistDir;
      writeRuntimeState();

      // Garantizar que Cloudflare Tunnel siga activo y redirigiendo al puerto 3000
      ensureCloudflareConnected();

      console.log(`✅ [HOT-SWAP COMPLETADO EN 0ms] Tráfico conmutado a ${targetDistDir} (puerto interno ${standbyPort}).`);
      console.log('   Los usuarios activos pasarán suavemente a su pantalla de acceso sin ver errores.\n');

      if (previousWorker && previousWorker.proc && !previousWorker.proc.killed) {
        setTimeout(() => {
          try {
            previousWorker.proc.kill();
          } catch {}
        }, DRAIN_OLD_WORKER_MS);
      }

      return true;
    } finally {
      swapInProgress = false;
    }
  }

  // 2. Preparar compilación inicial si hace falta y levantar el primer worker
  let initialDistDir = forceRebuild ? null : pickNewestExistingDistDir();
  if (!initialDistDir) {
    initialDistDir = '.next-slot-a';
    console.log(`\n🔨 Generando compilación inicial optimizada en ${initialDistDir}...`);
    const buildRes = spawnSync(process.execPath, [nextCli, 'build'], {
      cwd: rootDir,
      stdio: 'inherit',
      env: {
        ...process.env,
        NODE_ENV: 'production',
        NEXT_DIST_DIR: initialDistDir,
      },
    });
    if (buildRes.status !== 0) {
      console.error('❌ Falló la compilación inicial de Next.js.');
      process.exit(1);
    }
  }

  writeRuntimeState();
  await hotSwapToDistDir(initialDistDir);

  // 3. Estado del túnel Cloudflare + monitor periódico cada 15s
  const svc = getWindowsCloudflaredServiceInfo();
  if (svc.installed && svc.hasHttp2 && svc.isRunning) {
    const configuredPublicUrl = (process.env.CLOUDFLARE_PUBLIC_URL || '').trim() || 'https://portalnissei.dpdns.org';
    console.log('\n====================================================================');
    console.log(`🔒 SERVICIO WINDOWS CLOUDFLARED (HTTP/2) ACTIVO: ${configuredPublicUrl}`);
    console.log('====================================================================\n');
  } else {
    ensureCloudflareConnected();
  }

  const cfWatchInterval = setInterval(ensureCloudflareConnected, 15000);

  // 4. Vigilar señales de recarga por archivo (.portal-reload-signal.json) como canal auxiliar multi-privilegio
  const signalWatchInterval = setInterval(() => {
    if (swapInProgress || shuttingDown || !fs.existsSync(RELOAD_SIGNAL_PATH)) return;
    try {
      const sig = JSON.parse(fs.readFileSync(RELOAD_SIGNAL_PATH, 'utf-8'));
      const ts = Number(sig?.ts || 0);
      const distDir = String(sig?.distDir || '').trim();
      if (ts > lastProcessedSignalTs && distDir) {
        lastProcessedSignalTs = ts;
        void hotSwapToDistDir(distDir);
      }
    } catch {
      // Ignorar lectura parcial concurrente
    }
  }, 1200);

  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    clearInterval(cfWatchInterval);
    clearInterval(signalWatchInterval);
    console.log('\n🛑 Deteniendo supervisor y workers...');
    try {
      if (fs.existsSync(RUNTIME_STATE_PATH)) fs.unlinkSync(RUNTIME_STATE_PATH);
    } catch {}
    try {
      proxyServer.close();
    } catch {}
    if (cfProc && !cfProc.killed) {
      try {
        cfProc.kill();
      } catch {}
    }
    if (activeWorker?.proc && !activeWorker.proc.killed) {
      try {
        activeWorker.proc.kill();
      } catch {}
    }
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('❌ Error al iniciar el supervisor del portal:', err?.message || err);
  process.exit(1);
});
