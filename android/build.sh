#!/bin/bash
# Builds the Android app: bash android/build.sh <keystore> <password file> <out.apk> [test]
# Needs: apt install aapt zipalign apksigner, and a JDK. Keep the keystore safe and out of this repo: updates must be signed with the same one.
# "test" builds a debuggable copy that opens http://localhost:8123/ instead of the live shop.
set -e; K=$(realpath "$1"); W=$(realpath "$2"); O=$(realpath -m "$3"); T=$4; cd "$(dirname "$0")"; L=${LIBS:-$HOME/.cache/duka-android}; B=$(mktemp -d); mkdir -p "$L" "$B/c" "$B/g"; M=https://repo1.maven.org/maven2
get() { [ -s "$L/$2" ] || { curl -fsSL -o "$L/$2.part" "$M/$1" && mv "$L/$2.part" "$L/$2"; }; }
get org/robolectric/android-all/14-robolectric-10818077/android-all-14-robolectric-10818077.jar android.jar & get com/jakewharton/android/repackaged/dalvik-dx/16.0.1/dalvik-dx-16.0.1.jar dx.jar & wait
A="$L/android.jar"; X=AndroidManifest.xml
if [ "$T" = test ]; then sed 's#https://johnsaita.github.io/supaduka/#http://localhost:8123/#; s#usesCleartextTraffic="false"#usesCleartextTraffic="true" android:debuggable="true"#' $X > "$B/AndroidManifest.xml"; X="$B/AndroidManifest.xml"; fi
aapt package -f -m -J "$B/g" -M $X -S res -I "$A" -F "$B/a.apk"
javac -nowarn -Xlint:-options --release 8 -classpath "$A" -d "$B/c" $(find src "$B/g" -name '*.java')
java -cp "$L/dx.jar" com.android.dx.command.Main --dex --min-sdk-version=24 --output="$B/classes.dex" "$B/c" 
(cd "$B" && aapt add a.apk classes.dex >/dev/null); zipalign -f 4 "$B/a.apk" "$B/b.apk"
apksigner sign --ks "$K" --ks-pass "file:$W" --min-sdk-version 24 --out "$O" "$B/b.apk"; apksigner verify "$O"; rm -rf "$B" "$O.idsig"; ls -l "$O"
