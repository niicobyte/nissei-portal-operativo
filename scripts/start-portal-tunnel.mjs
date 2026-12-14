#!/usr/bin/env node
/**
 * Inicia el Portal Operativo NISSEI en modo producción local (puerto 3000)
 * conectado a MariaDB/MySQL local y levanta Cloudflare Tunnel en modo HTTP/2 (TCP)
 * para máxima estabilidad y velocidad a través de firewalls corporativos (Fortinet).
 *
 * Uso:
 *   npm run portal:online
 *   node scripts/start-portal-tunnel.mjs
 *   node scripts/start-portal-tunnel.mjs --rebuild
 */

import { spawn, spawnSync } from 'child_process';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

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
    for (const net of list || []) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

/**
 * Libera procesos previos en el puerto 3000 o instancias sueltas de cloudflared del usuario,
 * y si detecta el servicio Windows 'Cloudflared' corriendo en modo QUIC (que pierde paquetes en Fortinet),
 * solicita detenerlo/deshabilitarlo una sola vez para evitar conectores fantasma duplicados.
 */
function cleanupStaleProcesses(port) {
  if (process.platform !== 'win32') return;
  const psScript = `
    $myPid = ${process.pid};
    Get-Process cloudflared -ErrorAction SilentlyContinue | Where-Object { $_.SessionId -ne 0 } | Stop-Process -Force -ErrorAction SilentlyContinue;
    $conns = Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue;
    foreach ($c in $conns) {
      if ($c.OwningProcess -and $c.OwningProcess -ne $myPid) {
        Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue;
      }
    }
  `;
  spawnSync('powershell.exe', ['-NoProfile', '-Command', psScript], {
    stdio: 'ignore',
    windowsHide: true,
    timeout: 5000,
  });
}

function waitForLocalServer(port, timeoutMs = 20000) {
  const started = Date.now();
  return new Promise((resolve) => {
    const attempt = () => {
      const req = http.get(
        {
          hostname: '127.0.0.1',
          port,
          path: '/api/version',
          timeout: 1500,
        },
        (res) => {
          res.resume();
          if (res.statusCode && res.statusCode < 500) {
            resolve(true);
            return;
          }
          retry();
        }
      );
      req.on('error', retry);
      req.on('timeout', () => {
        req.destroy();
        retry();
      });
    };

    const retry = () => {
      if (Date.now() - started >= timeoutMs) {
        resolve(false);
        return;
      }
      setTimeout(attempt, 250);
    };

    attempt();
  });
}

function isWindowsServiceHttp2Active() {
  if (process.platform !== 'win32') return false;
  try {
    const qc = spawnSync('sc.exe', ['qc', 'Cloudflared'], { encoding: 'utf-8', windowsHide: true });
    const q = spawnSync('sc.exe', ['query', 'Cloudflared'], { encoding: 'utf-8', windowsHide: true });
    const hasHttp2 = /--protocol\s+http2/i.test(qc.stdout || '');
    const isRunning = /\bRUNNING\b/i.test(q.stdout || '');
    return hasHttp2 && isRunning;
  } catch {
    return false;
  }
}

