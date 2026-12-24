// Synthetic experiment only. Each read MUST use the authenticated client's rules.
export const PAGE_SIZE=12,MAX_SCOPES=4,MAX_PAGES=10;
const ID='[A-Za-z0-9_-]{1,128}';
const scopePattern=new RegExp('^(feedPublic/'+ID+'|feedGroups/'+ID+'/authors/'+ID+')$');
const docPattern=/^fixture-post-[0-9]{2,6}$/;
export const validScope=s=>typeof s==='string'&&scopePattern.test(s);
const validRow=(row,scope)=>row&&Object.keys(row).length===3&&Number.isSafeInteger(row.createdAt)&&row.createdAt>=0&&typeof row.path==='string'&&row.path.startsWith(scope+'/posts/')&&docPattern.test(row.path.slice((scope+'/posts/').length))&&typeof row.content==='string'&&row.content.startsWith('Fixture ')&&row.content.length<=2000;
export function compare(a,b){return b.createdAt-a.createdAt||(a.path===b.path?0:a.path>b.path?-1:1);}
const cursorFor=row=>({createdAt:row.createdAt,path:row.path});
export function createSecureFeed({readPage}){
 if(typeof readPage!=='function')throw Error('Authenticated reader required');
 let generation=0,scopes=[],cursors=new Map(),page=[],last=null,pending=null,done=false,error=false,pages=0;
 function reset(next=[]){
  if(!Array.isArray(next)||next.length>MAX_SCOPES||new Set(next).size!==next.length||!next.every(validScope))throw Error('Invalid scopes');
  generation++;scopes=[...next];cursors=new Map();page=[];last=null;pending=null;done=false;error=false;pages=0;
 }
 function snapshot(){return {rows:page.map(row=>({...row})),loading:pending!==null,done,error,pages};}
 async function next(){
  if(!scopes.length||pending||done||error)return false;
  const token={generation};pending=token;page=[];
  try{
   // Even empty/exhausted scopes are queried each time to re-check permission.
   const results=await Promise.all(scopes.map(async scope=>{
    const cursor=cursors.get(scope)||null;
    const rows=await readPage({scope,cursor:cursor&&{...cursor},limit:PAGE_SIZE});
    if(!Array.isArray(rows)||rows.length>PAGE_SIZE||rows.some((row,i)=>!validRow(row,scope)||(i&&compare(rows[i-1],row)>=0)||(cursor&&compare(cursor,row)>=0)))throw Error('Invalid scoped page');
    return {scope,rows};
   }));
   if(generation!==token.generation||pending!==token)return false;
   const all=results.flatMap(({scope,rows})=>rows.map(row=>({scope,row}))).sort((a,b)=>compare(a.row,b.row));
   if(new Set(all.map(x=>x.row.path)).size!==all.length||all.some(x=>last&&compare(last,x.row)>=0))throw Error('Refresh required');
   const selected=all.slice(0,PAGE_SIZE);
   for(const {scope,row} of selected)cursors.set(scope,cursorFor(row));
   page=selected.map(({row})=>({...row}));if(page.length)last=cursorFor(page.at(-1));
   pages++;done=all.length<=PAGE_SIZE&&results.every(x=>x.rows.length<PAGE_SIZE)||pages>=MAX_PAGES;
   return true;
  }catch{
   if(generation===token.generation&&pending===token){page=[];cursors.clear();last=null;error=true;}
   return false;
  }finally{if(pending===token)pending=null;}
 }
 // Caller must invalidate on session, scope or authorization changes.
 return Object.freeze({reset,invalidate:()=>reset(),next,snapshot});
}
