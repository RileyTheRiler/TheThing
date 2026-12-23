import {registerHooks} from 'node:module'
import {execFileSync} from 'node:child_process'
const revision='c82f6cf1c7b0013d400a42362a61362108bc55d3'
registerHooks({
 resolve(id,ctx,next){
  if(id.startsWith('./'))return {url:'m17:'+id.slice(2).replace(/\.js$/,'')+'.ts',shortCircuit:true}
  return next(id,ctx)
 },
 load(url,ctx,next){
  if(!url.startsWith('m17:'))return next(url,ctx)
  return {format:'module-typescript',source:execFileSync('git',['show',revision+':src/sim/'+url.slice(4)],{encoding:'utf8'}),shortCircuit:true}
 }
})
const {createGame,step}=await import('./engine')
const {getPlayerView,perceiveTurn}=await import('./perception')
const {getAvailableActions}=await import('./gameloop')
const {serializeState,deserializeState}=await import('./save')
const {SeededRng}=await import('./rng')
import assert from 'node:assert/strict'
import {writeFileSync,renameSync} from 'node:fs'
const m=await import('./map'), e=await import('./environment')
const {createStation}=await import('./station')
const rows=[]
const emit=(...a)=>rows.push(a.join('|'))
const seeds=[0,1,0xfedcba98,0x5eedb112]
for(const seed of seeds){
 for(const restore of [false,true]){
  const r=new SeededRng(seed)
  if(restore)r.state=seed
  emit(seed,+restore,...Array.from({length:16},()=>r.nextFloat()*2**32),
    r.nextInt(-9,9),...r.roll2d6(),r.shuffle([0,1,2,3,4,5,6]).join(''),r.state)
 }
 for(let t=0;t<=120;t++){
  const w=createStation(seed,t)
  emit(seed,t,+w.stormActive,w.stormChangeTurn,w.weatherRngState)
 }
}
const tile=i=>({x:i%20,y:Math.floor(i/20)})
const cells=Array.from({length:400},(_,i)=>tile(i))
const doors=getPlayerView(createGame(1)).doors
const moves=(d,p)=>[...'NSEW'].filter(dir=>e.canStep(d,p,dir)).join('')
const mask=f=>cells.map((p,i)=>+f(p,i)).join('')
for(const p of cells){
 const sight=power=>{const set=e.visibleTileSet(doors,p,power);return mask((_,i)=>set.has(i))}
 emit(m.tileIndex(p),moves(doors,p),m.getVentAt(p)?.neighbors.map(id=>m.tileIndex(m.VENT_BY_ID[id].coord)).join(',')??'',
 mask(q=>m.inSameRoomOrAdjacent(p,q)),sight(false),sight(true))
}
const publicData=s=>{
 const view=getPlayerView(s)
 return structuredClone({view,offers:getAvailableActions(view),doors:e.getDoorActions(view)})
}
const twin=createGame(1), original=publicData(twin)
twin.crew.garry.infected=!twin.crew.garry.infected
twin.rngState=0
assert.deepEqual(publicData(twin),original)
const action=k=>k.startsWith('VENT_MOVE:')?{type:'VENT_MOVE',destVentId:k.slice(10)}:k.length===1?{type:'MOVE',dir:k}:k.includes('/')?
 {type:'DOOR',doorId:k.split('/')[0],op:k.split('/')[1]}:
 k==='INTERROGATE'?{type:k,targetId:'garry'}:{type:k}
