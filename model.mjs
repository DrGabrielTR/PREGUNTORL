import {check} from './engine.mjs'
export const sources={MIR:'MIR',temario:'Temario ORL',oposicion:'Oposiciones'}
export const levels={bajo:'Baja',medio:'Media',alto:'Alta'}
export function defaults(b){
  return {sources:Object.keys(sources).filter(k=>b.pool.some(q=>q.source_kind===k)),levels:Object.keys(levels),areas:b.sections.slice(),length:10,minutes:0,state:'all',days:0,type:'all'}
}
export function matches(meta,f){
  return f.sources.includes(meta.source)&&f.levels.includes(meta.level)&&f.areas.includes(meta.area)
}
export function meta(b,q){return {source:q.source_kind,level:q.difficulty,area:b.section(q)}}
export function recent(history,b,f,now=Date.now()){
  const last=new Map(),rows=[]
  const runs=history.filter(r=>(!f.days||Date.parse(r.ended)>=now-f.days*86400000)&&(f.type==='all'||r.mode===f.type)).sort((a,c)=>c.ended.localeCompare(a.ended))
  for(const run of runs)for(const x of run.items){
    if(!matches(x,f))continue
    rows.push({x,run})
    if(x.answer!==null&&b.byId.get(x.id)?.score_eligible&&b.hashes.get(x.id)===x.hash&&!last.has(x.id))last.set(x.id,x)
  }
  const ranking=f.areas.filter(a=>a!=='Sin clasificar').map(area=>{
    const sample=[...last.values()].filter(x=>b.section(b.byId.get(x.id))===area).slice(0,30)
    const n=sample.length,errors=sample.filter(x=>x.key!==x.answer).length
    return {area,n,errors,rate:n>=5?errors/n:-1}
  }).sort((a,c)=>c.rate-a.rate)
  return {rows,last,ranking}
}
export function candidates(b,f,last,favorites){
  const subset=f.subset&&new Set(f.subset)
  return b.pool.filter(q=>{
    const x=last.get(q.id)
    return (!subset||subset.has(q.id))&&matches(meta(b,q),f)&&
      (f.state==='all'||f.state==='new'&&!x||f.state==='wrong'&&x&&x.answer!==x.key||f.state==='favorite'&&favorites.includes(q.id))
  })
}
export function quotas(n,w){
  const keys=Object.keys(w)
  check(keys.every(k=>Number.isInteger(w[k])&&w[k]>=0&&w[k]<=100),'Usa porcentajes enteros entre 0 y 100.')
  const sum=Object.values(w).reduce((a,c)=>a+c,0)
  check(sum===100,sum<100?'Falta asignar un '+(100-sum)+' %.':'El reparto supera el 100 % en un '+(sum-100)+' %.')
  const result=Object.fromEntries(keys.map(k=>[k,Math.floor(w[k]*n/100)]))
  const left=n-Object.values(result).reduce((a,c)=>a+c,0)
  keys.sort((a,c)=>w[c]*n%100-w[a]*n%100).slice(0,left).forEach(k=>result[k]++)
  return result
}
function shuffle(a,rng){
  for(let i=a.length-1;i>0;i--){
    const j=Math.floor(rng()*(i+1))
    ;[a[i],a[j]]=[a[j],a[i]]
  }
  return a
}
export function counts(list,key){
  const result=Object.create(null)
  for(const q of list){const k=key(q);result[k]=(result[k]||0)+1}
  return result
}
// Each candidate is considered once per branch. Exclusions apply only to direct neighbours.
export function plan(b,list,f,last=new Map(),rng=Math.random){
  const n=f.length
  check(Number.isSafeInteger(n)&&n>0,'Elige un número entero positivo.')
  if(f.weights)quotas(n,f.weights)
  check(list.length>=n,'Solo hay '+list.length+' candidatas. Reduce la longitud o cambia los filtros.')
  const focus=f.focus&&new Set(f.focus)
  const key=q=>focus?(focus.has(b.section(q))?'focus':'other'):f.weights?b.section(q):'all'
  const groupCounts=counts(list,key)
  const target=focus?Math.round(n*f.ratio/100):0
  const order=shuffle(list.slice(),rng)
  if(!f.weights&&!focus){
    const buckets=f.sources.map(s=>order.filter(q=>q.source_kind===s))
    order.length=0
    while(buckets.some(x=>x.length))for(const bucket of shuffle(buckets,rng))if(bucket.length)order.push(bucket.pop())
  }
  if(focus){
    const priority=q=>{const x=last.get(q.id);return !x?1:x.answer!==x.key?0:2}
    order.sort((a,c)=>priority(a)-priority(c))
  }
  const available=new Set(list.map(q=>q.id)),blocked=new Set()
  // A matching gives a conservative upper bound for feasible length.
  const paired=new Set()
  for(const q of list)if(!paired.has(q.id))for(const id of b.excluded.get(q.id)||[]){
    if(available.has(id)&&!paired.has(id)){paired.add(id);paired.add(q.id);break}
  }
  check(n<=list.length-paired.size/2,'Por incompatibilidades caben como máximo '+(list.length-paired.size/2)+'. Reduce la longitud.')
  let steps=0
  function solve(desired){
    const needed=focus?{focus:desired,other:n-desired}:f.weights?quotas(n,f.weights):{all:n}
    for(const [k,v] of Object.entries(needed))if(v>(groupCounts[k]||0)){
      if(focus)return null
      throw Error(k+' · Se necesitan '+v+' y hay '+(groupCounts[k]||0)+'.')
    }
    const selected=[],remain={...groupCounts}
    function visit(i){
      if(selected.length===n)return true
      if(i>=order.length||selected.length+order.length-i<n)return false
      if(++steps>50000)throw Error('Límite de búsqueda alcanzado. Prueba otra selección sin cambiar tus filtros.')
      const q=order[i],k=key(q)
      remain[k]--
      if(needed[k]>0&&!blocked.has(q.id)){
        const added=[]
        for(const other of b.excluded.get(q.id)||[])if(!blocked.has(other)){blocked.add(other);added.push(other)}
        selected.push(q);needed[k]--
        if(visit(i+1))return true
        for(const id of added)blocked.delete(id)
        selected.pop();needed[k]++
      }
      const ok=remain[k]>=(needed[k]??0)&&visit(i+1)
      remain[k]++
      return ok
    }
    return visit(0)?selected:null
  }
  for(let delta=0;delta<=n;delta++){
    for(const desired of delta?[target-delta,target+delta]:[target]){
      if(desired<0||desired>n)continue
      const result=solve(desired)
      if(result)return {items:shuffle(result,rng),notice:delta?'Se redistribuyó el refuerzo por disponibilidad.':'',focused:desired}
    }
    if(!focus)break
  }
  throw Error('Las incompatibilidades impiden completar esta composición. Reduce la longitud o revisa el reparto.')
}
export function start(b,mode,config,items,now=Date.now()){
  return {id:crypto.randomUUID(),mode,config:structuredClone(config),distribution:{...counts(items,b.section)},started:new Date(now).toISOString(),
    deadline:mode==='exam'&&config.minutes?now+config.minutes*60000:null,ended:null,version:b.version,sha:b.sha,index:0,
    items:items.map(q=>({id:q.id,key:q.working_key,hash:b.hashes.get(q.id),...meta(b,q),answer:null,confirmed:false}))}
}
export const expired=(r,now=Date.now())=>Boolean(r?.deadline&&now>=r.deadline)
export function finish(r,now=Date.now()){
  if(!r.ended)r.ended=new Date(Math.min(now,r.deadline??now)).toISOString()
  return r
}
