import * as THREE from 'three';
import type {
  ActiveCreatureSummary,
  CreatureAIState,
  CreatureAnimState,
  EraId,
  SpeciesEntry,
} from '../types/paleo';
import { ERAS } from '../data/drumhellerSpecies';
import {
  createCreatureRig,
  disposeCreatureRig,
  type CreatureRig,
} from './BlockbenchPBRFactory';
import {
  createAnimBlendState,
  updateCreatureAnimation,
  type AnimBlendState,
} from './CreatureAnimator';
import { getTerrainHeight, isUnderwater, isWalkableLand } from './TerrainNoise';
import { RealAudioEngine } from './RealAudioEngine';

export interface ActiveCreature {
  uid: string;
  species: SpeciesEntry;
  rig: CreatureRig;
  anim: AnimBlendState;
  aiState: CreatureAIState;
  stateTimer: number;
  targetPos: THREE.Vector3;
  heading: number;
  speed: number;
  cruiseAltitude: number;
  orbitAngle: number;
  orbitRadius: number;
  orbitCenter: THREE.Vector3;
  vocalCooldown: number;
  isManualSpawn: boolean;
}

const MAX_ACTIVE_CREATURES = 16;
const DESPAWN_RADIUS = 115;
const SPAWN_MIN_RADIUS = 18;
const SPAWN_MAX_RADIUS = 72;

// Reusable scratch vectors to avoid per-frame GC allocations
const _toTarget = new THREE.Vector3();
const _toPlayer = new THREE.Vector3();

let nextUid = 1;

export class SmartSpawner {
  private scene: THREE.Scene;
  private era: EraId;
  private catalog: SpeciesEntry[];
  private creatures: ActiveCreature[] = [];
  private spawnTimer = 0;

  constructor(scene: THREE.Scene, era: EraId, catalog: SpeciesEntry[]) {
    this.scene = scene;
    this.era = era;
    this.catalog = catalog;
  }

  public setCatalog(catalog: SpeciesEntry[]): void {
    this.catalog = catalog;
  }

  public setEra(era: EraId): void {
    this.clearAll();
    this.era = era;
    this.spawnTimer = 0;
  }

  public getCreatures(): ActiveCreature[] {
    return this.creatures;
  }

  /**
   * Immediately populates an inviting starter ecology around the spawn area
   * (featuring Drumheller iconic fauna like Chasmosaurus belli right in view!).
   */
  public seedInitialFauna(playerPos: THREE.Vector3): void {
    const eraSpecies = this.catalog.filter(
      (s) => s.era === this.era && !s.isFossilBonus,
    );
    if (eraSpecies.length === 0) return;

    // Guarantee showcase fauna spawn first in Drumheller
    const priorityIds =
      this.era === 'drumheller_park'
        ? [
            'chasmosaurus_belli',
            'parasaurolophus_walkeri',
            'iguanodon_bernissartensis',
            'styracosaurus_albertensis',
            'gorgosaurus_libratus',
            'euoplocephalus_tutus',
            'quetzalcoatlus_northropi',
            'corythosaurus_casuarius',
            'ornithomimus_edmontonicus',
          ]
        : this.era === 'bearpaw_sea'
          ? [
              'mosasaurus_hoffmannii',
              'plesiosaurus_dolichodeirus',
              'anomalocaris_canadensis',
              'isotelus_rex',
              'orthoceras_regulare',
              'placenticeras_meeki',
              'dunkleosteus_terrelli',
              'archelon_ischyros',
            ]
          : eraSpecies.slice(0, 10).map((s) => s.id);

    const ordered = [
      ...priorityIds
        .map((id) => eraSpecies.find((s) => s.id === id))
        .filter((s): s is SpeciesEntry => Boolean(s)),
      ...eraSpecies,
    ];

    const used = new Set<string>();
    for (const sp of ordered) {
      if (this.creatures.length >= 11) break;
      if (used.has(sp.id) && this.creatures.length < 7) continue;
      used.add(sp.id);
      this.trySpawnSpecies(sp, playerPos, 16, 56, false);
    }
  }

