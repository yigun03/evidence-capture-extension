// 팝업: 채증할 탭을 보여 주고, "채증" 버튼과 상태 표시를 다룬다.

import { captureEvidence, readPageInTab } from "./lib/capture.js";

// http(s)가 아닌 페이지(chrome://, file:// 등)에서는 버튼을 끈다 (R7).
// 웹스토어처럼 https인데 브라우저가 막는 페이지는 버튼을 누른 뒤의 오류를 항목별로 보여 준다.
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

const DOWNLOAD_TIMEOUT_MS = 60_000;

/**
 * 내려받기가 끝날 때까지 기다린다. 끝나면 실제 저장 경로를, 중단되면 오류를 낸다.
 * @param {number} downloadId
 * @returns {Promise<string>}
 */
function waitForDownload(downloadId) {
  return new Promise((resolve, reject) => {
    const finish = (item) => {
      if (item.state === "complete") {
        cleanup();
        resolve(item.filename);
      } else if (item.state === "interrupted") {
        cleanup();
        reject(new Error(`내려받기가 중단되었습니다 (${item.error ?? "이유 모름"})`));
      }
    };
    const check = async () => {
      try {
        const [item] = await chrome.downloads.search({ id: downloadId });
        if (item) finish(item);
      } catch (error) {
        cleanup();
        reject(new Error(`내려받기 상태를 확인하지 못했습니다: ${error.message}`));
      }
    };
    const onChanged = (delta) => {
      if (delta.id === downloadId && delta.state) check();
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("내려받기가 제한 시간 안에 끝나지 않았습니다"));
    }, DOWNLOAD_TIMEOUT_MS);
    const cleanup = () => {
      clearTimeout(timer);
      chrome.downloads.onChanged.removeListener(onChanged);
    };
    chrome.downloads.onChanged.addListener(onChanged);
    check(); // 리스너를 붙이기 전에 이미 끝났을 수도 있다
  });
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
  extensionVersion: () => chrome.runtime.getManifest().version,
  async download(bytes, mimeType, filename) {
    // 해시를 계산한 바이트 그대로 Blob으로 만들어 내려받는다
    const url = URL.createObjectURL(new Blob([bytes], { type: mimeType }));
    try {
      const downloadId = await chrome.downloads.download({
        url,
        filename,
        saveAs: false,
        conflictAction: "uniquify",
      });
      return await waitForDownload(downloadId);
    } finally {
      URL.revokeObjectURL(url);
    }
  },
};

/** @param {number} bytes */
function formatSize(bytes) {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
}

/**
 * 결과 목록 한 줄. ok가 true/false면 앞에 ✓/✗ 표시를 붙인다.
 * @param {string} label
 * @param {string} value
 * @param {boolean} [ok]
 */
function resultRow(label, value, ok) {
  const item = document.createElement("li");
  if (ok !== undefined) {
    item.dataset.ok = String(ok);
    // 기호는 눈으로만 보고, 화면 낭독기에는 "성공"/"실패" 글자를 읽힌다
    const mark = document.createElement("span");
    mark.className = "result-mark";
    mark.textContent = ok ? "✓" : "✗";
    mark.setAttribute("aria-hidden", "true");
    const spoken = document.createElement("span");
    spoken.className = "visually-hidden";
    spoken.textContent = ok ? "성공: " : "실패: ";
    item.append(mark, spoken);
  }
  const name = document.createElement("span");
  name.className = "result-label";
  name.textContent = label;
  item.append(name);
  if (value) item.append(` ${value}`);
  return item;
}

/**
 * 항목별 성공/실패(R6)와 수집한 값을 보여 준다.
 * @param {import("./lib/capture.js").CaptureReport} report
 */
function showReport(report) {
  const { collected, hashes } = report;
  const rows = report.items.map((item) => resultRow(item.label, item.error ?? "", item.ok));
  if (report.folder && report.saved) rows.push(resultRow("저장 위치", `${report.folder}/`));
  rows.push(resultRow("URL", collected.url));
  rows.push(resultRow("제목", collected.title || "(제목 없음)"));
  rows.push(resultRow("수집 시각", collected.collectedAt));
  if (collected.png) rows.push(resultRow("화면 크기", formatSize(collected.png.length)));
  if (collected.html) rows.push(resultRow("원문 크기", formatSize(collected.html.length)));
  for (const [name, sha256] of Object.entries(hashes)) {
    rows.push(resultRow(`${name} SHA-256`, sha256));
  }
  els.results.replaceChildren(...rows);
}

/** @param {import("./lib/capture.js").CaptureReport} report */
function summarize(report) {
  const failed = report.items.filter((item) => !item.ok).length;
  if (report.ok) return ["ok", "채증했습니다. 다운로드 폴더에 저장했습니다."];
  if (report.saved) {
    return ["fail", `${failed}개 항목이 실패했습니다. 성공한 항목만 저장했습니다. 아래에서 실패한 항목을 확인하세요.`];
  }
  return ["fail", "채증하지 못했습니다. 아래에서 실패 이유를 확인하세요."];
}

/** @param {chrome.tabs.Tab} tab */
async function onCapture(tab) {
  els.button.disabled = true;
  els.results.replaceChildren();
  showStatus("info", "수집 중…");
  try {
    const report = await captureEvidence(tab, chromeApi);
    showStatus(...summarize(report));
    showReport(report);
  } catch (error) {
    // 항목별로 잡지 못한 예상 밖의 오류
    showStatus("fail", `채증 중 예상하지 못한 오류가 났습니다: ${error.message}`);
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
