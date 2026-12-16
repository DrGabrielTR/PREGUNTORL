import {check} from './engine.mjs'
export function initial(sha){
  return {current:sha,previous:null,updated:null,active:null,favorites:{},preferences:{large:false},exported:null}
}
// One record per finished run. Archive ZIPs are immutable and keyed by digest.
export async function connect(scope){
  const db=await new Promise((resolve,reject)=>{
    const req=indexedDB.open('preguntorl-1.0:'+scope,1)
    req.onupgradeneeded=()=>['state','runs','banks'].forEach(s=>req.result.createObjectStore(s))
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error)
  })
  let revision=0
  function read(name,key){
    return new Promise((resolve,reject)=>{
      const s=db.transaction(name).objectStore(name)
      const req=key===undefined?s.getAll():s.get(key)
      req.onsuccess=()=>resolve(req.result)
      req.onerror=()=>reject(req.error)
    })
  }
  async function load(){
    const saved=await read('state','data')
    revision=saved?.revision||0
    return {state:saved?.state,history:await read('runs')}
  }
  function save(state,{add=[],remove,clear=false,banks=[]}={}){
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(['state','runs','banks'],'readwrite')
      const s=tx.objectStore('state'),runs=tx.objectStore('runs')
      tx.onabort=()=>reject(tx.error||Error('Otra pestaña ha cambiado los datos. Vuelve a abrir la aplicación.'))
      tx.oncomplete=()=>{revision++;resolve()}
      const req=s.get('data')
      req.onsuccess=()=>{
        if((req.result?.revision||0)!==revision){tx.abort();return}
        try{
          if(clear)runs.clear()
          if(remove)runs.delete(remove)
          for(const run of add)runs.add(run,run.id)
          for(const [sha,blob] of banks)tx.objectStore('banks').put(blob,sha)
          s.put({state,revision:revision+1},'data')
        }catch{tx.abort()}
      }
    })
  }
  return {load,save,archive:sha=>read('banks',sha),keys:()=>new Promise((resolve,reject)=>{
    const req=db.transaction('banks').objectStore('banks').getAllKeys()
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error)
  })}
}
export async function capacity(bytes){
  const estimate=await navigator.storage?.estimate?.()
  if(estimate?.quota)check(estimate.quota-estimate.usage>bytes+1000000,'Espacio insuficiente. Se mantienen los datos anteriores.')
}
