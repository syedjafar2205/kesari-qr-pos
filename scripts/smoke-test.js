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

    // Privacy page & public hub secret hygiene
    const priv = await fetch(`http://127.0.0.1:${port}/privacy`);
    assert.equal(priv.status, 200);
    assert.match(await priv.text(), /Privacy &amp; Data Policy/);

    const pubList = await (await fetch(`http://127.0.0.1:${port}/api/restaurants`)).text();
    assert.equal(pubList.includes('stack-burg'), false, 'Real restaurant must stay hidden from public list');
    assert.equal(pubList.includes('wa_access_token'), false, 'Secrets must never appear in public list');
    assert.equal(pubList.includes('password_hash'), false, 'Password hashes must never appear in public list');

    // QR SVG endpoint validity
    const qrRes = await fetch(`http://127.0.0.1:${port}/api/qr?text=${encodeURIComponent('http://127.0.0.1:3994/kesari-cafe/table/7')}`);
    assert.equal(qrRes.status, 200);
    const qrSvg = await qrRes.text();
    assert.match(qrSvg, /<svg/);
    assert.match(qrSvg, /#000000/);

    // Staff cannot access QR print page
    const staffLogin = await fetch(`http://127.0.0.1:${port}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'kitchen@kesaricafe.demo', password: 'staff123' }),
    });
    const staffCookie = staffLogin.headers.get('set-cookie').split(';')[0];
    const staffQr = await fetch(`http://127.0.0.1:${port}/kesari-cafe/qr`, {
      headers: { Cookie: staffCookie },
      redirect: 'manual',
    });
    assert.equal(staffQr.status, 302, 'Staff must be redirected from QR print page');

    // Step-up password check on sensitive UPI change
    const noStepUp = await fetch(`http://127.0.0.1:${port}/api/r/kesari-cafe/settings`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: kCookie },
      body: JSON.stringify({ upi_id: 'newcafe@upi' }),
    });
    assert.equal(noStepUp.status, 403, 'Changing UPI ID without current_password must return 403');
    const okStepUp = await fetch(`http://127.0.0.1:${port}/api/r/kesari-cafe/settings`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: kCookie },
      body: JSON.stringify({ upi_id: 'newcafe@upi', current_password: 'kesari123' }),
    });
    assert.equal(okStepUp.status, 200, 'Changing UPI ID with valid current_password must succeed');

    // Double booking via HTTP returns 409 Conflict + stale version returns 409
    const r1 = await fetch(`http://127.0.0.1:${port}/api/r/kesari-cafe/reservations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guest_name: 'Alice', guest_phone: '9999911111', party_size: 4, table_number: 3, slot_time: '2027-01-01 20:00' }),
    });
    assert.equal(r1.status, 201);
    const createdRes = (await r1.json()).reservation;
    const rDup = await fetch(`http://127.0.0.1:${port}/api/r/kesari-cafe/reservations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guest_name: 'Bob', guest_phone: '9999922222', party_size: 2, table_number: 3, slot_time: '2027-01-01 20:00' }),
    });
    assert.equal(rDup.status, 409, 'Duplicate booking slot must return 409 Conflict');
    const rBadVer = await fetch(`http://127.0.0.1:${port}/api/r/kesari-cafe/reservations/${createdRes.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: kCookie },
      body: JSON.stringify({ status: 'seated', version: 99 }),
    });
    assert.equal(rBadVer.status, 409, 'Stale reservation version must return 409 Conflict');

    // Duplicate UTR claim across tables returns 409 Conflict
    const utr1 = await fetch(`http://127.0.0.1:${port}/api/r/kesari-cafe/table/7/mark-paid-pending`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ utr: 'UTR-SMOKE-88888' }),
    });
    assert.equal(utr1.status, 200);
    const utrDup = await fetch(`http://127.0.0.1:${port}/api/r/kesari-cafe/table/8/mark-paid-pending`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ utr: 'UTR-SMOKE-88888' }),
    });
    assert.equal(utrDup.status, 409, 'Duplicate UTR on another table must return 409 Conflict');
  } finally {
    proc.kill('SIGTERM');
  }

  // Persistence check across full server restart
  console.log('4) Testing persistence across server restart...');
  const proc2 = spawn('node', ['server.js'], {
    env: { ...process.env, PORT: String(port + 1), DATA_DIR: tmpDir },
    stdio: 'ignore',
  });
  await new Promise((r) => setTimeout(r, 1200));
  try {
    const kLogin2 = await fetch(`http://127.0.0.1:${port + 1}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'owner@kesaricafe.demo', password: 'kesari123' }),
    });
    const kCookie2 = kLogin2.headers.get('set-cookie').split(';')[0];
    const resList = await (await fetch(`http://127.0.0.1:${port + 1}/api/r/kesari-cafe/reservations`, {
      headers: { Cookie: kCookie2 },
    })).json();
    assert.ok(resList.reservations.some((r) => r.guest_name === 'Alice'), 'Reservation must persist across server restart');
  } finally {
    proc2.kill('SIGTERM');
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
