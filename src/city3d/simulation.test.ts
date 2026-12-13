import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialSimState, stepSimulation, SCENARIO_PRESETS, type SimInputs, type SimState } from './simulation';

const DT = 0.1;

function run(s: SimState, inp: SimInputs, seconds: number, each?: (s: SimState) => void): SimState {
  for (let t = 0; t < seconds; t += DT) {
    s = stepSimulation(s, inp, DT);
    each?.(s);
  }
  return s;
}

test('mưa lũ: đường ngập, bể ngầm đầy, bơm chạy, túi cây đầy, tạnh mưa thì đường rút', () => {
  let s: SimState = { ...initialSimState(), tank: 0, bag: 0, battery: 80 };
  const flood: SimInputs = { ...SCENARIO_PRESETS.FLOOD, rain: 1, carsOnPiezo: 0 };

  let maxFlood = 0;
  let maxTank = 0;
  let pumpRan = false;
  let maxBag = 0;
  s = run(s, flood, 120, (x) => {
    maxFlood = Math.max(maxFlood, x.flood);
    maxTank = Math.max(maxTank, x.tank);
    pumpRan ||= x.pumpOn;
    maxBag = Math.max(maxBag, x.bag);
  });

  assert.ok(maxFlood > 0.5, `đường phải ngập, flood=${maxFlood}`);
  assert.ok(maxTank >= 0.99, `bể ngầm phải đầy, tank=${maxTank}`);
  assert.ok(pumpRan, 'bơm phải chạy');
  assert.ok(maxBag >= 0.98, `túi trong cây phải đầy, bag=${maxBag}`);
  assert.equal(s.pumpOn, false, 'túi đầy thì bơm dừng');

  const floodAtStop = s.flood;
  s = run(s, { ...flood, rain: 0 }, 120);
  assert.ok(s.flood < floodAtStop * 0.05, `đường phải rút, flood=${s.flood}`);
});

test('bể đầy thì đường ngập lâu hơn, bơm rút bể giúp đường rút nhanh', () => {
  const inp: SimInputs = { hour: 12, rain: 0, drought: 0, carsOnPiezo: 0 };
  const start: SimState = { ...initialSimState(), flood: 0.8, tank: 1, bag: 1, battery: 80 };
  const noRoom = run(start, inp, 10);
  const withRoom = run({ ...start, tank: 0.5 }, inp, 10);
  assert.ok(withRoom.flood < noRoom.flood);
});

test('hạn hán: phun sương làm túi cạn, cạn thì ngừng tưới và cây dải phân cách héo dần', () => {
  let s: SimState = { ...initialSimState(), tank: 0, bag: 1, battery: 100 };
  const inp: SimInputs = { ...SCENARIO_PRESETS.DROUGHT, carsOnPiezo: 0 };

  s = stepSimulation(s, inp, DT);
  assert.equal(s.misting, true, 'có nước thì phun sương');
  assert.ok(s.medianHealth >= 0.99);

  s = run(s, inp, 120);
  assert.equal(s.bag, 0, 'túi phải cạn');
  assert.equal(s.misting, false, 'túi cạn thì ngừng tưới');

  const health = s.medianHealth;
  s = run(s, inp, 10);
  assert.ok(s.medianHealth < health, 'không được tưới thì cây héo dần');
});

test('ban đêm: pin mặt trời không tạo điện, đèn đường sáng và dùng pin', () => {
  const s = run({ ...initialSimState(), battery: 50 }, { ...SCENARIO_PRESETS.NIGHT, carsOnPiezo: 0 }, 5);
  assert.equal(s.solarW, 0);
  assert.equal(s.lampOn, true);
  assert.ok(s.battery < 50);
});

test('ban ngày: có nắng thì tạo điện và nạp pin, đèn tắt; xe đè piezo thì có điện piezo', () => {
  const s = run({ ...initialSimState(), battery: 50 }, { ...SCENARIO_PRESETS.DAY, carsOnPiezo: 2 }, 5);
  assert.ok(s.solarW > 5);
  assert.ok(s.piezoW > 0);
  assert.equal(s.lampOn, false);
  assert.ok(s.battery > 50);
});
