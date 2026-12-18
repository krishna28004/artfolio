// Repack the CC0 gallery visitors with browser-friendly texture sizes.
// Usage: node scripts/optimize-exhibition-visitors.mjs <source-directory> [standing-daniel|casual]
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);

const sourceDirectory = process.argv[2];
if (!sourceDirectory) throw new Error("Pass the directory containing standing-daniel.glb and casual.glb.");
const names = ["standing-daniel", "casual"];
const selected = process.argv[3] ? [process.argv[3]] : names;
if (selected.some((name) => !names.includes(name))) throw new Error("Unknown visitor model name.");
const outputDirectory = path.resolve("public/models/exhibition");
await mkdir(outputDirectory, { recursive: true });

const align = (length) => (length + 3) & ~3;

for (const name of selected) {
  const original = await readFile(path.join(sourceDirectory, `${name}.glb`));
  if (original.toString("ascii", 0, 4) !== "glTF" || original.readUInt32LE(4) !== 2) {
    throw new Error(`${name}: expected a glTF 2.0 binary file`);
  }
  const jsonLength = original.readUInt32LE(12);
  const json = JSON.parse(original.subarray(20, 20 + jsonLength).toString("utf8"));
  const binaryHeader = 20 + jsonLength;
  if (original.toString("ascii", binaryHeader + 4, binaryHeader + 8) !== "BIN\0") {
    throw new Error(`${name}: expected a binary data chunk`);
  }
  const binaryStart = binaryHeader + 8;
  const binary = original.subarray(binaryStart, binaryStart + original.readUInt32LE(binaryHeader));
  const replacementViews = new Map();

  for (const image of json.images ?? []) {
    if (image.bufferView === undefined || !["image/png", "image/jpeg"].includes(image.mimeType)) continue;
    const view = json.bufferViews[image.bufferView];
    const input = binary.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
    const metadata = await sharp(input).metadata();
    const resized = sharp(input).resize({ width: 512, height: 512, fit: "inside", withoutEnlargement: true });
    const alpha = metadata.hasAlpha && (await sharp(input).stats()).channels[3]?.min < 255;
    const result = alpha
      ? await resized.png({ compressionLevel: 9, palette: true, quality: 90 }).toBuffer()
      : await resized.jpeg({ quality: 78, mozjpeg: true }).toBuffer();
    image.mimeType = alpha ? "image/png" : "image/jpeg";
    replacementViews.set(image.bufferView, result);
  }

  const parts = [];
  let length = 0;
  let decodedLength = 0;
  const accessors = new Map(json.accessors.map(a => [a.bufferView, a]));
  const extension = "EXT_meshopt_compression";
  if (json.buffers.length !== 1 || json.extensionsRequired?.includes(extension)) throw new Error("Use original uncompressed models.");
  json.extensionsUsed = [...(json.extensionsUsed ?? []), extension];
  json.extensionsRequired = [...(json.extensionsRequired ?? []), extension];
  for (let i = 0; i < json.bufferViews.length; i++) {
    const view = json.bufferViews[i];
    let data = replacementViews.get(i) ?? binary.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
    const accessor = accessors.get(i);
    if (accessor) {
      const count = accessor.count;
      const stride = data.length / count;
      const mode = accessor.type === "SCALAR" ? "TRIANGLES" : "ATTRIBUTES";
      if (accessor.byteOffset || view.byteStride || (mode === "TRIANGLES" ? stride !== 2 : ![8,12].includes(stride))) {
        throw new Error("Unexpected vertex layout");
      }
      const encoded = MeshoptEncoder.encodeGltfBuffer(data, count, stride, mode);
      if (encoded.length < data.length) {
        const check = new Uint8Array(data.length);
        MeshoptDecoder.decodeGltfBuffer(check, count, stride, encoded, mode);
        // Triangle coding may cyclically rotate indices. Keep the winding and every vertex.
        if (mode === "ATTRIBUTES" && !data.equals(check)) throw new Error("Vertex mismatch");
        if (mode === "TRIANGLES") {
          const decoded = new Uint16Array(check.buffer);
          for (let t = 0; t < count; t += 3) {
            if (![0,1,2].some(r => [0,1,2].every(k => decoded[t+(r+k)%3] === data.readUInt16LE((t+k)*2)))) {
              throw new Error("Triangle mismatch");
            }
          }
        }
        view.buffer = 1;
        view.byteOffset = decodedLength;
        decodedLength += align(data.length);
        view.extensions = { [extension]: { buffer: 0, byteOffset: length, byteLength: encoded.length, byteStride: stride, count, mode } };
        data = encoded;
      } else view.byteOffset = length;
    } else {
      view.byteOffset = length;
      view.byteLength = data.length;
    }
    parts.push(data, Buffer.alloc(align(data.length) - data.length));
    length += align(data.length);
  }
  json.buffers[0].byteLength = length;
  json.buffers.push({ byteLength: decodedLength, extensions: { [extension]: { fallback: true } } });
  const jsonBytes = Buffer.from(JSON.stringify(json));
  const jsonPadding = align(jsonBytes.length) - jsonBytes.length;
  const total = 12 + 8 + jsonBytes.length + jsonPadding + 8 + length;
  const header = Buffer.alloc(20);
  header.write("glTF", 0, "ascii");
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(total, 8);
  header.writeUInt32LE(jsonBytes.length + jsonPadding, 12);
  header.write("JSON", 16, "ascii");
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(length, 0);
  binHeader.write("BIN\0", 4, "ascii");
  const result = Buffer.concat([header, jsonBytes, Buffer.alloc(jsonPadding, 0x20), binHeader, ...parts], total);
  await writeFile(path.join(outputDirectory, `${name}.glb`), result);
  console.log(`${name}: ${original.length} -> ${result.length} bytes`);
}
