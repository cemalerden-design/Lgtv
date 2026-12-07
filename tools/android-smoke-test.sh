#!/usr/bin/env bash
# Android emülatöründe uçtan uca duman testi: uygulamayı kurar, sahte sunucuya hesap ekler,
# canlı TV ve film oynatmayı dener, her adımda ekran görüntüsü alır (test-sonuclari/ klasörü).
set -x
APK="$1"; OUT=test-sonuclari; mkdir -p "$OUT"
shot() { sleep "${2:-3}"; adb exec-out screencap -p > "$OUT/$1.png"; }
key() { for k in "$@"; do adb shell input keyevent "$k"; sleep 0.6; done; }
txt() { adb shell input text "$1"; sleep 0.6; }

adb install -r "$APK"
adb shell settings put system accelerometer_rotation 0
adb logcat -c
adb shell am start -n com.bora.iptvplayer/.MainActivity
shot 01-acilis 12

# Hesap formu: tür (Xtream) → ad → sunucu → kullanıcı → şifre → yedek → Hesabı ekle
key DPAD_DOWN ENTER; txt "Test"; key DPAD_DOWN
key ENTER; txt "10.0.2.2:8000"; key DPAD_DOWN
key ENTER; txt "test"; key DPAD_DOWN
key ENTER; txt "test"; key DPAD_DOWN
shot 02-form 1
key DPAD_DOWN ENTER
shot 03-ana-ekran 6

# Canlı TV → ilk kanal önizleme → tam ekran
key ENTER; shot 04-canli-tv 4
key ENTER; shot 05-onizleme 8
key ENTER; shot 06-tam-ekran 8
key BACK; key BACK; key BACK; sleep 2

# Filmler → ilk film (ExoPlayer)
key DPAD_RIGHT ENTER; shot 07-filmler 5
key DPAD_RIGHT ENTER; shot 08-exoplayer 12
key BACK; shot 09-geri-donus 4

adb logcat -d > "$OUT/logcat.txt"
grep -iE "chromium|BoraIPTV|AndroidRuntime|ExoPlayer|FATAL" "$OUT/logcat.txt" | tail -300 > "$OUT/logcat-ozet.txt" || true
adb shell dumpsys activity activities | grep -E "mResumedActivity|topResumedActivity" > "$OUT/aktivite.txt" || true
exit 0
