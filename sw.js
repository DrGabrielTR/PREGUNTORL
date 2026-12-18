const files={"logo.webp":"031d0ef6a7ec0f0a0fa622f4b3a52e44882c23fc614ede636b5f8e51e0b56f56","v3.css":"ad975b24f9152a2d15a298bbdc6d0dd1ef6b13008b4bbfb3c56e47fbcbb099ff","192.png":"fe0a342ed49ffda1fa3158c93c09be6cee590415392d807797d92a1d89d2a809","512.png":"fbc74c271d617e1d87b4b4ac9faf0d30485fe1dd4e90c26db1bff6b17dc2db6a","base.zip":"fd245d891370afd115a99d795ad71af06fcedf74dd8af2b0b21b41698d62c5af","areas.json":"5ad89915a2a5d87e146b4bb9150c5e9836d0293f4c8a88d8bd264056755cf8ca","app.css":"4439dc674fe92987253bb7ebd02a552d7d1ba299669fb82c280c349ce6e31302","app.mjs":"44489fc3871fbcc922573d6c28083db6bc944e082c0df7a83ebd04e68380136c","backup.mjs":"860c181072701a171ea1bee4043cb5b0fa8538ab5cfe310e3231b2bbb59130f9","bank.mjs":"a37db478673885e9a920361cc3ab96c618946a492b1e53633dd107c81b6bd265","config.mjs":"e550ac161c78865096d6ea597accf974acc99e446b51b85d629bc410af6892a7","engine.mjs":"c596b7f6d92ffe32359cc4ed75e32cab8f4d87ee3aa730e085aa1fb41edeab98","index.html":"ca65224a9d7154a49288fb8a5ad8bc0b607e4a1bbed5dc432372a6f14d2bf420","manifest.webmanifest":"ff2dec063c6fb52f2d89a397328add82689df4e819abccd445588ecac99997a7","model.mjs":"a8f5767fd2ea20d20f99da71d1ca5ffcddb6237363c6035eef3cbba9ed2d6d59","offline.mjs":"dc1f6ee9be037bae877ac05e0b6e845fd5b504cfc9c051d88cc5458ba698d88a","reports.mjs":"d50e914df8f37f9732092a70daf266aa209aec83b069db212550ec3a3e05be99","storage.mjs":"c60124b184f660b79bed8fa28f5dd1645d6f6c7235e1a1fb90e40cbf0bc82eb4","ui.mjs":"34ddd4d2c641a89fba706e803bb5675c4ce9e0caab25607f39d5ddf4a77102e0","updates.mjs":"ac8370fef1148381f25f7d4e6a35bccc2b8c0b4a37ba572bce49ad42d93e8da5","integrity.mjs":"d25314eebb25f054d90439159a35ec8315b007779c26d0e88d014581c884834f"}, release="f1244dc73096bce7"
const base=self.registration.scope
const prefix='preguntorl1:'+base+'|'
const cacheName=prefix+release
const urls=new Map(Object.keys(files).map(path=>[new URL(path,base).href,path]))
async function verified(cache,url,path,repair){
  let response=await cache.match(url)
  if(!response&&repair){
    response=await fetch(url,{cache:'no-store',redirect:'error'})
  }
  if(!response?.ok)throw Error('Recurso ausente')
  const bytes=await crypto.subtle.digest('SHA-256',await response.clone().arrayBuffer())
  if(Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('')!==files[path]){
    await cache.delete(url)
    throw Error('Recurso dañado')
  }
  if(repair)await cache.put(url,response)
}
async function prepare(){
  const cache=await caches.open(cacheName)
  for(const [url,path] of urls)await verified(cache,url,path,true)
}
self.addEventListener('install',event=>event.waitUntil(prepare()))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith(prefix)&&key!==cacheName)await caches.delete(key)
  await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url)
  if(event.request.method!=='GET'||!url.href.startsWith(base))return
  url.search=''
  if(url.href===base)url.pathname+='index.html'
  if(!urls.has(url.href))return
  event.respondWith((async()=>{
    const cache=await caches.open(cacheName)
    return await cache.match(url.href) || fetch(url.href,{cache:'no-store'})
  })())
})
self.addEventListener('message',event=>{
  if(event.data==='cache')event.ports[0].postMessage(cacheName)
  if(event.data==='repair')event.waitUntil(prepare().then(()=>event.ports[0].postMessage(true),()=>event.ports[0].postMessage(false)))
})