  /**
   * Spawns a SPECIFIC species requested from the Field Guide or Model Studio
   * in a valid habitat spot right near the explorer (water if aquatic, land if terrestrial, sky if aerial).
   */
  public spawnSpeciesNearPlayer(
    species: SpeciesEntry,
    playerPos: THREE.Vector3,
    playerYaw: number,
  ): { ok: boolean; message: string } {
    // Evict oldest non-manual creature if at cap
    if (this.creatures.length >= MAX_ACTIVE_CREATURES) {
      const idx = this.creatures.findIndex((c) => !c.isManualSpawn);
      const dropIdx = idx >= 0 ? idx : 0;
      const dropped = this.creatures.splice(dropIdx, 1)[0];
      this.scene.remove(dropped.rig.root);
      disposeCreatureRig(dropped.rig);
    }

    const forwardX = Math.sin(playerYaw);
    const forwardZ = Math.cos(playerYaw);
    const cfg = ERAS[this.era];

    let spawnPos: THREE.Vector3 | null = null;

    if (species.habitat === 'aerial') {
      const x = playerPos.x + forwardX * 14;
      const z = playerPos.z + forwardZ * 14;
      const ground = Math.max(getTerrainHeight(this.era, x, z), cfg.waterLevel);
      spawnPos = new THREE.Vector3(x, ground + 15, z);
    } else if (species.habitat === 'aquatic') {
      // Spiral search outward from player for the closest deep water body (Red Deer River / Bearpaw Sea)
      for (let radius = 6; radius <= 85 && !spawnPos; radius += 4) {
        for (let step = 0; step < 18; step++) {
          const ang = playerYaw + (step / 18) * Math.PI * 2;
          const x = playerPos.x + Math.sin(ang) * radius;
          const z = playerPos.z + Math.cos(ang) * radius;
          if (isUnderwater(this.era, x, z, 0.7)) {
            const bed = getTerrainHeight(this.era, x, z);
            const depthY = THREE.MathUtils.lerp(bed + 0.6, cfg.waterLevel - 0.55, 0.55);
            spawnPos = new THREE.Vector3(x, depthY, z);
            break;
          }
        }
      }
      if (!spawnPos) {
        return {
          ok: false,
          message: `No deep water channel within 85m for ${species.genus}. Travel to the river valley or Bearpaw Sea!`,
        };
      }
    } else {
      // Terrestrial: place right in front of the explorer on walkable ground (7m–24m away)
      const idealDist = Math.max(7.5, species.lengthMeters * 0.95);
      for (let r = idealDist; r <= 34 && !spawnPos; r += 3) {
        for (let offset = 0; offset < 12; offset++) {
          const spread = (offset % 2 === 0 ? 1 : -1) * Math.floor(offset / 2) * 0.35;
          const ang = playerYaw + spread;
          const x = playerPos.x + Math.sin(ang) * r;
          const z = playerPos.z + Math.cos(ang) * r;
          if (isWalkableLand(this.era, x, z)) {
            spawnPos = new THREE.Vector3(x, getTerrainHeight(this.era, x, z), z);
            break;
          }
        }
      }
      if (!spawnPos) {
        // Fallback right ahead at terrain elevation
        const x = playerPos.x + forwardX * 9;
        const z = playerPos.z + forwardZ * 9;
        spawnPos = new THREE.Vector3(x, getTerrainHeight(this.era, x, z), z);
      }
    }

    const creature = this.instantiateCreature(species, spawnPos, true);
    // Face slightly across the player's view so the silhouette reads immediately
    creature.heading = playerYaw + Math.PI * 0.72;
    creature.rig.root.rotation.y = creature.heading;
    creature.aiState = 'threat_display';
    creature.stateTimer = 2.6;

    RealAudioEngine.playCreatureCall(species, spawnPos, playerPos, playerYaw);

    return {
      ok: true,
      message: `Spawned ${species.speciesName} (${species.lengthMeters}m) ${
        species.habitat === 'aquatic'
          ? 'in nearby water'
          : species.habitat === 'aerial'
            ? 'overhead'
            : 'near explorer'
      }.`,
    };
  }

