import {check,digest} from './engine.mjs'
import {decodeBank} from './bank.mjs'
const magic='PORL1'
const header=async blob=>new Uint8Array(await blob.arrayBuffer())
export async function pack(state,history,archive){
  const {active,preferences,favorites}=state
  const refs=new Set([...history.map(r=>r.sha),...Object.values(favorites).map(x=>x.sha)])
  if(active)refs.add(active.sha)
  const banks=[],parts=[]
  for(const sha of refs){
    const file=await archive(sha)
    check(file&&await digest(await file.arrayBuffer())===sha,'Falta una versión histórica')
    parts.push(file);banks.push({sha,size:file.size})
  }
  const bytes=new TextEncoder().encode(JSON.stringify({schema:1,history,active,preferences,favorites,banks}))
  const len=new DataView(new ArrayBuffer(4))
  len.setUint32(0,bytes.length)
  return new Blob([magic,len.buffer,await digest(bytes),bytes,...parts],{type:'application/octet-stream'})
}
const utc=s=>typeof s==='string'&&new Date(s).toISOString()===s
export function validateRun(r,b,done){
  check(b&&r.version===b.version&&r.sha===b.sha&&typeof r.id==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(r.id))
  check(['exam','training'].includes(r.mode)&&utc(r.started)&&(done?utc(r.ended):r.ended===null))
  check(Array.isArray(r.items)&&r.items.length===r.config.length&&r.items.length>0&&Number.isInteger(r.index)&&r.index>=0&&r.index<r.items.length)
  for(const k of ['sources','levels','areas'])check(Array.isArray(r.config[k])&&r.config[k].every(v=>typeof v==='string'))
  check(Number.isSafeInteger(r.config.minutes)&&r.config.minutes>=0&&r.config.minutes<=10080)
  check(r.deadline===(r.mode==='exam'&&r.config.minutes?Date.parse(r.started)+60000*r.config.minutes:null))
  check(r.distribution&&typeof r.distribution==='object'&&!Array.isArray(r.distribution))
  const ids=new Set()
  for(const x of r.items){
    const q=b.byId.get(x.id)
    check(q?.score_eligible&&q.working_key===x.key&&b.hashes.get(x.id)===x.hash&&typeof x.area==='string'&&x.source===q.source_kind&&x.level===q.difficulty)
    check(!ids.has(x.id)&&![...b.excluded.get(x.id)||[]].some(id=>ids.has(id)))
    check(x.answer===null||q.options.some(o=>o.id===x.answer))
    check(typeof x.confirmed==='boolean'&&(!x.confirmed||r.mode==='training'&&x.answer!==null))
    if(r.mode==='training'&&(done||ids.size<r.index))check(x.confirmed)
    ids.add(x.id)
  }
  const distribution=new Map()
  for(const x of r.items)distribution.set(x.area,(distribution.get(x.area)||0)+1)
  check(Object.keys(r.distribution).length===distribution.size&&[...distribution].every(([area,n])=>r.distribution[area]===n))
}
export async function unpack(file,areas,state,history,existing){
  const decode=async(a,b)=>new TextDecoder('utf-8',{fatal:true}).decode(await header(file.slice(a,b)))
  check(await decode(0,5)===magic,'Selecciona una copia .porl')
  const size=new DataView(await file.slice(5,9).arrayBuffer()).getUint32(0)
  check(size<150000000&&await digest(await file.slice(73,73+size).arrayBuffer())===await decode(9,73),'Copia dañada')
  const p=JSON.parse(await decode(73,73+size))
  check(p.schema===1&&Array.isArray(p.banks)&&Array.isArray(p.history)&&typeof p.preferences.large==='boolean'&&p.favorites&&typeof p.favorites==='object'&&!Array.isArray(p.favorites))
  let offset=73+size
  const parsed=new Map(),banks=[]
  for(const {size,sha} of p.banks){
    check(Number.isSafeInteger(size)&&size>0&&size<=200000000&&!parsed.has(sha))
    const part=file.slice(offset,offset+size)
    offset+=size
    const b=await decodeBank(part,areas)
    check(b.sha===sha)
    parsed.set(sha,b)
    if(!existing.includes(sha))banks.push([sha,new Blob([await part.arrayBuffer()])])
  }
  check(offset===file.size)
  const merged=structuredClone(state),add=[],seen=new Map(history.map(r=>[r.id,r]))
  for(const r of p.history){
    validateRun(r,parsed.get(r.sha),true)
    check(!seen.has(r.id)||JSON.stringify(seen.get(r.id))===JSON.stringify(r),'Conflicto de intentos. Se conservan los datos actuales.')
    if(!seen.has(r.id))add.push(r)
    seen.set(r.id,r)
  }
  if(merged.active)check(!seen.has(merged.active.id),'Termina primero el intento abierto.')
  if(p.active!==null){
    validateRun(p.active,parsed.get(p.active.sha),false)
    if(!seen.has(p.active.id)){
      check(!merged.active||JSON.stringify(merged.active)===JSON.stringify(p.active),'Hay dos sesiones abiertas diferentes. Termina primero la actual.')
      merged.active=p.active
    }
  }
  for(const [id,x] of Object.entries(p.favorites)){
    const b=parsed.get(x.sha)
    check(b?.byId.get(id)?.score_eligible&&x.hash===b.hashes.get(id)&&!Object.hasOwn(Object.prototype,id))
    if(!Object.hasOwn(merged.favorites,id))merged.favorites[id]={sha:x.sha,hash:x.hash}
  }
  merged.preferences={large:p.preferences.large}
  return {merged,add,banks}
}
