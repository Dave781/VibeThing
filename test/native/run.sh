#!/bin/sh
set -eu
cd "$(dirname "$0")/../.." && mkdir -p bin
for t in labels meetings; do
  clang -fobjc-arc -Wall -Wno-deprecated-declarations -Wno-unused-function -framework Cocoa -framework CoreAudio -framework AudioToolbox -framework IOKit -framework CoreMediaIO -framework ApplicationServices -framework EventKit test/native/$t.m -o bin/$t
  bin/$t
done
