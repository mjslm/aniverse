import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import ffmpeg from "ffmpeg-static";
import { morevnaDemo } from "../dist/content/morevna.js";

const root = fileURLToPath(new URL("../", import.meta.url));
export const sourceURL = "https://upload.wikimedia.org/wikipedia/commons/a/a7/Morevna_Episode_3.0.2_%28English%29.webm";
export const sourceSHA256 = "a2ab98462b2385144547b83805503d25adb4a0d20496584356884216d9a965d0";
const sourceBytes = 138495285;
const cache = path.join(root, ".cache/aniverse-demo");
const source = path.join(cache, "morevna-source.webm");
const video = path.join(root, "dist/demos/morevna-episode-3-demo.mp4");
const poster = path.join(root, "dist/assets/morevna-demo.jpg");
const stamp = path.join(cache, "prepared.json");
const recipe = "morevna-30s-90-120-360p-h264-aac-v2";

export async function digestFile(filename) {
  const hash = createHash("sha256");
  for await (const chunk of fs.createReadStream(filename)) hash.update(chunk);
  return hash.digest("hex");
}
export async function verifiedSource(filename) {
  try {
    return (await fsp.stat(filename)).size === sourceBytes && await digestFile(filename) === sourceSHA256;
  } catch { return false; }
}
async function getSource() {
  if (await verifiedSource(source)) return;
  const partial = source + ".part";
  try {
    const response = await fetch(sourceURL, { signal: AbortSignal.timeout(180000) });
    if (!response.ok || !response.body) throw new Error("Morevna source download failed: " + response.status);
    let received = 0;
    const limit = new Transform({
      transform(chunk, encoding, callback) {
        received += chunk.length;
        callback(received > sourceBytes ? new Error("Morevna source exceeded its pinned size.") : null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(response.body), limit, fs.createWriteStream(partial));
    if (!await verifiedSource(partial)) throw new Error("Morevna source checksum did not match. Refusing to publish unverified footage.");
    await fsp.rename(partial, source);
  } finally {
    await fsp.rm(partial, { force: true });
  }
}
function convert(args) {
  const result = spawnSync(ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", ...args], {
    cwd: root, encoding: "utf8", timeout: 180000,
  });
  if (result.error || result.status !== 0) throw new Error("Morevna media preparation failed: " + (result.error?.message || result.stderr));
}
export async function prepareMorevnaDemo() {
  await fsp.mkdir(cache, { recursive: true });
  await fsp.mkdir(path.dirname(video), { recursive: true });
  const credits = await fsp.readFile(path.join(root, "dist/demos/morevna-credits.txt"));
  const signature = createHash("sha256").update(recipe).update(credits).update(JSON.stringify(morevnaDemo)).digest("hex");
  try {
    const saved = JSON.parse(await fsp.readFile(stamp, "utf8"));
    if (saved.signature === signature && saved.video === await digestFile(video) && saved.poster === await digestFile(poster)) {
      console.log("Morevna licensed demo is ready (cached).");
      return;
    }
  } catch { /* A fresh checkout prepares its media below. */ }
  await getSource();
  const temporaryVideo = video + ".part.mp4", temporaryPoster = poster + ".part.jpg";
  try {
    const videoFilter = "scale=640:-2";
    convert(["-ss", String(morevnaDemo.excerptStart), "-i", source, "-t", String(morevnaDemo.duration),
      "-map", "0:v:0", "-map", "0:a:0?", "-vf", videoFilter,
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "27", "-pix_fmt", "yuv420p",
      "-profile:v", "baseline", "-level", "3.0", "-c:a", "aac", "-b:a", "96k", "-ac", "2",
      "-movflags", "+faststart", "-metadata", "title=" + morevnaDemo.title,
      "-metadata", "artist=" + morevnaDemo.credit,
      "-metadata", "comment=30-second excerpt, resized and transcoded. CC BY-SA 4.0. Source and full credits: " + morevnaDemo.creditUrl,
      temporaryVideo]);
    convert(["-ss", "3", "-i", temporaryVideo, "-frames:v", "1", "-q:v", "3", temporaryPoster]);
    await fsp.rename(temporaryVideo, video);
    await fsp.rename(temporaryPoster, poster);
    await fsp.writeFile(stamp, JSON.stringify({ signature, video: await digestFile(video), poster: await digestFile(poster) }));
  } finally {
    await fsp.rm(temporaryVideo, { force: true });
    await fsp.rm(temporaryPoster, { force: true });
  }
  console.log("Prepared Morevna: 30-second licensed demo (" + (await fsp.stat(video)).size + " bytes).");
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await prepareMorevnaDemo();
}
