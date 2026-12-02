import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';

test('GET /api/health returns {ok:true}', async () => {
  const config = loadConfig({ LEIDING_CODE: 'x', TOKEN_SECRET: 'y' });
  const { httpServer, io } = createApp({ db: null, config });
  await new Promise((r) => httpServer.listen(0, r));
  try {
    const { port } = httpServer.address();
    const res = await fetch(`http://localhost:${port}/api/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });
  } finally {
    io.close();
    await new Promise((r) => httpServer.close(() => r()));
  }
});

test('loadConfig({}) throws when secrets missing', () => {
  assert.throws(() => loadConfig({}), Error);
});

test('loadConfig defaults port to 3000', () => {
  assert.equal(loadConfig({ LEIDING_CODE: 'x', TOKEN_SECRET: 'y' }).port, 3000);
});

test('loadConfig picks up OVERPASS_FILE (dev/test only), absent by default', () => {
  assert.equal(loadConfig({ LEIDING_CODE: 'x', TOKEN_SECRET: 'y' }).overpassFile, null);
  assert.equal(loadConfig({ LEIDING_CODE: 'x', TOKEN_SECRET: 'y', OVERPASS_FILE: 'a.json' }).overpassFile, 'a.json');
});
