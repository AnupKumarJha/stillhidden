const { openSurvey, checkSurvey } = await import(process.cwd() + '/lib/index.js');
for (const n of [20000, 200000]) {
  const a = ['id,species,lat,lon,accuracy,locationID,eventDate,observer'];
  for (let i = 0; i < n; i++) {
    const station = Math.floor(i / 20),
      lat = 10 + (station % 100) * 0.1,
      lon = 20 + Math.floor(station / 100) * 0.1;
    a.push(
      [
        i,
        i % 25 ? 'open' : 'hidden',
        (lat + (i % 25 ? (i % 20) * 0.0001 : 0)).toFixed(6),
        lon.toFixed(6),
        i % 25 ? 10 : 7850,
        'station' + station,
        new Date(1.7e12 + i * 60000).toISOString(),
        'team' + (station % 6),
      ].join(','),
    );
  }
  const file = { name: 'test.csv', bytes: new TextEncoder().encode(a.join('\n')) };
  a.length = 0;
  const start = performance.now(),
    s = openSurvey([file]),
    mid = performance.now(),
    r = checkSurvey(s, { sensitive: ['hidden'], level: 0.1 });
  console.log(
    n,
    r.sensitiveRows,
    r.rowsWithLeaks,
    'read seconds',
    (mid - start) / 1000,
    'total seconds',
    (performance.now() - start) / 1000,
    'MB heap',
    process.memoryUsage().heapUsed / 1e6,
  );
}
