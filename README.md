# 고인돌 (Prehistorik) — 브라우저 실행판

Titus의 DOS 게임 「Prehistorik」(1991, 국내명 고인돌)을 브라우저에서 실행하는 정적 웹 페이지입니다.
DOSBox를 WebAssembly로 옮긴 **js-dos v7**(emulators 0.73)을 쓰고, 필요한 파일이 모두 저장소 안에 들어 있어서 **GitHub Pages만으로** 동작합니다.

- 📱 폰·태블릿 지원: 화면에 방향키, 점프(▲), 공격(Space), Enter, Esc, P(일시정지) 버튼이 있습니다. 여러 버튼을 동시에 누를 수 있습니다.
- 🟩 P31 스타일: 주변 인터페이스를 녹색 형광체 CRT 모니터 느낌으로 꾸몄습니다 (`css/p31.css`). 이 파일의 `<link>`를 빼면 기본 디자인으로 돌아갑니다.
- 🚀 `HISTORIK.EXE`를 바로 실행합니다. 함께 들어 있는 설정 파일(`GRAWAGA.CFG`) 덕분에 그래픽·사운드 선택 화면 없이 시작합니다. 암호 확인은 없습니다.
- 💾 실시간 저장: 15초마다, 그리고 앱 전환·탭 닫기 때 DOS 파일 변경분을 브라우저(IndexedDB)에 저장하고, 다음에 열면 자동으로 불러옵니다.
- ⬇⬆ 세이브 백업: ☰ 메뉴에서 내보내기/가져오기로 다른 기기에 옮길 수 있습니다.

## 폴더 구조

```
.
├── index.html               # 플레이어 페이지
├── manifest.webmanifest     # '홈 화면에 추가' 시 전체 화면 앱처럼 실행
├── .nojekyll                # GitHub Pages가 파일을 가공하지 않도록
├── css/style.css            # 레이아웃 (가로/세로/PC 반응형)
├── css/p31.css              # P31 녹색 CRT 스타일 (덮어쓰기)
├── js/
│   ├── app.js               # 부팅, 화면 버튼, 저장/불러오기
│   └── storage.js           # IndexedDB 세이브 저장소
├── game/
│   └── game.jsdos           # 게임 번들 (zip: 게임 파일 + .jsdos/dosbox.conf)
├── vendor/
│   ├── emulators/           # js-dos 에뮬레이터 코어 (wasm)
│   └── emulators-ui/        # js-dos 화면/사운드/키보드 컴포넌트
├── assets/                  # 아이콘
└── tools/
    ├── build_bundle.py      # GAME 폴더 → game/game.jsdos 다시 만들기
    └── GAME/                # 원본 게임 파일 (번들 재생성용)
```

## GitHub Pages에 올리기

1. GitHub에서 새 저장소를 만듭니다 (예: `goindol`).
2. 이 폴더의 **내용 전체**를 저장소 루트에 올립니다. `.nojekyll`처럼 점으로 시작하는 숨김 파일도 빠지지 않게 올리세요.
   ```bash
   git init && git add . && git commit -m "고인돌 웹판"
   git branch -M main
   git remote add origin https://github.com/<아이디>/goindol.git
   git push -u origin main
   ```
3. 저장소의 **Settings → Pages**에서 *Source*를 `Deploy from a branch`, *Branch*를 `main` / `/(root)`로 정합니다.
4. 1~2분 뒤 `https://<아이디>.github.io/goindol/` 에서 실행됩니다.

> 로컬에서 시험하려면 폴더에서 `python3 -m http.server`를 실행하고 `http://localhost:8000`을 여세요.
> (`index.html`을 더블클릭해서 열면 실행되지 않습니다.)

## 조작 방법

| 동작 | 화면 버튼 | 키보드(PC) |
|---|---|---|
| 첫 화면·오프닝 넘기기 | 공격(Space) / Enter | Space / Enter |
| 메뉴에서 START 선택 | Enter | Enter |
| 이동 | ◀ ▶ | ← → |
| 점프 | 점프 (또는 ▲) | ↑ |
| 숙이기 | ▼ | ↓ |
| 몽둥이 공격 | 공격 | Space |
| 일시정지 | P | P |

- PC(마우스가 있는 넓은 화면)에서는 화면 버튼이 기본으로 숨겨집니다. ☰ 메뉴에서 다시 켤 수 있습니다.
- iPhone/iPad Safari에서는 *공유 → 홈 화면에 추가*로 설치하면 주소창 없이 전체 화면으로 열립니다.

## 저장에 대해

- 자동 저장은 게임이 디스크에 쓰는 파일을 브라우저에 보관합니다. 이 게임은 진행 상황을 디스크에 쓰지 않으므로 창을 닫으면 처음부터 시작하며, 플레이 중 아무 순간의 상태를 그대로 찍어 두는 '상태 저장'은 되지 않습니다 (이 에뮬레이터가 지원하지 않음).
- 저장은 **이 기기의 이 브라우저**에만 남습니다.

## 번들 다시 만들기

```bash
python3 tools/build_bundle.py
```

DOSBox 설정(CPU 속도 `cycles` 등)은 `tools/build_bundle.py` 안의 `DOSBOX_CONF`에 있습니다. 기본값은 `cycles=fixed 12000`입니다. 게임이 끊기거나 너무 빠르면 이 값을 조정한 뒤 다시 만드세요.

## 라이선스 / 저작권

- `vendor/` 아래의 js-dos(emulators, emulators-ui)와 DOSBox는 GPL-2.0 라이선스입니다 — https://github.com/caiiiycuk/js-dos
- 게임 「Prehistorik」의 저작권은 Titus(현 권리자)에게 있습니다. GitHub Pages는 기본적으로 **공개 사이트**라서 올린 게임 파일을 누구나 내려받을 수 있습니다. 공개 범위는 직접 판단해서 정하세요.
