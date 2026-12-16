import files from './integrity.mjs'
import {check,digest} from './engine.mjs'
import {connect,initial} from './storage.mjs'
export const base=new URL('./',location.href).href
export async function persistence(request=false){
  try{
    if(await navigator.storage?.persisted?.())return 'Concedida'
    if(!navigator.storage?.persist)return 'No disponible'
    if(request)return await navigator.storage.persist()?'Concedida':'Solicitada y denegada'
    return 'Sin conceder'
  }catch{return 'No se pudo comprobar'}
}
async function cacheReady(){
  const sw=navigator.serviceWorker
  check(sw&&isSecureContext,'Se necesita HTTPS o localhost')
  if(sw.controller?.scriptURL!==base+'sw.js')await sw.register('./sw.js',{scope:'./'})
  await sw.ready
  if(!sw.controller)await new Promise(resolve=>sw.addEventListener('controllerchange',resolve,{once:true}))
  const prefix='preguntorl1:'+base+'|'
  check(sw.controller.scriptURL===base+'sw.js','Vuelve a abrir la aplicación en su dirección propia')
  const name=await new Promise(resolve=>{
    const channel=new MessageChannel()
    channel.port1.onmessage=e=>resolve(e.data)
    sw.controller.postMessage('cache',[channel.port2])
  })
  check(name.startsWith(prefix)&&await caches.has(name),'Falta la caché local')
  return {cache:await caches.open(name),release:name.slice(prefix.length)}
}
export async function repair(){
  const worker=navigator.serviceWorker?.controller
  if(worker)await new Promise(resolve=>{
    const channel=new MessageChannel()
    channel.port1.onmessage=resolve
    worker.postMessage('repair',[channel.port2])
    setTimeout(resolve,30000)
  })
  location.reload()
}
import {decodeBank} from './bank.mjs'
export async function prepare(status){
  const {cache,release}=await cacheReady()
  const store=await connect(base)
  let {state,history}=await store.load()
  let areas,zip,i=0
  for(const [path,hash] of Object.entries(files)){
    status('Verificando recursos · '+(++i)+' de '+Object.keys(files).length)
    const response=await cache.match(new URL(path,base))
    check(response?.ok,'Falta un recurso local')
    const data=await response.arrayBuffer()
    check(await digest(data)===hash,'Recurso local dañado')
    if(path==='areas.json')areas=JSON.parse(new TextDecoder().decode(data))
    if(path==='base.zip')zip=new Blob([data])
  }
  status('Verificando preguntas e imágenes…')
  const blob=state?await store.archive(state.current):zip
  check(blob,'No se encuentra el banco instalado')
  const bank=await decodeBank(blob,areas)
  if(!state){
    state=initial(bank.sha)
    await store.save(state,{banks:[[bank.sha,blob]]})
    check((await store.archive(bank.sha))?.size===blob.size)
  }
  check(state.current===bank.sha)
  return {bank,store,state,history,areas,release}
}
