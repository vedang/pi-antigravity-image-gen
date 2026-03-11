import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test } from "vitest";

import {
  CURRENT_GOOGLE_IMAGE_MODELS,
  DEFAULT_VERTEX_IMAGE_MODEL,
  FALLBACK_ANTIGRAVITY_MODEL,
  buildAntigravityFallbackPrompt,
  buildGeneratedImageSummary,
  buildModelAttempts,
  buildVertexImageRequest,
  extractImageDataUri,
  imageExtension,
  prepareToolResultImage,
  resolveSaveConfig,
  sanitizeModelNotes,
  saveGeneratedArtifacts,
} from "../src/core";

test("buildModelAttempts prioritizes current Google image models before antigravity fallback", () => {
  const attempts = buildModelAttempts();

  expect(attempts.map((attempt) => [attempt.transport, attempt.model])).toEqual(
    [
      ["vertex", "gemini-3.1-flash-image-preview"],
      ["vertex", "gemini-3-pro-image-preview"],
      ["vertex", "gemini-2.5-flash-image"],
      ["antigravity", "gemini-3.1-pro-high"],
    ],
  );
  expect(CURRENT_GOOGLE_IMAGE_MODELS[0]).toBe(DEFAULT_VERTEX_IMAGE_MODEL);
  expect(attempts.at(-1)?.model).toBe(FALLBACK_ANTIGRAVITY_MODEL);
});

test("buildModelAttempts preserves explicit vertex image model requests", () => {
  const attempts = buildModelAttempts("gemini-3-pro-image-preview");

  expect(attempts).toEqual([
    {
      transport: "vertex",
      model: "gemini-3-pro-image-preview",
    },
  ]);
});

test("buildModelAttempts preserves explicit antigravity model requests", () => {
  const attempts = buildModelAttempts("gemini-3.1-pro-high");

  expect(attempts).toEqual([
    {
      transport: "antigravity",
      model: "gemini-3.1-pro-high",
    },
  ]);
});

test("buildVertexImageRequest uses image-only response modalities with aspect ratio and image size", () => {
  const request = buildVertexImageRequest("A tiny red square icon.", "16:9");

  expect(request).toEqual({
    contents: [
      {
        role: "user",
        parts: [{ text: "A tiny red square icon." }],
      },
    ],
    generationConfig: {
      responseModalities: ["IMAGE"],
      imageConfig: {
        aspectRatio: "16:9",
        imageSize: "1K",
      },
    },
  });
});

