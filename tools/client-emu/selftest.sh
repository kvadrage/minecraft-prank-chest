#!/bin/bash
# Exercise the same Vision + Python binaries used by the retail walkthrough.
set -euo pipefail
cd "$(dirname "$0")"
private=$(mktemp -d)
trap 'rm -rf "$private"' EXIT
swiftc -O vision.swift -o "$private/vision"
python3 -B selftest.py "$private"
