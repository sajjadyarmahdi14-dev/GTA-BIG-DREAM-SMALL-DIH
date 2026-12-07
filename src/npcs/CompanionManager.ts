import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld.ts';
import type { Vehicle } from '../vehicles/Vehicle.ts';
import type { CharacterRelationshipState, SpecialCharacterId } from './NPCTypes.ts';
import { NPC_BOTTOM_OFFSET, NPC_CAPSULE_HALF_HEIGHT, NPC_CAPSULE_RADIUS, type NPCEntity } from './NPCEntity.ts';

export class CompanionManager {
  private companions: NPCEntity[] = [];
  private boardingTimer = 0;
  private followStuckStrikes = 0;
  private combatAssistCooldown = 0;

  public getActiveCompanion(): NPCEntity | null {
    return this.companions[0] ?? null;
  }

  public hasCompanion(): boolean {
    return this.companions.length > 0;
  }

  public recruit(
    npc: NPCEntity,
    activeVehicle: Vehicle | null,
    stance?: CharacterRelationshipState['stance'],
  ): void {
    const existing = this.getActiveCompanion();
    if (existing && existing !== npc) {
      this.dismiss(activeVehicle);
    }
    if (!this.companions.includes(npc)) {
      this.companions.push(npc);
    }

    npc.isCompanion = true;
    npc.memory.wasRecruited = true;
    npc.memory.wasDismissedOrAbandoned = false;
    npc.health = Math.max(npc.health, Math.round(npc.maxHealth * 0.75));
    npc.collider.setEnabled(true);
    npc.mesh.root.visible = true;
    npc.mesh.root.rotation.set(0, npc.yaw, 0);
    npc.state = 'Following';
    npc.stateTimer = 2.0;
    this.followStuckStrikes = 0;
    this.boardingTimer = 0;

    if (stance === 'loyal_partner') {
      if (npc.spec.specialId === 'amir') npc.setBark('All in with you, cousin—watch our blind spot.', 3.4);
      else if (npc.spec.specialId === 'mersad') npc.setBark('DAY ONE CREW!! Let us own this avenue!', 3.4);
      else if (npc.spec.specialId === 'sajjad') npc.setBark('Twin juggernauts rolling out! Stay sharp!', 3.4);
      else npc.setBark('Got your back all the way!', 3.0);
    } else if (stance === 'strained') {
      if (npc.spec.specialId === 'amir') npc.setBark('I am riding along—just do not pull another stunt.', 3.4);
      else if (npc.spec.specialId === 'mersad') npc.setBark('Alright, coming—but you still owe me backup.', 3.4);
      else if (npc.spec.specialId === 'sajjad') npc.setBark('Only doing this because Marco expects backup.', 3.4);
      else npc.setBark('Alright, let us get it over with.', 3.0);
    } else if (npc.spec.specialId === 'amir') {
      npc.setBark('Alright, lead the way. Don’t do anything dumb.', 3.4);
    } else if (npc.spec.specialId === 'mersad') {
      npc.setBark('BET! We rolling together?! Put some bass on!', 3.4);
    } else if (npc.spec.specialId === 'sajjad') {
      npc.setBark('Fine, I’ll spot you. Try to match my pace.', 3.4);
    } else {
      npc.setBark('Alright, I got your back!', 3.0);
    }

    if (activeVehicle) {
      this.onPlayerEnterVehicle(activeVehicle);
    }
  }

  public toggleWaitFollow(activeVehicle: Vehicle | null): 'Following' | 'Waiting' | null {
    const c = this.getActiveCompanion();
    if (!c) return null;
    if (c.state === 'RidingVehicle' || c.state === 'EnteringVehicle') {
      c.setBark('Still inside the car! Park first if you want me out.', 2.6);
      return c.state === 'RidingVehicle' ? 'Following' : null;
    }
    if (c.state === 'Waiting') {
      c.state = 'Following';
      c.setBark('Back on you. Let’s move.', 2.5);
      if (activeVehicle) this.onPlayerEnterVehicle(activeVehicle);
      return 'Following';
    }
    c.state = 'Waiting';
    c.vx = 0;
    c.vz = 0;
    c.setBark('Aight, holding down this spot.', 2.6);
    return 'Waiting';
  }

  public setWaiting(wait: boolean, activeVehicle: Vehicle | null): void {
    const c = this.getActiveCompanion();
    if (!c || c.state === 'RidingVehicle') return;
    if (wait) {
      c.state = 'Waiting';
      c.vx = 0;
      c.vz = 0;
      c.setBark('Waiting right here.', 2.4);
    } else {
      c.state = 'Following';
      c.setBark('Right behind you!', 2.4);
      if (activeVehicle) this.onPlayerEnterVehicle(activeVehicle);
    }
  }