  public triggerAcousticLure(origin: THREE.Vector3): number {
    let attracted = 0;
    for (const c of this.creatures) {
      const dist = c.rig.root.position.distanceTo(origin);
      if (dist < 65 && c.species.habitat !== 'aerial') {
        c.aiState = c.species.temperament === 'predator' ? 'stalk' : 'patrol';
        c.targetPos.copy(origin);
        c.stateTimer = 9.0;
        attracted++;
      }
    }
    return attracted;
  }

  private trySpawnSpecies(
    species: SpeciesEntry,
    playerPos: THREE.Vector3,
    minR: number,
    maxR: number,
    manual: boolean,
  ): boolean {
    const cfg = ERAS[this.era];
    for (let attempt = 0; attempt < 16; attempt++) {
      const ang = Math.random() * Math.PI * 2;
      const r = minR + Math.random() * (maxR - minR);
      const x = playerPos.x + Math.cos(ang) * r;
      const z = playerPos.z + Math.sin(ang) * r;

      if (species.habitat === 'aerial') {
        const ground = Math.max(getTerrainHeight(this.era, x, z), cfg.waterLevel);
        const pos = new THREE.Vector3(x, ground + 16 + Math.random() * 14, z);
        this.instantiateCreature(species, pos, manual);
        return true;
      }

      if (species.habitat === 'aquatic') {
        if (!isUnderwater(this.era, x, z, 0.85)) continue;
        const bed = getTerrainHeight(this.era, x, z);
        const y = THREE.MathUtils.lerp(bed + 0.5, cfg.waterLevel - 0.55, 0.3 + Math.random() * 0.5);
        this.instantiateCreature(species, new THREE.Vector3(x, y, z), manual);
        return true;
      }

      if (isWalkableLand(this.era, x, z)) {
        const y = getTerrainHeight(this.era, x, z);
        this.instantiateCreature(species, new THREE.Vector3(x, y, z), manual);
        return true;
      }
    }
    return false;
  }

