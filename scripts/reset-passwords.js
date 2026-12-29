// Reset Owner & Staff passwords for all 3 showcase restaurants cleanly
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase, DEFAULT_BRAND_USERS } from '../lib/db.js';
import { hashPassword } from '../lib/auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
const dbPath = path.join(dataDir, 'kesari.sqlite');

process.env.RESET_DEMO_PASSWORDS = '1';
const db = openDatabase(dbPath);
const customOwnerPw = process.argv[2] && process.argv[2].length >= 8 ? process.argv[2] : null;

for (const cfg of DEFAULT_BRAND_USERS) {
  const pw = customOwnerPw || cfg.ownerPass;
  db.prepare('UPDATE users SET password_hash = ?, is_default_password = ? WHERE LOWER(email) = ?').run(
    hashPassword(pw),
    customOwnerPw ? 0 : 1,
    cfg.ownerEmail
  );
  db.prepare('UPDATE users SET password_hash = ?, is_default_password = 1 WHERE LOWER(email) = ?').run(
    hashPassword('staff123'),
    cfg.staffEmail
  );
  console.log(`✓ ${cfg.slug}`);
  console.log(`    Owner: ${cfg.ownerEmail} / ${pw}`);
  console.log(`    Staff: ${cfg.staffEmail} / staff123`);
}

db.exec('DELETE FROM sessions;'); // invalidate old sessions
db.close();
console.log('\nAll 3 restaurant admin & staff passwords reset cleanly (old sessions signed out).');
