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

test("N1 넓은 접근을 주는 키가 하나라도 있으면 실패한다", () => {
  const keys = [
    "host_permissions",
    "optional_permissions",
    "optional_host_permissions",
    "content_scripts",
    "externally_connectable",
    "web_accessible_resources",
  ];
  for (const key of keys) {
    const manifest = { ...REAL, [key]: ["<all_urls>"] };
    assert.match(checkManifest(manifest, exists).join("\n"), new RegExp(key));
  }
});

test("2.7 MV3가 아니거나 팝업 파일이 없으면 실패한다", () => {
  assert.match(checkManifest({ ...REAL, manifest_version: 2 }, exists).join("\n"), /3이 아닙니다/);
  assert.match(checkManifest(REAL, () => false).join("\n"), /팝업 파일이 없습니다/);
});
