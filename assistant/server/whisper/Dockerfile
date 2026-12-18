# Speech to text on your own server (faster-whisper, CPU). Audio never leaves the server.
FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends tini ffmpeg && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir faster-whisper==1.2.1
WORKDIR /app
COPY server.py .
ENV HF_HOME=/models PYTHONUNBUFFERED=1
USER 1000
EXPOSE 9000
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["python", "server.py"]
