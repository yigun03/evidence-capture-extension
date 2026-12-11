// 채증 흐름. chrome API는 `api` 인자로 받으므로 Node에서 가짜 API로 테스트할 수 있다.

import { dataUrlToBytes, formatIsoWithOffset } from "./evidence.js";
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
 */

/**
 * @typedef {object} Collected
 * @property {string} url
 * @property {string} title
 * @property {string} collectedAt 시간대를 포함한 ISO 8601
 * @property {Uint8Array} png 보이는 영역 캡처
 * @property {Uint8Array} html 원문 HTML의 UTF-8 바이트
 */

/**
 * 현재 탭의 화면, URL, 제목, 수집 시각, 원문 HTML을 모은다 (R1.1~R1.5).
 * 수집 시각은 화면을 캡처하기 직전에 찍는다.
 * @param {{ id: number, windowId: number, url: string, title?: string }} tab
 * @param {CaptureApi} api
 * @returns {Promise<Collected>}
 */
export async function collect(tab, api) {
  const collectedAt = formatIsoWithOffset(api.now());
  const png = dataUrlToBytes(await api.captureVisibleTab(tab.windowId));
  const page = await api.readPage(tab.id);
  return {
    // 원문을 읽은 순간의 주소. 페이지에서 못 읽었으면 팝업을 열 때의 탭 주소를 쓴다
    url: page.url || tab.url,
    title: page.title,
    collectedAt,
    png,
    // 저장하는 바이트와 해시하는 바이트를 같게 하려고 여기서 한 번만 UTF-8로 인코딩한다
    html: new TextEncoder().encode(page.html),
  };
}

/** 증거 묶음 안의 파일 이름 */
export const FILE_NAMES = Object.freeze({ capture: "capture.png", page: "page.html" });

/**
 * 저장할 두 파일의 SHA-256을 계산한다 (R2). 저장할 바이트를 그대로 넣는다.
 * @param {Collected} collected
 * @returns {Promise<Record<string, string>>} 파일 이름 → 16진수 해시
 */
export async function hashFiles(collected) {
  return {
    [FILE_NAMES.capture]: await sha256Hex(collected.png),
    [FILE_NAMES.page]: await sha256Hex(collected.html),
  };
}
