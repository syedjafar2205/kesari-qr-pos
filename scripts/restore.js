import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
const dbPath = path.join(dataDir, 'kesari.sqlite');
const backupDir = path.join(dataDir, 'backups');

const arg = process.argv[2];
let sourceFile = arg ? path.resolve(arg) : null;
if (!sourceFile) {
  const files = fs.existsSync(backupDir)
    ? fs.readdirSync(backupDir).filter((f) => f.endsWith('.sqlite')).sort().reverse()
    : [];
  if (!files.length) {
    console.error('No backups found. Pass a backup path or run npm run backup first.');
    process.exit(1);
  }
  sourceFile = path.join(backupDir, files[0]);
}

if (!fs.existsSync(sourceFile)) {
  console.error(`Backup file not found: ${sourceFile}`);
  process.exit(1);
}

// Verify integrity of backup before overwriting live DB
const check = new DatabaseSync(sourceFile, { readOnly: true });
const integrity = check.prepare('PRAGMA integrity_check').get();
const orders = check.prepare('SELECT COUNT(*) AS c FROM orders').get().c;
const dishes = check.prepare('SELECT COUNT(*) AS c FROM menu_items').get().c;
check.close();

if (integrity.integrity_check !== 'ok') {
  console.error('Backup integrity check FAILED:', integrity);
  process.exit(1);
}

fs.mkdirSync(dataDir, { recursive: true });
if (fs.existsSync(dbPath)) {
  fs.copyFileSync(dbPath, `${dbPath}.pre-restore`);
}
fs.copyFileSync(sourceFile, dbPath);
for (const ext of ['-wal', '-shm']) {
  if (fs.existsSync(dbPath + ext)) fs.unlinkSync(dbPath + ext);
}

console.log(`Restored ${path.basename(sourceFile)} -> ${dbPath}`);
console.log(`Verified: integrity=ok, orders=${orders}, dishes=${dishes}`);
