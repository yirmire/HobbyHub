import {validMirroredGrant} from './age-access-policy.mjs';

const project='hubbyhub-98c71';
const validUid=uid=>typeof uid==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(uid);
const newer=(a,b)=>!b||a.seconds>b.readSeconds||(a.seconds===b.readSeconds&&a.nanoseconds>b.readNanos);

// Read the current server-only Live record, never a client or event payload.
// Keep the exact original expiry. Revocation overwrites the mirror with a
// non-authorizing tombstone, avoiding a database-wide delete permission.
export function createAgeGrantSynchronizer(liveDb,socialDb,{permitted,now=()=>Date.now()}={}){
  if(liveDb?.databaseId!=='hobbyhub-age-live'||socialDb?.databaseId!=='(default)'||typeof permitted!=='function'){
    throw new Error('Invalid age synchronization database');
  }
  const live=liveDb.collection('artifacts').doc(project);
  const social=socialDb.collection('artifacts').doc(project);
  return async uid=>{
    if(!validUid(uid)||!await permitted(uid))return 'ignored';
    const snapshot=await live.collection('ageAssuranceLive').doc(uid).get();
    const observed=snapshot.readTime;
    if(!Number.isSafeInteger(observed?.seconds)||!Number.isSafeInteger(observed?.nanoseconds))throw new Error('Missing source read time');
    const record=snapshot.data();
    const proof=record?.environment==='live'&&record.uid===uid&&record.referenceKind==='session'&&
      record.state==='verified_adult_live'&&validMirroredGrant(record.grant,now())?record.grant:null;
    const mirror=social.collection('ageAccessGrants').doc(uid);
    const ledger=social.collection('ageAccessSync').doc(uid);
    const closure=social.collection('closedAccounts').doc(uid);
    return socialDb.runTransaction(async tx=>{
      const [previous,closed]=await Promise.all([tx.get(ledger),tx.get(closure)]);
      if(!newer(observed,previous.data()))return 'stale';
      const approved=Boolean(proof&&!closed.exists&&validMirroredGrant(proof,now()));
      tx.set(mirror,approved?{issuer:proof.issuer,ageBand:proof.ageBand,checkedAt:proof.checkedAt,validUntil:proof.validUntil}:{state:'revoked'});
      tx.set(ledger,{readSeconds:observed.seconds,readNanos:observed.nanoseconds,state:approved?'mirrored':'revoked'});
      return approved?'mirrored':'revoked';
    });
  };
}
