#!/usr/bin/env bash
# Ejecutar en la Mac que tiene el proyecto TWA y la firma original. No crea llaves.
set -euo pipefail
REPO="$(cd "$(dirname "$0")/.." && pwd)"
PROJECT="${1:-}"
VERSION="${2:-0.1.5}"
MODE="${3:-build}"
case "$MODE" in prepare|build|publish) ;; *) echo "Modo: prepare | build | publish" >&2; exit 2;; esac
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "Versión inválida" >&2; exit 2; }
test -n "$PROJECT" && test -d "$PROJECT" || { echo "Uso: $0 /ruta/proyecto-twa 0.1.5 [prepare|build|publish]" >&2; exit 2; }
PROJECT="$(cd "$PROJECT" && pwd)"
: "${ANDROID_HOME:=$HOME/Library/Android/sdk}"
: "${SIGN_DIR:=$HOME/.ecocupon-twa-signing}"
: "${JAVA_HOME:=/Applications/Android Studio.app/Contents/jbr/Contents/Home}"
export ANDROID_HOME SIGN_DIR JAVA_HOME
if [[ "$MODE" != prepare ]]; then
  test -r "$SIGN_DIR/ecocupon-twa.p12" && test -r "$SIGN_DIR/password" || { echo "Falta la firma original. No se generará una nueva." >&2; exit 3; }
fi
for path in app/build.gradle app/src/main/res/values/app.xml app/src/main/res/xml/shortcuts.xml tools/compilar-en-mac.sh tools/firmar-en-mac.sh; do
  test -f "$PROJECT/$path" || { echo "Estructura TWA no reconocida: $path" >&2; exit 3; }
done
OUT="$PROJECT/EcoCupon.cl-Android-$VERSION.apk"
if [[ "$MODE" == build || "$MODE" == prepare ]]; then
  # Parchar únicamente campos conocidos, sobre el código Android más reciente de la Mac.
  python3 - "$PROJECT" "$VERSION" <<'PY'
import pathlib,re,sys,xml.etree.ElementTree as ET
root=pathlib.Path(sys.argv[1]); target=sys.argv[2]
gradle=root/'app/build.gradle'; values=root/'app/src/main/res/values/app.xml'; shortcuts=root/'app/src/main/res/xml/shortcuts.xml'
g=gradle.read_text(); v=values.read_text(); x=shortcuts.read_text()
if not re.search(r"\bapplicationId\s+['\x22]cl\.ecocupon\.twa['\x22]",g): raise SystemExit('applicationId inesperado')
codes=list(re.finditer(r'\bversionCode\s+(\d+)',g)); names=list(re.finditer(r"\bversionName\s+['\x22]([0-9]+\.[0-9]+\.[0-9]+)['\x22]",g))
if len(codes)!=1 or len(names)!=1: raise SystemExit('versionCode/versionName no reconocidos')
current=names[0][1]; t=lambda s:tuple(map(int,s.split('.')))
if t(current)>t(target): raise SystemExit('No se permite degradar la versión Android')
if t(current)<t(target):
    code=max(int(codes[0][1])+1,6)
    g=re.sub(r'\bversionCode\s+\d+',f'versionCode {code}',g,count=1)
    g=re.sub(r"\bversionName\s+['\x22][0-9]+\.[0-9]+\.[0-9]+['\x22]",f"versionName '{target}'",g,count=1)