async function main() {
  loadEnvLocal();

  const port = Number(process.env.PORT || 3000);
  const forceRebuild = process.argv.includes('--rebuild');
  const buildIdPath = path.join(rootDir, '.next', 'BUILD_ID');
  const nextCli = path.join(rootDir, 'node_modules', 'next', 'dist', 'bin', 'next');

  cleanupStaleProcesses(port);

  if (forceRebuild || !fs.existsSync(buildIdPath)) {
    console.log('\n🔨 Generando compilación optimizada de Next.js...');
    const buildRes = spawnSync(process.execPath, [nextCli, 'build'], {
      cwd: rootDir,
      stdio: 'inherit',
      env: process.env,
    });
    if (buildRes.status !== 0) {
      console.error('❌ Falló la compilación de Next.js.');
      process.exit(1);
    }
  }

  console.log('\n====================================================================');
  console.log('🚀 INICIANDO NISSEI PORTAL OPERATIVO (PRODUCCIÓN + TÚNEL HTTP/2)');
  console.log('====================================================================');
  console.log(`💻 En esta PC:         http://localhost:${port}`);
  for (const ip of getLanIps()) {
    console.log(`📶 En misma red Wi-Fi: http://${ip}:${port}`);
  }

  const nextProc = spawn(
    process.execPath,
    [nextCli, 'start', '-H', '::', '-p', String(port)],
    {
      cwd: rootDir,
      stdio: 'inherit',
      env: process.env,
    }
  );

  // Esperar a que Next.js esté 100% listo en el puerto 3000 antes de registrar el túnel en Cloudflare
  const serverReady = await waitForLocalServer(port, 20000);
  if (!serverReady) {
    console.warn('⚠️  Next.js tardó más de lo esperado en responder, conectando túnel igualmente...');
  }

  const cloudflaredBin = findCloudflaredBin();
  let cfProc = null;
  let shuttingDown = false;

  const startTunnel = () => {
    if (!cloudflaredBin || shuttingDown) return;

    const tunnelToken = (process.env.CLOUDFLARE_TUNNEL_TOKEN || '').trim();
    const configuredPublicUrl = (process.env.CLOUDFLARE_PUBLIC_URL || '').trim();
    // --protocol http2 usa TCP/TLS puro y evita que firewalls Fortinet bloqueen/pierdan paquetes UDP QUIC
    const cfArgs = tunnelToken
      ? ['tunnel', '--no-autoupdate', '--protocol', 'http2', 'run', '--token', tunnelToken]
      : ['tunnel', '--no-autoupdate', '--protocol', 'http2', '--url', `http://127.0.0.1:${port}`];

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
        const fixedUrl = configuredPublicUrl || '(Dominio fijo en Cloudflare Zero Trust)';
        try {
          if (configuredPublicUrl) {
            fs.writeFileSync(path.join(rootDir, '.local-tunnel-url.txt'), `${configuredPublicUrl}\n`, 'utf-8');
          }
        } catch {
          // Ignorar error de escritura auxiliar
        }
        console.log('\n====================================================================');
        console.log(`🔒 TÚNEL CLOUDFLARE FIJO CONECTADO (HTTP/2): ${fixedUrl}`);
        console.log('   (Conexión TCP estable contra cortes y sin necesidad de tocar Cloudflare)');
        console.log('====================================================================\n');
      }

      if (/\bERR\b|failed to|unable to/i.test(text)) {
        process.stderr.write(`[cloudflared] ${text}`);
      }

      const match = text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
      if (match && !announcedUrl) {
        announcedUrl = true;
        const publicUrl = match[0];
        try {
          fs.writeFileSync(path.join(rootDir, '.local-tunnel-url.txt'), `${publicUrl}\n`, 'utf-8');
        } catch {
          // Ignorar error de escritura auxiliar
        }
        console.log('\n====================================================================');
        console.log(`🌍 ENLACE PÚBLICO HTTPS ACTIVO: ${publicUrl}`);
        console.log('   (Abrilo desde cualquier otra notebook, tablet o celular)');
        console.log('====================================================================\n');
      }
    };

    cfProc.stdout.on('data', inspectOutput);
    cfProc.stderr.on('data', inspectOutput);
    cfProc.on('exit', (code) => {
      if (shuttingDown) return;
      console.warn(`⚠️  Cloudflare Tunnel se desconectó (código ${code ?? 'N/A'}). Reconectando en 3s...`);
      setTimeout(startTunnel, 3000);
    });
  };

  if (isWindowsServiceHttp2Active()) {
    const configuredPublicUrl = (process.env.CLOUDFLARE_PUBLIC_URL || '').trim() || 'https://portalnissei.dpdns.org';
    console.log('\n====================================================================');
    console.log(`🔒 SERVICIO WINDOWS CLOUDFLARED (HTTP/2) ACTIVO: ${configuredPublicUrl}`);
    console.log('====================================================================\n');
  } else if (!cloudflaredBin) {
    console.warn('\n⚠️  No se encontró cloudflared instalado. El portal funciona en red local.');
  } else {
    startTunnel();
  }

  const shutdown = () => {
    shuttingDown = true;
    console.log('\n🛑 Deteniendo servidor y túnel...');
    if (cfProc && !cfProc.killed) cfProc.kill();
    if (!nextProc.killed) nextProc.kill();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  nextProc.on('exit', (code) => {
    shuttingDown = true;
    if (cfProc && !cfProc.killed) cfProc.kill();
    process.exit(code ?? 0);
  });
}

main().catch((err) => {
  console.error('❌ Error al iniciar el portal:', err?.message || err);
  process.exit(1);
});
