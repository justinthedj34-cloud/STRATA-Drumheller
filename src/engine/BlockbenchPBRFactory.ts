import * as THREE from 'three';
import type { SpeciesEntry } from '../types/paleo';
import { AssetCache, type SpeciesMaterialBundle } from './AssetCache';
import { parseBbmodelJson } from './bbmodelLoader';

export interface CreatureRig {
  root: THREE.Group;
  species: SpeciesEntry;
  bones: {
    pelvis: THREE.Group;
    torso: THREE.Group;
    chest: THREE.Group;
    neck: THREE.Group;
    neckMid?: THREE.Group;
    head: THREE.Group;
    jaw: THREE.Group;
    frill?: THREE.Group;
    tail1: THREE.Group;
    tail2: THREE.Group;
    tail3: THREE.Group;
    legLThigh?: THREE.Group;
    legLShin?: THREE.Group;
    legLFoot?: THREE.Group;
    legRThigh?: THREE.Group;
    legRShin?: THREE.Group;
    legRFoot?: THREE.Group;
    armL?: THREE.Group;
    armR?: THREE.Group;
    armLFore?: THREE.Group;
    armRFore?: THREE.Group;
    wingLInner?: THREE.Group;
    wingLOuter?: THREE.Group;
    wingRInner?: THREE.Group;
    wingROuter?: THREE.Group;
    flipperFL?: THREE.Group;
    flipperFR?: THREE.Group;
    flipperBL?: THREE.Group;
    flipperBR?: THREE.Group;
    flapsL?: THREE.Group[];
    flapsR?: THREE.Group[];
    tentacles?: THREE.Group[];
  };
  heightMeters: number;
  basePelvisY: number;
  disposables: {
    geometries: THREE.BufferGeometry[];
    materials: THREE.Material[];
    textures: THREE.Texture[];
  };
}

/**
 * Helper to create a sculpted Blockbench-style cuboid mesh positioned relative to its parent pivot.
 */
function makeCube(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  geometries: THREE.BufferGeometry[],
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(w, h, d);
  geometries.push(geo);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  if (rx || ry || rz) mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function addEyes(
  head: THREE.Group,
  xOffset: number,
  yOffset: number,
  zOffset: number,
  size: number,
  mats: SpeciesMaterialBundle,
  geos: THREE.BufferGeometry[],
): void {
  head.add(makeCube(size * 0.5, size, size, xOffset, yOffset, zOffset, mats.eye, geos));
  head.add(makeCube(size * 0.5, size, size, -xOffset, yOffset, zOffset, mats.eye, geos));
}

function buildCeratopsian(
  species: SpeciesEntry,
  mats: SpeciesMaterialBundle,
  geos: THREE.BufferGeometry[],
): Omit<CreatureRig, 'root' | 'species' | 'disposables'> {
  // Normalized base length ~5.0m (Chasmosaurus belli proportions) facing +Z
  const pelvis = new THREE.Group();
  const basePelvisY = 1.25;
  pelvis.position.set(0, basePelvisY, -0.35);

  // Pelvis & hindquarters
  pelvis.add(makeCube(1.05, 0.92, 1.15, 0, 0.05, 0, mats.hide, geos));
  pelvis.add(makeCube(0.88, 0.22, 1.0, 0, -0.38, 0.05, mats.belly, geos));

  // Torso & Chest
  const torso = new THREE.Group();
  torso.position.set(0, 0.06, 0.55);
  pelvis.add(torso);
  torso.add(makeCube(1.22, 1.08, 1.28, 0, 0.05, 0.42, mats.hide, geos));
  torso.add(makeCube(0.98, 0.24, 1.15, 0, -0.45, 0.42, mats.belly, geos));

  const chest = new THREE.Group();
  chest.position.set(0, -0.02, 0.98);
  torso.add(chest);
  chest.add(makeCube(1.02, 0.88, 0.65, 0, 0.0, 0.16, mats.hide, geos));

  // Neck
  const neck = new THREE.Group();
  neck.position.set(0, 0.08, 0.42);
  chest.add(neck);
  neck.add(makeCube(0.66, 0.62, 0.52, 0, 0, 0.22, mats.hide, geos));

  // Head + Keratinous Beak + Horns + Frill
  const head = new THREE.Group();
  head.position.set(0, 0.05, 0.46);
  neck.add(head);

  // Skull block & snout
  head.add(makeCube(0.68, 0.56, 0.72, 0, 0.04, 0.28, mats.hide, geos));
  head.add(makeCube(0.46, 0.44, 0.52, 0, -0.02, 0.72, mats.hide, geos));
  // Glossy hooked yellow-orange keratin beak (signature Chasmosaurus detail)
  head.add(makeCube(0.32, 0.34, 0.34, 0, -0.08, 1.02, mats.keratin, geos, 0.25, 0, 0));
  addEyes(head, 0.34, 0.14, 0.32, 0.11, mats, geos);

  // Articulated lower jaw
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.2, 0.28);
  head.add(jaw);
  jaw.add(makeCube(0.38, 0.18, 0.62, 0, -0.02, 0.32, mats.belly, geos));
  jaw.add(makeCube(0.26, 0.14, 0.22, 0, 0.01, 0.65, mats.keratin, geos));

  // Sculpted Frill (heart_fenestrated for Chasmosaurus, spiked_corona for Styracosaurus, solid_shield for Triceratops)
  const frill = new THREE.Group();
  frill.position.set(0, 0.32, -0.08);
  frill.rotation.x = -0.58;
  head.add(frill);

  const frillStyle = species.features.frillStyle || 'heart_fenestrated';
  if (frillStyle === 'heart_fenestrated') {
    // Tall wide fenestrated heart-shaped Chasmosaurus belli frill with bold geometric display panels
    frill.add(makeCube(1.42, 1.32, 0.14, 0, 0.58, 0, mats.accent, geos));
    frill.add(makeCube(0.24, 1.38, 0.18, 0, 0.56, 0.02, mats.hide, geos)); // midline bar
    // Left & right sculpted lobes
    frill.add(makeCube(0.58, 0.34, 0.16, -0.44, 1.22, 0, mats.accent, geos, 0, 0, 0.18));
    frill.add(makeCube(0.58, 0.34, 0.16, 0.44, 1.22, 0, mats.accent, geos, 0, 0, -0.18));
    // Epoccipital scalloped trim around rim
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      frill.add(
        makeCube(0.14, 0.16, 0.14, i * 0.22, 1.35 - Math.abs(i) * 0.05, 0, mats.keratin, geos, 0, 0, -i * 0.12),
      );
    }
  } else if (frillStyle === 'spiked_corona') {
    // Styracosaurus / Pachyrhinosaurus frill with long radiating parietal spikes
    frill.add(makeCube(1.36, 1.05, 0.15, 0, 0.48, 0, mats.accent, geos));
    const spikeAngles = [-0.75, -0.42, -0.16, 0.16, 0.42, 0.75];
    spikeAngles.forEach((ang, idx) => {
      const len = idx === 2 || idx === 3 ? 0.72 : 0.56;
      const sx = Math.sin(ang) * 0.78;
      const sy = 0.75 + Math.cos(ang) * 0.42;
      frill.add(makeCube(0.12, len, 0.12, sx, sy, 0, mats.keratin, geos, -0.15, 0, -ang));
    });
  } else {
    // Broad solid Triceratops / Centrosaurus neck shield
    frill.add(makeCube(1.55, 1.15, 0.18, 0, 0.48, 0, mats.accent, geos));
    for (let i = -3; i <= 3; i++) {
      frill.add(makeCube(0.15, 0.14, 0.14, i * 0.23, 1.08 - Math.abs(i) * 0.04, 0, mats.keratin, geos));
    }
  }

  // Horns
  const hornStyle = species.features.hornStyle || 'chasmosaur';
  if (hornStyle === 'triceratops') {
    head.add(makeCube(0.13, 0.13, 0.95, -0.24, 0.34, 0.78, mats.keratin, geos, -0.22, -0.1, 0));
    head.add(makeCube(0.13, 0.13, 0.95, 0.24, 0.34, 0.78, mats.keratin, geos, -0.22, 0.1, 0));
    head.add(makeCube(0.12, 0.26, 0.12, 0, 0.28, 0.88, mats.keratin, geos, 0.25, 0, 0));
  } else if (hornStyle === 'chasmosaur') {
    head.add(makeCube(0.09, 0.28, 0.09, -0.24, 0.36, 0.38, mats.keratin, geos, 0.35, 0, 0.15));
    head.add(makeCube(0.09, 0.28, 0.09, 0.24, 0.36, 0.38, mats.keratin, geos, 0.35, 0, -0.15));
    head.add(makeCube(0.11, 0.28, 0.11, 0, 0.26, 0.86, mats.keratin, geos, 0.22, 0, 0));
  } else if (hornStyle === 'nasal_spike') {
    head.add(makeCube(0.14, 0.62, 0.16, 0, 0.42, 0.84, mats.keratin, geos, 0.18, 0, 0));
  } else if (hornStyle === 'boss') {
    head.add(makeCube(0.42, 0.24, 0.48, 0, 0.26, 0.74, mats.keratin, geos));
  }

  // Tail (3 segments + dorsal quills)
  const tail1 = new THREE.Group();
  tail1.position.set(0, 0.04, -0.56);
  pelvis.add(tail1);
  tail1.add(makeCube(0.62, 0.56, 0.86, 0, -0.02, -0.38, mats.hide, geos));
  if (species.features.dorsalStyle === 'quills') {
    for (let i = 0; i < 4; i++) {
      tail1.add(makeCube(0.05, 0.28, 0.05, 0, 0.36, -0.12 - i * 0.2, mats.keratin, geos, -0.35, 0, 0));
    }
  }

  const tail2 = new THREE.Group();
  tail2.position.set(0, -0.04, -0.78);
  tail1.add(tail2);
  tail2.add(makeCube(0.4, 0.38, 0.76, 0, -0.02, -0.34, mats.hide, geos));
  if (species.features.dorsalStyle === 'quills') {
    for (let i = 0; i < 3; i++) {
      tail2.add(makeCube(0.04, 0.22, 0.04, 0, 0.24, -0.1 - i * 0.2, mats.keratin, geos, -0.4, 0, 0));
    }
  }

  const tail3 = new THREE.Group();
  tail3.position.set(0, -0.02, -0.68);
  tail2.add(tail3);
  tail3.add(makeCube(0.22, 0.22, 0.62, 0, -0.02, -0.28, mats.hide, geos));

  // Articulated Hind Legs
  const makeQuadHindLeg = (side: -1 | 1) => {
    const thigh = new THREE.Group();
    thigh.position.set(side * 0.58, -0.08, -0.05);
    pelvis.add(thigh);
    thigh.add(makeCube(0.36, 0.72, 0.48, 0, -0.26, 0, mats.hide, geos));

    const shin = new THREE.Group();
    shin.position.set(0, -0.58, 0.04);
    thigh.add(shin);
    shin.add(makeCube(0.28, 0.56, 0.3, 0, -0.24, -0.04, mats.hide, geos));

    const foot = new THREE.Group();
    foot.position.set(0, -0.52, -0.02);
    shin.add(foot);
    foot.add(makeCube(0.32, 0.14, 0.38, 0, -0.05, 0.06, mats.keratin, geos));
    return { thigh, shin, foot };
  };

  // Articulated Forelimbs
  const makeQuadForeLeg = (side: -1 | 1) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.56, -0.18, 0.12);
    chest.add(arm);
    arm.add(makeCube(0.32, 0.58, 0.36, 0, -0.24, 0, mats.hide, geos));

    const fore = new THREE.Group();
    fore.position.set(0, -0.52, 0.02);
    arm.add(fore);
    fore.add(makeCube(0.26, 0.48, 0.28, 0, -0.22, 0, mats.hide, geos));
    fore.add(makeCube(0.3, 0.14, 0.34, 0, -0.48, 0.05, mats.keratin, geos));
    return { arm, fore };
  };

  const legL = makeQuadHindLeg(-1);
  const legR = makeQuadHindLeg(1);
  const armL = makeQuadForeLeg(-1);
  const armR = makeQuadForeLeg(1);

  return {
    bones: {
      pelvis,
      torso,
      chest,
      neck,
      head,
      jaw,
      frill,
      tail1,
      tail2,
      tail3,
      legLThigh: legL.thigh,
      legLShin: legL.shin,
      legLFoot: legL.foot,
      legRThigh: legR.thigh,
      legRShin: legR.shin,
      legRFoot: legR.foot,
      armL: armL.arm,
      armLFore: armL.fore,
      armR: armR.arm,
      armRFore: armR.fore,
    },
    heightMeters: 2.3,
    basePelvisY,
  };
}

