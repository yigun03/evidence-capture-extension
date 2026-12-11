// extension/lib/capture.js 흐름 테스트. chrome API 대신 가짜 API를 넣는다.
import assert from "node:assert/strict";
import { test } from "node:test";

import { createHash } from "node:crypto";

import {
  captureEvidence,
  collect,
  FILE_NAMES,
  hashFiles,
} from "../../extension/lib/capture.js";

const TAB = { id: 7, windowId: 3, url: "http://localhost:8000/post-1.html", title: "탭 제목" };
const PNG_DATA_URL = "data:image/png;base64,iVBORw0KGgo=";

function fakeApi(overrides = {}) {
  const calls = [];
  const downloads = [];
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
    extensionVersion: () => "0.1.0",
    async download(bytes, mimeType, filename) {
      calls.push(["download", filename]);
      downloads.push({ bytes, mimeType, filename });
      return `C:\\Users\\tester\\Downloads\\${filename.replaceAll("/", "\\")}`;
    },
    ...overrides,
  };
  return { api, calls, downloads };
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

test("R3 버튼 한 번에 같은 폴더로 capture.png, page.html, meta.json 세 파일을 내려받는다", async () => {
  const { api, downloads } = fakeApi();
  const { folder } = await captureEvidence(TAB, api);

  assert.match(folder, /^evidence\/\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d[+-]\d\d-\d\d_[0-9a-f]{8}$/);
  assert.deepEqual(
    downloads.map((d) => d.filename).sort(),
    [`${folder}/capture.png`, `${folder}/meta.json`, `${folder}/page.html`].sort(),
  );
  assert.equal(downloads.at(-1).filename, `${folder}/meta.json`, "meta.json은 마지막에 쓴다");
});

test("R2 내려받는 바이트는 해시를 계산한 바이트와 같다", async () => {
  const { api, downloads } = fakeApi();
  const { meta } = await captureEvidence(TAB, api);
  const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
  const saved = (name) => downloads.find((d) => d.filename.endsWith(`/${name}`)).bytes;

  assert.equal(sha(saved("capture.png")), meta.files["capture.png"].sha256);
  assert.equal(sha(saved("page.html")), meta.files["page.html"].sha256);
  assert.equal(saved("page.html").length, meta.files["page.html"].size);
});

test("R4 저장된 meta.json에 요구한 값이 모두 들어 있다", async () => {
  const { api, downloads } = fakeApi();
  await captureEvidence(TAB, api);
  const metaFile = downloads.find((d) => d.filename.endsWith("/meta.json"));
  const meta = JSON.parse(new TextDecoder().decode(metaFile.bytes));

  assert.equal(metaFile.mimeType, "application/json");
  assert.equal(meta.url, TAB.url);
  assert.equal(meta.title, "유리등대의 마지막겨울");
  assert.match(meta.collected_at, /[+-]\d\d:\d\d$/);
  assert.equal(meta.extension_version, "0.1.0");
  assert.equal(meta.capture_method, "visible area only");
  assert.match(meta.files["capture.png"].sha256, /^[0-9a-f]{64}$/);
  assert.match(meta.files["page.html"].sha256, /^[0-9a-f]{64}$/);
});

test("R3 Chrome이 파일 이름을 바꿔 저장하면 오류로 알린다", async () => {
  const { api } = fakeApi({
    async download(bytes, mimeType, filename) {
      return `C:\\Downloads\\${filename.replace("capture.png", "capture (1).png")}`;
    },
  });
  await assert.rejects(captureEvidence(TAB, api), /capture \(1\)\.png/);
});
