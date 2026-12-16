                                                         
                                                                                                                
                                                                                                                 
export function check(value        , message='Datos incompatibles o dañados')                {
  if(!value) throw Error(message)
}
export async function digest(data             ){
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',data))
  return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')
}
export async function readBank(data                                               ){
  const rows=data.records
  const byId=new Map(rows.map(q=>[q.id,q]))
  check(byId.size===rows.length && rows.length)
  const hashes=new Map               (), edges=new Set        (), groups=new Map                 ()
  function pair(a       ,b       ){return JSON.stringify([a,b].sort())}
  function group(key       ,id       ){
    const members=groups.get(key)??[]
    for(const other of members) edges.add(pair(id,other))
    members.push(id)
    groups.set(key,members)
  }
  await Promise.all(rows.map(async q=>{
    const {id,options,working_key:key,avoid_same_test:avoid}=q
    check(typeof id==='string' && id && q.stem.trim() && [4,5].includes(options.length))
    check(options.every((o,i)=>o.id===i+1 && o.text.trim()) && options.some(o=>o.id===key))
    if(q.case_id || q.case_context){
      check(q.case_id && q.case_context?.trim())
      group('case:'+q.case_id,id)
    }
    if(Array.isArray(avoid)){
      for(const b of avoid) if(byId.has(b)) edges.add(pair(id,b))
    }else if(avoid?.trim()) group('topic:'+avoid.trim().toLowerCase(),id)
    const fields=[q.case_context,q.stem,options.map(o=>o.text),key,q.image_sha256]
    hashes.set(id,await digest(new TextEncoder().encode(JSON.stringify(fields))))
  }))
  const pool=rows.filter(q=>q.status==='puntuable' && q.score_eligible===true)
  const fits=(ids         ,id       )=>ids.every(b=>id!==b&&!edges.has(pair(id,b)))
  return {version:data.version,sha:data.sha,pool,byId,hashes,edges,fits}
}
                                                     
export function score(run                                          ){
  const hits=run.items.filter(x=>x.answer===x.key).length
  const blank=run.items.filter(x=>x.answer===null).length
  return {hits,blank,errors:run.items.length-hits-blank,percent:100*hits/run.items.length}
}
