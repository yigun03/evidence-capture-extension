// SHA-256 해시. 브라우저와 Node 모두에 있는 Web Crypto(crypto.subtle)만 쓴다.

/**
 * 바이트의 SHA-256 값을 소문자 16진수 64자리로 돌려준다.
 * 반드시 **저장하는 바이트와 같은 바이트**를 넣는다. 그래야 나중에 파일로 다시 계산한 값과 맞는다.
 * @param {Uint8Array | ArrayBuffer} bytes
 * @returns {Promise<string>}
 */
export async function sha256Hex(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