const key=a=>a.dir??(a.destVentId?"VENT_MOVE:"+a.destVentId:a.doorId?a.doorId+'/'+a.op:a.type)
const cases=[]
function replay(name,commands,settings={},setup=()=>{},seed=1){
 let s=createGame(seed,settings)
 setup(s)
 const initial=serializeState(s),frames=[]
 for(const k of commands){
  const before=publicData(s),input=action(k)
  const offered=[...before.offers,...before.doors].some(o=>JSON.stringify(o.action)===JSON.stringify(input))
  const hidden=structuredClone(s)
  hidden.rngState^=123
  hidden.station.weatherRngState^=456
  for(const id of hidden.crewOrder){
   const person=hidden.crew[id]
   if(!person.isPlayer && !person.exposed) person.infected=!person.infected
  }
  assert.deepEqual(publicData(hidden),before,name+' private twin '+k)
  const resumed=deserializeState(serializeState(s))
  step(s,input)
  step(resumed,input)
  assert.equal(s.rngState,resumed.rngState)
  assert.equal(s.station.weatherRngState,resumed.station.weatherRngState)
  assert.deepEqual(publicData(s),publicData(resumed),name+' '+k)
  const after=publicData(s),v=after.view
  // step returns the same state even on a blocked attempt. Measure effects separately.
  const accepted=!before.view.ended && (input.type==='MOVE'
    ? m.tileIndex(before.view.player.pos)!==m.tileIndex(v.player.pos)
    : input.type==='VENT_MOVE'
    ? v.log.some(entry=>entry.turn===v.turn && entry.type==='VENT')
    : input.type==='DOOR'
    ? before.view.doors[input.doorId]!==v.doors[input.doorId]
    : input.type==='CALL_RESCUE'
    ? before.view.station.rescueEta===null && v.station.rescueEta!==null
    : input.type==='INTERROGATE'
    ? v.log.some(entry=>entry.turn===v.turn && entry.type==='INTERROGATE')
    : input.type==='WAIT' && v.turn>before.view.turn)
  frames.push({input,opening:frames.length?undefined:before,offered,accepted,...after,rng:s.rngState,weather:s.station.weatherRngState})
  if(name==='grid'){
   const moves=after.offers.filter(o=>['MOVE','VENT_MOVE'].includes(o.action.type))
   const wait=after.offers.filter(o=>o.action.type==='WAIT')
   emit(k,+offered,v.turn,m.tileIndex(v.player.pos),v.endReason??'-',
    [...moves,...after.doors,...wait].map(o=>key(o.action)).join(','),s.station.weatherRngState)
  }
 }
 cases.push({name,seed,settings,initial,frames})
 console.log(name,frames.map(f=>f.offered?'+':'-').join(''),s.turn,s.endReason,s.endDetail)
}
replay('grid',['S','S','S','rec_s/LOCK','S','rec_s/UNLOCK','rec_s/OPEN','S','WAIT','N'],{maxTurns:9})
replay('testimony',['INTERROGATE','WAIT'])
replay('rescue',['CALL_RESCUE',...Array(30).fill('WAIT')],{},s=>{s.crew.macready.pos={x:12,y:2};perceiveTurn(s,s.events.length)})
replay('snag',['S','VENT_MOVE:v_cw','VENT_MOVE:v_se'])
replay('crawl',['S','VENT_MOVE:v_cw','N'],{},undefined,2)
replay('watch',Array(32).fill('WAIT'))
for(const door of m.DOORS)for(const [a,b] of [[door.a,door.b],[door.b,door.a]]){
 const d={...doors}
 const dir=m.directionToward(a,b)
 for(const op of ['OPEN','CLOSE','LOCK','UNLOCK']){
  d[door.id]=e.doorOpResult(d[door.id],op)
  emit(m.tileIndex(a),m.tileIndex(b),door.id+'/'+op,+e.canStep(d,a,dir),+e.canSeeTile(d,a,b,true))
 }
}
const memory=createGame(1)
for(const pos of [148,392,393,148]){
 memory.crew.garry.pos=tile(pos)
 perceiveTurn(memory,memory.events.length)
 const sight=getPlayerView(memory).crew.find(c=>c.id==='garry').lastSeen
 emit(pos,sight.turn,m.tileIndex(sight.pos),+sight.searched)
 memory.turn++
}
const question=cases[1]
emit(JSON.parse(question.initial).state.rngState,question.frames[0].view.log.find(x=>x.type==='INTERROGATE').message)
const {callRescue,delayRescueForStorm,rescueArrivalDetail}=await import('./gameloop')
const {advanceWeather}=await import('./station')
for(const seed of seeds){
 const state=createGame(seed)
 state.crew.macready.pos=tile(52)
 for(let t=1;t<=31;t++){
  state.turn=t
  advanceWeather(state)
  delayRescueForStorm(state)
  const called=t<=2&&callRescue(state)
  const unsafe=rescueArrivalDetail(state)
  const safe=structuredClone(state)
  for(const id of safe.crewOrder)if(safe.crew[id].infected)safe.social.restrained[id]=1
  emit(seed,t,+called,state.station.rescueEta,unsafe??'-',rescueArrivalDetail(safe)??'-')
 }
}
const {interrogate}=await import('./forensics')
for(let seed=0;seed<128;seed++){
 const state=createGame(1)
 state.turn=5
 state.forensics.whereabouts.push({turn:3,rooms:{garry:'lab',blair:'lab',childs:'lab'}},
  {turn:4,rooms:{garry:null}})
 const rng=new SeededRng(seed)
 assert.ok(interrogate(state,rng,'garry'))
 emit(seed,state.events.find(x=>x.type==='INTERROGATE').message,rng.state)
}
// Force the turn limit immediately after the player phase to isolate vent RNG.
for(const seed of seeds) for(const vent of m.VENTS) for(const dest of m.VENTS){
 const state=createGame(seed,{maxTurns:1})
 state.crew.macready.pos={...vent.coord}
 const before=getAvailableActions(getPlayerView(state))
 const ids=before.filter(o=>o.action.type==='VENT_MOVE').map(o=>o.action.destVentId)
 step(state,{type:'VENT_MOVE',destVentId:dest.id})
 const player=getPlayerView(state).player
 emit(seed,m.tileIndex(vent.coord),dest.id,ids.join(','),
  +state.events.some(x=>x.type==='VENT'),m.tileIndex(player.pos),+player.inVent,state.rngState)
}
const payload=JSON.stringify({revision,version:2,cases,rows})
const {createHash}=await import('node:crypto')
const digest=createHash('sha256').update(payload).digest('hex')
if(process.argv[2]?.toLowerCase()!==digest) throw Error('Capture drift. Retained previous fixture. New hash '+digest)
const output='Artifacts/Reference/m17.json'
writeFileSync(output+'.new',payload)
renameSync(output+'.new',output)
