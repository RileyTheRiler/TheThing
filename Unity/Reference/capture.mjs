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
// Reject unknown text. M17 ignores an action type it does not know, which looks like a wait.
const action=k=>{
 const [type,id]=k.split(':')
 if(/^[NSEW]$/.test(k))return {type:'MOVE',dir:k}
 if(k.includes('/'))return {type:'DOOR',doorId:k.split('/')[0],op:k.split('/')[1]}
 if(id&&type==='VENT_MOVE')return {type,destVentId:id}
 if(id&&['OBSERVE','INTERROGATE','BLOOD_TEST_START','ACCUSE','RELEASE','ATTACK'].includes(type))return {type,targetId:id}
 if(['WAIT','CALL_RESCUE','FETCH_FUEL','REFUEL','REPAIR_GENERATOR','REPAIR_RADIO','BLOOD_TEST_HEAT','BLOOD_TEST_APPLY'].includes(k))return {type:k}
 throw Error('Unknown command '+k)
}
const key=a=>a.dir??(a.doorId?a.doorId+'/'+a.op:[a.type,a.targetId??a.destVentId].filter(Boolean).join(':'))
const cases=[]
function replay(name,commands,settings={},start=null,seed=1){
 let s=createGame(seed,settings)
 if(start!==null){s.crew.macready.pos=tile(start);perceiveTurn(s,s.events.length)}
 const initial=serializeState(s),frames=[]
 for(const k of commands){
  const before=publicData(s),input=action(k)
  assert.equal(key(input),k,name+' encoding')
  const offered=[...before.offers,...before.doors].some(o=>JSON.stringify(o.action)===JSON.stringify(input))
  const hidden=structuredClone(s)
  hidden.rngState^=123
  hidden.station.weatherRngState^=456
  // Gauges read elsewhere on the station stay hidden until MacReady goes back to them.
  const room=before.view.player.room
  if(room!=='generator')hidden.station.fuel=hidden.station.fuel%90+1
  if(room!=='storage')hidden.station.fuelDrums=(hidden.station.fuelDrums+1)%4
  if(room!=='radio_room')hidden.station.radio=hidden.station.radio==='ONLINE'?'SABOTAGED':'ONLINE'
  for(const id of hidden.crewOrder){
   const person=hidden.crew[id]
   if(!person.isPlayer && !person.exposed) person.infected=!person.infected
   // The crew's mood toward MacReady shows. What they think of each other does not.
   for(const other of hidden.crewOrder)if(!person.isPlayer && other!=='macready' && other!==id)
    hidden.social.trust[id][other]=100-hidden.social.trust[id][other]
  }
  assert.deepEqual(publicData(hidden),before,name+' private twin '+k)
  const resumed=deserializeState(serializeState(s))
  // A failed observation leaves no log entry. Dice drawn before the crew act show it was accepted.
  const probe=deserializeState(serializeState(s))
  probe.maxTurns=probe.turn+1
  step(probe,input)
  const drew=probe.rngState!==s.rngState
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
    : ['FETCH_FUEL','REFUEL','REPAIR_GENERATOR','REPAIR_RADIO'].includes(input.type)
    ? v.log.some(entry=>entry.turn===v.turn && entry.type==='REPAIR' && entry.subjectId==='macready')
    : ['BLOOD_TEST_START','BLOOD_TEST_HEAT','ACCUSE'].includes(input.type)
    ? v.log.some(entry=>entry.turn===v.turn && entry.type===input.type)
    : input.type==='BLOOD_TEST_APPLY'
    ? v.log.some(entry=>entry.turn===v.turn && entry.type==='BLOOD_TEST_RESULT')
    : input.type==='RELEASE'
    ? v.log.some(entry=>entry.turn===v.turn && entry.type==='RESTRAIN' && entry.message.startsWith('MacReady cuts'))
    : input.type==='ATTACK'
    ? v.log.some(entry=>entry.turn===v.turn && entry.type==='ATTACK' && entry.message.startsWith('MacReady attacks'))
    : input.type==='OBSERVE'
    ? drew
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
 cases.push({name,seed,settings,start,initial,frames})
 console.log(name,frames.map(f=>f.offered?'+':'-').join(''),s.turn,s.endReason,s.endDetail)
}
replay('grid',['S','S','S','rec_s/LOCK','S','rec_s/UNLOCK','rec_s/OPEN','S','WAIT','N'],{maxTurns:9})
replay('testimony',['INTERROGATE:garry','WAIT'])
replay('rescue',['CALL_RESCUE',...Array(30).fill('WAIT')],{},52)
replay('snag',['S','VENT_MOVE:v_cw','VENT_MOVE:v_se'])
replay('crawl',['S','VENT_MOVE:v_cw','N'],{},undefined,2)
replay('watch',Array(32).fill('WAIT'))
const look=id=>id.length===1?id:'OBSERVE:'+id
const G='garry'
// First look, an unseen target, MacReady, an unknown name, the last turn, then past the end.
replay('observe',[G,G,'childs','macready','nobody',G,G].map(look),{maxTurns:6})
// Questioned first, then watched through infection, blackout, cold and death.
replay('scrutiny',['INTERROGATE:garry',...[G,'W',G,G,G,'blair',G,G,G,G,G,G,'W','norris','copper','norris','nobody',
 'S',G,'copper',G,'fuchs','fuchs','fuchs','E','palmer'].map(look)],{},undefined,61)
// Several exposed targets, which M17 accepts without offering.
replay('exposed',['INTERROGATE:garry',...[G,G,G,'E',G,G,'S','E',G,G,'macready',G,'E','norris','norris','norris',
 'fuchs','fuchs','norris','blair'].map(look)],{},undefined,205)
// Full questioning. A bare name is a question.
const talk=text=>text.split(' ').map(k=>/^[a-z]+$/.test(k)?'INTERROGATE:'+k:k)
// Refusals, a witnessed lie, a blood trail that breaks an account, and slips.
replay('lies',talk(
 'garry S copper VENT_MOVE:v_nc garry garry garry OBSERVE:garry norris VENT_MOVE:v_nc W N W WAIT '+
 'norris E E E fuchs fuchs fuchs fuchs WAIT S S E WAIT W E W E N mess_e/OPEN mess_e/LOCK childs'),{},null,7)
// Changed stories, two people who disagree, and snowy tracks.
replay('accounts',talk(
 'WAIT WAIT WAIT WAIT WAIT E childs childs childs WAIT WAIT fuchs WAIT WAIT WAIT childs childs E WAIT '+
 'S S WAIT copper copper copper copper palmer palmer palmer garry blair childs palmer garry garry '+
 'palmer OBSERVE:palmer childs garry OBSERVE:garry norris W garry OBSERVE:childs palmer'),{},352,1444)
// Someone over fresh sabotage, who later claims to have been elsewhere, and snowy tracks.
replay('traces',talk('generator_w/OPEN N WAIT WAIT childs childs childs'),{},354,197)
// A vent exit that contradicts an account.
replay('grate',talk('N WAIT WAIT childs childs childs'),{},352,1060)
// Each ending, then one input that must change nothing.
replay('taken',talk('garry garry garry garry garry garry garry garry garry S W garry garry garry E norris norris norris WAIT'),
 {},null,178)
replay('frozen',talk('garry garry garry garry garry garry garry garry garry garry garry N WAIT W W copper E copper WAIT'),
 {},null,1097)
replay('killed',talk('garry W garry garry garry garry E S WAIT VENT_MOVE:v_cw WAIT norris WAIT'),{},null,16)
replay('landing',talk('CALL_RESCUE OBSERVE:norris fuchs WAIT WAIT WAIT N W WAIT WAIT WAIT norris norris norris '+
 'S WAIT WAIT radio_w/OPEN WAIT WAIT S copper WAIT'),{},52,17)
// Station systems. A bare name is still a question.
// MacReady restarts the generator on his third try, with crew shaking in the cold.
replay('blackout',talk('S WAIT VENT_MOVE:v_ce_in E E E S E WAIT S WAIT E E S S S S S REPAIR_GENERATOR REPAIR_GENERATOR '+
 'REPAIR_GENERATOR WAIT WAIT S WAIT'),{},null,3621)
// Drums carried, a second one refused, a check-in seen through a doorway, and a restart by the crew.
replay('drum',talk('N N WAIT N N N E E E radio_w/OPEN E E S N WAIT WAIT OBSERVE:norris E E E FETCH_FUEL '+
 'radio_storage/OPEN WAIT E E S S S E E S S WAIT S S S S S S W E S FETCH_FUEL copper S '+
 'REPAIR_GENERATOR REFUEL S norris S W OBSERVE:fuchs W VENT_MOVE:v_se_in W E E E E E W E S'),{},null,3280)
// Word of deaths by runner and by head count, then MacReady and Norris freeze on the same turn.
replay('runner',talk('WAIT N N N WAIT WAIT N N E E WAIT FETCH_FUEL E E E E N E S E WAIT FETCH_FUEL REFUEL E WAIT'),{},null,4091)
// A mechanic tops up the tank while MacReady watches.
replay('topup',talk('S WAIT S S S WAIT E E E S WAIT E E WAIT S S lab_s/LOCK WAIT WAIT WAIT WAIT WAIT WAIT WAIT childs '+
 'WAIT WAIT WAIT WAIT WAIT E OBSERVE:palmer W OBSERVE:palmer WAIT palmer OBSERVE:blair WAIT WAIT '+
 'WAIT WAIT WAIT N WAIT S N S WAIT S OBSERVE:palmer E E S S E'),{},null,2061)
// The tank runs dry. A restart needs a drum from Storage first.
replay('dry',talk('WAIT '.repeat(70)+'REPAIR_GENERATOR N E N N N N N N N N N N N W W N FETCH_FUEL S E E S S S S S S S S S S REFUEL '+
 'REPAIR_GENERATOR REPAIR_GENERATOR REPAIR_GENERATOR REPAIR_GENERATOR REPAIR_GENERATOR'),{},358,645)
// The Infirmary holds a degree more warmth than the station.
replay('infirmary',talk('N N N N N VENT_MOVE:v_nw E E E E E WAIT E E E E WAIT E E W WAIT N'),{},null,4040)
// Confrontations. T: starts a blood test, H and P heat and press the wire, A: accuses, R: releases, X: attacks.
const act=text=>talk(text).map(k=>k==='H'?'BLOOD_TEST_HEAT':k==='P'?'BLOOD_TEST_APPLY':
 k.replace(/^T:/,'BLOOD_TEST_START:').replace(/^A:/,'ACCUSE:').replace(/^R:/,'RELEASE:').replace(/^X:/,'ATTACK:'))
// Nothing to work with: no test, nobody tied up, nobody there.
replay('refusals',act('H P R:garry T:macready A:macready X:macready R:nobody T:nobody T:childs A:childs X:childs T:garry P T:garry H WAIT H'),{},null,1)
// Garry is cleared. Childs is not, and his lunge kills MacReady.
replay('needle',act('T:garry H H P WAIT S S WAIT S WAIT H S E E E S E T:childs OBSERVE:blair H H E H P WAIT'),{},null,1902)
// A wire left to cool, repeat tests, and accusing someone just cleared.
replay('cooling',act('R:fuchs T:garry H H H P A:garry T:garry H H H P WAIT A:fuchs A:copper garry T:garry H H H N P '+
 'R:fuchs N N A:fuchs X:fuchs N P N WAIT H E E E W N S E'),{},null,2229)
// Accused in front of witnesses, tied up, then exposed by the wire and out of the ropes.
replay('ropes',act('WAIT WAIT X:garry A:copper S S T:copper H H H P T:fuchs'),{},null,2716)
// Tied up on MacReady's word alone, cut loose and accused again.
replay('alone',act('N N A:copper R:copper A:copper A:copper N N N E E E E W W A:copper T:copper H H P'),{},null,8781)
// The crew turn on MacReady.
replay('mutiny',act('X:garry X:garry N N X:copper WAIT N X:norris WAIT'),{},null,1808)
// The helicopter lands with the last living Thing tied up.
replay('rescued',act('N N N N N E E E E CALL_RESCUE W W S S W A:blair W S S E E '+'WAIT '.repeat(10).trim()),{},null,1564)
// The radio is found wrecked. One failed repair, one good one, then a call for help.
replay('radio',act('N A:garry T:copper REPAIR_RADIO N A:garry N N WAIT WAIT N E E E E REPAIR_RADIO REPAIR_RADIO REPAIR_RADIO '+
 'A:garry CALL_RESCUE WAIT N WAIT'),{},null,20005)
// An exposed Thing comes through a locked door, which then cannot be shut, locked or opened again.
replay('smashed',act('A:garry N N N mess_s/LOCK WAIT N S mess_s/CLOSE mess_s/LOCK mess_s/OPEN S WAIT'),{},null,20194)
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
 state.forensics.whereabouts.push({turn:3,rooms:{childs:'lab',blair:'lab',garry:'lab'}},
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
// Observation alone. The turn limit falls straight after the player phase, so the crew never act.
const observe=(stream,targetId,infected,condition,from,to,temp)=>{
 const state=createGame(1,{maxTurns:1}), target=state.crew[targetId]
 state.rngState=stream
 state.stationTemp=temp
 state.crew.macready.pos=tile(from)
 if(target && !target.isPlayer){
  target.pos=tile(to)
  target.infected=infected
  target.exposed=condition==='exposed'
  if(condition==='dead'){target.alive=false;target.hp=0}
 }
 const log=state.perception.log.length
 step(state,{type:'OBSERVE',targetId})
 const view=getPlayerView(state), seen=view.crew.find(c=>c.id===targetId)
 return [+(state.rngState!==stream),seen?.evidenceScore??'-',
  seen?.tells.map(t=>t.kind+'@'+t.turn+'='+t.detail).join('/')??'-',seen?.vaporClears.join(',')??'-',
  view.log.slice(log).filter(x=>x.type!=='GAME_END').map(x=>x.type+'>'+(x.subjectId??'')+'='+x.message).join('/'),state.rngState]
}
for(let stream=1;stream<=128;stream++)for(const infected of [false,true])for(const temp of [12,-2.5,-3,-30.5])
 emit(stream,'garry',+infected,'well',147,148,temp,...observe(stream,'garry',infected,'well',147,148,temp))
// Same room, closed doorway, wall, corridor sight out of reach, cold Kennel.
for(const stream of seeds.filter(Boolean))for(const condition of ['well','exposed','dead'])
for(const [from,to] of [[147,148],[207,227],[206,226],[227,229],[342,343]])for(const temp of [12,10]){
 const human=observe(stream,'childs',false,condition,from,to,temp), thing=observe(stream,'childs',true,condition,from,to,temp)
 if(!human[0])assert.deepEqual(human,thing,'private rejection')
 emit(stream,'childs',0,condition,from,to,temp,...human)
 emit(stream,'childs',1,condition,from,to,temp,...thing)
}
for(const id of ['macready','nobody'])emit(1,id,0,'well',147,147,12,...observe(1,id,false,'well',147,147,12))
// Repeated questions about the same few turns, with nobody moving. Copper is dead.
const ledger=[[2,['rec_room','lab','rec_room','rec_room','lab',null,'generator','storage']],
 [3,['rec_room','lab','lab','lab',null,'rec_room','rec_room','storage']],
 [4,['mess_hall','kennel','mess_hall','mess_hall',null,'hangar','kennel','storage']],
 [5,[null,'kennel',null,null,undefined,'hangar','kennel','lab']],
 [6,['mess_hall','hangar','generator','generator',undefined,'hangar','storage','lab']],
 [7,['rec_room','hangar','rec_room','infirmary',undefined,'lab','storage','lab']]]
for(let stream=1;stream<=128;stream++)for(const infected of [false,true]){
 const state=createGame(1),rng=new SeededRng(stream)
 state.turn=8
 state.crew.copper.alive=false
 for(const id of ['garry','blair']){
  state.crew[id].infected=infected
  state.crew[id].pos={...state.crew.macready.pos}
 }
 state.forensics.whereabouts=ledger.map(([turn,rooms])=>({turn,
  rooms:Object.fromEntries(state.crewOrder.map((id,i)=>[id,rooms[i]]).filter(x=>x[1]!==undefined))}))
 for(const id of ['garry','garry','blair','garry','blair','blair']){
  const from=state.events.length
  assert.ok(interrogate(state,rng,id))
  const crew=getPlayerView(state).crew
  emit(stream,+infected,id,state.events.slice(from).map(x=>x.type+'='+x.message).join('/'),
   ...['garry','blair'].map(n=>crew.find(c=>c.id===n)).flatMap(c=>[c.evidenceScore,c.statements.length,c.contradictionCount]),
   state.paranoia,rng.state)
 }
}
// One accusation of Fuchs on turn 15, across every step of evidence, a recent or stale blood test and who is there
// to hear it. Blair starts out on his side, so with Garry and Copper the witnesses land exactly on the limit.
const {accuse}=await import('./social')
const proof=[[0,0,null],[1,0,null],[0,1,null],[1,1,null],[0,2,null],[0,0,5],[0,0,4],[0,2,14]]
const crowds=[[],['garry'],['blair'],['blair','garry'],['blair','garry','copper']]
for(let stream=1;stream<=48;stream++)for(const [slips,breaths,cleared] of proof)for(const crowd of crowds){
 const state=createGame(1),rng=new SeededRng(stream)
 state.turn=15
 for(const id of state.crewOrder)state.crew[id].pos=tile(crowd.includes(id)||['macready','fuchs'].includes(id)?147:357)
 for(let i=0;i<slips+breaths;i++)state.forensics.tells.push({turn:15,targetId:'fuchs',kind:i<slips?'LINGUISTIC_SLIP':'BREATH_VAPOR',detail:''})
 if(cleared!==null)state.perception.bloodResults.fuchs={turn:cleared,verdict:'HUMAN'}
 assert.ok(accuse(state,rng,'fuchs'))
 emit(stream,slips,breaths,cleared??'-',crowd.length,crowd.at(-1)??'-',state.events.map(x=>x.type+'='+x.message).join('/'),
  ...['blair','garry','copper','fuchs'].flatMap(id=>[state.social.trust[id].macready,state.social.trust[id].fuchs??'-']),
  +(state.social.restrained.fuchs!==undefined),state.paranoia,rng.state)
}
// MacReady playing himself: whole watches of his own choices, then his advice while somebody else mostly plays at random.
const {chooseFairBotStep}=await import('./bot')
const choose=state=>chooseFairBotStep(getPlayerView(state),{fair:true,social:true,rescue:true})
for(let seed=1;seed<=100;seed++){
 const state=createGame(seed),chosen=[]
 while(!state.ended){
  const input=choose(state)
  chosen.push(key(input))
  step(state,input)
 }
 emit(seed,state.endReason,state.rngState,chosen.join(' '))
}
// The named seeds reach commands that seldom come up: untying someone cleared, fetching fuel and refuelling.
for(const seed of [...Array.from({length:40},(_,i)=>20000+i),20060,20821,20758,23333,34529,66617,49562,35545,51986]){
 const state=createGame(seed),rng=new SeededRng(seed^99),played=[],advice=[]
 while(!state.ended){
  let input=choose(state)
  advice.push(key(input))
  if(rng.nextFloat()>=seed%3/3)input=rng.pick(getAvailableActions(getPlayerView(state)).map(o=>o.action)
   .filter(a=>a.type!=='ATTACK'||rng.nextFloat()<.2))
  played.push(key(input))
  step(state,input)
 }
 emit(seed,played.join(' '),advice.join(' '))
}
// Beside every door, with Fuchs exposed and in sight. He locks it only when badly hurt and only if that helps.
for(const door of m.DOORS)for(const at of [door.a,door.b])for(const health of [1,2])cells.forEach((there,i)=>{
 if(!m.isWalkable(there)||Math.abs(there.x-at.x)+Math.abs(there.y-at.y)>4)return
 const state=createGame(1)
 for(const id in state.environment.doors)state.environment.doors[id]='OPEN'
 for(const id of state.crewOrder)if(!['macready','fuchs'].includes(id))Object.assign(state.crew[id],{alive:false,hp:0})
 state.crew.macready.pos={...at}
 state.crew.macready.hp=health
 state.crew.fuchs.pos={...there}
 state.crew.fuchs.exposed=true
 perceiveTurn(state,state.events.length)
 emit(m.tileIndex(at),i,health,key(choose(state)))
})
const payload=JSON.stringify({revision,version:9,cases,rows})
const {createHash}=await import('node:crypto')
const digest=createHash('sha256').update(payload).digest('hex')
if(process.argv[2]?.toLowerCase()!==digest) throw Error('Capture drift. Retained previous fixture. New hash '+digest)
const output='Artifacts/Reference/m17.json'
writeFileSync(output+'.new',payload)
renameSync(output+'.new',output)
