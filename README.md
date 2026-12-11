# Evidence Capture Extension

버튼 한 번으로 현재 페이지의 화면·URL·제목·수집 시각·원문 HTML을 저장하고, SHA-256 해시를 함께 남겨 저장한 자료가 바뀌지 않았음을 확인할 수 있게 하는 채증 보조 Chrome 확장 프로그램입니다.

> 개발 중입니다. 확장 기능(Phase 2)까지 만들었고, 해시 검증 스크립트(`tools/verify.py`)와 시연 이미지는 Phase 3에서 추가합니다.
> 요구사항은 [docs/requirements.md](docs/requirements.md), 작업 목록은 [docs/tasks.md](docs/tasks.md), 설계 결정은 [DECISIONS.md](DECISIONS.md)에 있습니다.

## 왜 만들었나

온라인 저작권 모니터링에서는 불법 게시물을 찾을 때마다 화면을 캡처하고, 주소와 시각을 적고, 페이지를 저장하는 일을 반복합니다. 이 확장은 그 반복을 버튼 하나로 줄이고, 저장한 파일의 해시를 함께 남겨 **나중에 자료가 바뀌지 않았는지** 확인할 수 있게 합니다.

## 기능

- **수집**: 보이는 화면 캡처(PNG), URL, 페이지 제목, 수집 시각(시간대 포함 ISO 8601, 예: `2026-12-12T14:03:27+09:00`), 원문 HTML
- **해시**: 캡처 PNG와 원문 HTML 각각의 SHA-256. 저장하는 바이트와 똑같은 바이트로 계산합니다
- **증거 묶음**: 다운로드 폴더 아래 `evidence/<수집시각>_<짧은 해시>/`에 `capture.png`, `page.html`, `meta.json`을 저장합니다
- **실패 표시**: 항목마다 성공(✓)/실패(✗)와 이유를 보여 줍니다. 일부가 실패해도 얻은 자료는 저장하고, 빠진 것은 `meta.json`의 `errors`에 남깁니다
- **채증할 수 없는 페이지**: `chrome://` 같은 페이지에서는 버튼이 꺼지고 이유가 표시됩니다

### 저장 결과 예시

```
Downloads/
└── evidence/
    └── 2026-12-12T14-03-27+09-00_1a2b3c4d/
        ├── capture.png
        ├── page.html
        └── meta.json
```

```json
{
  "schema_version": 1,
  "url": "http://localhost:8000/post-1.html",
  "title": "유리등대의 마지막겨울 1~12화 [고화질] - 모의 자료실",
  "collected_at": "2026-12-12T14:03:27+09:00",
  "capture_method": "visible area only",
  "extension_version": "0.1.0",
  "files": {
    "capture.png": { "sha256": "…64자리…", "size": 182340 },
    "page.html": { "sha256": "…64자리…", "size": 4120 }
  },
  "errors": []
}
```

## 설치

1. 이 저장소를 내려받습니다.
2. Chrome에서 `chrome://extensions`를 열고 오른쪽 위 **개발자 모드**를 켭니다.
3. **압축해제된 확장 프로그램을 로드합니다**를 누르고 `extension/` 폴더를 고릅니다.

빌드 과정은 없습니다. 순수 JavaScript(ES 모듈)입니다.

## 사용

1. 모의 페이지를 띄웁니다. 실제 사이트가 아니라 가상 작품으로 만든 테스트용 페이지입니다.
   ```bash
   python -m http.server 8000 -d mock-pages
   ```
2. `http://localhost:8000/`에서 게시물을 하나 엽니다.
3. 툴바의 확장 아이콘을 누르고 **채증** 버튼을 누릅니다.
4. 다운로드 폴더의 `evidence/` 아래에 폴더가 생겼는지 확인합니다.

## 권한

| 권한 | 쓰는 곳 |
|---|---|
| `activeTab` | 아이콘을 누른 탭 하나에만 잠깐 접근 (화면 캡처, 원문 읽기, URL·제목) |
| `scripting` | 그 탭에서 원문 HTML·제목·URL을 읽는 함수 실행 |
| `downloads` | 증거 묶음 파일 저장 |

모든 사이트에 접근하는 권한(`<all_urls>`, `host_permissions`)은 쓰지 않습니다. CI가 권한이 이 세 개인지 매번 검사합니다. 이유는 [DECISIONS.md의 D1](DECISIONS.md)에 있습니다.

## 개발

```bash
node --test "tests/js/*.test.mjs"                       # JS 테스트 (Node 24, 의존성 없음)
node tools/check_manifest.mjs extension/manifest.json   # manifest·권한 검사
pip install -r requirements-dev.txt && pytest           # Python 테스트 (Phase 3부터)
```

- 채증 흐름(`extension/lib/capture.js`)은 chrome API를 인자로 받아서, Node에서 가짜 API로 성공·실패 경우를 모두 테스트합니다.
- 작업 방식과 규칙은 [CLAUDE.md](CLAUDE.md)에 있습니다. GitHub에서 Phase는 마일스톤, 태스크는 이슈로 관리하고, PR마다 CI(Python·확장 검사)를 통과해야 합니다.

## 한계

- 화면은 **보이는 영역만** 캡처합니다. 스크롤해야 보이는 부분은 원문 HTML로 보완합니다.
- 원문 HTML은 수집 순간의 DOM(`outerHTML`)입니다. 스크립트가 그린 내용은 들어가고, 처음 받은 소스와는 다를 수 있습니다.
- 모의 페이지에서만 테스트했습니다.
