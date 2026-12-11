// 채증 흐름. chrome API는 `api` 인자로 받으므로 Node에서 가짜 API로 테스트할 수 있다.
//
// 실패 원칙 (R6, R7): 한 항목이 실패해도 흐름을 멈추지 않는다. 항목마다 성공/실패를 기록하고,
// 성공한 것은 저장하고, 실패한 것은 이유와 함께 팝업과 meta.json의 errors에 남긴다.

import {
  buildMeta,
  dataUrlToBytes,
  evidenceFolder,
  formatIsoWithOffset,
  jsonToBytes,
} from "./evidence.js";
import { sha256Hex } from "./hash.js";

/**
 * 채증 대상 탭 안에서 실행되는 함수. chrome.scripting.executeScript가 이 함수만 떼어 탭에 넣는다.
 * 그래서 바깥 변수나 import를 쓰면 안 된다.
 * URL도 원문과 같은 순간에 읽는다. 스크립트로 주소를 바꾸는 페이지에서도 URL과 원문이 어긋나지 않게 한다.
 * @returns {{ url: string, title: string, html: string }}
 */
export function readPageInTab() {
  return {
    url: location.href,
    title: document.title,
    html: document.documentElement.outerHTML,
  };
}

/**
 * @typedef {object} CaptureApi
 * @property {() => Date} now
 * @property {(windowId: number) => Promise<string>} captureVisibleTab PNG data URL을 돌려준다
 * @property {(tabId: number) => Promise<{ url: string, title: string, html: string }>} readPage
 * @property {() => string} extensionVersion
 * @property {(bytes: Uint8Array, mimeType: string, filename: string) => Promise<string>} download
 *   파일을 내려받고, 다 받으면 실제로 저장된 경로를 돌려준다
 */

/** 증거 묶음 안의 파일 이름 */
export const FILE_NAMES = Object.freeze({
  capture: "capture.png",
  page: "page.html",
  meta: "meta.json",
});

/** 팝업과 meta.json에 쓰는 항목 ID와 이름 */
export const ITEMS = Object.freeze({
  capture: { id: "capture", label: "화면 캡처" },
  page: { id: "page", label: "페이지 원문 읽기" },
  save: { id: "save", label: "증거 저장" },
});

/** @param {string} name */
const saveItem = (name) => ({ id: `save:${name}`, label: `${name} 저장` });

/** @param {unknown} error */
const messageOf = (error) => (error instanceof Error ? error.message : String(error));

/**
 * @typedef {object} Collected
 * @property {string} url
 * @property {string} title
 * @property {string} collectedAt 시간대를 포함한 ISO 8601
 * @property {Uint8Array | null} png 보이는 영역 캡처. 실패하면 null
 * @property {Uint8Array | null} html 원문 HTML의 UTF-8 바이트. 실패하면 null
 * @property {{ capture?: string, page?: string }} errors 항목별 실패 이유
 */

/**
 * 현재 탭의 화면, URL, 제목, 수집 시각, 원문 HTML을 모은다 (R1.1~R1.5).
 * 수집 시각은 화면을 캡처하기 직전에 찍는다. 화면과 원문은 따로 시도해서, 하나가 실패해도 다른 하나는 얻는다.
 * @param {{ id: number, windowId: number, url: string, title?: string }} tab
 * @param {CaptureApi} api
 * @returns {Promise<Collected>}
 */
export async function collect(tab, api) {
  const collectedAt = formatIsoWithOffset(api.now());
  const errors = {};

  let png = null;
  try {
    png = dataUrlToBytes(await api.captureVisibleTab(tab.windowId));
  } catch (error) {
    errors.capture = messageOf(error);
  }

  let page = null;
  try {
    page = await api.readPage(tab.id);
  } catch (error) {
    errors.page = messageOf(error);
  }

  return {
    // 원문을 읽은 순간의 주소. 페이지에서 못 읽었으면 팝업을 열 때의 탭 정보를 쓴다
    url: page?.url || tab.url,
    title: page ? page.title : tab.title || "",
    collectedAt,
    png,
    // 저장하는 바이트와 해시하는 바이트를 같게 하려고 여기서 한 번만 UTF-8로 인코딩한다
    html: page ? new TextEncoder().encode(page.html) : null,
    errors,
  };
}

/**
 * 저장할 파일들의 SHA-256을 계산한다 (R2). 저장할 바이트를 그대로 넣는다. 얻지 못한 파일은 건너뛴다.
 * @param {Collected} collected
 * @returns {Promise<Record<string, string>>} 파일 이름 → 16진수 해시
 */
