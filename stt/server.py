"""Speech-to-text sidecar.

Reads raw 16-bit little-endian mono PCM at 16 kHz on stdin, writes one JSON
object per line on stdout. Nothing else: no network, no files, no audio output.
Raw audio is never written to disk — it lives in a bounded in-memory buffer and
is dropped once transcribed.

Protocol out:
  {"type":"ready",   "model": "base", "device": "cpu"}
  {"type":"final",   "text": "...", "t0": 12.4, "t1": 15.1}
  {"type":"speech",  "active": true|false}
  {"type":"level",   "rms": 0.021, "noise": 0.004, "open": 0.016}
  {"type":"error",   "code": "load"|"transcribe", "message": "..."}
"""

import json
import os
import sys
import time
import numpy as np

SR = 16000
FRAME = 320                     # 20 ms at 16 kHz
SILENCE_HANG = 0.45             # seconds of quiet that ends an utterance
MIN_UTTERANCE = 0.4             # shorter than this is a cough, not a sentence
MAX_UTTERANCE = 15.0            # force a flush so a monologue still streams
# Only skips effectively-digital silence, to save CPU. Deliberately far below
# speech level: the confidence gate below was measured to stop hallucinations on
# its own, so this must never be the thing that drops a quiet speaker.
MIN_SPEECH_RMS = 0.002
NO_SPEECH_MAX = 0.6             # model's own "there was no speech here" signal
LOGPROB_MIN = -1.0              # very low confidence means it was guessing
PREROLL = 0.25                  # keep audio from just before speech started

# Noise is estimated as a low percentile of the last few seconds, and it keeps
# updating whether or not someone is speaking.
#
# The previous version froze the estimate during speech and used one threshold
# for both opening and closing. With autoGainControl on the microphone that
# latched permanently: AGC lifts the noise floor during quiet passages, the
# level never fell back under the threshold, so the detector believed someone
# was talking forever and never cut a sentence. Pausing for two seconds did
# nothing. A rolling percentile cannot latch, because real speech has gaps and
# the gaps are what the percentile measures.
NOISE_WINDOW = 300              # frames, 6 s at 20 ms
NOISE_PERCENTILE = 25
# Measured against a noise floor of 0.0098 with speech at 0.030 — only 3x,
# which is what a laptop mic with automatic gain actually delivers. At 4x the
# detector refused to open on ordinary speech. Missing what the user says is
# far worse than opening on a noise burst, which the confidence gate and the
# minimum-utterance rule discard downstream anyway.
OPEN_RATIO = 2.5                # start of speech, deliberately higher...
CLOSE_RATIO = 1.5               # ...than the end, so one borderline frame
ABS_FLOOR = 0.0015              #    cannot chatter the detector on and off


# Whisper was trained on a lot of YouTube, and on silence it reproduces the
# outros verbatim with high confidence. These are not transcription errors that
# better audio would fix — they are memorised text, and they must never reach
# the transcript.
HALLUCINATIONS = (
    "subscribe", "ghiền mì gõ", "ghiền mình", "đăng ký kênh", "cảm ơn các bạn đã xem",
    "hẹn gặp lại các bạn", "thank you for watching", "thanks for watching",
    "please subscribe", "like and subscribe", "hãy subscribe",
)


def is_hallucination(text):
    low = text.lower().strip(" .!?,")
    if not low:
        return True
    if any(h in low for h in HALLUCINATIONS):
        return True
    # "Dạ dạ dạ dạ" — the other classic failure, one token repeated to fill time.
    words = low.split()
    return len(words) >= 4 and len(set(words)) <= 2


