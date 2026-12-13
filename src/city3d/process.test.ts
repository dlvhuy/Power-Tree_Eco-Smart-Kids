import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialCity, pauseAuto, selectStage, setControl, skipStage, startAuto, stepCity, type CityState } from './engine';
import { BAG_EMPTY, BAG_FULL, DAY_BATTERY_GOAL, DAY_SECONDS, FLOOD_DRY, STAGE_RULES } from './process';
import type { Scenario } from './types';

const DT = 0.1;

interface Visit {
  stage: Scenario;
  seconds: number;
  end: CityState;
  pumpRan: boolean;
  lampRan: boolean;
  misted: boolean;
}

function runAuto(c: CityState, stages: number): Visit[] {
  const visits: Visit[] = [];
  let cur: Visit = { stage: c.process.stage, seconds: 0, end: c, pumpRan: false, lampRan: false, misted: false };
  while (visits.length < stages) {
    const next = stepCity(c, 0, DT);
    if (next.process.stage !== cur.stage) {
      visits.push({ ...cur, end: c });
      cur = { stage: next.process.stage, seconds: 0, end: next, pumpRan: false, lampRan: false, misted: false };
    }
    c = next;
    cur.seconds += DT;
    cur.pumpRan ||= c.sim.pumpOn;
    cur.lampRan ||= c.sim.lampOn;
    cur.misted ||= c.sim.misting;
    assert.ok(cur.seconds < 1000, 'quy trình bị kẹt');
  }
  return visits;
}

test('tự chạy: Sáng → Tối → Mưa lũ → Hạn hán → lặp lại Sáng, mỗi bước đạt mục tiêu trước khi hết giờ', () => {
  const visits = runAuto(startAuto(initialCity('DAY')), 6);
  assert.deepEqual(
    visits.map((v) => v.stage),
    ['DAY', 'NIGHT', 'FLOOD', 'DROUGHT', 'DAY', 'NIGHT'],
  );
  for (const v of visits.filter((v) => v.stage === 'DAY')) {
    assert.ok(v.seconds >= DAY_SECONDS - DT, `ban ngày phải kéo dài đủ để mặt trời đi hết, chỉ ${v.seconds.toFixed(1)} s`);
    assert.ok(v.end.controls.hour >= 16.9, `cuối ngày phải là chiều tối, giờ=${v.end.controls.hour}`);
  }

  const [day, night, flood, drought] = visits;
  for (const v of [day, flood, drought]) {
    assert.ok(v.seconds < STAGE_RULES[v.stage].maxSeconds - DT, `${v.stage} phải xong nhờ đạt mục tiêu, mất ${v.seconds.toFixed(1)} s`);
  }

  assert.ok(day.end.sim.battery >= DAY_BATTERY_GOAL, `pin=${day.end.sim.battery}`);
  assert.equal(day.lampRan, false, 'ban ngày đèn tắt');

  assert.ok(night.lampRan, 'ban đêm đèn sáng');
  assert.ok(night.end.sim.battery < day.end.sim.battery, 'đèn dùng điện trong pin');

  assert.ok(flood.pumpRan, 'mưa lũ thì bơm đưa nước lên cây');
  assert.ok(flood.end.sim.bag >= BAG_FULL, `túi=${flood.end.sim.bag}`);
  assert.ok(flood.end.sim.flood <= FLOOD_DRY, `đường còn ngập ${flood.end.sim.flood}`);

  assert.ok(drought.misted, 'hạn hán thì phun sương');
  assert.equal(drought.pumpRan, false, 'hạn hán bơm không chạy, nước tự chảy từ túi');
  assert.ok(drought.end.sim.bag <= BAG_EMPTY, `túi=${drought.end.sim.bag}`);
});

test('bấm tay một trạng thái thì nhảy tới đó và dừng tự chạy', () => {
  const c = selectStage(startAuto(initialCity('DAY')), 'FLOOD');
  assert.deepEqual(c.process, { stage: 'FLOOD', auto: false, elapsed: 0 });
  const later = stepCity(stepCity(c, 0, 50), 0, 50);
  assert.equal(later.process.stage, 'FLOOD', 'bấm tay thì không tự sang bước sau dù đã quá giờ');
  assert.equal(later.process.elapsed, 100, 'vẫn đếm thời gian để hiện tiến độ mục tiêu');
  assert.ok(later.controls.rain > 0.5, 'giữ mưa theo trạng thái đã chọn');
});

test('kéo thanh chỉnh thì dừng tự chạy và giữ giá trị người dùng', () => {
  let c = stepCity(startAuto(initialCity('NIGHT')), 0, 3);
  c = setControl(c, 'rain', 0.4);
  assert.equal(c.process.auto, false);
  c = stepCity(c, 0, 1);
  assert.equal(c.controls.rain, 0.4);
  assert.equal(c.controls.hour, c.manual.hour);
});

test('tạm dừng giữ nguyên cảnh hiện tại; bỏ qua chuyển sang bước sau', () => {
  const running = stepCity(startAuto(initialCity('NIGHT')), 0, 10);
  const paused = pauseAuto(running);
  assert.equal(paused.process.auto, false);
  assert.deepEqual(stepCity(paused, 0, 1).controls, running.controls);

  assert.equal(skipStage(running).process.stage, 'FLOOD');
  assert.equal(skipStage(running).process.auto, true);
  assert.deepEqual(skipStage(paused).process, { stage: 'FLOOD', auto: false, elapsed: 0 });
});