ns='{http://schemas.android.com/apk/res/android}'
for key,label,url in [('tarjeta_premios','Tarjeta de premios','https://www.ecocupon.cl/dashboard/tarjeta-premios'),('mis_premios','Mis premios','https://www.ecocupon.cl/mis-premios')]:
    tree=ET.fromstring(v)
    item=next((s for s in tree.findall('string') if s.get('name')==key),None)
    if item is None:
        if '</resources>' not in v: raise SystemExit('values XML no reconocido')
        v=v.replace('</resources>',f'  <string name="{key}">{label}</string>\n</resources>')
    tree=ET.fromstring(x)
    existing=next((s for s in tree.findall('shortcut') if s.get(ns+'shortcutId')==key),None)
    if existing is None:
        if '</shortcuts>' not in x: raise SystemExit('shortcuts XML no reconocido')
        x=x.replace('</shortcuts>',f'''  <shortcut android:shortcutId="{key}" android:enabled="true" android:icon="@drawable/ic_eco" android:shortcutShortLabel="@string/{key}">
    <intent android:action="android.intent.action.VIEW" android:targetPackage="cl.ecocupon.twa" android:targetClass="com.google.androidbrowserhelper.trusted.LauncherActivity" android:data="{url}" />
  </shortcut>
</shortcuts>''')
    elif existing.find('intent') is None or existing.find('intent').get(ns+'data')!=url:
        raise SystemExit(f'Acceso directo existente {key}: revisar manualmente')
ET.fromstring(v); ET.fromstring(x)
gradle.write_text(g); values.write_text(v); shortcuts.write_text(x)
print(f'TWA {target}: versión y accesos a premios preparados.')
PY
  [[ "$MODE" != prepare ]] || exit 0
  (cd "$PROJECT" && bash tools/compilar-en-mac.sh && OUT="$OUT" bash tools/firmar-en-mac.sh)
fi
test -s "$OUT" || { echo "No existe APK firmada: $OUT" >&2; exit 4; }
SDK="$ANDROID_HOME/build-tools/36.0.0"
test -x "$SDK/aapt" && test -f "$SDK/lib/apksigner.jar" || { echo "Faltan herramientas Android SDK 36.0.0" >&2; exit 4; }
BADGING="$("$SDK/aapt" dump badging "$OUT")"
BADGING="${BADGING%%$'\n'*}"
[[ "$BADGING" == *"name='cl.ecocupon.twa'"* && "$BADGING" == *"versionName='$VERSION'"* ]] || { echo "Paquete/versión de APK no coincide" >&2; exit 4; }
EXPECTED="$(python3 - "$REPO/public/.well-known/assetlinks.json" <<'PY'
import json,sys
data=json.load(open(sys.argv[1]))
a=next(x['target'] for x in data if x['target']['package_name']=='cl.ecocupon.twa')
print(a['sha256_cert_fingerprints'][0].replace(':','').lower())
PY
)"
ACTUAL="$("$JAVA_HOME/bin/java" -jar "$SDK/lib/apksigner.jar" verify --verbose --print-certs "$OUT" | awk '/Signer #1 certificate SHA-256 digest:/ {print tolower($NF)}')"
[[ "$ACTUAL" == "$EXPECTED" ]] || { echo "Certificado distinto al original. No se publicará." >&2; exit 4; }
printf '%s\n' "$BADGING"
shasum -a 256 "$OUT"
if [[ "$MODE" == publish ]]; then
  command -v gh >/dev/null || { echo "Instala y autentica gh en GitHub" >&2; exit 5; }
  cd "$REPO"
  [[ "$(git branch --show-current)" == main && -z "$(git status --porcelain)" ]] || { echo "main debe estar limpio" >&2; exit 5; }
  git fetch origin main
  [[ "$(git rev-parse HEAD)" == "$(git rev-parse origin/main)" ]] || { echo "main remoto no coincide" >&2; exit 5; }
  TAG="android-v$VERSION"
  if gh release view "$TAG" --repo ecocuponcl/eocupon.cl >/dev/null 2>&1; then
    echo "Ya existe $TAG: no se sobrescribe." >&2; exit 5
  fi
  gh release create "$TAG" "$OUT" --repo ecocuponcl/eocupon.cl --target "$(git rev-parse HEAD)" --title "EcoCupon Android $VERSION" --notes "TWA con accesos a Tarjeta de premios y Mis premios. Firma original verificada. Las funciones web dependen de la versión desplegada y la activación de la migración de premios."
else
  echo "APK firmada y verificada: $OUT"
  echo "Instálala como actualización y prueba QR/cámara antes de ejecutar nuevamente con modo publish."
fi
