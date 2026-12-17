import * as THREE from 'three';

export interface BbmodelOutlinerNode {
  name: string;
  origin?: [number, number, number];
  rotation?: [number, number, number];
  uuid?: string;
  children?: Array<string | BbmodelOutlinerNode>;
}

export interface BbmodelFace {
  uv?: [number, number, number, number];
  texture?: number | null;
}

export interface BbmodelElement {
  name?: string;
  uuid?: string;
  from: [number, number, number];
  to: [number, number, number];
  origin?: [number, number, number];
  rotation?: [number, number, number];
  inflate?: number;
  faces?: {
    north?: BbmodelFace;
    east?: BbmodelFace;
    south?: BbmodelFace;
    west?: BbmodelFace;
    up?: BbmodelFace;
    down?: BbmodelFace;
  };
}

export interface BbmodelTexture {
  name?: string;
  source?: string; // data:image/png;base64,...
  width?: number;
  height?: number;
}

export interface BbmodelFile {
  name?: string;
  resolution?: { width: number; height: number };
  elements?: BbmodelElement[];
  outliner?: Array<string | BbmodelOutlinerNode>;
  textures?: BbmodelTexture[];
}

export interface ParsedBbmodelResult {
  root: THREE.Group;
  bones: Record<string, THREE.Group>;
  boneNames: string[];
  cubeCount: number;
  textureCount: number;
  modelName: string;
  materials: THREE.MeshStandardMaterial[];
  textures: THREE.Texture[];
}

// Convert Blockbench units (16 units = 1 block/meter) into Three.js meters
const BB_SCALE = 1 / 16;

function generateBumpAndRoughnessFromImage(
  img: HTMLImageElement,
): { bump: THREE.CanvasTexture; roughness: THREE.CanvasTexture } {
  const w = Math.max(16, Math.min(256, img.width || 64));
  const h = Math.max(16, Math.min(256, img.height || 64));

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = w;
  srcCanvas.height = h;
  const sctx = srcCanvas.getContext('2d')!;
  sctx.drawImage(img, 0, 0, w, h);

  const imgData = sctx.getImageData(0, 0, w, h);
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bctx = bumpCanvas.getContext('2d')!;
  const bData = bctx.createImageData(w, h);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rctx = roughCanvas.getContext('2d')!;
  const rData = rctx.createImageData(w, h);

  for (let i = 0; i < imgData.data.length; i += 4) {
    const lum =
      imgData.data[i] * 0.299 +
      imgData.data[i + 1] * 0.587 +
      imgData.data[i + 2] * 0.114;
    const bVal = THREE.MathUtils.clamp(Math.round(lum), 0, 255);
    // Bright keratin/eyes get lower roughness (glossier); darker hide stays matte
    const rVal = THREE.MathUtils.clamp(Math.round(235 - lum * 0.45), 70, 240);

    bData.data[i] = bVal;
    bData.data[i + 1] = bVal;
    bData.data[i + 2] = bVal;
    bData.data[i + 3] = 255;

    rData.data[i] = rVal;
    rData.data[i + 1] = rVal;
    rData.data[i + 2] = rVal;
    rData.data[i + 3] = 255;
  }

  bctx.putImageData(bData, 0, 0);
  rctx.putImageData(rData, 0, 0);

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.colorSpace = THREE.NoColorSpace;
  bump.magFilter = THREE.NearestFilter;
  bump.needsUpdate = true;

  const roughness = new THREE.CanvasTexture(roughCanvas);
  roughness.colorSpace = THREE.NoColorSpace;
  roughness.magFilter = THREE.NearestFilter;
  roughness.needsUpdate = true;

  return { bump, roughness };
}

