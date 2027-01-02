#!/usr/bin/env bash
set -Eeuo pipefail

fail() { printf 'BLOCKED: %s\n' "$*" >&2; exit 1; }
pass() { printf 'OK: %s\n' "$*"; }

[[ "$(uname -s)" == "Linux" ]] || fail "The public node deployment target must be Linux."
command -v nproc >/dev/null 2>&1 || fail "nproc is required."
command -v awk >/dev/null 2>&1 || fail "awk is required."
command -v df >/dev/null 2>&1 || fail "df is required."
command -v systemctl >/dev/null 2>&1 || fail "systemd is required."

cores="$(nproc)"
(( cores >= 4 )) || fail "Only $cores CPU cores are visible. Parano1d receiver qualification used four cores."
pass "$cores CPU cores visible"

mem_kib="$(awk '/^MemTotal:/ { print $2 }' /proc/meminfo)"
[[ -n "$mem_kib" ]] || fail "Could not read MemTotal from /proc/meminfo."
(( mem_kib >= 8388608 )) || fail "Less than 8 GiB RAM is visible to this guest."
pass "At least 8 GiB RAM visible"

arch="$(uname -m)"
case "$arch" in
  x86_64)
    flags="$(awk -F: '/^flags/ { print $2; exit }' /proc/cpuinfo)"
    [[ " $flags " == *" sse4_1 "* ]] || fail "Guest CPU does not expose SSE4.1."
    [[ " $flags " == *" pclmulqdq "* ]] || fail "Guest CPU does not expose PCLMULQDQ."
    pass "x86-64 exposes SSE4.1 and PCLMULQDQ"
    ;;
  aarch64|arm64)
    features="$(awk -F: '/^Features/ { print $2; exit }' /proc/cpuinfo)"
    [[ " $features " == *" asimd "* ]] || fail "Guest CPU does not expose ARM NEON/ASIMD."
    [[ " $features " == *" pmull "* ]] || fail "Guest CPU does not expose PMULL."
    pass "ARM64 exposes NEON/ASIMD and PMULL"
    ;;
  *)
    fail "Unsupported architecture: $arch"
    ;;
esac

node_bin="$(command -v node || true)"
[[ -n "$node_bin" ]] || fail "Node.js 20 or newer is required for the Relatch API."
node_major="$(node -p 'Number(process.versions.node.split(".")[0])')"
(( node_major >= 20 )) || fail "Node.js $node_major found; version 20 or newer is required."
pass "Node.js $(node --version)"

printf '\nDisk availability for /var/lib:\n'
df -h /var/lib
printf '\nThis is only a host preflight. The official parano1d --check-hardware must also end with NODE READY.\n'
printf 'The node must fully synchronize before Relatch health can report synced=true.\n'
printf 'Do not expose TCP 9601, 8787 or 8790 directly to the internet.\n'