function buildOrnithopod(
  species: SpeciesEntry,
  mats: SpeciesMaterialBundle,
  geos: THREE.BufferGeometry[],
): Omit<CreatureRig, 'root' | 'species' | 'disposables'> {
  // Normalized base length ~8.5m (Iguanodon / Parasaurolophus / Edmontosaurus / Corythosaurus)
  const pelvis = new THREE.Group();
  const basePelvisY = 2.05;
  pelvis.position.set(0, basePelvisY, -0.35);

  pelvis.add(makeCube(1.15, 1.15, 1.4, 0, 0.05, 0, mats.hide, geos));
  pelvis.add(makeCube(0.95, 0.25, 1.2, 0, -0.45, 0.08, mats.belly, geos));

  // Raised dorsal neural-spine ridge (signature Iguanodon / Edmontosaurus / Parasaurolophus silhouette)
  if (species.features.dorsalStyle === 'tall_ridge') {
    pelvis.add(makeCube(0.24, 0.42, 1.35, 0, 0.74, 0, mats.accent, geos));
  }

  const torso = new THREE.Group();
  torso.position.set(0, 0.05, 0.72);
  pelvis.add(torso);
  torso.add(makeCube(1.22, 1.24, 1.65, 0, 0.06, 0.65, mats.hide, geos));
  torso.add(makeCube(0.96, 0.28, 1.5, 0, -0.48, 0.65, mats.belly, geos));
  if (species.features.dorsalStyle === 'tall_ridge') {
    torso.add(makeCube(0.22, 0.36, 1.5, 0, 0.76, 0.62, mats.accent, geos));
  }

  const chest = new THREE.Group();
  chest.position.set(0, 0.02, 1.45);
  torso.add(chest);
  chest.add(makeCube(0.96, 0.94, 0.76, 0, -0.02, 0.22, mats.hide, geos));

  // Graceful S-curved neck
  const neck = new THREE.Group();
  neck.position.set(0, 0.25, 0.48);
  chest.add(neck);
  neck.add(makeCube(0.56, 0.56, 0.95, 0, 0.22, 0.32, mats.hide, geos, -0.52, 0, 0));

  const neckMid = new THREE.Group();
  neckMid.position.set(0, 0.56, 0.62);
  neck.add(neckMid);
  neckMid.add(makeCube(0.46, 0.48, 0.75, 0, 0.14, 0.26, mats.hide, geos, -0.25, 0, 0));

  // Head + Duckbill Beak + Cranial Crest
  const head = new THREE.Group();
  head.position.set(0, 0.25, 0.56);
  neckMid.add(head);
  head.add(makeCube(0.54, 0.48, 0.78, 0, 0.02, 0.24, mats.hide, geos));
  head.add(makeCube(0.44, 0.3, 0.54, 0, -0.06, 0.76, mats.keratin, geos)); // broad duckbill
  addEyes(head, 0.28, 0.1, 0.24, 0.11, mats, geos);

  const jaw = new THREE.Group();
  jaw.position.set(0, -0.18, 0.24);
  head.add(jaw);
  jaw.add(makeCube(0.38, 0.16, 0.74, 0, -0.02, 0.38, mats.belly, geos));

  // Optional Cranial Crest
  const crestStyle = species.features.crestStyle || 'none';
  if (crestStyle === 'tube_back') {
    // Parasaurolophus sweeping hollow acoustic tube crest
    head.add(makeCube(0.18, 0.24, 1.65, 0, 0.36, -0.42, mats.accent, geos, 0.34, 0, 0));
  } else if (crestStyle === 'helmet') {
    // Corythosaurus / Pachycephalosaurus semicircular helmet crest
    head.add(makeCube(0.24, 0.68, 0.72, 0, 0.46, 0.12, mats.accent, geos, -0.1, 0, 0));
  } else if (crestStyle === 'hatchet') {
    // Lambeosaurus forward hatchet + rear prong
    head.add(makeCube(0.2, 0.56, 0.52, 0, 0.42, 0.36, mats.accent, geos, 0.28, 0, 0));
    head.add(makeCube(0.14, 0.16, 0.62, 0, 0.34, -0.18, mats.accent, geos, 0.15, 0, 0));
  } else if (crestStyle === 'head_ridge') {
    // Edmontosaurus / Prosaurolophus fleshy crest / nasal ridge
    head.add(makeCube(0.18, 0.24, 0.58, 0, 0.32, 0.3, mats.accent, geos));
  }

  // Deep counterbalance hadrosaur tail (3 segments)
  const tail1 = new THREE.Group();
  tail1.position.set(0, 0.08, -0.68);
  pelvis.add(tail1);
  tail1.add(makeCube(0.68, 0.88, 1.45, 0, -0.02, -0.68, mats.hide, geos));

  const tail2 = new THREE.Group();
  tail2.position.set(0, -0.04, -1.38);
  tail1.add(tail2);
  tail2.add(makeCube(0.46, 0.64, 1.4, 0, -0.02, -0.68, mats.hide, geos));

  const tail3 = new THREE.Group();
  tail3.position.set(0, -0.04, -1.36);
  tail2.add(tail3);
  tail3.add(makeCube(0.24, 0.36, 1.25, 0, 0, -0.6, mats.hide, geos));

  // Powerful bipedal hind legs
  const makeHindLeg = (side: -1 | 1) => {
    const thigh = new THREE.Group();
    thigh.position.set(side * 0.66, -0.1, 0.02);
    pelvis.add(thigh);
    thigh.add(makeCube(0.48, 1.12, 0.68, 0, -0.42, 0, mats.hide, geos, 0.15, 0, 0));

    const shin = new THREE.Group();
    shin.position.set(0, -0.92, 0.12);
    thigh.add(shin);
    shin.add(makeCube(0.32, 1.02, 0.36, 0, -0.46, -0.14, mats.hide, geos, -0.22, 0, 0));

    const foot = new THREE.Group();
    foot.position.set(0, -0.96, -0.18);
    shin.add(foot);
    foot.add(makeCube(0.42, 0.18, 0.62, 0, -0.06, 0.18, mats.keratin, geos));
    return { thigh, shin, foot };
  };

  // Forelimbs (with Iguanodon conical thumb spike or hoofed hadrosaur mitt)
  const makeArm = (side: -1 | 1) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.58, -0.24, 0.25);
    chest.add(arm);
    arm.add(makeCube(0.28, 0.78, 0.32, 0, -0.34, 0, mats.hide, geos, 0.2, 0, 0));

    const fore = new THREE.Group();
    fore.position.set(0, -0.7, 0.1);
    arm.add(fore);
    fore.add(makeCube(0.22, 0.72, 0.24, 0, -0.34, 0, mats.hide, geos));
    fore.add(makeCube(0.24, 0.16, 0.28, 0, -0.72, 0.04, mats.keratin, geos));

    if (species.features.forelimbStyle === 'thumb_spike') {
      fore.add(
        makeCube(0.1, 0.32, 0.1, -side * 0.18, -0.62, 0.1, mats.keratin, geos, 0.3, 0, side * 0.8),
      );
    }
    return { arm, fore };
  };

  const legL = makeHindLeg(-1);
  const legR = makeHindLeg(1);
  const armL = makeArm(-1);
  const armR = makeArm(1);

  return {
    bones: {
      pelvis,
      torso,
      chest,
      neck,
      neckMid,
      head,
      jaw,
      tail1,
      tail2,
      tail3,
      legLThigh: legL.thigh,
      legLShin: legL.shin,
      legLFoot: legL.foot,
      legRThigh: legR.thigh,
      legRShin: legR.shin,
      legRFoot: legR.foot,
      armL: armL.arm,
      armLFore: armL.fore,
      armR: armR.arm,
      armRFore: armR.fore,
    },
    heightMeters: 3.4,
    basePelvisY,
  };
}

