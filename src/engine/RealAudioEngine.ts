import * as THREE from 'three';
import type { CustomAudioSlot, EraId, RigTemplate, SpeciesEntry } from '../types/paleo';

/**
 * Curated public-domain natural bio-acoustic audio URLs (Wikimedia Commons) +
 * local /audio/ override slots. Fails silently if offline or blocked by CORS—
 * strictly sample-based, NEVER uses Web Audio oscillator synths.
 */
const DEFAULT_SAMPLE_SOURCES: Record<string, string[]> = {
  // Natural real-world bio-acoustics (alligator bellow, elk bugle, bison grunt, cassowary boom, hawk cry, ocean/wind)
  'rig:theropod': [
    '/audio/theropod_roar.ogg',
    'https://upload.wikimedia.org/wikipedia/commons/3/3c/Alligator_bellow.ogg',
  ],
  'rig:ceratopsian': [
    '/audio/ceratopsian_bellow.ogg',
    'https://upload.wikimedia.org/wikipedia/commons/4/41/Bison_bison_sound.ogg',
  ],
  'rig:ornithopod': [
    '/audio/ornithopod_call.ogg',
    'https://upload.wikimedia.org/wikipedia/commons/8/87/Elk_bugle.ogg',
  ],
  'rig:sauropod': [
    '/audio/sauropod_rumble.ogg',
    'https://upload.wikimedia.org/wikipedia/commons/3/3c/Alligator_bellow.ogg',
  ],
  'rig:thyreophoran': [
    '/audio/thyreophoran_grunt.ogg',
    'https://upload.wikimedia.org/wikipedia/commons/4/41/Bison_bison_sound.ogg',
  ],
  'rig:pterosaur': [
    '/audio/pterosaur_cry.ogg',
    'https://upload.wikimedia.org/wikipedia/commons/4/4c/Buteo_jamaicensis_call.ogg',
  ],
  'rig:marine_reptile': [
    '/audio/marine_call.ogg',
    'https://upload.wikimedia.org/wikipedia/commons/6/64/Humpback_whale_song.ogg',
  ],
  'rig:marine_invertebrate': [
    '/audio/hydro_click.ogg',
    'https://upload.wikimedia.org/wikipedia/commons/e/e0/Snapping_shrimp_sound.ogg',
  ],
  'ambience:drumheller_park': [
    '/audio/ambience_canyon_wind.ogg',
    'https://upload.wikimedia.org/wikipedia/commons/8/87/Wind_in_desert.ogg',
  ],
  'ambience:horseshoe_canyon': [
    '/audio/ambience_forest.ogg',
    'https://upload.wikimedia.org/wikipedia/commons/5/5e/Forest_wind.ogg',
  ],
  'ambience:morrison_jurassic': [
    '/audio/ambience_river.ogg',
    'https://upload.wikimedia.org/wikipedia/commons/e/e5/River_stream.ogg',
  ],
  'ambience:bearpaw_sea': [
    '/audio/ambience_sea.ogg',
    'https://upload.wikimedia.org/wikipedia/commons/a/a2/Ocean_waves.ogg',
  ],
  'sfx:footstep': ['/audio/footstep_gravel.ogg'],
  'sfx:excavate': ['/audio/fossil_chisel.ogg'],
  'sfx:lure': ['/audio/acoustic_lure.ogg'],
};

class RealAudioEngineImpl {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private currentAmbienceSource: AudioBufferSourceNode | null = null;
  private currentAmbienceEra: EraId | null = null;

  private bufferCache = new Map<string, AudioBuffer | null>();
  private loadingPromises = new Map<string, Promise<AudioBuffer | null>>();
  private customSlots = new Map<string, CustomAudioSlot>();

  private masterVolume = 0.72;
  private muted = false;
  private unlocked = false;

