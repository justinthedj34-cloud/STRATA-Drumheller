import * as THREE from 'three';
import type { CreatureAnimState } from '../types/paleo';
import type { CreatureRig } from './BlockbenchPBRFactory';

export interface AnimBlendState {
  phase: number;
  currentState: CreatureAnimState;
  stateTime: number;
}

export function createAnimBlendState(): AnimBlendState {
  return {
    phase: Math.random() * Math.PI * 2,
    currentState: 'idle_breathe',
    stateTime: 0,
  };
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  return THREE.MathUtils.damp(current, target, lambda, dt);
}

/**
 * Drives smooth blended skeletal animations for every Blockbench rig template:
 * idle_breathe, walk, trot_run, graze_drink, alert_look, threat_display, vocalize_roar, sleep_rest, swim, soar.
 */
export function updateCreatureAnimation(
  rig: CreatureRig,
  anim: AnimBlendState,
  targetState: CreatureAnimState,
  dt: number,
  speedRatio = 1,
): void {
  const safeDt = Math.min(dt, 0.08);
  if (anim.currentState !== targetState) {
    anim.currentState = targetState;
    anim.stateTime = 0;
  }
  anim.stateTime += safeDt;

  // Pace gait frequency naturally by creature size (huge sauropods stride slowly, small raptors zip)
  const sizePace = THREE.MathUtils.clamp(
    Math.pow(6 / Math.max(0.5, rig.species.lengthMeters), 0.35),
    0.45,
    2.2,
  );

  const freq =
    targetState === 'trot_run'
      ? 7.2 * sizePace
      : targetState === 'walk'
        ? 4.2 * sizePace * Math.max(0.5, speedRatio)
        : targetState === 'swim'
          ? 4.8 * sizePace
          : targetState === 'soar'
            ? 3.1 * sizePace
            : 1.8;

  anim.phase += safeDt * freq;
  const p = anim.phase;
  const b = rig.bones;
  const smooth = 8.5;

  // Target bone angles (default neutral)
  let pelvisY = rig.basePelvisY;
  let pelvisPitch = 0;
  let pelvisRoll = 0;
  let torsoPitch = 0;
  let torsoYaw = 0;
  let neckPitch = 0;
  let neckYaw = 0;
  let headPitch = 0;
  let headYaw = 0;
  let jawOpen = 0.04;
  let frillFlare = -0.58;
  let tailYaw1 = Math.sin(p * 0.7) * 0.08;
  let tailYaw2 = Math.sin(p * 0.7 - 0.8) * 0.12;
  let tailYaw3 = Math.sin(p * 0.7 - 1.6) * 0.16;
  let tailPitch1 = 0;

  let legL = 0;
  let legR = 0;
  let shinL = 0;
  let shinR = 0;
  let armL = 0;
  let armR = 0;

  const isQuad =
    rig.species.rigTemplate === 'ceratopsian' ||
    rig.species.rigTemplate === 'sauropod' ||
    rig.species.rigTemplate === 'thyreophoran';

  switch (targetState) {
    case 'idle_breathe': {
      const breath = Math.sin(p * 0.9);
      pelvisY = rig.basePelvisY + breath * 0.025;
      torsoPitch = breath * 0.025;
      neckYaw = Math.sin(p * 0.35) * 0.12;
      headYaw = Math.sin(p * 0.35 + 0.5) * 0.14;
      headPitch = breath * 0.04;
      jawOpen = 0.03 + Math.max(0, breath) * 0.04;
      break;
    }

    case 'walk': {
      const stride = Math.sin(p);
      const bob = Math.abs(Math.cos(p));
      pelvisY = rig.basePelvisY + bob * 0.07;
      pelvisRoll = stride * 0.045;
      torsoYaw = -stride * 0.05;
      neckPitch = Math.sin(p * 2) * 0.05;
      headPitch = -Math.sin(p * 2) * 0.05;
      legL = stride * 0.44;
      legR = -stride * 0.44;
      shinL = Math.max(0, -Math.cos(p)) * 0.38;
      shinR = Math.max(0, Math.cos(p)) * 0.38;
      if (isQuad) {
        armL = -stride * 0.4;
        armR = stride * 0.4;
      } else {
        armL = -0.15 + stride * 0.12;
        armR = -0.15 - stride * 0.12;
      }
      tailYaw1 = -stride * 0.18;
      tailYaw2 = -Math.sin(p - 0.7) * 0.24;
      tailYaw3 = -Math.sin(p - 1.4) * 0.3;
      break;
    }

    case 'trot_run': {
      const stride = Math.sin(p);
      const bob = Math.abs(Math.cos(p));
      pelvisY = rig.basePelvisY + bob * 0.14;
      pelvisPitch = isQuad ? 0.06 : 0.14;
      pelvisRoll = stride * 0.07;
      torsoYaw = -stride * 0.08;
      neckPitch = -0.12 + Math.sin(p * 2) * 0.08;
      headPitch = 0.08;
      jawOpen = 0.14;
      legL = stride * 0.72;
      legR = -stride * 0.72;
      shinL = Math.max(0, -Math.cos(p)) * 0.65;
      shinR = Math.max(0, Math.cos(p)) * 0.65;
      if (isQuad) {
        armL = -stride * 0.65;
        armR = stride * 0.65;
      } else {
        armL = -0.25 + stride * 0.2;
        armR = -0.25 - stride * 0.2;
      }
      tailYaw1 = -stride * 0.24;
      tailYaw2 = -Math.sin(p - 0.6) * 0.3;
      tailYaw3 = -Math.sin(p - 1.2) * 0.38;
      break;
    }

    case 'graze_drink': {
      const chew = Math.sin(p * 1.9);
      pelvisPitch = 0.14;
      torsoPitch = 0.16;
      neckPitch = 0.55 + Math.sin(p * 0.6) * 0.08;
      headPitch = 0.24 + chew * 0.06;
      jawOpen = 0.05 + Math.abs(chew) * 0.16;
      neckYaw = Math.sin(p * 0.45) * 0.22;
      tailYaw1 = Math.sin(p * 0.5) * 0.12;
      break;
    }

    case 'alert_look': {
      pelvisPitch = -0.08;
      neckPitch = -0.24;
      neckYaw = Math.sin(p * 0.85) * 0.48;
      headYaw = Math.sin(p * 0.85 + 0.3) * 0.32;
      headPitch = -0.1;
      frillFlare = -0.35;
      tailPitch1 = 0.12;
      break;
    }

    case 'threat_display': {
      const bob = Math.sin(p * 2.4);
      pelvisY = rig.basePelvisY - 0.08 + Math.abs(bob) * 0.08;
      pelvisPitch = isQuad ? 0.14 : -0.1;
      torsoPitch = bob * 0.1;
      neckPitch = -0.18 + bob * 0.18;
      headYaw = Math.sin(p * 1.6) * 0.35;
      headPitch = bob * 0.2;
      jawOpen = 0.32 + Math.abs(bob) * 0.22;
      frillFlare = -0.18 + bob * 0.14; // Dramatic frill display!
      tailYaw1 = Math.sin(p * 2.2) * 0.42;
      tailYaw2 = Math.sin(p * 2.2 - 0.6) * 0.52;
      tailYaw3 = Math.sin(p * 2.2 - 1.2) * 0.62;
      break;
    }

    case 'vocalize_roar': {
      const heave = Math.sin(p * 1.6);
      pelvisPitch = -0.14;
      torsoPitch = -0.1 + heave * 0.08;
      neckPitch = -0.38 + heave * 0.1;
      headPitch = -0.28 + heave * 0.08;
      jawOpen = 0.58 + Math.max(0, heave) * 0.24; // Wide roar jaw!
      frillFlare = -0.22;
      tailPitch1 = -0.08;
      tailYaw1 = Math.sin(p * 1.2) * 0.2;
      break;
    }

    case 'sleep_rest': {
      const slowBreath = Math.sin(p * 0.45);
      pelvisY = rig.basePelvisY * 0.52 + slowBreath * 0.02;
      pelvisPitch = 0.08;
      neckPitch = 0.38;
      headPitch = 0.22;
      headYaw = 0.35;
      jawOpen = 0.02;
      legL = -0.85;
      legR = -0.85;
      shinL = 1.15;
      shinR = 1.15;
      armL = 0.65;
      armR = 0.65;
      tailYaw1 = 0.42;
      tailYaw2 = 0.48;
      tailYaw3 = 0.45;
      break;
    }

    case 'swim': {
      const wave = Math.sin(p);
      pelvisRoll = wave * 0.08;
      torsoYaw = wave * 0.12;
      neckYaw = -wave * 0.16;
      headYaw = -wave * 0.12;
      tailYaw1 = Math.sin(p - 0.5) * 0.32;
      tailYaw2 = Math.sin(p - 1.2) * 0.46;
      tailYaw3 = Math.sin(p - 2.0) * 0.58;
      break;
    }

    case 'soar': {
      const flap = Math.sin(p);
      pelvisY = rig.basePelvisY + flap * 0.15;
      pelvisPitch = flap * 0.06;
      neckPitch = -0.05;
      break;
    }
  }

  // Apply smoothed transforms to skeletal joints
  b.pelvis.position.y = THREE.MathUtils.damp(b.pelvis.position.y, pelvisY, smooth, safeDt);
  b.pelvis.rotation.x = dampAngle(b.pelvis.rotation.x, pelvisPitch, smooth, safeDt);
  b.pelvis.rotation.z = dampAngle(b.pelvis.rotation.z, pelvisRoll, smooth, safeDt);

  b.torso.rotation.x = dampAngle(b.torso.rotation.x, torsoPitch, smooth, safeDt);
  b.torso.rotation.y = dampAngle(b.torso.rotation.y, torsoYaw, smooth, safeDt);

  b.neck.rotation.x = dampAngle(
    b.neck.rotation.x,
    (rig.species.rigTemplate === 'sauropod' ? -0.6 : 0) + neckPitch,
    smooth,
    safeDt,
  );
  b.neck.rotation.y = dampAngle(b.neck.rotation.y, neckYaw, smooth, safeDt);

  if (b.neckMid) {
    b.neckMid.rotation.x = dampAngle(b.neckMid.rotation.x, neckPitch * 0.45, smooth, safeDt);
    b.neckMid.rotation.y = dampAngle(b.neckMid.rotation.y, neckYaw * 0.55, smooth, safeDt);
  }

  b.head.rotation.x = dampAngle(b.head.rotation.x, headPitch, smooth, safeDt);
  b.head.rotation.y = dampAngle(b.head.rotation.y, headYaw, smooth, safeDt);
  b.jaw.rotation.x = dampAngle(b.jaw.rotation.x, jawOpen, 12, safeDt);

  if (b.frill) {
    b.frill.rotation.x = dampAngle(b.frill.rotation.x, frillFlare, 9, safeDt);
  }

  b.tail1.rotation.y = dampAngle(b.tail1.rotation.y, tailYaw1, smooth, safeDt);
  b.tail1.rotation.x = dampAngle(b.tail1.rotation.x, tailPitch1, smooth, safeDt);
  b.tail2.rotation.y = dampAngle(b.tail2.rotation.y, tailYaw2, smooth, safeDt);
  b.tail3.rotation.y = dampAngle(b.tail3.rotation.y, tailYaw3, smooth, safeDt);

  if (b.legLThigh && b.legRThigh) {
    b.legLThigh.rotation.x = dampAngle(b.legLThigh.rotation.x, legL, smooth, safeDt);
    b.legRThigh.rotation.x = dampAngle(b.legRThigh.rotation.x, legR, smooth, safeDt);
  }
  if (b.legLShin && b.legRShin) {
    b.legLShin.rotation.x = dampAngle(b.legLShin.rotation.x, shinL, smooth, safeDt);
    b.legRShin.rotation.x = dampAngle(b.legRShin.rotation.x, shinR, smooth, safeDt);
  }
  if (b.armL && b.armR) {
    b.armL.rotation.x = dampAngle(b.armL.rotation.x, armL, smooth, safeDt);
    b.armR.rotation.x = dampAngle(b.armR.rotation.x, armR, smooth, safeDt);
  }

  // Pterosaur articulated wingbeat / thermal glide
  if (b.wingLInner && b.wingRInner && b.wingLOuter && b.wingROuter) {
    const isThreat = targetState === 'threat_display';
    const beat = isThreat ? Math.sin(p * 2.2) * 0.55 : Math.sin(p) * 0.48;
    const outerLag = Math.sin(p - 0.65) * 0.42;
    b.wingLInner.rotation.z = dampAngle(b.wingLInner.rotation.z, beat, 9, safeDt);
    b.wingRInner.rotation.z = dampAngle(b.wingRInner.rotation.z, -beat, 9, safeDt);
    b.wingLOuter.rotation.z = dampAngle(b.wingLOuter.rotation.z, outerLag, 9, safeDt);
    b.wingROuter.rotation.z = dampAngle(b.wingROuter.rotation.z, -outerLag, 9, safeDt);
  }

  // Marine reptile hydrofoil flippers
  if (b.flipperFL && b.flipperFR && b.flipperBL && b.flipperBR) {
    const stroke = Math.sin(p * 1.1) * 0.48;
    const rearStroke = Math.sin(p * 1.1 - 1.1) * 0.38;
    b.flipperFL.rotation.z = dampAngle(b.flipperFL.rotation.z, stroke, 8, safeDt);
    b.flipperFR.rotation.z = dampAngle(b.flipperFR.rotation.z, -stroke, 8, safeDt);
    b.flipperBL.rotation.z = dampAngle(b.flipperBL.rotation.z, rearStroke, 8, safeDt);
    b.flipperBR.rotation.z = dampAngle(b.flipperBR.rotation.z, -rearStroke, 8, safeDt);
  }

  // Marine invertebrate undulating lateral swimming flaps (Anomalocaris / Eurypterid)
  if (b.flapsL && b.flapsR) {
    b.flapsL.forEach((f, idx) => {
      f.rotation.z = Math.sin(p * 1.8 - idx * 0.65) * 0.42;
    });
    b.flapsR.forEach((f, idx) => {
      f.rotation.z = -Math.sin(p * 1.8 - idx * 0.65) * 0.42;
    });
  }

  // Cephalopod / Radiodont waving tentacles
  if (b.tentacles) {
    b.tentacles.forEach((t, idx) => {
      t.rotation.x = Math.sin(p * 1.4 + idx * 0.9) * 0.24;
      t.rotation.y = Math.cos(p * 1.2 + idx * 0.7) * 0.18;
    });
  }
}
