#!/usr/bin/env bash
# Run the Play-enabled test device in this checkout's ignored task directory.
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
local_dir="${CLIENT_EMU_LOCAL:-$root/docs/agents/tasks/2026-11-30-client-emulation/artifacts/local}"
export ANDROID_HOME="$local_dir/sdk" ANDROID_USER_HOME="$local_dir/android-user" ANDROID_AVD_HOME="$local_dir/avds"
if [[ -x "$local_dir/jre/Contents/Home/bin/java" ]]; then export JAVA_HOME="$local_dir/jre/Contents/Home"; fi
device=PrankChest_API35
port=5570
adb="$ANDROID_HOME/platform-tools/adb"

case "${1:-}" in
  create)
    if [[ -e "$ANDROID_AVD_HOME/$device.ini" ]]; then echo "$device already exists"; exit 0; fi
    mkdir -p "$ANDROID_USER_HOME" "$ANDROID_AVD_HOME"
    "$ANDROID_HOME/cmdline-tools/latest/bin/avdmanager" create avd --name "$device" --device pixel_6 \
      --package 'system-images;android-35;google_apis_playstore;arm64-v8a' </dev/null
    ;;
  start)
    # Let the Mac keyboard type into the guest (command-line AVDs are created with hw.keyboard=no).
    sed -i '' 's/^hw.keyboard=no$/hw.keyboard=yes/' "$ANDROID_AVD_HOME/$device.avd/config.ini" 2>/dev/null || true
    "$adb" start-server
    exec "$ANDROID_HOME/emulator/emulator" -avd "$device" -port "$port" \
      -gpu "${CLIENT_EMU_GPU:-software}" -memory 4096 -cores 4 -no-snapshot \
      -no-boot-anim -camera-front none -camera-back none
    ;;
  adb)
    shift
    if ! "$adb" -s "emulator-$port" emu avd name | tr -d '\r' | grep -Fxq "$device"; then
      echo "Expected $device on emulator-$port. Start the task AVD first." >&2
      exit 1
    fi
    exec "$adb" -s "emulator-$port" "$@"
    ;;
  *)
    echo "Usage: $0 {create|start|adb ARGS...}" >&2
    exit 2
    ;;
esac