function applyBlockbenchUVs(
  geo: THREE.BoxGeometry,
  el: BbmodelElement,
  texW: number,
  texH: number,
): void {
  if (!el.faces) return;
  const uvAttr = geo.attributes.uv as THREE.BufferAttribute;
  // Three.js BoxGeometry face order: +X (east), -X (west), +Y (up), -Y (down), +Z (south), -Z (north)
  const faceOrder: Array<keyof NonNullable<BbmodelElement['faces']>> = [
    'east',
    'west',
    'up',
    'down',
    'south',
    'north',
  ];

  faceOrder.forEach((faceKey, faceIdx) => {
    const face = el.faces?.[faceKey];
    if (!face?.uv || face.uv.length !== 4) return;
    const [u1Raw, v1Raw, u2Raw, v2Raw] = face.uv;
    const u1 = u1Raw / texW;
    const u2 = u2Raw / texW;
    const v1 = 1 - v1Raw / texH;
    const v2 = 1 - v2Raw / texH;
    const base = faceIdx * 4;
    uvAttr.setXY(base + 0, u1, v1);
    uvAttr.setXY(base + 1, u2, v1);
    uvAttr.setXY(base + 2, u1, v2);
    uvAttr.setXY(base + 3, u2, v2);
  });
  uvAttr.needsUpdate = true;
}

