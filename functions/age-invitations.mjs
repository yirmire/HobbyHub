const project='hubbyhub-98c71';
const uidPattern=/^[A-Za-z0-9_-]{1,128}$/;
const week=7*86400000;

// Invites permit voluntary verification only; never imply social enrollment
// or verified age. The browser cannot access the named Live database.
export function validAdultInvitation(data,now=Date.now()){
  return Boolean(data&&Object.keys(data).sort().join(',')==='createdAt,expiresAt,scope,state'&&
    data.scope==='adult-live-pilot'&&data.state==='invited'&&
    Number.isSafeInteger(data.createdAt)&&Number.isSafeInteger(data.expiresAt)&&
    data.createdAt<=now&&data.expiresAt>now&&data.expiresAt-data.createdAt<=week);
}
export function createLiveInvitationGate(db,{enrolled,now=()=>Date.now()}){
  if(db?.databaseId!=='hobbyhub-age-live'||typeof enrolled!=='function')throw new Error('Invalid age invitation source');
  const collection=db.collection('artifacts').doc(project).collection('ageAssuranceInvitations');
  return async uid=>{
    if(typeof uid!=='string'||!uidPattern.test(uid))return false;
    if(enrolled(uid))return true;
    const invite=(await collection.doc(uid).get()).data();
    return validAdultInvitation(invite,now());
  };
}

export function createVoluntaryAgeGate(db){
  if(db?.databaseId!=='hobbyhub-age-live')throw new Error('Invalid voluntary age source');
  const rollout=db.collection('artifacts').doc(project).collection('ageAssuranceConfig').doc('voluntary');
  return async uid=>{
    if(typeof uid!=='string'||!uidPattern.test(uid))return false;
    const config=(await rollout.get()).data();
    return Boolean(config&&Object.keys(config).sort().join(',')==='enabled,mode'&&
      config.enabled===true&&config.mode==='adult-live-voluntary');
  };
}
