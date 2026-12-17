import * as THREE from 'three';
import type { EraId } from '../types/paleo';
import { ERAS } from '../data/drumhellerSpecies';
import { AssetCache } from './AssetCache';
import { getTerrainHeight, getTerrainSlope } from './TerrainNoise';

export const CHUNK_SIZE = 64;
export const CHUNK_SEGMENTS = 28;
export const ACTIVE_RADIUS = 2; // 5x5 grid around player

export interface FossilNodeRecord {
  id: string;
  position: THREE.Vector3;
  mesh: THREE.Group;
  excavated: boolean;
}

interface LoadedChunk {
  key: string;
  cx: number;
  cz: number;
  group: THREE.Group;
  disposables: THREE.BufferGeometry[];
  fossils: FossilNodeRecord[];
}

function seededChunkRand(cx: number, cz: number, salt: number): () => number {
  let s = (Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663) ^ Math.imul(salt, 83492791)) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class ChunkManager {
  private scene: THREE.Scene;
  private era: EraId;
  private chunks = new Map<string, LoadedChunk>();
  private terrainMat: THREE.MeshStandardMaterial;
  private waterMesh: THREE.Mesh | null = null;
  private excavatedIds: Set<string>;
  private lastCenterCx = Number.NaN;
  private lastCenterCz = Number.NaN;

  // Shared prototype geometries for InstancedMesh flora (created once, never duplicated per chunk)
  private sharedGeos: {
    redwoodTrunk: THREE.BufferGeometry;
    redwoodCrown: THREE.BufferGeometry;
    fernStem: THREE.BufferGeometry;
    fernFrond: THREE.BufferGeometry;
    horsetail: THREE.BufferGeometry;
    sageBush: THREE.BufferGeometry;
    hoodooColumn: THREE.BufferGeometry;
    hoodooCap: THREE.BufferGeometry;
    kelpBlade: THREE.BufferGeometry;
    coralMound: THREE.BufferGeometry;
    fossilRock: THREE.BufferGeometry;
    fossilAmber: THREE.BufferGeometry;
  };

  constructor(scene: THREE.Scene, era: EraId, excavatedIds: string[]) {
    this.scene = scene;
    this.era = era;
    this.excavatedIds = new Set(excavatedIds);

    this.terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.03,
      flatShading: false,
    });

    // Build shared reusable flora geometries pivoted at bottom-center (Y = 0)
    const redwoodTrunk = new THREE.CylinderGeometry(0.28, 0.56, 8.5, 7);
    redwoodTrunk.translate(0, 4.25, 0);

    const redwoodCrown = new THREE.ConeGeometry(2.6, 8.2, 7);
    redwoodCrown.translate(0, 8.4, 0);

    const fernStem = new THREE.CylinderGeometry(0.14, 0.22, 2.2, 6);
    fernStem.translate(0, 1.1, 0);

    const fernFrond = new THREE.ConeGeometry(1.75, 1.35, 6);
    fernFrond.scale(1, -0.75, 1);
    fernFrond.translate(0, 2.45, 0);

    const horsetail = new THREE.CylinderGeometry(0.05, 0.08, 1.7, 5);
    horsetail.translate(0, 0.85, 0);

    const sageBush = new THREE.DodecahedronGeometry(0.75, 0);
    sageBush.scale(1.25, 0.65, 1.25);
    sageBush.translate(0, 0.36, 0);

    const hoodooColumn = new THREE.CylinderGeometry(0.75, 1.25, 5.4, 7);
    hoodooColumn.translate(0, 2.7, 0);

    const hoodooCap = new THREE.CylinderGeometry(1.9, 1.15, 1.2, 7);
    hoodooCap.translate(0, 5.7, 0);

    const kelpBlade = new THREE.BoxGeometry(0.28, 4.2, 0.06, 1, 6, 1);
    kelpBlade.translate(0, 2.1, 0);

    const coralMound = new THREE.DodecahedronGeometry(0.95, 1);
    coralMound.scale(1.2, 0.72, 1.1);
    coralMound.translate(0, 0.4, 0);

    const fossilRock = new THREE.DodecahedronGeometry(0.95, 0);
    fossilRock.scale(1.2, 0.65, 1.0);
    fossilRock.translate(0, 0.28, 0);

    const fossilAmber = new THREE.OctahedronGeometry(0.46, 0);
    fossilAmber.translate(0, 0.72, 0);

    this.sharedGeos = {
      redwoodTrunk,
      redwoodCrown,
      fernStem,
      fernFrond,
      horsetail,
      sageBush,
      hoodooColumn,
      hoodooCap,
      kelpBlade,
      coralMound,
      fossilRock,
      fossilAmber,
    };

    this.createWaterPlane();
  }

  private createWaterPlane(): void {
    const cfg = ERAS[this.era];
    const waterGeo = new THREE.PlaneGeometry(520, 520, 1, 1);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(cfg.waterColor),
      roughness: 0.16,
      metalness: 0.28,
      transparent: true,
      opacity: this.era === 'bearpaw_sea' ? 0.74 : 0.82,
    });
    this.waterMesh = new THREE.Mesh(waterGeo, waterMat);
    this.waterMesh.position.y = cfg.waterLevel;
    this.waterMesh.receiveShadow = true;
    this.scene.add(this.waterMesh);
  }

  public setEra(newEra: EraId, excavatedIds: string[]): void {
    this.flushWorld();
    this.era = newEra;
    this.excavatedIds = new Set(excavatedIds);
    this.lastCenterCx = Number.NaN;
    this.lastCenterCz = Number.NaN;
    this.createWaterPlane();
  }

  public markFossilExcavated(fossilId: string): void {
    this.excavatedIds.add(fossilId);
    this.chunks.forEach((chunk) => {
      chunk.fossils.forEach((f) => {
        if (f.id === fossilId && !f.excavated) {
          f.excavated = true;
          // Remove glowing amber gem after excavation, leaving opened sandstone matrix
          const gem = f.mesh.getObjectByName('amber_gem');
          if (gem) gem.visible = false;
        }
      });
    });
  }

  public update(playerX: number, playerZ: number): void {
    if (this.waterMesh) {
      this.waterMesh.position.x = playerX;
      this.waterMesh.position.z = playerZ;
    }

    const cx = Math.floor(playerX / CHUNK_SIZE);
    const cz = Math.floor(playerZ / CHUNK_SIZE);
    if (cx === this.lastCenterCx && cz === this.lastCenterCz) return;
    this.lastCenterCx = cx;
    this.lastCenterCz = cz;

    const keepKeys = new Set<string>();
    for (let dz = -ACTIVE_RADIUS; dz <= ACTIVE_RADIUS; dz++) {
      for (let dx = -ACTIVE_RADIUS; dx <= ACTIVE_RADIUS; dx++) {
        const ncx = cx + dx;
        const ncz = cz + dz;
        const key = `${ncx},${ncz}`;
        keepKeys.add(key);
        if (!this.chunks.has(key)) {
          this.loadChunk(ncx, ncz, key);
        }
      }
    }

    // Strict disposal of out-of-range chunks so RAM stays flat
    for (const [key, chunk] of this.chunks.entries()) {
      if (!keepKeys.has(key)) {
        this.disposeChunk(chunk);
        this.chunks.delete(key);
      }
    }
  }

  public getNearbyFossil(
    playerPos: THREE.Vector3,
    maxDist = 5.0,
  ): FossilNodeRecord | null {
    let best: FossilNodeRecord | null = null;
    let bestDist = maxDist;
    this.chunks.forEach((chunk) => {
      for (const f of chunk.fossils) {
        if (f.excavated) continue;
        const d = f.position.distanceTo(playerPos);
        if (d < bestDist) {
          bestDist = d;
          best = f;
        }
      }
    });
    return best;
  }

  private loadChunk(cx: number, cz: number, key: string): void {
    const group = new THREE.Group();
    const originX = cx * CHUNK_SIZE;
    const originZ = cz * CHUNK_SIZE;
    const disposables: THREE.BufferGeometry[] = [];
    const cfg = ERAS[this.era];
    const floraMats = AssetCache.getFloraMaterials();

    // 1. Build Chunk Terrain BufferGeometry with Sedimentary Strata Vertex Colors
    const geo = new THREE.PlaneGeometry(
      CHUNK_SIZE,
      CHUNK_SIZE,
      CHUNK_SEGMENTS,
      CHUNK_SEGMENTS,
    );
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);

    const cLow = new THREE.Color(cfg.terrainPalette.sedimentLow);
    const cMid = new THREE.Color(cfg.terrainPalette.sedimentMid);
    const cHigh = new THREE.Color(cfg.terrainPalette.sedimentHigh);
    const cIron = new THREE.Color(cfg.terrainPalette.ironstoneBand);
    const cGrass = new THREE.Color(cfg.terrainPalette.grassOrMoss);
    const cRiver = new THREE.Color(cfg.terrainPalette.riverbed);
    const tmpCol = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i);
      const wx = originX + CHUNK_SIZE * 0.5 + lx;
      const wz = originZ + CHUNK_SIZE * 0.5 + lz;
      const h = getTerrainHeight(this.era, wx, wz);
      pos.setY(i, h);

      const slope = getTerrainSlope(this.era, wx, wz);

      // Sedimentary horizontal strata bands + lush floodplain grass + wet riverbed silt
      if (h < cfg.waterLevel + 0.4) {
        tmpCol.copy(cRiver);
      } else {
        const bandPhase = Math.sin(h * 1.45 + Math.sin(wx * 0.05) * 0.4);
        if (bandPhase > 0.72) {
          tmpCol.copy(cIron);
        } else if (h < cfg.waterLevel + 4.0) {
          tmpCol.copy(cLow).lerp(cMid, THREE.MathUtils.clamp((h - cfg.waterLevel) / 4.0, 0, 1));
        } else {
          tmpCol.copy(cMid).lerp(cHigh, THREE.MathUtils.clamp((h - cfg.waterLevel - 4.0) / 10.0, 0, 1));
        }

        // Gentle slopes receive vegetation tint (sage, fern floor, or coastal moss)
        if (slope < 0.34 && h > cfg.waterLevel + 0.5 && h < cfg.waterLevel + 9.5) {
          const grassBlend = (1 - slope / 0.34) * (this.era === 'horseshoe_canyon' ? 0.8 : 0.55);
          tmpCol.lerp(cGrass, grassBlend);
        }
      }

      colors[i * 3] = tmpCol.r;
      colors[i * 3 + 1] = tmpCol.g;
      colors[i * 3 + 2] = tmpCol.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    disposables.push(geo);

    const terrainMesh = new THREE.Mesh(geo, this.terrainMat);
    terrainMesh.position.set(originX + CHUNK_SIZE * 0.5, 0, originZ + CHUNK_SIZE * 0.5);
    terrainMesh.receiveShadow = true;
    group.add(terrainMesh);

    // 2. Deterministic Instanced Flora & Hoodoos per Chunk
    const rand = seededChunkRand(cx, cz, this.era.length * 97);
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();

    const treeMatrices: THREE.Matrix4[] = [];
    const fernMatrices: THREE.Matrix4[] = [];
    const reedMatrices: THREE.Matrix4[] = [];
    const sageMatrices: THREE.Matrix4[] = [];
    const hoodooMatrices: THREE.Matrix4[] = [];
    const kelpMatrices: THREE.Matrix4[] = [];
    const coralMatrices: THREE.Matrix4[] = [];

    const samples = this.era === 'bearpaw_sea' ? 42 : 52;
    for (let i = 0; i < samples; i++) {
      const wx = originX + rand() * CHUNK_SIZE;
      const wz = originZ + rand() * CHUNK_SIZE;
      // Keep crash-site clearing around (0, 0) open
      if (Math.hypot(wx, wz) < 13) continue;

      const h = getTerrainHeight(this.era, wx, wz);
      const slope = getTerrainSlope(this.era, wx, wz);
      const scaleVar = 0.85 + rand() * 0.35;

      dummy.position.set(wx, h - 0.12, wz);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.setScalar(scaleVar);
      dummy.updateMatrix();

      if (h < cfg.waterLevel - 1.2) {
        if (this.era === 'bearpaw_sea') {
          if (rand() < 0.62) {
            kelpMatrices.push(dummy.matrix.clone());
          } else {
            coralMatrices.push(dummy.matrix.clone());
          }
        }
        continue;
      }

      // Near shoreline: horsetails & river reeds
      if (h >= cfg.waterLevel - 0.15 && h <= cfg.waterLevel + 1.4 && slope < 0.5) {
        reedMatrices.push(dummy.matrix.clone());
        continue;
      }

      if (slope > 0.6) continue;

      const r = rand();
      if (this.era === 'drumheller_park') {
        if (h > cfg.waterLevel + 7.2 && r < 0.28) {
          hoodooMatrices.push(dummy.matrix.clone());
        } else if (r < 0.25 && h < cfg.waterLevel + 6.5) {
          treeMatrices.push(dummy.matrix.clone());
        } else if (r < 0.55) {
          fernMatrices.push(dummy.matrix.clone());
        } else {
          sageMatrices.push(dummy.matrix.clone());
        }
      } else if (this.era === 'horseshoe_canyon') {
        if (r < 0.45) {
          treeMatrices.push(dummy.matrix.clone());
        } else if (r < 0.82) {
          fernMatrices.push(dummy.matrix.clone());
        } else {
          sageMatrices.push(dummy.matrix.clone());
        }
      } else if (this.era === 'morrison_jurassic') {
        if (r < 0.34) {
          treeMatrices.push(dummy.matrix.clone());
        } else if (r < 0.72) {
          fernMatrices.push(dummy.matrix.clone());
        } else {
          sageMatrices.push(dummy.matrix.clone());
        }
      } else {
        // Bearpaw coastal sandbars: sparse cycads & coastal scrub
        if (r < 0.45) fernMatrices.push(dummy.matrix.clone());
        else sageMatrices.push(dummy.matrix.clone());
      }
    }

    const addInstanced = (
      protoGeo: THREE.BufferGeometry,
      mat: THREE.Material,
      matsList: THREE.Matrix4[],
      baseTintHex: string,
      castShadow = false,
    ) => {
      if (matsList.length === 0) return;
      const im = new THREE.InstancedMesh(protoGeo, mat, matsList.length);
      im.castShadow = castShadow;
      im.receiveShadow = true;
      im.frustumCulled = false;
      for (let i = 0; i < matsList.length; i++) {
        im.setMatrixAt(i, matsList[i]);
        tint.set(baseTintHex).offsetHSL((rand() - 0.5) * 0.04, 0, (rand() - 0.5) * 0.12);
        im.setColorAt(i, tint);
      }
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      group.add(im);
    };

    // Dawn Redwoods / Conifers (2-part: bark trunk + foliage crown)
    addInstanced(this.sharedGeos.redwoodTrunk, floraMats.bark, treeMatrices, '#7a5c45', true);
    addInstanced(
      this.sharedGeos.redwoodCrown,
      floraMats.foliage,
      treeMatrices,
      this.era === 'horseshoe_canyon' ? '#3d6b47' : '#557842',
      true,
    );

    // Tree Ferns / Cycads (2-part: stem + crown fronds)
    addInstanced(this.sharedGeos.fernStem, floraMats.bark, fernMatrices, '#6b553e', false);
    addInstanced(this.sharedGeos.fernFrond, floraMats.foliage, fernMatrices, '#6b8c42', false);

    // Horsetails & River Reeds
    addInstanced(this.sharedGeos.horsetail, floraMats.foliage, reedMatrices, '#759947', false);

    // Badlands Sage & Scrub
    addInstanced(this.sharedGeos.sageBush, floraMats.foliage, sageMatrices, '#7a8a5e', false);

    // Sedimentary Hoodoos (2-part: sandstone pillar + overhanging ironstone caprock)
    addInstanced(this.sharedGeos.hoodooColumn, floraMats.rock, hoodooMatrices, '#d6a978', true);
    addInstanced(this.sharedGeos.hoodooCap, floraMats.rock, hoodooMatrices, '#8c5338', true);

    // Bearpaw Underwater Kelp & Reef Corals
    addInstanced(this.sharedGeos.kelpBlade, floraMats.kelp, kelpMatrices, '#2d8263', false);
    addInstanced(this.sharedGeos.coralMound, floraMats.coral, coralMatrices, '#c96f55', false);

    // 3. Embedded Glowing Amber Fossil Dig Node (1 per valid chunk)
    const fossils: FossilNodeRecord[] = [];
    const fx = originX + 12 + rand() * (CHUNK_SIZE - 24);
    const fz = originZ + 12 + rand() * (CHUNK_SIZE - 24);
    const fh = getTerrainHeight(this.era, fx, fz);
    const fSlope = getTerrainSlope(this.era, fx, fz);
    if (fh > cfg.waterLevel + 0.4 && fSlope < 0.75 && Math.hypot(fx, fz) > 12) {
      const fossilId = `fossil_${this.era}_${cx}_${cz}`;
      const excavated = this.excavatedIds.has(fossilId);
      const nodeGroup = new THREE.Group();
      nodeGroup.position.set(fx, fh - 0.05, fz);

      const rockMesh = new THREE.Mesh(this.sharedGeos.fossilRock, floraMats.rock);
      rockMesh.castShadow = true;
      rockMesh.receiveShadow = true;
      nodeGroup.add(rockMesh);

      const gemMesh = new THREE.Mesh(this.sharedGeos.fossilAmber, floraMats.amberFossil);
      gemMesh.name = 'amber_gem';
      gemMesh.visible = !excavated;
      nodeGroup.add(gemMesh);

      group.add(nodeGroup);
      fossils.push({
        id: fossilId,
        position: new THREE.Vector3(fx, fh, fz),
        mesh: nodeGroup,
        excavated,
      });
    }

    this.scene.add(group);
    this.chunks.set(key, { key, cx, cz, group, disposables, fossils });
  }

  private disposeChunk(chunk: LoadedChunk): void {
    this.scene.remove(chunk.group);
    for (const g of chunk.disposables) {
      g.dispose();
    }
    chunk.group.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) {
        obj.dispose();
      }
    });
  }

  public flushWorld(): void {
    for (const chunk of this.chunks.values()) {
      this.disposeChunk(chunk);
    }
    this.chunks.clear();
    if (this.waterMesh) {
      this.scene.remove(this.waterMesh);
      this.waterMesh.geometry.dispose();
      (this.waterMesh.material as THREE.Material).dispose();
      this.waterMesh = null;
    }
  }

  public disposeAll(): void {
    this.flushWorld();
    this.terrainMat.dispose();
    Object.values(this.sharedGeos).forEach((g) => g.dispose());
  }
}
