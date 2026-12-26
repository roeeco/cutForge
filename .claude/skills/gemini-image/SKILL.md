---
name: gemini-image
description: Generate or edit images with Google's Gemini image models (Nano Banana family) through the Gemini API. Use when the user asks to generate, create, render, mock up or edit an image, illustration, photo, icon or concept picture with Gemini, or asks for an AI-generated image.
---

# Gemini image generation

Run the bundled script (Python 3 standard library only, no install):

```bash
python3 .claude/skills/gemini-image/gemini_image.py "PROMPT" [options]   # from the repo root
```

On a Mac that has the user-level copy, `~/.claude/skills/gemini-image/gemini_image.py` is the same script.

Options:
- `-o PATH` output file. Default: `generated_images/gemini-<time>.png` under the current folder (in cutForge that folder is gitignored; generated images stay local and are never committed).
- `-i IMAGE` input/reference image for edits or style; repeatable.
- `-m MODEL` default `gemini-3.1-flash-image` (fast). For best quality: `gemini-3-pro-image`. Also `gemini-3.1-flash-lite-image`, `gemini-2.5-flash-image`.
- `--aspect 16:9` (1:1, 3:2, 2:3, 4:3, 3:4, 16:9, 9:16, 21:9...), `--size 1K|2K|4K`.
- `-n 3` several variations (one request each).

The script prints the absolute path of each saved image. Look at the result with Read, then send it to the user with SendUserFile.

Key: `GEMINI_API_KEY` env var if set (needed in cloud sessions), else the macOS Keychain item `gemini-api` / `api-key`. Never print, echo or store the key.

Write detailed prompts: subject, material, lighting, camera/framing, background, style. For edits, say what to change and what to keep.
