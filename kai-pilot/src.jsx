import React, {useEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {KidCoreProvider, KidSessionProvider, KidAgeGate, KidAgeGatePass, KidAgeGatePending, KidAgeGateFail, KidAgeGateProhibited, KidAgeGateError} from '@k-id/core-react';
import {ptBR} from '@k-id/core-react/localizations';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {getAuth, onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {initializeAppCheck, ReCaptchaEnterpriseProvider, getToken} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app-check.js';

const site = 'https://www.hobbyhub.app.br';
const endpoint = 'https://southamerica-east1-hubbyhub-98c71.cloudfunctions.net/hobbyHubAgeTest';
const publishableKey = 'kgp_test_rshbtroippaaaffyiuc6o65yaohd57xejq47gp4ho5kbg62heykai7qqscxifmi';
const declaration = {
  permissions: ['join-groups','text-chat-public','text-chat-private','public-profile','custom-avatar','custom-username','voice-chat','photo-video-sharing'].map(name => ({name})),
  privacyPolicyUrl: site + '/privacidade.html',
  termsOfServiceUrl: site + '/termos.html',
  iconUrl: site + '/icon-192.png',
  supportEmail: 'hobbyhubsuporte@gmail.com'
};
const labels = {
  verified_adult_test: 'Resultado adulto confirmado pelo servidor no ambiente de teste.',
  pending: 'Aguardando confirmação do resultado pela Kai.',
  not_confirmed: 'O servidor ainda não confirmou uma aferição válida de 18 anos ou mais.',
  not_started: 'Nenhuma aferição confirmada nesta conta de teste.',
  retry: 'Não foi possível confirmar o resultado. Atualize a confirmação.'
};
let auth, check;
async function request(user, body) {
  if (auth.currentUser !== user || !user.emailVerified) throw new Error('Entre com a conta verificada autorizada.');
  const [idToken, appCheck] = await Promise.all([user.getIdToken(), getToken(check)]);
  if (auth.currentUser !== user) throw new Error('Sua conta foi alterada.');
  const response = await fetch(endpoint, {
    method: 'POST', cache: 'no-store', credentials: 'omit',
    headers: {'Content-Type':'application/json', Authorization:'Bearer '+idToken, 'X-Firebase-AppCheck':appCheck.token},
    body: JSON.stringify(body), signal: AbortSignal.timeout(45000)
  });
  if (auth.currentUser !== user) throw new Error('Sua conta foi alterada.');
  if (response.status === 401 || response.status === 403) throw new Error('Teste indisponível para esta conta ou navegador.');
  if (!response.ok) throw new Error('Não foi possível confirmar com o servidor. Tente novamente.');
  const result = await response.json();
  if (!Object.hasOwn(labels, result.state)) throw new Error('Resposta de teste indisponível.');
  return result;
}
function Pilot({user, initial}) {
  const [state,setState] = useState(initial.state);
  const [remoteAttempt,setRemoteAttempt] = useState(initial.attemptId);
  const [error,setError] = useState('');
  const [started,setStarted] = useState(false);
  const [attempt,setAttempt] = useState(0);
  const [resetting,setResetting] = useState(false);
  const resettingRef=useRef(false);
  const storageKey = 'hobbyhub-kai-test:' + user.uid;
  const [resume] = useState(()=>{
    if(initial.state==='not_started') return {};
    try {const saved=JSON.parse(sessionStorage.getItem(storageKey)) || {};return saved.attemptId===initial.attemptId?saved:{};} catch {return {};}
  });
  function remember(kind,id) {
    if(resettingRef.current || auth.currentUser!==user || typeof id!=='string' || !/^[a-f0-9-]{36}$/i.test(id)) return;
    try {sessionStorage.setItem(storageKey,JSON.stringify({[kind]:id,attemptId:remoteAttempt}));} catch {}
  }
  function restart() {
    if(resettingRef.current || !window.confirm('Iniciar uma nova tentativa simulada? O resultado anterior ficará no histórico de testes do servidor.')) return;
    resettingRef.current=true;
    setResetting(true);
    setStarted(false);
    queue.current=queue.current.catch(()=>{}).then(async()=>{
      if(!active.current || auth.currentUser!==user) return;
      try {
        const result=await request(user,{action:'start-new'});
        if(!active.current) return;
        try {sessionStorage.removeItem(storageKey);} catch {}
        setAttempt(a=>a+1);
        setRemoteAttempt(result.attemptId);
        setState(result.state);
        setError('');
      } catch(e) {if(active.current)setError(e.message);}
      finally {resettingRef.current=false;if(active.current)setResetting(false);}
    });
  }
  const active = useRef(true);
  const queue = useRef(Promise.resolve());
  useEffect(()=>{ active.current=true; return ()=>{active.current=false;}; },[]);
  // The provider's IDs and client-side pass do not grant access. Only send
  // the opaque claim token and use onSession solely as a server refresh signal.
  function send(body) {
    if(resettingRef.current) return;
    if(body.action==='claim' && remoteAttempt)body={...body,attemptId:remoteAttempt};
    queue.current=queue.current.catch(()=>{}).then(async()=>{
      if(!active.current || auth.currentUser!==user) return;
      try {
        const result=await request(user,body);
        if(active.current){
          if(result.attemptId!==remoteAttempt){
            setStarted(false);setAttempt(a=>a+1);setRemoteAttempt(result.attemptId);
            try {sessionStorage.removeItem(storageKey);} catch {}
          }
          setState(result.state);setError('');
        }
      } catch(e) {if(active.current)setError(e.message);}
    });
    return queue.current;
  }
  return <>
    <p role="status" className="pilot-status">{labels[state]}</p>
    {error && <p role="alert">{error}</p>}
    {!started && state !== 'verified_adult_test' && <button className="pilot-button" disabled={resetting} onClick={()=>setStarted(true)}>Iniciar teste com a Kai</button>}
    {started && <KidCoreProvider publishableKey={publishableKey} baseUrl="https://kai-api.test.k-id.com/fapi/v1" declare={declaration} localization={ptBR} appearance={{variables:{colorPrimary:"#6535d8"}}}>
      <KidSessionProvider key={attempt} jurisdiction="auto" sessionId={attempt===0?resume.sessionId:undefined} challengeId={attempt===0?resume.challengeId:undefined} onChallenge={id=>remember('challengeId',id)} onClaim={claimToken=>send({action:'claim',claimToken})} onSession={id=>{remember('sessionId',id);return send({action:'status'});}}>
        <KidAgeGate>
          <KidAgeGatePass><p>Etapa da Kai concluída. O servidor confirma o resultado separadamente.</p></KidAgeGatePass>
          <KidAgeGatePending><p>Aferição pendente.</p></KidAgeGatePending>
          <KidAgeGateFail><p>Não foi possível concluir a aferição.</p></KidAgeGateFail>
          <KidAgeGateError><p>Falha na conexão com a Kai. Verifique sua internet e tente novamente.</p></KidAgeGateError>
          <KidAgeGateProhibited><p>O teste não permite o acesso de menores de 18 anos.</p></KidAgeGateProhibited>
        </KidAgeGate>
      </KidSessionProvider>
    </KidCoreProvider>}
    {(started || state!=='not_started') && <p><button className="pilot-button" disabled={resetting} onClick={restart}>Iniciar nova tentativa de teste</button></p>}
    <p><button className="pilot-button" disabled={resetting} onClick={()=>send({action:'status'})}>Atualizar confirmação</button></p>
  </>;
}
const root=createRoot(document.getElementById('kai-root'));
function show(message, retry=false){root.render(<><p role="status">{message}</p>{retry&&<button className="pilot-button" onClick={()=>location.reload()}>Tentar novamente</button>}</>);}
try {
  if(location.origin!==site) throw new Error('Abra o ambiente de teste no domínio oficial.');
  const app=initializeApp({apiKey:'AIzaSyD2evGU9oz4NvGIH4NllIfaVipFltt8f0Q',authDomain:'hubbyhub-98c71.firebaseapp.com',projectId:'hubbyhub-98c71',storageBucket:'hubbyhub-98c71.firebasestorage.app',messagingSenderId:'97040838158',appId:'1:97040838158:web:47070af0ff42a9817fd65f'});
  check=initializeAppCheck(app,{provider:new ReCaptchaEnterpriseProvider(document.querySelector('meta[name="firebase-app-check-site-key"]').content),isTokenAutoRefreshEnabled:true});
  auth=getAuth(app);auth.languageCode='pt-BR';
  let generation=0;
  onAuthStateChanged(auth,async user=>{
    const current=++generation;
    if(!user?.emailVerified){show('Entre primeiro no HobbyHub com a conta verificada autorizada e volte a esta página.');return;}
    show('Verificando acesso ao teste…');
    try {
      const initial=await request(user,{action:'status'});
      if(current===generation && auth.currentUser===user)root.render(<Pilot key={user.uid} user={user} initial={initial}/>);
    }catch(e){if(current===generation)show(e.message,true);}
  });
}catch(e){show(e.message);}
