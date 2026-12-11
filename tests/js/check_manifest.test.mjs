// tools/check_manifest.mjs 테스트. CI의 권한 검사가 실제로 위반을 잡는지 확인한다.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { checkManifest } from "../../tools/check_manifest.mjs";

const REAL = JSON.parse(readFileSync(new URL("../../extension/manifest.json", import.meta.url)));
const exists = () => true;

test("N1 지금 manifest.json은 검사를 통과한다", () => {
  assert.deepEqual(checkManifest(REAL, exists), []);
});

test("N1 권한이 하나라도 늘면 실패한다", () => {
  const manifest = { ...REAL, permissions: [...REAL.permissions, "tabs"] };
  assert.match(checkManifest(manifest, exists).join("\n"), /N1/);
});

test("N1 host_permissions나 content_scripts가 있으면 실패한다", () => {
  for (const key of ["host_permissions", "content_scripts"]) {
    const manifest = { ...REAL, [key]: ["<all_urls>"] };
    assert.match(checkManifest(manifest, exists).join("\n"), new RegExp(key));
  }
});

test("MV3가 아니거나 팝업 파일이 없으면 실패한다", () => {
  assert.match(checkManifest({ ...REAL, manifest_version: 2 }, exists).join("\n"), /3이 아닙니다/);
  assert.match(checkManifest(REAL, () => false).join("\n"), /팝업 파일이 없습니다/);
});
