// extension/lib/capture.js 흐름 테스트. chrome API 대신 가짜 API를 넣는다.
import assert from "node:assert/strict";
import { test } from "node:test";

import { createHash } from "node:crypto";

import { collect, FILE_NAMES, hashFiles } from "../../extension/lib/capture.js";

const TAB = { id: 7, windowId: 3, url: "http://localhost:8000/post-1.html", title: "탭 제목" };
const PNG_DATA_URL = "data:image/png;base64,iVBORw0KGgo=";

function fakeApi(overrides = {}) {
  const calls = [];
  const api = {
    now: () => new Date("2026-12-12T05:03:27Z"),
    async captureVisibleTab(windowId) {
      calls.push(["captureVisibleTab", windowId]);
      return PNG_DATA_URL;
    },
    async readPage(tabId) {
      calls.push(["readPage", tabId]);
      return {
        url: TAB.url,
        title: "유리등대의 마지막겨울",
        html: "<html><body>본문</body></html>",
      };
    },
    ...overrides,
  };
  return { api, calls };
}

test("R1 수집은 화면, URL, 제목, 시각, 원문 HTML을 모두 돌려준다", async () => {
  const { api, calls } = fakeApi();
  const result = await collect(TAB, api);

  assert.deepEqual(calls, [
    ["captureVisibleTab", 3],
    ["readPage", 7],
  ]);
  assert.equal(result.url, TAB.url);
  assert.equal(result.title, "유리등대의 마지막겨울");
  assert.match(result.collectedAt, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d:\d\d$/);
  assert.equal(new Date(result.collectedAt).toISOString(), "2026-12-12T05:03:27.000Z");
  assert.deepEqual([...result.png.slice(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
});

test("R1.5 원문 HTML은 UTF-8 바이트로 돌려준다 (한글 포함)", async () => {
  const { api } = fakeApi();
  const result = await collect(TAB, api);
  const expected = new TextEncoder().encode("<html><body>본문</body></html>");
  assert.deepEqual(result.html, expected);
  assert.equal(new TextDecoder().decode(result.html), "<html><body>본문</body></html>");
});

test("R7 화면 캡처가 막히면 오류를 숨기지 않고 던진다", async () => {
  const { api } = fakeApi({
    async captureVisibleTab() {
      throw new Error("Cannot access contents of the page");
    },
  });
  await assert.rejects(collect(TAB, api), /Cannot access/);
});

test("R1.2 URL은 원문을 읽은 순간의 페이지 주소를 쓴다", async () => {
  const movedUrl = "http://localhost:8000/post-1.html#comments";
  const { api } = fakeApi({
    async readPage() {
      return { url: movedUrl, title: "제목", html: "<html></html>" };
    },
  });
  const result = await collect(TAB, api);
  assert.equal(result.url, movedUrl);
});

test("R2 해시는 저장할 바이트(PNG, UTF-8 HTML) 그대로 계산한다", async () => {
  const { api } = fakeApi();
  const collected = await collect(TAB, api);
  const hashes = await hashFiles(collected);
  const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

  assert.deepEqual(Object.keys(hashes).sort(), [FILE_NAMES.capture, FILE_NAMES.page].sort());
  assert.equal(hashes[FILE_NAMES.capture], sha(collected.png));
  assert.equal(hashes[FILE_NAMES.page], sha(Buffer.from("<html><body>본문</body></html>", "utf8")));
});
