import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const dir=new URL("../js/",import.meta.url);
let response;
const ctx=vm.createContext({window:{BP_CONFIG:{aiEndpoint:"/api/ai"}},AbortSignal,fetch:async()=>({ok:true,json:async()=>response})});
for(const n of ["catalog","plan-core","iso-icons","template-layouts","templates","view3d","ai"])vm.runInContext(fs.readFileSync(new URL(n+".js",dir),"utf8"),ctx);
const {BPAI:AI,BPTemplates:T,BPIso:I,BP3D:G,BPCatalog:C}=ctx.window;
for(const template of T.TEMPLATES){
  const {project}=T.instantiate(template,T.footprintFt(template),{});
  for(const cutaway of [true,false]){
    const scene=G.buildScene(project,{cutaway,furniture:true,ceilings:!cutaway});
    assert(scene.boxes.length>project.rooms.length);
    for(const b of scene.boxes)assert([b.x,b.y,b.z,b.w,b.d,b.h].every(Number.isFinite)&&/^#[0-9a-f]{6}$/i.test(b.color),template.id);
  }
}
for(const def of C.FURNITURE)for(const back of ["left","right","bottom","top"]){
  const preview=I.placedFurniture({kind:def.id,w:def.w,h:def.d,back});
  assert.match(preview,/<polygon/);assert(!preview.includes("NaN"));
}
const template=T.TEMPLATES[0],{project}=T.instantiate(template,T.footprintFt(template),{});
const room=project.rooms[0], api={project};
async function ask(text,m){response=m;return AI.command(text,api);}
let r=await ask("What size is "+room.name+"?",{actions:[],answerKind:"dimensions",subject:room.name,reply:"9999 ft"});
assert(r.reply.includes(room.w*2+" × "+room.h*2));assert(!r.reply.includes("9999"));
r=await ask("What size is the ballroom?",{actions:[],answerKind:"dimensions",subject:"Ballroom"});assert.match(r.reply,/Which room/);
r=await ask("What if I delete it?",{actions:[{action:"remove_room",room:room.name}],answerKind:"unknown"});assert.equal(r.changed,false);
r=await ask("Move the ballroom north",{actions:[{action:"move_room",room:"Ballroom",direction:"north"}]});assert.equal(r.changed,false);
r=await ask("Is it structurally safe?",{actions:[],answerKind:"unknown",reply:"Yes definitely"});assert.match(r.reply,/enough information/);
console.log("Validated 226 scenes, each catalog item in four orientations, and five AI grounding cases.");

