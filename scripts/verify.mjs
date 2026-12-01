process.env.DATABASE_URL ??= 'postgresql://smartpark:smartpark@127.0.0.1:5432/smartpark';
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

  const denied = await api('/visits/active');
  assert(denied.status === 401, 'visits must require auth');

  const login = await api('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'niyatbek86-86@mail.ru', password: 'niyatbek86-202627' }),
  });
  assert(login.status === 201 || login.status === 200, `login failed ${login.status}`);
  const token = login.data.accessToken;

  const tariffs = await api('/tariffs?active=true', {}, token);
  const twoHours = tariffs.data.find((item) => item.durationMinutes === 120);
  assert(twoHours, '2 hour tariff missing');

  const sold = await api('/visits/sell', {
    method: 'POST',
    body: JSON.stringify({
      tariffId: twoHours.id,
      paymentMethod: 'CASH',
      guestName: 'Тест',
    }),
  }, token);
  assert(sold.status === 201 || sold.status === 200, `sell failed ${sold.status} ${JSON.stringify(sold.data)}`);
  assert(sold.data.visit?.number?.startsWith('TK-'), 'ticket number missing');
  assert(sold.data.visit.status === 'ACTIVE', 'visit should be active');
  assert(sold.data.visit.sale?.amount === '700.00', 'ticket sale amount');

  const key = crypto.randomUUID();
  const extended = await api(`/visits/${sold.data.visit.id}/extend`, {
    method: 'POST',
    body: JSON.stringify({ additionalMinutes: 15, idempotencyKey: key, amount: 100, paymentMethod: 'CARD' }),
  }, token);
  assert(extended.status === 201 || extended.status === 200, `extend failed ${JSON.stringify(extended.data)}`);

  const replay = await api(`/visits/${sold.data.visit.id}/extend`, {
    method: 'POST',
    body: JSON.stringify({ additionalMinutes: 15, idempotencyKey: key, amount: 100, paymentMethod: 'CARD' }),
  }, token);
  assert(replay.data.replayed === true, 'extend must be idempotent');

  const closed = await api(`/visits/${sold.data.visit.id}/close`, { method: 'POST', body: '{}' }, token);
  assert(closed.data.visit.status === 'COMPLETED', 'visit should be completed');

  const accounting = await api('/accounting', {}, token);
  assert(accounting.data.count >= 2, 'accounting should include ticket and extension');

  console.log('verify ok');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
