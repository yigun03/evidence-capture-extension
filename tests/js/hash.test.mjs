// extension/lib/hash.js 단위 테스트.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";

import { sha256Hex } from "../../extension/lib/hash.js";

test("R2 SHA-256 표준 테스트 벡터와 같다", async () => {
  // FIPS 180-2 예시값
  assert.equal(
    await sha256Hex(new Uint8Array()),
    "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  );
  assert.equal(
    await sha256Hex(new TextEncoder().encode("abc")),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
});

test("R2 한글 HTML은 UTF-8 바이트 기준으로 계산한다 (Node createHash와 같은 값)", async () => {
  const html = "<html><body>유리등대의 마지막겨울</body></html>";
  const bytes = new TextEncoder().encode(html);
  const expected = createHash("sha256").update(Buffer.from(html, "utf8")).digest("hex");
  assert.equal(await sha256Hex(bytes), expected);
});

test("R2 한 바이트만 바뀌어도 해시가 달라진다", async () => {
  const a = new TextEncoder().encode("<p>본문</p>");
  const b = new TextEncoder().encode("<p>본문.</p>");
  assert.notEqual(await sha256Hex(a), await sha256Hex(b));
});

test("R2 결과는 소문자 16진수 64자리다", async () => {
  const value = await sha256Hex(new Uint8Array([0, 255, 16]));
  assert.match(value, /^[0-9a-f]{64}$/);
});

test("R2 큰 버퍼의 일부(byteOffset이 있는 뷰)를 넣어도 그 범위만 해시한다", async () => {
  const whole = new TextEncoder().encode("앞부분<p>본문</p>뒷부분");
  const view = whole.subarray(9, 20);
  const expected = createHash("sha256").update(Buffer.from(view)).digest("hex");
  assert.equal(await sha256Hex(view), expected);
});
