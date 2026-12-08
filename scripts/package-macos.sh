#!/bin/sh
set -eu
cd "$(dirname "$0")/.."

if [ "$(uname -s)" != Darwin ]; then
  echo '请在 macOS 上打包。' >&2
  exit 1
fi

mode="${1:-aarch64}"
case "$mode" in
  aarch64|arm64)
    targets="aarch64"
    ;;
  x64|x86_64|intel)
    targets="x64"
    ;;
  all)
    targets="aarch64 x64"
    ;;
  *)
    echo "用法: sh scripts/package-macos.sh [aarch64|x64|all]" >&2
    exit 1
    ;;
esac

export MACOSX_DEPLOYMENT_TARGET=15.0
version=$(node -p "JSON.parse(require('fs').readFileSync('package.json', 'utf8')).version")

npm run icons:tray
mkdir -p release/macos

build_one() {
  arch_label="$1"
  if [ "$arch_label" = "aarch64" ]; then
    rust_target="aarch64-apple-darwin"
    expected_macho="arm64"
  else
    rust_target="x86_64-apple-darwin"
    expected_macho="x86_64"
  fi

  if command -v rustup >/dev/null 2>&1; then
    if ! rustup target list --installed | grep -qx "$rust_target"; then
      echo "缺少 Rust 目标 $rust_target，请先运行: rustup target add $rust_target" >&2
      exit 1
    fi
  fi

  echo "==> Building macOS $arch_label ($rust_target, MACOSX_DEPLOYMENT_TARGET=$MACOSX_DEPLOYMENT_TARGET)..."
  npm run build:tauri -- --target "$rust_target" --bundles app

  app_dir="src-tauri/target/$rust_target/release/bundle/macos"
  app_bundle="$app_dir/SemiDone.app"
  binary="$app_bundle/Contents/MacOS/SemiDone"
  plist="$app_bundle/Contents/Info.plist"

  actual_arch=$(lipo -archs "$binary")
  if [ "$actual_arch" != "$expected_macho" ]; then
    echo "架构校验失败: 期望 $expected_macho，实际 $actual_arch" >&2
    exit 1
  fi

  actual_minos=$(otool -l "$binary" | awk '/minos / { print $2; exit }')
  if [ "$actual_minos" != "15.0" ]; then
    echo "最低系统版本校验失败: 期望 minos 15.0，实际 $actual_minos" >&2
    exit 1
  fi

  plist_min=$(/usr/libexec/PlistBuddy -c "Print :LSMinimumSystemVersion" "$plist")
  if [ "$plist_min" != "15.0" ]; then
    echo "Info.plist LSMinimumSystemVersion 校验失败: 期望 15.0，实际 $plist_min" >&2
    exit 1
  fi

  if [ ! -f "$app_bundle/Contents/Resources/Assets.car" ]; then
    echo "缺少 macOS 图标资源 Assets.car" >&2
    exit 1
  fi

  staging=$(mktemp -d "${TMPDIR:-/tmp}/semidone-dmg-${arch_label}.XXXXXX")
  ditto "$app_bundle" "$staging/SemiDone.app"
  ln -s /Applications "$staging/Applications"

  dmg_name="SemiDone_${version}_${arch_label}.dmg"
  dmg_path="release/macos/$dmg_name"
  rm -f "$dmg_path" "${dmg_path}.sha256"
  hdiutil create -volname 'SemiDone' -srcfolder "$staging" -ov -format UDZO "$dmg_path"
  rm -rf "$staging"
  (cd release/macos && shasum -a 256 "$dmg_name" > "${dmg_name}.sha256")
  echo "==> Ready: $dmg_path (arch=$actual_arch, minos=$actual_minos, LSMinimumSystemVersion=$plist_min)"
}

for arch in $targets; do
  build_one "$arch"
done