function buildTheropod(
  species: SpeciesEntry,
  mats: SpeciesMaterialBundle,
  geos: THREE.BufferGeometry[],
): Omit<CreatureRig, 'root' | 'species' | 'disposables'> {
  // Normalized base length ~8.8m (Gorgosaurus / Tyrannosaurus / Allosaurus / Raptors)
  const isFeathered = species.features.forelimbStyle === 'raptor_feathered';
  const hasSail = species.features.dorsalStyle === 'sail';

  const pelvis = new THREE.Group();
  const basePelvisY = 2.45;
  pelvis.position.set(0, basePelvisY, -0.2);

  pelvis.add(makeCube(1.08, 1.05, 1.25, 0, 0.06, 0, mats.hide, geos));
  pelvis.add(makeCube(0.86, 0.24, 1.12, 0, -0.4, 0.06, mats.belly, geos));

  const torso = new THREE.Group();
  torso.position.set(0, 0.08, 0.62);
  pelvis.add(torso);
  torso.add(makeCube(1.18, 1.18, 1.62, 0, 0.05, 0.65, mats.hide, geos));
  torso.add(makeCube(0.92, 0.26, 1.48, 0, -0.48, 0.65, mats.belly, geos));

  if (hasSail) {
    // Spinosaurus towering neural sail
    torso.add(makeCube(0.14, 1.55, 2.2, 0, 1.25, 0.2, mats.accent, geos));
    pelvis.add(makeCube(0.14, 1.1, 1.1, 0, 1.0, -0.1, mats.accent, geos));
  } else if (species.features.dorsalStyle === 'quills') {
    for (let i = 0; i < 6; i++) {
      torso.add(makeCube(0.08, 0.34, 0.08, 0, 0.72, 0.1 + i * 0.25, mats.accent, geos, -0.45, 0, 0));
    }
  }

  const chest = new THREE.Group();
  chest.position.set(0, 0.04, 1.42);
  torso.add(chest);
  chest.add(makeCube(0.94, 0.96, 0.74, 0, 0, 0.2, mats.hide, geos));

  const neck = new THREE.Group();
  neck.position.set(0, 0.26, 0.44);
  chest.add(neck);
  neck.add(makeCube(0.58, 0.62, 0.88, 0, 0.18, 0.34, mats.hide, geos, -0.35, 0, 0));

  const head = new THREE.Group();
  head.position.set(0, 0.34, 0.74);
  neck.add(head);

  const snoutLen = hasSail ? 1.35 : isFeathered ? 0.72 : 1.05;
  head.add(makeCube(0.68, 0.62, 0.72, 0, 0.05, 0.22, mats.hide, geos));
  head.add(makeCube(0.5, 0.46, snoutLen, 0, 0.02, 0.56 + snoutLen * 0.35, mats.hide, geos));
  addEyes(head, 0.35, 0.16, 0.26, 0.12, mats, geos);

  if (species.features.crestStyle === 'head_ridge') {
    head.add(makeCube(0.12, 0.2, 0.58, -0.22, 0.38, 0.48, mats.accent, geos));
    head.add(makeCube(0.12, 0.2, 0.58, 0.22, 0.38, 0.48, mats.accent, geos));
  }

  // Teeth along upper jaw
  for (let i = 0; i < 4; i++) {
    head.add(makeCube(0.05, 0.12, 0.06, -0.2, -0.24, 0.55 + i * 0.2, mats.keratin, geos));
    head.add(makeCube(0.05, 0.12, 0.06, 0.2, -0.24, 0.55 + i * 0.2, mats.keratin, geos));
  }

  const jaw = new THREE.Group();
  jaw.position.set(0, -0.22, 0.18);
  head.add(jaw);
  jaw.add(makeCube(0.46, 0.22, 0.78 + snoutLen * 0.5, 0, -0.04, 0.48 + snoutLen * 0.2, mats.belly, geos));

  // Long muscular horizontal tail
  const tail1 = new THREE.Group();
  tail1.position.set(0, 0.08, -0.62);
  pelvis.add(tail1);
  tail1.add(makeCube(0.66, 0.78, 1.55, 0, 0, -0.74, mats.hide, geos));

  const tail2 = new THREE.Group();
  tail2.position.set(0, 0.0, -1.48);
  tail1.add(tail2);
  tail2.add(makeCube(0.42, 0.54, 1.5, 0, 0, -0.72, mats.hide, geos));

  const tail3 = new THREE.Group();
  tail3.position.set(0, 0.0, -1.45);
  tail2.add(tail3);
  tail3.add(
    makeCube(
      0.2,
      species.features.tailWeapon === 'fin' ? 0.65 : 0.28,
      1.35,
      0,
      0,
      -0.65,
      isFeathered ? mats.accent : mats.hide,
      geos,
    ),
  );

  // Articulated Digitigrade Theropod Legs
  const makeTheropodLeg = (side: -1 | 1) => {
    const thigh = new THREE.Group();
    thigh.position.set(side * 0.6, -0.1, 0.0);
    pelvis.add(thigh);
    thigh.add(makeCube(0.48, 1.24, 0.68, 0, -0.46, 0, mats.hide, geos, 0.18, 0, 0));

    const shin = new THREE.Group();
    shin.position.set(0, -1.04, 0.18);
    thigh.add(shin);
    shin.add(makeCube(0.3, 1.26, 0.34, 0, -0.54, -0.16, mats.hide, geos, -0.25, 0, 0));

    const foot = new THREE.Group();
    foot.position.set(0, -1.16, -0.26);
    shin.add(foot);
    foot.add(makeCube(0.44, 0.16, 0.68, 0, -0.06, 0.22, mats.keratin, geos));
    if (isFeathered) {
      // Sickle claw on inner toe
      foot.add(makeCube(0.08, 0.26, 0.22, -side * 0.2, 0.08, 0.36, mats.keratin, geos, 0.6, 0, 0));
    }
    return { thigh, shin, foot };
  };

  // Grasping Forearms (short for tyrannosaurs, winged/feathered for raptors/ornithomimids)
  const makeForearm = (side: -1 | 1) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.52, -0.22, 0.28);
    chest.add(arm);
    const armScale = isFeathered ? 1.45 : 0.85;
    arm.add(makeCube(0.2, 0.56 * armScale, 0.22, 0, -0.24 * armScale, 0.08, mats.hide, geos, -0.35, 0, 0));
    if (isFeathered) {
      // Pennaceous wing feathers along arm
      arm.add(makeCube(0.08, 0.5 * armScale, 0.42, side * 0.06, -0.36 * armScale, -0.12, mats.accent, geos));
    }
    arm.add(makeCube(0.14, 0.24, 0.24, 0, -0.56 * armScale, 0.24, mats.keratin, geos));
    return arm;
  };

  const legL = makeTheropodLeg(-1);
  const legR = makeTheropodLeg(1);
  const armL = makeForearm(-1);
  const armR = makeForearm(1);

  return {
    bones: {
      pelvis,
      torso,
      chest,
      neck,
      head,
      jaw,
      tail1,
      tail2,
      tail3,
      legLThigh: legL.thigh,
      legLShin: legL.shin,
      legLFoot: legL.foot,
      legRThigh: legR.thigh,
      legRShin: legR.shin,
      legRFoot: legR.foot,
      armL,
      armR,
    },
    heightMeters: 3.6,
    basePelvisY,
  };
}

