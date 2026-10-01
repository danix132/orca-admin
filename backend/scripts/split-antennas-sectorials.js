const { getNode, setNode, collectionToArray, sortById } = require('../firebase-db');
const fs = require('fs');
const path = require('path');

function isLikelySectorial(item) {
  if (!item || !item.name) return false;
  const name = String(item.name).toLowerCase();
  if (/\bsec\b/.test(name)) return true; // contains 'sec'
  if (/\bsec\s*\d+/i.test(name)) return true;
  if (/\b\d+(?:\.\d+)?g\b/.test(name)) return true; // contains '5g', '2.4g'
  if (/\b\d+(?:\.\d+)?\b/.test(name) && name.includes('.')) return true;
  // short names like 'macoyahui 2.4' or containing '2.4'
  if (/[0-9]+\.[0-9]+/.test(name)) return true;
  return false;
}

function nextId(items) {
  const max = (items || []).reduce((m, it) => Math.max(m, Number(it.id || 0)), 0);
  return max + 1;
}

async function main() {
  const apply = process.argv.includes('--apply');
  const outDir = path.join(__dirname, '..', 'reports');
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
  try {
    const antsNode = await getNode('antennas');
    const secsNode = await getNode('sectorials');
    const antennas = collectionToArray(antsNode);
    const sectorials = collectionToArray(secsNode);

    const candidates = antennas.filter(isLikelySectorial);

    // For each candidate, try to infer parent antenna id from 'number' field
    const antennasById = Object.fromEntries(antennas.map(a => [Number(a.id), a]));
    const suggestions = candidates.map(c => {
      const suggestedAntennaId = (c && c.number) ? (antennasById[Number(c.number)] ? Number(c.number) : null) : null;
      return {
        original: c,
        suggestedAntennaId,
      };
    });

    const report = {
      timestamp: new Date().toISOString(),
      antennasCount: antennas.length,
      sectorialsCount: sectorials.length,
      candidatesCount: candidates.length,
      candidates: suggestions,
    };

    const outFile = path.join(outDir, 'antena-sectorial-split.json');
    fs.writeFileSync(outFile, JSON.stringify(report, null, 2), 'utf8');
    console.log('Report written to', outFile);

    if (apply) {
      console.log('Applying changes: moving candidates to sectorials...');
      let nextSecId = nextId(sectorials);
      const newSectorials = [];
      const removedAntennas = new Set();
      for (const s of suggestions) {
        const cand = s.original;
        const sec = {
          id: nextSecId++,
          antenna_id: s.suggestedAntennaId || 0,
          name: cand.name || (`sec-${cand.id}`),
          active: cand.active ?? 1,
          status: cand.status ?? 1,
        };
        newSectorials.push(sec);
        removedAntennas.add(Number(cand.id));
      }
      const antennasNew = antennas.filter(a => !removedAntennas.has(Number(a.id)));
      const sectorialsNew = [...sectorials, ...newSectorials].map((s, i) => ({ ...s }));

      // write back
      await setNode('antennas', sortById(antennasNew));
      await setNode('sectorials', sortById(sectorialsNew));
      console.log('Applied: antennas and sectorials updated in RTDB');
    } else {
      console.log('Run with --apply to perform the migration. Review the report before applying.');
    }
  } catch (err) {
    console.error('Error:', err);
    process.exit(1);
  }
}

main();
