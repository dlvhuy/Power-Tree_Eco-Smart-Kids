import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialCity, selectStage, startAuto, stepCity, type CityState } from './engine';
import { STORIES, trackStory, type StoryTrack } from './story';
import type { Scenario } from './types';

const DT = 0.1;
const CARS_ON_PIEZO = 1;

const snap = (c: CityState) => ({ ...c, cars: CARS_ON_PIEZO });

test('tự chạy một vòng: mỗi bước kết thúc khi cả 4 mục trong thẻ đã được đánh dấu', () => {
  let c = startAuto(initialCity('DAY'));
  let track: StoryTrack = trackStory(null, snap(c));
  const finished: { stage: Scenario; reached: boolean[] }[] = [];
  for (let t = 0; finished.length < 4; t += DT) {
    assert.ok(t < 1000, 'quy trình bị kẹt');
    const next = stepCity(c, CARS_ON_PIEZO, DT);
    if (next.process.stage !== c.process.stage) finished.push({ stage: track.stage, reached: track.reached });
    c = next;
    track = trackStory(track, snap(c));
  }
  assert.deepEqual(
    finished.map((f) => f.stage),
    ['DAY', 'NIGHT', 'FLOOD', 'DROUGHT'],
  );
  for (const f of finished) {
    const missing = STORIES[f.stage].steps.filter((_, i) => !f.reached[i]).map((s) => s.label);
    assert.deepEqual(missing, [], `${f.stage} còn mục chưa xong`);
  }
});

test('chọn lại cùng một bước thì thẻ bắt đầu lại từ mục 1', () => {
  let c = selectStage(initialCity('DAY'), 'FLOOD');
  let track = trackStory(null, snap(c));
  for (let t = 0; t < 30; t += DT) {
    c = stepCity(c, 0, DT);
    track = trackStory(track, snap(c));
  }
  assert.equal(track.reached[0], true);
  c = selectStage(c, 'FLOOD');
  c = { ...c, sim: { ...c.sim, drainFlow: 0, flood: 0 } };
  track = trackStory(track, snap(c));
  assert.deepEqual(track.reached.slice(0, 1), [false]);
});
