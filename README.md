# Contact Manager

A small personal portfolio project built with **Node.js** and plain HTML, CSS, and JavaScript. It saves contacts in a local JSON file, so you do not need MongoDB or extra packages. This is a new personal project, not internship work.

**Live portfolio demo:** <https://contact-manager-portfolio.contact-management-system.workers.dev/>

![Contact Manager screenshot](screenshots/contact-management-demo.png)

## Start the project

1. Open this folder in VS Code.
2. Open **Terminal → New Terminal**.
3. Run `npm.cmd run dev`.
4. Open <http://localhost:3000> in your browser.

Node.js is the only requirement. There is no `npm install` step because the app uses Node's built-in modules. Contact data is saved locally in `data/contacts.json`.

## Deploy updates

This project is already deployed as a Cloudflare Worker with KV storage. To deploy code changes from this folder, sign in with `npx wrangler login` if needed, then run `npx wrangler deploy`.

The public demo has no sign-in and its contact list is shared, so use invented sample contacts only. The Cloudflare free plan currently includes 100,000 KV reads and 1,000 writes per day; Render's free Node services sleep when idle and discard local file changes on sleep/restart, so the app's local JSON storage would not be suitable there. See [Cloudflare KV limits](https://developers.cloudflare.com/kv/platform/limits/) and [Render free service limits](https://render.com/docs/free).

## Features

- Add, list, edit, and delete contacts.
- Search by name, email, phone, or company; filter by company.
- Validate the contact fields and return clear errors.
- Paginate API results.

## API

All responses are JSON, except successful deletion (`204 No Content`).

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Check that the app is running |
| GET | `/api/contacts` | List contacts |
| GET | `/api/contacts/:id` | View one contact |
| POST | `/api/contacts` | Add a contact |
| PATCH | `/api/contacts/:id` | Update contact fields |
| DELETE | `/api/contacts/:id` | Delete a contact |

List parameters: `q` searches name/email/phone/company, `company` filters by company, `page` defaults to 1, and `limit` defaults to 10 (maximum 100). Example: `/api/contacts?q=jordan&page=1&limit=10`.

Example request body:

```json
{
  "name": "Jordan Lee",
  "email": "jordan@example.com",
  "phone": "+1 555 010 2040",
  "company": "Acme Labs",
  "notes": "Met at the design meetup"
}
```

Errors use `{ "error": { "message": "...", "details": [] } }`. Run `npm.cmd test` for the API integration test, which uses Node's built-in test tools and a temporary data file.

## How the pieces fit together

- `server.js` starts the web server, handles API requests, checks input, and reads/writes the JSON data file.
- `public/` contains the page that calls the API.
- `data/contacts.json` is the local contact list. It is created the first time you add a contact.
- `test/` checks the API without a database.
- `worker.mjs` and `wrangler.jsonc` are the optional Cloudflare hosted version.

The API is a good interview discussion: explain how each route maps to create, read, update, and delete, how search works, and why validation happens before saving.
