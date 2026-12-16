#!/usr/bin/env bash
set -e

# PS: 这个脚本会向系统中导入证书，且用于在 yak 文件中进行代码签名，此处很重要！！！
# 第一个参数，目前仅有 build
MODE="$1"
KEYCHAIN="${MAC_SIGN_KEYCHAIN:-build.keychain}"
CERT_FILE="${MAC_SIGN_CERT_FILE:-cert.p12}"

echo "Run mode: ${MODE:-default}"

# 只在创建成功后接管清理，避免路径冲突时删除其他任务的文件。
cleanup_signing_files() {
  if [ "$cert_created" = true ]; then
    rm -- "$CERT_FILE" || true
  fi
  security delete-keychain "$KEYCHAIN"
}
cert_created=false
security create-keychain -p "" "$KEYCHAIN"
trap cleanup_signing_files EXIT
(umask 077 && set -C && : > "$CERT_FILE")
cert_created=true
printf '%s' "$CERT_BASE64" | base64 --decode > "$CERT_FILE"
if [ -z "${MAC_SIGN_KEYCHAIN:-}" ]; then
  security default-keychain -s "$KEYCHAIN"
fi
security unlock-keychain -p "" "$KEYCHAIN"
security import "$CERT_FILE" -k "$KEYCHAIN" -P "$CERT_PASSWORD" -T /usr/bin/codesign

# 设置钥匙链分区列表; 允许这些工具访问: apple-tool:,apple:,codesign:
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "" "$KEYCHAIN"

# 设置超时时间为一小时
security set-keychain-settings -t 3600 -u "$KEYCHAIN"

# 从钥匙串中查找包含 APPLE_TEAM_ID 的签名证书标识
if [ -z "${APPLE_TEAM_ID:-}" ]; then
  echo "Error: APPLE_TEAM_ID is not set" >&2
  exit 1
fi

CERT_ID=$(security find-identity -v -p codesigning "$KEYCHAIN" | grep -F "$APPLE_TEAM_ID" | head -n1 | awk -F\" '{print $2}')
if [ -z "${CERT_ID:-}" ]; then
  echo "Error: no codesigning identity found matching APPLE_TEAM_ID: $APPLE_TEAM_ID" >&2
  exit 1
fi
echo "Using certificate: $CERT_ID"

# ===============================
# build 模式：到此结束
# ===============================
if [ "$MODE" = "build" ]; then
  echo "build mode detected, skip codesign engine"
  trap - EXIT
  exit 0
fi

# 对 yak 可执行文件进行签名（请替换为你的可执行文件路径）
echo "signing mac amd64 engine"
codesign --timestamp --options runtime --keychain "$KEYCHAIN" --sign "$CERT_ID" ./bins/yak_darwin_amd64
zip ./bins/yak_darwin_amd64.zip ./bins/yak_darwin_amd64
rm ./bins/yak_darwin_amd64
echo "signing mac arm64 engine"
codesign --timestamp --options runtime --keychain "$KEYCHAIN" --sign "$CERT_ID" ./bins/yak_darwin_arm64
zip ./bins/yak_darwin_arm64.zip ./bins/yak_darwin_arm64
rm ./bins/yak_darwin_arm64
trap - EXIT
