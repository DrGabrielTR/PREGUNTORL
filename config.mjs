import {sources,levels,defaults,candidates,recent,plan,counts,quotas} from './model.mjs'
import {box,el,field,number,select,button,h,title,note,chips,pairs,details} from './ui.mjs'
export function configure(api,mode,kind='all',subset=null){
  const {bank:b,state,history,show,begin}=api
  const fav=Object.keys(state.favorites)
  const f={...defaults(b),state:kind==='focus'?'all':kind,subset}
  const exam=mode==='exam',focus=kind==='focus'
  let manual=false,selectedFocus=null
  f.ratio=70
  const weights=Object.fromEntries(b.sections.map(k=>[k,0]))
  const main=box('narrow',title(exam?'Crear examen a medida':focus?'Reforzar conocimientos':({wrong:'Repasar fallos',favorite:'Preguntas favoritas',new:'Preguntas no realizadas'})[kind]||'Entrenamiento personalizado'))
  const status=box('panel'),mix=box(''),ranking=box(''),catalog=box('')
  status.setAttribute('aria-live','polite')
  if(subset||kind!=='all'&&!focus){
    const available=candidates(b,f,recent(history,b,f).last,fav).length
    if(available)f.length=subset?available:Math.min(10,available)
  }
  const length=number(f.length,1,null,v=>{f.length=v;update()})
  const quick=box('chips',...[10,20,50].map(n=>button(String(n),()=>{f.length=n;length.value=n;update()})))
  const options=box('panel',field('Número de preguntas',length),quick,h('Procedencia'),note('Al inicio se incluyen todas. Pulsa «Quitar todas» para elegir solo una o varias.'),chips(Object.fromEntries(f.sources.map(k=>[k,sources[k]])),f.sources,update),h('Dificultad'),chips(levels,f.levels,update))
  const sections=details('Secciones · todas',chips(pairs(b.sections),f.areas,()=>{drawMix();update()}))
  main.append(options,sections)
  if(!exam&&!focus&&!subset)main.append(field('Estado de aprendizaje',select({all:'Todas',new:'No realizadas',wrong:'Fallos pendientes',favorite:'Favoritas'},kind,v=>{f.state=v;update()})))
  if(exam){
    const time=number(60,1,10080,v=>{f.minutes=v;update()})
    const limit=field('Duración en minutos',time)
    limit.hidden=true
    const enabled=el('input');enabled.type='checkbox'
    enabled.onchange=()=>{limit.hidden=!enabled.checked;f.minutes=enabled.checked?time.valueAsNumber:0;update()}
    main.append(box('panel',field('Activar temporizador ',enabled),limit,note('El tiempo sigue corriendo al salir. Al vencer se entrega automáticamente.')))
  }
  if(focus){
    main.append(ranking,field('Porcentaje de refuerzo',number(70,0,100,v=>{f.ratio=v;update()})))
  }else{
    main.append(field('Composición',select({random:'Aleatoria',manual:'Porcentajes por sección'},'random',v=>{manual=v==='manual';drawMix();update()})),mix)
  }
  const go=button(exam?'Comenzar examen':'Comenzar entrenamiento',()=>{if(proposal)begin(mode,f,proposal.items)},'primary')
  let proposal,labels=new Map()
  function drawMix(){
    mix.replaceChildren();labels.clear()
    if(!manual)return
    for(const k of b.sections.filter(k=>f.areas.includes(k))){
      const label=el('small')
      const row=field(k+' (%)',number(weights[k],0,100,v=>{weights[k]=v;update()}))
      row.append(label);labels.set(k,label);mix.append(row)
    }
  }
  function update(){
    sections.querySelector('summary').textContent='Secciones · '+f.areas.length+' de '+b.sections.length
    const {last,ranking:rank}=recent(history,b,f)
    const list=candidates(b,f,last,fav)
    const available=counts(list,b.section)
    proposal=null;go.disabled=true
    status.replaceChildren(el('b',list.length+(list.length===1?' candidata':' candidatas')+' · '+(f.length||0)+(f.length===1?' solicitada':' solicitadas')))
    if(!list.length)status.append(note('Sin coincidencias para el estado y los filtros seleccionados.'))
    if(!list.length&&f.sources.length===1&&f.sources[0]==='oposicion'&&f.levels.length===1&&f.levels[0]==='bajo'&&!b.pool.some(q=>q.source_kind==='oposicion'&&q.difficulty==='bajo'))status.append(note('Este banco no contiene preguntas de Oposiciones de dificultad baja.'))
    if(f.state==='favorite'||f.state==='wrong'||f.state==='new'){
      const d=details('Consultar lista · '+list.length)
      d.ontoggle=()=>{
        if(d.open&&d.childElementCount===1)for(const q of list){
          const row=box('listrow',el('p',q.stem),note(b.section(q)+(state.favorites[q.id]&&state.favorites[q.id].hash!==b.hashes.get(q.id)?' · Revisada':'')))
          if(f.state==='favorite')row.append(button('Quitar de favoritos',()=>api.toggle(q,b,()=>configure(api,mode,kind)),'flat'))
          d.append(row)
        }
      }
      catalog.replaceChildren(d)
      if(f.state==='favorite')for(const id of fav.filter(id=>!b.byId.get(id)?.score_eligible)){
        const row=box('panel',note('Pregunta retirada · Solo consulta histórica'))
        const info=state.favorites[id]
        api.archive(info.sha).then(old=>row.prepend(el('p',old.byId.get(id).stem))).catch(()=>{})
        row.append(button('Quitar de favoritos',()=>api.removeFavorite(id,()=>configure(api,mode,kind))))
        catalog.append(row)
      }
    }else catalog.replaceChildren()
    if(focus){
      const auto=rank.filter(r=>r.rate>0).slice(0,2).map(r=>r.area)
      f.focus=(selectedFocus??auto).filter(a=>f.areas.includes(a))
      ranking.replaceChildren(h('Errores recientes'),note('Hasta 30 preguntas distintas por sección. Orientación para el estudio, sin valoración clínica.'))
      for(const row of rank)ranking.append(note(row.area+' · '+row.errors+'/'+row.n+(row.rate<0?' · Datos insuficientes':'')))
      const chosen=f.focus.slice()
      ranking.append(h('Priorizar secciones'),chips(pairs(rank.map(r=>r.area)),chosen,()=>{selectedFocus=chosen;update()}),button('Restablecer sugerencia',()=>{selectedFocus=null;update()},'flat'))
      if(!f.focus.length){delete f.focus;ranking.append(note('Sin prioridad. Se propone un diagnóstico variado.'))}
    }
    delete f.weights
    if(manual){
      f.weights=Object.fromEntries([...labels.keys()].map(k=>[k,weights[k]]))
      for(const [k,label] of labels)label.textContent=(available[k]||0)+' disponibles'
    }
    try{
      if(!f.sources.length||!f.areas.length||!f.levels.length)throw Error('Selecciona al menos una procedencia, sección y dificultad.')
      if(!Number.isInteger(f.ratio)||f.ratio<0||f.ratio>100)throw Error('Elige un porcentaje de 0 a 100.')
      if(exam&&(!Number.isSafeInteger(f.minutes)||f.minutes<0||f.minutes>10080||(!f.minutes&&main.querySelector('input[type=checkbox]').checked)))throw Error('Indica una duración entera de 1 a 10.080 minutos.')
      if(manual&&Number.isSafeInteger(f.length)&&f.length>0){
        const assigned=quotas(f.length,f.weights)
        for(const [k,label] of labels)label.textContent+= ' · '+assigned[k]+' asignadas'+(!assigned[k]&&weights[k]?' por redondeo':'')
      }
      proposal=plan(b,list,f,last)
      const format=(fn,names)=>Object.entries(counts(proposal.items,fn)).map(([k,v])=>(names?.[k]||k)+' '+v).join(' · ')
      status.append(h('Reparto confirmado'),note(format(q=>q.source_kind,sources)),note(format(q=>q.difficulty,levels)),note(format(b.section)),note(f.minutes?f.minutes+' minutos':'Sin límite de tiempo'))
      if(f.focus)status.append(note(proposal.focused+' de refuerzo · '+(f.length-proposal.focused)+' de repaso. '+proposal.notice))
      go.disabled=false
    }catch(e){
      status.append(el('p',e.message,'warning'))
      if(list.length&&f.length>list.length)status.append(button('Probar con '+list.length,()=>{length.value=f.length=list.length;update()}))
      else if(!manual&&list.length&&Number.isInteger(f.length)&&f.length>1&&/incompatibilidades|búsqueda/.test(e.message)){
        const ids=[]
        for(const q of list)if(b.fits(ids,q.id))ids.push(q.id)
        if(ids.length<f.length)status.append(button('Probar con '+ids.length+' compatibles',()=>{length.value=f.length=ids.length;update()}))
      }
    }
  }
  main.append(status,box('actions',go),catalog)
  update();show(main)
}