  public suspendForInterior(): void {
    const c = this.getActiveCompanion();
    if (!c) return;
    if (c.state === 'Following') {
      c.state = 'Waiting';
      c.vx = 0;
      c.vz = 0;
    }
    c.collider.setEnabled(false);
    c.mesh.root.visible = false;
  }

  public restoreFromInterior(exitX: number, exitY: number, exitZ: number): void {
    const c = this.getActiveCompanion();
    if (!c) return;
    c.collider.setEnabled(true);
    if (c.state === 'Waiting' || c.state === 'Following') {
      const spotX = exitX + 1.5;
      const spotZ = exitZ + 0.4;
      c.setPosition(spotX, exitY + NPC_BOTTOM_OFFSET, spotZ);
      c.state = 'Following';
      c.mesh.root.visible = true;
      c.setBark('Right outside waiting for you!', 2.4);
    }
  }

  public dismiss(activeVehicle: Vehicle | null, physics?: PhysicsWorld): void {
    const c = this.companions.shift();
    if (!c) return;

    if (c.state === 'RidingVehicle' && activeVehicle && c.assignedVehicleId === activeVehicle.id) {
      const exitSpot = physics ? this.pickSafeExit(activeVehicle, physics) : activeVehicle.getPassengerExitCandidates()[0];
      activeVehicle.vacatePassenger();
      c.exitVehicleSeat(exitSpot.x, exitSpot.y, exitSpot.z, activeVehicle.yaw);
    }

    c.isCompanion = false;
    c.assignedVehicleId = null;
    c.memory.wasDismissedOrAbandoned = true;
    c.state = 'Idle';
    c.stateTimer = 4.0;
    c.vx = 0;
    c.vz = 0;

    if (c.spec.specialId === 'amir') {
      c.setBark('Catch you around, cousin. Watch the heat.', 3.2);
    } else if (c.spec.specialId === 'mersad') {
      c.setBark('Peace! Text me when the next chaos starts!', 3.2);
    } else if (c.spec.specialId === 'sajjad') {
      c.setBark('Good, I gotta hit chest and shoulders anyway.', 3.2);
    } else {
      c.setBark('See you later!', 2.8);
    }
  }

  public notifyPlayerAction(kind: 'punch' | 'steal' | 'wanted', wantedLevel: number): void {
    const c = this.getActiveCompanion();
    if (!c || !c.isAlive() || c.barkTimer > 0.6) return;

    if (kind === 'steal') {
      if (c.spec.specialId === 'mersad') c.setBark('YO WE JUST JACKED A WHIP?! LEGENDARY!', 3.0);
      else if (c.spec.specialId === 'amir') c.setBark('Clean boost. Keep it off the radar.', 3.0);
      else if (c.spec.specialId === 'sajjad') c.setBark('Hope the suspension handles 220 lbs of muscle.', 3.0);
    } else if (kind === 'wanted' && wantedLevel >= 1) {
      if (c.spec.specialId === 'amir') c.setBark('We got heat! Drive smart and break line of sight!', 3.2);
      else if (c.spec.specialId === 'mersad') c.setBark('SIRENS?! OH WE ARE IN A MOVIE NOW!', 3.2);
      else if (c.spec.specialId === 'sajjad') c.setBark('Tell the cops I look huge under the helicopter lights!', 3.2);
    } else if (kind === 'punch') {
      if (c.spec.specialId === 'sajjad') c.setBark('Not bad, need more tricep extension though!', 2.6);
      else if (c.spec.specialId === 'amir') c.setBark('Handle your business cleanly.', 2.6);
      else if (c.spec.specialId === 'mersad') c.setBark('OOOOOH HE CAUGHT HANDS!', 2.6);
    }
  }

  public onPlayerEnterVehicle(vehicle: Vehicle): void {
    const c = this.getActiveCompanion();
    if (!c || !c.isAlive()) return;
    if (c.state === 'Waiting') return;

    if (vehicle.isFullForPassenger()) {
      c.setBark('Vehicle is full! No seat open for me!', 3.0);
      return;
    }

    c.state = 'EnteringVehicle';
    c.assignedVehicleId = vehicle.id;
    this.boardingTimer = 0;
  }

