import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {KidCoreProvider,KidSessionProvider,KidAgeGate,KidAgeGatePass,KidAgeGatePending,KidAgeGateFail,KidAgeGateProhibited,KidAgeGateError} from '@k-id/core-react';
import {ptBR} from '@k-id/core-react/localizations';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {getAuth,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {initializeAppCheck,ReCaptchaEnterpriseProvider,getToken} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app-check.js';

const site='https://www.hobbyhub.app.br';
const endpoint='https://southamerica-east1-hubbyhub-98c71.cloudfunctions.net/hobbyHubAgeLive';
const publishableKey='kgp_live_ownjagcxppaaaffyifcg2mbcgx6kene5fhdg5jpxe7mee2gqfcxyoe5i6anx7fi';
const entryReturn=new URLSearchParams(location.search).get('return')==='entry';
const labels={
  not_started:'Nenhuma confirmação real registrada nesta conta.',
  pending:'Aguardando a confirmação da k-ID.',
  not_confirmed:'A maioridade não foi confirmada. Você pode tentar um método disponível ou solicitar revisão pelo suporte.',
  verified_adult_live:'Maioridade confirmada pelo servidor do HobbyHub.',
  retry:'Não foi possível confirmar agora. Atualize a confirmação.'
};
let auth,check;
async function request(user,body){
  if(auth.currentUser!==user||!user.emailVerified)throw new Error('Entre com a conta autorizada.');
  const [idToken,appCheck]=await Promise.all([user.getIdToken(),getToken(check)]);
  if(auth.currentUser!==user)throw new Error('Sua conta foi alterada.');
  const response=await fetch(endpoint,{
    method:'POST',cache:'no-store',credentials:'omit',
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+idToken,'X-Firebase-AppCheck':appCheck.token},
    body:JSON.stringify(body),signal:AbortSignal.timeout(45000)
  });
  if(auth.currentUser!==user)throw new Error('Sua conta foi alterada.');
  if(response.status===401||response.status===403)throw new Error('Verificação indisponível para esta conta ou navegador.');
  if(!response.ok)throw new Error('Não foi possível confirmar com o servidor. Tente novamente.');
  const result=await response.json();
  if(!Object.hasOwn(labels,result.state))throw new Error('Resposta indisponível.');
  return result;
}
function Pilot({user,initial}){
  const [result,setResult]=useState(initial);
  const [error,setError]=useState('');
  const [running,setRunning]=useState(false);
  const [resume,setResume]=useState(undefined);
  const [busy,setBusy]=useState(false);
  const active=useRef(true);
  const queue=useRef(Promise.resolve());
  useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
  function send(body){
    queue.current=queue.current.catch(()=>{}).then(async()=>{
      if(!active.current||auth.currentUser!==user)return;
      setBusy(true);
      try{
        const next=await request(user,body);
        if(active.current){setResult(next);setError('');}
      }catch(e){if(active.current)setError(e.message);}
      finally{if(active.current)setBusy(false);}
    });
    return queue.current;
  }
  function start(){
    if(!window.confirm('Você está iniciando uma aferição real de idade com a k-ID. Deseja continuar?'))return;
    setResume(result.state==='pending'?result.challengeId:undefined);
    setRunning(true);
  }
  return <>
    <p role="status" className="pilot-status">{labels[result.state]}</p>
    {entryReturn&&result.state==='verified_adult_live'&&<p><a className="pilot-button" href="./?entrada-18=1">Continuar para o HobbyHub</a></p>}
    {error&&<p role="alert">{error}</p>}
    {!running&&result.state!=='verified_adult_live'&&<button className="pilot-button" disabled={busy} onClick={start}>{result.state==='pending'?'Retomar aferição real':'Iniciar aferição real com a k-ID'}</button>}
    {running&&<KidCoreProvider publishableKey={publishableKey} baseUrl="https://kai-api.k-id.com/fapi/v1" localization={ptBR} appearance={{variables:{colorPrimary:'#6535d8'}}}>
      <KidSessionProvider jurisdiction="auto" challengeId={resume} onClaim={claimToken=>send({action:'claim',claimToken})} onSession={()=>send({action:'status'})}>
        <KidAgeGate>
          <KidAgeGatePass><p>Etapa da k-ID concluída. O HobbyHub confirma o resultado separadamente.</p></KidAgeGatePass>
          <KidAgeGatePending><p>Aferição pendente.</p></KidAgeGatePending>
          <KidAgeGateFail><p>Não foi possível concluir a aferição.</p></KidAgeGateFail>
          <KidAgeGateProhibited><p>A confirmação está disponível para pessoas com 18 anos ou mais.</p></KidAgeGateProhibited>
          <KidAgeGateError><p>Falha na conexão com a k-ID. Você pode sair e atualizar a confirmação.</p></KidAgeGateError>
        </KidAgeGate>
      </KidSessionProvider>
    </KidCoreProvider>}
    {running&&<p><button className="pilot-button" disabled={busy} onClick={()=>setRunning(false)}>Sair da etapa da k-ID</button></p>}
    <p><button className="pilot-button" disabled={busy} onClick={()=>send({action:'status'})}>Atualizar confirmação</button></p>
  </>;
}
const root=createRoot(document.getElementById('kai-root'));
function show(message,retry=false){root.render(<><p role="status">{message}</p>{retry&&<button className="pilot-button" onClick={()=>location.reload()}>Tentar novamente</button>}</>);}
try{
  if(location.origin!==site||!publishableKey.startsWith('kgp_live_'))throw new Error('Abra a confirmação de maioridade no site oficial.');
  const app=initializeApp({apiKey:'AIzaSyD2evGU9oz4NvGIH4NllIfaVipFltt8f0Q',authDomain:'hubbyhub-98c71.firebaseapp.com',projectId:'hubbyhub-98c71',storageBucket:'hubbyhub-98c71.firebasestorage.app',messagingSenderId:'97040838158',appId:'1:97040838158:web:47070af0ff42a9817fd65f'});
  check=initializeAppCheck(app,{provider:new ReCaptchaEnterpriseProvider(document.querySelector('meta[name="firebase-app-check-site-key"]').content),isTokenAutoRefreshEnabled:true});
  auth=getAuth(app);auth.languageCode='pt-BR';
  let generation=0;
  onAuthStateChanged(auth,async user=>{
    const current=++generation;
    if(!user?.emailVerified){show('Entre primeiro no HobbyHub com seu e-mail confirmado.');return;}
    show('Verificando sua conta…');
    try{
      const initial=await request(user,{action:'status'});
      if(current===generation&&auth.currentUser===user)root.render(<Pilot key={user.uid} user={user} initial={initial}/>);
    }catch(e){if(current===generation)show(e.message,true);}
  });
}catch(e){show(e.message);}
