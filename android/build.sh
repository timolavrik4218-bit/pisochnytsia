#!/bin/bash
# Збирає APK без Android Studio. Потрібні пакети Ubuntu: aapt apksigner zipalign dalvik-exchange libandroid-23-java, JDK.
# Використання: build.sh <папка зі зібраною грою> <версія> <номер збірки>
# key.jks лежить поруч, але не в репозиторії. Без того самого ключа телефон не оновить уже встановлену гру.
set -e
: "${KEY_PASS:?Задай пароль ключа змінною KEY_PASS}"; export KEY_PASS
cd "$(dirname "$0")"
J=/usr/lib/android-sdk/platforms/android-23/android.jar
rm -rf tmp; mkdir -p tmp/assets tmp/classes
cp -r "$1" tmp/assets/game
javac -nowarn -source 8 -target 8 -bootclasspath $J -d tmp/classes java/com/pisochnytsia/game/*.java
dalvik-exchange --dex --min-sdk-version=24 --output=tmp/classes.dex tmp/classes
aapt package -f -M AndroidManifest.xml -S res -A tmp/assets -I $J -0 arsc --min-sdk-version 24 --target-sdk-version 34 --version-name "$2" --version-code "$3" -F tmp/a.apk
(cd tmp && aapt add a.apk classes.dex >/dev/null)
zipalign -f 4 tmp/a.apk tmp/b.apk
[ -f key.jks ] || { echo "Немає android/key.jks"; exit 1; }
apksigner sign --ks key.jks --ks-pass env:KEY_PASS --out Pisochnytsia.apk tmp/b.apk
