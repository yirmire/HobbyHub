// Live age verification, isolated from the social network and test database.
// The private pilot never confers access to any social feature.
const LIVE_ORIGIN = 'https://kai-api.k-id.com/api/v1/';
const providerId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const validId = id => typeof id === 'string' && providerId.test(id);
const DAY = 24 * 60 * 60 * 1000;

// The Kai live endpoint must be independently confirmed in Build before
// deployment; no automatic substitution between test and live keys.
export function createKaiLiveApi(secret, confirmedOrigin, fetchImpl = fetch) {
  if (typeof secret !== 'string' || !/^kgs_live_\S+$/.test(secret.trim()) || confirmedOrigin !== LIVE_ORIGIN) {
    throw new Error('Kai live configuration unavailable');
  }
  const key = secret.trim();
  async function request(path, query, body) {
    const url = new URL(path, LIVE_ORIGIN);
    if (query) url.search = new URLSearchParams(query).toString();
    const response = await fetchImpl(url, {
      method: body ? 'POST' : 'GET',
      headers: {Authorization:'Bearer '+key,'Content-Type':'application/json'},
      ...(body ? {body:JSON.stringify(body)} : {}),
      redirect:'error', signal:AbortSignal.timeout(10000)
    });
    if (response.status === 400) {
      const result = await response.json();
      if (['NOT_FOUND','CLAIM_TOKEN_INVALID','CLAIM_TOKEN_ALREADY_CLAIMED'].includes(result?.error)) return null;
    }
    if (!response.ok) throw new Error('Kai live service unavailable');
    // A successful deletion need not include a JSON body.
    if (path === 'session/delete') return true;
    return response.json();
  }
  return Object.freeze({
    mode:'live',
    claim(token) {
      if(typeof token!=='string'||!token.trim()||token.length>4096)throw new Error('Invalid claim token');
      return request('client/claim',null,{claimToken:token});
    },
    session(id) {
      if(!validId(id))throw new Error('Invalid session reference');
      return request('session/get',{sessionId:id});
    },
    challenge(id) {
      if(!validId(id))throw new Error('Invalid challenge reference');
      return request('challenge/get-status',{challengeId:id});
    },
    // Only callable from a separately authorized account-closure worker.
    // Do not request irrevocable hard deletion or accept the ID from a client.
    revokeSession(id) {
      if(!validId(id))throw new Error('Invalid session reference');
      return request('session/delete',null,{sessionId:id});
    }
  });
}

// This function accepts a reference read from the *private live store*,
// not a request field. It deliberately does not expose session details.
// Grants are short-lived; a missing/revoked or uncertain proof never renews.
export async function evaluateLiveAdult(api, binding, now = Date.now()) {
  if (api?.mode !== 'live' || binding?.environment !== 'live' ||
      typeof binding.uid !== 'string' || !binding.uid ||
      binding.referenceKind !== 'session' || !validId(binding.referenceId) ||
      !Number.isSafeInteger(now)) return {state:'not_confirmed'};
  const session = await api.session(binding.referenceId);
  if (!session || !validId(session.sessionId) ||
      session.sessionId.toLowerCase() !== binding.referenceId.toLowerCase() ||
      session.status !== 'ACTIVE' || session.jurisdiction !== 'BR' ||
      session.ageStatus !== 'LEGAL_ADULT' ||
      !Number.isInteger(session.ageVerification?.verifiedAge) ||
      session.ageVerification.verifiedAge < 18) return {state:'not_confirmed'};
  return {
    state:'verified_adult_live',
    grant:{issuer:'kai-live',ageBand:'18+',checkedAt:now,validUntil:now+DAY}
  };
}

// Contract for the future rules/functions gate. This is not a client-side
// authorization mechanism. The server must read the grant for the exact UID
// from an admin-only source and check it at every protected operation.
export function validLiveAdultGrant(grant, now=Date.now()) {
  return grant?.issuer==='kai-live' && grant.ageBand==='18+' &&
    Number.isSafeInteger(now) && Number.isSafeInteger(grant.checkedAt) &&
    Number.isSafeInteger(grant.validUntil) && grant.checkedAt<=now &&
    grant.validUntil>now && grant.validUntil-grant.checkedAt===DAY;
}

// Separate physical database and collections. This cannot be initialized
// against either the live social database or the simulated pilot database.
export function createLiveAgeStore(db, projectId) {
  if(db?.databaseId!=='hobbyhub-age-live'||projectId!=='hubbyhub-98c71')throw new Error('Invalid live age database');
  const root=db.collection('artifacts').doc(projectId);
  const records=root.collection('ageAssuranceLive');
  const references=root.collection('ageAssuranceLiveReferences');
  return {
    environment:'live',
    async read(uid){return (await records.doc(uid).get()).data()||null;},
    async transition(uid,previous,next){
      if(!validId(next.referenceId)||!['challenge','session'].includes(next.referenceKind))throw new Error('Invalid live reference');
      return db.runTransaction(async tx=>{
        const ref=records.doc(uid);
        const current=(await tx.get(ref)).data();
        if((current?.version||0)!==(previous?.version||0))return null;
        const owner=references.doc(next.referenceKind+'-'+next.referenceId.toLowerCase());
        const existing=(await tx.get(owner)).data();
        if(existing && (existing.uid!==uid || current?.referenceId!==next.referenceId || current?.referenceKind!==next.referenceKind))return null;
        const record={
          environment:'live',uid,referenceKind:next.referenceKind,referenceId:next.referenceId.toLowerCase(),
          state:next.state,version:(current?.version||0)+1,checkedAt:Date.now(),
          ...(next.grant ? {grant:next.grant} : {})
        };
        if(!existing)tx.create(owner,{uid});
        tx.set(ref,record);
        return record;
      });
    }
  };
}

