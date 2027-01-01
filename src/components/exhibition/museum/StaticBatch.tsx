import { useLayoutEffect, useRef, type ReactNode } from "react";
import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// Only fixed architecture and furniture belong here. Keep interactable artwork,
// animated characters and their individual hit tests outside this group.
export function StaticBatch({children}: {children: ReactNode}) {
  const ref = useRef<T.Group>(null);
  useLayoutEffect(() => {
    const group = ref.current!;
    group.updateWorldMatrix(true,true);
    const inverse = group.matrixWorld.clone().invert();
    const buckets = new Map<T.Material,T.Mesh[]>();
    const batches: T.Mesh[] = [];
    const hidden: T.Mesh[] = [];
    group.traverse(obj => {
      if (!(obj instanceof T.Mesh) || Array.isArray(obj.material) || obj.material.transparent || !obj.visible) return;
      const list = buckets.get(obj.material) ?? [];
      list.push(obj);
      buckets.set(obj.material,list);
    });
    for (const [material, meshes] of buckets) {
      if (meshes.length < 2) continue;
      const parts = meshes.map(mesh => {
        const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
        g.applyMatrix4(new T.Matrix4().multiplyMatrices(inverse,mesh.matrixWorld));
        if (material.name === "wood-panel") {
          const {position:p,normal:n,uv} = g.attributes;
          for(let i=0;i<p.count;i++) {
            const u = Math.abs(n.getX(i)) > .5 ? p.getZ(i) : p.getX(i);
            uv.setXY(i,u/2.4,p.getY(i)/4.8);
          }
        }
        return g;
      });
      const geometry = mergeGeometries(parts);
      parts.forEach(part => part.dispose());
      if (!geometry) continue;
      const batch = new T.Mesh(geometry,material);
      batch.raycast = () => {};
      batch.matrixAutoUpdate = false;
      group.add(batch);
      batches.push(batch);
      for(const mesh of meshes) { mesh.visible = false; hidden.push(mesh); }
    }
    return () => {
      for (const m of hidden) m.visible = true;
      for (const m of batches) { group.remove(m); m.geometry.dispose(); }
    };
  },[]);
  return <group ref={ref}>{children}</group>;
}
