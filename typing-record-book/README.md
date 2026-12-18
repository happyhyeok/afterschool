# 타자연습 기록장

한컴타자 연습 후 학생이 직접 기록을 남기는 GitHub Pages + Google Sheets 연동형 기록장입니다.

## 구조

- `index.html`, `styles.css`, `app.js`: 학생 입력 웹페이지
- `config.js`: Apps Script 배포 주소 설정
- `apps-script/Code.gs`: Google Sheets에 기록을 저장하는 Apps Script
- `.github/workflows/pages.yml`: GitHub Pages 자동 배포

## 학생 화면

학생은 연도, 학교, 학년, 이름을 선택한 뒤 한 페이지에서 전체 기록을 입력합니다.
학교별 링크는 `index.html?school=학교명&year=2026` 형식으로 만들 수 있으며, 이 링크에서는 학생이 학년과 이름만 선택합니다.
배포 후 `school-links.html`을 열면 학교별 링크를 복사할 수 있습니다.

- 자리연습 8단계(기본자리, 왼손윗자리, 왼손아랫자리, 가운데자리, 오른손윗자리, 오른손아래자리, 전체자리, 숫자자리): 각 3회
- 낱말연습, 단문연습, 장문연습: 각 10회
- 문학작품 따라쓰기: 10회 (`literature.html`에서 다 치면 자동 기록, 작품명·타수도 함께 저장)
- 입력값: 날짜/시간, 정확도 %, 소요시간 `mm:ss`

## Google Sheets 준비

1. Google Sheets를 하나 만듭니다.
2. `apps-script/Code.gs`를 Apps Script에 붙여넣고 웹 앱으로 배포합니다.
3. 배포 URL 뒤에 `?action=setup`을 붙여 한 번 실행합니다.
4. `Students` 탭에 학생을 입력합니다.

`Students` 탭의 기본 열:

| year | school | grade | studentId | number | name | active | createdAt |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026 | 예시초 | 3 |  | 1 | 김민준 | TRUE |  |

`studentId`는 비워두어도 첫 조회 때 자동 생성됩니다.

## GitHub Pages 배포

1. 이 폴더를 GitHub 저장소로 올립니다.
2. `config.js`의 `APPS_SCRIPT_URL`에 Apps Script 웹 앱 URL을 넣습니다.
3. GitHub 저장소의 Pages 설정에서 GitHub Actions 배포를 선택합니다.
4. `main` 브랜치에 push하면 자동 배포됩니다.

## 문학작품 따라쓰기

`literature.html`은 학생이 작품을 한 줄씩 따라 치는 페이지입니다. 다 치면 정확도·소요시간·타수·작품명이 기록장의 비어 있는 `문학작품 따라쓰기` 회차에 자동으로 저장됩니다.

작품 글은 저장소에 두지 않고 Google Sheets에만 둡니다. 학교마다 코드가 들어간 따라쓰기 링크가 있어야 글을 받을 수 있습니다.

- `Works` 탭: `workId`(영문 아이디), `title`, `author`, `grades`(비우면 모든 학년, 예: `1,2`), `active`, `text`(줄바꿈으로 문단 구분)
- `LiteratureAccess` 탭: `year`, `school`, `code`, `active`, `link` — `setup`을 실행하면 학생 명단에 있는 학교마다 코드와 링크가 자동으로 만들어집니다. 선생님은 `link` 칸의 주소를 학생에게 나눠 주기만 하면 됩니다. 링크가 새어 나가면 그 줄의 `code`를 지우고 `setup`을 다시 실행해 새 링크를 만듭니다.

`setup`을 처음 실행하면 `Works` 탭에 저작권 걱정 없는 옛이야기 예시 3편이 들어갑니다.
저작권이 남아 있는 작품은 수업 목적(저작권법 제25조)으로 학교 수업 학생에게만 쓰고, 따라쓰기 링크는 공개된 곳에 올리지 마세요. 공개된 `school-links.html`에는 코드 없는 링크만 나옵니다.