def emit(obj):
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def main():
    model_size = os.environ.get("STT_MODEL", "base")
    language = os.environ.get("STT_LANGUAGE", "") or None

    try:
        from faster_whisper import WhisperModel
        model = WhisperModel(
            model_size, device="cpu", compute_type="int8",
            cpu_threads=max(1, (os.cpu_count() or 2)),
        )
    except Exception as e:                                  # noqa: BLE001
        emit({"type": "error", "code": "load", "message": f"{model_size}: {e}"})
        return 1

    emit({"type": "ready", "model": model_size, "device": "cpu"})

    stdin = sys.stdin.buffer
    buf = np.zeros(0, dtype=np.float32)      # audio for the current utterance
    pre = np.zeros(0, dtype=np.float32)      # rolling pre-roll while idle
    speaking = False
    quiet_for = 0.0
    clock = 0.0                              # seconds of audio consumed
    utt_start = 0.0
    recent: list[float] = []                 # rolling RMS, for the noise estimate
    last_level = 0.0

    while True:
        raw = stdin.read(FRAME * 2)
        if not raw:
            break
        if len(raw) < FRAME * 2:
            raw += b"\x00" * (FRAME * 2 - len(raw))

        frame = np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768.0
        clock += FRAME / SR
        rms = float(np.sqrt(np.mean(frame * frame)) + 1e-9)

        recent.append(rms)
        if len(recent) > NOISE_WINDOW:
            del recent[0]
        noise = float(np.percentile(recent, NOISE_PERCENTILE)) if len(recent) >= 25 else rms

        open_at = max(noise * OPEN_RATIO, ABS_FLOOR)
        close_at = max(noise * CLOSE_RATIO, ABS_FLOOR * 0.6)
        threshold = close_at if speaking else open_at

        # Levels out twice a second so the UI can show what the detector sees.
        # Numbers only — never audio, never text.
        if clock - last_level >= 0.5:
            last_level = clock
            emit({"type": "level", "rms": round(rms, 5),
                  "noise": round(noise, 5), "open": round(open_at, 5)})

        if rms > threshold:
            if not speaking:
                speaking = True
                utt_start = max(0.0, clock - len(pre) / SR)
                buf = pre.copy()
                pre = np.zeros(0, dtype=np.float32)
                emit({"type": "speech", "active": True})
            quiet_for = 0.0
            buf = np.concatenate((buf, frame))
        elif speaking:
            quiet_for += FRAME / SR
            buf = np.concatenate((buf, frame))
        else:
            pre = np.concatenate((pre, frame))[-int(PREROLL * SR):]

        too_long = speaking and len(buf) / SR >= MAX_UTTERANCE
        ended = speaking and quiet_for >= SILENCE_HANG

        if ended or too_long:
            audio, t0, t1 = buf, utt_start, clock
            speaking = False
            quiet_for = 0.0
            buf = np.zeros(0, dtype=np.float32)
            if ended:
                emit({"type": "speech", "active": False})
            else:
                # Mid-sentence flush: keep going without losing the thread.
                speaking, utt_start = True, clock

            loud_enough = float(np.sqrt(np.mean(audio * audio))) >= MIN_SPEECH_RMS
            if len(audio) / SR >= MIN_UTTERANCE and loud_enough:
                try:
                    segs, _ = model.transcribe(
                        audio, language=language, beam_size=1,
                        condition_on_previous_text=False,
                        # Timestamp tokens cost generation time and nothing
                        # downstream reads them: segment bounds come from the
                        # VAD above, not from Whisper.
                        without_timestamps=True,
                    )
                    # Keep only segments the model itself is confident contained
                    # speech. This is the real defence against hallucination:
                    # the blocklist below only catches the ones we have seen.
                    kept = [
                        sg.text.strip() for sg in segs
                        if getattr(sg, "no_speech_prob", 0.0) <= NO_SPEECH_MAX
                        and getattr(sg, "avg_logprob", 0.0) >= LOGPROB_MIN
                    ]
                    text = " ".join(t for t in kept if t).strip()
                    if text and not is_hallucination(text):
                        emit({"type": "final", "text": text, "t0": round(t0, 2), "t1": round(t1, 2)})
                except Exception as e:                      # noqa: BLE001
                    emit({"type": "error", "code": "transcribe", "message": str(e)})

    return 0


if __name__ == "__main__":
    sys.exit(main())
