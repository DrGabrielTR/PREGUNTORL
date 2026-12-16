import {box,el,field,select,button,h,title,note,details,pairs,date,duration} from './ui.mjs'
import {sources,levels,defaults,recent,candidates} from './model.mjs'
import {score} from './engine.mjs'
export const modeName=r=>r.mode==='exam'?'Examen':'Entrenamiento'
export const summary=r=>[[...new Set(r.items.map(x=>sources[x.source]))].join(', '),[...new Set(r.items.map(x=>levels[x.level]))].join(', '),Object.entries(r.distribution).map(([k,v])=>k+' '+v).join(' · '),'Banco v'+r.version,duration(Math.max(0,Date.parse(r.ended)-Date.parse(r.started)))].join(' / ')
function rate(n,d){return d?Math.round(n*1000/d)/10+' %':'Sin datos'}
export function reports(api,historyMode=false){
  const {history,bank:b,state,show}=api
  const f=defaults(b)
  // Retain sections that disappeared from the current bank in historical reports.
  const areas=new Set(f.areas)
  for(const run of history)for(const item of run.items)areas.add(item.area)
  f.areas=[...areas]
  const list=box(''),main=box('narrow',title(historyMode?'Historial':'Mi progreso'))
  let ascending=false
  const filters=details('Filtrar resultados',
    field('Periodo',select({0:'Todo el historial',7:'Últimos 7 días',30:'Últimos 30 días',90:'Últimos 90 días'},0,v=>{f.days=Number(v);draw()})),
    field('Tipo',select({all:'Todos',training:'Entrenamiento',exam:'Examen'},'all',v=>{f.type=v;draw()})))
  for(const [key,label,options] of [['sources','Procedencia',sources],['areas','Sección',pairs(f.areas)],['levels','Dificultad',levels]]){
    filters.append(field(label,select({all:'Todas',...options},'all',v=>{f[key]=v==='all'?Object.keys(options):[v];draw()})))
  }
  main.append(filters,list)
  function draw(){
    const {rows,last,ranking}=recent(history,b,f)
    const runs=[...new Set(rows.map(r=>r.run))]
    const pool=candidates(b,f,last,[])
    const answered=rows.filter(({x})=>x.answer!==null),hit=({x})=>x.answer===x.key
    const hits=answered.filter(hit).length
    list.replaceChildren()
    if(historyMode){
      list.append(button(ascending?'Más antiguas primero ↑':'Más recientes primero ↓',()=>{ascending=!ascending;draw()},'flat'),note('El filtro selecciona sesiones. Las notas corresponden al intento completo.'))
      if(!runs.length)list.append(note('Sin sesiones terminadas con estos filtros.'))
      for(const r of ascending?runs.reverse():runs){
        const s=score(r)
        list.append(box('panel',el('b',modeName(r)+' · '+date(r.ended)),h(s.hits+'/'+r.items.length+' · '+rate(s.hits,r.items.length)),note(s.errors+(s.errors===1?' error · ':' errores · ')+s.blank+' en blanco'),note(summary(r)),
          box('actions',button('Revisar',()=>api.results(r),'primary'),button('Eliminar intento',()=>api.remove(r.id)))))
      }
      return
    }
    const exams=runs.filter(r=>r.mode==='exam').length
    list.append(box('panel',el('div','Aciertos sobre intentadas','cap'),el('div',rate(hits,answered.length),'result'),
      el('p',hits+' aciertos de '+answered.length+' respuestas · '+(answered.length-hits)+' errores · '+(rows.length-answered.length)+' en blanco'),
      note(runs.length+' sesiones · '+exams+' exámenes · '+(runs.length-exams)+' entrenamientos'),
      note(new Set(answered.map(r=>r.x.id)).size+' preguntas distintas · Cobertura vigente '+last.size+'/'+pool.length+' · '+rate(last.size,pool.length)),
      note(pool.filter(q=>state.favorites[q.id]).length+' favoritas · '+[...last.values()].filter(x=>x.key!==x.answer).length+' fallos pendientes en el periodo'),
      button('Consultar historial →',()=>reports(api,true),'entry')))
    list.append(h('Evolución mensual'),note('Porcentaje sobre respuestas. Las preguntas en blanco quedan fuera.'))
    const months=Map.groupBy?Map.groupBy(answered,r=>r.run.ended.slice(0,7)):null
    if(!answered.length)list.append(note('Sin respuestas en este periodo.'))
    const addBar=(target,label,a,n)=>{
      const bar=el('progress')
      bar.max=n||1;bar.value=a;bar.setAttribute('aria-label',label)
      target.append(el('b',label+' · '+a+'/'+n+' · '+rate(a,n)),bar)
    }
    const trend=box('panel')
    for(const k of [...new Set(answered.map(r=>r.run.ended.slice(0,7)))].sort()){
      const arr=months?.get(k)||answered.filter(r=>r.run.ended.startsWith(k))
      addBar(trend,k,arr.filter(hit).length,arr.length)
    }
    if(answered.length)list.append(trend)
    list.append(h('Resultados por sección'),note('Errores recientes sobre las últimas 30 preguntas distintas vigentes. Sin clasificar queda fuera de las prioridades.'))
    for(const area of f.areas){
      const a=answered.filter(r=>r.x.area===area),n=a.filter(hit).length
      const eligible=pool.filter(q=>b.section(q)===area)
      const row=box('listrow')
      if(a.length)addBar(row,area,n,a.length)
      else row.append(el('b',area+' · Sin datos'))
      const rank=ranking.find(r=>r.area===area)
      row.append(note((a.length-n)+' errores · '+new Set(a.map(r=>r.x.id)).size+' distintas · Cobertura '+eligible.filter(q=>last.has(q.id)).length+'/'+eligible.length))
      if(rank)row.append(note('Errores recientes '+rank.errors+'/'+rank.n+(rank.n<5?' · Datos insuficientes':'')))
      list.append(row)
    }
  }
  draw();show(main)
}
