import { useMemo } from "react";
import * as T from "three";

// Paired cast-brass contour reliefs flank the main portal. One shared buffer,
// no texture downloads or extra dynamic lights.
export function EntranceReliefs() {
  const contours = useMemo(() => {
    const points: number[] = [];
    for (let ring = 0; ring < 19; ring++) {
      const radius = .18 + ring*.048;
      for (let i=0;i<96;i++) {
        for (const j of [i,i+1]) {
          const a = j*Math.PI/48;
          const r = radius*(1+.12*Math.cos(3*a+radius*2)+.06*Math.sin(5*a));
          points.push(r*Math.cos(a),1.18*r*Math.sin(a),.01+.025*Math.cos(a*3));
        }
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position",new T.Float32BufferAttribute(points,3));
    return g;
  },[]);
  return <group name="entrance-reliefs">
    {[-1,1].map(side => <group key={side} position={[side*4.45,2.2,18.23]} scale={[side,1,1]}>
      <mesh position={[0,0,-.065]}><boxGeometry args={[2.85,3.45,.07]} />
        <meshStandardMaterial color="#302a24" roughness={.76} />
      </mesh>
      <lineSegments geometry={contours}><lineBasicMaterial color="#d6ac71" /></lineSegments>
      <mesh position={[0,1.67,.02]}><boxGeometry args={[2.78,.022,.06]} />
        <meshBasicMaterial color="#ffdfa8" />
      </mesh>
    </group>)}
    <mesh position={[0,.003,23.3]} rotation={[-Math.PI/2,0,0]}>
      <planeGeometry args={[2.38,9.8]} />
      <meshStandardMaterial color="#62302d" roughness={1} />
    </mesh>
    {[-1,1].map(side => <mesh key={side} position={[side*1.12,.005,23.3]} rotation={[-Math.PI/2,0,0]}>
      <planeGeometry args={[.023,9.8]} />
      <meshStandardMaterial color="#ba9564" />
    </mesh>)}
  </group>;
}
