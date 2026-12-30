import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
const dbPath = path.join(dataDir, 'kesari.sqlite');
const backupDir = path.join(dataDir, 'backups');

fs.mkdirSync(backupDir, { recursive: true });
if (!fs.existsSync(dbPath)) {
  console.error(`Database not found at ${dbPath}. Start server.js once first.`);
  process.exit(1);
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const outFile = path.join(backupDir, `kesari-backup-${stamp}.sqlite`);
const db = new DatabaseSync(dbPath);
db.exec(`VACUUM INTO '${outFile.replace(/'/g, "''")}'`);
db.close();

const size = fs.statSync(outFile).size;
console.log(`Backup created: ${outFile} (${size} bytes)`);

// Retention cleanup: keep newest N backups (default 14) so disk never fills up
const keepCount = Math.max(1, Number(process.env.BACKUP_KEEP_COUNT || 14));
const allBackups = fs
  .readdirSync(backupDir)
  .filter((f) => f.startsWith('kesari-backup-') && f.endsWith('.sqlite'))
  .sort()
  .reverse();

for (const oldFile of allBackups.slice(keepCount)) {
  const full = path.join(backupDir, oldFile);
  fs.unlinkSync(full);
  console.log(`Pruned old backup: ${oldFile}`);
}