export async function hashFiles(collected) {
  const hashes = {};
  if (collected.png) hashes[FILE_NAMES.capture] = await sha256Hex(collected.png);
  if (collected.html) hashes[FILE_NAMES.page] = await sha256Hex(collected.html);
  return hashes;
}

/**
 * 파일 하나를 내려받고, 요청한 이름 그대로 저장됐는지 확인한다.
 * 같은 이름이 이미 있으면 Chrome이 "capture (1).png"처럼 바꿀 수 있는데, 그러면 meta.json과 어긋난다.
 * @returns {Promise<string>} 실제 저장 경로
 */
async function saveFile(api, bytes, mimeType, folder, name) {
  const savedPath = await api.download(bytes, mimeType, `${folder}/${name}`);
  const savedName = savedPath.split(/[\\/]/).pop();
  if (savedName !== name) {
    throw new Error(`다른 이름(${savedName})으로 저장되었습니다`);
  }
  return savedPath;
}

/**
 * @typedef {object} ReportItem
 * @property {string} id
 * @property {string} label
 * @property {boolean} ok
 * @property {string} [error] 실패 이유
 */

/**
 * @typedef {object} CaptureReport
 * @property {boolean} ok 모든 항목이 성공했는지
 * @property {boolean} saved 증거 묶음 폴더에 하나라도 저장했는지
 * @property {string | null} folder
 * @property {ReportItem[]} items 항목별 결과 (R6)
 * @property {Collected} collected
 * @property {Record<string, string>} hashes
 * @property {object | null} meta
 */

/**
 * 버튼 한 번의 전체 흐름: 수집 → 해시 → 저장. 예상한 실패는 던지지 않고 항목별 결과로 돌려준다.
 * @param {{ id: number, windowId: number, url: string, title?: string }} tab
 * @param {CaptureApi} api
 * @returns {Promise<CaptureReport>}
 */
export async function captureEvidence(tab, api) {
  /** @type {ReportItem[]} */
  const items = [];
  const record = (item, error) =>
    items.push(error === undefined ? { ...item, ok: true } : { ...item, ok: false, error });

  const collected = await collect(tab, api);
  record(ITEMS.capture, collected.errors.capture);
  record(
    ITEMS.page,
    collected.errors.page && `${collected.errors.page} (URL·제목은 탭 정보로 대신 남겼습니다)`,
  );

  const hashes = await hashFiles(collected);
  const files = [
    collected.png && { name: FILE_NAMES.capture, bytes: collected.png, mime: "image/png" },
    collected.html && {
      name: FILE_NAMES.page,
      bytes: collected.html,
      mime: "text/html;charset=utf-8",
    },
  ].filter(Boolean);

  const report = { ok: false, saved: false, folder: null, items, collected, hashes, meta: null };
  if (files.length === 0) {
    record(ITEMS.save, "화면과 원문을 모두 얻지 못해 저장할 자료가 없습니다");
    return report;
  }

  // 짧은 해시는 원문 해시에서, 원문이 없으면 캡처 해시에서 가져온다
  const folder = evidenceFolder(
    collected.collectedAt,
    hashes[FILE_NAMES.page] ?? hashes[FILE_NAMES.capture],
  );
  report.folder = folder;

  const results = await Promise.allSettled(
    files.map((f) => saveFile(api, f.bytes, f.mime, folder, f.name)),
  );
  const savedFiles = {};
  files.forEach((f, i) => {
    const result = results[i];
    if (result.status === "fulfilled") {
      savedFiles[f.name] = { sha256: hashes[f.name], size: f.bytes.length };
      record(saveItem(f.name));
    } else {
      record(saveItem(f.name), messageOf(result.reason));
    }
  });

  if (Object.keys(savedFiles).length === 0) {
    record(saveItem(FILE_NAMES.meta), "저장된 파일이 없어 meta.json을 쓰지 않았습니다");
    return report;
  }
  report.saved = true;

  // meta.json에는 실제로 저장된 파일만 적고, 지금까지 실패한 항목을 errors로 남긴다.
  // 만드는 중에 나는 오류도 meta.json 항목의 실패로 보여 준다 (이미 저장한 파일이 있으므로).
  try {
    const meta = buildMeta({
      url: collected.url,
      title: collected.title,
      collectedAt: collected.collectedAt,
      extensionVersion: api.extensionVersion(),
      files: savedFiles,
      errors: items
        .filter((item) => !item.ok)
        .map(({ id, error }) => ({ item: id, message: error })),
    });
    await saveFile(api, jsonToBytes(meta), "application/json", folder, FILE_NAMES.meta);
    report.meta = meta;
    record(saveItem(FILE_NAMES.meta));
  } catch (error) {
    record(saveItem(FILE_NAMES.meta), messageOf(error));
  }

  report.ok = items.every((item) => item.ok);
  return report;
}
