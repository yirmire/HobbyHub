// Isolated fixture delivery; no HTTP endpoint, bucket access or production import.
const ID='[A-Za-z0-9_-]{1,128}';
const pathPattern=new RegExp('^(feedPublic/'+ID+'|feedGroups/'+ID+'/authors/'+ID+')/posts/fixture-post-[0-9]{2,6}/media/(image|video|audio)/assets/(fixture-asset-[0-9]{2,6})$');
const types=Object.freeze({image:'image/png',video:'video/mp4',audio:'audio/ogg'});
export const FIXTURE_LIMIT=65536;
function headers(){return {'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};}
const denied=()=>({status:404,headers:headers(),body:null});
function valid(meta,kind){
 return meta&&Object.keys(meta).length===2&&meta.contentType===types[kind]&&Number.isSafeInteger(meta.version)&&meta.version>0;
}
// Metadata reads must be authenticated and server-authorized each time, not cached.
export function createFixtureMediaDelivery({readAuthorizedMetadata,readFixtureObject}){
 if(typeof readAuthorizedMetadata!=='function'||typeof readFixtureObject!=='function')throw Error('Fixture readers required');
 return async ({path,token}={})=>{
  const match=typeof path==='string'&&pathPattern.exec(path);
  if(!match||typeof token!=='string'||!token)return denied();
  const kind=match[2];
  try{
   const before=await readAuthorizedMetadata(path,token);
   if(!valid(before,kind))return denied();
   const version=before.version,contentType=before.contentType;
   // Object key is derived from the authorized path; no client-provided bucket or URL.
   const object=await readFixtureObject(path,version,FIXTURE_LIMIT);
   if(!object||object.version!==version||object.contentType!==contentType||!(object.bytes instanceof Uint8Array)||object.bytes.length===0||object.bytes.length>FIXTURE_LIMIT)return denied();
   const bytes=new Uint8Array(object.bytes);
   const after=await readAuthorizedMetadata(path,token);
   if(!valid(after,kind)||after.version!==version||after.contentType!==contentType)return denied();
   return {status:200,headers:{...headers(),'Content-Type':contentType},body:bytes};
  }catch{return denied();}
 };
}
