// Synthetic cursor experiment. Never imported by the production application.
export const PAGE_SIZE=12;
const scopePattern=/^fixture-[1-9][0-9]{0,5}$/;
const postPattern=/^fixture-post-[0-9]{6}$/;
export function validScope(scope){return typeof scope==='string'&&scopePattern.test(scope);}
export function validCursor(cursor){return cursor===null||Boolean(cursor&&typeof cursor==='object'&&Object.keys(cursor).length===2&&Number.isSafeInteger(cursor.createdAt)&&cursor.createdAt>=0&&typeof cursor.id==='string'&&postPattern.test(cursor.id));}
export function validRow(row){return Boolean(row&&typeof row==='object'&&Object.keys(row).length===3&&typeof row.id==='string'&&postPattern.test(row.id)&&Number.isSafeInteger(row.createdAt)&&row.createdAt>=0&&typeof row.content==='string'&&row.content.startsWith('Fixture ')&&row.content.length<=2000);}
export function compareRows(a,b){return b.createdAt-a.createdAt||(a.id===b.id?0:a.id>b.id?-1:1);}
// Only one page per generation may be in flight. Clearing the generation discards late results.
export function createCursorPager({readPage}){
 if(typeof readPage!=='function')throw Error('Reader required');
 let generation=0,scope=null,rows=[],cursor=null,exhausted=false,pending=null,error=false;
 function reset(next=null){
   if(next!==null&&!validScope(next))throw Error('Invalid fixture scope');
   generation++;scope=next;rows=[];cursor=null;exhausted=false;pending=null;error=false;
 }
 function snapshot(){return {scope,rows:rows.map(row=>({...row})),loading:pending!==null,exhausted,error};}
 async function next(){
   if(!scope||exhausted||pending)return false;
   const token={generation,scope,cursor:cursor&&{...cursor}};pending=token;error=false;
   try{
     const page=await readPage({scope:token.scope,cursor:token.cursor,limit:PAGE_SIZE});
     if(generation!==token.generation||pending!==token)return false;
     if(!Array.isArray(page)||page.length>PAGE_SIZE||!page.every(validRow)||page.some((row,i)=>i>0&&compareRows(page[i-1],row)>=0)||page.some(row=>token.cursor&&compareRows(token.cursor,row)>=0))throw Error('Invalid page');
     const ids=new Set(rows.map(row=>row.id));
     if(page.some(row=>ids.has(row.id)))throw Error('Duplicate or reordered row');
     rows=rows.concat(page.map(row=>({...row})));
     if(page.length){const last=page.at(-1);cursor={createdAt:last.createdAt,id:last.id};}
     exhausted=page.length<PAGE_SIZE;
     return true;
   }catch{
     if(generation===token.generation&&pending===token)error=true;
     return false;
   }finally{if(pending===token)pending=null;}
 }
 // For a known removal only. A new visit/refresh must reset and reconcile the full window.
 function remove(id){rows=rows.filter(row=>row.id!==id);}
 return Object.freeze({reset,snapshot,next,remove});
}