function buildSauropod(
  species: SpeciesEntry,
  mats: SpeciesMaterialBundle,
  geos: THREE.BufferGeometry[],
): Omit<CreatureRig, 'root' | 'species' | 'disposables'> {
  // Normalized base length ~20m (Brachiosaurus / Diplodocus / Camarasaurus / Apatosaurus)
  const isBrachiosaur = species.genus.toLowerCase().includes('brachio');
  const pelvis = new THREE.Group();
  const basePelvisY = 4.2;
  pelvis.position.set(0, basePelvisY, -1.8);

  pelvis.add(makeCube(2.6, 2.4, 2.8, 0, 0.2, 0, mats.hide, geos));

  const torso = new THREE.Group();
  torso.position.set(0, 0.25, 1.4);
  pelvis.add(torso);
  torso.add(makeCube(2.9, 2.8, 3.8, 0, isBrachiosaur ? 0.55 : 0.15, 1.7, mats.hide, geos));
  torso.add(makeCube(2.3, 0.55, 3.4, 0, -1.1, 1.7, mats.belly, geos));

  const chest = new THREE.Group();
  chest.position.set(0, isBrachiosaur ? 0.9 : 0.2, 3.5);
  torso.add(chest);
  chest.add(makeCube(2.4, 2.5, 1.8, 0, 0, 0.5, mats.hide, geos));

  // Long articulated multi-segment sauropod neck
  const neckAngle = isBrachiosaur ? -0.95 : -0.35;
  const neck = new THREE.Group();
  neck.position.set(0, 0.7, 1.1);
  neck.rotation.x = neckAngle;
  chest.add(neck);
  neck.add(makeCube(1.25, 1.35, 3.4, 0, 0, 1.6, mats.hide, geos));

  const neckMid = new THREE.Group();
  neckMid.position.set(0, 0.05, 3.2);
  neckMid.rotation.x = isBrachiosaur ? 0.15 : -0.1;
  neck.add(neckMid);
  neckMid.add(makeCube(0.95, 1.05, 3.2, 0, 0, 1.5, mats.hide, geos));

  const head = new THREE.Group();
  head.position.set(0, 0.1, 3.1);
  head.rotation.x = -neckAngle * 0.85;
  neckMid.add(head);
  head.add(makeCube(0.75, 0.72, 1.15, 0, 0.08, 0.45, mats.hide, geos));
  if (isBrachiosaur) {
    head.add(makeCube(0.42, 0.46, 0.58, 0, 0.48, 0.42, mats.accent, geos)); // domed nasal crest
  }
  addEyes(head, 0.39, 0.2, 0.42, 0.16, mats, geos);

  const jaw = new THREE.Group();
  jaw.position.set(0, -0.22, 0.25);
  head.add(jaw);
  jaw.add(makeCube(0.56, 0.22, 0.88, 0, -0.02, 0.42, mats.belly, geos));

  // Long tapering whip tail
  const tail1 = new THREE.Group();
  tail1.position.set(0, 0.2, -1.35);
  pelvis.add(tail1);
  tail1.add(makeCube(1.45, 1.45, 3.4, 0, -0.05, -1.6, mats.hide, geos));

  const tail2 = new THREE.Group();
  tail2.position.set(0, -0.08, -3.25);
  tail1.add(tail2);
  tail2.add(makeCube(0.86, 0.86, 3.4, 0, -0.05, -1.65, mats.hide, geos));

  const tail3 = new THREE.Group();
  tail3.position.set(0, -0.05, -3.3);
  tail2.add(tail3);
  tail3.add(makeCube(0.36, 0.36, 3.6, 0, -0.02, -1.75, mats.hide, geos));

  // Pillar legs
  const makePillarLeg = (parent: THREE.Group, x: number, y: number, z: number, height: number) => {
    const thigh = new THREE.Group();
    thigh.position.set(x, y, z);
    parent.add(thigh);
    thigh.add(makeCube(0.95, height * 0.52, 1.05, 0, -height * 0.26, 0, mats.hide, geos));
    const shin = new THREE.Group();
    shin.position.set(0, -height * 0.5, 0);
    thigh.add(shin);
    shin.add(makeCube(0.82, height * 0.44, 0.88, 0, -height * 0.22, 0, mats.hide, geos));
    const foot = new THREE.Group();
    foot.position.set(0, -height * 0.44, 0);
    shin.add(foot);
    foot.add(makeCube(0.95, 0.32, 1.05, 0, -0.12, 0.08, mats.keratin, geos));
    return { thigh, shin, foot };
  };

  const legL = makePillarLeg(pelvis, -1.2, -0.4, 0, 3.9);
  const legR = makePillarLeg(pelvis, 1.2, -0.4, 0, 3.9);
  const frontHeight = isBrachiosaur ? 4.85 : 3.95;
  const armL = makePillarLeg(chest, -1.15, -0.4, 0.4, frontHeight);
  const armR = makePillarLeg(chest, 1.15, -0.4, 0.4, frontHeight);

  return {
    bones: {
      pelvis,
      torso,
      chest,
      neck,
      neckMid,
      head,
      jaw,
      tail1,
      tail2,
      tail3,
      legLThigh: legL.thigh,
      legLShin: legL.shin,
      legLFoot: legL.foot,
      legRThigh: legR.thigh,
      legRShin: legR.shin,
      legRFoot: legR.foot,
      armL: armL.thigh,
      armLFore: armL.shin,
      armR: armR.thigh,
      armRFore: armR.shin,
    },
    heightMeters: isBrachiosaur ? 10.5 : 6.8,
    basePelvisY,
  };
}

