#!/usr/bin/env node
/**
 * Compilador inteligente con Hot-Swap Zero-Downtime para NISSEI Portal Operativo.
 *
 * - Si el supervisor local (`start-portal-tunnel.mjs` / `iniciar-portal-nissei.cmd`) está activo:
 *   1. Detecta cuál slot está sirviendo actualmente a los usuarios (ej. `.next-slot-a`).
 *   2. Compila los nuevos cambios en el slot INACTIVO (ej. `.next-slot-b`) sin tocar el servidor en vivo.
 *   3. Ordena al supervisor levantar el nuevo worker, verificar `/api/version` + `/login` + Cloudflare
 *      y conmutar el tráfico en 0ms sin errores 502 ni cortes para los usuarios activos.
 * - Si el supervisor local NO está corriendo (ej. Railway, CI o servidor apagado):
 *   Ejecuta `next build` estándar sobre `.next`.
 */

import { spawnSync } from 'child_process';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const RUNTIME_STATE_PATH = path.join(rootDir, '.portal-runtime.json');
const RELOAD_SIGNAL_PATH = path.join(rootDir, '.portal-reload-signal.json');

function fetchSupervisorStatus(port = 3000) {
  return new Promise((resolve) => {
    const req = http.get(
      {
        hostname: '127.0.0.1',
        port,
        path: '/__portal_supervisor_status',
        timeout: 1000,
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk.toString('utf-8');
        });
        res.on('end', () => {
          if (res.statusCode === 200) {
            try {
              const parsed = JSON.parse(data);
              if (parsed?.ok) {
                resolve(parsed);
                return;
              }
            } catch {}
          }
          resolve(null);
        });
      }
    );
    req.on('error', () => resolve(null));
    req.on('timeout', () => {
      req.destroy();
      resolve(null);
    });
  });
}

function postSupervisorSwap(port, token, distDir) {
  return new Promise((resolve) => {
    const payload = JSON.stringify({ token, distDir });
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: '/__portal_supervisor_swap',
        method: 'POST',
        timeout: 30000,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk.toString('utf-8');
        });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data);
            resolve(Boolean(res.statusCode === 200 && parsed?.ok));
          } catch {
            resolve(false);
          }
        });
      }
    );
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.end(payload);
  });
}

async function main() {
  const nextCli = path.join(rootDir, 'node_modules', 'next', 'dist', 'bin', 'next');

  let runtimeFile = null;
  if (fs.existsSync(RUNTIME_STATE_PATH)) {
    try {
      runtimeFile = JSON.parse(fs.readFileSync(RUNTIME_STATE_PATH, 'utf-8'));
    } catch {}
  }

  const publicPort = Number(runtimeFile?.publicPort || process.env.PORT || 3000);
  const supervisor = await fetchSupervisorStatus(publicPort);

  if (!supervisor) {
    // Modo estándar (Railway / CI / servidor local detenido o modo clásico)
    const targetDist = (process.env.NEXT_DIST_DIR || '.next').trim() || '.next';
    const buildRes = spawnSync(process.execPath, [nextCli, 'build'], {
      cwd: rootDir,
      stdio: 'inherit',
      env: {
        ...process.env,
        NEXT_DIST_DIR: targetDist,
      },
    });
    process.exit(buildRes.status ?? 1);
  }

  // Modo Zero-Downtime Hot-Swap: compilar en el slot inactivo mientras el servidor actual sigue atendiendo
  const currentDist = String(supervisor.activeDistDir || runtimeFile?.activeDistDir || '').trim();
  const inactiveDist = currentDist === '.next-slot-a' ? '.next-slot-b' : '.next-slot-a';

  console.log(`\n🛡️  [ZERO-DOWNTIME BUILD] Servidor activo en "${currentDist || 'actual'}".`);
  console.log(`🔨 Compilando nueva versión en "${inactiveDist}" sin interrumpir a los usuarios conectados...\n`);

  const buildRes = spawnSync(process.execPath, [nextCli, 'build'], {
    cwd: rootDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      NODE_ENV: 'production',
      NEXT_DIST_DIR: inactiveDist,
    },
  });

  if (buildRes.status !== 0) {
    console.error('\n❌ La compilación falló. El servidor actual sigue funcionando sin ningún corte.');
    process.exit(buildRes.status ?? 1);
  }

  console.log('\n🔄 Aplicando Hot-Swap sin corte (0ms) y verificando túnel Cloudflare...');

  let swapped = false;
  if (runtimeFile?.token) {
    swapped = await postSupervisorSwap(publicPort, runtimeFile.token, inactiveDist);
  }

  if (!swapped) {
    // Canal auxiliar por archivo (por ejemplo si el supervisor corre en consola elevada distinta)
    fs.writeFileSync(
      RELOAD_SIGNAL_PATH,
      JSON.stringify({ ts: Date.now(), distDir: inactiveDist }, null, 2),
      'utf-8'
    );
    const waitStart = Date.now();
    while (Date.now() - waitStart < 25000) {
      await new Promise((r) => setTimeout(r, 600));
      const statusNow = await fetchSupervisorStatus(publicPort);
      if (statusNow?.activeDistDir === inactiveDist) {
        swapped = true;
        break;
      }
    }
  }

  if (swapped) {
    console.log('✅ Servidor actualizado en vivo (0ms de caída) y conectado a Cloudflare.');
    console.log('   Los operadores activos verán directamente su usuario para volver a ingresar.\n');
  } else {
    console.warn('⚠️  La compilación terminó, pero no se confirmó la conmutación automática del supervisor.');
  }
}

main().catch((err) => {
  console.error('❌ Error en smart-build:', err?.message || err);
  process.exit(1);
});
