"""Speech to text for desk recordings, on your own server.

POST /transcribe with the audio as the body -> {"language": "ta", "segments": [{"start": 0.0, "text": "..."}]}
The text comes back in English (Whisper's translate task), whatever language was spoken.
Only the assistant reaches it (inbox Docker network); it is not behind Caddy.
"""
import json
import os
import tempfile
import subprocess
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import numpy as np
from faster_whisper import WhisperModel

MODEL = os.environ.get("WHISPER_MODEL", "medium")
_model = None
_lock = threading.Lock()  # one recording at a time: it uses every CPU core


def model():
    global _model
    if _model is None:
        _model = WhisperModel(MODEL, device="cpu", compute_type="int8", cpu_threads=os.cpu_count() or 2, download_root=os.environ.get("MODELS_DIR", "/models"))
    return _model


class Handler(BaseHTTPRequestHandler):
    def _send(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/health":
            return self._send(200, {"ok": True, "model": MODEL, "loaded": _model is not None, "cpus": os.cpu_count()})
        self._send(404, {"error": "not found"})

    def do_POST(self):
        if self.path != "/transcribe":
            return self._send(404, {"error": "not found"})
        n = int(self.headers.get("Content-Length") or 0)
        if n <= 0 or n > 500 * 1024 * 1024:
            return self._send(400, {"error": "bad size"})
        with tempfile.NamedTemporaryFile(suffix=".m4a") as f:
            left = n
            while left > 0:
                chunk = self.rfile.read(min(left, 1 << 20))
                if not chunk:
                    break
                f.write(chunk)
                left -= len(chunk)
            f.flush()
            try:
                # ffmpeg decodes (any format) to 16 kHz mono; faster-whisper's own decoder breaks with newer PyAV
                pcm = subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-i", f.name, "-f", "s16le", "-ac", "1", "-ar", "16000", "-"],
                                     capture_output=True, check=True, timeout=1800).stdout
                audio = np.frombuffer(pcm, np.int16).astype(np.float32) / 32768.0
                with _lock:
                    segs, info = model().transcribe(audio, task="translate", vad_filter=True, beam_size=5)
                    out = [{"start": round(s.start, 1), "text": s.text.strip()} for s in segs if s.text.strip()]
            except Exception as e:  # noqa: BLE001 - report any decode/model error to the caller
                return self._send(500, {"error": str(e)[:300]})
        self._send(200, {"language": info.language, "segments": out})

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    threading.Thread(target=model, daemon=True).start()  # download/load the model at start, not on the first recording
    ThreadingHTTPServer(("0.0.0.0", 9000), Handler).serve_forever()
