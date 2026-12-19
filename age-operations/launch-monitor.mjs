export const firstReconnectAt=Date.parse('2026-12-22T18:00:00-03:00');
const firstReconnectEnds=firstReconnectAt+32*60000;
const week=7*86400000;
const limit=100001;
const phases=['auth','claim','status'];
const reconnectKeys=['attempted','sent','skipped','failed'];
const validCount=n=>Number.isSafeInteger(n)&&n>=0&&n<=limit;

async function countBetween(records,field,start,end){
 return (await records.where(field,'>=',start).where(field,'<',end).limit(limit).count().get()).data().count;
}

function parseReconnect(entry){
 const match=entry.textPayload?.match(/^hobbyhub-reconnect-result\s+\{\s*attempted:\s*(\d+),\s*sent:\s*(\d+),\s*skipped:\s*(\d+),\s*failed:\s*(\d+)\s*\}$/);
 const values=match?match.slice(1).map(Number):reconnectKeys.map(key=>entry.jsonPayload?.[key]);
 if(!values.every(validCount)||values[1]>values[0])return null;
 return Object.fromEntries(reconnectKeys.map((key,i)=>[key,values[i]]));
}

export function createLaunchMonitor(live,readLogs){
 const root=live.collection('artifacts').doc('hubbyhub-98c71');
 return async now=>{
  const rollout=await root.collection('ageAssuranceConfig').doc('voluntary').get();
  const start=rollout.createTime?.toMillis();
  if(!Number.isSafeInteger(start)||start>now)throw Error('Missing launch date');
  const end=start+week, until=Math.min(now,end);
  const records=root.collection('ageAssuranceLive');
  const [activity,confirmed,errors,reconnect]=await Promise.all([
   countBetween(records,'checkedAt',start,until),
   countBetween(records,'grant.checkedAt',start,until),
   readLogs('kai',start,until).then(entries=>{
    const totals={auth:0,claim:0,status:0};
    for(const entry of entries){
     const phase=entry.jsonPayload?.phase;
     if(entry.jsonPayload?.event==='kai_live_error'&&phases.includes(phase))totals[phase]++;
    }
    return totals;
   }).catch(()=>null),
   now<firstReconnectAt?{state:'scheduled'}:readLogs('reconnect',firstReconnectAt,Math.min(now,firstReconnectEnds)).then(entries=>{
    const first=entries.map(parseReconnect).find(Boolean);
    return first?{state:'reported',...first}:{state:now<firstReconnectEnds?'waiting':'unreported'};
   }).catch(()=>({state:'unavailable'}))
  ]);
  return {kai:{start,end,activity,confirmed,errors},reconnect:{at:firstReconnectAt,...reconnect}};
 };
}

export function publicLaunchSummary(data){
 const kai=data?.kai,reconnect=data?.reconnect;
 if(!Number.isSafeInteger(kai?.start)||kai.start<0||kai.end!==kai.start+week||
   ![kai.activity,kai.confirmed].every(validCount)||reconnect?.at!==firstReconnectAt||
   !['scheduled','waiting','reported','unreported','unavailable'].includes(reconnect.state))return null;
 if(kai.errors!==null&&!phases.every(key=>validCount(kai.errors?.[key])))return null;
 if(reconnect.state==='reported'&&(!reconnectKeys.every(key=>validCount(reconnect[key]))||reconnect.sent>reconnect.attempted))return null;
 const {start,end,activity,confirmed}=kai;
 return {
  kai:{start,end,activity,confirmed,errors:kai.errors===null?null:Object.fromEntries(phases.map(key=>[key,kai.errors[key]]))},
  reconnect:{at:firstReconnectAt,state:reconnect.state,...(reconnect.state==='reported'?Object.fromEntries(reconnectKeys.map(key=>[key,reconnect[key]])):{})}
 };
}

export function createLaunchLogReader(viewRoot,accessToken){
 const sources={
  kai:{view:'hobbyhub-kai-week',filter:'jsonPayload.event="kai_live_error"'},
  reconnect:{view:'hobbyhub-reconnect-first',filter:'textPayload =~ "^hobbyhub-reconnect-result "'}
 };
 return async(kind,start,end)=>{
  if(!Object.hasOwn(sources,kind))throw Error('Invalid log source');
  const source=sources[kind];
  const token=await accessToken();
  const filter='timestamp>="'+new Date(start).toISOString()+'" AND timestamp<"'+new Date(end).toISOString()+'" AND '+source.filter;
  const entries=[],seen=new Set();
  let pageToken;
  for(let page=0;page<10;page++){
   const response=await fetch('https://logging.googleapis.com/v2/entries:list',{
    method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify({resourceNames:[viewRoot+source.view],filter,orderBy:'timestamp asc',pageSize:1000,pageToken}),
    signal:AbortSignal.timeout(1800),redirect:'error'
   });
   if(!response.ok)throw Error('Log query unavailable');
   const body=await response.json();
   entries.push(...(body.entries||[]));
   pageToken=body.nextPageToken;
   if(!pageToken)return entries;
   if(seen.has(pageToken))break;
   seen.add(pageToken);
  }
  throw Error('Incomplete log query');
 };
}
