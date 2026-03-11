# pi-antigravity-image-gen

A [Pi](https://github.com/badlogic/pi-mono) package that adds a `generate_image` tool backed by Google Antigravity credentials, with a Vertex AI-first image generation path and an Antigravity-compatible fallback.

This package is designed for Pi users who want inline image generation inside the terminal, while still keeping saved image artifacts on disk when desired.

## What this package does

When Pi uses the `generate_image` tool, this package:

- tries current Google image models through Vertex AI first
- uses the same `google-antigravity` OAuth login/project for authentication
- falls back to an Antigravity-compatible model when Vertex AI is unavailable for the project
- returns the generated image as a Pi tool result attachment for inline terminal rendering
- can save generated artifacts to the current project, a global folder, a custom folder, or nowhere at all

## Highlights

- **Current Google image models first**: prefers Vertex AI image-capable Google models when available.
- **Graceful fallback**: if Vertex AI is disabled or unavailable for the authenticated project, the tool falls back instead of hard-failing immediately.
- **Good terminal preview behavior**: if fallback output arrives as SVG, the package preserves the original SVG and may rasterize a PNG preview for better terminal display.
- **Flexible save behavior**: supports per-call, environment, and config-file based save settings.

## Install

```bash
pi install git:github.com/vedang/pi-antigravity-image-gen
```

## Authentication

This package requires a Google Antigravity login inside Pi:

```text
/login
```

Then choose the `google-antigravity` provider.

The extension expects OAuth credentials for that provider and uses the returned token/project for image requests.

## How to use it

Once installed and authenticated, ask Pi for an image in natural language, for example:

- “Generate a square app icon of a fox reading a book.”
- “Create a 16:9 hero image of a neon city at dusk.”
- “Make a 4:5 poster-style illustration of a satellite garden.”

Under the hood, Pi can call the `generate_image` tool with these parameters:

- `prompt` — required image description
- `model` — optional model override
- `aspectRatio` — optional aspect ratio
- `save` — optional save mode override
- `saveDir` — optional directory when `save=custom`

### Supported aspect ratios

The tool currently accepts:

- `1:1`
- `2:3`
- `3:2`
- `3:4`
- `4:3`
- `4:5`
- `5:4`
- `9:16`
- `16:9`
- `21:9`

Default: `1:1`

## Model and fallback behavior

If no explicit model is provided, the package currently attempts models in this order:

1. `google-vertex/gemini-3.1-flash-image-preview`
2. `google-vertex/gemini-3-pro-image-preview`
3. `google-vertex/gemini-2.5-flash-image`
4. `google-antigravity/gemini-3.1-pro-high`

Important behavior:

- The first three attempts use Vertex AI image generation.
- If the project does not have Vertex AI available, remaining Vertex attempts are skipped.
- The final fallback asks the Antigravity-accessible model to return a single `data:image/...` URI.
- If fallback output is SVG, the package tries to rasterize a PNG preview for terminal display while preserving the SVG as the saved source artifact.

## Save behavior

By default, generated images are saved to the current working directory where Pi is running.

Supported save modes:

- `project` — save to the current working directory (**default**)
- `none` — do not save to disk
- `global` — save to `~/.pi/agent/generated-images/`
- `custom` — save to the directory supplied via `saveDir` or `PI_IMAGE_SAVE_DIR`

### Save precedence

Save configuration is resolved in this order:

1. tool parameters (`save`, `saveDir`)
2. environment variables
3. config file
4. built-in default (`project`)

### Environment variables

```bash
PI_IMAGE_SAVE_MODE=project|none|global|custom
PI_IMAGE_SAVE_DIR=/path/to/output
```

### Config files

The package reads these JSON files, with project config overriding global config:

- `~/.pi/agent/extensions/antigravity-image-gen.json`
- `<cwd>/.pi/extensions/antigravity-image-gen.json`

Example:

```json
{
  "save": "global"
}
```

If `save=custom`, provide either:

- `saveDir` in the tool call, or
- `PI_IMAGE_SAVE_DIR`, or
- `saveDir` in config

## Saved artifacts and previews

Most successful generations save a single image file.

When fallback output is SVG and Pi can produce a PNG preview, the package may save two artifacts with a shared basename:

- the original SVG source
- the PNG preview image

This keeps the editable/vector source while also producing a widely compatible bitmap preview.

## License

See [`LICENSE.txt`](./LICENSE.txt).
