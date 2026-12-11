// 채증 흐름. chrome API는 `api` 인자로 받으므로 Node에서 가짜 API로 테스트할 수 있다.

import { dataUrlToBytes, formatIsoWithOffset } from "./evidence.js";

/**
 * 채증 대상 탭 안에서 실행되는 함수. chrome.scripting.executeScript가 이 함수만 떼어 탭에 넣는다.
 * 그래서 바깥 변수나 import를 쓰면 안 된다.
 * @returns {{ title: string, html: string }}
 */
export function readPageInTab() {
  return { title: document.title, html: document.documentElement.outerHTML };
}

/**
 * @typedef {object} CaptureApi
 * @property {() => Date} now
 * @property {(windowId: number) => Promise<string>} captureVisibleTab PNG data URL을 돌려준다
 * @property {(tabId: number) => Promise<{ title: string, html: string }>} readPage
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
    url: tab.url,
    title: page.title,
    collectedAt,
    png,
    // 저장하는 바이트와 해시하는 바이트를 같게 하려고 여기서 한 번만 UTF-8로 인코딩한다
    html: new TextEncoder().encode(page.html),
  };
}
