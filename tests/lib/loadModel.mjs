// Loads public/models/robot.glb in Node (no browser) for the checks.
import fs from 'fs';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
export async function loadRobotModel() {
  const buf = fs.readFileSync(new URL('../../public/models/robot.glb', import.meta.url));
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const gltf = await new Promise((res, rej) => new GLTFLoader().parse(ab, '', res, rej));
  return gltf.scene;
}
