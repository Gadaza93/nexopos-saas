// scratch/test-gasto-fecha-anterior.js
// Un gasto de ayer registrado hoy (con la fecha de ayer) se descontaba de la caja del turno de hoy: el cuadre
// arrancaba en negativo (17-12-2026). Ahora un gasto o compra con fecha anterior al día de apertura del turno queda
// sin turno (fueraDeTurno), no toca el efectivo esperado y sigue en los reportes por su fecha; un turno que pasa la
// medianoche sí acepta la fecha siguiente. Se ejecutan las funciones reales de app.js.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const leer = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const app = leer('app.js');
const bloque = (texto, desde, hasta) => {
  const i = texto.indexOf(desde), j = texto.indexOf(hasta, i + 1);
  assert.ok(i >= 0 && j > i, `no se encontró el bloque ${desde}`);
  return texto.slice(i, j);
};

const campos = {};
const el = s => (campos[s] ||= { value: '', close() {}, textContent: '' });
let toasts = [], n = 0;
const ctx = vm.createContext({
  document: { querySelector: el },
  moneyInputValue: v => Number(String(v).replace(/\D/g, '')) || 0,
  localISO: d => d.toISOString().slice(0, 10),
  uid: p => `${p}_${++n}`,
  requireOpenShift: () => true,
  saveState() {}, renderAll() {},
  showToast: t => toasts.push(t),
  isShiftOpen: () => true,
  cashSalesToday: () => 0,
  tipsOf: () => ({ cash: 0 }), currentShiftPayments: () => [],
  state: {
    cashShift: { id: 't-hoy', status: 'open', date: '2026-12-17', openingCash: 100000 },
    payments: [], expenses: [], purchases: []
  }
});
ctx.globalThis = ctx;
vm.runInContext([
  bloque(app, '// Turno al que pertenece un gasto o compra', 'function expectedCash'),
  app.split(/\r?\n/).find(l => l.startsWith('function expectedCash')),
  bloque(app, 'function saveExpense()', 'function openShiftDialog'),
].join('\n'), ctx);

const registrar = (fecha, valor, medio = 'Efectivo') => {
  el('#expenseCategory').value = 'Insumos'; el('#expenseDescription').value = 'Hielo';
  el('#expenseAmount').value = String(valor); el('#expenseMethod').value = medio; el('#expenseDate').value = fecha;
  vm.runInContext('saveExpense()', ctx);
  return ctx.state.expenses[ctx.state.expenses.length - 1];
};
const esperado = () => vm.runInContext('expectedCash()', ctx);

// 1. Gasto de ayer en efectivo registrado hoy: no descuenta de la caja de hoy
const ayer = registrar('2026-12-16', 30000);
assert.strictEqual(ayer.shiftId, undefined, 'el gasto de ayer no queda en el turno de hoy');
assert.strictEqual(ayer.fueraDeTurno, true);
assert.strictEqual(esperado(), 100000, 'la caja de hoy no arranca en negativo');
assert.match(toasts.at(-1), /no se descuenta de la caja/);
console.log('✓ un gasto con fecha de ayer no se descuenta de la caja de hoy');

// 2. Gasto de hoy en efectivo: sí descuenta
const hoy = registrar('2026-12-17', 20000);
assert.strictEqual(hoy.shiftId, 't-hoy');
assert.strictEqual(esperado(), 80000);
console.log('✓ un gasto de hoy sí se descuenta del efectivo esperado');

// 3. Turno que pasa la medianoche: un gasto con la fecha de mañana (madrugada) sigue en el turno
const madrugada = registrar('2026-12-18', 10000);
assert.strictEqual(madrugada.shiftId, 't-hoy');
assert.strictEqual(esperado(), 70000);
console.log('✓ un turno que pasa la medianoche acepta gastos de la madrugada');

// 4. Gastos viejos que ya quedaron amarrados al turno con fecha anterior (antes del arreglo) tampoco descuentan
ctx.state.expenses.push({ id: 'viejo', shiftId: 't-hoy', method: 'Efectivo', amount: 50000, date: '2026-12-15' });
ctx.state.purchases.push({ id: 'compra-vieja', shiftId: 't-hoy', method: 'Efectivo', total: 40000, date: '2026-12-16' });
assert.strictEqual(esperado(), 70000, 'los ya guardados con fecha anterior se corrigen solos');
console.log('✓ los gastos y compras ya guardados con fecha anterior dejan de descontar de la caja');
