// 증거 묶음을 만드는 데 쓰는 순수 함수들. chrome API를 쓰지 않으므로 Node에서 테스트한다.

const pad = (n) => String(n).padStart(2, "0");

/**
 * 시간대를 포함한 ISO 8601 문자열을 만든다. 예: 2026-12-12T14:03:27+09:00
 * @param {Date} date
 * @param {number} [offsetMinutes] UTC와의 차이(분). 한국은 540. 기본값은 이 컴퓨터의 시간대.
 * @returns {string}
 */
export function formatIsoWithOffset(date, offsetMinutes = -date.getTimezoneOffset()) {
  const local = new Date(date.getTime() + offsetMinutes * 60_000);
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMinutes);
  return (
    `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}` +
    `T${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}:${pad(local.getUTCSeconds())}` +
    `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
  );
}

/**
 * base64 data URL을 바이트로 바꾼다. captureVisibleTab이 돌려주는 PNG를 저장·해시할 때 쓴다.
 * @param {string} dataUrl
 * @returns {Uint8Array}
 */
export function dataUrlToBytes(dataUrl) {
  const match = /^data:[^,]*;base64,(.*)$/s.exec(dataUrl);
  if (!match) {
    throw new Error("base64 data URL 형식이 아닙니다");
  }
  const binary = atob(match[1]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/** meta.json에 적는 수집 방식. 지금은 보이는 영역만 캡처한다. */
export const CAPTURE_METHOD = "visible area only";

/** meta.json 형식 버전. 형식이 바뀌면 올리고, 검증 스크립트가 이 값을 본다. */
export const META_SCHEMA_VERSION = 1;

/**
 * 증거 묶음 폴더 경로 (R3). 예: evidence/2026-12-12T14-03-27+09-00_1a2b3c4d
 * 파일 이름에 쓸 수 없는 `:`는 `-`로 바꾼다.
 * @param {string} collectedAt 시간대를 포함한 ISO 8601
 * @param {string} sha256 짧은 해시를 뽑을 64자리 해시
 * @returns {string}
 */
export function evidenceFolder(collectedAt, sha256) {
  return `evidence/${collectedAt.replaceAll(":", "-")}_${sha256.slice(0, 8)}`;
}

/**
 * meta.json 내용 (R4).
 * @param {object} input
 * @param {string} input.url
 * @param {string} input.title
 * @param {string} input.collectedAt
 * @param {string} input.extensionVersion
 * @param {Record<string, { sha256: string, size: number }>} input.files 실제로 저장한 파일 → 해시와 크기
 * @param {{ item: string, message: string }[]} [input.errors] 실패한 항목과 이유 (R6). 없으면 빈 배열
 * @returns {object}
 */
export function buildMeta({ url, title, collectedAt, extensionVersion, files, errors = [] }) {
  return {
    schema_version: META_SCHEMA_VERSION,
    url,
    title,
    collected_at: collectedAt,
    capture_method: CAPTURE_METHOD,
    extension_version: extensionVersion,
    files,
    errors,
  };
}

/**
 * JSON을 사람이 읽기 좋은 UTF-8 바이트로 바꾼다.
 * @param {unknown} value
 * @returns {Uint8Array}
 */
export function jsonToBytes(value) {
  return new TextEncoder().encode(`${JSON.stringify(value, null, 2)}\n`);
}
