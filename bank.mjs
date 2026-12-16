import {check,digest,readBank} from './engine.mjs'
const decoder=new TextDecoder('utf-8',{fatal:true})
const table=Array.from({length:256},(_,c)=>{
  for(let k=0;k<8;k++) c=(c>>>1)^((c&1)?0xedb88320:0)
  return c
})
function crc(bytes){
  let c=-1
  for(const x of bytes)c=table[(c^x)&255]^(c>>>8)
  return (c^-1)>>>0
}
// Restricted ZIP profile. Never extract paths to the filesystem.
async function unzip(bytes){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const u=i=>view.getUint16(i,true),v=i=>view.getUint32(i,true)
  const e=bytes.length-22
  check(e>0&&v(e)===0x06054b50&&!u(e+20)&&!v(e+4)&&u(e+8)===u(e+10)&&u(e+10)<=2000,'ZIP no compatible')
  let pos=v(e+16),end=0,total=0
  const files=new Map(),names=new Set()
  check(pos+v(e+12)===e)
  for(let n=0;n<u(e+10);n++){
    const local=v(pos+42),flags=u(pos+8),method=u(pos+10),size=v(pos+24),packed=v(pos+20)
    const name=decoder.decode(bytes.slice(pos+46,pos+46+u(pos+28)))
    check(v(pos)===0x02014b50&&v(local)===0x04034b50&&local===end&&!(flags&~2054)&&[0,8].includes(method))
    check(u(local+6)===flags&&u(local+8)===method&&v(local+14)===v(pos+16)&&v(local+18)===packed&&v(local+22)===size)
    check(!names.has(name.toLowerCase())&&/^(ORL_banco_integrado_v[0-9]+_[0-9]{8}\.json|images\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.(jpg|jpeg|png|webp))$/.test(name),'Ruta o archivo duplicado no admisible')
    names.add(name.toLowerCase())
    check(decoder.decode(bytes.slice(local+30,local+30+u(local+26)))===name)
    const start=local+30+u(local+26)+u(local+28)
    end=start+packed
    total+=size
    check(end<=v(e+16)&&size>0&&size<=40000000&&total<=200000000&&size<=packed*300,'Tamaño ZIP incompatible')
    const data=bytes.subarray(start,end)
    let out=data
    if(method===8){
      const reader=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
      out=new Uint8Array(size)
      let offset=0
      while(true){
        const {value,done}=await reader.read()
        if(done)break
        if(offset+value.length>size){await reader.cancel();throw Error('ZIP inválido')}
        out.set(value,offset);offset+=value.length
      }
      check(offset===size)
    }
    check(size===out.length&&crc(out)===v(pos+16),'Contenido ZIP dañado')
    files.set(name,out)
    pos+=46+u(pos+28)+u(pos+30)+u(pos+32)
  }
  check(end===v(e+16)&&pos===e)
  return files
}
const text=s=>typeof s==='string'&&s.trim()
export async function decodeBank(blob,areas){
  check(blob.size<=200000000)
  const bytes=new Uint8Array(await blob.arrayBuffer()),sha=await digest(bytes)
  const files=await unzip(bytes)
  const roots=[...files.keys()].filter(f=>f.endsWith('.json'))
  check(roots.length===1)
  const version=Number(roots[0].match(/_v(\d+)/)[1])
  const data=JSON.parse(decoder.decode(files.get(roots[0])))
  check(Number.isSafeInteger(version)&&version>0&&data.schema_version===2&&Array.isArray(data.records)&&data.records.length<=20000)
  const cases=new Map(),images=new Map(),full=new Map(),counts={puntuable:0,docente:0}
  const ids=new Set(data.records.map(q=>q.id))
  const groups=new Map()
  for(const q of data.records){
    check(['puntuable','docente'].includes(q.status)&&q.score_eligible===(q.status==='puntuable'))
    counts[q.status]++
    check(['MIR','oposicion','temario'].includes(q.source_kind)&&['bajo','medio','alto'].includes(q.difficulty))
    check(!Object.hasOwn(Object.prototype,q.id)&&q.id!=='__proto__')
    check((q.area==null||typeof q.area==='string')&&text(q.id)&&text(q.stem)&&Array.isArray(q.options))
    check(new Set(q.options.map(o=>o.text)).size===q.options.length)
    check([q.explanation,...q.options.map(o=>o.explanation)].every(v=>v==null||typeof v==='string'))
    check(text(q.explanation)||q.options.every(o=>text(o.explanation)))
    check(q.references==null||Array.isArray(q.references)&&q.references.every(r=>r&&typeof r==='object'&&Object.values(r).every(v=>v==null||['number','string'].includes(typeof v))))
    if(q.case_id||q.case_context){
      check(text(q.case_id)&&text(q.case_context)&&(!cases.has(q.case_id)||cases.get(q.case_id)===q.case_context))
      cases.set(q.case_id,q.case_context)
    }
    const a=q.avoid_same_test
    check(a==null||typeof a==='string'||Array.isArray(a)&&a.length<=500&&a.every(id=>id!==q.id&&ids.has(id)))
    for(const g of [q.case_id&&'c'+q.case_id,typeof a==='string'&&a.trim()&&'t'+a.trim().toLowerCase()]){
      if(g){groups.set(g,(groups.get(g)||0)+1);check(groups.get(g)<=500)}
    }
    if(q.image_asset||q.image_sha256||q.image_status==='incluida_cuaderno_ministerial'){
      const path=q.image_asset,raw=files.get(path)
      check(raw&&path.startsWith('images/')&&await digest(raw)===q.image_sha256,'Imagen ausente o dañada')
      const img=new Blob([raw],{type:'image/'+path.split('.').pop().replace(/^jpg$/,'jpeg')})
      if(typeof Image!=='undefined'){
        const pic=new Image(),url=URL.createObjectURL(img)
        try{pic.src=url;await pic.decode();check(pic.naturalWidth*pic.naturalHeight<=50000000)}finally{URL.revokeObjectURL(url)}
      }
      images.set(path,img)
    }
    full.set(q.id,await digest(new TextEncoder().encode(JSON.stringify(q))))
  }
  check(images.size===files.size-1&&counts.puntuable>0&&Object.keys(counts).every(k=>counts[k]===(data.counts[k]??0)))
  const b=await readBank({...data,version,sha})
  const section=q=>q.area?(Object.hasOwn(areas,q.area)?areas[q.area]:q.area):'Sin clasificar'
  const excluded=new Map()
  for(const pair of b.edges){
    const [a,c]=JSON.parse(pair)
    for(const [x,y] of [[a,c],[c,a]]){
      if(!excluded.has(x))excluded.set(x,new Set())
      excluded.get(x).add(y)
    }
  }
  return {...b,section,excluded,images,full,sections:[...new Set(b.pool.map(section))].sort((a,b)=>a.localeCompare(b,'es'))}
}
export function compare(old,b){
  const ids=[...b.full.keys()]
  const changed=ids.filter(id=>old.full.has(id)&&b.full.get(id)!==old.full.get(id))
  return {added:ids.filter(id=>!old.full.has(id)).length,removed:[...old.full.keys()].filter(id=>!b.full.has(id)).length,
    changed:changed.length,evaluation:changed.filter(id=>old.hashes.get(id)!==b.hashes.get(id)).length,
    images:ids.filter(id=>b.byId.get(id).image_asset&&b.byId.get(id).image_sha256!==old.byId.get(id)?.image_sha256).length}
}
export function checkUpdate(old,b){
  if(old.sha===b.sha)return false
  check(b.version>old.version,'Versión idéntica con contenido distinto o anterior. Usa la reversión para volver atrás.')
  return true
}
