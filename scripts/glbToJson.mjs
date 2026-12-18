// scripts/glbToJson.mjs
// The artifact host can't serve .glb files, but it can serve .json. A .glb is just a glTF JSON header plus
// one binary block, so this tool writes the same model as ONE .json file with the binary block packed in as
// base64 (about a third bigger). three.js's GLTFLoader opens it exactly like a .glb.
// Run after changing a .glb:  node scripts/glbToJson.mjs
import fs from 'node:fs';

for (const name of ['arena', 'robot']) {
  const buf = fs.readFileSync(new URL(`../public/models/${name}.glb`, import.meta.url));
  const total = buf.readUInt32LE(8);
  let off = 12, json = null, bin = null;
  while (off < total) {
    const len = buf.readUInt32LE(off), type = buf.toString('ascii', off + 4, off + 8), start = off + 8;
    if (type === 'JSON') json = JSON.parse(buf.toString('utf8', start, start + len));
    else if (type.startsWith('BIN')) bin = buf.subarray(start, start + len);
    off = start + len;
  }
  json.buffers[0].uri = 'data:application/octet-stream;base64,' + bin.toString('base64');
  fs.writeFileSync(new URL(`../public/models/${name}.json`, import.meta.url), JSON.stringify(json));
  console.log(name, 'written');
}