  public onPlayerExitVehicle(vehicle: Vehicle, physics: PhysicsWorld): void {
    const c = this.getActiveCompanion();
    if (!c) return;

    if (c.state === 'RidingVehicle' && c.assignedVehicleId === vehicle.id) {
      const exitSpot = this.pickSafeExit(vehicle, physics);
      vehicle.vacatePassenger();
      c.exitVehicleSeat(exitSpot.x, exitSpot.y, exitSpot.z, vehicle.yaw);
      c.setBark('Stepping out with you.', 2.2);
    } else if (c.state === 'EnteringVehicle') {
      c.assignedVehicleId = null;
      c.state = 'Following';
    }
  }

  private pickSafeExit(vehicle: Vehicle, physics: PhysicsWorld): { x: number; y: number; z: number } {
    const candidates = vehicle.getPassengerExitCandidates();
    const exclude = new Set([vehicle.collider.handle]);
    for (const cand of candidates) {
      if (
        physics.isCapsuleSpotClear(
          cand.x,
          cand.y + NPC_BOTTOM_OFFSET + 0.05,
          cand.z,
          NPC_CAPSULE_HALF_HEIGHT,
          NPC_CAPSULE_RADIUS,
          exclude,
        )
      ) {
        return cand;
      }
    }
    return candidates[0];
  }