function buildThyreophoran(
  species: SpeciesEntry,
  mats: SpeciesMaterialBundle,
  geos: THREE.BufferGeometry[],
): Omit<CreatureRig, 'root' | 'species' | 'disposables'> {
  // Normalized base length ~6.5m (Euoplocephalus / Ankylosaurus / Stegosaurus / Kentrosaurus)
  const isStegosaur = species.features.dorsalStyle === 'plates';
  const pelvis = new THREE.Group();
  const basePelvisY = isStegosaur ? 1.72 : 1.08;
  pelvis.position.set(0, basePelvisY, -0.5);

  pelvis.add(makeCube(isStegosaur ? 1.15 : 1.65, 0.92, 1.35, 0, 0.06, 0, mats.hide, geos));

  const torso = new THREE.Group();
  torso.position.set(0, 0.04, 0.65);
  pelvis.add(torso);
  torso.add(
    makeCube(
      isStegosaur ? 1.25 : 1.95,
      isStegosaur ? 1.18 : 0.96,
      1.85,
      0,
      0.06,
      0.78,
      mats.hide,
      geos,
    ),
  );
  torso.add(makeCube(isStegosaur ? 0.95 : 1.5, 0.22, 1.6, 0, -0.44, 0.78, mats.belly, geos));

  if (isStegosaur) {
    // Alternating double row of diamond dorsal plates
    for (let i = 0; i < 5; i++) {
      const side = i % 2 === 0 ? -0.22 : 0.22;
      const plateH = 0.78 - Math.abs(i - 2) * 0.14;
      torso.add(
        makeCube(0.08, plateH, 0.48, side, 0.76 + plateH * 0.35, -0.15 + i * 0.42, mats.accent, geos, 0, 0, side * 0.25),
      );
    }
  } else {
    // Ankylosaur dorsal osteoderm armor rows + lateral flank spikes
    for (let row = 0; row < 4; row++) {
      for (let col = -1; col <= 1; col++) {
        torso.add(
          makeCube(0.32, 0.22, 0.34, col * 0.56, 0.58, 0.15 + row * 0.45, mats.accent, geos),
        );
      }
      // Lateral osteoderm spikes
      torso.add(
        makeCube(0.34, 0.14, 0.18, -1.06, 0.18, 0.15 + row * 0.45, mats.keratin, geos, 0, 0, 0.2),
      );
      torso.add(
        makeCube(0.34, 0.14, 0.18, 1.06, 0.18, 0.15 + row * 0.45, mats.keratin, geos, 0, 0, -0.2),
      );
    }
  }

  const chest = new THREE.Group();
  chest.position.set(0, -0.06, 1.65);
  torso.add(chest);
  chest.add(makeCube(isStegosaur ? 0.95 : 1.48, 0.82, 0.72, 0, 0, 0.22, mats.hide, geos));

  const neck = new THREE.Group();
  neck.position.set(0, 0.04, 0.54);
  chest.add(neck);
  neck.add(makeCube(0.55, 0.48, 0.65, 0, -0.02, 0.24, mats.hide, geos));

  const head = new THREE.Group();
  head.position.set(0, -0.04, 0.55);
  neck.add(head);
  if (isStegosaur) {
    head.add(makeCube(0.34, 0.34, 0.66, 0, 0, 0.26, mats.hide, geos));
    head.add(makeCube(0.24, 0.22, 0.28, 0, -0.04, 0.62, mats.keratin, geos));
    addEyes(head, 0.18, 0.06, 0.24, 0.09, mats, geos);
  } else {
    // Broad armored triangular ankylosaur skull + squamosal horns
    head.add(makeCube(0.78, 0.48, 0.78, 0, 0.02, 0.3, mats.hide, geos));
    head.add(makeCube(0.46, 0.3, 0.32, 0, -0.06, 0.72, mats.keratin, geos));
    head.add(makeCube(0.22, 0.2, 0.34, -0.44, 0.14, -0.04, mats.keratin, geos, 0, -0.35, 0));
    head.add(makeCube(0.22, 0.2, 0.34, 0.44, 0.14, -0.04, mats.keratin, geos, 0, 0.35, 0));
    addEyes(head, 0.4, 0.08, 0.34, 0.1, mats, geos);
  }

  const jaw = new THREE.Group();
  jaw.position.set(0, -0.18, 0.2);
  head.add(jaw);
  jaw.add(makeCube(0.34, 0.14, 0.56, 0, -0.02, 0.28, mats.belly, geos));

  // Tail with Club or Thagomizer
  const tail1 = new THREE.Group();
  tail1.position.set(0, 0.04, -0.66);
  pelvis.add(tail1);
  tail1.add(makeCube(0.66, 0.58, 1.15, 0, -0.02, -0.52, mats.hide, geos));

  const tail2 = new THREE.Group();
  tail2.position.set(0, -0.04, -1.08);
  tail1.add(tail2);
  tail2.add(makeCube(0.44, 0.4, 1.05, 0, 0, -0.5, mats.hide, geos));

  const tail3 = new THREE.Group();
  tail3.position.set(0, 0, -1.0);
  tail2.add(tail3);
  tail3.add(makeCube(0.28, 0.26, 0.85, 0, 0, -0.4, mats.hide, geos));

  if (species.features.tailWeapon === 'club') {
    tail3.add(makeCube(0.68, 0.42, 0.62, 0, 0, -0.82, mats.keratin, geos));
  } else if (species.features.tailWeapon === 'thagomizer') {
    // 4 lethal Stegosaur tail spikes
    tail3.add(makeCube(0.09, 0.72, 0.09, -0.26, 0.24, -0.35, mats.keratin, geos, -0.2, 0, 0.65));
    tail3.add(makeCube(0.09, 0.72, 0.09, 0.26, 0.24, -0.35, mats.keratin, geos, -0.2, 0, -0.65));
    tail3.add(makeCube(0.08, 0.64, 0.08, -0.24, 0.2, -0.68, mats.keratin, geos, -0.25, 0, 0.72));
    tail3.add(makeCube(0.08, 0.64, 0.08, 0.24, 0.2, -0.68, mats.keratin, geos, -0.25, 0, -0.72));
  }

  // Legs
  const hindH = isStegosaur ? 1.62 : 0.96;
  const foreH = isStegosaur ? 1.15 : 0.86;
  const makeArmoredLeg = (parent: THREE.Group, x: number, y: number, z: number, h: number) => {
    const thigh = new THREE.Group();
    thigh.position.set(x, y, z);
    parent.add(thigh);
    thigh.add(makeCube(0.38, h * 0.55, 0.44, 0, -h * 0.27, 0, mats.hide, geos));
    const shin = new THREE.Group();
    shin.position.set(0, -h * 0.52, 0);
    thigh.add(shin);
    shin.add(makeCube(0.32, h * 0.42, 0.34, 0, -h * 0.2, 0, mats.hide, geos));
    const foot = new THREE.Group();
    foot.position.set(0, -h * 0.42, 0);
    shin.add(foot);
    foot.add(makeCube(0.36, 0.14, 0.4, 0, -0.05, 0.06, mats.keratin, geos));
    return { thigh, shin, foot };
  };

  const legL = makeArmoredLeg(pelvis, isStegosaur ? -0.64 : -0.84, -0.1, 0, hindH);
  const legR = makeArmoredLeg(pelvis, isStegosaur ? 0.64 : 0.84, -0.1, 0, hindH);
  const armL = makeArmoredLeg(chest, isStegosaur ? -0.56 : -0.78, -0.16, 0.16, foreH);
  const armR = makeArmoredLeg(chest, isStegosaur ? 0.56 : 0.78, -0.16, 0.16, foreH);

  return {
    bones: {
      pelvis,
      torso,
      chest,
      neck,
      head,
      jaw,
      tail1,
      tail2,
      tail3,
      legLThigh: legL.thigh,
      legLShin: legL.shin,
      legLFoot: legL.foot,
      legRThigh: legR.thigh,
      legRShin: legR.shin,
      legRFoot: legR.foot,
      armL: armL.thigh,
      armLFore: armL.shin,
      armR: armR.thigh,
      armRFore: armR.shin,
    },
    heightMeters: isStegosaur ? 3.0 : 1.9,
    basePelvisY,
  };
}

