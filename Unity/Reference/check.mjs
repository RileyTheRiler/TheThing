import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const dir='Artifacts/Reference/'
const read=name=>readFileSync(dir+name,'utf8')
const trace=JSON.parse(read('m17.json'))
assert.equal(trace.version,2)
assert.equal(trace.revision,'c82f6cf1c7b0013d400a42362a61362108bc55d3')
const key=a=>a.dir??(a.doorId?a.doorId+'/'+a.op:[a.type,a.targetId??a.destVentId].filter(Boolean).join(':'))
if(process.argv.includes('--prepare')){
 // Pass only setup, seed, limit and commands into the C# replay.
 const cases=trace.cases.map(({name,seed,settings,frames})=>{
  assert.match(name,/^[a-z]+$/)
  assert.ok(Object.keys(settings).every(k=>k==='maxTurns'))
  return [name,seed,settings.maxTurns??120,name==='rescue'?'radio':'classic',
   ...frames.map(f=>key(f.input))].join('|')
 })
 writeFileSync(dir+'commands.txt',cases.join('\n')+'\n')
 writeFileSync(dir+'expected.txt',trace.rows.join('\n')+'\n')
 process.exit(0)
}
let count=0
for(const test of trace.cases){
 const lines=read(test.name+'.frames').trim().split(/\r?\n/)
 assert.equal(lines.length,test.frames.length)
 let prior
 for(const [i,frame] of test.frames.entries()){
  const {cmd,accepted,before,data,rng,weather}=JSON.parse(lines[i])
  const prefix=test.name+' step '+(i+1)+' '+cmd
  assert.deepStrictEqual(before,prior??frame.opening,prefix+' continuity')
  const offered=[...before.offers,...before.doors].some(o=>key(o.action)===cmd)
  assert.equal(cmd,key(frame.input),prefix)
  assert.equal(offered,frame.offered,prefix+' offered')
  assert.equal(accepted,frame.accepted,prefix+' accepted')
  for(const field of ['offers','doors','view']){
   try {assert.deepStrictEqual(data[field],frame[field])}
   catch(error){console.error(prefix,field,error.message.slice(0,800));process.exit(1)}
  }
  assert.equal(rng,frame.rng,prefix+' main stream')
  assert.equal(weather,frame.weather,prefix+' weather')
  prior=data
  count++
 }
 console.log('PASS',test.name,lines.length)
}
console.log('PASS strict frames',count)
