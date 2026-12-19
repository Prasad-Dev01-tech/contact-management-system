const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const dataFile = () => process.env.CONTACTS_FILE || path.join(__dirname, 'data', 'contacts.json');

async function readContacts() {
  try {
    const contacts = JSON.parse(await fs.readFile(dataFile(), 'utf8'));
    return Array.isArray(contacts) ? contacts : [];
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

async function writeContacts(contacts) {
  const file = dataFile();
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporaryFile = `${file}.tmp`;
  await fs.writeFile(temporaryFile, `${JSON.stringify(contacts, null, 2)}\n`, 'utf8');
  await fs.rename(temporaryFile, file);
}

function sendJson(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body));
}

function sendError(response, status, message, details) {
  sendJson(response, status, { error: { message, ...(details ? { details } : {}) } });
}

async function readRequestBody(request) {
  let raw = '';
  for await (const chunk of request) {
    raw += chunk;
    if (raw.length > 20_000) {
      const error = new Error('Request body is too large');
      error.status = 413;
      throw error;
    }
  }
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    const error = new Error('Request body must be valid JSON');
    error.status = 400;
    throw error;
  }
}

function cleanContact(input, existing = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { details: ['Contact details must be a JSON object'] };
  const allowed = ['name', 'email', 'phone', 'company', 'notes'];
  const contact = { ...existing };
  for (const field of allowed) {
    if (Object.hasOwn(input, field)) contact[field] = typeof input[field] === 'string' ? input[field].trim() : input[field];
  }

  const details = [];
  if (typeof contact.name !== 'string' || contact.name.length < 2) details.push('Name must be at least 2 characters');
  if (typeof contact.name === 'string' && contact.name.length > 80) details.push('Name cannot exceed 80 characters');
  if (contact.email && (typeof contact.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email))) details.push('Enter a valid email address');
  if (contact.email && contact.email.length > 254) details.push('Email cannot exceed 254 characters');
  if (contact.phone && (typeof contact.phone !== 'string' || contact.phone.length > 30)) details.push('Phone cannot exceed 30 characters');
  if (contact.company && (typeof contact.company !== 'string' || contact.company.length > 100)) details.push('Company cannot exceed 100 characters');
  if (contact.notes && (typeof contact.notes !== 'string' || contact.notes.length > 1000)) details.push('Notes cannot exceed 1000 characters');
  if (details.length) return { details };

  contact.name = contact.name.trim();
  if (contact.email) contact.email = contact.email.trim().toLowerCase();
  for (const field of ['email', 'phone', 'company', 'notes']) if (!contact[field]) delete contact[field];
  return { contact };
}

async function serveStatic(response, pathname) {
  let requestedPath;
  try {
    requestedPath = pathname === '/' ? 'index.html' : decodeURIComponent(pathname.slice(1));
  } catch {
    sendError(response, 400, 'Invalid page path');
    return;
  }
  const filePath = path.resolve(PUBLIC_DIR, requestedPath);
  if (!filePath.startsWith(`${PUBLIC_DIR}${path.sep}`) && filePath !== path.join(PUBLIC_DIR, 'index.html')) {
    sendError(response, 403, 'Access denied');
    return;
  }

  const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };
  try {
    const content = await fs.readFile(filePath);
    response.writeHead(200, { 'Content-Type': types[path.extname(filePath)] || 'application/octet-stream' });
    response.end(content);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'EISDIR') sendError(response, 404, 'Page not found');
    else throw error;
  }
}

async function handleRequest(request, response) {
  const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  if (pathname === '/api/health' && request.method === 'GET') {
    sendJson(response, 200, { status: 'ok' });
    return;
  }

  if (pathname === '/api/contacts' && request.method === 'GET') {
    const contacts = await readContacts();
    const query = (url.searchParams.get('q') || '').trim().toLowerCase();
    const company = (url.searchParams.get('company') || '').trim().toLowerCase();
    const filtered = contacts.filter((contact) => {
      const searchable = ['name', 'email', 'phone', 'company'].some((field) => String(contact[field] || '').toLowerCase().includes(query));
      return (!query || searchable) && (!company || String(contact.company || '').toLowerCase().includes(company));
    }).sort((a, b) => a.name.localeCompare(b.name));
    const page = Math.max(1, Number.parseInt(url.searchParams.get('page'), 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(url.searchParams.get('limit'), 10) || 10));
    const start = (page - 1) * limit;
    sendJson(response, 200, { data: filtered.slice(start, start + limit), pagination: { page, limit, total: filtered.length, pages: Math.ceil(filtered.length / limit) } });
    return;
  }

  const contactMatch = pathname.match(/^\/api\/contacts\/([^/]+)$/);
  if (contactMatch) {
    const id = contactMatch[1];
    const contacts = await readContacts();
    const index = contacts.findIndex((contact) => contact.id === id);

    if (request.method === 'GET') {
      if (index < 0) return sendError(response, 404, 'Contact not found');
      return sendJson(response, 200, { data: contacts[index] });
    }
    if (request.method === 'PATCH') {
      if (index < 0) return sendError(response, 404, 'Contact not found');
      const body = await readRequestBody(request);
      const { contact, details } = cleanContact(body, contacts[index]);
      if (details) return sendError(response, 400, 'Please check the contact details', details);
      contacts[index] = { ...contact, id, updatedAt: new Date().toISOString() };
      await writeContacts(contacts);
      return sendJson(response, 200, { data: contacts[index] });
    }
    if (request.method === 'DELETE') {
      if (index < 0) return sendError(response, 404, 'Contact not found');
      contacts.splice(index, 1);
      await writeContacts(contacts);
      response.writeHead(204);
      response.end();
      return;
    }
  }

  if (pathname === '/api/contacts' && request.method === 'POST') {
    const body = await readRequestBody(request);
    const { contact, details } = cleanContact(body);
    if (details) return sendError(response, 400, 'Please check the contact details', details);
    const now = new Date().toISOString();
    const created = { ...contact, id: randomUUID(), createdAt: now, updatedAt: now };
    await writeContacts([...(await readContacts()), created]);
    return sendJson(response, 201, { data: created });
  }

  if (pathname.startsWith('/api/')) return sendError(response, 404, `Route not found: ${request.method} ${pathname}`);
  if (request.method === 'GET') return serveStatic(response, pathname);
  sendError(response, 405, 'Method not allowed');
}

function createServer() {
  return http.createServer((request, response) => {
    handleRequest(request, response).catch((error) => {
      console.error(error);
      sendError(response, error.status || 500, error.status ? error.message : 'Something went wrong');
    });
  });
}

if (require.main === module) {
  createServer().listen(PORT, () => console.log(`Contact Manager ready at http://localhost:${PORT}`));
}

module.exports = { createServer };
