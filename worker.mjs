const CONTACTS_KEY = 'contacts';
const editableFields = ['name', 'email', 'phone', 'company', 'notes'];

function json(responseBody, status = 200) {
  return new Response(JSON.stringify(responseBody), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' }
  });
}

function errorResponse(message, status, details) {
  return json({ error: { message, ...(details ? { details } : {}) } }, status);
}

async function readContacts(env) {
  const value = await env.CONTACTS.get(CONTACTS_KEY);
  return value ? JSON.parse(value) : [];
}

function validateContact(input, existing = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { details: ['Contact details must be a JSON object'] };
  }
  const contact = { ...existing };
  for (const field of editableFields) {
    if (Object.hasOwn(input, field)) {
      contact[field] = typeof input[field] === 'string' ? input[field].trim() : input[field];
    }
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

async function readBody(request) {
  try { return await request.json(); }
  catch { return null; }
}

async function handleApi(request, env) {
  const url = new URL(request.url);
  const pathname = url.pathname;

  if (pathname === '/api/health' && request.method === 'GET') return json({ status: 'ok' });

  if (pathname === '/api/contacts' && request.method === 'GET') {
    const contacts = await readContacts(env);
    const query = (url.searchParams.get('q') || '').trim().toLowerCase();
    const company = (url.searchParams.get('company') || '').trim().toLowerCase();
    const filtered = contacts.filter((contact) => {
      const matchesQuery = ['name', 'email', 'phone', 'company'].some((field) => String(contact[field] || '').toLowerCase().includes(query));
      return (!query || matchesQuery) && (!company || String(contact.company || '').toLowerCase().includes(company));
    }).sort((a, b) => a.name.localeCompare(b.name));
    const page = Math.max(1, Number.parseInt(url.searchParams.get('page'), 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(url.searchParams.get('limit'), 10) || 10));
    const start = (page - 1) * limit;
    return json({ data: filtered.slice(start, start + limit), pagination: { page, limit, total: filtered.length, pages: Math.ceil(filtered.length / limit) } });
  }

  const match = pathname.match(/^\/api\/contacts\/([^/]+)$/);
  if (match) {
    const id = match[1];
    const contacts = await readContacts(env);
    const index = contacts.findIndex((contact) => contact.id === id);
    if (request.method === 'GET') {
      return index < 0 ? errorResponse('Contact not found', 404) : json({ data: contacts[index] });
    }
    if (request.method === 'PATCH') {
      if (index < 0) return errorResponse('Contact not found', 404);
      const { contact, details } = validateContact(await readBody(request), contacts[index]);
      if (details) return errorResponse('Please check the contact details', 400, details);
      contacts[index] = { ...contact, id, updatedAt: new Date().toISOString() };
      await env.CONTACTS.put(CONTACTS_KEY, JSON.stringify(contacts));
      return json({ data: contacts[index] });
    }
    if (request.method === 'DELETE') {
      if (index < 0) return errorResponse('Contact not found', 404);
      contacts.splice(index, 1);
      await env.CONTACTS.put(CONTACTS_KEY, JSON.stringify(contacts));
      return new Response(null, { status: 204 });
    }
  }

  if (pathname === '/api/contacts' && request.method === 'POST') {
    const { contact, details } = validateContact(await readBody(request));
    if (details) return errorResponse('Please check the contact details', 400, details);
    const now = new Date().toISOString();
    const created = { ...contact, id: crypto.randomUUID(), createdAt: now, updatedAt: now };
    await env.CONTACTS.put(CONTACTS_KEY, JSON.stringify([...(await readContacts(env)), created]));
    return json({ data: created }, 201);
  }

  return errorResponse(`Route not found: ${request.method} ${pathname}`, 404);
}

export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      if (url.pathname.startsWith('/api/')) return await handleApi(request, env);
      return await env.ASSETS.fetch(request);
    } catch (error) {
      console.error(error);
      return errorResponse('Something went wrong', 500);
    }
  }
};
