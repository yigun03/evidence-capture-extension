# CLAUDE.md: Evidence Capture Extension

버튼 한 번으로 현재 탭의 화면 캡처, URL, 제목, 수집 시각, 원문 HTML을 저장하고 SHA-256 해시를 남기는 Chrome 확장 프로그램. 저장한 자료가 바뀌지 않았는지는 `tools/verify.py`로 확인한다.

## 먼저 읽을 것
1. `docs/requirements.md`: 무엇을 만드는가 (R#, N#). 정답 기준이다
2. `docs/tasks.md`: 지금 무엇을 할 차례인가
3. `DECISIONS.md`: 지금까지 정한 것과 겪은 문제

## 작업 방식
- `docs/tasks.md`에서 체크되지 않은 첫 태스크를 진행한다.
- **Phase 하나가 GitHub 마일스톤 하나, 태스크 하나가 이슈 하나**다. 기준 문서는 `tasks.md`이고, 이슈는 태스크 번호를 가리키기만 한다. 이슈 제목은 `[<태스크 번호>] <요약>`.
- 시작할 때 최신 `main`에서 브랜치 `task/<태스크 번호>-<짧은 이름>`을 만든다 (예: `task/2.3-collect`).
- PR은 태스크 하나에 하나가 기본이다. 따로 떼면 의미가 없을 만큼 붙어 있는 태스크만 한 PR로 묶고, 브랜치 이름은 첫 태스크 번호로 한다.
- 시작 전에 관련 R#·N#을 확인하고, 구현 계획을 짧게 말한 뒤 진행한다.
- 브랜치 안에서도 작게 커밋한다. 커밋 메시지: `타입: 요약` (feat, fix, docs, test, chore, ci)
- 끝나면 테스트를 실행하고, `spec-reviewer` 서브에이전트로 관련 R#을 대조한 뒤 같은 브랜치에서 `tasks.md`를 `[x]`로 체크한다.
- PR을 연다. 제목은 `tasks <번호>: <요약>`, 본문에 관련 R#, 바꾼 내용, spec-reviewer 결과 표, `Closes #<이슈 번호>`를 적고 마일스톤을 단다. **CI가 통과하고 사용자가 확인한 뒤** squash로 머지한다.
- 요구사항에 없는 기능은 만들기 전에 먼저 묻는다. 요구사항 자체를 바꿔야 하면 사용자에게 먼저 묻는다.
- 결정이나 예상 밖의 문제가 생기면 `DECISIONS.md`에 바로 적는다. 실제로 겪은 것만 적는다.

## GitHub
- **`yigun03` 계정만** 쓴다. 이 PC의 기본 git 사용자와 `gh` 활성 계정은 다른 계정이다.
  - 커밋 작성자는 저장소 로컬 설정(`git config user.name` = `yigun03`)으로 고정되어 있다. 커밋·푸시 전에 확인한다.
  - `gh` 명령과 `git push`·`git fetch`는 `export GH_TOKEN=$(gh auth token --user yigun03)` 뒤에 실행한다. 이 값이 없으면 `gh`의 git 인증 도우미가 yigun03 토큰을 찾지 못해 푸시가 실패한다.
  - 원격 주소는 `https://yigun03@github.com/yigun03/evidence-capture-extension.git`이다.
- 커밋 메시지와 PR에 AI 도구 표시(`Co-Authored-By` 등)를 넣지 않는다.
- `main`은 보호 브랜치다. 직접 푸시하지 않고 PR로만 바꾼다.

## 개발 하네스
| 장치 | 하는 일 |
|---|---|
| `.claude/hooks/run_pytest.py` | `.py` 파일을 고치면 pytest를 자동 실행하고, 실패하면 결과를 돌려준다 |
| `.claude/agents/spec-reviewer.md` | 코드를 고치지 않고 구현·테스트를 `requirements.md`와 대조해 R#별 충족/부분/미충족 표를 낸다 |
| `.github/workflows/ci.yml` | PR과 `main` 푸시마다 두 job을 돌린다. `test`: `ruff check`, `ruff format --check`, `pytest`를 Python 3.11·3.14에서. `extension`: `tools/check_manifest.mjs`(MV3, 권한 3개 = N1), JS 문법 검사, `node --test`를 Node 24에서 |

- 훅이 실패를 알리면 다음 작업으로 넘어가지 말고 먼저 고친다. 테스트를 약화하거나 지워서 통과시키지 않는다.
- spec-reviewer가 `미충족`을 낸 R#이 있으면 그 태스크를 완료로 체크하지 않는다.

## 명령어
```bash
pip install -r requirements-dev.txt          # 개발 도구 (pytest, ruff)
pytest                                       # Python 테스트
node --test "tests/js/*.test.mjs"             # JS 테스트 (Node 내장, 의존성 없음)
node tools/check_manifest.mjs extension/manifest.json  # manifest·권한 검사
ruff check . && ruff format .                # 린트
python -m http.server 8000 -d mock-pages     # 모의 페이지 띄우기
python tools/verify.py <증거 폴더>            # 해시 검증
```
확장 로드: `chrome://extensions` → 개발자 모드 → 압축해제된 확장 프로그램 로드 → `extension/`

## 코드 규칙
- 확장은 Manifest V3, 빌드 도구 없는 순수 JavaScript.
- 권한은 `activeTab`, `scripting`, `downloads`만. 새 권한이 필요하면 이유를 먼저 설명하고 묻는다.
- API 키나 비밀값을 확장 코드에 넣지 않는다.
- 해시는 저장하는 바이트와 같은 바이트로 계산한다.
- 실패를 숨기지 않는다. 실패한 항목은 사용자에게 표시한다.
- Python은 표준 라이브러리만 쓴다 (Phase 4 백엔드 제외). 함수에 타입 힌트를 단다.

## 테스트 원칙
- Python 테스트에는 검증하는 요구사항을 `@pytest.mark.req("R5")`처럼 표시한다. JS 테스트는 테스트 이름을 요구사항 ID로 시작한다 (`test("R6 ...")`). 요구사항 ID가 없는 검사는 태스크 번호로 시작한다 (`test("2.7 ...")`). spec-reviewer가 이 표시를 쓴다.
- 확장 코드에서 chrome API를 쓰는 부분은 `popup.js`에만 두고, 흐름(`lib/capture.js`)은 `api` 인자로 받아 Node에서 가짜 API로 테스트한다.
- 확장 기능을 바꾸면 `mock-pages`에서 직접 눌러 보고 결과 폴더를 `tools/verify.py`로 확인한다.

## 절대 하지 말 것
- 실제 사이트에서 테스트하지 않는다. 모의 페이지에서만 테스트한다.
- 공개 저장소다. 지원한 회사 이름, 공고 내용, 실제 작품명·사이트명·로고를 넣지 않는다.
- `.env`, `evidence/`(수집 결과물)를 커밋하지 않는다.
