// 팝업: 채증할 탭을 보여 주고, "채증" 버튼과 상태 표시를 다룬다.

import { collect, FILE_NAMES, hashFiles, readPageInTab } from "./lib/capture.js";

// activeTab 권한은 http(s) 페이지에서만 화면 캡처와 원문 읽기를 허용한다.
// chrome://, 웹스토어, file://(별도 허용 필요) 페이지는 채증 대상에서 뺀다.
const CAPTURABLE_PROTOCOLS = new Set(["http:", "https:"]);

const els = {
  title: document.getElementById("target-title"),
  url: document.getElementById("target-url"),
  button: document.getElementById("capture"),
  status: document.getElementById("status"),
  results: document.getElementById("results"),
};

/**
 * 상태 문장을 바꾼다.
 * @param {"info" | "ok" | "fail" | ""} kind
 * @param {string} message
 */
function showStatus(kind, message) {
  els.status.dataset.kind = kind;
  els.status.textContent = message;
}

/** @returns {Promise<chrome.tabs.Tab | undefined>} 팝업을 연 창의 현재 탭 */
async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

/** @param {string | undefined} url */
function isCapturable(url) {
  if (!url) return false;
  try {
    return CAPTURABLE_PROTOCOLS.has(new URL(url).protocol);
  } catch {
    return false;
  }
}

/** 실제 chrome API를 capture.js가 쓰는 모양으로 묶는다. */
const chromeApi = {
  now: () => new Date(),
  captureVisibleTab: (windowId) => chrome.tabs.captureVisibleTab(windowId, { format: "png" }),
  async readPage(tabId) {
    const [injection] = await chrome.scripting.executeScript({
      target: { tabId },
      func: readPageInTab,
    });
    if (!injection?.result) {
      throw new Error("페이지에서 원문을 읽지 못했습니다");
    }
    return injection.result;
  },
};

/** @param {number} bytes */
function formatSize(bytes) {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
}

/** @param {[string, string][]} rows 항목 이름과 값 */
function showResults(rows) {
  els.results.replaceChildren(
    ...rows.map(([label, value]) => {
      const item = document.createElement("li");
      const name = document.createElement("span");
      name.className = "result-label";
      name.textContent = label;
      item.append(name, ` ${value}`);
      return item;
    }),
  );
}

/** @param {chrome.tabs.Tab} tab */
async function onCapture(tab) {
  els.button.disabled = true;
  els.results.replaceChildren();
  showStatus("info", "수집 중…");
  try {
    const collected = await collect(tab, chromeApi);
    const hashes = await hashFiles(collected);
    showStatus("ok", "수집하고 해시를 계산했습니다. (저장은 아직 연결되지 않았습니다)");
    showResults([
      ["화면 캡처", formatSize(collected.png.length)],
      ["URL", collected.url],
      ["제목", collected.title || "(제목 없음)"],
      ["수집 시각", collected.collectedAt],
      ["원문 HTML", formatSize(collected.html.length)],
      ["캡처 SHA-256", hashes[FILE_NAMES.capture]],
      ["원문 SHA-256", hashes[FILE_NAMES.page]],
    ]);
  } catch (error) {
    showStatus("fail", `수집하지 못했습니다: ${error.message}`);
  } finally {
    els.button.disabled = false;
  }
}

async function init() {
  let tab;
  try {
    tab = await getActiveTab();
  } catch (error) {
    els.title.textContent = "탭 정보를 읽지 못했습니다";
    showStatus("fail", `현재 탭을 확인하지 못했습니다: ${error.message}`);
    return;
  }

  // 제한된 페이지(chrome:// 등)에서는 activeTab 권한이 생기지 않아 url과 title이 비어 온다.
  if (!tab?.url) {
    els.title.textContent = "(이 페이지의 정보는 읽을 수 없습니다)";
  } else {
    els.title.textContent = tab.title || "(제목 없음)";
    els.url.textContent = tab.url;
  }

  if (!isCapturable(tab?.url)) {
    showStatus("fail", "이 페이지는 채증할 수 없습니다. http 또는 https 페이지에서 열어 주세요.");
    return;
  }

  els.button.disabled = false;
  els.button.addEventListener("click", () => onCapture(tab));
}

init();