function buildPterosaur(
  species: SpeciesEntry,
  mats: SpeciesMaterialBundle,
  geos: THREE.BufferGeometry[],
): Omit<CreatureRig, 'root' | 'species' | 'disposables'> {
  // Normalized wingspan ~6.5m (Quetzalcoatlus / Pteranodon / Rhamphorhynchus)
  const pelvis = new THREE.Group();
  const basePelvisY = 1.6;
  pelvis.position.set(0, basePelvisY, 0);

  const torso = new THREE.Group();
  pelvis.add(torso);
  torso.add(makeCube(0.56, 0.46, 1.1, 0, 0, 0, mats.hide, geos));

  const chest = new THREE.Group();
  chest.position.set(0, 0.04, 0.46);
  torso.add(chest);
  chest.add(makeCube(0.62, 0.5, 0.52, 0, 0, 0.12, mats.hide, geos));

  const neck = new THREE.Group();
  neck.position.set(0, 0.12, 0.34);
  chest.add(neck);
  neck.add(makeCube(0.24, 0.24, 0.92, 0, 0.08, 0.42, mats.hide, geos, -0.15, 0, 0));

  const head = new THREE.Group();
  head.position.set(0, 0.16, 0.86);
  neck.add(head);
  head.add(makeCube(0.26, 0.3, 0.48, 0, 0.04, 0.16, mats.hide, geos));
  head.add(makeCube(0.14, 0.16, 1.35, 0, 0.02, 0.96, mats.keratin, geos)); // long pointed beak
  addEyes(head, 0.14, 0.08, 0.22, 0.08, mats, geos);

  if (species.features.crestStyle === 'pterosaur_crest') {
    head.add(makeCube(0.08, 0.34, 1.05, 0, 0.24, -0.26, mats.accent, geos, 0.28, 0, 0));
  }

  const jaw = new THREE.Group();
  jaw.position.set(0, -0.1, 0.26);
  head.add(jaw);
  jaw.add(makeCube(0.12, 0.09, 1.15, 0, -0.02, 0.58, mats.keratin, geos));

  // Swept articulated wings
  const makeWing = (side: -1 | 1) => {
    const inner = new THREE.Group();
    inner.position.set(side * 0.32, 0.08, 0.12);
    chest.add(inner);
    inner.add(makeCube(1.45, 0.1, 0.24, side * 0.72, 0, 0.08, mats.hide, geos));
    inner.add(makeCube(1.45, 0.04, 0.95, side * 0.72, -0.02, -0.35, mats.belly, geos));

    const outer = new THREE.Group();
    outer.position.set(side * 1.44, 0, 0.08);
    inner.add(outer);
    outer.add(makeCube(1.85, 0.07, 0.16, side * 0.92, 0, -0.08, mats.keratin, geos, 0, -side * 0.12, 0));
    outer.add(makeCube(1.85, 0.03, 0.78, side * 0.92, -0.02, -0.45, mats.accent, geos, 0, -side * 0.14, 0));
    return { inner, outer };
  };

  const wingL = makeWing(-1);
  const wingR = makeWing(1);

  const tail1 = new THREE.Group();
  tail1.position.set(0, 0, -0.55);
  pelvis.add(tail1);
  const longTail = species.features.tailWeapon === 'fin';
  tail1.add(makeCube(0.16, 0.16, longTail ? 0.9 : 0.32, 0, 0, longTail ? -0.45 : -0.15, mats.hide, geos));

  const tail2 = new THREE.Group();
  tail2.position.set(0, 0, longTail ? -0.88 : -0.28);
  tail1.add(tail2);
  if (longTail) {
    tail2.add(makeCube(0.1, 0.1, 0.85, 0, 0, -0.42, mats.hide, geos));
  }

  const tail3 = new THREE.Group();
  tail3.position.set(0, 0, longTail ? -0.82 : -0.1);
  tail2.add(tail3);
  if (longTail) {
    tail3.add(makeCube(0.45, 0.05, 0.45, 0, 0, -0.22, mats.accent, geos, 0, Math.PI / 4, 0));
  }

  return {
    bones: {
      pelvis,
      torso,
      chest,
      neck,
      head,
      jaw,
      tail1,
      tail2,
      tail3,
      wingLInner: wingL.inner,
      wingLOuter: wingL.outer,
      wingRInner: wingR.inner,
      wingROuter: wingR.outer,
    },
    heightMeters: 1.5,
    basePelvisY,
  };
}

function buildMarineReptile(
  species: SpeciesEntry,
  mats: SpeciesMaterialBundle,
  geos: THREE.BufferGeometry[],
): Omit<CreatureRig, 'root' | 'species' | 'disposables'> {
  // Normalized base length ~8.0m (Mosasaurus, Plesiosaurus, Elasmosaurus, Dunkleosteus, Archelon)
  const sub = species.features.marineSubType || 'mosasaur';
  const pelvis = new THREE.Group();
  const basePelvisY = 1.0;
  pelvis.position.set(0, basePelvisY, -0.6);

  const isTurtle = sub === 'turtle';
  const isPlesio = sub === 'plesiosaur';
  const isPlacoderm = sub === 'placoderm';

  pelvis.add(makeCube(isTurtle ? 1.8 : 1.05, isTurtle ? 0.65 : 0.92, 1.45, 0, 0, 0, mats.hide, geos));

  const torso = new THREE.Group();
  torso.position.set(0, 0, 0.72);
  pelvis.add(torso);
  torso.add(
    makeCube(
      isTurtle ? 2.25 : 1.28,
      isTurtle ? 0.78 : 1.08,
      isTurtle ? 2.4 : 2.1,
      0,
      0.04,
      0.95,
      isTurtle ? mats.accent : mats.hide,
      geos,
    ),
  );
  torso.add(makeCube(isTurtle ? 1.85 : 1.02, 0.24, 1.9, 0, -0.44, 0.95, mats.belly, geos));

  const chest = new THREE.Group();
  chest.position.set(0, 0, 1.95);
  torso.add(chest);
  chest.add(makeCube(isPlacoderm ? 1.4 : 1.05, isPlacoderm ? 1.15 : 0.88, 0.9, 0, 0, 0.35, isPlacoderm ? mats.accent : mats.hide, geos));

  const neck = new THREE.Group();
  neck.position.set(0, 0.04, 0.76);
  chest.add(neck);
  const neckLen = isPlesio ? 2.4 : 0.55;
  neck.add(makeCube(isPlesio ? 0.42 : 0.76, isPlesio ? 0.42 : 0.72, neckLen, 0, 0, neckLen * 0.48, mats.hide, geos));

  let neckMid: THREE.Group | undefined;
  let headParent: THREE.Group = neck;
  if (isPlesio) {
    neckMid = new THREE.Group();
    neckMid.position.set(0, 0.05, neckLen * 0.95);
    neck.add(neckMid);
    neckMid.add(makeCube(0.34, 0.34, 2.0, 0, 0.05, 0.95, mats.hide, geos));
    headParent = neckMid;
  }

  const head = new THREE.Group();
  head.position.set(0, 0.05, isPlesio ? 1.95 : neckLen * 0.95);
  headParent.add(head);

  if (isPlacoderm) {
    // Dunkleosteus armored bony head shield & shearing jaw blades
    head.add(makeCube(1.18, 0.95, 1.35, 0, 0.08, 0.52, mats.accent, geos));
    head.add(makeCube(0.92, 0.32, 0.42, 0, -0.32, 1.04, mats.keratin, geos));
    addEyes(head, 0.58, 0.22, 0.65, 0.16, mats, geos);
  } else {
    const hLen = isPlesio ? 0.72 : isTurtle ? 0.82 : 1.55;
    head.add(makeCube(isPlesio ? 0.38 : 0.66, isPlesio ? 0.3 : 0.48, hLen, 0, 0.06, hLen * 0.48, mats.hide, geos));
    addEyes(head, isPlesio ? 0.2 : 0.34, 0.14, hLen * 0.35, 0.11, mats, geos);
  }

  const jaw = new THREE.Group();
  jaw.position.set(0, -0.18, 0.25);
  head.add(jaw);
  jaw.add(
    makeCube(
      isPlacoderm ? 0.88 : isPlesio ? 0.32 : 0.52,
      isPlacoderm ? 0.26 : 0.18,
      isPlesio ? 0.64 : 1.25,
      0,
      -0.04,
      isPlesio ? 0.32 : 0.62,
      isPlacoderm ? mats.keratin : mats.belly,
      geos,
    ),
  );

  // Undulating Aquatic Tail + Bilobed Fluke
  const tail1 = new THREE.Group();
  tail1.position.set(0, 0, -0.72);
  pelvis.add(tail1);
  tail1.add(makeCube(0.76, 0.76, isTurtle ? 0.5 : 1.7, 0, 0, isTurtle ? -0.25 : -0.82, mats.hide, geos));

  const tail2 = new THREE.Group();
  tail2.position.set(0, 0, isTurtle ? -0.45 : -1.65);
  tail1.add(tail2);
  tail2.add(makeCube(0.46, 0.54, isTurtle ? 0.35 : 1.65, 0, 0, isTurtle ? -0.15 : -0.8, mats.hide, geos));

  const tail3 = new THREE.Group();
  tail3.position.set(0, 0, isTurtle ? -0.3 : -1.6);
  tail2.add(tail3);
  if (!isTurtle) {
    tail3.add(makeCube(0.18, 1.38, 1.25, 0, 0.1, -0.58, mats.accent, geos));
  }

  // 4 Articulated Flippers / Paddles
  const makeFlipper = (parent: THREE.Group, x: number, z: number, len: number, width: number) => {
    const f = new THREE.Group();
    f.position.set(x, -0.18, z);
    parent.add(f);
    const dir = Math.sign(x);
    f.add(makeCube(len, 0.12, width, dir * len * 0.48, 0, -width * 0.15, mats.hide, geos, 0, -dir * 0.24, 0));
    return f;
  };

  const frontSpan = isTurtle ? 1.8 : isPlesio ? 1.55 : 1.15;
  const flipFL = makeFlipper(chest, isTurtle ? -1.05 : -0.56, 0.35, frontSpan, 0.58);
  const flipFR = makeFlipper(chest, isTurtle ? 1.05 : 0.56, 0.35, frontSpan, 0.58);
  const flipBL = makeFlipper(pelvis, isTurtle ? -0.85 : -0.5, -0.1, frontSpan * 0.8, 0.48);
  const flipBR = makeFlipper(pelvis, isTurtle ? 0.85 : 0.5, -0.1, frontSpan * 0.8, 0.48);

  return {
    bones: {
      pelvis,
      torso,
      chest,
      neck,
      neckMid,
      head,
      jaw,
      tail1,
      tail2,
      tail3,
      flipperFL: flipFL,
      flipperFR: flipFR,
      flipperBL: flipBL,
      flipperBR: flipBR,
    },
    heightMeters: 1.8,
    basePelvisY,
  };
}

