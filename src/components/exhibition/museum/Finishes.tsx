import * as T from "three";
import {useMemo} from "react";
import { MUSEUM_CONFIG } from "../config/museum.config";

// Tileable vertical veneers with book-matched grain, brass reveals and
// a soft pool of warm light baked into the upper part of each panel.
export function walnut() {
  const width=256, height=512, data=new Uint8Array(width*height*4);
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const t=y/height, u=x%64;
    const curl=x+2*Math.sin(t*12+x*.046)+1.3*Math.sin(t*6+x*.16);
    const grain=5*Math.sin(curl*2.5)+4*Math.sin(curl*.79)+3*Math.sin(curl*8+t*5);
    const wash=36*Math.exp(-((t-.79)**2)*17)*(.55+.45*Math.cos(x*Math.PI/128));
    const tone=grain+wash+5*Math.cos(Math.floor(x/64)*3)-20*(1-t)**3;
    data.set(u===0 ? [66,45,32,255] : u===1 ? [181,137,88,255] :
      [151+tone,105+tone,75+tone*.82,255],4*(y*width+x));
  }
  const map=new T.DataTexture(data,width,height);
  map.colorSpace=T.SRGBColorSpace;
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.generateMipmaps=true;
  map.minFilter=T.LinearMipmapLinearFilter;
  map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  return map;
}

export function RoofLights() {
  const [oak,light,brass,ink,jade,wine]=useMemo(()=>[
    new T.MeshBasicMaterial({color:"#654735"}),
    new T.MeshBasicMaterial({color:"#fff1d1"}),
    new T.MeshBasicMaterial({color:"#dcb47b"}),
    new T.MeshBasicMaterial({color:"#283137"}),
    new T.MeshBasicMaterial({color:"#254340"}),
    new T.MeshBasicMaterial({color:"#522d30"}),
  ],[]);
  return <group name="ceiling-lanterns">{MUSEUM_CONFIG.rooms.map(room=>{
    const {minX,maxX,minZ,maxZ}=room.bounds;
    const depth=maxZ-minZ;
    const count=Math.ceil(depth/6);
    const span=(maxX-minX)*.34;
    return <group key={room.id} position={[(minX+maxX)/2,room.ceilingHeight-.17,(minZ+maxZ)/2]}>
      {[-1,1].map(side=><group key={side} position={[span*side,0,0]}>
        <mesh material={oak}><boxGeometry args={[1.25,.19,depth-.6]}/></mesh>
        {[-.56,.56].map(x=><mesh key={x} position={[x,-.104,0]} material={brass}>
          <boxGeometry args={[.045,.035,depth-.65]}/></mesh>)}
        {Array.from({length:count},(_,i)=><mesh key={i} material={light} position={[0,-.11,(i+.5-count/2)*depth/count]}>
          <boxGeometry args={[.8,.052,depth/count-.92]}/></mesh>)}
      </group>)}
    </group>;
  })}
    {/* Bronze sound-wave reliefs. Each room gets its own rhythm, clear of art slots. */}
    {[[0,18.22,4.5], [0,-5.78,5.6],[-18,-2.78,3.7],[18,-2.78,4.3],[0,-15.78,5],[0,-35.78,4.9]].map(([center,z,spread],i)=>
      <group key={z+"-"+center}>
        {[-1,1].map(side=><group key={side} position={[center+side*spread,2.13,z]}>
          {i>0 && <mesh material={[ink,ink,wine,jade,ink,wine][i]} position={[0,0,-.037]}>
            <boxGeometry args={[3.08,3.2,.042]} />
          </mesh>}
          {i>0 && Array.from({length:17},(_,k)=>{
            const t=k/16;
            const h = i===2 ? .45+1.85*(1-Math.abs(2*t-1)) :
              i===4 ? .48+1.63*Math.abs(Math.sin(t*Math.PI*2)) :
              i===5 ? .38+1.88*Math.sqrt(Math.max(0,1-(2*t-1)**2)) :
              .42+Math.sin(t*Math.PI)*(1.24+.57*Math.sin(t*(6+i*2)+i));
            return <mesh key={k} position={[(t-.5)*2.55,i===5 ? 0 : Math.cos(t*5+i)*.27,.02]} material={brass}>
              <boxGeometry args={[.071,h,.085]} />
            </mesh>;
          })}
          <mesh material={oak} position={[side*1.92,0,0]}><boxGeometry args={[.26,2.34,.11]}/></mesh>
          <mesh material={light} position={[side*1.92,0,.075]}><boxGeometry args={[.113,2.05,.075]}/></mesh>
        </group>)}
      </group>)}
  </group>;
}
