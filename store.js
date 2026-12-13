const modeButton=document.querySelector('#mode')
function setMode(mode){
 document.documentElement.dataset.mode=mode
 const dark=mode==='dark'
 modeButton.textContent=dark?'☼':'☾'
 modeButton.title=dark?'Mode clair':'Mode sombre'
 modeButton.setAttribute('aria-label',modeButton.title)
}
setMode(localStorage.getItem('mode')||(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'))
modeButton.onclick=()=>{
 setMode(document.documentElement.dataset.mode==='dark'?'light':'dark')
 localStorage.setItem('mode',document.documentElement.dataset.mode)
}

function setupCheckout(product){
 const form=document.querySelector('#order'), message=document.querySelector('#message')
 const direct=form.querySelector('#direct')
 if(location.hostname.endsWith('.github.io')||location.protocol==='file:'){
   const a=document.createElement('a')
   a.href='https://otherlife2.ae-makboul.workers.dev/p/'+encodeURIComponent(product.id)
   a.className='btn'
   a.textContent='Commander sur OTHERLIFE'
   direct.replaceWith(a)
 }
 let ref
 form.oninput=()=>{ref=null;message.textContent=''}
 form.onsubmit=async event=>{
  event.preventDefault()
  const f=new FormData(form)
  const name=f.get('name').trim(),city=f.get('city').trim(),phone=normalizeWhatsApp(f.get('phone'))
  if(!name||!city||!phone){message.textContent='Vérifiez votre nom, votre ville et votre téléphone.';return}
  if(event.submitter?.classList.contains('wa')){
    const msg=['Bonjour, je souhaite commander '+product.name,money(product.price),name,city,'+'+phone,location.href].join('\n')
    window.open('https://wa.me/'+product.whatsapp+'?text='+encodeURIComponent(msg),'_blank','noopener,noreferrer')
    message.textContent='Envoyez le message dans WhatsApp pour finaliser la commande.'
    return
  }
  if(direct.disabled||!direct.isConnected)return
  ref??=crypto.randomUUID()
  const fields=[...form.elements]
  fields.forEach(field=>field.disabled=true)
  message.textContent='Envoi en cours…'
  try{
   const result=await fetch('/api/orders',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ref,slug:product.id,name,phone,city,price:product.price})})
   if(!result.ok||(await result.json()).ref!==ref)throw Error()
   form.hidden=true
   form.style.display='none'
   message.textContent='Commande reçue ✓  N° '+ref.slice(0,8).toUpperCase()+'\nNous vous contacterons pour confirmer la livraison.'
  }catch{
   fields.forEach(field=>field.disabled=false)
   message.textContent='Envoi non confirmé. Réessayez ou contactez-nous sur WhatsApp.'
  }
 }
}
async function showOrders(before=''){
 const box=document.querySelector('#orders')
 if(location.hostname.endsWith('.github.io')||location.protocol==='file:'){box.innerHTML='<a href="https://otherlife2.ae-makboul.workers.dev/admin">Ouvrir les commandes sur Cloudflare ↗</a>';return}
 box.textContent='Chargement des commandes…'
 try{
  const result=await fetch('/api/orders?before='+before,{headers:{Authorization:'Bearer '+session.token}})
  if(!result.ok)throw Error()
  const rows=await result.json()
  box.innerHTML='<h2>Commandes directes</h2>'+ (rows.length?rows.map(o=>
   '<article><small>N° '+esc(o.ref.slice(0,8).toUpperCase())+' · '+new Date(o.created).toLocaleString('fr-MA')+'</small><h3>'+esc(o.product)+' · '+money(o.price)+'</h3>'+esc(o.name)+' · '+esc(o.city)+' · <a href="tel:+'+esc(o.phone)+'">+'+esc(o.phone)+'</a></article>'
  ).join(''):'<p>Aucune commande sur cette page.</p>')
  if(rows.length===50){
   const older=document.createElement('button')
   older.className='btn';older.textContent='Plus anciennes';older.onclick=()=>showOrders(rows.at(-1).seq);box.append(older)
  }
 }catch{box.textContent='Commandes indisponibles. Reconnectez-vous sur la boutique Cloudflare.'}
}
