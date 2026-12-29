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
