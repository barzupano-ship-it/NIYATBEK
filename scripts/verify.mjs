import { PrismaClient } from '@prisma/client';

process.env.DATABASE_URL ??= 'postgresql://smartpark:smartpark@127.0.0.1:5432/smartpark';
const prisma = new PrismaClient();
const base = 'http://127.0.0.1:3001/api';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function api(path, options = {}, token) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers ?? {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${base}${path}`, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  return { status: response.status, data };
}

async function main() {
  const health = await api('/health');
  assert(health.status === 200, 'health failed');

  const denied = await api('/bracelets');
  assert(denied.status === 401, 'bracelets must require auth');

  const login = await api('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'admin@smartpark.local', password: 'admin123' }),
  });
  assert(login.status === 201 || login.status === 200, `login failed ${login.status}`);
  const token = login.data.accessToken;

  const tariffs = await api('/tariffs?active=true', {}, token);
  const twoHours = tariffs.data.find((item) => item.durationMinutes === 120);
  assert(twoHours, '2 hour tariff missing');

  const stamp = Date.now().toString().slice(-6);
  const number = `WB-${stamp}`;
  const created = await api('/bracelets', {
    method: 'POST',
    body: JSON.stringify({ number, tariffId: twoHours.id, comment: 'manual' }),
  }, token);
  assert(created.status === 201, `create failed ${created.status} ${JSON.stringify(created.data)}`);
  assert(created.data.status === 'READY', 'new bracelet must be READY');
  assert(created.data.uid == null, 'uid should be empty');
  const id = created.data.id;

  const duplicate = await api('/bracelets', {
    method: 'POST',
    body: JSON.stringify({ number: number.toLowerCase(), tariffId: twoHours.id }),
  }, token);
  assert(duplicate.status === 409, 'duplicate number must be rejected');

  const beforeSales = await api('/accounting', {}, token);
  const activated = await api(`/bracelets/${id}/activate`, { method: 'POST', body: JSON.stringify({}) }, token);
  assert(activated.status === 200, `activate failed ${activated.status} ${JSON.stringify(activated.data)}`);
  assert(activated.data.session.status === 'ACTIVE', 'session must be ACTIVE');
  assert(activated.data.session.sale == null, 'activation without a ticket must not create a sale');
  const started = new Date(activated.data.session.startedAt).getTime();
  const ends = new Date(activated.data.session.endsAt).getTime();
  assert(ends - started === 120 * 60 * 1000, 'end must be start plus assigned duration');

  const again = await api(`/bracelets/${id}/activate`, { method: 'POST', body: JSON.stringify({}) }, token);
  assert(again.status === 409, 'second activation must be rejected');

  const afterSales = await api('/accounting', {}, token);
  assert(afterSales.data.count === beforeSales.data.count, 'accounting changed after unpaid activation');

  const key = `verify-${stamp}`;
  const extended = await api(`/bracelets/${id}/extend`, {
    method: 'POST',
    body: JSON.stringify({ additionalMinutes: 15, idempotencyKey: key }),
  }, token);
  assert(extended.status === 200, 'extend failed');
  const extendedEnd = new Date(extended.data.session.endsAt).getTime();
  assert(extendedEnd - ends === 15 * 60 * 1000, 'extension must add 15 minutes');

  const replay = await api(`/bracelets/${id}/extend`, {
    method: 'POST',
    body: JSON.stringify({ additionalMinutes: 15, idempotencyKey: key }),
  }, token);
  assert(replay.status === 200 && replay.data.replayed === true, 'replay must not apply twice');
  assert(replay.data.session.endsAt === extended.data.session.endsAt, 'replay changed the end time');
  assert(replay.data.session.extensions.length === 1, 'replay created another extension');

  const paidKey = `verify-paid-${stamp}`;
  const paid = await api(`/bracelets/${id}/extend`, {
    method: 'POST',
    body: JSON.stringify({ additionalMinutes: 30, idempotencyKey: paidKey, amount: 200, paymentMethod: 'CARD' }),
  }, token);
  assert(paid.status === 200, 'paid extend failed');
  const paidAccounting = await api('/accounting', {}, token);
  assert(paidAccounting.data.count === beforeSales.data.count + 1, 'paid extension must create one sale');
  const extensionSale = paidAccounting.data.items.find((item) => item.extensionId);
  assert(extensionSale && extensionSale.employeeName && extensionSale.paymentMethod === 'CARD', 'sale is missing employee or payment method');

  await prisma.session.update({
    where: { id: activated.data.session.id },
    data: { endsAt: new Date(Date.now() - 1000) },
  });
  const expiredList = await api('/bracelets?search=' + number, {}, token);
  const expired = expiredList.data.items.find((item) => item.id === id);
  assert(expired?.status === 'EXPIRED', `expected EXPIRED, got ${expired?.status}`);
  assert(expired.activeSession.remainingSeconds === 0, 'remaining time must come from server timestamps');

  const returned = await api(`/bracelets/${id}/return`, { method: 'POST', body: JSON.stringify({}) }, token);
  assert(returned.status === 200, 'return failed');
  const ready = await api(`/bracelets/${id}`, {}, token);
  assert(ready.data.status === 'READY', 'returned bracelet must be READY');
  assert(ready.data.history.length === 1, 'visit history must be kept');

  const second = await api(`/bracelets/${id}/activate`, { method: 'POST', body: JSON.stringify({}) }, token);
  assert(second.status === 200, 'reactivation failed');
  const withHistory = await api(`/bracelets/${id}`, {}, token);
  assert(withHistory.data.history.length === 2, 'second visit must be stored separately');
  const openSessions = withHistory.data.history.filter((item) => item.returnedAt == null);
  assert(openSessions.length === 1, 'only one open session is allowed');

  await api(`/bracelets/${id}/return`, { method: 'POST', body: JSON.stringify({}) }, token);
  await api(`/bracelets/${id}`, { method: 'PATCH', body: JSON.stringify({ blocked: true }) }, token);
  const blocked = await api(`/bracelets/${id}/activate`, { method: 'POST', body: JSON.stringify({}) }, token);
  assert(blocked.status === 409, 'blocked bracelet must not activate');

  const sale = await api('/sales', {
    method: 'POST',
    body: JSON.stringify({ amount: 700, paymentMethod: 'CASH', braceletId: id, description: 'Билет проверки' }),
  }, token);
  assert(sale.status === 201, 'sale create failed');
  await api(`/bracelets/${id}`, { method: 'PATCH', body: JSON.stringify({ blocked: false }) }, token);
  const linked = await api(`/bracelets/${id}/activate`, {
    method: 'POST',
    body: JSON.stringify({ saleId: sale.data.id }),
  }, token);
  assert(linked.status === 200 && linked.data.session.sale?.id === sale.data.id, 'session must link the existing ticket');
  const finalAccounting = await api('/accounting', {}, token);
  const ticket = finalAccounting.data.items.find((item) => item.id === sale.data.id);
  assert(ticket?.sessionId === linked.data.session.id, 'accounting must show the linked session');
  assert(Number(ticket.amount) === 700, 'ticket amount must stay unchanged');

  console.log('SmartPark bracelet checks passed');
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
