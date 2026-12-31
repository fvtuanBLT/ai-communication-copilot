"""Feeds a spoken 16 kHz mono WAV to the recogniser and checks the words come out.

Usage: python scripts/stt_smoke.py speech.wav word [word ...]
"""
import json
import os
import subprocess
import sys
import wave

path, words = sys.argv[1], [w.lower() for w in sys.argv[2:]]
with wave.open(path) as w:
    assert (w.getframerate(), w.getnchannels(), w.getsampwidth()) == (16000, 1, 2), "need 16 kHz mono 16-bit"
    pcm = w.readframes(w.getnframes())

# A second of quiet on both sides: the detector needs a noise floor before the
# speech and a pause after it to close the sentence.
quiet = b"\x00\x00" * 16000
server = os.path.join(os.path.dirname(__file__), "..", "stt", "server.py")
out = subprocess.run(
    [sys.executable, "-u", server], input=quiet + pcm + quiet, capture_output=True, timeout=600,
    env={**os.environ, "STT_MODEL": os.environ.get("STT_MODEL", "tiny"), "STT_LANGUAGE": "en",
         "PYTHONIOENCODING": "utf-8"},
)
events = [json.loads(line) for line in out.stdout.decode("utf-8").splitlines() if line.startswith("{")]
errors = [e for e in events if e["type"] == "error"]
text = " ".join(e["text"] for e in events if e["type"] == "final")
print("heard:", text)
assert not errors, errors
missing = [w for w in words if w not in text.lower()]
assert not missing, f"not recognised: {missing}"