  public unlock(): void {
    if (this.unlocked && this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;
      this.masterGain.connect(this.ctx.destination);

      this.ambienceGain = this.ctx.createGain();
      this.ambienceGain.gain.value = 0.35;
      this.ambienceGain.connect(this.masterGain);

      this.unlocked = true;
      if (this.currentAmbienceEra) {
        this.startBiomeAmbience(this.currentAmbienceEra);
      }
    } catch {
      // Fail silently if browser blocks AudioContext
    }
  }

  public setMasterVolume(vol: number): void {
    this.masterVolume = THREE.MathUtils.clamp(vol, 0, 1);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.masterVolume,
        this.ctx.currentTime,
        0.04,
      );
    }
  }

  public getMasterVolume(): number {
    return this.masterVolume;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.masterVolume,
        this.ctx.currentTime,
        0.04,
      );
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  /**
   * Registers a user-dropped custom .mp3 / .wav / .ogg audio file in the Audio Pack Manager.
   */
  public async registerCustomSample(
    key: string,
    label: string,
    file: File,
  ): Promise<CustomAudioSlot> {
    this.unlock();
    const prev = this.customSlots.get(key);
    if (prev) {
      URL.revokeObjectURL(prev.objectUrl);
    }
    const objectUrl = URL.createObjectURL(file);
    const slot: CustomAudioSlot = {
      key,
      label,
      fileName: file.name,
      objectUrl,
    };
    this.customSlots.set(key, slot);

    // Decode immediately into AudioBuffer cache
    if (this.ctx) {
      try {
        const arr = await file.arrayBuffer();
        const decoded = await this.ctx.decodeAudioData(arr.slice(0));
        this.bufferCache.set(key, decoded);
      } catch {
        this.bufferCache.set(key, null);
      }
    }

    // Restart ambience if the user replaced the active biome's ambience track
    if (
      this.currentAmbienceEra &&
      key === `ambience:${this.currentAmbienceEra}`
    ) {
      this.startBiomeAmbience(this.currentAmbienceEra);
    }

    return slot;
  }

  public removeCustomSample(key: string): void {
    const prev = this.customSlots.get(key);
    if (prev) {
      URL.revokeObjectURL(prev.objectUrl);
      this.customSlots.delete(key);
      this.bufferCache.delete(key);
    }
  }

  public getCustomSamples(): CustomAudioSlot[] {
    return Array.from(this.customSlots.values());
  }

  private async loadSampleBuffer(key: string): Promise<AudioBuffer | null> {
    if (!this.ctx) return null;
    if (this.bufferCache.has(key)) {
      return this.bufferCache.get(key) ?? null;
    }
    const inFlight = this.loadingPromises.get(key);
    if (inFlight) return inFlight;

    const promise = (async () => {
      const custom = this.customSlots.get(key);
      const urls = custom ? [custom.objectUrl] : DEFAULT_SAMPLE_SOURCES[key] || [];

      for (const url of urls) {
        try {
          const res = await fetch(url, { mode: 'cors' });
          if (!res.ok) continue;
          const contentType = res.headers.get('content-type') || '';
          if (contentType.includes('text/html')) continue; // avoid Vite SPA index fallback
          const arr = await res.arrayBuffer();
          if (arr.byteLength < 256) continue;
          const decoded = await this.ctx!.decodeAudioData(arr);
          this.bufferCache.set(key, decoded);
          return decoded;
        } catch {
          // Silently try next candidate URL; never fall back to oscillator synths
        }
      }

      this.bufferCache.set(key, null);
      return null;
    })();

    this.loadingPromises.set(key, promise);
    const result = await promise;
    this.loadingPromises.delete(key);
    return result;
  }

  public startBiomeAmbience(era: EraId): void {
    this.currentAmbienceEra = era;
    if (!this.ctx || !this.ambienceGain || !this.unlocked) return;

    if (this.currentAmbienceSource) {
      try {
        this.currentAmbienceSource.stop();
        this.currentAmbienceSource.disconnect();
      } catch {
        // ignore
      }
      this.currentAmbienceSource = null;
    }

    const key = `ambience:${era}`;
    this.loadSampleBuffer(key).then((buffer) => {
      if (!buffer || !this.ctx || !this.ambienceGain) return;
      if (this.currentAmbienceEra !== era) return;
      try {
        const src = this.ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        src.connect(this.ambienceGain);
        src.start();
        this.currentAmbienceSource = src;
      } catch {
        // fail silently
      }
    });
  }

  /**
   * Plays a 3D distance-attenuated, stereo-panned creature vocalization sample,
   * naturally scaled in playback rate (0.6x–1.3x) by body length/mass.
   */
  public playCreatureCall(
    species: SpeciesEntry,
    creaturePos: THREE.Vector3,
    listenerPos: THREE.Vector3,
    listenerYaw: number,
    action: 'roar' | 'idle' = 'roar',
  ): void {
    if (!this.ctx || !this.masterGain || this.muted || !this.unlocked) return;

    const dist = creaturePos.distanceTo(listenerPos);
    if (dist > 78) return;

    // Prioritize species-specific user sample, then rig-template default sample
    const speciesKey = `species:${species.id}:${action}`;
    const rigKey = `rig:${species.rigTemplate as RigTemplate}`;
    const chosenKey = this.customSlots.has(speciesKey) ? speciesKey : rigKey;

    this.loadSampleBuffer(chosenKey).then((buffer) => {
      if (!buffer || !this.ctx || !this.masterGain) return;
      try {
        const src = this.ctx.createBufferSource();
        src.buffer = buffer;

        // Body-mass natural playback rate scaling (0.6x for massive sauropods/rexes, up to 1.3x for small raptors/invertebrates)
        const massRate = THREE.MathUtils.clamp(
          1.28 - Math.log10(Math.max(0.4, species.lengthMeters)) * 0.48,
          0.6,
          1.3,
        );
        src.playbackRate.value = massRate * (0.94 + Math.random() * 0.12);

        // 3D inverse-distance attenuation + horizontal stereo panning
        const atten = THREE.MathUtils.clamp(1 - dist / 78, 0.05, 1);
        const gain = this.ctx.createGain();
        gain.gain.value = atten * atten * 0.8;

        const dx = creaturePos.x - listenerPos.x;
        const dz = creaturePos.z - listenerPos.z;
        const rightX = Math.cos(listenerYaw);
        const rightZ = -Math.sin(listenerYaw);
        const panVal = THREE.MathUtils.clamp(
          (dx * rightX + dz * rightZ) / Math.max(4, dist),
          -0.9,
          0.9,
        );

        if (typeof this.ctx.createStereoPanner === 'function') {
          const panner = this.ctx.createStereoPanner();
          panner.pan.value = panVal;
          src.connect(gain);
          gain.connect(panner);
          panner.connect(this.masterGain);
        } else {
          src.connect(gain);
          gain.connect(this.masterGain);
        }

        src.start();
      } catch {
        // fail silently
      }
    });
  }

  public playSfx(slotKey: 'sfx:footstep' | 'sfx:excavate' | 'sfx:lure' | string): void {
    if (!this.ctx || !this.masterGain || this.muted || !this.unlocked) return;
    this.loadSampleBuffer(slotKey).then((buffer) => {
      if (!buffer || !this.ctx || !this.masterGain) return;
      try {
        const src = this.ctx.createBufferSource();
        src.buffer = buffer;
        src.playbackRate.value = 0.92 + Math.random() * 0.16;
        const gain = this.ctx.createGain();
        gain.gain.value = 0.65;
        src.connect(gain);
        gain.connect(this.masterGain);
        src.start();
      } catch {
        // fail silently
      }
    });
  }

  public dispose(): void {
    if (this.currentAmbienceSource) {
      try {
        this.currentAmbienceSource.stop();
      } catch {
        // ignore
      }
      this.currentAmbienceSource = null;
    }
    this.customSlots.forEach((s) => URL.revokeObjectURL(s.objectUrl));
    this.customSlots.clear();
    this.bufferCache.clear();
  }
}

export const RealAudioEngine = new RealAudioEngineImpl();