  public update(
    dt: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    playerYaw: number,
    activeVehicle: Vehicle | null,
    physics: PhysicsWorld,
    allNpcs: readonly NPCEntity[],
    relationships?: Readonly<Record<SpecialCharacterId, CharacterRelationshipState>>,
  ): void {
    const c = this.getActiveCompanion();
    if (!c || !c.isAlive()) return;

    if (c.state === 'Talking') return;

    // 1. Currently seated inside player's vehicle
    if (c.state === 'RidingVehicle') {
      if (!activeVehicle || c.assignedVehicleId !== activeVehicle.id) {
        c.assignedVehicleId = null;
        c.exitVehicleSeat(playerX + 1.5, playerY - 0.9, playerZ, playerYaw);
        return;
      }
      const seat = activeVehicle.getPassengerSeatWorldPose();
      c.syncVehicleSeat(seat.x, seat.y, seat.z, activeVehicle.yaw);
      c.updateVisualAnimation(dt, 0);
      return;
    }

    // 2. Approaching passenger door to board player's vehicle
    if (c.state === 'EnteringVehicle') {
      if (!activeVehicle) {
        c.assignedVehicleId = null;
        c.state = 'Following';
        return;
      }
      if (activeVehicle.isFullForPassenger()) {
        c.assignedVehicleId = null;
        c.state = 'Following';
        c.setBark('No passenger room left!', 2.6);
        return;
      }

      this.boardingTimer += dt;
      const door = activeVehicle.getPassengerDoorTarget();
      const distDoor = Math.hypot(door.x - c.x, door.z - c.z);
      const distVehicleCenter = Math.hypot(activeVehicle.x - c.x, activeVehicle.z - c.z);

      // Finish boarding smoothly once adjacent to vehicle OR catch-up board if player drives off
      const playerDrivingOff = distDoor > 15 || this.boardingTimer > 2.4;
      if (distDoor < 2.65 || distVehicleCenter < 3.5 || playerDrivingOff) {
        if (activeVehicle.boardPassenger(c.spec.id)) {
          const seat = activeVehicle.getPassengerSeatWorldPose();
          c.enterVehicleSeat(seat.x, seat.y, seat.z, activeVehicle.yaw, activeVehicle.id);
          return;
        }
      }

      const res = c.stepMovement(
        dt,
        door.x,
        door.z,
        6.2,
        physics,
        allNpcs,
        playerX,
        playerZ,
        true,
        true,
      );
      c.updateVisualAnimation(dt, res.horizSpeed);
      return;
    }

    // 3. Waiting stationary at ordered position
    if (c.state === 'Waiting') {
      c.vx = THREE.MathUtils.lerp(c.vx, 0, Math.min(1, dt * 8));
      c.vz = THREE.MathUtils.lerp(c.vz, 0, Math.min(1, dt * 8));
      if (Math.hypot(playerX - c.x, playerZ - c.z) < 6) {
        c.faceTowards(playerX, playerZ, dt, 4);
      }
      c.syncVisualPosition();
      c.updateVisualAnimation(dt, 0);
      return;
    }

    // 4. Following the player on foot (or chasing slow car before boarding)
    if (activeVehicle && !activeVehicle.isFullForPassenger() && Math.hypot(activeVehicle.x - c.x, activeVehicle.z - c.z) < 28) {
      c.state = 'EnteringVehicle';
      c.assignedVehicleId = activeVehicle.id;
      this.boardingTimer = 0;
      return;
    }

    this.combatAssistCooldown = Math.max(0, this.combatAssistCooldown - dt);
    if (!activeVehicle) {
      let nearestHostile: NPCEntity | null = null;
      let bestHostileDist = 11.5;
      for (const other of allNpcs) {
        if (!other.spec.isMissionHostile || !other.isAlive()) continue;
        const d = Math.hypot(other.x - c.x, other.z - c.z);
        if (d < bestHostileDist) {
          bestHostileDist = d;
          nearestHostile = other;
        }
      }
      if (nearestHostile) {
        if (bestHostileDist > 1.75) {
          const assist = c.stepMovement(
            dt,
            nearestHostile.x,
            nearestHostile.z,
            5.4,
            physics,
            allNpcs,
            playerX,
            playerZ,
            false,
            true,
          );
          c.updateVisualAnimation(dt, assist.horizSpeed);
        } else {
          c.faceTowards(nearestHostile.x, nearestHostile.z, dt, 14);
          if (this.combatAssistCooldown <= 0) {
            const rel = c.spec.specialId ? relationships?.[c.spec.specialId] : undefined;
            const punchDamage =
              rel?.stance === 'loyal_partner' ? 29 : rel?.stance === 'strained' || rel?.stance === 'estranged' ? 18 : 24;
            const nextCooldown =
              rel?.stance === 'loyal_partner' ? 0.85 : rel?.stance === 'strained' || rel?.stance === 'estranged' ? 1.55 : 1.15;
            c.punchAnimTimer = 0.28;
            this.combatAssistCooldown = nextCooldown;
            nearestHostile.takeDamage(punchDamage, c.x, c.z, false, c.spec.id);
          }
          c.updateVisualAnimation(dt, 0);
        }
        return;
      }
    }

    // Follow position trails slightly behind and to the right shoulder so camera view stays clear
    const sideAngle = playerYaw + Math.PI * 0.78;
    const desiredX = playerX - Math.sin(sideAngle) * 2.35;
    const desiredZ = playerZ - Math.cos(sideAngle) * 2.35;
    const distToPlayer = Math.hypot(playerX - c.x, playerZ - c.z);
    const distToGoal = Math.hypot(desiredX - c.x, desiredZ - c.z);

    // Distance catchup / unstuck recovery
    if (distToPlayer > 44 || this.followStuckStrikes >= 3) {
      this.followStuckStrikes = 0;
      const safe = this.findSafeFollowTeleport(playerX, playerY, playerZ, playerYaw, physics);
      if (safe) {
        c.x = safe.x;
        c.z = safe.z;
        c.y = safe.y + NPC_BOTTOM_OFFSET;
        c.vx = 0;
        c.vz = 0;
        c.body.setNextKinematicTranslation({ x: c.x, y: c.y, z: c.z });
        c.syncVisualPosition();
      }
    }

    let speed = 0;
    if (distToGoal > 1.0 && distToPlayer > 2.0) {
      if (distToPlayer > 11) speed = 8.2;
      else if (distToPlayer > 5.2) speed = 5.6;
      else speed = 3.6;
    }

    const res = c.stepMovement(
      dt,
      desiredX,
      desiredZ,
      speed,
      physics,
      allNpcs,
      playerX,
      playerZ,
      Boolean(activeVehicle),
    );
    if (res.stuck) {
      this.followStuckStrikes += 1;
    } else if (res.horizSpeed > 1.2) {
      this.followStuckStrikes = 0;
    }

    if (res.horizSpeed < 0.25 && distToPlayer < 4.5) {
      c.faceTowards(playerX, playerZ, dt, 4);
      c.syncVisualPosition();
    }
    c.updateVisualAnimation(dt, res.horizSpeed);
  }

  private findSafeFollowTeleport(
    px: number,
    py: number,
    pz: number,
    yaw: number,
    physics: PhysicsWorld,
  ): { x: number; y: number; z: number } | null {
    const feetBaseY = Math.max(0.05, py - 0.9);
    const angles = [yaw + Math.PI * 0.8, yaw - Math.PI * 0.8, yaw + Math.PI, yaw + Math.PI * 0.5, yaw - Math.PI * 0.5];
    for (const a of angles) {
      const tx = px - Math.sin(a) * 3.0;
      const tz = pz - Math.cos(a) * 3.0;
      if (
        physics.isCapsuleSpotClear(
          tx,
          feetBaseY + NPC_BOTTOM_OFFSET,
          tz,
          NPC_CAPSULE_HALF_HEIGHT,
          NPC_CAPSULE_RADIUS,
        )
      ) {
        return { x: tx, y: feetBaseY, z: tz };
      }
    }
    return null;
  }
}
