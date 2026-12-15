# 강사 웹 콘솔 (D-040)

교수가 브라우저로 여는 강사 콘솔. 설치 없음, 빌드 없음(HTML·CSS·JS 그대로). 화면 구성은 Unity 강사 콘솔(`Docs/화면규칙_v1.md` 6장)을 따르고,
데이터는 Supabase 하나를 학생 실행 파일과 같이 본다(`Docs/클라우드_연결규격.md`).

## 파일

| 파일 | 내용 |
|---|---|
| `index.html` · `style.css` | 화면 (로그인, 머리줄, 단원 진행, 학생 카드, 상세, 평가 점수, 기록 내보내기) |
| `app.js` | 화면 동작, 5초마다 새로 고침, CSV |
| `data.js` | Supabase 읽기·쓰기 (`@supabase/supabase-js@2`, CDN) |
| `rules.js` | 점수·막힘 규칙 = Unity `ScoreRules`·`ConsoleRules` 이식 |
| `console-data.json` | **Unity가 만든 파일** — 단원·단계 이름, 기준 영상 시각, 배점·감점 숫자와 이름. 손으로 고치지 않는다 |
| `config.js` | Supabase 주소와 **공개 키(publishable)만**. secret / service_role 키는 절대 넣지 않는다 |
| `tests/rules.test.mjs` | 점수 이식 검사: `node web/console/tests/rules.test.mjs` |

배점·감점·단원이 바뀌면 Unity `ScoreRules`(또는 단원)를 고치고 메뉴 **Semiconductor > Units > Export web console data**
(배치: `run_batch.sh Semiconductor.Units.Editor.BatchRunner.Run webdata -method Semiconductor.Units.Editor.WebConsoleExport.Run -result Temp/WebConsoleExport.txt`)로
`console-data.json`을 다시 만든 뒤 위 검사를 돌린다.

## 열어 보기 (이 PC)

파일을 더블클릭하면 동작하지 않는다(브라우저가 모듈·JSON 읽기를 막음). 이 폴더를 웹 서버로 연다:

```powershell
python -m http.server 8731 --bind 127.0.0.1 --directory web/console
```

그다음 브라우저에서 `http://127.0.0.1:8731/`.

## 강사 계정

- Supabase 대시보드 Authentication → Add user(이메일·비밀번호) → SQL로 강사 지정과 반 배정(규격 13장).
- 강사가 아닌 계정(학생)은 로그인해도 "강사 계정이 아닙니다"로 돌려보낸다. 권한은 서버 규칙(RLS)이 정하므로 맡은 반만 보이고 바뀐다.

## 아직

- 올릴 곳(인터넷 주소) 미정 — 정적 파일이라 GitHub Pages·Netlify 등 아무 곳이나 된다. 올리기 전에 사용자 확인.
- 반 만들기 화면 없음(대시보드 SQL).
