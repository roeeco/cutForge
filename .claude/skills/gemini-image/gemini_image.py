#!/usr/bin/env python3
"""Generate or edit images with the Gemini API (standard library only).

Key lookup order:
  1. GEMINI_API_KEY (or GOOGLE_API_KEY) environment variable  -> cloud / remote sessions
  2. macOS Keychain item service "gemini-api", account "api-key" -> local Mac
     (stored by the Gemini CLI tooling, optionally "go-keyring-base64:" encoded)

Usage:
  gemini_image.py "a laser-cut plywood box with finger joints, studio photo"
  gemini_image.py "make the background white" -i input.png -o out.png
  gemini_image.py "..." --model gemini-3-pro-image --aspect 16:9 --size 2K -n 2
"""
import argparse
import base64
import json
import mimetypes
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request

API = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
DEFAULT_MODEL = "gemini-3.1-flash-image"


def get_key():
    for var in ("GEMINI_API_KEY", "GOOGLE_API_KEY"):
        if os.environ.get(var):
            return os.environ[var].strip()
    if sys.platform == "darwin":
        try:
            raw = subprocess.run(
                ["security", "find-generic-password", "-s", "gemini-api", "-a", "api-key", "-w"],
                capture_output=True, text=True, check=True,
            ).stdout.strip()
            prefix = "go-keyring-base64:"
            if raw.startswith(prefix):
                raw = base64.b64decode(raw[len(prefix):]).decode()
            if raw:
                return raw
        except subprocess.CalledProcessError:
            pass
    sys.exit("No Gemini key: set GEMINI_API_KEY, or add Keychain item 'gemini-api' / 'api-key'.")


def main():
    p = argparse.ArgumentParser(description="Gemini image generation")
    p.add_argument("prompt")
    p.add_argument("-i", "--input", action="append", default=[], help="reference/input image (repeatable)")
    p.add_argument("-o", "--out", help="output file (.png); default generated_images/gemini-<time>.png")
    p.add_argument("-m", "--model", default=os.environ.get("GEMINI_IMAGE_MODEL", DEFAULT_MODEL))
    p.add_argument("--aspect", help="e.g. 1:1, 3:2, 4:3, 16:9, 9:16")
    p.add_argument("--size", help="1K, 2K or 4K (model-dependent)")
    p.add_argument("-n", type=int, default=1, help="number of images (one request each)")
    a = p.parse_args()

    parts = [{"text": a.prompt}]
    for path in a.input:
        mime = mimetypes.guess_type(path)[0] or "image/png"
        with open(path, "rb") as f:
            parts.append({"inline_data": {"mime_type": mime, "data": base64.b64encode(f.read()).decode()}})

    gen = {"responseModalities": ["TEXT", "IMAGE"]}
    img_cfg = {}
    if a.aspect:
        img_cfg["aspectRatio"] = a.aspect
    if a.size:
        img_cfg["imageSize"] = a.size
    if img_cfg:
        gen["imageConfig"] = img_cfg
    body = json.dumps({"contents": [{"parts": parts}], "generationConfig": gen}).encode()

    key = get_key()
    stamp = time.strftime("%Y%m%d-%H%M%S")
    base = a.out or os.path.join("generated_images", f"gemini-{stamp}.png")
    root, ext = os.path.splitext(base)
    os.makedirs(os.path.dirname(os.path.abspath(base)), exist_ok=True)

    saved = []
    for n in range(a.n):
        req = urllib.request.Request(
            API.format(model=a.model), data=body,
            headers={"Content-Type": "application/json", "x-goog-api-key": key},
        )
        try:
            with urllib.request.urlopen(req, timeout=300) as r:
                data = json.load(r)
        except urllib.error.HTTPError as e:
            sys.exit(f"Gemini API error {e.code}: {e.read().decode()[:1000]}")
        k = 0
        for cand in data.get("candidates", []):
            for part in cand.get("content", {}).get("parts", []):
                blob = part.get("inline_data") or part.get("inlineData")
                if blob:
                    suffix = "" if (a.n == 1 and k == 0) else f"-{n + 1}" + (f"-{k + 1}" if k else "")
                    out = f"{root}{suffix}{ext or '.png'}"
                    with open(out, "wb") as f:
                        f.write(base64.b64decode(blob["data"]))
                    saved.append(out)
                    k += 1
                elif part.get("text") and not part.get("thought"):
                    print("model:", part["text"].strip(), file=sys.stderr)
        if k == 0:
            print("No image returned:", json.dumps(data)[:800], file=sys.stderr)
    for s in saved:
        print(os.path.abspath(s))
    sys.exit(0 if saved else 1)


if __name__ == "__main__":
    main()
