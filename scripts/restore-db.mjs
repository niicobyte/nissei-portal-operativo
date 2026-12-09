#!/usr/bin/env node
/**
 * Restauración de backup JSON hacia MySQL local (o destino en .env.local).
 * Crea automáticamente la base de datos si no existe, recrea las tablas
 * e inserta todos los registros con Prepared Statements (?).
 *
 * Uso:
 *   node scripts/restore-db.mjs
 *   node scripts/restore-db.mjs backups/db-backup-20261209-190000.json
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

function assertSafeIdentifier(name) {
  if (!/^[a-zA-Z0-9_]+$/.test(name)) {
    throw new Error(`Identificador SQL inválido: ${name}`);
  }
  return name;
}

function deserializeValue(val) {
  if (val === null || val === undefined) return null;
  if (
    typeof val === 'object' &&
    !Array.isArray(val) &&
    val.__nisseiType === 'Buffer' &&
    typeof val.base64 === 'string'
  ) {
    return Buffer.from(val.base64, 'base64');
  }
  if (typeof val === 'object') {
    return JSON.stringify(val);
  }
  return val;
}

async function main() {
  loadEnvLocal();

  const argFile = process.argv[2];
  const backupPath = argFile
    ? path.resolve(rootDir, argFile)
    : path.join(rootDir, 'backups', 'latest-backup.json');

  if (!fs.existsSync(backupPath)) {
    console.error(`❌ No se encontró el archivo de backup: ${backupPath}`);
    process.exit(1);
  }

  const backup = JSON.parse(fs.readFileSync(backupPath, 'utf-8'));
  const tables = backup?.tables || {};
  const tableNames = Object.keys(tables);

  if (tableNames.length === 0) {
    console.error('❌ El archivo de backup no contiene tablas.');
    process.exit(1);
  }

  const host = process.env.MYSQL_HOST || 'localhost';
  const port = Number(process.env.MYSQL_PORT || 3306);
  const user = process.env.MYSQL_USER || 'root';
  const password = process.env.MYSQL_PASSWORD || '';
  const database = assertSafeIdentifier(process.env.MYSQL_DATABASE || 'nissei_portal');

  console.log(`\n🔌 Conectando a MySQL destino (${host}:${port}/${database})...`);
  const conn = await mysql.createConnection({
    host,
    port,
    user,
    password,
    connectTimeout: 15000,
    multipleStatements: false,
  });

  try {
    await conn.query(
      `CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
    await conn.query(`USE \`${database}\``);
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');

    let totalRestored = 0;

    for (const rawTable of tableNames) {
      const table = assertSafeIdentifier(rawTable);
      const entry = tables[rawTable];
      if (!entry?.createSql) continue;

      await conn.query(`DROP TABLE IF EXISTS \`${table}\``);
      await conn.query(entry.createSql);

      const rows = Array.isArray(entry.rows) ? entry.rows : [];
      if (rows.length > 0) {
        const cols = Object.keys(rows[0]).map(assertSafeIdentifier);
        const colList = cols.map((c) => `\`${c}\``).join(', ');
        const placeholders = cols.map(() => '?').join(', ');
        const insertSql = `INSERT INTO \`${table}\` (${colList}) VALUES (${placeholders})`;

        for (const row of rows) {
          const values = cols.map((c) => deserializeValue(row[c]));
          await conn.execute(insertSql, values);
        }
      }

      totalRestored += rows.length;
      console.log(`  ✅ ${table.padEnd(28)} -> ${rows.length} registros restaurados`);
    }

    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
    console.log(
      `\n🎉 Restauración completada: ${tableNames.length} tablas, ${totalRestored} registros en ${database}.\n`
    );
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('\n❌ Error al restaurar backup:', err?.code || '', err?.message || err);
  if (err?.errors?.length) {
    for (const sub of err.errors) {
      console.error('   ↳', sub.code, sub.message);
    }
  }
  process.exit(1);
});
