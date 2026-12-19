import {previewReport,previewCards} from './data.mjs';
const select=document.getElementById('scenario'), root=document.getElementById('metrics'), summary=document.getElementById('summary');
function element(tag,text,cls){const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;}
function render(){
 try{
  const cards=previewCards(previewReport(select.value));
  const fragment=document.createDocumentFragment();
  for(const item of cards){
   const article=element('article',undefined,'metric');
   article.append(element('h3',item.title),element('p',item.value,'value'),element('p',item.detail,'detail'));
   if(item.percent!==null){const bar=element('progress');bar.max=100;bar.value=item.percent;bar.setAttribute('aria-label',item.title+' — '+item.value);article.append(bar);}
   article.append(element('p',item.description,'description'),element('p',item.statusLabel,'state'));
   fragment.append(article);
  }
  root.replaceChildren(fragment);
  summary.textContent=cards.filter(c=>c.status==='available').length+' de 6 indicadores disponíveis na simulação.';
 }catch{root.replaceChildren();summary.textContent='Não foi possível calcular a demonstração.';}
}
select.addEventListener('change',render);select.disabled=false;render();
