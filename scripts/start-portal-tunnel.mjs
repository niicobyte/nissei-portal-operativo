#!/usr/bin/env node
/**
 * Inicia el Portal Operativo NISSEI en modo producción local (puerto 3000)
 * conectado a MariaDB/MySQL local y levanta Cloudflare Tunnel automáticamente.
 *
 * Uso:
 *   npm run portal:online
 *   node scripts/start-portal-tunnel.mjs
 *   node scripts/start-portal-tunnel.mjs --rebuild
 */

import { spawn, spawnSync } from 'child_process';
import fs from 'fs';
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

async function main() {
  loadEnvLocal();

  const port = Number(process.env.PORT || 3000);
  const forceRebuild = process.argv.includes('--rebuild');
  const buildIdPath = path.join(rootDir, '.next', 'BUILD_ID');
  const nextCli = path.join(rootDir, 'node_modules', 'next', 'dist', 'bin', 'next');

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
  console.log('🚀 INICIANDO NISSEI PORTAL OPERATIVO (SERVIDOR LOCAL + TÚNEL HTTPS)');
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

  const cloudflaredBin = findCloudflaredBin();
  let cfProc = null;

  if (!cloudflaredBin) {
    console.warn('\n⚠️  No se encontró cloudflared instalado. El portal funciona en red local.');
  } else {
    const tunnelToken = (process.env.CLOUDFLARE_TUNNEL_TOKEN || '').trim();
    const configuredPublicUrl = (process.env.CLOUDFLARE_PUBLIC_URL || '').trim();
    const cfArgs = tunnelToken
      ? ['tunnel', '--no-autoupdate', 'run', '--token', tunnelToken]
      : ['tunnel', '--no-autoupdate', '--url', `http://localhost:${port}`];

    console.log(
      tunnelToken
        ? `🌐 Conectando Cloudflare Tunnel fijo${configuredPublicUrl ? ` (${configuredPublicUrl})` : ''}...`
        : '🌐 Generando enlace público HTTPS gratuito con Cloudflare Tunnel...'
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
        console.log(`🔒 TÚNEL CLOUDFLARE FIJO CONECTADO: ${fixedUrl}`);
        console.log('   (Enlace permanente HTTPS protegido por la red de Cloudflare)');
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
      if (code !== 0 && code !== null) {
        console.warn(`⚠️  Cloudflare Tunnel finalizó con código ${code}.`);
      }
    });
  }

  const shutdown = () => {
    console.log('\n🛑 Deteniendo servidor y túnel...');
    if (cfProc && !cfProc.killed) cfProc.kill();
    if (!nextProc.killed) nextProc.kill();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  nextProc.on('exit', (code) => {
    if (cfProc && !cfProc.killed) cfProc.kill();
    process.exit(code ?? 0);
  });
}

main().catch((err) => {
  console.error('❌ Error al iniciar el portal:', err?.message || err);
  process.exit(1);
});