  private instantiateCreature(
    species: SpeciesEntry,
    pos: THREE.Vector3,
    isManualSpawn: boolean,
  ): ActiveCreature {
    const rig = createCreatureRig(species);
    rig.root.position.copy(pos);
    const heading = Math.random() * Math.PI * 2;
    rig.root.rotation.y = heading;
    this.scene.add(rig.root);

    const creature: ActiveCreature = {
      uid: `cr_${nextUid++}`,
      species,
      rig,
      anim: createAnimBlendState(),
      aiState: species.habitat === 'terrestrial' ? 'patrol' : 'patrol',
      stateTimer: 3 + Math.random() * 6,
      targetPos: pos.clone().add(
        new THREE.Vector3((Math.random() - 0.5) * 28, 0, (Math.random() - 0.5) * 28),
      ),
      heading,
      speed: 0,
      cruiseAltitude: pos.y,
      orbitAngle: Math.random() * Math.PI * 2,
      orbitRadius: 20 + Math.random() * 24,
      orbitCenter: pos.clone(),
      vocalCooldown: 5 + Math.random() * 14,
      isManualSpawn,
    };

    this.creatures.push(creature);
    return creature;
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    playerYaw: number,
    playerSprinting: boolean,
  ): void {
    const safeDt = Math.min(dt, 0.08);
    const cfg = ERAS[this.era];

    // 1. Dynamic proximity despawn & respawn
    for (let i = this.creatures.length - 1; i >= 0; i--) {
      const c = this.creatures[i];
      const dist = c.rig.root.position.distanceTo(playerPos);
      if (dist > DESPAWN_RADIUS && !c.isManualSpawn) {
        this.scene.remove(c.rig.root);
        disposeCreatureRig(c.rig);
        this.creatures.splice(i, 1);
      }
    }

    this.spawnTimer -= safeDt;
    if (this.spawnTimer <= 0 && this.creatures.length < MAX_ACTIVE_CREATURES) {
      this.spawnTimer = 2.4;
      const pool = this.catalog.filter((s) => s.era === this.era && !s.isFossilBonus);
      if (pool.length > 0) {
        const pick = pool[Math.floor(Math.random() * pool.length)];
        this.trySpawnSpecies(pick, playerPos, SPAWN_MIN_RADIUS, SPAWN_MAX_RADIUS, false);
      }
    }

    // 2. Autonomous AI + Movement + Skeletal Animation for every active creature
    for (const c of this.creatures) {
      const pos = c.rig.root.position;
      _toPlayer.subVectors(playerPos, pos);
      const distPlayer = _toPlayer.length();

      c.stateTimer -= safeDt;
      c.vocalCooldown -= safeDt;

      // Occasional naturalistic ambient vocalization when within earshot
      if (c.vocalCooldown <= 0 && distPlayer < 55) {
        c.vocalCooldown = 14 + Math.random() * 22;
        if (Math.random() < 0.45) {
          RealAudioEngine.playCreatureCall(c.species, pos, playerPos, playerYaw);
          if (c.species.habitat === 'terrestrial' && c.aiState !== 'flee') {
            c.aiState = 'vocalize';
            c.stateTimer = 2.2;
          }
        }
      }

      // === AERIAL AI (Pterosaurs circling cliffs & thermals) ===
      if (c.species.habitat === 'aerial') {
        c.orbitAngle += (safeDt * c.species.speedMps) / Math.max(12, c.orbitRadius);
        const nx = c.orbitCenter.x + Math.cos(c.orbitAngle) * c.orbitRadius;
        const nz = c.orbitCenter.z + Math.sin(c.orbitAngle) * c.orbitRadius;
        const ground = Math.max(getTerrainHeight(this.era, nx, nz), cfg.waterLevel);
        const targetY = Math.max(ground + 13, c.cruiseAltitude + Math.sin(c.orbitAngle * 2) * 2.5);

        const prevX = pos.x;
        const prevZ = pos.z;
        pos.x = THREE.MathUtils.damp(pos.x, nx, 2.5, safeDt);
        pos.z = THREE.MathUtils.damp(pos.z, nz, 2.5, safeDt);
        pos.y = THREE.MathUtils.damp(pos.y, targetY, 2.0, safeDt);

        c.heading = Math.atan2(pos.x - prevX, pos.z - prevZ);
        c.rig.root.rotation.y = c.heading;
        c.rig.root.rotation.z = -0.18; // subtle banking roll
        updateCreatureAnimation(c.rig, c.anim, 'soar', safeDt, 1);
        continue;
      }

      // === AQUATIC AI (Marine Reptiles & Paleozoic Invertebrates) ===
      if (c.species.habitat === 'aquatic') {
        if (c.stateTimer <= 0 || pos.distanceToSquared(c.targetPos) < 16) {
          c.stateTimer = 5 + Math.random() * 6;
          // Pick a nearby submerged waypoint
          for (let tries = 0; tries < 10; tries++) {
            const ang = c.heading + (Math.random() - 0.5) * 2.4;
            const d = 12 + Math.random() * 24;
            const tx = pos.x + Math.sin(ang) * d;
            const tz = pos.z + Math.cos(ang) * d;
            if (isUnderwater(this.era, tx, tz, 0.8)) {
              const bed = getTerrainHeight(this.era, tx, tz);
              const ty = THREE.MathUtils.lerp(bed + 0.5, cfg.waterLevel - 0.6, 0.35 + Math.random() * 0.45);
              c.targetPos.set(tx, ty, tz);
              break;
            }
          }
        }

        _toTarget.subVectors(c.targetPos, pos);
        const desiredHeading = Math.atan2(_toTarget.x, _toTarget.z);
        const diff = Math.atan2(
          Math.sin(desiredHeading - c.heading),
          Math.cos(desiredHeading - c.heading),
        );
        c.heading += diff * Math.min(1, safeDt * 2.2);

        const swimSpeed = c.species.speedMps * 0.58;
        const nx = pos.x + Math.sin(c.heading) * swimSpeed * safeDt;
        const nz = pos.z + Math.cos(c.heading) * swimSpeed * safeDt;
        if (isUnderwater(this.era, nx, nz, 0.6)) {
          pos.x = nx;
          pos.z = nz;
          const bed = getTerrainHeight(this.era, nx, nz);
          const safeY = THREE.MathUtils.clamp(c.targetPos.y, bed + 0.45, cfg.waterLevel - 0.5);
          pos.y = THREE.MathUtils.damp(pos.y, safeY, 2.4, safeDt);
        } else {
          c.heading += Math.PI * 0.65;
          c.stateTimer = 0;
        }
        c.rig.root.rotation.y = c.heading;
        updateCreatureAnimation(c.rig, c.anim, 'swim', safeDt, 1);
        continue;
      }

      // === TERRESTRIAL AI (Idle, Graze, Patrol, Herd, Flee, Stalk, Threat, Vocalize, Sleep) ===
      // React to sprinting player or nearby predators
      if (
        c.species.temperament === 'skittish' &&
        distPlayer < (playerSprinting ? 22 : 11)
      ) {
        c.aiState = 'flee';
        c.stateTimer = 4.2;
        c.targetPos
          .copy(pos)
          .addScaledVector(_toPlayer.normalize(), -28);
      } else if (
        c.species.temperament === 'territorial' &&
        distPlayer < 10 &&
        c.aiState !== 'threat_display'
      ) {
        c.aiState = 'threat_display';
        c.stateTimer = 2.8;
      } else if (
        c.species.temperament === 'predator' &&
        distPlayer < 26 &&
        distPlayer > 8 &&
        c.aiState !== 'stalk'
      ) {
        c.aiState = 'stalk';
        c.stateTimer = 5.5;
      }

      if (c.stateTimer <= 0) {
        // Choose next autonomous natural state
        const roll = Math.random();
        if (roll < 0.25) {
          c.aiState = 'graze';
          c.stateTimer = 4 + Math.random() * 5;
        } else if (roll < 0.42) {
          c.aiState = 'idle';
          c.stateTimer = 3 + Math.random() * 4;
        } else if (roll < 0.5 && c.species.temperament === 'docile') {
          c.aiState = 'sleep';
          c.stateTimer = 7 + Math.random() * 5;
        } else if (roll < 0.72) {
          // Herding behavior: drift near same-species neighbor if present
          const buddy = this.creatures.find(
            (other) => other !== c && other.species.id === c.species.id,
          );
          c.aiState = buddy ? 'herd' : 'patrol';
          c.stateTimer = 6 + Math.random() * 6;
          if (buddy) {
            c.targetPos.set(
              buddy.rig.root.position.x + (Math.random() - 0.5) * 10,
              0,
              buddy.rig.root.position.z + (Math.random() - 0.5) * 10,
            );
          } else {
            const ang = Math.random() * Math.PI * 2;
            const d = 14 + Math.random() * 24;
            c.targetPos.set(pos.x + Math.cos(ang) * d, 0, pos.z + Math.sin(ang) * d);
          }
        } else {
          c.aiState = 'patrol';
          c.stateTimer = 6 + Math.random() * 6;
          const ang = Math.random() * Math.PI * 2;
          const d = 16 + Math.random() * 26;
          c.targetPos.set(pos.x + Math.cos(ang) * d, 0, pos.z + Math.sin(ang) * d);
        }
      }

      let desiredSpeed = 0;
      let animState: CreatureAnimState = 'idle_breathe';

      if (c.aiState === 'flee') {
        desiredSpeed = c.species.speedMps * 0.95;
        animState = 'trot_run';
      } else if (c.aiState === 'stalk') {
        c.targetPos.copy(playerPos);
        desiredSpeed = distPlayer > 9 ? c.species.speedMps * 0.46 : 0;
        animState = desiredSpeed > 0.2 ? 'walk' : 'threat_display';
      } else if (c.aiState === 'patrol' || c.aiState === 'herd') {
        const distT = Math.hypot(c.targetPos.x - pos.x, c.targetPos.z - pos.z);
        if (distT > 2.2) {
          desiredSpeed = c.species.speedMps * 0.42;
          animState = 'walk';
        } else {
          c.stateTimer = 0;
        }
      } else if (c.aiState === 'graze') {
        animState = 'graze_drink';
      } else if (c.aiState === 'threat_display') {
        // Turn toward player while displaying frill/crest
        const lookAng = Math.atan2(playerPos.x - pos.x, playerPos.z - pos.z);
        const diff = Math.atan2(Math.sin(lookAng - c.heading), Math.cos(lookAng - c.heading));
        c.heading += diff * Math.min(1, safeDt * 3.5);
        animState = 'threat_display';
      } else if (c.aiState === 'vocalize') {
        animState = 'vocalize_roar';
      } else if (c.aiState === 'sleep') {
        animState = 'sleep_rest';
      } else {
        animState = distPlayer < 16 ? 'alert_look' : 'idle_breathe';
      }

      c.speed = THREE.MathUtils.damp(c.speed, desiredSpeed, 4.5, safeDt);

      if (c.speed > 0.15) {
        const tx = c.targetPos.x - pos.x;
        const tz = c.targetPos.z - pos.z;
        const desiredHeading = Math.atan2(tx, tz);
        const diff = Math.atan2(
          Math.sin(desiredHeading - c.heading),
          Math.cos(desiredHeading - c.heading),
        );
        c.heading += diff * Math.min(1, safeDt * 3.0);

        const nx = pos.x + Math.sin(c.heading) * c.speed * safeDt;
        const nz = pos.z + Math.cos(c.heading) * c.speed * safeDt;
        if (isWalkableLand(this.era, nx, nz)) {
          pos.x = nx;
          pos.z = nz;
          pos.y = THREE.MathUtils.damp(pos.y, getTerrainHeight(this.era, nx, nz), 12, safeDt);
        } else {
          // Turn away from cliff or deep water smoothly
          c.heading += Math.PI * 0.55;
          const escapeAng = c.heading;
          c.targetPos.set(
            pos.x + Math.sin(escapeAng) * 18,
            0,
            pos.z + Math.cos(escapeAng) * 18,
          );
        }
      } else {
        pos.y = THREE.MathUtils.damp(pos.y, getTerrainHeight(this.era, pos.x, pos.z), 10, safeDt);
      }

      c.rig.root.rotation.y = c.heading;
      updateCreatureAnimation(
        c.rig,
        c.anim,
        animState,
        safeDt,
        c.speed / Math.max(1, c.species.speedMps * 0.45),
      );
    }
  }

  public getCompassSummaries(
    playerPos: THREE.Vector3,
    cameraYaw: number,
    scannedIds: Set<string>,
  ): ActiveCreatureSummary[] {
    return this.creatures
      .map((c) => {
        const dx = c.rig.root.position.x - playerPos.x;
        const dz = c.rig.root.position.z - playerPos.z;
        const distance = Math.hypot(dx, dz);
        const worldBearing = Math.atan2(dx, dz);
        let rel = worldBearing - cameraYaw;
        rel = Math.atan2(Math.sin(rel), Math.cos(rel));
        return {
          uid: c.uid,
          speciesId: c.species.id,
          genus: c.species.genus,
          commonName: c.species.commonName,
          distance,
          bearingDeg: THREE.MathUtils.radToDeg(rel),
          habitat: c.species.habitat,
          aiState: c.aiState,
          scanned: scannedIds.has(c.species.id),
        };
      })
      .sort((a, b) => a.distance - b.distance)
      .slice(0, 6);
  }

  public clearAll(): void {
    for (const c of this.creatures) {
      this.scene.remove(c.rig.root);
      disposeCreatureRig(c.rig);
    }
    this.creatures = [];
  }
}
