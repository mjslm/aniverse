import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { catalog } from "../dist/content/catalog.js";
import { media } from "../dist/content/media.js";
import { morevnaDemo } from "../dist/content/morevna.js";
import { videoApiResult } from "../dist/modules/video-api.js";
import { isYouTubeSource } from "../dist/modules/preview-source.js";
import { verifiedSource, digestFile } from "../scripts/prepare-morevna-demo.mjs";

test("the real licensed excerpt belongs only to Morevna and has a downloadable source", () => {
  const title = catalog.find((item) => item.id === "morevna");
  assert(title.title.includes("Demo"));
  assert.equal(title.episodes, 1);
  assert.equal(title.seasons[0].episodes[0].number, 3);
  assert.equal(title.seasons[0].episodes[0].duration, 30);
  assert.equal(media[morevnaDemo.key], morevnaDemo);
  assert.equal(morevnaDemo.preview, false);
  assert.equal(morevnaDemo.demo, true);
  assert.equal(isYouTubeSource(morevnaDemo), false);
  assert.equal(morevnaDemo.license, "CC BY-SA 4.0");
  assert(!Object.entries(media).some(([key, source]) => !key.startsWith("morevna:") && source.animeId === "morevna"));
});
test("the HTTP video lookup returns the Morevna excerpt and preserves attribution", () => {
  const result = videoApiResult("https://aniverse.example/api/videos?id=morevna:demo:3", media);
  assert.equal(result.status, 200);
  assert.equal(result.body.video.url, "https://aniverse.example/demos/morevna-episode-3-demo.mp4");
  assert.equal(result.body.video.duration, 30);
  assert.equal(result.body.video.credit, "Morevna Project");
  assert.equal(result.body.video.licenseUrl, "https://creativecommons.org/licenses/by-sa/4.0/");
});
test("the build rejects missing or altered source footage", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aniverse-source-"));
  try {
    const file = path.join(dir, "source.webm");
    assert.equal(await verifiedSource(file), false);
    fs.writeFileSync(file, "not the verified Morevna film");
    assert.equal(await verifiedSource(file), false);
    assert.equal((await digestFile(file)).length, 64);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
