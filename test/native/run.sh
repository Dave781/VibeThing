#!/bin/sh
set -eu
cd "$(dirname "$0")/../.." && mkdir -p bin
clang -fobjc-arc -Wall -Wno-deprecated-declarations -Wno-unused-function -framework Cocoa -framework CoreAudio -framework AudioToolbox -framework IOKit -framework CoreMediaIO -framework ApplicationServices test/native/labels.m -o bin/labels
bin/labels