export function parseBbmodelJson(
  jsonText: string,
  targetLengthMeters?: number,
): ParsedBbmodelResult {
  const data = JSON.parse(jsonText) as BbmodelFile;
  const texW = data.resolution?.width || 64;
  const texH = data.resolution?.height || 64;

  const materials: THREE.MeshStandardMaterial[] = [];
  const textures: THREE.Texture[] = [];

  if (data.textures && data.textures.length > 0) {
    for (const texDef of data.textures) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.78,
        metalness: 0.05,
        alphaTest: 0.1,
        side: THREE.DoubleSide,
      });

      if (texDef.source && texDef.source.startsWith('data:image')) {
        const img = new Image();
        const colorTex = new THREE.Texture(img);
        colorTex.colorSpace = THREE.SRGBColorSpace;
        colorTex.magFilter = THREE.NearestFilter;
        colorTex.minFilter = THREE.NearestMipmapLinearFilter;
        textures.push(colorTex);

        img.onload = () => {
          colorTex.needsUpdate = true;
          const pbr = generateBumpAndRoughnessFromImage(img);
          textures.push(pbr.bump, pbr.roughness);
          mat.bumpMap = pbr.bump;
          mat.bumpScale = 0.04;
          mat.roughnessMap = pbr.roughness;
          mat.needsUpdate = true;
        };
        img.src = texDef.source;
        mat.map = colorTex;
      } else {
        mat.color.set('#8f7559');
      }
      materials.push(mat);
    }
  }

  if (materials.length === 0) {
    materials.push(
      new THREE.MeshStandardMaterial({
        color: '#8f7559',
        roughness: 0.8,
        metalness: 0.05,
      }),
    );
  }

  const elementsByUuid = new Map<string, BbmodelElement>();
  const allElements = data.elements || [];
  allElements.forEach((el, idx) => {
    const id = el.uuid || `el_${idx}`;
    elementsByUuid.set(id, el);
  });

  const usedElements = new Set<string>();
  const root = new THREE.Group();
  root.name = data.name || 'bbmodel_root';
  const bones: Record<string, THREE.Group> = { root };
  const boneNames: string[] = [];

  const createCubeMesh = (
    el: BbmodelElement,
    parentOrigin: [number, number, number],
  ): THREE.Object3D => {
    const inf = (el.inflate || 0) * 2;
    const dx = Math.max(0.01, Math.abs(el.to[0] - el.from[0]) + inf) * BB_SCALE;
    const dy = Math.max(0.01, Math.abs(el.to[1] - el.from[1]) + inf) * BB_SCALE;
    const dz = Math.max(0.01, Math.abs(el.to[2] - el.from[2]) + inf) * BB_SCALE;

    const geo = new THREE.BoxGeometry(dx, dy, dz);
    applyBlockbenchUVs(geo, el, texW, texH);

    // Pick texture index from first available face
    let matIdx = 0;
    if (el.faces) {
      for (const f of Object.values(el.faces)) {
        if (typeof f?.texture === 'number' && f.texture >= 0 && f.texture < materials.length) {
          matIdx = f.texture;
          break;
        }
      }
    }

    const mesh = new THREE.Mesh(geo, materials[matIdx]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = el.name || 'cube';

    const cx = ((el.from[0] + el.to[0]) * 0.5) * BB_SCALE;
    const cy = ((el.from[1] + el.to[1]) * 0.5) * BB_SCALE;
    const cz = ((el.from[2] + el.to[2]) * 0.5) * BB_SCALE;

    const px = parentOrigin[0] * BB_SCALE;
    const py = parentOrigin[1] * BB_SCALE;
    const pz = parentOrigin[2] * BB_SCALE;

    if (el.rotation && (el.rotation[0] || el.rotation[1] || el.rotation[2])) {
      const ox = (el.origin ? el.origin[0] : (el.from[0] + el.to[0]) * 0.5) * BB_SCALE;
      const oy = (el.origin ? el.origin[1] : (el.from[1] + el.to[1]) * 0.5) * BB_SCALE;
      const oz = (el.origin ? el.origin[2] : (el.from[2] + el.to[2]) * 0.5) * BB_SCALE;

      const pivot = new THREE.Group();
      pivot.position.set(ox - px, oy - py, oz - pz);
      pivot.rotation.set(
        THREE.MathUtils.degToRad(el.rotation[0]),
        THREE.MathUtils.degToRad(el.rotation[1]),
        THREE.MathUtils.degToRad(el.rotation[2]),
        'ZYX',
      );
      mesh.position.set(cx - ox, cy - oy, cz - oz);
      pivot.add(mesh);
      return pivot;
    }

    mesh.position.set(cx - px, cy - py, cz - pz);
    return mesh;
  };

  const buildOutliner = (
    nodes: Array<string | BbmodelOutlinerNode>,
    parentObj: THREE.Object3D,
    parentOrigin: [number, number, number],
  ): void => {
    for (const node of nodes) {
      if (typeof node === 'string') {
        const el = elementsByUuid.get(node);
        if (el) {
          usedElements.add(node);
          parentObj.add(createCubeMesh(el, parentOrigin));
        }
      } else {
        const grp = new THREE.Group();
        const boneName = node.name || `bone_${boneNames.length}`;
        grp.name = boneName;
        const origin: [number, number, number] = node.origin || [0, 0, 0];
        grp.position.set(
          (origin[0] - parentOrigin[0]) * BB_SCALE,
          (origin[1] - parentOrigin[1]) * BB_SCALE,
          (origin[2] - parentOrigin[2]) * BB_SCALE,
        );
        if (node.rotation) {
          grp.rotation.set(
            THREE.MathUtils.degToRad(node.rotation[0]),
            THREE.MathUtils.degToRad(node.rotation[1]),
            THREE.MathUtils.degToRad(node.rotation[2]),
            'ZYX',
          );
        }
        bones[boneName.toLowerCase()] = grp;
        boneNames.push(boneName);
        parentObj.add(grp);
        if (node.children) {
          buildOutliner(node.children, grp, origin);
        }
      }
    }
  };

  const modelPivot = new THREE.Group();
  modelPivot.name = 'model_pivot';
  if (data.outliner && data.outliner.length > 0) {
    buildOutliner(data.outliner, modelPivot, [0, 0, 0]);
  }
  // Attach any ungrouped elements
  elementsByUuid.forEach((el, id) => {
    if (!usedElements.has(id)) {
      modelPivot.add(createCubeMesh(el, [0, 0, 0]));
    }
  });

  // Ground bottom-center at Y = 0 and optionally scale to targetLengthMeters
  const box = new THREE.Box3().setFromObject(modelPivot);
  if (!box.isEmpty()) {
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    modelPivot.position.x -= center.x;
    modelPivot.position.z -= center.z;
    modelPivot.position.y -= box.min.y;

    const maxSpan = Math.max(size.x, size.y, size.z, 0.1);
    if (targetLengthMeters && targetLengthMeters > 0) {
      const s = targetLengthMeters / maxSpan;
      root.scale.setScalar(s);
    }
  }
  root.add(modelPivot);

  return {
    root,
    bones,
    boneNames,
    cubeCount: allElements.length,
    textureCount: data.textures?.length || 0,
    modelName: data.name || 'Custom Blockbench Model',
    materials,
    textures,
  };
}
