import {valid,recordKey,utcDay} from '../src/game/report.js'
import http from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
const {CLIENT_ID,CLIENT_SECRET,PORT=3000,DB_PATH='scores.sqlite'}=process.env
const db=new DatabaseSync(DB_PATH)
db.exec('CREATE TABLE IF NOT EXISTS scores (id TEXT PRIMARY KEY, best INTEGER, last INTEGER)')
const lookup=db.prepare('SELECT best,last FROM scores WHERE id=?')
const store=db.prepare('INSERT INTO scores VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET best=max(best,excluded.best),last=excluded.last')
const sessions=new Map()
setInterval(()=>{for(const [k,v] of sessions)if(v.until<Date.now())sessions.delete(k)},60000).unref()
const assets={'/music/Midnight Overtaking Lane.mp3':[readFileSync('public/music/Midnight Overtaking Lane.mp3'),'audio/mpeg'],'/app.css':[readFileSync('public/app.css'),'text/css; charset=utf-8'],'/':[readFileSync('public/index.html'),'text/html; charset=utf-8'],'/app.js':[readFileSync('public/app.js'),'text/javascript'],'/fonts/PressStart2P-Regular.ttf':[readFileSync('public/fonts/PressStart2P-Regular.ttf'),'font/ttf']}
for (const name of ['privacy', 'terms']) {
  const page = [readFileSync('public/' + name + '.html'), 'text/html; charset=utf-8']
  for (const suffix of ['', '/', '.html']) assets['/' + name + suffix] = page
}
assets['/legal.css'] = [readFileSync('public/legal.css'), 'text/css; charset=utf-8']
assets['/logo/pedal-rush.png'] = [readFileSync('public/logo/pedal-rush.png'), 'image/png']
http.createServer(async(req,res)=>{
 const send=(data,status=200,type='application/json')=>{res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(Buffer.isBuffer(data)?data:JSON.stringify(data))}
 try{
 const path=decodeURIComponent(req.url.split('?')[0])
 if(Object.hasOwn(assets,path))return send(assets[path][0],200,assets[path][1])
 if(path==='/config')return send({id:CLIENT_ID||null,utc:Date.now()})
 if(path==='/ranking')return send({day:utcDay(),shared:false,top:[],you:null})
 if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json'))return send({},400)
 let body=''
 for await(const part of req){body+=part;if(body.length>600000)return send({},413)}
 const {code,key,score,report}=JSON.parse(body)
 if(path==='/login'&&CLIENT_ID&&CLIENT_SECRET&&typeof code==='string'){
 const token=await fetch('https://discord.com/api/oauth2/token',{method:'POST',body:new URLSearchParams({client_id:CLIENT_ID,client_secret:CLIENT_SECRET,grant_type:'authorization_code',code}),signal:AbortSignal.timeout(9000)})
 if(!token.ok)return send({},401)
 const {access_token}=await token.json()
 const me=await fetch('https://discord.com/api/v10/users/@me',{headers:{Authorization:'Bearer '+access_token},signal:AbortSignal.timeout(9000)})
 if(!me.ok)return send({},401)
 const {id}=await me.json(),key=randomUUID()
 sessions.set(key,{id,until:Date.now()+3600000})
 const day=utcDay();return send({access_token,key,day,dailyBest:lookup.get(recordKey(id,day))?.best||0,...lookup.get(id)})
 }
 const user=sessions.get(key)
 if(!user||user.until<Date.now())return send({},401)
 if(path==='/score'&&report){
 if(!valid(report))return send({},400)
 const daily=recordKey(user.id,report.day)
 store.run(daily,report.score,report.score)
 return send(lookup.get(daily))
 }
 if(path!=='/score'||!Number.isInteger(score)||score<0||score>6170)return send({},400)
 store.run(user.id,score,score)
 return send(lookup.get(user.id))
 }catch{return send({},400)}
}).listen(+PORT,()=>console.log('Pedal Rush · http://localhost:'+PORT))
