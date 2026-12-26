import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_SUPABASE_URL='http://database.test';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY='anon';

let bio='one',reads=0,down=false,now=1_800_000_000_000,lastUrl='',during:(()=>void)|null=null;
Date.now=()=>now;
globalThis.fetch=(async(input:RequestInfo|URL)=>{
 reads++;lastUrl=decodeURIComponent(String(input));
 const body=JSON.stringify([{slug:'ada',bio}]);
 during?.();
 await new Promise(resolve=>setImmediate(resolve));
 return down?new Response('{"message":"down"}',{status:400}):new Response(body,{status:200,headers:{'content-type':'application/json'}});
}) as typeof fetch;
// Waits for the background read to land, however busy the computer is.
const settle=async()=>{do await new Promise(resolve=>setTimeout(resolve,20));while((globalThis as {__publicMembers?:{reading?:unknown}}).__publicMembers?.reading);};
const load=()=>import('../src/lib/supabase/public-members');
const seen=async()=>(await (await load()).getPublicMembers())[0].bio;
// Outside a server revalidatePath throws; the shared copy is cleared before that.
const changed=async()=>{const {refreshPublicMembers}=await load();try{refreshPublicMembers();}catch{}};

test('visitors share one read, refreshed behind them and never older than 15 minutes',async()=>{
 assert.deepEqual(await Promise.all([seen(),seen(),seen()]),['one','one','one']);
 assert.equal(reads,1);
 for(const secret of ['school_email','auth_user_id','is_admin','rejection_feedback'])assert.ok(!lastUrl.includes(secret),secret);
 bio='two';now+=4*60_000;assert.equal(await seen(),'one');assert.equal(reads,1);
 now+=2*60_000;assert.equal(await seen(),'one');await settle();assert.equal(reads,2);assert.equal(await seen(),'two');
 bio='three';now+=16*60_000;assert.equal(await seen(),'three');
});
test('a change clears the copy, even while an older read is still on its way',async()=>{
 bio='four';await changed();assert.equal(await seen(),'four');
 await changed();
 during=()=>{during=null;bio='five';void changed();};
 assert.equal(await seen(),'four');await settle();
 assert.equal(await seen(),'five');
});
test('an outage keeps the copy, and is never remembered as an empty directory',async()=>{
 down=true;now+=6*60_000;assert.equal(await seen(),'five');await settle();assert.equal(await seen(),'five');
 await changed();await assert.rejects(seen);
 down=false;assert.equal(await seen(),'five');
});
