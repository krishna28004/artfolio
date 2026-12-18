import { MeshoptDecoder as decoder, MeshoptEncoder as encoder, MeshoptSimplifier as simplify } from "meshoptimizer";
import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";

await Promise.all([decoder.ready,encoder.ready,simplify.ready]);
const base="public/models/exhibition/";
for(const [input,output] of [["standing-daniel","sketcher"],["standing-daniel","viewer"],["casual","reader"]]){
const isPlayer=output==="sketcher";
if (!isPlayer && process.argv.includes("--player-only")) continue;
const source=await readFile(base+input+".glb");
const n=source.readUInt32LE(12);
const gltf=JSON.parse(source.toString("utf8",20,20+n));
const bin=source.subarray(n+28);
const views=gltf.bufferViews.map(v=>{
  const e=v.extensions?.EXT_meshopt_compression;
  if (!e) return bin.subarray(v.byteOffset,v.byteOffset+v.byteLength);
  const data=Buffer.alloc(v.byteLength);
  decoder.decodeGltfBuffer(data,e.count,e.byteStride,bin.subarray(e.byteOffset,e.byteOffset+e.byteLength),e.mode);
  return data;
});
let triangles=0;
for(const mesh of gltf.meshes) for(const p of mesh.primitives){
  const a=gltf.accessors[p.attributes.POSITION], idx=gltf.accessors[p.indices];
  const positions=new Float32Array(views[a.bufferView].buffer,views[a.bufferView].byteOffset,a.count*3);
  const indices=new Uint16Array(views[idx.bufferView].buffer,views[idx.bufferView].byteOffset,idx.count);
  const name=gltf.materials[p.material].name;
  const keep=!isPlayer ? (name.includes("body.body") || name==="man skin" ? .11 : name.includes("fine hair") ? .04 : .36) : name==="man skin" ? .25 : name.includes("suit") ? .39 : name.includes("hair") ? .6 : .22;
  const [small]=simplify.simplify(new Uint32Array(indices),positions,3,Math.floor(idx.count*keep/3)*3,.014,["Permissive"]);
  const [remap,count]=simplify.compactMesh(small);
  if(!count || count>65535 || small.some(v=>v>=count)) throw Error("Invalid model indices");
  idx.count=small.length;
  triangles+=small.length/3;
  views[idx.bufferView]=Buffer.from(new Uint16Array(small).buffer);
  for(const [attribute,id] of Object.entries(p.attributes)){
    const acc=gltf.accessors[id], stride=acc.type==="VEC2"?2:3;
    const bytes=views[acc.bufferView];
    const src=new Float32Array(bytes.buffer,bytes.byteOffset,acc.count*stride);
    const dst=new Float32Array(count*stride);
    for(let i=0;i<remap.length;i++){
      if(remap[i]>=count)continue;
      for(let k=0;k<stride;k++) dst[remap[i]*stride+k]=src[i*stride+k];
    }
    if(attribute==="POSITION"){
      acc.min=[Infinity,Infinity,Infinity];acc.max=[-Infinity,-Infinity,-Infinity];
      for(let i=0;i<dst.length;i+=3){
        const y=dst[i+1], head=Math.min(1,Math.max(0,(y-1.48)/.08));
        // Slim shoulders, proportionally larger cranium, shorter chin and fuller hair.
        const chin=Math.max(0,1-Math.abs(y-1.545)/.09);
        if (isPlayer) {
        dst[i]=(dst[i]+.019)*(1+head*.115-chin*.06)-.019;
        dst[i+1]+=chin*.009+Math.max(0,y-1.68)*.105;
        dst[i+2]+=(dst[i+2]-.05)*.05*head;
        }
        for(let k=0;k<3;k++){
          acc.min[k]=Math.min(acc.min[k],dst[i+k]);acc.max[k]=Math.max(acc.max[k],dst[i+k]);
        }
      }
    }
    acc.count=count;
    views[acc.bufferView]=Buffer.from(dst.buffer);
  }
}
if(isPlayer) delete gltf.materials[0].normalTexture;
for(const [i,img] of gltf.images.entries()){
  const texture=sharp(views[img.bufferView]);
  const alpha=(await texture.metadata()).hasAlpha;
  const size=!isPlayer ? (/normal|NRM|teeth/.test(img.name)?64:256) : [1,6].includes(i)?512:[0,5,7,10].includes(i)?32:192;
  const resized=texture.resize({width:size,height:size,fit:"inside",withoutEnlargement:true});
  if(isPlayer && i===1) resized.modulate({brightness:1.065,saturation:.97});
  img.name="player-texture-"+i;
  img.mimeType=alpha?"image/png":"image/jpeg";
  views[img.bufferView]=await (alpha?resized.png({palette:true}):resized.jpeg({quality:isPlayer ? 89 : 82})).toBuffer();
}
const parts=[];
let length=0,decoded=0;
for(const [i,v] of gltf.bufferViews.entries()){
  let data=views[i];
  v.byteLength=data.length;
  const e=v.extensions?.EXT_meshopt_compression;
  if(e){
    e.count=data.length/e.byteStride;
    data=encoder.encodeGltfBuffer(data,e.count,e.byteStride,e.mode);
    e.byteOffset=length;e.byteLength=data.length;
    v.byteOffset=decoded;decoded+=(v.byteLength+3)&~3;
  }else v.byteOffset=length;
  parts.push(data,Buffer.alloc((-data.length)&3));
  length+=(data.length+3)&~3;
}
gltf.buffers[0].byteLength=length;gltf.buffers[1].byteLength=decoded;
const json=Buffer.from(JSON.stringify(gltf));
const size=(json.length+3)&~3;
const header=Buffer.from(source.subarray(0,20));
header.writeUInt32LE(size+28+length,8);header.writeUInt32LE(size,12);
const block=Buffer.from(source.subarray(20+n,28+n));block.writeUInt32LE(length,0);
const result=Buffer.concat([header,json,Buffer.alloc(size-json.length,32),block,...parts]);
await writeFile(base+output+".glb",result);
console.log({output,bytes:result.length,triangles});
}
