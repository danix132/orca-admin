const { getNode } = require('./firebase-db');

(async () => {
  try {
    const payments = await getNode('payments');
    console.log('Firebase payments count:', payments ? Object.keys(payments).length : 0);
    if (payments) {
      const ids = Object.keys(payments).filter(id => payments[id] != null);
      console.log('Valid firebase payments:', ids.length);
      ids.slice(0, 5).forEach((id) => {
        const p = payments[id];
        console.log(`  id:${id} date:${p.date_payment || p.fechaPago} amount:${p.amount || p.monto}`);
      });
      // Mostrar los últimos 5
      console.log('Últimos 5:');
      ids.slice(-5).forEach((id) => {
        const p = payments[id];
        console.log(`  id:${id} date:${p.date_payment || p.fechaPago} amount:${p.amount || p.monto}`);
      });
    }
  } catch (err) {
    console.error(err);
  }
})();
