const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');

let server;
let baseUrl;
let temporaryDirectory;

before(async () => {
  temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'contact-manager-'));
  process.env.CONTACTS_FILE = path.join(temporaryDirectory, 'contacts.json');
  server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  await fs.rm(temporaryDirectory, { recursive: true, force: true });
  delete process.env.CONTACTS_FILE;
});

test('contact CRUD, search, validation, and unknown routes', async () => {
  const createdResponse = await fetch(`${baseUrl}/api/contacts`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Jordan Lee', email: 'JORDAN@example.com', company: 'Acme Labs' })
  });
  assert.equal(createdResponse.status, 201);
  const created = (await createdResponse.json()).data;
  assert.equal(created.email, 'jordan@example.com');

  const searched = await fetch(`${baseUrl}/api/contacts?q=acme`);
  assert.equal((await searched.json()).pagination.total, 1);

  const updated = await fetch(`${baseUrl}/api/contacts/${created.id}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: '555-0101' })
  });
  assert.equal(updated.status, 200);
  assert.equal((await updated.json()).data.phone, '555-0101');

  const invalid = await fetch(`${baseUrl}/api/contacts`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'A' })
  });
  assert.equal(invalid.status, 400);

  assert.equal((await fetch(`${baseUrl}/api/contacts/${created.id}`, { method: 'DELETE' })).status, 204);
  assert.equal((await fetch(`${baseUrl}/api/contacts/${created.id}`)).status, 404);
  assert.equal((await fetch(`${baseUrl}/no-such-route`)).status, 404);
});