function buildMarineInvertebrate(
  species: SpeciesEntry,
  mats: SpeciesMaterialBundle,
  geos: THREE.BufferGeometry[],
): Omit<CreatureRig, 'root' | 'species' | 'disposables'> {
  // Strictly aquatic Paleozoic / Seaway invertebrates (NEVER dinosaur rigs!)
  // Normalized length ~1.0m, scaled by species.lengthMeters (0.35m – 2.8m)
  const sub = species.features.invertebrateSubType || 'trilobite';
  const pelvis = new THREE.Group();
  const basePelvisY = 0.35;
  pelvis.position.set(0, basePelvisY, 0);

  const torso = new THREE.Group();
  pelvis.add(torso);
  const chest = new THREE.Group();
  torso.add(chest);
  const neck = new THREE.Group();
  chest.add(neck);
  const head = new THREE.Group();
  neck.add(head);
  const jaw = new THREE.Group();
  head.add(jaw);
  const tail1 = new THREE.Group();
  pelvis.add(tail1);
  const tail2 = new THREE.Group();
  tail1.add(tail2);
  const tail3 = new THREE.Group();
  tail2.add(tail3);

  const flapsL: THREE.Group[] = [];
  const flapsR: THREE.Group[] = [];
  const tentacles: THREE.Group[] = [];

  if (sub === 'anomalocaris') {
    // Segmented swimming body with undulating lateral flaps, stalked compound eyes, curved frontal appendages, tail fan
    for (let i = 0; i < 6; i++) {
      const zPos = 0.24 - i * 0.13;
      const segW = 0.3 - Math.abs(i - 2) * 0.032;
      torso.add(makeCube(segW, 0.11, 0.12, 0, 0, zPos, i % 2 === 0 ? mats.hide : mats.accent, geos));

      const fL = new THREE.Group();
      fL.position.set(-segW * 0.48, -0.01, zPos);
      fL.add(makeCube(0.22, 0.03, 0.11, -0.1, 0, 0, mats.accent, geos));
      torso.add(fL);
      flapsL.push(fL);

      const fR = new THREE.Group();
      fR.position.set(segW * 0.48, -0.01, zPos);
      fR.add(makeCube(0.22, 0.03, 0.11, 0.1, 0, 0, mats.accent, geos));
      torso.add(fR);
      flapsR.push(fR);
    }

    // Head with stalked emerald/cyan compound eyes + dual curved spiny grasping appendages
    head.position.set(0, 0.01, 0.34);
    head.add(makeCube(0.28, 0.12, 0.18, 0, 0, 0.06, mats.hide, geos));
    // Stalked eyes
    head.add(makeCube(0.12, 0.04, 0.04, -0.16, 0.06, 0.08, mats.hide, geos, 0, 0, -0.35));
    head.add(makeCube(0.12, 0.04, 0.04, 0.16, 0.06, 0.08, mats.hide, geos, 0, 0, 0.35));
    head.add(makeCube(0.08, 0.08, 0.08, -0.23, 0.09, 0.09, mats.eye, geos));
    head.add(makeCube(0.08, 0.08, 0.08, 0.23, 0.09, 0.09, mats.eye, geos));

    // Frontal grasping appendages
    [-1, 1].forEach((side) => {
      const app = new THREE.Group();
      app.position.set(side * 0.1, -0.02, 0.14);
      app.add(makeCube(0.05, 0.05, 0.16, 0, -0.02, 0.08, mats.keratin, geos, 0.35, 0, 0));
      app.add(makeCube(0.04, 0.04, 0.14, 0, -0.09, 0.18, mats.keratin, geos, 0.9, 0, 0));
      head.add(app);
      tentacles.push(app);
    });

    // Three-pair tail fan
    tail1.position.set(0, 0, -0.48);
    tail1.add(makeCube(0.32, 0.03, 0.22, -0.12, 0.05, -0.08, mats.accent, geos, 0.1, 0.4, -0.3));
    tail1.add(makeCube(0.32, 0.03, 0.22, 0.12, 0.05, -0.08, mats.accent, geos, 0.1, -0.4, 0.3));
  } else if (sub === 'trilobite') {
    // Flattened 3-lobed calcified carapace (cephalon, segmented thorax, pygidium)
    head.position.set(0, 0.02, 0.3);
    head.add(makeCube(0.56, 0.12, 0.28, 0, 0, 0.08, mats.hide, geos));
    head.add(makeCube(0.24, 0.16, 0.26, 0, 0.03, 0.06, mats.accent, geos)); // glabella
    // Genal cheek spines
    head.add(makeCube(0.06, 0.04, 0.28, -0.28, -0.02, -0.08, mats.keratin, geos));
    head.add(makeCube(0.06, 0.04, 0.28, 0.28, -0.02, -0.08, mats.keratin, geos));
    addEyes(head, 0.16, 0.08, 0.09, 0.055, mats, geos);

    // 7 thoracic tergites
    for (let i = 0; i < 7; i++) {
      const z = 0.14 - i * 0.085;
      const w = 0.54 - i * 0.03;
      torso.add(makeCube(w, 0.09, 0.075, 0, 0, z, i % 2 === 0 ? mats.hide : mats.belly, geos));
      torso.add(makeCube(0.18, 0.13, 0.075, 0, 0.025, z, mats.accent, geos)); // axial lobe
    }
    // Pygidium tail shield
    tail1.position.set(0, 0, -0.44);
    tail1.add(makeCube(0.34, 0.08, 0.22, 0, -0.01, -0.08, mats.hide, geos));
  } else if (sub === 'orthoceras') {
    // Straight banded conical orthocone shell (backwards) + soft cephalopod head + waving tentacles
    for (let i = 0; i < 7; i++) {
      const radius = Math.max(0.04, 0.22 - i * 0.028);
      const z = 0.16 - i * 0.16;
      torso.add(makeCube(radius * 1.6, radius * 1.6, 0.165, 0, 0, z, i % 2 === 0 ? mats.hide : mats.accent, geos));
    }
    head.position.set(0, 0, 0.26);
    head.add(makeCube(0.28, 0.26, 0.2, 0, 0, 0.08, mats.belly, geos));
    addEyes(head, 0.15, 0.04, 0.1, 0.07, mats, geos);

    // 8 articulated tentacles around mouth
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const t = new THREE.Group();
      t.position.set(Math.cos(ang) * 0.1, Math.sin(ang) * 0.1, 0.18);
      t.add(makeCube(0.045, 0.045, 0.38, 0, 0, 0.18, mats.accent, geos));
      head.add(t);
      tentacles.push(t);
    }
  } else if (sub === 'ammonite') {
    // Iridescent spiral Placenticeras ammonite shell (composed of ribbed Blockbench whorl segments)
    const whorlSegments = 12;
    for (let i = 0; i < whorlSegments; i++) {
      const angle = (i / whorlSegments) * Math.PI * 2.4;
      const rad = 0.1 + (i / whorlSegments) * 0.3;
      const thick = 0.08 + (i / whorlSegments) * 0.16;
      torso.add(
        makeCube(
          thick * 0.9,
          thick * 1.15,
          thick * 1.25,
          0,
          Math.sin(angle) * rad,
          -Math.cos(angle) * rad,
          i % 2 === 0 ? mats.hide : mats.accent,
          geos,
          angle,
          0,
          0,
        ),
      );
    }
    head.position.set(0, -0.18, 0.34);
    head.add(makeCube(0.22, 0.22, 0.18, 0, 0, 0.06, mats.belly, geos));
    addEyes(head, 0.12, 0.04, 0.08, 0.06, mats, geos);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const t = new THREE.Group();
      t.position.set(Math.cos(ang) * 0.08, Math.sin(ang) * 0.08, 0.14);
      t.add(makeCube(0.038, 0.038, 0.28, 0, 0, 0.14, mats.accent, geos));
      head.add(t);
      tentacles.push(t);
    }
  } else {
    // Eurypterid sea scorpion (carapace + broad swimming paddles + segmented abdomen + telson spike)
    head.position.set(0, 0.02, 0.28);
    head.add(makeCube(0.36, 0.12, 0.28, 0, 0, 0.08, mats.hide, geos));
    addEyes(head, 0.1, 0.07, 0.12, 0.045, mats, geos);
    // Broad 6th-pair swimming paddles
    const pL = new THREE.Group();
    pL.position.set(-0.18, -0.02, 0.16);
    pL.add(makeCube(0.36, 0.03, 0.14, -0.16, 0, -0.04, mats.accent, geos, 0, 0.25, 0));
    torso.add(pL);
    flapsL.push(pL);
    const pR = new THREE.Group();
    pR.position.set(0.18, -0.02, 0.16);
    pR.add(makeCube(0.36, 0.03, 0.14, 0.16, 0, -0.04, mats.accent, geos, 0, -0.25, 0));
    torso.add(pR);
    flapsR.push(pR);

    for (let i = 0; i < 5; i++) {
      const w = 0.34 - i * 0.045;
      torso.add(makeCube(w, 0.1, 0.11, 0, 0, 0.12 - i * 0.11, mats.hide, geos));
    }
    tail1.position.set(0, 0, -0.4);
    tail1.add(makeCube(0.14, 0.08, 0.26, 0, 0, -0.12, mats.hide, geos));
    tail2.position.set(0, 0, -0.24);
    tail2.add(makeCube(0.06, 0.05, 0.34, 0, 0, -0.16, mats.keratin, geos)); // telson spike
  }

  return {
    bones: {
      pelvis,
      torso,
      chest,
      neck,
      head,
      jaw,
      tail1,
      tail2,
      tail3,
      flapsL,
      flapsR,
      tentacles,
    },
    heightMeters: 0.45,
    basePelvisY,
  };
}

