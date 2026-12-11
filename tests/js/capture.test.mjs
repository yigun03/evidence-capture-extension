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

const itemById = (report, id) => report.items.find((item) => item.id === id);
const savedNames = (downloads) => downloads.map((d) => d.filename.split("/").pop()).sort();
const savedMeta = (downloads) =>
  JSON.parse(new TextDecoder().decode(downloads.find((d) => d.filename.endsWith("/meta.json")).bytes));

test("R6 모두 성공하면 모든 항목이 성공이고 meta.json의 errors는 비어 있다", async () => {
  const { api, downloads } = fakeApi();
  const report = await captureEvidence(TAB, api);

  assert.equal(report.ok, true);
  assert.equal(report.saved, true);
  assert.ok(report.items.every((item) => item.ok));
  assert.deepEqual(
    report.items.map((item) => item.id),
    ["capture", "page", "save:capture.png", "save:page.html", "save:meta.json"],
  );
  assert.deepEqual(savedMeta(downloads).errors, []);
});

test("R7 화면 캡처가 막히면 그 항목만 실패로 표시하고 원문은 저장한다", async () => {
  const { api, downloads } = fakeApi({
    async captureVisibleTab() {
      throw new Error("Cannot access contents of the page");
    },
  });
  const report = await captureEvidence(TAB, api);

  assert.equal(report.ok, false);
  assert.equal(report.saved, true);
  assert.equal(itemById(report, "capture").ok, false);
  assert.match(itemById(report, "capture").error, /Cannot access/);
  assert.equal(itemById(report, "page").ok, true);
  assert.deepEqual(savedNames(downloads), ["meta.json", "page.html"]);

  const meta = savedMeta(downloads);
  assert.deepEqual(Object.keys(meta.files), ["page.html"]);
  assert.deepEqual(meta.errors, [
    { item: "capture", message: "Cannot access contents of the page" },
  ]);
});

test("R6 원문을 못 읽으면 탭 정보로 URL·제목을 남기고 짧은 해시는 캡처에서 가져온다", async () => {
  const { api, downloads } = fakeApi({
    async readPage() {
      throw new Error("The extensions gallery cannot be scripted.");
    },
  });
  const report = await captureEvidence(TAB, api);

  assert.equal(itemById(report, "page").ok, false);
  assert.equal(report.collected.url, TAB.url);
  assert.equal(report.collected.title, TAB.title);
  assert.ok(report.folder.endsWith(`_${report.hashes["capture.png"].slice(0, 8)}`));
  assert.deepEqual(savedNames(downloads), ["capture.png", "meta.json"]);
  assert.equal(savedMeta(downloads).errors[0].item, "page");
});

test("R7 화면과 원문을 모두 못 얻으면 아무것도 저장하지 않고 이유를 알린다", async () => {
  const { api, downloads } = fakeApi({
    async captureVisibleTab() {
      throw new Error("캡처 거부");
    },
    async readPage() {
      throw new Error("스크립트 거부");
    },
  });
  const report = await captureEvidence(TAB, api);

  assert.equal(report.ok, false);
  assert.equal(report.saved, false);
  assert.equal(downloads.length, 0);
  assert.deepEqual(
    report.items.filter((item) => !item.ok).map((item) => item.id),
    ["capture", "page", "save"],
  );
  assert.match(itemById(report, "save").error, /저장할 자료가 없습니다/);
});

test("R6 파일 하나의 저장이 실패해도 나머지는 저장하고 meta.json에 실패를 남긴다", async () => {
  const { api, downloads } = fakeApi();
  const original = api.download;
  api.download = async (bytes, mimeType, filename) => {
    if (filename.endsWith("/capture.png")) throw new Error("내려받기가 중단되었습니다 (FILE_FAILED)");
    return original(bytes, mimeType, filename);
  };
  const report = await captureEvidence(TAB, api);

  assert.equal(itemById(report, "save:capture.png").ok, false);
  assert.equal(itemById(report, "save:page.html").ok, true);
  assert.equal(itemById(report, "save:meta.json").ok, true);
  const meta = savedMeta(downloads);
  assert.deepEqual(Object.keys(meta.files), ["page.html"], "저장 못 한 파일은 files에 없다");
  assert.deepEqual(meta.errors, [
    { item: "save:capture.png", message: "내려받기가 중단되었습니다 (FILE_FAILED)" },
  ]);
});

test("R6 Chrome이 파일 이름을 바꿔 저장하면 그 파일을 실패로 표시한다", async () => {
  const { api } = fakeApi();
  const original = api.download;
  api.download = async (bytes, mimeType, filename) => {
    const path = await original(bytes, mimeType, filename);
    return path.replace("capture.png", "capture (1).png");
  };
  const report = await captureEvidence(TAB, api);

  assert.equal(report.ok, false);
  assert.match(itemById(report, "save:capture.png").error, /capture \(1\)\.png/);
});

test("R6 meta.json 저장이 실패하면 그 항목을 실패로 표시한다", async () => {
  const { api } = fakeApi();
  const original = api.download;
  api.download = async (bytes, mimeType, filename) => {
    if (filename.endsWith("/meta.json")) throw new Error("디스크가 가득 찼습니다");
    return original(bytes, mimeType, filename);
  };
  const report = await captureEvidence(TAB, api);

  assert.equal(report.ok, false);
  assert.equal(itemById(report, "save:meta.json").ok, false);
  assert.match(itemById(report, "save:meta.json").error, /디스크/);
});

test("R6 meta.json을 만드는 중에 오류가 나도 이미 저장한 파일과 함께 실패를 보여 준다", async () => {
  const { api } = fakeApi({
    extensionVersion() {
      throw new Error("manifest를 읽지 못했습니다");
    },
  });
  const report = await captureEvidence(TAB, api);

  assert.equal(report.ok, false);
  assert.equal(report.saved, true);
  assert.equal(itemById(report, "save:capture.png").ok, true);
  assert.equal(itemById(report, "save:meta.json").ok, false);
  assert.match(itemById(report, "save:meta.json").error, /manifest/);
  assert.equal(report.meta, null);
});
