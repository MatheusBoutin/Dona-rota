require('dotenv').config();
(async () => {
  const app = (await import('../app.js')).default;
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise(resolve => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const trips = await (await fetch(`${base}/api/trips`)).json();
    const trip = trips[0];
    if (!trip) throw new Error('Nenhuma viagem disponível para verificação.');
    const paths = [`/api/trips/${trip.id}/bus-layout`, `/api/trips/${trip.id}/passengers`];
    for (const path of paths) {
      const response = await fetch(base + path);
      const data = await response.json();
      console.log(JSON.stringify({ path, status: response.status, contentType: response.headers.get('content-type'), items: Array.isArray(data) ? data.length : data?.items?.length, error: data?.error?.code }));
    }
  } finally { await new Promise(resolve => server.close(resolve)); }
})().catch(error => { console.error(error); process.exitCode = 1; });
