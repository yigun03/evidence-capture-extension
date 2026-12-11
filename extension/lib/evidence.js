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
