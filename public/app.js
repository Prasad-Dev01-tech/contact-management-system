const list = document.querySelector('#contact-list');
const searchInput = document.querySelector('#search');
const companyFilter = document.querySelector('#company-filter');
const countLabel = document.querySelector('#result-count');
const statusLabel = document.querySelector('#status');
const dialog = document.querySelector('#contact-dialog');
const form = document.querySelector('#contact-form');
let searchTimer;
const colors = [['#eaf1ee','#47766a'],['#edf0f7','#63729a'],['#f4eee7','#9a7552'],['#f2eaf0','#956581'],['#e9f1f4','#4f8190']];

async function api(url, options = {}) {
  const response = await fetch(url, { ...options, headers: { 'Content-Type': 'application/json', ...options.headers } });
  if (response.status === 204) return null;
  const body = await response.json();
  if (!response.ok) throw new Error(body.error?.details?.join(', ') || body.error?.message || 'Request failed');
  return body;
}

function initials(name = '') { return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join(''); }
function escapeHtml(value = '') { return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]); }

function render(contacts) {
  if (!contacts.length) {
    list.innerHTML = `<div class="empty-state"><div class="empty-icon">♡</div><h3>No contacts found</h3><p>Try another search, or add someone new to your address book.</p><button id="empty-add">＋ Add your first contact</button></div>`;
    document.querySelector('#empty-add').addEventListener('click', () => openForm());
    return;
  }
  list.innerHTML = contacts.map((contact, index) => {
    const [bg, fg] = colors[index % colors.length];
    const secondary = contact.email || contact.phone || 'No email or phone';
    return `<article class="contact-card"><div class="avatar" style="background:${bg};color:${fg}">${escapeHtml(initials(contact.name))}</div><div class="contact-info"><h3>${escapeHtml(contact.name)}</h3><p>${escapeHtml(secondary)}</p>${contact.company ? `<p class="company-name">${escapeHtml(contact.company)}</p>` : ''}</div><div class="card-actions"><button class="icon-button edit" data-id="${contact._id}" aria-label="Edit ${escapeHtml(contact.name)}" title="Edit">✎</button><button class="icon-button delete" data-id="${contact._id}" aria-label="Delete ${escapeHtml(contact.name)}" title="Delete">⌫</button></div></article>`;
  }).join('');
  list.querySelectorAll('.edit').forEach((button) => button.addEventListener('click', () => editContact(button.dataset.id)));
  list.querySelectorAll('.delete').forEach((button) => button.addEventListener('click', () => deleteContact(button.dataset.id)));
}

async function loadContacts() {
  statusLabel.textContent = '';
  const params = new URLSearchParams({ limit: '100' });
  if (searchInput.value.trim()) params.set('q', searchInput.value.trim());
  if (companyFilter.value) params.set('company', companyFilter.value);
  try {
    const result = await api(`/api/contacts?${params}`);
    render(result.data);
    countLabel.textContent = `${result.pagination.total} ${result.pagination.total === 1 ? 'contact' : 'contacts'}`;
    const companies = [...new Set(result.data.map((item) => item.company).filter(Boolean))].sort();
    const previous = companyFilter.value;
    companyFilter.innerHTML = '<option value="">All companies</option>' + companies.map((company) => `<option value="${escapeHtml(company)}">${escapeHtml(company)}</option>`).join('');
    if (companies.includes(previous)) companyFilter.value = previous;
  } catch (error) {
    countLabel.textContent = 'Could not load contacts';
    list.innerHTML = `<div class="empty-state"><div class="empty-icon">!</div><h3>Could not connect to the API</h3><p>${escapeHtml(error.message)}. Check that the server and MongoDB are running.</p></div>`;
  }
}

function openForm(contact) {
  form.reset();
  document.querySelector('#contact-id').value = contact?._id || '';
  document.querySelector('#dialog-title').textContent = contact ? 'Edit contact' : 'Add a contact';
  document.querySelector('#save-button').innerHTML = contact ? 'Save changes <span>→</span>' : 'Save contact <span>→</span>';
  document.querySelector('#form-error').textContent = '';
  if (contact) for (const field of ['name', 'email', 'phone', 'company', 'notes']) form.elements[field].value = contact[field] || '';
  dialog.showModal();
  document.querySelector('#name').focus();
}

async function editContact(id) {
  try { openForm((await api(`/api/contacts/${id}`)).data); }
  catch (error) { statusLabel.textContent = error.message; }
}

async function deleteContact(id) {
  const contact = await api(`/api/contacts/${id}`).catch((error) => { statusLabel.textContent = error.message; return null; });
  if (!contact || !window.confirm(`Delete ${contact.data.name} from your contacts?`)) return;
  try { await api(`/api/contacts/${id}`, { method: 'DELETE' }); statusLabel.textContent = 'Contact deleted'; await loadContacts(); }
  catch (error) { statusLabel.textContent = error.message; }
}

document.querySelector('#add-contact').addEventListener('click', () => openForm());
document.querySelector('#cancel-dialog').addEventListener('click', () => dialog.close());
document.querySelector('#close-dialog').addEventListener('click', () => dialog.close());
searchInput.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(loadContacts, 200); });
companyFilter.addEventListener('change', loadContacts);
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const id = document.querySelector('#contact-id').value;
  const payload = Object.fromEntries(['name', 'email', 'phone', 'company', 'notes'].map((key) => [key, form.elements[key].value.trim()]));
  for (const key of Object.keys(payload)) if (!payload[key]) delete payload[key];
  try {
    await api(id ? `/api/contacts/${id}` : '/api/contacts', { method: id ? 'PATCH' : 'POST', body: JSON.stringify(payload) });
    dialog.close(); statusLabel.textContent = id ? 'Contact updated' : 'Contact added'; await loadContacts();
  } catch (error) { document.querySelector('#form-error').textContent = error.message; }
});
document.addEventListener('keydown', (event) => { if (event.key === '/' && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) { event.preventDefault(); searchInput.focus(); } });
loadContacts();
