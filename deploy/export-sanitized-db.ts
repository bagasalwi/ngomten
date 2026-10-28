import { createRequire } from 'node:module';
import { mkdir, writeFile, rename } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';

const require = createRequire(new URL('../packages/database/package.json', import.meta.url));
const mysql = require('mysql2/promise');
const secretKey = /password|passwd|passphrase|credential|secret|authorization|cookie|private.?key|api.?key|signing.?key|(?:access|refresh|auth|bearer|session|id)[_.-]?token|^token$|^token[_-]/i;
const markers = [
  /gh[pousr]_[A-Za-z0-9]{20,}/g,
  /github_pat_[A-Za-z0-9_]{20,}/g,
  /sk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}/g,
  /AIza[A-Za-z0-9_-]{30,}/g,
  /AKIA[0-9A-Z]{16}/g,
  /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g,
  /\$(?:argon2(?:id|i|d)|2[aby])\$[^\s"'\\]+/g,
  /-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?-----END [^-]*PRIVATE KEY-----/g,
];
const sensitiveSelector = (value: any) => ['key', 'name', 'field'].some(k => typeof value?.[k] === 'string' && secretKey.test(value[k]));

export function collectSecrets(value: any, secrets: Set<string>, key = ''): void {
  if (typeof value === 'string') {
    if (secretKey.test(key) && value.length >= 8) secrets.add(value);
    try { collectSecrets(JSON.parse(value), secrets, key); } catch { /* plain text */ }
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      collectSecrets(v, secrets, sensitiveSelector(value) && ['value', 'oldValue', 'newValue'].includes(k) ? 'secret' : k);
    }
  }
}

