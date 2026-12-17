import * as THREE from 'three';
import type { SpeciesEntry } from '../types/paleo';

export interface SpeciesMaterialBundle {
  hide: THREE.MeshStandardMaterial;
  belly: THREE.MeshStandardMaterial;
  accent: THREE.MeshStandardMaterial; // frill markings, crests, plates, sails
  keratin: THREE.MeshStandardMaterial; // glossy beak, horns, claws, hooves
  eye: THREE.MeshStandardMaterial;
  albedoCanvas: HTMLCanvasElement;
  bumpCanvas: HTMLCanvasElement;
  roughnessCanvas: HTMLCanvasElement;
}

export interface FloraMaterialSet {
  bark: THREE.MeshStandardMaterial;
  foliage: THREE.MeshStandardMaterial;
  rock: THREE.MeshStandardMaterial;
  kelp: THREE.MeshStandardMaterial;
  coral: THREE.MeshStandardMaterial;
  amberFossil: THREE.MeshStandardMaterial;
}

// Simple deterministic PRNG for crisp repeatable pixel-art PBR textures
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function mixColor(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

class AssetCacheImpl {
  private speciesCache = new Map<string, SpeciesMaterialBundle>();
  private floraSet: FloraMaterialSet | null = null;
  private trackedTextures: THREE.Texture[] = [];
  private trackedMaterials: THREE.Material[] = [];
  private maxAnisotropy = 4;

  public setMaxAnisotropy(val: number): void {
    this.maxAnisotropy = Math.max(1, Math.min(val, 8));
  }

  public getSpeciesMaterials(species: SpeciesEntry): SpeciesMaterialBundle {
    const existing = this.speciesCache.get(species.id);
    if (existing) return existing;

    const size = 128; // crisp Blockbench pixel-art PBR resolution
    const rand = mulberry32(hashString(species.id));

    const albedoCanvas = document.createElement('canvas');
    albedoCanvas.width = size;
    albedoCanvas.height = size;
    const actx = albedoCanvas.getContext('2d')!;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bctx = bumpCanvas.getContext('2d')!;

    const roughnessCanvas = document.createElement('canvas');
    roughnessCanvas.width = size;
    roughnessCanvas.height = size;
    const rctx = roughnessCanvas.getContext('2d')!;

    const cPrimary = hexToRgb(species.palette.primary);
    const cSecondary = hexToRgb(species.palette.secondary);
    const cBelly = hexToRgb(species.palette.belly);
    const cAccent = hexToRgb(species.palette.accent);

    // Draw pixel-structured Blockbench PBR texture maps (4px texel blocks)
    const step = 4;
    for (let y = 0; y < size; y += step) {
      const v = y / size;
      for (let x = 0; x < size; x += step) {
        const u = x / size;
        const n = rand();

        // Countershading from dorsal (top) to ventral (bottom)
        let col = mixColor(cPrimary, cBelly, Math.max(0, (v - 0.58) * 2.1));

        // Species-specific pattern logic
        const pat = species.palette.pattern;
        if (pat === 'spotted') {
          const cellX = ((x / 16) % 1) - 0.5;
          const cellY = ((y / 16) % 1) - 0.5;
          const dist = Math.hypot(cellX, cellY);
          if (dist < 0.28 + (n - 0.5) * 0.14 && v < 0.72) {
            col = mixColor(col, n > 0.65 ? cAccent : cSecondary, 0.78);
          }
        } else if (pat === 'striped') {
          const wave = Math.sin(u * Math.PI * 10 + Math.sin(v * Math.PI * 4) * 0.6);
          if (wave > 0.35 && v < 0.75) {
            col = mixColor(col, cSecondary, 0.75);
          } else if (wave < -0.65 && v < 0.45) {
            col = mixColor(col, cAccent, 0.48);
          }
        } else if (pat === 'banded') {
          const band = Math.sin(u * Math.PI * 8);
          if (band > 0.15) {
            col = mixColor(col, cSecondary, 0.55);
          } else if (v < 0.35 && band < -0.5) {
            col = mixColor(col, cAccent, 0.52);
          }
        } else if (pat === 'mottled') {
          const blob =
            Math.sin(u * 14 + v * 6) * Math.cos(v * 14 - u * 5) + (n - 0.5) * 0.6;
          if (blob > 0.32) {
            col = mixColor(col, cSecondary, 0.6);
          } else if (blob < -0.45 && v < 0.5) {
            col = mixColor(col, cAccent, 0.4);
          }
        } else if (pat === 'iridescent') {
          const shimmer = (Math.sin(u * 16 + v * 12) + 1) * 0.5;
          col = mixColor(cPrimary, shimmer > 0.5 ? cAccent : cSecondary, shimmer * 0.8);
        } else {
          // countershaded with subtle dorsal freckling
          if (v < 0.3 && n > 0.6) {
            col = mixColor(col, cSecondary, 0.45);
          }
        }

        // Micro-scale tonal variation
        const micro = Math.round((n - 0.5) * 18);
        const r = THREE.MathUtils.clamp(col[0] + micro, 0, 255);
        const g = THREE.MathUtils.clamp(col[1] + micro, 0, 255);
        const b = THREE.MathUtils.clamp(col[2] + micro, 0, 255);
        actx.fillStyle = `rgb(${r},${g},${b})`;
        actx.fillRect(x, y, step, step);

        // Bump map: reptilian osteoderm scales / chitin ridges / feather shafts
        let bumpVal = 128;
        if (species.rigTemplate === 'marine_invertebrate') {
          // Segmented carapace ridges
          const ridge = Math.abs(Math.sin(u * Math.PI * 12));
          bumpVal = Math.round(90 + ridge * 135 + (n - 0.5) * 20);
        } else if (species.features.forelimbStyle === 'raptor_feathered') {
          // Fine longitudinal feather vane lines
          const vane = ((x + y * 2) % 8 < 4 ? 165 : 105) + (n - 0.5) * 24;
          bumpVal = Math.round(vane);
        } else {
          // Pebble scale mosaic + skin fold wrinkles
          const sx = (x % 8) - 4;
          const sy = (y % 8) - 4;
          const dome = Math.max(0, 1 - Math.hypot(sx, sy) / 5.5);
          const wrinkle = Math.sin(u * Math.PI * 16) * 18;
          bumpVal = Math.round(95 + dome * 125 + wrinkle + (n - 0.5) * 20);
        }
        bumpVal = THREE.MathUtils.clamp(bumpVal, 0, 255);
        bctx.fillStyle = `rgb(${bumpVal},${bumpVal},${bumpVal})`;
        bctx.fillRect(x, y, step, step);

        // Roughness map: matte hide (205-235), wetter/glossier for marine creatures (95-145)
        const baseRough =
          species.habitat === 'aquatic'
            ? 110 + Math.round(n * 40)
            : 198 + Math.round(n * 38);
        rctx.fillStyle = `rgb(${baseRough},${baseRough},${baseRough})`;
        rctx.fillRect(x, y, step, step);
      }
    }

    // Accent / Frill geometric display canvas (e.g. Chasmosaurus bold heart frill pattern)
    const accentCanvas = document.createElement('canvas');
    accentCanvas.width = 64;
    accentCanvas.height = 64;
    const fctx = accentCanvas.getContext('2d')!;
    fctx.fillStyle = species.palette.primary;
    fctx.fillRect(0, 0, 64, 64);
    fctx.fillStyle = species.palette.accent;
    fctx.fillRect(6, 6, 52, 52);
    fctx.fillStyle = species.palette.secondary;
    fctx.fillRect(14, 14, 36, 36);
    fctx.fillStyle = species.palette.accent;
    fctx.fillRect(22, 22, 20, 20);
    // Decorative perimeter border marks
    fctx.fillStyle = species.palette.beakOrHorn;
    for (let i = 4; i < 60; i += 10) {
      fctx.fillRect(i, 2, 5, 4);
      fctx.fillRect(i, 58, 5, 4);
    }

    const albedoTex = this.makeCanvasTexture(albedoCanvas, true);
    const bumpTex = this.makeCanvasTexture(bumpCanvas, false);
    const roughTex = this.makeCanvasTexture(roughnessCanvas, false);
    const accentTex = this.makeCanvasTexture(accentCanvas, true);

    const isMarine = species.habitat === 'aquatic';
    const isIridescent = species.palette.pattern === 'iridescent';

    const hide = new THREE.MeshStandardMaterial({
      map: albedoTex,
      bumpMap: bumpTex,
      bumpScale: isMarine ? 0.035 : 0.055,
      roughnessMap: roughTex,
      roughness: isMarine ? 0.42 : 0.86,
      metalness: isIridescent ? 0.45 : isMarine ? 0.12 : 0.04,
    });

    const belly = new THREE.MeshStandardMaterial({
      color: new THREE.Color(species.palette.belly),
      bumpMap: bumpTex,
      bumpScale: 0.03,
      roughness: isMarine ? 0.45 : 0.88,
      metalness: 0.02,
    });

    const accent = new THREE.MeshStandardMaterial({
      map: accentTex,
      bumpMap: bumpTex,
      bumpScale: 0.045,
      roughness: isMarine ? 0.38 : 0.65,
      metalness: isIridescent ? 0.55 : 0.06,
    });

    // Glossy keratinous beak / horns / claws / osteoderm tips (contrasts >= 0.35 roughness vs matte hide)
    const keratin = new THREE.MeshStandardMaterial({
      color: new THREE.Color(species.palette.beakOrHorn),
      roughness: 0.28,
      metalness: 0.12,
    });

    const eye = new THREE.MeshStandardMaterial({
      color: new THREE.Color(species.palette.eye),
      emissive: new THREE.Color(species.palette.eye),
      emissiveIntensity: 0.18,
      roughness: 0.12,
      metalness: 0.15,
    });

    this.trackedMaterials.push(hide, belly, accent, keratin, eye);

    const bundle: SpeciesMaterialBundle = {
      hide,
      belly,
      accent,
      keratin,
      eye,
      albedoCanvas,
      bumpCanvas,
      roughnessCanvas,
    };
    this.speciesCache.set(species.id, bundle);
    return bundle;
  }

  public getFloraMaterials(): FloraMaterialSet {
    if (this.floraSet) return this.floraSet;

    // 1. Bark PBR texture (Dawn Redwood / Cycad trunk)
    const barkCanvas = document.createElement('canvas');
    barkCanvas.width = 64;
    barkCanvas.height = 64;
    const bctx = barkCanvas.getContext('2d')!;
    const barkBump = document.createElement('canvas');
    barkBump.width = 64;
    barkBump.height = 64;
    const bbctx = barkBump.getContext('2d')!;
    const rand = mulberry32(90210);
    for (let y = 0; y < 64; y += 2) {
      for (let x = 0; x < 64; x += 2) {
        const ridge = Math.sin(x * 0.45) * 20 + (rand() - 0.5) * 22;
        const r = THREE.MathUtils.clamp(96 + ridge, 40, 150);
        const g = THREE.MathUtils.clamp(64 + ridge * 0.7, 28, 110);
        const b = THREE.MathUtils.clamp(45 + ridge * 0.5, 20, 85);
        bctx.fillStyle = `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
        bctx.fillRect(x, y, 2, 2);
        const bv = THREE.MathUtils.clamp(Math.round(128 + ridge * 2.4), 0, 255);
        bbctx.fillStyle = `rgb(${bv},${bv},${bv})`;
        bbctx.fillRect(x, y, 2, 2);
      }
    }

    // 2. Foliage PBR texture (Ferns, Horsetails, Redwoods)
    const folCanvas = document.createElement('canvas');
    folCanvas.width = 64;
    folCanvas.height = 64;
    const fctx = folCanvas.getContext('2d')!;
    for (let y = 0; y < 64; y += 2) {
      for (let x = 0; x < 64; x += 2) {
        const vein = Math.abs(x - 32) < 3 ? 25 : Math.sin((x + y) * 0.5) * 14;
        const n = (rand() - 0.5) * 18;
        const r = THREE.MathUtils.clamp(Math.round(88 + vein + n), 30, 160);
        const g = THREE.MathUtils.clamp(Math.round(126 + vein + n), 55, 195);
        const b = THREE.MathUtils.clamp(Math.round(62 + vein * 0.5 + n), 25, 120);
        fctx.fillStyle = `rgb(${r},${g},${b})`;
        fctx.fillRect(x, y, 2, 2);
      }
    }

    // 3. Sedimentary Hoodoo Rock banded texture
    const rockCanvas = document.createElement('canvas');
    rockCanvas.width = 64;
    rockCanvas.height = 64;
    const rctx = rockCanvas.getContext('2d')!;
    const rockBump = document.createElement('canvas');
    rockBump.width = 64;
    rockBump.height = 64;
    const rbctx = rockBump.getContext('2d')!;
    for (let y = 0; y < 64; y += 2) {
      const band = Math.sin(y * 0.35) * 26 + Math.sin(y * 0.9) * 14;
      const isIronstone = y > 24 && y < 32;
      for (let x = 0; x < 64; x += 2) {
        const n = (rand() - 0.5) * 16;
        const baseR = isIronstone ? 115 : 184;
        const baseG = isIronstone ? 72 : 142;
        const baseB = isIronstone ? 52 : 98;
        const r = THREE.MathUtils.clamp(Math.round(baseR + band + n), 40, 230);
        const g = THREE.MathUtils.clamp(Math.round(baseG + band * 0.8 + n), 30, 200);
        const b = THREE.MathUtils.clamp(Math.round(baseB + band * 0.6 + n), 25, 160);
        rctx.fillStyle = `rgb(${r},${g},${b})`;
        rctx.fillRect(x, y, 2, 2);
        const bv = THREE.MathUtils.clamp(Math.round(128 + band * 2 + n * 2), 0, 255);
        rbctx.fillStyle = `rgb(${bv},${bv},${bv})`;
        rbctx.fillRect(x, y, 2, 2);
      }
    }

    const barkTex = this.makeCanvasTexture(barkCanvas, true);
    const barkBumpTex = this.makeCanvasTexture(barkBump, false);
    const folTex = this.makeCanvasTexture(folCanvas, true);
    const rockTex = this.makeCanvasTexture(rockCanvas, true);
    const rockBumpTex = this.makeCanvasTexture(rockBump, false);

    const bark = new THREE.MeshStandardMaterial({
      map: barkTex,
      bumpMap: barkBumpTex,
      bumpScale: 0.08,
      roughness: 0.9,
      metalness: 0.02,
    });

    const foliage = new THREE.MeshStandardMaterial({
      map: folTex,
      roughness: 0.72,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });

    // Inject subtle GPU wind sway on foliage instances
    foliage.userData.windTime = { value: 0 };
    foliage.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = foliage.userData.windTime;
      shader.vertexShader =
        'uniform float uWindTime;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          float swayAmt = max(0.0, transformed.y) * 0.06;
          vec3 worldSeed = vec3(0.0);
          #ifdef USE_INSTANCING
            worldSeed = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          #endif
          transformed.x += sin(uWindTime * 1.9 + worldSeed.x * 0.25 + worldSeed.z * 0.2) * swayAmt;
          transformed.z += cos(uWindTime * 1.5 + worldSeed.z * 0.25) * swayAmt * 0.7;
          `,
        );
    };

    const rock = new THREE.MeshStandardMaterial({
      map: rockTex,
      bumpMap: rockBumpTex,
      bumpScale: 0.12,
      roughness: 0.92,
      metalness: 0.04,
    });

    const kelp = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#2d755a'),
      roughness: 0.45,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
    kelp.userData.windTime = foliage.userData.windTime;
    kelp.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = kelp.userData.windTime;
      shader.vertexShader =
        'uniform float uWindTime;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          float currentSway = max(0.0, transformed.y) * 0.14;
          transformed.x += sin(uWindTime * 1.3 + transformed.y * 0.9) * currentSway;
          `,
        );
    };

    const coral = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#c96f55'),
      bumpMap: rockBumpTex,
      bumpScale: 0.08,
      roughness: 0.75,
      metalness: 0.04,
    });

    const amberFossil = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#e89a2c'),
      emissive: new THREE.Color('#b55c12'),
      emissiveIntensity: 0.55,
      roughness: 0.22,
      metalness: 0.15,
    });

    this.trackedMaterials.push(bark, foliage, rock, kelp, coral, amberFossil);
    this.floraSet = { bark, foliage, rock, kelp, coral, amberFossil };
    return this.floraSet;
  }

  public updateWind(elapsed: number): void {
    if (this.floraSet?.foliage.userData.windTime) {
      this.floraSet.foliage.userData.windTime.value = elapsed;
    }
  }

  private makeCanvasTexture(
    canvas: HTMLCanvasElement,
    isColor: boolean,
  ): THREE.CanvasTexture {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.magFilter = THREE.NearestFilter; // Authentic crisp Blockbench pixel texture look
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = this.maxAnisotropy;
    tex.needsUpdate = true;
    this.trackedTextures.push(tex);
    return tex;
  }

  public disposeAll(): void {
    for (const tex of this.trackedTextures) {
      tex.dispose();
    }
    for (const mat of this.trackedMaterials) {
      mat.dispose();
    }
    this.trackedTextures = [];
    this.trackedMaterials = [];
    this.speciesCache.clear();
    this.floraSet = null;
  }
}

export const AssetCache = new AssetCacheImpl();
