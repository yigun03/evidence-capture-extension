// extension/lib/evidence.js 단위 테스트. 실행: node --test tests/js/
import assert from "node:assert/strict";
import { test } from "node:test";

import { dataUrlToBytes, formatIsoWithOffset } from "../../extension/lib/evidence.js";

test("R1.4 수집 시각은 시간대를 포함한 ISO 8601이다 (한국 시간)", () => {
  const date = new Date("2026-12-12T05:03:27Z");
  assert.equal(formatIsoWithOffset(date, 540), "2026-12-12T14:03:27+09:00");
});

test("R1.4 UTC와 음수 시간대도 표기한다", () => {
  const date = new Date("2026-12-12T05:03:27Z");
  assert.equal(formatIsoWithOffset(date, 0), "2026-12-12T05:03:27+00:00");
  assert.equal(formatIsoWithOffset(date, -330), "2026-12-11T23:33:27-05:30");
});

test("R1.4 시간대를 바꿔 날짜가 넘어가도 같은 순간을 가리킨다", () => {
  const date = new Date("2026-12-31T20:00:00Z");
  const text = formatIsoWithOffset(date, 540);
  assert.equal(text, "2027-01-01T05:00:00+09:00");
  assert.equal(new Date(text).getTime(), date.getTime());
});

test("R1.1 dataUrlToBytes는 base64 data URL을 원래 바이트로 되돌린다", () => {
  const bytes = dataUrlToBytes("data:image/png;base64,iVBORw0KGgo=");
  assert.deepEqual([...bytes], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
});

test("R1.1 dataUrlToBytes는 base64가 아닌 값을 거부한다", () => {
  assert.throws(() => dataUrlToBytes("data:text/plain,hello"), /base64/);
  assert.throws(() => dataUrlToBytes("not a data url"), /base64/);
});
