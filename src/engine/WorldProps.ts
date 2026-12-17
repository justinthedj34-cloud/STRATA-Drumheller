import * as THREE from 'three';
import type { EraId } from '../types/paleo';
import { ERAS } from '../data/drumhellerSpecies';
import { getTerrainHeight } from './TerrainNoise';

export interface WorldLandmarks {
  root: THREE.Group;
  crashBeaconPos: THREE.Vector3 | null;
  portalPos: THREE.Vector3;
  portalRing: THREE.Mesh;
  smokePuffs: THREE.Mesh[];
  beaconLight: THREE.Mesh | null;
  dispose: () => void;
}

export interface ExplorerRig {
  root: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  scannerBeam: THREE.Mesh;
  dispose: () => void;
}

/**
 * Builds the smoldering bush-plane crash site (on Drumheller cliff edge) +
 * the Geological Strata Rift Portal for the active era.
 */
export function buildWorldLandmarks(era: EraId): WorldLandmarks {
  const root = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const smokePuffs: THREE.Mesh[] = [];
  let crashBeaconPos: THREE.Vector3 | null = null;
  let beaconLight: THREE.Mesh | null = null;

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  // 1. Opening Story Hook: Bush-Plane Wreckage perched on the Drumheller badlands cliff edge
  if (era === 'drumheller_park') {
    const wx = -7.5;
    const wz = -5.5;
    const wy = getTerrainHeight(era, wx, wz);

    const wreck = new THREE.Group();
    wreck.position.set(wx, wy, wz);
    wreck.rotation.y = 0.65;

    const fuselageCream = trackMat(
      new THREE.MeshStandardMaterial({ color: '#ddd5c2', roughness: 0.55, metalness: 0.35 }),
    );
    const wingRed = trackMat(
      new THREE.MeshStandardMaterial({ color: '#a83424', roughness: 0.48, metalness: 0.25 }),
    );
    const charredMetal = trackMat(
      new THREE.MeshStandardMaterial({ color: '#2b2826', roughness: 0.72, metalness: 0.65 }),
    );
    const glassMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#20313b',
        roughness: 0.12,
        metalness: 0.85,
      }),
    );
    const crateYellow = trackMat(
      new THREE.MeshStandardMaterial({ color: '#c78a28', roughness: 0.75, metalness: 0.08 }),
    );
    const beaconMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#ff8a24',
        emissive: '#ff6610',
        emissiveIntensity: 1.2,
        roughness: 0.25,
      }),
    );

    // Main fuselage cabin pitched nose-down into the ochre ridge
    const cabin = new THREE.Group();
    cabin.position.set(0, 1.05, 0);
    cabin.rotation.set(0.18, 0, -0.22);
    wreck.add(cabin);

    const bodyMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.55, 1.4, 3.6)), fuselageCream);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    cabin.add(bodyMesh);

    const stripe = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.6, 0.28, 3.62)), wingRed);
    stripe.position.y = -0.15;
    cabin.add(stripe);

    // Cracked cockpit windshield
    const cockpit = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.42, 0.62, 0.95)), glassMat);
    cockpit.position.set(0, 0.35, 1.2);
    cabin.add(cockpit);

    // Engine cowling + bent 2-blade propeller
    const nose = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.18, 1.05, 1.15)), charredMetal);
    nose.position.set(0, -0.12, 2.3);
    nose.castShadow = true;
    cabin.add(nose);

    const prop1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 1.75, 0.06)), charredMetal);
    prop1.position.set(0, -0.1, 2.95);
    prop1.rotation.z = 0.45;
    prop1.rotation.x = 0.22; // bent on impact
    cabin.add(prop1);

    // High bush-plane wings (one cracked downward)
    const wingL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.4, 0.16, 1.45)), wingRed);
    wingL.position.set(-2.6, 0.72, 0.3);
    wingL.rotation.z = 0.14;
    wingL.castShadow = true;
    cabin.add(wingL);

    const wingR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.2, 0.16, 1.45)), wingRed);
    wingR.position.set(2.55, 0.55, 0.3);
    wingR.rotation.z = -0.28;
    wingR.castShadow = true;
    cabin.add(wingR);

    // Tail boom & vertical stabilizer
    const tailBoom = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.75, 0.72, 2.8)), fuselageCream);
    tailBoom.position.set(0, 0.1, -3.1);
    tailBoom.castShadow = true;
    cabin.add(tailBoom);

    const tailFin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 1.45, 1.1)), wingRed);
    tailFin.position.set(0, 0.95, -4.1);
    tailFin.castShadow = true;
    cabin.add(tailFin);

    // Scattered field crates & interactive Emergency Research Beacon
    const crate1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.95, 0.6, 0.65)), crateYellow);
    crate1.position.set(2.8, 0.3, 1.9);
    crate1.rotation.y = 0.4;
    crate1.castShadow = true;
    wreck.add(crate1);

    const crate2 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.75, 0.52, 0.55)), crateYellow);
    crate2.position.set(3.4, 0.26, 0.8);
    crate2.rotation.y = -0.6;
    crate2.castShadow = true;
    wreck.add(crate2);

    const beaconPost = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.14, 1.1, 6)), charredMetal);
    beaconPost.position.set(2.6, 0.55, 2.8);
    wreck.add(beaconPost);

    beaconLight = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.22, 0)), beaconMat);
    beaconLight.position.set(2.6, 1.25, 2.8);
    wreck.add(beaconLight);

    // Smoldering rising smoke puffs above cowling
    const smokeMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#4f4a45',
        roughness: 1,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      }),
    );
    const puffGeo = trackGeo(new THREE.DodecahedronGeometry(0.65, 0));
    for (let i = 0; i < 6; i++) {
      const puff = new THREE.Mesh(puffGeo, smokeMat);
      puff.position.set(0.3, 1.4 + i * 0.9, 2.2);
      puff.userData.offset = i / 6;
      wreck.add(puff);
      smokePuffs.push(puff);
    }

    root.add(wreck);
    wreck.updateMatrixWorld(true);
    crashBeaconPos = new THREE.Vector3();
    beaconLight.getWorldPosition(crashBeaconPos);
  }

  // 2. Geological Strata Rift Portal
  const cfg = ERAS[era];
  const [px, pz] = cfg.portalPosition;
  const py = Math.max(getTerrainHeight(era, px, pz), cfg.waterLevel + 0.1);
  const portalPos = new THREE.Vector3(px, py, pz);

  const portalGroup = new THREE.Group();
  portalGroup.position.copy(portalPos);

  const stoneMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#6b4d37', roughness: 0.88, metalness: 0.08 }),
  );
  const portalCoreMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: cfg.accentHex,
      emissive: cfg.accentHex,
      emissiveIntensity: 0.85,
      roughness: 0.2,
      metalness: 0.35,
      transparent: true,
      opacity: 0.85,
    }),
  );

  // Twin standing sedimentary monoliths + lintel arch
  const pillarGeo = trackGeo(new THREE.BoxGeometry(1.1, 5.2, 1.2));
  const leftPillar = new THREE.Mesh(pillarGeo, stoneMat);
  leftPillar.position.set(-2.3, 2.6, 0);
  leftPillar.castShadow = true;
  portalGroup.add(leftPillar);

  const rightPillar = new THREE.Mesh(pillarGeo, stoneMat);
  rightPillar.position.set(2.3, 2.6, 0);
  rightPillar.castShadow = true;
  portalGroup.add(rightPillar);

  const lintel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.2, 1.0, 1.45)), stoneMat);
  lintel.position.set(0, 5.4, 0);
  lintel.castShadow = true;
  portalGroup.add(lintel);

  const portalRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(1.65, 0.18, 8, 24)),
    portalCoreMat,
  );
  portalRing.position.set(0, 2.75, 0);
  portalGroup.add(portalRing);

  const portalDisc = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(1.5, 24)),
    trackMat(
      new THREE.MeshBasicMaterial({
        color: cfg.accentHex,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    ),
  );
  portalDisc.position.set(0, 2.75, 0);
  portalGroup.add(portalDisc);

  root.add(portalGroup);

  return {
    root,
    crashBeaconPos,
    portalPos,
    portalRing,
    smokePuffs,
    beaconLight,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

/**
 * Builds the third-person Blockbench-style Paleontologist Field Explorer avatar (1.75m tall).
 */
export function buildExplorerRig(): ExplorerRig {
  const root = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const g = <T extends THREE.BufferGeometry>(geo: T): T => {
    geos.push(geo);
    return geo;
  };
  const m = <T extends THREE.Material>(mat: T): T => {
    mats.push(mat);
    return mat;
  };

  const jacketMat = m(new THREE.MeshStandardMaterial({ color: '#9c7c4e', roughness: 0.85 }));
  const pantsMat = m(new THREE.MeshStandardMaterial({ color: '#45423c', roughness: 0.9 }));
  const skinMat = m(new THREE.MeshStandardMaterial({ color: '#d6a47e', roughness: 0.72 }));
  const hatMat = m(new THREE.MeshStandardMaterial({ color: '#6b4f32', roughness: 0.88 }));
  const packMat = m(new THREE.MeshStandardMaterial({ color: '#4d5c40', roughness: 0.84 }));
  const bootMat = m(new THREE.MeshStandardMaterial({ color: '#332820', roughness: 0.65 }));
  const scannerMat = m(
    new THREE.MeshStandardMaterial({
      color: '#2e353b',
      emissive: '#38c9b0',
      emissiveIntensity: 0.4,
      roughness: 0.3,
      metalness: 0.5,
    }),
  );

  // Torso + field pack
  const torso = new THREE.Mesh(g(new THREE.BoxGeometry(0.46, 0.58, 0.28)), jacketMat);
  torso.position.set(0, 1.08, 0);
  torso.castShadow = true;
  root.add(torso);

  const pack = new THREE.Mesh(g(new THREE.BoxGeometry(0.36, 0.46, 0.2)), packMat);
  pack.position.set(0, 1.1, -0.22);
  pack.castShadow = true;
  root.add(pack);

  // Head + wide-brim badlands expedition hat
  const head = new THREE.Mesh(g(new THREE.BoxGeometry(0.28, 0.28, 0.28)), skinMat);
  head.position.set(0, 1.52, 0);
  head.castShadow = true;
  root.add(head);

  const hatBrim = new THREE.Mesh(g(new THREE.BoxGeometry(0.54, 0.05, 0.54)), hatMat);
  hatBrim.position.set(0, 1.66, 0);
  hatBrim.castShadow = true;
  root.add(hatBrim);

  const hatCrown = new THREE.Mesh(g(new THREE.BoxGeometry(0.3, 0.14, 0.3)), hatMat);
  hatCrown.position.set(0, 1.74, 0);
  hatCrown.castShadow = true;
  root.add(hatCrown);

  // Articulated legs
  const makeLeg = (x: number) => {
    const leg = new THREE.Group();
    leg.position.set(x, 0.78, 0);
    const upper = new THREE.Mesh(g(new THREE.BoxGeometry(0.18, 0.62, 0.18)), pantsMat);
    upper.position.y = -0.31;
    upper.castShadow = true;
    leg.add(upper);
    const boot = new THREE.Mesh(g(new THREE.BoxGeometry(0.2, 0.18, 0.26)), bootMat);
    boot.position.set(0, -0.69, 0.04);
    boot.castShadow = true;
    leg.add(boot);
    root.add(leg);
    return leg;
  };
  const legL = makeLeg(-0.12);
  const legR = makeLeg(0.12);

  // Articulated arms (right hand carries the Bio-Scanner)
  const makeArm = (x: number, hasScanner: boolean) => {
    const arm = new THREE.Group();
    arm.position.set(x, 1.32, 0);
    const sleeve = new THREE.Mesh(g(new THREE.BoxGeometry(0.15, 0.52, 0.15)), jacketMat);
    sleeve.position.y = -0.24;
    sleeve.castShadow = true;
    arm.add(sleeve);
    if (hasScanner) {
      const device = new THREE.Mesh(g(new THREE.BoxGeometry(0.1, 0.12, 0.24)), scannerMat);
      device.position.set(0, -0.48, 0.12);
      arm.add(device);
    }
    root.add(arm);
    return arm;
  };
  const armL = makeArm(-0.32, false);
  const armR = makeArm(0.32, true);

  // Diegetic holographic bio-scanner cone beam (visible when holding E)
  const beamGeo = g(new THREE.ConeGeometry(1.1, 6.5, 16, 1, true));
  beamGeo.rotateX(-Math.PI / 2);
  beamGeo.translate(0, 0, 3.35);
  const beamMat = m(
    new THREE.MeshBasicMaterial({
      color: '#42e0c4',
      transparent: true,
      opacity: 0.2,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const scannerBeam = new THREE.Mesh(beamGeo, beamMat);
  scannerBeam.position.set(0.32, 1.15, 0.25);
  scannerBeam.visible = false;
  root.add(scannerBeam);

  return {
    root,
    legL,
    legR,
    armL,
    armR,
    scannerBeam,
    dispose: () => {
      geos.forEach((geo) => geo.dispose());
      mats.forEach((mat) => mat.dispose());
    },
  };
}
