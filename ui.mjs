export const $=s=>document.querySelector(s)
export function el(tag,text='',cls=''){
  const node=document.createElement(tag)
  node.className=cls
  node.textContent=text
  return node
}
export function box(cls,...children){
  const node=el('div','',cls)
  node.append(...children)
  return node
}
export function button(label,action,cls=''){
  const node=el('button',label,cls)
  node.onclick=action
  return node
}
export const h=t=>el('h2',t),note=t=>el('p',t,'muted'),title=t=>el('h1',t)
export function field(label,control){
  const node=el('label',label)
  node.append(control)
  return node
}
export function number(value,min,max,callback){
  const input=el('input')
  input.type='number';input.inputMode='numeric';input.step=1
  input.value=value;input.min=min
  if(max!==null)input.max=max
  input.oninput=()=>callback(input.valueAsNumber)
  return input
}
export function select(options,value,callback){
  const node=el('select')
  for(const [key,text] of Object.entries(options))node.add(new Option(text,key))
  node.value=value
  node.onchange=()=>callback(node.value)
  return node
}
export function details(label,...nodes){
  const d=el('details','','panel')
  d.append(el('summary',label),...nodes)
  return d
}
export function chips(options,values,change){
  const group=box('chips')
  function paint(){
    group.replaceChildren()
    const keys=Object.keys(options)
    function add(label,on,action){
      const b=button(label,()=>{action();paint();change();[...group.children].find(x=>x.textContent===label)?.focus()},on?'on':'')
      b.setAttribute('aria-pressed',String(on))
      group.append(b)
    }
    const all=values.length===keys.length
    add(all?'Quitar todas':'Todas',all,()=>values.splice(0,values.length,...(all?[]:keys)))
    for(const [k,name] of Object.entries(options))add(name,values.includes(k),()=>{
      if(values.includes(k))values.splice(values.indexOf(k),1)
      else values.push(k)
    })
  }
  paint();return group
}
export const duration=ms=>[Math.floor(ms/3600000),Math.floor(ms/60000)%60,Math.floor(ms/1000)%60].map(x=>String(x).padStart(2,'0')).join(':')
export const date=s=>new Date(s).toLocaleString('es-ES',{dateStyle:'short',timeStyle:'short'})
export const pairs=keys=>Object.fromEntries(keys.map(k=>[k,k]))
