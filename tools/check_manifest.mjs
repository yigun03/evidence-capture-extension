// manifest.json 검사. CI에서 돌려 권한이 늘어나는 일(N1 위반)을 막는다.
// 사용법: node tools/check_manifest.mjs extension/manifest.json

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** N1: 허용하는 권한. 늘리려면 요구사항과 이 목록을 함께 바꿔야 한다. */
export const ALLOWED_PERMISSIONS = ["activeTab", "downloads", "scripting"];

/**
 * 넓은 접근을 주는 키. 하나라도 있으면 N1 위반이다.
 * 아래 두 개는 권한은 아니지만 웹 페이지가 확장에 닿는 길을 열므로 같이 막는다.
 */
const FORBIDDEN_KEYS = [
  "host_permissions",
  "optional_permissions",
  "optional_host_permissions",
  "content_scripts",
  "externally_connectable",
  "web_accessible_resources",
];

/**
 * manifest 객체를 검사하고 문제 목록을 돌려준다. 문제가 없으면 빈 배열.
 * @param {any} manifest
 * @param {(relativePath: string) => boolean} fileExists 확장 폴더 기준 파일 존재 확인
 * @returns {string[]}
 */
export function checkManifest(manifest, fileExists) {
  const problems = [];
  if (manifest.manifest_version !== 3) {
    problems.push(`manifest_version이 3이 아닙니다: ${manifest.manifest_version}`);
  }
  for (const key of ["name", "version"]) {
    if (typeof manifest[key] !== "string" || manifest[key] === "") {
      problems.push(`${key}가 없습니다`);
    }
  }

  const permissions = [...(manifest.permissions ?? [])].sort();
  if (JSON.stringify(permissions) !== JSON.stringify(ALLOWED_PERMISSIONS)) {
    problems.push(
      `권한은 ${ALLOWED_PERMISSIONS.join(", ")}만 써야 합니다 (N1). 지금: ${permissions.join(", ") || "(없음)"}`,
    );
  }
  for (const key of FORBIDDEN_KEYS) {
    if (key in manifest) problems.push(`${key}는 쓰지 않습니다 (N1)`);
  }

  const popup = manifest.action?.default_popup;
  if (!popup) {
    problems.push("action.default_popup이 없습니다");
  } else if (!fileExists(popup)) {
    problems.push(`팝업 파일이 없습니다: ${popup}`);
  }
  return problems;
}

function main(manifestPath) {
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch (error) {
    console.error(`manifest.json을 읽지 못했습니다: ${error.message}`);
    return 1;
  }
  const root = dirname(manifestPath);
  const problems = checkManifest(manifest, (rel) => existsSync(join(root, rel)));
  if (problems.length > 0) {
    for (const problem of problems) console.error(`✗ ${problem}`);
    return 1;
  }
  console.log(`✓ ${manifestPath}: MV3, 권한 ${ALLOWED_PERMISSIONS.join(", ")}`);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv[2] ?? "extension/manifest.json");
}
