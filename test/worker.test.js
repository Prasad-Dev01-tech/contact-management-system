const { test } = require('node:test');
const assert = require('node:assert/strict');
const worker = require('../worker.mjs').default;

function fakeEnvironment() {
  const values = new Map();
  return {
    CONTACTS: {
      async get(key) { return values.get(key) || null; },
      async put(key, value) { values.set(key, value); }
    },
    ASSETS: { async fetch() { return new Response('static page'); } }
  };
}

test('hosted API supports CRUD, search, and validation', async () => {
  const env = fakeEnvironment();
  const base = 'https://demo.example';
  const createdResponse = await worker.fetch(new Request(`${base}/api/contacts`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Jordan Lee', email: 'JORDAN@example.com', company: 'Acme Labs' })
  }), env);
  assert.equal(createdResponse.status, 201);
  const created = (await createdResponse.json()).data;
  assert.equal(created.email, 'jordan@example.com');

  const searchResponse = await worker.fetch(new Request(`${base}/api/contacts?q=acme`), env);
  assert.equal((await searchResponse.json()).pagination.total, 1);

  const updateResponse = await worker.fetch(new Request(`${base}/api/contacts/${created.id}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: '555-0101' })
  }), env);
  assert.equal(updateResponse.status, 200);

  const invalidResponse = await worker.fetch(new Request(`${base}/api/contacts`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'A' })
  }), env);
  assert.equal(invalidResponse.status, 400);

  assert.equal((await worker.fetch(new Request(`${base}/api/contacts/${created.id}`, { method: 'DELETE' }), env)).status, 204);
  assert.equal((await worker.fetch(new Request(`${base}/api/contacts/${created.id}`), env)).status, 404);
});