/** Sanitize in memory; raw rows and connection credentials are never written to disk. */
export function sanitize(value: any, secrets: string[], key = ''): any {
  if (value === null || value === undefined) return null;
  if (secretKey.test(key)) return '';
  if (Array.isArray(value)) return value.map(v => sanitize(v, secrets));
  if (typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k,
      sensitiveSelector(value) && ['value', 'oldValue', 'newValue'].includes(k) ? '' : sanitize(v, secrets, k),
    ]));
  }
  if (typeof value !== 'string') return value;
  try {
    const parsed = JSON.parse(value);
    if (parsed && typeof parsed === 'object') return JSON.stringify(sanitize(parsed, secrets));
  } catch { /* plain text */ }
  let clean = value;
  for (const secret of secrets) clean = clean.split(secret).join('[REDACTED]');
  for (const pattern of markers) clean = clean.replace(pattern, '[REDACTED]');
  clean = clean.replace(/\bBearer\s+[^\s"'\\,;]+/gi, 'Bearer [REDACTED]');
  clean = clean.replace(/\b(password|passwd|api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|authorization|cookie)\s*[:=]\s*["']?[^\s"'\\,;]+/gi, '$1=[REDACTED]');
  // Preserve ordinary source parameters (e.g. YouTube v=), remove signed access.
  clean = clean.replace(/(?:https?|mysql|redis):\/\/[^\s<>"'\\]+/gi, raw => {
    try {
      const url = new URL(raw);
      if (url.username || url.password) { url.username = ''; url.password = ''; }
      for (const name of [...url.searchParams.keys()]) {
        if (secretKey.test(name) || /^(?:sig|signature|key|auth|policy|hmac|oh|oe|x-amz-.+|x-goog-.+)$/i.test(name)) url.searchParams.set(name, '[REDACTED]');
      }
      return url.toString();
    } catch { return raw; }
  });
  return clean;
}

export function sanitizeRow(table: string, row: Record<string, any>, secrets: string[], userNumber: number) {
  const clean = sanitize(row, secrets);
  if (table === 'users') {
    clean.password_hash = null;
    clean.email = `user-${userNumber}@example.invalid`;
    clean.username = `snapshot-user-${userNumber}`;
    clean.name = `Snapshot user ${userNumber}`;
    clean.session_version = Number(row.session_version || 1) + 1;
  }
  if (table === 'social_accounts') {
    clean.credential_data = '{}'; clean.credential_expires_at = null; clean.is_active = 0;
  }
  // Push subscriptions reach real phones: a restored copy (preview) must never notify them. Blank
  // keys make the sender delete each row the first time it would be used.
  if (table === 'push_subscriptions') {
    clean.endpoint = 'https://push.invalid/sanitized'; clean.p256dh = ''; clean.auth = '';
  }
  if (table === 'app_settings' && secretKey.test(row.key)) clean.value = '""';
  if (['jobs', 'renders', 'publications'].includes(table) && ['pending', 'queued', 'running', 'processing', 'rendering', 'scheduled', 'publishing', 'retrying'].includes(row.status)) {
    clean.status = 'failed'; clean.error = 'Disabled in sanitized snapshot; recreate explicitly after restore.';
    if ('locked_at' in clean) clean.locked_at = null;
    if ('lease_expires_at' in clean) clean.lease_expires_at = null;
  }
  return clean;
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
  const output = resolve(process.argv[2] || 'packages/database/snapshots/mokusocial.sanitized.sql.gz');
  if (!output.endsWith('.sanitized.sql.gz')) throw new Error('Output must end in .sanitized.sql.gz');
  const url = new URL(process.env.DATABASE_URL);
  const connection = await mysql.createConnection({ host: url.hostname, port: Number(url.port || 3306),
    user: decodeURIComponent(url.username), password: decodeURIComponent(url.password), database: decodeURIComponent(url.pathname.slice(1)),
    dateStrings: true, supportBigNumbers: true, bigNumberStrings: true, charset: 'utf8mb4', });
  const tables: { name: string; ddl: string; columns: string[]; rows: any[] }[] = [];
  try {
    await connection.query("SET time_zone = '+00:00'");
    await connection.query('SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    await connection.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
    const [inventory] = await connection.query("SELECT TABLE_NAME name, ENGINE engine, TABLE_TYPE kind FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME");
    if (inventory.some((t: any) => t.engine !== 'InnoDB' || t.kind !== 'BASE TABLE')) throw new Error('Only InnoDB base tables are supported');
    for (const object of ['TRIGGERS', 'ROUTINES', 'EVENTS']) {
      const schemaField = object === 'ROUTINES' ? 'ROUTINE_SCHEMA' : object === 'TRIGGERS' ? 'TRIGGER_SCHEMA' : 'EVENT_SCHEMA';
      const [rows] = await connection.query(`SELECT COUNT(*) n FROM information_schema.${object} WHERE ${schemaField} = DATABASE()`);
      if (Number(rows[0].n)) throw new Error(`Review ${object} before exporting`);
    }
    for (const table of inventory) {
      const [definitions] = await connection.query(`SHOW CREATE TABLE ${mysql.escapeId(table.name)}`);
      const [columns] = await connection.query(`SHOW COLUMNS FROM ${mysql.escapeId(table.name)}`);
      const primary = columns.filter((c: any) => c.Key === 'PRI').map((c: any) => mysql.escapeId(c.Field));
      const [rows] = await connection.query(`SELECT * FROM ${mysql.escapeId(table.name)}${primary.length ? ' ORDER BY ' + primary.join(',') : ''}`);
      tables.push({ name: table.name, ddl: definitions[0]['Create Table'], columns: columns.map((c: any) => c.Field), rows });
    }
    await connection.rollback();
  } finally { await connection.end(); }

  const secrets = new Set<string>();
  for (const [key, value] of Object.entries(process.env)) if (value && secretKey.test(key) && value.length >= 8) secrets.add(value);
  if (url.password.length >= 8) secrets.add(decodeURIComponent(url.password));
  for (const table of tables) for (const row of table.rows) {
    collectSecrets(row, secrets);
    if (table.name === 'users' && row.email?.length >= 8) secrets.add(row.email);
  }
  const orderedSecrets = [...secrets].sort((a, b) => b.length - a.length);
  const lines = [
    '-- Sanitized application snapshot. Import into an EMPTY local database.',
    '-- Passwords and credentials removed; active external jobs disabled. Media files are separate.',
    'SET NAMES utf8mb4;', "SET time_zone = '+00:00';", "SET SQL_MODE = 'NO_AUTO_VALUE_ON_ZERO';",
    'SET FOREIGN_KEY_CHECKS = 0;',
    ...tables.map(t => t.ddl + ';'),
    'START TRANSACTION;',
  ];
  const counts: Record<string, number> = {};
  for (const table of tables) {
    counts[table.name] = table.rows.length;
    for (const [index, row] of table.rows.entries()) {
      const clean = sanitizeRow(table.name, row, orderedSecrets, index + 1);
      const values = table.columns.map(column => {
        const value = clean[column];
        return mysql.escape(value && typeof value === 'object' ? JSON.stringify(value) : value);
      });
      lines.push(`INSERT INTO ${mysql.escapeId(table.name)} (${table.columns.map((c: string) => mysql.escapeId(c)).join(',')}) VALUES (${values.join(',')});`);
    }
  }
  lines.push('COMMIT;', 'SET FOREIGN_KEY_CHECKS = 1;', '');
  const sql = lines.join('\n');
  for (const secret of orderedSecrets) {
    if (sql.includes(secret) || sql.includes(mysql.escape(secret).slice(1, -1))) throw new Error('Export still contains a known secret; no dump written');
  }
  for (const pattern of markers) { pattern.lastIndex = 0; if (pattern.test(sql)) throw new Error('Export failed credential pattern scan; no dump written'); }
  const compressed = gzipSync(Buffer.from(sql), { level: 9 });
  const manifest = { generatedAt: new Date().toISOString(), format: 'sanitized-mariadb-sql-v1',
    sha256: createHash('sha256').update(compressed).digest('hex'), sqlSha256: createHash('sha256').update(sql).digest('hex'),
    compressedBytes: compressed.length, sqlBytes: Buffer.byteLength(sql), tables: counts,
    sanitization: ['Passwords and known credentials removed', 'Users anonymized; references retained', 'Social accounts inactive', 'Active jobs/renders/publications disabled', 'Signed access parameters removed', 'Raw data never written to disk'], };
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output + '.part', compressed, { mode: 0o600 });
  await rename(output + '.part', output);
  await writeFile(output + '.json', JSON.stringify(manifest, null, 2) + '\n');
  console.log(JSON.stringify(manifest, null, 2));
}

if (import.meta.main) main().catch(() => {
  // Database error messages can contain SQL or connection credentials.
  console.error('Sanitized export failed; raw database details suppressed. Review schema and connection configuration.');
  process.exitCode = 1;
});
