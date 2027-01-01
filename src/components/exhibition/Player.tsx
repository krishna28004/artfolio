"use client";

import { useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { RoundedBox, useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as T from "three";
import type { PlayerPose } from "./Controls";
import { hasLineOfSight, isPositionWalkable } from "./physics/collision";

const { smoothstep, damp } = T.MathUtils;

// The CC0 Daniel scan has shared, metre-scale coordinates across all garments.
// Bind them to the same skeleton so the cuffs and hands turn together.
function bindVisitor(source: T.Group) {
  const model = new T.Group();
  const root = new T.Bone();
  model.add(root);
  const bones = [root];
  function joint(parent: T.Bone, x: number, y: number, z: number) {
    const bone = new T.Bone();
    bone.position.set(x,y,z);
    parent.add(bone);
    bones.push(bone);
    return bone;
  }
  const sides = [-1,1].map(side => {
    const hip = joint(root, side * .105, .88, 0);
    const knee = joint(hip, 0, -.435, .015);
    const foot = joint(knee, 0, -.34, -.04);
    const arm = joint(root, side * .194, 1.425, 0);
    const elbow = joint(arm, side * .068, -.305, -.045);
    return { side, hip, knee, foot, arm, elbow };
  });
  model.updateMatrixWorld(true);
  const skeleton = new T.Skeleton(bones);
  const geometries: T.BufferGeometry[] = [];
  source.traverse(obj => {
    if (!(obj instanceof T.Mesh)) return;
    const g = new T.BufferGeometry();
    g.setIndex(obj.geometry.index);
    for (const name of Object.keys(obj.geometry.attributes)) g.setAttribute(name, obj.geometry.attributes[name]);
    const p = g.getAttribute("position");
    const ids = new Uint16Array(p.count * 4);
    const weights = new Float32Array(p.count * 4);
    for (let i=0;i<p.count;i++) {
      const x = p.getX(i), y = p.getY(i), base = x < 0 ? 1 : 6;
      // The scan's centreline is offset. Its only exposed skin between boots
      // and collar is the hands, including a separate nail primitive.
      const edge = Math.abs(x + .013);
      const hand = y > .65 && y < 1.035 && obj.material.name.startsWith("man skin");
      const arm = hand ? 1 : smoothstep(edge, .193, .224) * (1-smoothstep(y,1.36,1.51)) * smoothstep(y,.84,.877);
      const leg = (1-arm) * (1-smoothstep(y,.745,.94)) * smoothstep(edge,0,.065);
      const knee = 1-smoothstep(y,.36,.54);
      const ankle = 1-smoothstep(y,.095,.21);
      const elbow = 1-smoothstep(y,1.035,1.21);
      const k = i*4;
      ids[k+1] = base;
      ids[k+2] = base+1;
      ids[k+3] = base+2;
      weights[k] = 1-leg;
      weights[k+1] = leg*(1-knee);
      weights[k+2] = leg*(knee-ankle);
      weights[k+3] = leg*ankle;
      if (arm > 0) {
        weights[k] = 1-leg-arm;
        ids[k+2] = base+3;
        ids[k+3] = base+4;
        weights[k+2] = arm*(1-elbow);
        weights[k+3] = arm*elbow;
      }
    }
    g.setAttribute("skinIndex",new T.Uint16BufferAttribute(ids,4));
    g.setAttribute("skinWeight",new T.Float32BufferAttribute(weights,4));
    geometries.push(g);
    const mesh = new T.SkinnedMesh(g,obj.material);
    mesh.position.copy(obj.position);
    mesh.updateMatrixWorld();
    mesh.bind(skeleton,mesh.matrixWorld);
    mesh.frustumCulled = false;
    mesh.raycast = () => {};
    model.add(mesh);
  });
  model.scale.set(.835,.912,.90);
  return { model, sides, skeleton, geometries };
}

export function Player({ pose, paused, reduced, onReady }: {
  pose: RefObject<PlayerPose | null>; paused: boolean; reduced: boolean; onReady: () => void;
}) {
  const { scene } = useGLTF("/models/exhibition/sketcher.glb");
  const rig = useMemo(() => bindVisitor(scene), [scene]);
  const shadow = useRef<T.Mesh>(null);
  const actor = useRef<T.Group>(null);
  const motion = useMemo(() => ({
    previous: new T.Vector3(), offset: new T.Vector3(), candidate: new T.Vector3(),
    initialized:false, phase:0, pace:0, air:0, landing:0, wasAirborne:false, boom:0, heading:Math.PI,
  }), []);
  useLayoutEffect(() => {
    onReady();
    return () => {
      rig.skeleton.dispose();
      rig.geometries.forEach(g => g.dispose());
    };
  }, [rig, onReady]);

  useFrame(({camera}, delta) => {
    const player = pose.current, body = actor.current;
    if (!player || !body || paused) return;
    const dt = Math.min(delta,.05);
    const m = motion, pos = player.position;
    if (!m.initialized) {
      m.previous.copy(pos);
      m.initialized = true;
    }
    const dx = pos.x-m.previous.x, dz = pos.z-m.previous.z;
    const travel = Math.hypot(dx,dz);
    m.previous.copy(pos);

    if (travel > .0001) {
      const turn = Math.atan2(dx,dz)-m.heading;
      m.heading += Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-16*dt));
    }
    const height = player.jump ?? 0;
    if (m.wasAirborne && !player.airborne) m.landing = 1;
    m.wasAirborne = Boolean(player.airborne);
    m.landing = damp(m.landing,0,12,dt);
    m.air = damp(m.air,player.airborne ? 1 : 0,16,dt);
    if (shadow.current) shadow.current.position.y = (player.floor ?? 0)+.012;
    m.pace = player.pace ?? 0;
    m.phase = player.phase ?? 0;
    const run = smoothstep(m.pace,3,5.8);
    const stride = smoothstep(m.pace,0,2.8)*(1-m.air);
    for (const limb of rig.sides) {
      const swing = Math.sin(m.phase)*limb.side*stride;
      const lift = Math.max(0,Math.cos(m.phase)*limb.side)**2*stride;
      const bend = m.landing*.38;
      limb.hip.rotation.x = -swing*(.48+.18*run)-lift*.36-bend*.5-m.air*(.47+.32*limb.side);
      limb.knee.rotation.x = bend+lift*(.77+.53*run)+m.air*(.85-.18*limb.side);
      limb.foot.rotation.x = -limb.knee.rotation.x*.48;
      limb.arm.rotation.x = swing*(.295+.155*run)+.075-m.air*.26;
      limb.arm.rotation.z = limb.side*(.036+.024*stride+m.air*.21);
      limb.elbow.rotation.x = -.13-stride*(.16+.57*run)+.1*swing-m.air*.38;
    }
    body.position.set(pos.x,0,pos.z);
    body.rotation.y = m.heading;
    rig.model.position.y = height-.026*m.landing-.048*stride*Math.sin(m.phase)**2;
    rig.model.rotation.y = reduced ? 0 : -.052*stride*Math.sin(m.phase);
    // Pitch about the hips instead of pushing both feet forwards on sprint.
    rig.model.rotation.x = run*.065;
    rig.model.position.z = -Math.sin(rig.model.rotation.x)*.8;
    // Shorten immediately at walls. Ease back out only when the path is clear.
    m.offset.set(.54,-.38,2.62).applyQuaternion(camera.quaternion);
    let ratio = 1;
    for (;ratio > 0;ratio -= .08) {
      const target = m.candidate.copy(pos).addScaledVector(m.offset,ratio);
      if (target.y > .35 && target.y < 3.26 && isPositionWalkable(target,.19) &&
          hasLineOfSight(pos,target,undefined,1)) break;
    }
    ratio = Math.max(0,ratio);
    m.boom = Math.min(ratio,damp(m.boom,ratio,10,dt));
    player.cameraOffset = true;
    camera.position.copy(pos).addScaledVector(m.offset,m.boom);
    body.visible = m.boom > .52;
  });
  return <group name="gallery-player" ref={actor}>
    <primitive object={rig.model}>
      <group name="sketch-pack" position={[0,1.185,-.18]} rotation={[-.08,0,0]}>
        <RoundedBox args={[.34,.435,.17]} radius={.061} smoothness={2} raycast={() => {}}>
          <meshStandardMaterial color="#95613a" roughness={.84} />
        </RoundedBox>
        <RoundedBox args={[.285,.16,.064]} radius={.023} smoothness={2} position={[0,-.086,-.094]} raycast={() => {}}>
          <meshStandardMaterial color="#794527" roughness={.85} />
        </RoundedBox>
        <mesh position={[0,.085,-.086]} raycast={() => {}}>
          <boxGeometry args={[.086,.048,.008]} />
          <meshStandardMaterial color="#e4c695" />
        </mesh>
        {[-1,1].map(side => <mesh key={side} position={[side*.115,.09,.185]} rotation={[0,Math.PI/2,0]} scale={[.17,.24,.185]} raycast={() => {}}>
          <torusGeometry args={[1,.104,6,24]} />
          <meshStandardMaterial color="#654024" />
        </mesh>)}
      </group>
    </primitive>
    <mesh ref={shadow} rotation={[-Math.PI/2,0,0]} position={[0,.009,0]} scale={[.34,.23,1]} raycast={() => {}}>
      <circleGeometry args={[1,24]} />
      <meshBasicMaterial color="#000000" transparent opacity={.38} depthWrite={false} />
    </mesh>
  </group>;
}
