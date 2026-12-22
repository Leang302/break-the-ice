// Downloads the CC0 Poly Haven scans used by the scene and packs them for the web.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, textureCompress, meshopt, simplify, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';

const OUT = path.resolve('public/assets');
const TMP = await fs.mkdtemp(path.join(os.tmpdir(), 'bti-assets-'));
const UA = { headers: { 'User-Agent': 'asset-fetch/1.0' } };
const api = async (id) => (await fetch(`https://api.polyhaven.com/files/${id}`, UA)).json();
const get = async (url, file) => {
  const r = await fetch(url, UA);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, Buffer.from(await r.arrayBuffer()));
};
await fs.mkdir(OUT, { recursive: true });

const BOTTLES = /bottle_(dark_c|clear_[bd]|content_[ad])/, BOOKS = /book(13|14|17)$/;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);

async function model(id, res, size, keep, ratio) {
  const g = (await api(id)).gltf[res].gltf;
  const dir = path.join(TMP, id);
  await get(g.url, path.join(dir, 'm.gltf'));
  await Promise.all(Object.entries(g.include).map(([k, v]) => get(v.url, path.join(dir, k))));
  const doc = await io.read(path.join(dir, 'm.gltf'));
  for (const n of doc.getRoot().listNodes()) {
    console.log('  node', n.getName(), n.getTranslation().map((v) => +v.toFixed(3)).join(','));
    if (keep && n.getMesh() && !keep.test(n.getName())) n.dispose();
  }
  const steps = [prune(), dedup()];
  if (ratio) steps.push(weld(), simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.01 }));
  steps.push(textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [size, size], quality: 86 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await doc.transform(...steps);
  await io.write(path.join(OUT, `${id}.glb`), doc);
  console.log(id, ((await fs.stat(path.join(OUT, `${id}.glb`))).size / 1e6).toFixed(2), 'MB');
}
async function texture(id, res, size, maps = ['diff', 'nor', 'arm']) {
  const f = await api(id);
  for (const [key, name] of [['Diffuse', 'diff'], ['nor_gl', 'nor'], ['arm', 'arm']]) {
    if (!maps.includes(name)) continue;
    if (!f[key]) { console.log('  no', key, 'in', Object.keys(f).join()); continue; }
    const tmp = path.join(TMP, `${id}_${name}.jpg`);
    await get(f[key][res].jpg.url, tmp);
    await sharp(tmp).resize(size, size).webp({ quality: 88 }).toFile(path.join(OUT, `${id}_${name}.webp`));
  }
  console.log(id, 'ok');
}

// Pass ids to fetch only those: node scripts/fetch-assets.mjs pocket_watch
const only = process.argv.slice(2), jobs = {
  cross_pein_hammer: () => model('cross_pein_hammer', '2k', 2048),
  brass_candleholders: () => model('brass_candleholders', '2k', 1024),
  brass_goblets: () => model('brass_goblets', '2k', 1024),
  fir_sapling: () => model('fir_sapling', '2k', 1024, /_(b|c)(_|$)|sapling_(b|c)/i, 0.6),
  pocket_watch: () => model('pocket_watch', '2k', 1024),
  seadogs_compass: () => model('seadogs_compass', '1k', 1024),
  magnifying_glass_01: () => model('magnifying_glass_01', '1k', 512),
  vintage_microscope: () => model('vintage_microscope', '1k', 1024),
  chemistry_set: () => model('chemistry_set', '1k', 1024, BOTTLES),
  mantel_clock_01: () => model('mantel_clock_01', '1k', 1024),
  book_encyclopedia_set_01: () => model('book_encyclopedia_set_01', '1k', 1024, BOOKS),
  treasure_chest: () => model('treasure_chest', '1k', 1024, null, 0.5),
  wood_table_worn: () => texture('wood_table_worn', '2k', 1024, ['nor', 'arm']),
  wood_planks: () => texture('wood_planks', '4k', 2048),
  velour_velvet: () => texture('velour_velvet', '2k', 1024, ['diff', 'nor']),
  room: async () => { const h = await api('christmas_photo_studio_01'); await get(h.hdri['1k'].hdr.url, path.join(OUT, 'room.hdr')); },
};
await Promise.all(Object.entries(jobs).filter(([k]) => !only.length || only.includes(k)).map(([, f]) => f()));
await fs.rm(TMP, { recursive: true });
