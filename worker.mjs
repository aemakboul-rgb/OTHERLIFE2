import { DurableObject } from 'cloudflare:workers'
import {URL_BASE, PUBLIC_KEY} from './shop-config.mjs'

function reply(data,status=200){
  return Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}})
}
async function supabase(path,token){
  const headers={apikey:PUBLIC_KEY}
  if(token)headers.Authorization=token
  const result=await fetch(URL_BASE+path,{headers})
  if(!result.ok)throw Error('Unavailable')
  return result.json()
}

export class Orders extends DurableObject {
  constructor(ctx,env){
    super(ctx,env)
    this.sql=ctx.storage.sql
    this.sql.exec('CREATE TABLE IF NOT EXISTS orders (seq INTEGER PRIMARY KEY, ref TEXT UNIQUE, created INTEGER, data TEXT)')
    this.sql.exec('CREATE TABLE IF NOT EXISTS limits (ip TEXT PRIMARY KEY, until INTEGER, hits INTEGER)')
  }
  allow(ip){
    const now=Date.now()
    this.sql.exec('DELETE FROM limits WHERE until<=?',now)
    return this.sql.exec('INSERT INTO limits VALUES(?,?,1) ON CONFLICT(ip) DO UPDATE SET hits=hits+1 RETURNING hits',ip,now+60000).one().hits<=10
  }
  save(ref,data){
    this.sql.exec('INSERT OR IGNORE INTO orders(ref,created,data) VALUES(?,?,?)',ref,Date.now(),JSON.stringify(data))
  }
  list(before){
    return this.sql.exec('SELECT * FROM orders WHERE seq<? ORDER BY seq DESC LIMIT 50',before).toArray().map(({data,...row})=>({...row,...JSON.parse(data)}))
  }
}

export default {
 async fetch(req,env){
  const url=new URL(req.url)
  if(url.pathname!='/api/orders')return env.ASSETS.fetch(req)
  const store=env.ORDERS.getByName('otherlife')
  try{
    if(req.method==='GET'){
      const token=req.headers.get('Authorization')
      if(!token?.startsWith('Bearer '))return reply({},401)
      const user=await supabase('/auth/v1/user',token)
      if(!user.id)return reply({},403)
      const admins=await supabase('/rest/v1/shop_admins?select=user_id&user_id=eq.'+encodeURIComponent(user.id),token)
      if(!admins.some(a=>a.user_id===user.id))return reply({},403)
      return reply(await store.list(Number(url.searchParams.get('before'))||Number.MAX_SAFE_INTEGER))
    }
    if(req.method!=='POST')return reply({},405)
    if(req.headers.get('Origin')!==url.origin||req.headers.get('Content-Type')!=='application/json')return reply({},403)
    if(!Number(req.headers.get('Content-Length'))||Number(req.headers.get('Content-Length'))>4096)return reply({},413)
    if(!await store.allow(req.headers.get('CF-Connecting-IP')||'local'))return reply({},429)
    const body=await req.json().catch(()=>null)
    if(!body||!['name','city','phone','slug','ref'].every(k=>typeof body[k]==='string'&&body[k].trim()&&body[k].length<=180))return reply({},400)
    const {name,city,phone,slug,ref}=body
    if(!/^[1-9]\d{7,14}$/.test(phone)||!/^\w{8}(-\w{4}){3}-\w{12}$/.test(ref))return reply({},400)
    const [product]=await supabase('/rest/v1/products?select=name,price,slug&published=eq.true&slug=eq.'+encodeURIComponent(slug))
    if(!product||product.slug!==slug)return reply({},404)
    if(Number(product.price)!==Number(body.price))return reply({},409)
    await store.save(ref,{name,city,phone,product:product.name,price:product.price,slug})
    return reply({ref},201)
  }catch{return reply({},503)}
 }
}
