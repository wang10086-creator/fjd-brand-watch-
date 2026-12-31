import {addDay} from '../report-cycle.js';

// A reference can only originate from the private, authenticated monitor.
// A JSON flag from an import or a public snapshot cannot suppress verification.
const cold=new WeakSet();
export function isColdReport(r){return cold.has(r)&&r.status==='published';}
export async function loadFormalCache({paths,refs={},load,verify,day,light=false,required=new Set()}){
 const reports={},waiting=new Map();
 const recent=paths.map(p=>p.split('/').pop().slice(0,10)).sort().slice(-3);
 const from=addDay(day,-2);
 async function read(path,d,ref){
  const r=await load(path);
  if(!r||r.day!==d)throw Error('外部正式日报归属日与路径不一致');
  await verify(r);
  if(ref?.checksum&&r.checksum!==ref.checksum)throw Error('正式日报与历史索引校验值不一致');
  return r;
 }
 for(const path of paths){
  const d=path.split('/').pop().slice(0,10),ref=refs?.[d];
  if(light&&d<from&&!required.has(d)&&!recent.includes(d)&&ref?.status==='published'&&
    /^[0-9a-f]{64}$/.test(ref.checksum||'')&&Number.isFinite(Date.parse(ref.publishedAt))){
   const stub={...ref,day:d};
   cold.add(stub);reports[d]=stub;waiting.set(d,path);
  }else reports[d]=await read(path,d,ref);
 }
 async function hydrate(){
  for(const [d,path] of waiting){
   const stub=reports[d];
   if(isColdReport(stub)){
    const r=await read(path,d,stub);
    // Mutable publication receipts can be newer than the sealed body.
    for(const k of ['status','publishedAt','statusAt','receipt'])if(stub[k]!=null)r[k]=stub[k];
    reports[d]=r;
   }
   waiting.delete(d);
  }
  return reports;
 }
 return {reports,hydrate,get pending(){return waiting.size;}};
}
