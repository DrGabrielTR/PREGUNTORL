import {prepare,repair,persistence} from './offline.mjs'
import {el,box,button,field,select,note,title,h,details,date,duration,$} from './ui.mjs'
import {defaults,start,expired,finish,plan,candidates,sources,levels} from './model.mjs'
import {check,score,digest} from './engine.mjs'
import {decodeBank,checkUpdate,compare} from './bank.mjs'
import {pack,unpack} from './backup.mjs'
import {capacity,initial} from './storage.mjs'
import {configure} from './config.mjs'
import {reports,modeName,summary} from './reports.mjs'
const app=$('main'),dialog=$('dialog')
let bank,store,state,history,areas,release,busy=false,persistState,sessionBank
const status=t=>$('#status').textContent=t
const urls=new Map()
function imageUrl(b,q){
  const path=q.image_asset
  if(!urls.has(q.image_sha256))urls.set(q.image_sha256,URL.createObjectURL(b.images.get(path)))
  return urls.get(q.image_sha256)
}
function show(...nodes){
  for(const [path,url] of urls)if(!nodes.some(n=>[...n.querySelectorAll('img')].some(img=>img.src===url))){
    URL.revokeObjectURL(url);urls.delete(path)
  }
  app.replaceChildren(...nodes)
  app.classList.toggle('large',state.preferences.large)
  app.focus({preventScroll:true});window.scrollTo(0,0)
}
const message=e=>e.name==='QuotaExceededError'?'Espacio insuficiente. Se conservan los datos anteriores.':e.name==='Error'?e.message:'No se pudo completar la operación. Comprueba el archivo y el almacenamiento.'
async function archive(sha){
  if(bank.sha===sha)return bank
  if(sessionBank?.sha===sha)return sessionBank
  const old=await decodeBank(await store.archive(sha),areas)
  check(old.sha===sha)
  return old
}
async function commit(change,render,ops={}){
  if(busy)return
  busy=true
  app.setAttribute('aria-busy','true')
  try{
    const draft=structuredClone(state)
    change(draft)
    await store.save(draft,ops)
    state=draft
    if(ops.clear)history=[]
    if(ops.remove)history=history.filter(r=>r.id!==ops.remove)
    if(ops.add)history.push(...ops.add)
    await render()
  }catch(e){alert(message(e))}
  finally{busy=false;app.removeAttribute('aria-busy')}
}
const api=()=>({bank,state,history,show,begin,archive,results,toggle,removeFavorite,remove:id=>{
  if(confirm('¿Eliminar este intento y actualizar las estadísticas? Los favoritos se mantienen.'))commit(()=>{},()=>reports(api(),true),{remove:id})
}})
const config=(mode='training',kind='all',subset=null)=>configure(api(),mode,kind,subset)
function begin(mode,f,items){
  if(expired(state.active))return deliver(true)
  if(state.active&&!confirm('Se perderá la sesión sin terminar y sus respuestas. ¿Sustituirla?'))return
  if(expired(state.active))return deliver(true)
  commit(d=>d.active=start(bank,mode,f,items),()=>{sessionBank=bank;question()})
}
function quick(source){
  const f={...defaults(bank),sources:[source]}
  try{begin('training',f,plan(bank,candidates(bank,f,new Map(),[]),f).items)}
  catch(e){alert(message(e))}
}
function home(){
  const logo=el('img','','art')
  logo.src='./logo.webp';logo.alt='Logotipo de ORL con tres cócleas doradas'
  const intro=box('',el('div','Otorrinolaringología','cap'),title('Practica a tu ritmo'),el('p','Elige una fuente o combina varias en un examen a medida.'))
  if(state.active)intro.append(button('Continuar sesión →',()=>question()))
  intro.append(button('Crear examen a medida →',()=>config('exam')))
  const hero=box('hero',logo,intro)
  if(!matchMedia('(display-mode: standalone)').matches && !navigator.standalone){
    const install=button('Instalar aplicación',toggleGuide)
    install.setAttribute('aria-expanded','false')
    intro.append(install)
    let installGuide
    function toggleGuide(){
      if(installGuide){
        installGuide.remove()
        installGuide=null
        install.setAttribute('aria-expanded','false')
        install.focus()
        return
      }
      const android=/Android/i.test(navigator.userAgent)
      const ios=/iPhone|iPad|iPod/i.test(navigator.userAgent)
      const apple=details('iPhone y iPad · Safari',
        el('p','1. Abre esta página en Safari. Pulsa Compartir (cuadrado con flecha hacia arriba) directamente o desde el menú de la página.'),
        el('p','2. Elige «Añadir a pantalla de inicio». Si no aparece, busca «Editar acciones» al final de la lista.'),
        el('p','3. Activa «Abrir como app web» si aparece y pulsa «Añadir».'))
      const chrome=details('Android · Chrome',
        el('p','1. Abre esta página en Chrome y pulsa el menú de tres puntos (⋮).'),
        el('p','2. Elige «Añadir a pantalla de inicio» y después «Instalar», o pulsa «Instalar aplicación» si aparece directamente.'),
        el('p','3. Confirma la instalación.'))
      apple.open=ios
      chrome.open=android
      installGuide=box('panel',h('Cómo instalar PREGUNTORL'),
        ...(android?[chrome,apple]:[apple,chrome]),
        note('Abre PREGUNTORL desde el nuevo icono con Internet y espera a ver «Disponible sin conexión» antes de desconectarte.'),
        button('Cerrar instrucciones',toggleGuide))
      installGuide.tabIndex=-1
      hero.after(installGuide)
      install.setAttribute('aria-expanded','true')
      installGuide.focus()
    }
  }
  function card(title,sub,action,path){
    const node=button('',action,'card')
    const icon=el('span','','icon')
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),line=document.createElementNS(ns,'path')
    svg.setAttribute('viewBox','0 0 24 24')
    svg.setAttribute('width','25')
    svg.setAttribute('aria-hidden','true')
    line.setAttribute('d',path)
    line.setAttribute('stroke','currentColor')
    line.setAttribute('stroke-width','1.7')
    line.setAttribute('fill','none')
    svg.append(line)
    icon.append(svg)
    node.append(box('row',icon,el('span','↗','arrow')),title,el('small',sub))
    return node
  }
  const paths=['M3 9l9-5 9 5-9 5z M6 11v6q6 5 12 0v-6 M21 9v8','M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14','M3 8h18v13H3z M9 8V4h6v4 M3 13q9 4 18 0 M12 14v3']
  const entries=[
    ['Reforzar conocimientos','Prioriza las secciones con más errores recientes',()=>config('training','focus')],
    ['Repasar fallos','Practica errores pendientes de resolver',()=>config('training','wrong')],
    ['Preguntas favoritas','Consulta tu selección y entrena',()=>config('training','favorite')],
    ['Preguntas no realizadas','Amplía la cobertura del banco',()=>config('training','new')],
    ['Mi progreso','Consulta resultados y evolución por sección',()=>reports(api())],
    ['Historial','Revisa tus exámenes y entrenamientos',()=>reports(api(),true)]]
  show(hero,h('Entrenamiento por fuente'),box('grid',...Object.entries(sources).flatMap(([key,name],i)=>bank.pool.some(q=>q.source_kind===key)?[card(name,'Probar 10',()=>quick(key),paths[i])]:[])),
    button('Entrenamiento personalizado →',()=>config(),'entry'),h('Tu aprendizaje'),
    ...entries.map(([label,sub,action],i)=>{
      const node=button('',action,'entry')
      node.append(el('span',['◎','↻','☆','○','▥','◷'][i],'icon'),box('',el('b',label),el('small',sub)),el('span','→','arrow'))
      return node
    }))
}
function removeFavorite(id,render){commit(d=>delete d.favorites[id],render)}
function toggle(q,b,render){
  if(busy)return
  if(state.favorites[q.id])return removeFavorite(q.id,render)
  commit(d=>d.favorites[q.id]={sha:b.sha,hash:b.hashes.get(q.id)},render)
}
function star(q,b){
  const label=()=>state.favorites[q.id]?'★ Quitar favorito':'☆ Favorito'
  const node=button(label(),()=>toggle(q,b,()=>{node.textContent=label();node.setAttribute('aria-pressed',String(!!state.favorites[q.id]))}),'flat')
  node.setAttribute('aria-pressed',String(!!state.favorites[q.id]))
  return node
}
$('#close').onclick=()=>dialog.close()
$('#zoom').onclick=()=>{
  $('#zoom').textContent=$('dialog img').classList.toggle('zoom')?'Reducir':'Ampliar'
}
function content(item,reveal,review=false,source=sessionBank){
  const q=source.byId.get(item.id)
  const panel=box('')
  if(q.case_context)panel.append(el('p',q.case_context,'context'))
  panel.append(el(review?'h2':'h1',q.stem,'question'))
  if(q.image_asset){
    const img=el('img')
    img.src=imageUrl(source,q)
    img.alt='Imagen de la pregunta'
    const photo=button('Ampliar imagen',()=>{
      $('dialog img').src=img.src
      $('dialog img').className=''
      $('#zoom').textContent='Ampliar'
      dialog.showModal()
    },'photo')
    photo.prepend(img)
    panel.append(photo)
  }
  if(reveal)panel.append(el('strong',item.answer===null?'Sin responder':item.answer===item.key?'✓ Acierto':'✕ Respuesta incorrecta'))
  for(const o of q.options){
    const selected=item.answer===o.id,correct=item.key===o.id
    const node=reveal?box('opt '+(correct?'good':selected?'bad':'')):button('',()=>respond(d=>{
      d.active.items[d.active.index].answer=o.id
    },()=>question('answer'+o.id)),'opt'+(selected?' on':''))
    if(!reveal){
      node.id='answer'+o.id
      node.setAttribute('aria-pressed',String(selected))
    }
    const label=box('',o.text)
    if(reveal){
      if(correct||selected)label.prepend(el('strong',[correct?'✓ Correcta':'',selected?'Tu respuesta':''].filter(Boolean).join(' · ')))
      if(o.explanation)label.append(el('small',o.explanation))
    }
    node.append(el('span',String.fromCharCode(64+o.id)),label)
    panel.append(node)
  }
  if(reveal){
    if(q.explanation)panel.append(el('p',q.explanation,'panel explain'))
    for(const ref of q.references??[])panel.append(el('p',[ref.title,ref.doi&&'DOI '+ref.doi,ref.pmid&&'PMID '+ref.pmid,ref.url].filter(Boolean).join(' · '),'muted'))
  }
  return panel
}
function respond(change,render){
  if(expired(state.active))return deliver(true)
  commit(change,render)
}
function question(focusId){
  const run=state.active
  if(!run)return home()
  const i=run.index,item=run.items[i],exam=run.mode==='exam',q=sessionBank.byId.get(item.id)
  const meter=el('progress')
  meter.max=run.items.length;meter.value=i+1;meter.setAttribute('aria-label','Pregunta actual')
  const actions=box('actions')
  const move=index=>respond(d=>d.active.index=index,question)
  if(i)actions.append(button('Anterior',()=>move(i-1)))
  if(exam&&item.answer!==null)actions.append(button('Dejar en blanco',()=>respond(d=>d.active.items[i].answer=null,question)))
  if(!exam&&!item.confirmed){
    const confirmChoice=button('Confirmar respuesta',()=>respond(d=>d.active.items[i].confirmed=true,question),'primary')
    confirmChoice.disabled=item.answer===null;actions.append(confirmChoice)
  }else if(i<run.items.length-1)actions.append(button('Siguiente →',()=>move(i+1),'primary'))
  else if(!exam)actions.append(button('Finalizar',()=>deliver(false),'primary'))
  const meta=exam?'':[{MIR:'MIR',oposicion:'Oposición'}[q.source_kind],item.area,levels[item.level]].filter(Boolean).join(' · ')
  const scroll=window.scrollY
  const body=box('narrow',box('row',el('b',modeName(run)+' · '+(i+1)+' de '+run.items.length),star(q,sessionBank)),meter)
  if(run.deadline)body.append(el('strong','','timer'))
  if(exam){
    const nums=box('numbers')
    run.items.forEach((x,j)=>{
      const key=button((j+1)+(x.answer?' ✓':''),()=>move(j),(j===i?'current ':'')+(x.answer?'on':''))
      key.setAttribute('aria-label','Pregunta '+(j+1)+(x.answer?' respondida':' pendiente'))
      if(i===j)key.setAttribute('aria-current','step')
      nums.append(key)
    })
    body.append(details('Ir a pregunta · '+run.items.filter(x=>x.answer!==null).length+' respondidas',nums))
  }
  body.append(el('div',meta,'cap'),content(item,item.confirmed),actions,box('actions',button('Guardar y salir',home,'flat')))
  if(exam)body.lastChild.append(button('Entregar examen',()=>deliver(false),i===run.items.length-1?'primary':''))
  show(body);tick()
  if(typeof focusId==='string'){
    window.scrollTo(0,scroll)
    document.getElementById(focusId)?.focus({preventScroll:true})
  }
}
function tick(){
  const r=state?.active
  if(!r?.deadline)return
  if(expired(r)){if(!busy)deliver(true);return}
  const node=$('.timer')
  if(node){
    const seconds=Math.ceil((r.deadline-Date.now())/1000)
    node.textContent=(seconds<=60?'Último minuto · ':'Tiempo restante · ')+duration(seconds*1000)
    node.classList.toggle('warning',seconds<=60)
  }
}
let blockedTimer=false
function deliver(auto){
  if(busy||!state.active||auto&&blockedTimer)return
  const r=state.active
  const blank=score(r).blank
  if(!auto&&r.mode==='exam'&&!confirm(r.items.length+' preguntas · '+(r.items.length-blank)+' respondidas · '+blank+' en blanco. ¿Entregar definitivamente?'))return
  const done=finish(structuredClone(r))
  if(dialog.open)dialog.close()
  if(auto)blockedTimer=true
  return commit(d=>d.active=null,()=>{blockedTimer=false;return results(done,auto)},{add:[done]})
}
async function results(run,auto=false){
  try{
    const b=await archive(run.sha)
    const s=score(run)
    const body=box('narrow',title('Resultados'))
    if(auto)body.append(note('Tiempo agotado. Se ha entregado el examen.'))
    body.append(box('panel',el('div',Math.round(s.percent*100)/100+' %','result'),el('p',s.hits+(s.hits===1?' acierto de ':' aciertos de ')+run.items.length+' · '+s.errors+(s.errors===1?' error · ':' errores · ')+s.blank+' en blanco'),note(summary(run))))
    const wrong=run.items.filter(x=>x.answer!==null&&x.answer!==x.key).map(x=>x.id)
    const actions=box('actions',button('Inicio',home),button('Nueva sesión',()=>config(run.mode)),button('Mi progreso',()=>reports(api())))
    if(wrong.length)actions.prepend(button('Repetir fallos',()=>config('training','all',wrong),'primary'))
    const list=box('')
    function review(filter){
      list.replaceChildren()
      run.items.forEach((x,i)=>{
        const kind=!x.answer?'blank':x.answer===x.key?'hit':'error'
        if(filter!=='all'&&filter!==kind)return
        const q=b.byId.get(x.id)
        const row=details((i+1)+' · '+({blank:'En blanco',hit:'✓ Acierto',error:'✕ Error'})[kind]+' · '+x.area)
        row.ontoggle=()=>{
          if(row.open&&row.childElementCount===1){
            if(bank.full.get(x.id)!==b.full.get(x.id))row.append(note('Ficha revisada o retirada. Se muestra la versión histórica.'))
            row.append(star(q,b),content(x,true,true,b))
          }
        }
        list.append(row)
      })
      if(!list.childElementCount)list.append(note('Sin preguntas en este grupo.'))
    }
    body.append(actions,h('Revisión'),field('Mostrar',select({all:'Todas',error:'Incorrectas',blank:'En blanco',hit:'Correctas'},'all',review)),list)
    review('all');show(body)
  }catch(e){alert(message(e))}
}
async function exportData(){
  const file=await pack(state,history,store.archive)
  const a=el('a')
  a.href=URL.createObjectURL(file)
  a.download='PREGUNTORL-'+new Date().toISOString().slice(0,10)+'.porl'
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
  await commit(d=>d.exported=new Date().toISOString(),settings)
}
function chooser(label,accept,handle){
  const file=el('input');file.type='file';file.accept=accept
  file.onchange=async()=>{
    try{if(file.files[0])await handle(file.files[0])}
    catch(e){alert(message(e))}
    finally{file.value=''}
  }
  return field(label,file)
}
async function restore(file){
  const ref=state
  const {merged,add,banks}=await unpack(file,areas,state,history,await store.keys())
  await capacity(banks.reduce((s,[,blob])=>s+blob.size,0))
  check(ref===state,'Los datos han cambiado. Repite la importación.')
  if(!confirm('Se añadirán '+add.length+' intentos y '+banks.length+' bancos históricos. Favoritos tras fusionar · '+Object.keys(merged.favorites).length+'. Sesión abierta · '+(merged.active?'sí':'no')+'. Se aplicará la preferencia de texto de la copia. ¿Importar?'))return
  await commit(d=>Object.assign(d,merged),async()=>{
    sessionBank=state.active?await archive(state.active.sha):bank
    settings()
  },{add,banks})
}
async function updateBank(file,rollback=false){
  const ref=state
  check(file&&file.size<=200000000,'Tamaño incompatible')
  const stable=rollback?file:new Blob([await file.arrayBuffer()])
  const next=await decodeBank(stable,areas)
  if(!rollback&&!checkUpdate(bank,next))return alert('El banco ya está instalado.')
  if(!rollback)await capacity(file.size)
  const diff=compare(bank,next)
  const saved=await store.archive(bank.sha)
  check(saved&&await digest(await saved.arrayBuffer())===bank.sha,'No se pudo verificar el respaldo.')
  check(state===ref,'Repite la operación tras los cambios de sesión.')
  if(!confirm((rollback?'Volver':'Actualizar')+' de v'+bank.version+' a v'+next.version+'\nAltas · '+diff.added+'\nCambios · '+diff.changed+' (evaluación · '+diff.evaluation+')\nRetiradas · '+diff.removed+'\nImágenes nuevas o revisadas · '+diff.images+'\nSe conservan los intentos y la sesión. Usa solo archivos de procedencia conocida. ¿Confirmar?'))return
  const blob=stable
  await commit(d=>{d.previous=bank.sha;d.current=next.sha;d.updated=new Date().toISOString()},()=>{
    bank=next
    if(!state.active)sessionBank=bank
    settings()
  },{banks:rollback?[]:[[next.sha,blob]]})
}
function authorCredit(){
  const link=el('a','ORCID 0000-0002-6917-4928')
  link.href='https://orcid.org/0000-0002-6917-4928'
  link.target='_blank'
  link.rel='noopener noreferrer'
  return box('panel',h('Autoría de PREGUNTORL'),el('strong','Gabriel Trinidad Ruiz'),
    el('p','Unidad de Otoneurología (CHUB)'),el('p','Universidad de Extremadura'),
    link,note('Recurso docente independiente. El enlace a ORCID requiere conexión.'))
}
function settings(){
  const b=box('panel',h('Banco de preguntas'),el('p','Versión '+bank.version+' · '+bank.pool.length+' puntuables · '+bank.images.size+' imágenes'),
    note(state.updated?'Última actualización · '+date(state.updated):'Banco inicial'),
    note('Utiliza únicamente el ZIP del banco autorizado. La comprobación de integridad no acredita al editor.'),
    chooser('Actualizar preguntas · Elegir ZIP','.zip',file=>updateBank(file)))
  if(state.previous)b.append(button('Volver al banco anterior',async()=>{try{await updateBank(await store.archive(state.previous),true)}catch(e){alert(message(e))}},'entry'))
  const personal=box('panel',h('Mis datos'),note('La copia privada incluye los bancos usados para poder revisar intentos antiguos. Guárdala en un destino local.'),
    button('Exportar progreso',()=>exportData().catch(e=>alert(message(e))),'entry'),
    note(state.exported?'Última exportación solicitada · '+date(state.exported)+'. Verifica el archivo.':'Sin exportaciones registradas.'),
    chooser('Importar progreso · Archivo .porl','.porl',restore),
    button('Eliminar mis datos',()=>{
      if(confirm('¿Exportar antes de borrar? Podrás comprobar el archivo y volver a esta opción.'))return exportData().catch(e=>alert(message(e)))
      if(confirm('¿Borrar definitivamente el historial, los favoritos, la sesión y las preferencias de este dispositivo?'))commit(d=>Object.assign(d,initial(bank.sha),{previous:d.previous,updated:d.updated}),home,{clear:true})
    },'flat warning'))
  show(box('narrow',title('Ajustes'),box('panel',h('Preferencias'),button(state.preferences.large?'Texto normal':'Texto grande',()=>commit(d=>d.preferences.large=!d.preferences.large,settings),'entry')),b,personal,
    box('panel',h('Sin conexión'),el('p','Preparación verificada · Persistencia '+persistState),note('El navegador puede liberar espacio y borrar los datos. Mantén una copia externa.'),button('Solicitar persistencia',async()=>{persistState=await persistence(true);settings()},'entry')),
    details('Acerca de PREGUNTORL',el('p','PREGUNTORL 1.0 · '+release),authorCredit(),note('Entrenamiento docente en Otorrinolaringología. El progreso se guarda en este dispositivo. Sin cuentas, publicidad ni sincronización.'))))
}
async function boot(){
  const info=t=>{status(t);$('main h1').textContent=t}
  try{
    const timeout=new Promise((_,reject)=>setTimeout(()=>reject(Error('Preparación incompleta. Recupera la conexión y vuelve a intentarlo.')),120000))
    ;({bank,store,state,history,areas,release}=await Promise.race([prepare(info),timeout]))
    sessionBank=state.active?await archive(state.active.sha):bank
    persistState=await persistence(true)
    $('#home').onclick=()=>{if(!busy)home()}
    $('#progress').onclick=()=>{if(!busy)reports(api())}
    $('#settings').onclick=()=>{if(!busy)settings()}
    home();status('Disponible sin conexión')
    setInterval(tick,1000);document.addEventListener('visibilitychange',tick);tick()
  }catch(e){
    status('Preparación incompleta')
    app.replaceChildren(title('Preparación incompleta'),el('p',message(e)),button('Reintentar con conexión',repair,'primary'))
  }
}
boot()