// A later HTTPS function must authenticate the exact UID before calling this
// service. Client inputs cannot supply a session or challenge ID.
export function createLiveAgeService(api,store,now=()=>Date.now()){
  if(api?.mode!=='live'||store?.environment!=='live')throw new Error('Live age service cannot use test components');
  async function update(uid,record,next){
    const updated=await store.transition(uid,record,next);
    return updated ? {state:updated.state,...(updated.grant?{grant:updated.grant}:{})} : {state:'retry'};
  }
  async function refresh(uid,record){
    if(!record)return {state:'not_started'};
    if(record.uid!==uid||record.environment!=='live'||!validId(record.referenceId))return {state:'not_confirmed'};
    if(record.referenceKind==='challenge'){
      const challenge=await api.challenge(record.referenceId);
      if(['PENDING','IN_PROGRESS'].includes(challenge?.status))return {state:'pending',resumeChallengeId:record.referenceId};
      if(challenge?.status!=='PASS'||!validId(challenge.sessionId)){
        return update(uid,record,{referenceKind:'challenge',referenceId:record.referenceId,state:'not_confirmed'});
      }
      const bound=await store.transition(uid,record,{referenceKind:'session',referenceId:challenge.sessionId.toLowerCase(),state:'pending'});
      if(!bound)return {state:'retry'};
      record=bound;
    }
    if(record.referenceKind!=='session')return {state:'not_confirmed'};
    const result=await evaluateLiveAdult(api,record,now());
    return update(uid,record,{referenceKind:'session',referenceId:record.referenceId,...result});
  }
  return {
    async status(uid){return refresh(uid,await store.read(uid));},
    async claim(uid,token){
      const current=await store.read(uid);
      if(current?.referenceKind==='session'&&current.state!=='not_confirmed')return refresh(uid,current);
      const claim=await api.claim(token);
      const session=claim?.type==='session'&&claim.status==='PASS'&&validId(claim.sessionId);
      const challenge=claim?.type==='challenge'&&['PENDING','IN_PROGRESS'].includes(claim.status)&&validId(claim.challengeId);
      if(!session&&!challenge)return {state:'not_confirmed'};
      const bound=await store.transition(uid,current,{referenceKind:session?'session':'challenge',referenceId:(session?claim.sessionId:claim.challengeId).toLowerCase(),state:'pending'});
      return bound?refresh(uid,bound):{state:'retry'};
    }
  };
}

export function kaiAgeLiveHandler({verify,permitted,serviceFor,reportError=()=>{}}){
  return async(req,res)=>{
    res.set('Cache-Control','private, no-store');
    const fail=(status,message)=>res.status(status).json({message});
    if(req.method!=='POST')return fail(405,'Método indisponível.');
    const token=req.get('authorization')?.match(/^Bearer (\S+)$/)?.[1];
    if(!token)return fail(401,'Entre na sua conta.');
    let phase='auth';
    try{
      const user=await verify(token);
      if(!user?.email_verified||typeof user.uid!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(user.uid)||!await permitted(user.uid,token)){
        return fail(403,'Ambiente Live indisponível para esta conta.');
      }
      const body=req.body;
      if(!body||typeof body!=='object'||Array.isArray(body))return fail(400,'Pedido inválido.');
      let result;
      if(body.action==='status'&&Object.keys(body).length===1){
        phase='status';
        result=await serviceFor().status(user.uid);
      }else if(body.action==='claim'&&Object.keys(body).length===2&&typeof body.claimToken==='string'&&body.claimToken.trim()&&body.claimToken.length<=4096){
        phase='claim';
        result=await serviceFor().claim(user.uid,body.claimToken);
      }else{return fail(400,'Pedido inválido.');}
      // Never return a grant, age, date of birth, session ID or user ID.
      if(!['not_started','pending','not_confirmed','verified_adult_live','retry'].includes(result?.state))return fail(503,'Resultado indisponível.');
      return res.status(200).json({
        state:result.state,
        ...(result.state==='pending'&&validId(result.resumeChallengeId)?{challengeId:result.resumeChallengeId}:{})
      });
    }catch(error){
      const code=error?.message==='Kai live configuration unavailable'?'key-format':
        error?.message==='Kai live service unavailable'?'provider-unavailable':
        [3,4,5,7,8,9,10,13,14,16].includes(error?.code)?'grpc-'+error.code:'unexpected';
      reportError({phase,code});
      return fail(503,'Não foi possível confirmar a aferição. Tente novamente.');
    }
  };
}