test("buildAntigravityFallbackPrompt requests a single data URI image with aspect ratio guidance", () => {
  const prompt = buildAntigravityFallbackPrompt(
    "A cozy fox reading in a library.",
    "1:1",
  );

  expect(prompt).toMatch(/Respond with exactly one Markdown image/);
  expect(prompt).toMatch(/data:image\//);
  expect(prompt).toMatch(/Prefer SVG/);
  expect(prompt).toMatch(/Target aspect ratio: 1:1/);
  expect(prompt).toMatch(/A cozy fox reading in a library\./);
});

test("extractImageDataUri parses base64 markdown image data", () => {
  const parsed = extractImageDataUri(
    "Here you go!\n\n![Tiny Red Square](data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=)",
  );

  expect(parsed).toEqual({
    mimeType: "image/svg+xml",
    data: "PHN2Zz48L3N2Zz4=",
    encoding: "base64",
  });
});

test("extractImageDataUri parses url-encoded data URIs", () => {
  const parsed = extractImageDataUri(
    "![Tiny Red Square](data:image/svg+xml,%3Csvg%20xmlns%3D%22http://www.w3.org/2000/svg%22/%3E)",
  );

  expect(parsed).toEqual({
    mimeType: "image/svg+xml",
    data: "%3Csvg%20xmlns%3D%22http://www.w3.org/2000/svg%22/%3E",
    encoding: "uri",
  });
});

test("sanitizeModelNotes removes raw data URI markdown while keeping human-readable notes", () => {
  const notes = sanitizeModelNotes([
    "Here you go!",
    "![Tiny Red Square](data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=)",
    "Readable lettering was preserved.",
  ]);

  expect(notes).toEqual(["Here you go!", "Readable lettering was preserved."]);
});

test("prepareToolResultImage keeps svg for saving but rasterizes terminal preview when a converter is available", async () => {
  const prepared = await prepareToolResultImage(
    {
      mimeType: "image/svg+xml",
      data: "PHN2Zz48L3N2Zz4=",
    },
    async () => ({
      mimeType: "image/png",
      data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB",
    }),
  );

  expect(prepared).toEqual({
    savedImage: {
      mimeType: "image/svg+xml",
      data: "PHN2Zz48L3N2Zz4=",
    },
    attachmentImage: {
      mimeType: "image/png",
      data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB",
    },
    previewMode: "rasterized-svg",
  });
});

test("prepareToolResultImage leaves raster images untouched", async () => {
  const prepared = await prepareToolResultImage({
    mimeType: "image/png",
    data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB",
  });

  expect(prepared).toEqual({
    savedImage: {
      mimeType: "image/png",
      data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB",
    },
    attachmentImage: {
      mimeType: "image/png",
      data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB",
    },
    previewMode: "native",
  });
});

test("imageExtension preserves svg files when svg mime types are returned", () => {
  expect(imageExtension("image/svg+xml")).toBe("svg");
  expect(imageExtension("image/png")).toBe("png");
});

test("resolveSaveConfig saves to the current working directory by default", () => {
  const resolved = resolveSaveConfig({}, "/repo");

  expect(resolved).toEqual({
    mode: "project",
    outputDir: "/repo",
  });
});

test("resolveSaveConfig falls back invalid modes to the default cwd save behavior", () => {
  const resolved = resolveSaveConfig({ save: "invalid" as never }, "/repo");

  expect(resolved).toEqual({
    mode: "project",
    outputDir: "/repo",
  });
});

test("saveGeneratedArtifacts writes svg source and png preview files with a shared basename", async () => {
  const outputDir = await mkdtemp(join(tmpdir(), "pi-antigravity-image-save-"));

  try {
    const svgData = Buffer.from(
      "<svg xmlns='http://www.w3.org/2000/svg'></svg>",
      "utf-8",
    ).toString("base64");
    const pngData = Buffer.from("png-preview-bytes", "utf-8").toString(
      "base64",
    );
    const savedPaths = await saveGeneratedArtifacts(
      {
        savedImage: {
          mimeType: "image/svg+xml",
          data: svgData,
        },
        attachmentImage: {
          mimeType: "image/png",
          data: pngData,
        },
        previewMode: "rasterized-svg",
      },
      outputDir,
      "fox-reading",
    );

    expect(savedPaths).toEqual([
      join(outputDir, "fox-reading.svg"),
      join(outputDir, "fox-reading.png"),
    ]);
    expect(await readFile(join(outputDir, "fox-reading.svg"), "utf-8")).toBe(
      "<svg xmlns='http://www.w3.org/2000/svg'></svg>",
    );
    expect(
      (await readFile(join(outputDir, "fox-reading.png"))).toString("utf-8"),
    ).toBe("png-preview-bytes");
  } finally {
    await rm(outputDir, { recursive: true, force: true });
  }
});

test("saveGeneratedArtifacts avoids duplicate writes when source and preview are the same image", async () => {
  const outputDir = await mkdtemp(join(tmpdir(), "pi-antigravity-image-save-"));

  try {
    const pngData = Buffer.from("native-png", "utf-8").toString("base64");
    const savedPaths = await saveGeneratedArtifacts(
      {
        savedImage: {
          mimeType: "image/png",
          data: pngData,
        },
        attachmentImage: {
          mimeType: "image/png",
          data: pngData,
        },
        previewMode: "native",
      },
      outputDir,
      "fox-reading",
    );

    expect(savedPaths).toEqual([join(outputDir, "fox-reading.png")]);
    expect(
      (await readFile(join(outputDir, "fox-reading.png"))).toString("utf-8"),
    ).toBe("native-png");
  } finally {
    await rm(outputDir, { recursive: true, force: true });
  }
});

test("buildGeneratedImageSummary includes fallback, preview normalization, save paths, and sanitized model notes", () => {
  const summary = buildGeneratedImageSummary({
    providerLabel: "google-antigravity",
    model: "gemini-3.1-pro-high",
    aspectRatio: "1:1",
    source: "data-uri",
    savedPaths: ["/repo/fox.svg", "/repo/fox.png"],
    textParts: [
      "Here you go!",
      "![Tiny Red Square](data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=)",
      "A fox logo was generated.",
    ],
    previewMode: "rasterized-svg",
  });

  expect(summary).toBe(
    "Generated image via google-antigravity/gemini-3.1-pro-high. Aspect ratio: 1:1. Decoded image from Antigravity text output fallback. Rasterized SVG fallback to PNG for terminal preview. Saved images to: /repo/fox.svg, /repo/fox.png Model notes: Here you go! A fox logo was generated.",
  );
  expect(summary).not.toMatch(/data:image\//);
});

test("buildGeneratedImageSummary omits optional sections when they are unavailable", () => {
  const summary = buildGeneratedImageSummary({
    providerLabel: "google-vertex",
    model: "gemini-3.1-flash-image-preview",
    aspectRatio: "16:9",
    source: "inline-data",
    saveError: "disk full",
    textParts: [],
    previewMode: "native",
  });

  expect(summary).toBe(
    "Generated image via google-vertex/gemini-3.1-flash-image-preview. Aspect ratio: 16:9. Failed to save image: disk full",
  );
});
