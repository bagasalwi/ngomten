#!/usr/bin/env bash
# Build whisper.cpp and download multilingual ggml models for local transcription
# (auto subtitles / lyrics). Safe to re-run: existing checkouts and models are reused.
#
#   scripts/setup-whisper.sh            # small + base (default)
#   MODELS="base" scripts/setup-whisper.sh
#
# Installs into ~/.local/share/mokusocial/{whisper.cpp,models}, the defaults used by
# packages/transcription. Override with WHISPER_CPP_BIN / WHISPER_MODEL_PATH in .env.
set -euo pipefail

DATA_DIR="${MOKUSOCIAL_DATA_DIR:-$HOME/.local/share/mokusocial}"
SRC="$DATA_DIR/whisper.cpp"
MODELS_DIR="$DATA_DIR/models"
MODELS="${MODELS:-small base}"
REF="${WHISPER_CPP_REF:-master}"

if ! command -v cmake >/dev/null || ! command -v g++ >/dev/null || ! command -v git >/dev/null; then
  echo "Installing build dependencies (cmake, build-essential, git)…"
  sudo -n apt-get install -y cmake build-essential git
fi

mkdir -p "$DATA_DIR" "$MODELS_DIR"
if [ ! -d "$SRC/.git" ]; then
  git clone --depth 1 --branch "$REF" https://github.com/ggml-org/whisper.cpp.git "$SRC"
fi

# Static binary, native CPU features, CLI only. Built under nice so a live server keeps priority.
nice -n 15 cmake -S "$SRC" -B "$SRC/build" -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF \
  -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_SERVER=OFF -DWHISPER_SDL2=OFF -DGGML_NATIVE=ON
nice -n 15 cmake --build "$SRC/build" -j "${JOBS:-2}" --config Release --target whisper-cli

for model in $MODELS; do
  target="$MODELS_DIR/ggml-$model.bin"
  if [ ! -s "$target" ]; then
    echo "Downloading ggml-$model.bin…"
    curl -fL --retry 3 -o "$target.part" "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-$model.bin"
    mv "$target.part" "$target"
  fi
done

echo "whisper-cli: $SRC/build/bin/whisper-cli"
ls -lh "$MODELS_DIR"
