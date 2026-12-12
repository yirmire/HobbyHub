import {validMirroredGrant} from '../functions/age-access-policy.mjs';

// Planning only: no Firebase writes, no role grants, no production switch.
// Timestamps are supplied by the trusted server in a future integration.
export function previewAgeTransition({plan,account,grant,now}){
  const result=stage=>({previewOnly:true,stage});
  if(plan?.environment!=='transition-preview'||!Number.isSafeInteger(now))return result('invalid-plan');
  if(plan.mode==='off')return result('unchanged');
  const {noticeAt,newAccountAt,existingDeadline}=plan;
  if(plan.mode!=='scheduled'||![noticeAt,newAccountAt,existingDeadline].every(Number.isSafeInteger)||
    noticeAt>=newAccountAt||newAccountAt>=existingDeadline)return result('invalid-plan');
  if(!account||!Number.isSafeInteger(account.createdAt)||account.createdAt>now||
    typeof account.emailVerified!=='boolean'||typeof account.enabled!=='boolean'||typeof account.closed!=='boolean')return result('review-account');
  if(!account.enabled||account.closed)return result('support-only');
  if(now<noticeAt)return result('unchanged');
  // While the notice and grace window are open, existing accounts continue
  // without a new age requirement; new accounts are separated at the cutoff.
  if(now<newAccountAt)return result('notice');
  const requirementAt=account.createdAt>=newAccountAt?newAccountAt:existingDeadline;
  if(now<requirementAt)return result('existing-grace');
  if(!account.emailVerified)return result('confirm-email');
  if(!validMirroredGrant(grant,now))return result('confirm-age');
  return result('proof-ready');
}
