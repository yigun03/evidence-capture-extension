# 작업 목록

> 규칙: 위에서부터 순서대로 진행한다. Phase 하나가 GitHub 마일스톤, 태스크 하나가 이슈다 (이슈 제목 `[1.1] ...`).
> 괄호 안 `R#`, `N#`은 `docs/requirements.md`의 항목이다.
> **필수는 Phase 0~3**이다. Phase 4·5는 필수를 다 끝내고 시간이 남을 때만 한다.

## Phase 0. 저장소와 하네스
- [x] 0.1 저장소 생성, 폴더 구조 만들기
- [x] 0.2 `docs/requirements.md` 작성
- [x] 0.3 `CLAUDE.md` 작성
- [x] 0.4 `DECISIONS.md` 빈 양식
- [x] 0.5 GitHub 하네스: CI(`ruff`, `pytest`), 보호 브랜치, `.claude/hooks/run_pytest.py`(`.py` 수정 시 pytest 자동 실행), `.claude/agents/spec-reviewer.md`

## Phase 1. 모의 페이지 (N3)
- [x] 1.1 가상 작품 게시물 페이지 2~3개와 목록 페이지: 변형 제목(원제의 띄어쓰기·특수문자를 바꾼 것), 업로더, 장르, 포인트, 본문 일부. 원제는 게시물에 쓰지 않고 가상 작품 목록 `mock-pages/works.json`에 둔다
- [x] 1.2 실제 작품명, 실제 사이트 이름, 실제 로고를 쓰지 않는다
- 완료 기준: `python -m http.server`로 열어서 보인다

## Phase 2. 확장 MVP (R1~R4, R6, R7, N1, N2, N4)
- [x] 2.1 `manifest.json` (MV3, 권한 3개, 팝업 지정) (N1). 완료 기준: `chrome://extensions`에서 오류 없이 로드된다 (`popup.html`은 2.2에서 만들므로 아이콘을 눌렀을 때의 동작은 보지 않는다)
- [x] 2.2 팝업 UI: "채증" 버튼, 상태 표시 영역 (R1, R7)
- [x] 2.3 캡처 + URL + 제목 + 시각 + HTML 수집 (R1.1~R1.5)
- [x] 2.4 SHA-256 계산 `lib/hash.js` (R2)
- [x] 2.5 `meta.json` 생성과 파일 3개 다운로드 (R3, R4)
- [x] 2.6 실패 항목 표시 (R6, R7)
- [x] 2.7 CI에 확장 검사 추가: `manifest.json` 형식, JS 문법 검사. 완료 기준: `tools/check_manifest.mjs`가 MV3·name·version·팝업 파일·권한 3개·넓은 접근 키 없음을 검사하고, JS 문법 검사(파일 0개면 실패)와 `node --test`가 CI `extension` job에서 통과한다
- 완료 기준: 모의 페이지에서 버튼을 누르면 폴더 하나에 파일 3개가 생기고, 팝업에 성공 메시지가 뜬다 (모든 항목이 성공하는 정상 경로 기준. 실패 경로는 R6·R7 테스트로 확인)

## Phase 3. 검증 스크립트와 README (R5)
- [ ] 3.1 `tools/verify.py <폴더>`: 해시 재계산 → 일치/불일치 출력, 불일치면 종료 코드 1 (R5)
- [ ] 3.2 `tests/test_verify.py`: 정상 폴더는 통과, `page.html`을 한 글자 바꾸면 불일치로 잡히는지 확인. CI의 "테스트 없음 허용" 줄을 지운다
- [ ] 3.3 README: 소개, 이유, 기능, 설치, 사용, 설계 결정 요약, 한계
- [ ] 3.4 시연 GIF 또는 스크린샷 1~2장
- 완료 기준: `pytest` 통과, README만 보고 설치·실행할 수 있다

## Phase 4. (선택) FastAPI 백엔드
- [ ] 4.1 `backend/`: `POST /evidence`로 meta와 파일 받기
- [ ] 4.2 Pydantic 모델로 meta 검증 (URL 형식, 시각의 시간대, 해시 형식 64자리 16진수)
- [ ] 4.3 서버에서 해시를 다시 계산해 확장이 보낸 값과 대조, 다르면 거부
- [ ] 4.4 확장에 "서버로 전송" 버튼 (`host_permissions`는 `http://localhost:8000/*`만)
- [ ] 4.5 pytest로 API 테스트

## Phase 5. (선택) LLM 정보 추출 + 사용자 확인
- [ ] 5.1 백엔드에서 Gemini(무료 등급)로 원문에서 제목·업로더·장르를 JSON 스키마로 추출. API 키는 백엔드 `.env`에만
- [ ] 5.2 원문 속 지시문은 데이터로만 다루도록 프롬프트 분리
- [ ] 5.3 추출값마다 근거 문장을 받고, 그 문장이 원문에 실제로 있는지 대조
- [ ] 5.4 팝업에서 추출값을 보여 주고 사용자가 고친 뒤 저장. 비어 있는 항목은 "추출 실패"로 표시
- [ ] 5.5 모의 페이지 정답 JSON으로 추출 정확도 측정
