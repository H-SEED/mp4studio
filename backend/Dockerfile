FROM python:3.11-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    curl \
    && rm -rf /var/lib/apt/lists/* \
    && curl -L https://github.com/axiomatic-systems/Bento4/releases/download/v1.6.0-641/Bento4.Sdk-1-6-0-641.x86_64-unknown-linux.zip -o /tmp/bento4.zip \
    && apt-get install -y --no-install-recommends unzip \
    && unzip -q /tmp/bento4.zip -d /opt/bento4 \
    && ln -sf /opt/bento4/bin/mp4fragment /usr/local/bin/mp4fragment \
    && rm /tmp/bento4.zip

RUN pip install --no-cache-dir yt-dlp

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app

ENV FRONTEND_ORIGIN=http://localhost:3000
EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]