export function createCreatureRig(species: SpeciesEntry): CreatureRig {
  const root = new THREE.Group();
  root.name = `creature_${species.id}`;
  const geometries: THREE.BufferGeometry[] = [];
  const customMaterials: THREE.Material[] = [];
  const customTextures: THREE.Texture[] = [];

  // If this species carries a real imported .bbmodel JSON, render it directly!
  if (species.isCustomBbmodel && species.bbmodelJson) {
    try {
      const parsed = parseBbmodelJson(species.bbmodelJson, species.lengthMeters);
      root.add(parsed.root);
      customMaterials.push(...parsed.materials);
      customTextures.push(...parsed.textures);
      const dummy = new THREE.Group();
      const pelvis = parsed.bones.pelvis || parsed.bones.body || parsed.bones.root || parsed.root;
      return {
        root,
        species,
        bones: {
          pelvis,
          torso: parsed.bones.torso || parsed.bones.body || dummy,
          chest: parsed.bones.chest || dummy,
          neck: parsed.bones.neck || dummy,
          head: parsed.bones.head || dummy,
          jaw: parsed.bones.jaw || dummy,
          tail1: parsed.bones.tail || parsed.bones.tail_01 || dummy,
          tail2: parsed.bones.tail_02 || dummy,
          tail3: parsed.bones.tail_03 || dummy,
        },
        heightMeters: Math.max(1, species.lengthMeters * 0.4),
        basePelvisY: pelvis.position.y,
        disposables: { geometries, materials: customMaterials, textures: customTextures },
      };
    } catch {
      // Fall through cleanly to procedural Blockbench rig if JSON was malformed
    }
  }

  const mats = AssetCache.getSpeciesMaterials(species);

  let built: Omit<CreatureRig, 'root' | 'species' | 'disposables'>;
  let referenceLength = 5.0;

  switch (species.rigTemplate) {
    case 'ceratopsian':
      built = buildCeratopsian(species, mats, geometries);
      referenceLength = 5.2;
      break;
    case 'ornithopod':
      built = buildOrnithopod(species, mats, geometries);
      referenceLength = 8.8;
      break;
    case 'theropod':
      built = buildTheropod(species, mats, geometries);
      referenceLength = 8.8;
      break;
    case 'sauropod':
      built = buildSauropod(species, mats, geometries);
      referenceLength = 21.0;
      break;
    case 'thyreophoran':
      built = buildThyreophoran(species, mats, geometries);
      referenceLength = 6.5;
      break;
    case 'pterosaur':
      built = buildPterosaur(species, mats, geometries);
      referenceLength = 6.5;
      break;
    case 'marine_reptile':
      built = buildMarineReptile(species, mats, geometries);
      referenceLength = 8.2;
      break;
    case 'marine_invertebrate':
      built = buildMarineInvertebrate(species, mats, geometries);
      referenceLength = 1.0;
      break;
  }

  const scaleFactor = THREE.MathUtils.clamp(
    species.lengthMeters / referenceLength,
    0.18,
    3.2,
  );

  // Wrap rig inside inner scale holder so 1 Three.js unit = 1 meter accurately
  const scaleGroup = new THREE.Group();
  scaleGroup.add(built.bones.pelvis);
  scaleGroup.scale.setScalar(scaleFactor);

  // Align lowest foot/belly point to Y = 0 on land creatures so nothing floats
  if (species.habitat === 'terrestrial') {
    scaleGroup.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(scaleGroup);
    if (!box.isEmpty()) {
      scaleGroup.position.y = -box.min.y;
    }
  }

  root.add(scaleGroup);

  return {
    root,
    species,
    bones: built.bones,
    heightMeters: built.heightMeters * scaleFactor,
    basePelvisY: built.basePelvisY,
    disposables: {
      geometries,
      materials: customMaterials,
      textures: customTextures,
    },
  };
}

export function disposeCreatureRig(rig: CreatureRig): void {
  for (const g of rig.disposables.geometries) {
    g.dispose();
  }
  for (const m of rig.disposables.materials) {
    m.dispose();
  }
  for (const t of rig.disposables.textures) {
    t.dispose();
  }
  // Note: shared AssetCache materials are intentionally preserved across creature instances!
}
