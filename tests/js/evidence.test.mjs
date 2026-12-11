// extension/lib/evidence.js 단위 테스트. 실행: node --test tests/js/
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  buildMeta,
  CAPTURE_METHOD,
  dataUrlToBytes,
  evidenceFolder,
  formatIsoWithOffset,
  jsonToBytes,
} from "../../extension/lib/evidence.js";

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

test("R3 폴더 이름은 evidence/<수집시각>_<짧은 해시>이고 `:`가 없다", () => {
  const folder = evidenceFolder("2026-12-12T14:03:27+09:00", "1a2b3c4d5e6f".padEnd(64, "0"));
  assert.equal(folder, "evidence/2026-12-12T14-03-27+09-00_1a2b3c4d");
  assert.doesNotMatch(folder, /:/);
});

test("R4 meta.json에는 URL, 제목, 수집 시각, 두 파일 해시, 확장 버전, 수집 방식이 있다", () => {
  const meta = buildMeta({
    url: "http://localhost:8000/post-1.html",
    title: "제목",
    collectedAt: "2026-12-12T14:03:27+09:00",
    extensionVersion: "0.1.0",
    files: {
      "capture.png": { sha256: "a".repeat(64), size: 10 },
      "page.html": { sha256: "b".repeat(64), size: 20 },
    },
  });
  assert.equal(meta.url, "http://localhost:8000/post-1.html");
  assert.equal(meta.title, "제목");
  assert.equal(meta.collected_at, "2026-12-12T14:03:27+09:00");
  assert.equal(meta.extension_version, "0.1.0");
  assert.equal(meta.capture_method, "visible area only");
  assert.equal(meta.capture_method, CAPTURE_METHOD);
  assert.equal(meta.files["capture.png"].sha256, "a".repeat(64));
  assert.equal(meta.files["page.html"].sha256, "b".repeat(64));
  assert.equal(meta.schema_version, 1);
  assert.deepEqual(meta.errors, [], "실패가 없으면 errors는 빈 배열");
});

test("R4 meta.json은 UTF-8 JSON으로 저장되고 한글이 그대로 읽힌다", () => {
  const bytes = jsonToBytes({ title: "구.름.우.체.국" });
  const text = new TextDecoder().decode(bytes);
  assert.deepEqual(JSON.parse(text), { title: "구.름.우.체.국" });
  assert.ok(text.endsWith("\n"));
});
