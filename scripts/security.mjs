// Attacks the running system from outside, as a visitor would, and checks the defenses.
// Only for the local copy: it creates a few bookings. Wait a minute between runs,
// because the last check uses up the write limit.
// Usage: npm run security

import { randomUUID } from 'node:crypto';
import http from 'node:http';

const HOST = '127.0.0.1';
const PORT = Number(process.env.WEB_PORT ?? 8080);
let failures = 0;

function check(name, passed, detail = '') {
  if (!passed) failures++;
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}`, passed ? '' : detail);
}

/** Uses node:http because fetch would normalize paths such as "/../". */
function send(method, path, { body, headers } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: HOST, port: PORT, method, path, headers: { 'content-type': 'application/json', ...headers } },
      (res) => {
        let text = '';
        res.on('data', (chunk) => (text += chunk));
        res.on('end', () => {
          let json = null;
          try {
            json = JSON.parse(text);
          } catch {
            // Not every answer is JSON.
          }
          resolve({ status: res.statusCode, headers: res.headers, text, json });
        });
      },
    );
    req.on('error', reject);
    req.end(typeof body === 'string' ? body : body && JSON.stringify(body));
  });
}

const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(Date.now() + 5 * 86_400_000);
const freeHours = (await send('GET', `/api/courts/society-aberta/slots?date=${date}`)).json.slots
  .filter((slot) => slot.status === 'free')
  .map((slot) => slot.hour);

const book = (hour, extra = {}, headers = {}) =>
  send('POST', '/api/bookings', {
    headers: { 'idempotency-key': randomUUID(), ...headers },
    body: {
      courtSlug: 'society-aberta',
      date,
      hour,
      customer: { name: 'Security Test', email: 'security@example.com' },
      ...extra,
    },
  });

async function browserProtections() {
  for (const path of ['/', '/assets/missing.js', '/api/health']) {
    const { headers } = await send('GET', path);
    check(`${path} limits what loads`, headers['content-security-policy']?.includes("default-src 'self'"), headers);
    check(`${path} blocks framing`, /DENY|SAMEORIGIN/.test(headers['x-frame-options'] ?? ''), headers);
    check(`${path} blocks type guessing`, headers['x-content-type-options'] === 'nosniff', headers);
    check(`${path} hides the server version`, headers.server === 'nginx' && !headers['x-powered-by'], headers);
  }
}

async function serverFiles() {
  const page = (await send('GET', '/')).text;
  for (const path of ['/.env', '/.git/config', '/api/../.env']) {
    check(`${path} is only the site`, (await send('GET', path)).text === page);
  }
  const escaped = await send('GET', '/%2e%2e/%2e%2e/etc/passwd');
  check('paths outside the site are refused', escaped.status === 400, escaped.status);
}

async function oneSlotManyBuyers() {
  const answers = await Promise.all(Array.from({ length: 12 }, () => book(freeHours[0])));
  const statuses = answers.map((a) => a.status);
  check('12 buyers, one slot, one booking', statuses.filter((s) => s === 201).length === 1, statuses);
  check('the others are told it is taken', statuses.filter((s) => s === 409).length === 11, statuses);
}

async function hostileInput() {
  const injection = await book(freeHours[1], {
    amountCents: 1,
    customer: { name: "'); DROP TABLE bookings;--", email: 'security@example.com' },
  });
  check('SQL in the name is just a name', injection.status === 201, injection.text);
  check('the price sent by the buyer is ignored', injection.json?.booking?.amountCents === 17000, injection.text);
  const huge = await book(freeHours[2], { customer: { name: 'a'.repeat(20_000), email: 'a@example.com' } });
  check('a giant body is refused', huge.status === 413, huge.status);
  return injection;
}

async function someoneElsesBooking(victim) {
  const cookie = victim.headers['set-cookie']?.[0] ?? '';
  check('the cookie is hidden from scripts and other sites', /HttpOnly/i.test(cookie) && /SameSite=/i.test(cookie), cookie);

  const path = `/api/bookings/${victim.json.booking.id}`;
  check('a stranger cannot read it', (await send('GET', path)).status === 404);
  check('a stranger cannot cancel it', (await send('POST', `${path}/cancel`)).status === 404);
  const owner = { cookie: cookie.split(';')[0] };
  check('the owner can read it', (await send('GET', path, { headers: owner })).status === 200);
  const invite = await send('GET', `${path}/calendar`, { headers: owner });
  check('nothing is delivered before payment', invite.status === 403, invite.status);
}

async function floods() {
  const answers = await Promise.all(
    Array.from({ length: 40 }, (_, i) =>
      send('POST', '/api/bookings', { body: '{}', headers: { 'x-forwarded-for': `10.0.0.${i}` } }),
    ),
  );
  check(
    'writes are limited even with forged addresses',
    answers.some((a) => a.status === 429),
    answers.map((a) => a.status),
  );
}

await browserProtections();
await serverFiles();
await oneSlotManyBuyers();
const victim = await hostileInput();
await someoneElsesBooking(victim);
await floods();

console.log(failures ? `\n${failures} failed` : '\nAll defenses held');
process.exit(failures ? 1 : 0);
