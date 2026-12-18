// Synthetic-only aggregation. No Firebase, credentials, network, or file ingestion.
import { buildInsights } from './insights-report.mjs';

const DAY = 86400000;
const MAX_MEMBERS = 10000;
const MAX_EVENTS = 100000;
const ACTIONS = new Set(['post','comment','join']);
const TYPES = new Set(['access',...ACTIONS,'mutual']);
function shape(value,keys) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).length !== keys.length || keys.some(k=>!Object.hasOwn(value,k))) throw Error('Estrutura inválida.');
}
function instant(value) {
  if (!Number.isSafeInteger(value) || value < Date.UTC(2020,0,1) || value >= Date.UTC(2100,0,1)) throw Error('Instante inválido.');
  return value;
}
// Fixed UTC-03:00 for the synthetic 2026+ fixture; not a historical timezone converter.
function dayStart(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw Error('Data inválida.');
  const ms=Date.parse(date+'T00:00:00.000Z');
  if (!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==date||ms<Date.UTC(2026,0,1)||ms>=Date.UTC(2099,0,1)) throw Error('Data inválida.');
  return ms+3*3600000;
}
function civilStart(ms) { return Math.floor((ms-3*3600000)/DAY)*DAY+3*3600000; }
function inWindow(t,start,end) { return t>=start && t<end; }
function eligible(m,t) { return inWindow(t,m.eligibleFrom,m.eligibleUntil); }
function entire(m,start,end) { return m.eligibleFrom<=start && m.eligibleUntil>=end; }
function pair() {return {eligible:0,members:0};}

export function aggregateSynthetic(input) {
  shape(input,['source','periodEnd','coverageStart','coverageEnd','members','events']);
  if(input.source!=='synthetic') throw Error('Somente fixtures sintéticas.');
  const start=dayStart(input.periodEnd), end=start+DAY, week=end-7*DAY;
  if(instant(input.coverageStart)>start-7*DAY||instant(input.coverageEnd)!==end) throw Error('Cobertura incompleta.');
  if(!Array.isArray(input.members)||!Array.isArray(input.events)||input.members.length>MAX_MEMBERS||input.events.length>MAX_EVENTS) throw Error('Limites inválidos.');
  const members=new Map();
  for(const m of input.members) {
    shape(m,['id','eligibleFrom','eligibleUntil','firstSocialAt']);
    if(typeof m.id!=='string'||!/^fixture-[0-9]{1,6}$/.test(m.id)||members.has(m.id)) throw Error('Identificador inválido.');
    if(instant(m.eligibleFrom)>=instant(m.eligibleUntil)) throw Error('Elegibilidade inválida.');
    if(m.firstSocialAt!==null&&(!eligible(m,instant(m.firstSocialAt))||m.firstSocialAt>=end)) throw Error('Primeiro acesso inválido.');
    members.set(m.id,{...m,accessDays:new Set(),actions:false,activated:false,connected:false,active:false});
  }
  for(const e of input.events) {
    shape(e,e?.type==='mutual'?['type','id','peer','at']:['type','id','at']);
    const m=members.get(e.id), t=instant(e.at);
    if(!TYPES.has(e.type)||!m||!inWindow(t,input.coverageStart,end)||!eligible(m,t)||m.firstSocialAt===null||t<m.firstSocialAt) throw Error('Evento inválido.');
    if(e.type==='access') {m.accessDays.add(civilStart(t));if(t>=week)m.active=true;}
    if(ACTIONS.has(e.type)) {
      if(t>=week)m.actions=true;
      if(t<m.firstSocialAt+DAY)m.activated=true;
    }
    if(e.type==='mutual') {
      const peer=members.get(e.peer);
      if(!peer||peer===m||!eligible(peer,t)||peer.firstSocialAt===null||t<peer.firstSocialAt) throw Error('Conexão inválida.');
      if(t>=week){m.connected=true;peer.connected=true;}
    }
  }
  const metrics={activation24h:pair(),retentionD1:pair(),retentionD7:pair(),weeklyActive:pair(),weeklyParticipation:pair(),weeklyConnections:pair()};
  function count(key,yes) {metrics[key].eligible++;if(yes)metrics[key].members++;}
  for(const m of members.values()) {
    const first=m.firstSocialAt;
    if(first!==null) {
      // The first eligible access itself is a known access, even without a duplicate event.
      if(first>=week)m.active=true;
      if(first>=week)m.accessDays.add(civilStart(first));
      if(inWindow(first+DAY,start,end)&&entire(m,first,first+DAY))count('activation24h',m.activated);
      for(const n of [1,7]) if(civilStart(first)+n*DAY===start&&entire(m,start,end))count('retentionD'+n,m.accessDays.has(start));
    }
    if(m.eligibleFrom<end&&m.eligibleUntil>week) {
      count('weeklyActive',m.active);count('weeklyParticipation',m.actions);count('weeklyConnections',m.connected);
    }
  }
  // Only the suppression-protected report escapes; raw fixture counts stay internal.
  return buildInsights({periodEnd:input.periodEnd,source:'synthetic',metrics});
}
