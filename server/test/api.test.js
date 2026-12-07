import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { rawHttp, withServer } from './helpers.js';
import { AIRLINE } from '../src/brand/airlineBrand.js';

test('GET /api/health answers demo-health/1, ready and offline', async () => {
  await withServer(async (url) => {
    const r = await fetch(`${url}/api/health`);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    const j = await r.json();
    assert.equal(j.schema, 'demo-health/1');
    assert.equal(j.state, 'ready');
    assert.equal(j.runtime, 'offline');
    assert.equal(j.demo.id, 'personal-agent-demo');
    assert.deepEqual(Object.keys(j).sort(), ['at', 'demo', 'runtime', 'schema', 'state']);
  });
});

test('health is GET only', async () => {
  await withServer(async (url) => {
    const r = await fetch(`${url}/api/health`, { method: 'POST', headers: { origin: url } });
    assert.equal(r.status, 405);
  });
});

test('GET /api/flow returns the filled story; customer.config.json is read on each request', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'door-')), 'customer.config.json');
  await withServer(async (url) => {
    let j = await (await fetch(`${url}/api/flow`)).json();
    assert.ok(j.title.includes(AIRLINE.name));
    assert.equal(j.payloads.length, 28);
    assert.equal(j.hops.length, 12);
    fs.writeFileSync(file, JSON.stringify({ cast: { brand: 'Example Air' } }));
    j = await (await fetch(`${url}/api/flow`)).json();
    assert.match(j.title, /Example Air/);
  }, { configFile: file });
});

test('POST /api/reset confirms and refuses a cross-origin caller', async () => {
  await withServer(async (url) => {
    const ok = await fetch(`${url}/api/reset`, { method: 'POST', headers: { 'content-type': 'application/json', origin: url }, body: '{}' });
    assert.equal((await ok.json()).reset, 'ok');
    const bad = await fetch(`${url}/api/reset`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://evil.example' }, body: '{}' });
    assert.equal(bad.status, 403);
  });
});

test('a non-loopback Host header is refused (DNS rebinding)', async () => {
  await withServer(async (url) => {
    const r = await rawHttp(`${url}/api/health`, { headers: { host: 'evil.example.invalid' } });
    assert.equal(r.status, 403);
  });
});

test('unknown API paths are 404 JSON', async () => {
  await withServer(async (url) => {
    const r = await fetch(`${url}/api/nope`);
    assert.equal(r.status, 404);
    assert.equal((await r.json()).error, 'not_found');
  });
});

test('GET /api/info says what this build is: mock, simulated, and hosted only when asked', async () => {
  await withServer(async (url) => {
    assert.deepEqual(await (await fetch(`${url}/api/info`)).json(), { mode: 'mock', simulated: true, hosted: false, source: 'mock', realAvailable: false });
    assert.equal((await (await fetch(`${url}/api/flow`)).json()).hosted, false);
  });
  await withServer(async (url) => {
    assert.deepEqual(await (await fetch(`${url}/api/info`)).json(), { mode: 'mock', simulated: true, hosted: true, source: 'mock', realAvailable: false });
    assert.equal((await (await fetch(`${url}/api/flow`)).json()).hosted, true);
  }, { hosted: true });
});

test('an oversized or malformed body gets a short JSON error, never a stack trace or a file path', async () => {
  await withServer(async (url) => {
    const post = (body) => fetch(`${url}/api/reset`, { method: 'POST', headers: { 'content-type': 'application/json', origin: url }, body });
    const big = await post(JSON.stringify({ pad: 'x'.repeat(5000) }));
    assert.equal(big.status, 413);
    assert.deepEqual(await big.json(), { error: 'payload_too_large' });
    const bad = await post('{not json');
    assert.equal(bad.status, 400);
    const text = JSON.stringify(await bad.json());
    assert.equal(text, JSON.stringify({ error: 'bad_request' }));
    assert.ok(!/\/Users\/|node_modules|at \w+ \(/.test(text), 'no stack or path');
    assert.equal((await fetch(`${url}/api/health`)).status, 200, 'the server stays up');
  });
});

test('GET /api/pattern serves the pattern diagram, uncached', async () => {
  await withServer(async (url) => {
    const r = await fetch(`${url}/api/pattern`);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    const j = await r.json();
    assert.equal(j.steps.length, 9);
    assert.ok(j.nodes.some((n) => n.id === 'gateway' && n.label === 'Agent Privilege'));
    const ig = await (await fetch(`${url}/api/pattern?path=ig`)).json();
    assert.ok(ig.nodes.some((n) => n.label === 'Agent Gateway (IG)'));
    const bad = await (await fetch(`${url}/api/pattern?path=zzz`)).json();
    assert.equal(bad.title, j.title);
  });
});
