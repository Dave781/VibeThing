#!/bin/sh
cd "$(dirname "$0")" && mkdir -p bin && clang -fobjc-arc -O2 -Wall -Wno-deprecated-declarations -framework Cocoa -framework CoreAudio \
  -framework AudioToolbox -framework IOKit -framework CoreMediaIO -framework ApplicationServices -framework EventKit native/helper.m -o bin/helper && echo "Built bin/helper"
