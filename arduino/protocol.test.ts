import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BAUD_RATE, FAILSAFE_MS, HEARTBEAT_MS, outputCommand, parseArduinoLine } from '../src/serial/protocol.ts';

const sketch = readFileSync(new URL('./power_tree/power_tree.ino', import.meta.url), 'utf8');

test('outputCommand writes one LED/PUMP line', () => {
  assert.equal(outputCommand({ led: true, pump: false }), 'LED:1;PUMP:0\n');
  assert.equal(outputCommand({ led: false, pump: true }), 'LED:0;PUMP:1\n');
});

test('parseArduinoLine reads the status line the sketch prints', () => {
  assert.deepEqual(parseArduinoLine('{"led":1,"pump":0}'), { led: true, pump: false });
  assert.deepEqual(parseArduinoLine('{"led":0,"pump":1}'), { led: false, pump: true });
});

test('parseArduinoLine ignores anything that is not a valid status line', () => {
  for (const line of ['', 'hello', '{"led":1,"pu', '[1,2]', 'null', '{"led":2,"pump":0}', '{"led":1}', '{"led":true,"pump":false}']) {
    assert.equal(parseArduinoLine(line), null, line);
  }
});

test('sketch matches the web: pins, baud, command format, status format, failsafe longer than heartbeat', () => {
  assert.match(sketch, /PIN_PUMP = 2;/);
  assert.match(sketch, /PIN_LED = 4;/);
  assert.match(sketch, new RegExp(`Serial\\.begin\\(${BAUD_RATE}\\)`));
  assert.match(sketch, new RegExp(`FAILSAFE_MS = ${FAILSAFE_MS};`));
  assert.ok(FAILSAFE_MS >= HEARTBEAT_MS * 2, 'một lệnh nhắc lại bị lỡ không được làm tắt bơm');
  assert.match(sketch, /strncmp\(line, "LED:", 4\)/);
  assert.match(sketch, /strncmp\(line \+ 5, ";PUMP:", 6\)/);
  assert.match(sketch, /Serial\.print\(F\("\{\\"led\\":"\)\)/);
  assert.match(sketch, /Serial\.print\(F\(",\\"pump\\":"\)\)/);
  const buffer = Number(/char lineBuffer\[(\d+)\]/.exec(sketch)?.[1]);
  assert.ok(buffer > outputCommand({ led: true, pump: true }).length, 'bộ đệm phải chứa vừa một dòng lệnh');
});
