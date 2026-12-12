# Video Editor — 스트림 편집 & 다운로드

Next.js 14 + FastAPI + FFmpeg + yt-dlp + Bento4 기반 풀스택 짧은 비디오 편집·다운로드 웹 서비스입니다. UI는 **다크 네온(#00FF66)** 테마의 3단 레이아웃입니다.

![편집 화면 예시 — 유튜브 Shorts URL 검색 후 자막·이모지 오버레이](docs/editor-ui.png)

## 화면 구성

| 영역 | 설명 |
|------|------|
| **상단 URL 바** | 영상 주소 입력(예: `https://www.youtube.com/shorts/...`) 후 **검색** |
| **좌측 패널** · *T 자막 · 이모티콘 · 도형* | **+ 자막 추가**, 기본/강조/말풍선 자막 스타일, 이모티콘·도형 선택 후 **+ 요소 추가**로 플레이어에 배치 |
| **중앙 플레이어** | 미리보기·재생(진행 바, 음량, 전체 화면). 편집 후 좌측 **다운로드**, 우측 **편집 완료** |
| **우측 패널** · *화면 분할* | 분할 레이아웃(1·2·3·4분할·PIP 등), 화면 비율(1:1 / 16:9 / 9:16), 테두리 두께·분할 영역 슬라이더, **레이아웃 적용** |

오버레이(자막·이모지)는 Fabric.js 캔버스로 영상 위에 올리며, 다운로드 시 FFmpeg `filter_complex`로 PNG 오버레이와 합성됩니다.

## 구조

```
mp4studio/
├── frontend/     # Next.js App Router, Tailwind, Fabric.js
├── backend/      # FastAPI, yt-dlp, FFmpeg, Bento4
└── docs/         # 문서용 스크린샷 등
```

## 요구 사항

- Node.js 18+
- Python 3.10+
- `ffmpeg`, **최신 `yt-dlp` 바이너리** (시스템 Python 3.8용 pip yt-dlp는 구버전·deprecated 경고 — 아래 참고)
- **인물 추적:** `opencv-contrib-python-headless` (`pip install -r backend/requirements.txt`에 포함)
- (선택) Bento4 `mp4fragment` — 없으면 FFmpeg 출력만 사용

### yt-dlp (SOOP / 유튜브 등)

1. **Python 3.8 deprecated 경고**  
   시스템 `python3`(3.8)으로 돌아가는 예전 pip `yt-dlp`는 최신 사이트를 못 받는 경우가 많습니다.

2. **권장: standalone 설치** (Python 버전과 무관)

```bash
curl -fsSL -o ~/.local/bin/yt-dlp \
  https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux
chmod +x ~/.local/bin/yt-dlp
yt-dlp --version   # 2026.x 대
export PATH="$HOME/.local/bin:$PATH"
```

3. **치지직 클립** (`/clips/...`) — yt-dlp 미지원 URL은 백엔드가 CHZZK API로 MP4 URL을 직접 조회합니다.  
4. **유튜브 Shorts** — `shorts/` URL을 `watch?v=`로 정규화하고, 스트림 formats에서 재생 URL을 선택합니다.  
5. **SSL 오류**(WSL 등) — yt-dlp에 기본 `--no-check-certificates` 적용 (`YT_DLP_NO_CHECK_CERT=0`으로 끔).

6. **SOOP(숲) 캐치**  
   예: `https://vod.sooplive.com/player/214829355/catch`  
   - yt-dlp는 `/catch` 경로를 모릅니다. 백엔드가 `.../player/{id}` 로 바꿔 메타·스트림을 가져옵니다.  
   - 재생: CDN `spkt` HLS를 `/api/hls` 프록시 + hls.js  
   - **다운로드**: spkt HLS는 ffmpeg 단독 입력이 불안정해 **yt-dlp로 소스 MP4** 확보 후 편집·합성합니다.  
   (`catchstory` 전용 링크는 `/catchstory` 그대로)

## 백엔드 실행

```bash
cd backend
./run-dev.sh
```

또는 수동으로:

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
export FRONTEND_ORIGIN=http://localhost:3000
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

**중요:** `~/.local/bin/uvicorn` 등 **venv 밖 시스템 Python**으로 띄우면 `opencv-python`만 로드되어 인물 추적(CSRT)이 실패할 수 있습니다. 반드시 venv를 활성화하거나 `./run-dev.sh`를 사용하세요. `/health`의 `tracking.tracker`가 `true`인지 확인하면 됩니다.

## 프론트엔드 실행

**필수:** Node.js **18 이상** (Ubuntu 기본 `nodejs` v10이면 Next.js 14가 동작하지 않음).

### 1) Node 20 설치 (nvm, 권장)

```bash
# nvm이 없다면 (한 번만)
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.2/install.sh | bash
export NVM_DIR="$HOME/.nvm" && . "$NVM_DIR/nvm.sh"

nvm install 20
nvm use 20
node -v   # v20.x
```

### 2) 의존성 설치

```bash
cd frontend
cp .env.example .env.local   # NEXT_PUBLIC_API_URL=http://localhost:8000
npm install
```

### 3) 개발 서버

```bash
npm run dev
```

웹 UI: **http://localhost:3000**

> **주의:** `http://localhost:8000`은 **API 전용**입니다. `{"detail":"Not Found"}`만 보이면 백엔드 주소만 연 것이므로, UI는 `:3000`에서 접속하세요.

## API

| Method | Path | 설명 |
|--------|------|------|
| POST | `/api/extract` | URL → 메타데이터 + 재생용 `stream_url` |
| GET | `/api/stream/{video_id}` | progressive MP4 프록시 |
| GET | `/api/hls/{video_id}/index.m3u8` | HLS manifest 프록시(숲 spkt 등) |
| POST | `/api/export` | 편집·분할·오버레이 FFmpeg 합성 |
| GET | `/api/download/{job_id}` | MP4 다운로드 |

## Docker (백엔드)

```bash
cd backend
docker build -t video-editor-api .
docker run --rm -p 8000:8000 -e FRONTEND_ORIGIN=http://localhost:3000 video-editor-api
```

## 사용 흐름 (UI 기준)

1. 상단에 유튜브·치지직·숲(SOOP) 등 **VOD URL** 붙여넣기 → **검색**
2. 플레이어 위 **편집** → 좌측에서 자막·이모티콘·도형 고르고 **+ 요소 추가**, 캔버스에서 위치·크기 조정
3. 우측 **화면 분할**에서 레이아웃·비율·테두리 설정 → **레이아웃 적용**
4. **편집 완료** 후 **다운로드** → 백엔드 인코딩 완료 시 MP4 저장

지원 예시: 유튜브(Shorts 포함), 치지직 클립, 숲 VOD·캐치.

## 참고

- 내보내기 길이는 영상 메타·프로브 기준으로 상한(대략 **600초** 이내)을 둡니다.
- 프로덕션에서는 in-memory 세션·export 잡 저장소를 Redis 등으로 교체하는 것을 권장합니다.