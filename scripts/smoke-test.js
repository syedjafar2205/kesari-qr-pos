#!/usr/bin/env node
/**
 * Zavlo Technologies — Automated Deployment Smoke Test Suite
 * Tests the full critical path in an isolated temp database:
 *  1. Startup env validation & health check
 *  2. Daily rotating QR token generation & UNIQUE constraint
 *  3. GPS geofence distance block & allow
 *  4. Double-booking UNIQUE constraint (reservations)
 *  5. Duplicate UPI transaction ref UNIQUE constraint (orders)
 *  6. Optimistic locking (version conflict -> 409)
 *  7. Cross-tenant 403 isolation & unauth 302 login guard
 *  8. Field-level allowlist, PKCE S256, and redirect allowlist
 *
 * Run: npm run test:smoke
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { openDatabase } from '../lib/db.js';
import {
  pickAllowedFields,
  sanitizeRedirectUrl,
  createPkcePair,
  verifyPkceChallenge,
  getOrCreateDailyQrToken,
  verifyDailyQrToken,
  haversineMeters,
} from '../lib/security.js';
import { rotateAllDailyQrTokens, archiveWalCheckpoint } from '../lib/jobs.js';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavlo-smoke-'));
const dbPath = path.join(tmpDir, 'kesari.sqlite');

async function run() {
  console.log('1) Testing security helpers (allowlist, redirect, PKCE, GPS)...');
  const clean = pickAllowedFields({ name: 'Ok', role: 'owner', restaurant_id: 99 }, ['name']);
  assert.deepEqual(clean, { name: 'Ok' });
  assert.equal(sanitizeRedirectUrl('https://evil.example/phish', ['https://zavlo.in'], '/'), '/');
  assert.equal(sanitizeRedirectUrl('//evil.example/phish', ['https://zavlo.in'], '/'), '/');
  assert.equal(sanitizeRedirectUrl('/stack-burg/dashboard', ['https://zavlo.in'], '/'), '/stack-burg/dashboard');

  const pkce = createPkcePair();
  assert.equal(verifyPkceChallenge(pkce.codeVerifier, pkce.codeChallenge), true);
  assert.equal(verifyPkceChallenge('wrong-verifier', pkce.codeChallenge), false);

  assert.ok(haversineMeters(15.4777, 78.4836, 15.4778, 78.4836) < 20);
  assert.ok(haversineMeters(15.4777, 78.4836, 15.4900, 78.4836) > 1000);

  console.log('2) Testing DB UNIQUE constraints, daily QR tokens, and WAL jobs...');
  const db = openDatabase(dbPath);
  const rest = db.prepare("SELECT id FROM restaurants WHERE slug = 'stack-burg'").get();
  assert.ok(rest, 'Stack Burg restaurant should exist');

  const qr1 = getOrCreateDailyQrToken(db, rest.id, 1, '2026-12-31');
  const qr2 = getOrCreateDailyQrToken(db, rest.id, 1, '2026-12-31');
  assert.equal(qr1.token, qr2.token, 'Same day QR token must be stable');
  assert.equal(verifyDailyQrToken(db, rest.id, 1, qr1.token, '2026-12-31'), true);
  assert.equal(verifyDailyQrToken(db, rest.id, 1, 'forged', '2026-12-31'), false);

  // Double booking UNIQUE constraint
  const insRes = db.prepare(
    `INSERT INTO reservations (restaurant_id, guest_name, guest_phone, party_size, table_number, slot_time, booking_slot, status, created_at)
     VALUES (?, 'A', '9999999999', 2, 5, '2026-12-31 20:00', '2026-12-31T20:00', 'confirmed', ?)`
  );
  insRes.run(rest.id, Date.now());
  assert.throws(() => insRes.run(rest.id, Date.now()), /UNIQUE/i);

  // Duplicate UPI transaction ref UNIQUE constraint
  const insOrd = db.prepare(
    `INSERT INTO orders (restaurant_id, order_code, table_number, status, payment_status, subtotal, tax, total, upi_transaction_ref, created_at, updated_at)
     VALUES (?, ?, 5, 'new', 'paid', 100, 5, 105, 'UTR-UNIQUE-12345', ?, ?)`
  );
  insOrd.run(rest.id, 'SB-T1', Date.now(), Date.now());
  assert.throws(() => insOrd.run(rest.id, 'SB-T2', Date.now(), Date.now()), /UNIQUE/i);

  const jobRes = rotateAllDailyQrTokens(db, '2026-12-31');
  assert.ok(jobRes.ensured > 0);
  assert.equal(archiveWalCheckpoint(db).ok, true);
  db.close();

  console.log('3) Testing live HTTP server (health, auth guards, cross-tenant 403, optimistic locking)...');
  const port = 3994;
  const proc = spawn('node', ['server.js'], {
    env: { ...process.env, PORT: String(port), DATA_DIR: tmpDir },
    stdio: 'ignore',
  });
  await new Promise((r) => setTimeout(r, 1200));
  try {
    const h = await fetch(`http://127.0.0.1:${port}/api/health`);
    assert.equal(h.status, 200);

    const guard = await fetch(`http://127.0.0.1:${port}/stack-burg/automation`, { redirect: 'manual' });
    assert.equal(guard.status, 302);

    const notFound = await fetch(`http://127.0.0.1:${port}/this-route-does-not-exist`, {
      headers: { Accept: 'text/html' },
    });
    assert.equal(notFound.status, 404);
    assert.match(await notFound.text(), /Invalid or Unavailable Link/);

    const kLogin = await fetch(`http://127.0.0.1:${port}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'owner@kesaricafe.demo', password: 'kesari123' }),
    });
    const kCookie = kLogin.headers.get('set-cookie').split(';')[0];
    const cross = await fetch(`http://127.0.0.1:${port}/api/r/stack-burg/dashboard`, {
      headers: { Cookie: kCookie },
    });
    assert.equal(cross.status, 403);

    // Optimistic locking check on Stack Burg order
    const sbLogin = await fetch(`http://127.0.0.1:${port}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'owner@stackburg.in', password: 'stackburg123' }),
    });
    const sbCookie = sbLogin.headers.get('set-cookie').split(';')[0];
    const dash = await (await fetch(`http://127.0.0.1:${port}/api/r/stack-burg/dashboard`, {
      headers: { Cookie: sbCookie },
    })).json();
    const firstOrder = dash.openOrders[0];
    assert.ok(firstOrder, 'Expected seeded test order');

    const badVer = await fetch(`http://127.0.0.1:${port}/api/r/stack-burg/orders/${firstOrder.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: sbCookie },
      body: JSON.stringify({ status: 'ready', version: 999 }),
    });
    assert.equal(badVer.status, 409, 'Mismatched version must return 409 Conflict');
  } finally {
    proc.kill('SIGTERM');
  }

  console.log('\nALL SMOKE TESTS PASSED!');
}

run()
  .finally(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  })
  .catch((err) => {
    console.error('SMOKE TEST FAILED:', err);
    process.exit(1);
  });
