# Video Editor — 스트림 편집 & 다운로드

Next.js 14 + FastAPI + FFmpeg + yt-dlp + Bento4 기반 풀스택 비디오 편집·다운로드 웹 서비스입니다. UI는 첨부 가이드의 **다크 네온(#00FF66)** 레이아웃을 따릅니다.

## 구조

```
downloder/
├── frontend/     # Next.js App Router, Tailwind, Fabric.js
└── backend/      # FastAPI, yt-dlp, FFmpeg, Bento4
```

## 요구 사항

- Node.js 18+
- Python 3.10+
- `ffmpeg`, **최신 `yt-dlp` 바이너리** (시스템 Python 3.8용 pip yt-dlp는 구버전·deprecated 경고 — 아래 참고)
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

3. **치지직 클립** (`/clips/...`) — yt-dlp 미지원 URL은 백엔드가 CHZZK API로 m3u8을 직접 조회합니다.  
4. **유튜브 Shorts** — `shorts/` URL을 `watch?v=`로 바꾸고, HLS manifest URL을 formats에서 추출합니다.  
5. **SSL 오류**(WSL 등) — yt-dlp에 기본 `--no-check-certificates` 적용 (`YT_DLP_NO_CHECK_CERT=0`으로 끔).

6. **SOOP 캐치 URL**  
   브라우저: `https://vod.sooplive.com/player/214829355/catch`  
   yt-dlp는 `/catch` 경로를 모릅니다. 백엔드가 자동으로  
   `https://vod.sooplive.com/player/214829355` 로 바꿔 요청합니다.  
   (`catchstory` 전용 링크는 `/catchstory` 그대로여야 함)

## 백엔드 실행

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
export FRONTEND_ORIGIN=http://localhost:3000
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

## 프론트엔드 실행 (단계별)

**필수:** Node.js **18 이상** (Ubuntu 기본 `nodejs` v10이면 Next.js 14가 동작하지 않음).

### 1) Node 20 설치 (nvm, 권장)

```bash
# nvm이 없다면 (한 번만)
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.2/install.sh | bash
export NVM_DIR="$HOME/.nvm" && . "$NVM_DIR/nvm.sh"

nvm install 20
nvm use 20
node -v   # v20.x 이어야 함
```

새 터미널을 열 때마다 nvm을 쓰려면 `~/.bashrc`에 이미 추가되어 있으므로, 또는 매번:

```bash
export NVM_DIR="$HOME/.nvm" && . "$NVM_DIR/nvm.sh" && nvm use 20
```

### 2) 의존성 설치 (`npm install` 필수)

`node_modules` 없이 `npm run dev`만 하면 `next: Permission denied` / `node_modules missing` 오류가 납니다.

```bash
cd ~/src/downloder/frontend
cp .env.example .env.local   # NEXT_PUBLIC_API_URL=http://localhost:8000
npm install
```

### 3) 개발 서버

```bash
npm run dev
```

브라우저: **http://localhost:3000**

브라우저: **http://localhost:3000** (웹 UI)

> **주의:** `http://localhost:8000`은 **API 전용**입니다. 여기서 `{"detail":"Not Found"}`가 보이면 프론트가 아니라 백엔드 주소만 연 것입니다. UI는 반드시 `:3000`에서 `npm run dev` 후 접속하세요.

## API

| Method | Path | 설명 |
|--------|------|------|
| POST | `/api/extract` | URL → 메타데이터 + 프록시 스트림 ID |
| GET | `/api/stream/{video_id}` | CORS 없이 영상 스트리밍 |
| POST | `/api/export` | 편집 데이터 FFmpeg 합성 |
| GET | `/api/download/{job_id}` | MP4 다운로드 |

## Docker (백엔드)

```bash
cd backend
docker build -t video-editor-api .
docker run --rm -p 8000:8000 -e FRONTEND_ORIGIN=http://localhost:3000 video-editor-api
```

## 사용 흐름

1. 상단 URL 바에 유튜브·트위치·틱톡·치지직·숲/아프리카 VOD URL 입력 → **검색**
2. **편집** → 좌/우 패널 슬라이드 인, Fabric.js 오버레이로 자막·이모지·도형 배치
3. 화면 분할 패널에서 레이아웃 선택 → **레이아웃 적용**
4. **편집 완료** → **다운로드** (FFmpeg 인코딩 + 선택적 Bento4 fragment)

## 참고

- 인코딩은 기본 최대 **120초** 구간(`encoder_ffmpeg.py`의 `max_duration` 조절 가능)
- 프로덕션에서는 in-memory 세션/잡 저장소를 Redis 등으로 교체하세요