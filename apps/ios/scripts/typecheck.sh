#!/bin/bash
set -euo pipefail

cd "$(dirname "$0")/.."
developer_dir="$(xcode-select -p)"
sdk="${TAKO_MACOS_SDK:-$developer_dir/SDKs/MacOSX26.5.sdk}"
if [[ ! -d "$sdk" ]]; then
    sdk="${TAKO_MACOS_SDK:-$(xcrun --sdk macosx --show-sdk-path)}"
fi
temp_dir="$(mktemp -d "${TMPDIR:-/tmp}/tako-typecheck.XXXXXXXX")"
trap 'rm -rf "$temp_dir"' EXIT
flags=(-sdk "$sdk" -target "$(uname -m)-apple-macosx14.0" -module-cache-path "$temp_dir/cache")

swiftc "${flags[@]}" -swift-version 6 -parse-as-library -emit-module \
    -module-name TakoKit -emit-module-path "$temp_dir/TakoKit.swiftmodule" \
    Packages/TakoKit/Sources/TakoKit/*.swift

app_sources=()
while IFS= read -r -d '' source; do
    app_sources+=("$source")
done < <(find TakoStreak Shared -name '*.swift' -print0)
swiftc "${flags[@]}" -swift-version 5 -parse-as-library -typecheck -I "$temp_dir" \
    -module-name TakoStreak "${app_sources[@]}"

widget_sources=()
while IFS= read -r -d '' source; do
    widget_sources+=("$source")
done < <(find TakoWidgets Shared -name '*.swift' ! -name TakoShortcuts.swift -print0)
swiftc "${flags[@]}" -swift-version 5 -parse-as-library -typecheck -I "$temp_dir" \
    -module-name TakoWidgets "${widget_sources[@]}"
