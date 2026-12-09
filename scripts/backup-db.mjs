#!/usr/bin/env node
/**
 * Backup completo de MySQL (Railway o Local) sin necesidad de mysqldump.
 * Exporta esquema (SHOW CREATE TABLE) + todas las filas (incluyendo BLOBs/JSON)
 * hacia la carpeta local `backups/` (ignorada en .gitignore).
 *
 * Uso:
 *   node scripts/backup-db.mjs --url "<MYSQL_PUBLIC_URL>"
 *   $env:BACKUP_MYSQL_URL="<MYSQL_PUBLIC_URL>"; node scripts/backup-db.mjs
 *   node scripts/backup-db.mjs   (usa MYSQL_PUBLIC_URL o MYSQL_* de .env.local)
 */

import mysql from 'mysql2/promise';
import fs from 'fs';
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

function getCliArg(flag) {
  const args = process.argv.slice(2);
  const idx = args.indexOf(flag);
  if (idx !== -1 && args[idx + 1]) return args[idx + 1];
  return '';
}

function resolveConnectionOptions() {
  loadEnvLocal();
  const explicitUrl =
    getCliArg('--url') ||
    process.env.BACKUP_MYSQL_URL ||
    process.env.MYSQL_PUBLIC_URL ||
    process.env.MYSQL_URL ||
    process.env.DATABASE_URL ||
    '';

  if (explicitUrl) {
    const parsed = new URL(explicitUrl);
    return {
      host: parsed.hostname,
      port: Number(parsed.port || 3306),
      user: decodeURIComponent(parsed.username || 'root'),
      password: decodeURIComponent(parsed.password || ''),
      database: parsed.pathname.replace(/^\//, '') || 'railway',
      connectTimeout: 15000,
    };
  }

  return {
    host: process.env.MYSQL_HOST || 'localhost',
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER || 'root',
    password: process.env.MYSQL_PASSWORD || '',
    database: process.env.MYSQL_DATABASE || 'nissei_portal',
    connectTimeout: 15000,
  };
}

function serializeValue(val) {
  if (val === null || val === undefined) return null;
  if (Buffer.isBuffer(val)) {
    return { __nisseiType: 'Buffer', base64: val.toString('base64') };
  }
  if (val instanceof Uint8Array) {
    return { __nisseiType: 'Buffer', base64: Buffer.from(val).toString('base64') };
  }
  if (val instanceof Date) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${val.getFullYear()}-${pad(val.getMonth() + 1)}-${pad(val.getDate())} ${pad(val.getHours())}:${pad(val.getMinutes())}:${pad(val.getSeconds())}`;
  }
  return val;
}

function assertSafeIdentifier(name) {
  if (!/^[a-zA-Z0-9_]+$/.test(name)) {
    throw new Error(`Nombre de tabla inválido: ${name}`);
  }
  return name;
}

async function main() {
  const cfg = resolveConnectionOptions();
  console.log(`\n🔌 Conectando a MySQL (${cfg.host}:${cfg.port}/${cfg.database})...`);

  const conn = await mysql.createConnection(cfg);
  try {
    const [tableRows] = await conn.query('SHOW TABLES');
    const tableNames = tableRows.map((row) => String(Object.values(row)[0]));

    if (tableNames.length === 0) {
      console.log('⚠️  No se encontraron tablas en la base de datos.');
      return;
    }

    const backup = {
      version: 1,
      exportedAt: new Date().toISOString(),
      sourceHost: cfg.host,
      sourceDatabase: cfg.database,
      tables: {},
    };

    let totalRows = 0;
    for (const rawTable of tableNames) {
      const table = assertSafeIdentifier(rawTable);
      const [createRows] = await conn.query(`SHOW CREATE TABLE \`${table}\``);
      const createSql =
        createRows?.[0]?.['Create Table'] ||
        Object.values(createRows?.[0] || {})[1] ||
        '';

      const [rows] = await conn.query(`SELECT * FROM \`${table}\``);
      const serializedRows = Array.isArray(rows)
        ? rows.map((r) => {
            const out = {};
            for (const [col, val] of Object.entries(r)) {
              out[col] = serializeValue(val);
            }
            return out;
          })
        : [];

      backup.tables[table] = {
        createSql,
        rowCount: serializedRows.length,
        rows: serializedRows,
      };
      totalRows += serializedRows.length;
      console.log(`  ✅ ${table.padEnd(28)} -> ${serializedRows.length} registros`);
    }

    const backupsDir = path.join(rootDir, 'backups');
    fs.mkdirSync(backupsDir, { recursive: true });

    const now = new Date();
    const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
      now.getDate()
    ).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(
      now.getMinutes()
    ).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;

    const filePath = path.join(backupsDir, `db-backup-${stamp}.json`);
    const latestPath = path.join(backupsDir, 'latest-backup.json');
    const jsonPayload = JSON.stringify(backup, null, 2);

    fs.writeFileSync(filePath, jsonPayload, 'utf-8');
    fs.writeFileSync(latestPath, jsonPayload, 'utf-8');

    const sizeMb = (Buffer.byteLength(jsonPayload, 'utf-8') / (1024 * 1024)).toFixed(2);
    console.log(`\n🎉 Backup completado: ${tableNames.length} tablas, ${totalRows} registros (${sizeMb} MB)`);
    console.log(`📁 Archivo guardado: ${filePath}`);
    console.log(`📁 Copia rápida:     ${latestPath}\n`);
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('\n❌ Error al generar backup:', err?.code || '', err?.message || err);
  if (err?.errors?.length) {
    for (const sub of err.errors) {
      console.error('   ↳', sub.code, sub.message);
    }
  }
  process.exit(1);
});
