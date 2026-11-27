# Clue by Clue

[![CI](https://github.com/SaehwanPark/clue-by-clue/actions/workflows/ci.yml/badge.svg)](https://github.com/SaehwanPark/clue-by-clue/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/SaehwanPark/clue-by-clue)](https://github.com/SaehwanPark/clue-by-clue/releases/latest)
[![MIT License](https://img.shields.io/github/license/SaehwanPark/clue-by-clue)](LICENSE)
[![Offline HTML](https://img.shields.io/badge/runtime-offline%20HTML-2ea44f)](README.md#start-playing)

[English README](README.md)

인터넷이나 서버 없이 실행하는 단일 HTML 지뢰찾기입니다. 자동 시작, 공개 숫자를 이용하는 힌트, 명백한 지뢰 오클릭 방지, 로컬 최고 기록을 제공합니다.

![Clue by Clue 게임 화면](docs/screenshots/gameplay.png)

## 실행

1. [최신 릴리스](https://github.com/SaehwanPark/clue-by-clue/releases/latest)에서 `minesweeper.html`을 내려받습니다.
2. 파일을 최신 브라우저에서 열면 됩니다. 설치나 계정은 필요하지 않습니다.

처음 실행하면 영어 화면이 나옵니다. 언어 메뉴에서 한국어를 선택할 수 있습니다. 언어와 게임 설정은 브라우저의 로컬 파일 저장이 허용되면 저장됩니다.

## 주요 기능

- **자동 시작:** 공개 숫자에서 유용한 정보가 생길 때까지 안전 칸을 자동으로 엽니다. 추측 없는 판을 보장하지는 않습니다.
- **두 종류의 힌트:** 추론 힌트는 공개 정보를 사용하고, 구제 힌트는 완전한 분석에서 안전한 추론을 찾지 못한 경우에만 제공합니다.
- **오클릭 방지:** 공개 숫자가 지뢰라고 증명하는 칸의 첫 클릭을 막습니다. 같은 칸을 다시 누르면 열 수 있습니다.
- **로컬 기록:** 시간·3BV·효율·힌트 사용을 현재 브라우저에 저장합니다. 온라인 순위표는 없습니다.

## 조작

| 동작 | 조작 |
|---|---|
| 칸 열기 또는 주변 공개 | 마우스 왼쪽 클릭, Enter, Space |
| 깃발 놓기·해제 | 마우스 오른쪽 클릭 또는 F |
| 초점 이동 | 방향키 |
| 터치 깃발 | `깃발 모드`를 켠 뒤 칸 누르기 |
| 일시정지 | `일시정지` 버튼을 누릅니다. 계속하기 전까지 보드가 가려집니다. |

[지뢰찾기 규칙](docs/rules.ko.md) · [English rules](docs/rules.md)

## 개발

```sh
npm ci
npm run typecheck && npm test
npm run build
npm run test:browser
```

빌드 결과는 `dist/minesweeper.html`입니다. 자세한 내용은 [검증 기록](docs/VERIFICATION.md)과 [구현 명세](docs/minesweeper-implementation-spec.md)를 참고하세요.
