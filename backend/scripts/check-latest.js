const { getNode, collectionToArray } = require('../firebase-db');
(async () => {
  const keys = ['users','contracts','payments','antennas','sectorials','services','customers'];
  const results = {};
  for (const k of keys) {
    try {
      const data = collectionToArray(await getNode(k));
      let latest = null;
      for (const item of data) {
        for (const [key, value] of Object.entries(item || {})) {
          if (value === null || value === undefined) continue;
          const s = String(value).trim();
          const keyLower = String(key).toLowerCase();

          // heuristic: consider date-like only when key suggests date or value contains date separators
          const looksLikeDateValue = /\d{4}-\d{2}-\d{2}/.test(s) || /\d{2}:\d{2}:\d{2}/.test(s) || /T\d{2}:\d{2}:\d{2}/.test(s);
          const keySuggestsDate = /date|fecha|created|modified|last|login|time|updated/.test(keyLower);

          if (!looksLikeDateValue && !keySuggestsDate) continue;

          // try pattern YYYY-MM-DD[ HH:MM:SS]
          const m = s.match(/(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}:\d{2}(?:\.\d+)?))?/);
          if (m) {
            const ds = new Date(m[1] + (m[2] ? ('T' + m[2]) : 'T00:00:00')).getTime();
            if (!isNaN(ds) && (!latest || ds > latest.time)) latest = { time: ds, field: key, value: s, item };
            continue;
          }

          // try full Date.parse for ISO strings
          const d1 = Date.parse(s);
          if (!isNaN(d1)) {
            if (!latest || d1 > latest.time) latest = { time: d1, field: key, value: s, item };
            continue;
          }
        }
      }
      results[k] = latest ? { latestISO: new Date(latest.time).toISOString(), field: latest.field, value: latest.value, sample: latest.item } : { latestISO: null };
    } catch (e) {
      results[k] = { error: String(e) };
    }
  }
  console.log(JSON.stringify(results, null, 2));
})();
