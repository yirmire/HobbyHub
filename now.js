// HobbyHub Now: gated adult pilot. No GPS, exact address or free text.
export const NOW_ACTIVITIES = Object.freeze({
  photo:'Fotografar', walk:'Caminhar', games:'Jogar', coffee:'Tomar café',
  read:'Ler', learn:'Aprender', talk:'Conversar', sports:'Praticar esportes'
});
export const NOW_WINDOWS = Object.freeze({now:'Agora (até 2 horas)',today:'Hoje',week:'Próximos 7 dias'});
export const NOW_GOALS = Object.freeze({meet:'Conhecer pessoas',learn:'Aprender algo novo',share:'Compartilhar uma experiência'});
export const NOW_CITIES = Object.freeze({'nova-friburgo-rj':'Nova Friburgo — RJ','duas-barras-rj':'Duas Barras — RJ'});
const has=(obj,key)=>Object.hasOwn(obj,key);
const millis=value=>value?.toMillis?.()||0;
export function expiration(windowKey, date=new Date()){
  if(windowKey==='now')return date.getTime()+7200000;
  if(windowKey==='week')return date.getTime()+7*86400000;
  if(windowKey==='today'){const end=new Date(date);end.setHours(24,0,0,0);return end.getTime();}
  throw new Error('Disponibilidade inválida.');
}
export function activeIntent(intent, time=Date.now()){
  return Boolean(intent&&millis(intent.expiresAt)>time&&millis(intent.createdAt)>0);
}
export function matchScore(a,b,time=Date.now()){
  if(!activeIntent(a,time)||!activeIntent(b,time)||a.id===b.id||a.activity!==b.activity)return 0;
  return 60+(a.window===b.window?25:0)+(a.goal===b.goal?15:0);
}
export function requestMatches(request,a,b,time=Date.now()){
  return Boolean(request&&activeIntent(a,time)&&activeIntent(b,time)&&millis(request.expiresAt)>time
    &&request.senderId===a.id&&request.recipientId===b.id&&request.activity===a.activity&&a.activity===b.activity
    &&millis(request.senderCreatedAt)===millis(a.createdAt)&&millis(request.recipientCreatedAt)===millis(b.createdAt));
}
export function createNowController({context,esc,render,toast,member,blockButton,reportButton,startDirect}){
  let view=null;
  const reset=()=>{view=null;};
  const ctx=()=>context();
  const valid=(v)=>v===view&&ctx().uid===v.uid;
  const ref=(v,...parts)=>v.f.doc(v.db,'artifacts',v.project,...parts);
  const collection=(v,...parts)=>v.f.collection(v.db,'artifacts',v.project,...parts);
  const intentRef=(v,uid)=>ref(v,'nowCities',v.city,'intents',uid);
  const requestRef=(v,id)=>ref(v,'nowCities',v.city,'requests',id);
  const disabled=v=>v.busy?' disabled':'';
  const label=(obj,key)=>esc(obj[key]||'Indisponível');
  const name=uid=>esc(member(uid)?.name||'Pessoa do HobbyHub');
  const dateLabel=value=>new Date(millis(value)).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
  const fromDocs=s=>s.docs.map(d=>({...d.data(),id:d.id}));
  const fromDoc=s=>s.exists()?{...s.data(),id:s.id}:null;
  const select=(name,caption,options,selected)=>'<label class="field">'+caption+'<select class="select" name="'+name+'" required>'+Object.entries(options).map(([k,v])=>'<option value="'+esc(k)+'"'+(selected===k?' selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label>';
  const button=(action,caption,id='',style='btn-soft',off=false)=>'<button type="button" class="btn btn-small '+style+'" data-action="now-'+action+'" data-id="'+esc(id)+'"'+(off?' disabled':'')+'>'+caption+'</button>';
  const card=(body)=>'<section class="card form-stack" style="padding:16px;margin-bottom:16px">'+body+'</section>';
  const safety=()=>card('<h2>Encontros com cuidado</h2><p class="tip">Somente adultos aprovados no piloto. Sua intenção fica visível aos participantes da cidade, sem endereço ou GPS. A conversa pelo Now só é oferecida após aceitação do convite. Prefira locais públicos, avise alguém de confiança, não compartilhe dados pessoais ou dinheiro e desista se não se sentir confortável. Não há garantia de identidade ou segurança física; em emergência, procure os serviços locais.</p>');
  async function load(){
    const c=ctx(); if(!c.uid||!c.f||!c.db)return;
    const v={...c,city:'',status:'loading',busy:false,intents:[],requests:[],own:null};
    view=v;render();
    try{
      const marker=await v.f.getDocFromServer(ref(v,'nowPilotMembers',v.uid));
      if(!valid(v))return;
      const data=marker.data();
      if(!c.verified||!marker.exists()||data.enabled!==true||!has(NOW_CITIES,data.cityId)){v.status='locked';return;}
      v.city=data.cityId;
      const f=v.f;
      const [own,intents,incoming,outgoing]=await Promise.all([
        f.getDocFromServer(intentRef(v,v.uid)),
        f.getDocsFromServer(f.query(collection(v,'nowCities',v.city,'intents'),f.orderBy('expiresAt','desc'),f.limit(50))),
        f.getDocsFromServer(f.query(collection(v,'nowCities',v.city,'requests'),f.where('recipientId','==',v.uid),f.limit(50))),
        f.getDocsFromServer(f.query(collection(v,'nowCities',v.city,'requests'),f.where('senderId','==',v.uid),f.limit(50)))
      ]);
      if(!valid(v))return;
      v.own=fromDoc(own);v.intents=fromDocs(intents);
      v.requests=[...new Map([...fromDocs(incoming),...fromDocs(outgoing)].map(item=>[item.id,item])).values()];
      v.status='ready';
    }catch(error){if(valid(v)){v.status=error?.code==='permission-denied'?'locked':'error';}}
    finally{if(valid(v))render();}
  }
  const visible=(v,uid)=>uid!==v.uid&&!ctx().blocked.includes(uid);
  const peerIntent=(v,uid)=>uid===v.uid?v.own:v.intents.find(i=>i.id===uid);
  function requestCurrent(v,record){
    return requestMatches(record,peerIntent(v,record.senderId),peerIntent(v,record.recipientId));
  }
  function renderNow(){
    const v=view;
    if(!v||v.uid!==ctx().uid||v.status==='loading')return card('<h2>HobbyHub Now</h2><p role="status">Carregando o piloto…</p>'+button('refresh','Atualizar'))+safety();
    if(v.status!=='ready')return card('<h2>HobbyHub Now · Piloto</h2><p>'+(v.status==='locked'?'Disponível apenas para adultos com e-mail verificado e acesso aprovado pela equipe na cidade piloto.':'Não foi possível consultar o servidor. Verifique sua conexão e tente novamente.')+'</p>'+button('refresh','Verificar acesso'))+safety();
    const own=v.own,active=activeIntent(own);
    const matches=active?v.intents.filter(i=>visible(v,i.id)&&matchScore(own,i)>0).sort((a,b)=>matchScore(own,b)-matchScore(own,a)||millis(b.createdAt)-millis(a.createdAt)): [];
    const cards=matches.map(i=>{
      const pair=v.requests.filter(r=>(r.senderId===v.uid&&r.recipientId===i.id)||(r.recipientId===v.uid&&r.senderId===i.id));
      const pending=pair.some(r=>millis(r.expiresAt)>Date.now());
      return card('<div class="section-head"><h3>'+name(i.id)+'</h3><span class="pill">'+matchScore(own,i)+'% de afinidade indicativa</span></div><p>'+label(NOW_ACTIVITIES,i.activity)+' · '+label(NOW_WINDOWS,i.window)+' · '+label(NOW_GOALS,i.goal)+'</p><p class="tip">Disponível até '+esc(dateLabel(i.expiresAt))+'</p><div class="toggle-row">'+button('invite',pending?'Convite já registrado':'Convidar',i.id,'btn-primary',v.busy||pending)+blockButton(i.id)+reportButton('profile',i.id,'perfil')+'</div>');
    }).join('');
    const requests=v.requests.filter(r=>millis(r.expiresAt)>Date.now()&&visible(v,r.senderId===v.uid?r.recipientId:r.senderId)).sort((a,b)=>millis(b.createdAt)-millis(a.createdAt));
    const requestCards=requests.map(r=>{
      const incoming=r.recipientId===v.uid,peer=incoming?r.senderId:r.recipientId;
      const current=requestCurrent(v,r),status={pending:'Pendente',accepted:'Aceito',declined:'Recusado',cancelled:'Cancelado'}[r.status]||'Indisponível';
      let controls='';
      if(r.status==='pending'&&incoming&&current)controls+=button('accept','Aceitar',r.id,'btn-primary',v.busy);
      if(r.status==='pending'&&incoming)controls+=button('decline','Recusar',r.id,'btn-outline',v.busy);
      if(['pending','accepted'].includes(r.status))controls+=button('cancel','Cancelar',r.id,'btn-outline',v.busy);
      if(r.status==='accepted'&&current)controls+=button('chat','Conversar no chat',r.id,'btn-primary',v.busy);
      return card('<div class="section-head"><h3>'+name(peer)+'</h3><span class="pill">'+esc(status)+'</span></div><p>'+(incoming?'Recebido':'Enviado')+' · '+label(NOW_ACTIVITIES,r.activity)+'</p>'+(!current?'<p class="tip">A intenção mudou, expirou ou não está na lista atual.</p>':'')+'<div class="toggle-row">'+controls+blockButton(peer)+reportButton('profile',peer,'perfil')+'</div>');
    }).join('');
    return card('<span class="eyebrow">HOBBYHUB NOW · PILOTO</span><h2>O que você gostaria de fazer?</h2><p>'+label(NOW_CITIES,v.city)+' · Intenções de convivência, não de namoro.</p>'+button('refresh','Atualizar intenções','', 'btn-outline',v.busy)+'<form id="now-intent-form" class="form-stack" data-draft="true">'+select('activity','Atividade',NOW_ACTIVITIES,own?.activity||'photo')+select('window','Disponibilidade',NOW_WINDOWS,own?.window||'today')+select('goal','Objetivo',NOW_GOALS,own?.goal||'meet')+'<p class="tip">Ao publicar, você autoriza a exibição do seu perfil e destas escolhas aos participantes aprovados da cidade. Substituir uma intenção invalida convites anteriores.</p><button type="submit" class="btn btn-primary"'+disabled(v)+'>'+(active?'Substituir intenção':'Publicar intenção')+'</button></form>'+(active?'<p role="status"><strong>Intenção ativa:</strong> '+label(NOW_ACTIVITIES,own.activity)+' · '+label(NOW_WINDOWS,own.window)+' · '+label(NOW_GOALS,own.goal)+' · até '+esc(dateLabel(own.expiresAt))+'</p>'+button('remove','Retirar intenção','','btn-outline',v.busy):'<p class="tip">Nenhuma intenção ativa.</p>'))+
      '<div class="section-head"><h2>Pessoas compatíveis</h2></div>'+(cards||card('<p class="tip">'+(active?'Ainda não há outra intenção compatível entre as 50 consultadas. Atualize mais tarde.':'Publique uma intenção para encontrar pessoas.')+'</p>'))+
      '<div class="section-head"><h2>Convites recebidos e enviados</h2></div>'+(requestCards||card('<p class="tip">Nenhum convite ativo encontrado.</p>'))+safety();
  }
  async function run(v,fn,message){
    if(!valid(v)||v.status!=='ready'||v.busy)return;
    v.busy=true;render();
    try{await fn();if(valid(v)){toast(message);await load();}}
    catch(error){if(valid(v)){toast(error?.code==='permission-denied'?'A operação não foi autorizada. Atualize o Now; a intenção ou o acesso pode ter mudado.':error?.message||'Não foi possível concluir.',true);}}
    finally{if(valid(v)){v.busy=false;render();}}
  }
  async function submit(data){
    const v=view;if(!v||!has(NOW_ACTIVITIES,data.activity)||!has(NOW_WINDOWS,data.window)||!has(NOW_GOALS,data.goal))return;
    if(!window.confirm('Publicar esta intenção para os participantes aprovados da sua cidade? Não compartilhe endereço nem dados pessoais.'))return;
    await run(v,()=>v.f.setDoc(intentRef(v,v.uid),{activity:data.activity,window:data.window,goal:data.goal,createdAt:v.f.serverTimestamp(),expiresAt:v.f.Timestamp.fromMillis(expiration(data.window)-1000)}),'Intenção publicada.');
  }
  async function action(action,id){
    if(action==='refresh'){await load();return;}
    const v=view;if(!v||!valid(v)||v.status!=='ready')return;
    if(action==='remove'){
      if(window.confirm('Retirar sua intenção? Os convites vinculados deixarão de ser utilizáveis no Now.'))await run(v,()=>v.f.deleteDoc(intentRef(v,v.uid)),'Intenção retirada.');
      return;
    }
    if(action==='invite'){
      const a=v.own,b=peerIntent(v,id);
      if(!visible(v,id)||!matchScore(a,b)||!window.confirm('Enviar convite? A pessoa pode aceitar ou recusar.'))return;
      await run(v,()=>v.f.setDoc(requestRef(v,v.uid+'_'+id),{senderId:v.uid,recipientId:id,activity:a.activity,senderCreatedAt:a.createdAt,recipientCreatedAt:b.createdAt,createdAt:v.f.serverTimestamp(),expiresAt:millis(a.expiresAt)<=millis(b.expiresAt)?a.expiresAt:b.expiresAt,status:'pending'}),'Convite enviado.');
      return;
    }
    const r=v.requests.find(item=>item.id===id);if(!r)return;
    const peer=r.senderId===v.uid?r.recipientId:r.senderId;
    if(!visible(v,peer))return;
    if(action==='chat'){
      if(r.status!=='accepted'||!requestCurrent(v,r)||v.busy)return;
      if(!window.confirm('Converse primeiro e combine apenas um local público, se ambos quiserem. Abrir chat?'))return;
      try{
        const [fresh,a,b]=await Promise.all([v.f.getDocFromServer(requestRef(v,id)),v.f.getDocFromServer(intentRef(v,r.senderId)),v.f.getDocFromServer(intentRef(v,r.recipientId))]);
        if(!valid(v)||!visible(v,peer))return;
        const record=fromDoc(fresh);
        if(record?.status!=='accepted'||!requestMatches(record,fromDoc(a),fromDoc(b)))throw new Error('Este convite já não está disponível.');
        await startDirect(peer);
      }catch(error){if(valid(v))toast('Não foi possível abrir este convite. Atualize o Now.',true);}
      return;
    }
    const status={accept:'accepted',decline:'declined',cancel:'cancelled'}[action];
    if(!status)return;
    if(action==='accept'&&(r.recipientId!==v.uid||r.status!=='pending'||!requestCurrent(v,r)||!window.confirm('Aceitar o convite? Isso não confirma um encontro presencial; você pode cancelar.')))return;
    if(action==='decline'&&(r.recipientId!==v.uid||r.status!=='pending'))return;
    if(action==='cancel'&&!['pending','accepted'].includes(r.status))return;
    await run(v,()=>v.f.updateDoc(requestRef(v,id),{status}),'Convite atualizado.');
  }
  return {reset,load,render:renderNow,submit,action};
}
