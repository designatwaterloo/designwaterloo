import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const ids={own:'11111111-1111-4111-8111-111111111111',boss:'22222222-2222-4222-8222-222222222222'};
const privacy=()=>readFileSync('supabase/migrations/20261225010000_member_privacy.sql','utf8');
async function setup(before='',apply=true){
 const db=new PGlite();const run=(file:string)=>db.exec(readFileSync(`supabase/migrations/${file}.sql`,'utf8'));
 await db.exec(readFileSync('tests/database-fixture.sql','utf8'));
 await db.exec('alter table auth.users add column raw_app_meta_data jsonb default \'{}\';');
 await run('20260906010000_account_lifecycle');
 await run('20260907010000_editable_usernames');
 await db.exec(`insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values('${ids.own}','own@uwaterloo.ca',now(),'{}'),('${ids.boss}','boss@uwaterloo.ca',now(),'{}');
 insert into members(first_name,last_name,slug,school_email,auth_user_id,review_status,is_approved,onboarding_completed,is_admin) values
 ('Own','S','own','own@uwaterloo.ca','${ids.own}','draft',false,false,false),('Boss','S','boss','boss@uwaterloo.ca','${ids.boss}','approved',true,true,true),
 ('Pending','S','pending','pending@uwaterloo.ca',null,'pending_review',false,true,false),('Public','S','public','public@uwaterloo.ca',null,'approved',true,true,false);
 insert into member_experiences(member_id,position_title,company) select id,'Designer',slug from members;
 insert into member_leadership(member_id,position_title,organization) select id,'Lead',slug from members;
 insert into works(member_id,slug,title,review_status) select id,slug,slug,'approved' from members;`);
 await run('20260909010000_review_access_rls');await run('20260909020000_profile_link_validation');await run('20260912010000_core_team_applications');
 await db.exec(before);if(apply)await db.exec(privacy());
 return db;
}
type DB=Awaited<ReturnType<typeof setup>>;
const slugs=async(db:DB,table='members',column='slug')=>(await db.query<Record<string,string>>(`select ${column} from ${table} order by 1`)).rows.map(r=>r[column]);
const as=(db:DB,who:keyof typeof ids)=>db.exec(`reset role;select set_config('request.jwt.claim.sub','${ids[who]}',false),set_config('request.jwt.claim.role','authenticated',false),set_config('request.jwt.claim.email','${who}@uwaterloo.ca',false);set role authenticated;`);
const COLUMNS=/PUBLIC_COLUMNS =([\s\S]*?);/.exec(readFileSync('src/lib/supabase/public-members.ts','utf8'))![1].replace(/["+\n]/g,'').split(', member_experiences')[0];

test('signed-out visitors read what public pages show, and nothing private',async()=>{const db=await setup();try{
 await db.exec('set role anon');
 assert.equal((await db.query(`select ${COLUMNS} from members where is_approved and onboarding_completed order by member_id`)).rows.length,2);
 for(const table of ['member_experiences','member_leadership','works'])assert.equal((await db.query(`select * from ${table}`)).rows.length,2,table);
 assert.equal((await db.query<{s:string}>("select resolve_username('public') s")).rows[0].s,'public');
 for(const c of ['*','school_email','auth_user_id','is_admin','rejection_feedback'])await assert.rejects(db.query(`select ${c} from members`),/permission denied/,c);
 await assert.rejects(db.query("select id from members where school_email like 'p%'"),/permission denied/);
 await assert.rejects(db.query('select id from members order by school_email'),/permission denied/);
}finally{await db.close();}});
test('a member keeps their own profile and edits, but cannot read anyone else’s row',async()=>{const db=await setup();try{
 await as(db,'own');
 assert.deepEqual(await slugs(db,'members','school_email'),['own@uwaterloo.ca']);
 assert.deepEqual(await slugs(db,'member_experiences','company'),['boss','own','public']);
 await db.query("update members set bio='Hi' where slug='own'");
 await db.query("select save_my_profile($1,$2,'[]',true)",[{bio:'New',specialties:[],work_schedule:[]},JSON.stringify([{company:'A',position_title:'B'}])]);
 assert.deepEqual((await db.query('select bio,review_status from members')).rows,[{bio:'New',review_status:'pending_review'}]);
 assert.equal((await db.query<{s:string}>("select change_my_username('fresh-name','own') s")).rows[0].s,'fresh-name');
 assert.equal((await db.query<{s:string}>("select resolve_username('public') s")).rows[0].s,'public');
 assert.equal((await db.query<{s:{outcome:string}}>('select ensure_member() s')).rows[0].s.outcome,'linked');
 assert.equal((await db.query("update members set bio='x' where slug='public' returning id")).rows.length,0);
}finally{await db.close();}});
test('a new account can still claim a profile made with its school email',async()=>{const db=await setup();try{
 await db.exec(`insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values('33333333-3333-4333-8333-333333333333','public@uwaterloo.ca',now(),'{}');
 select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);set role authenticated;`);
 assert.deepEqual(await slugs(db),[]);
 assert.equal((await db.query<{s:{outcome:string}}>('select ensure_member() s')).rows[0].s.outcome,'linked');
 assert.deepEqual(await slugs(db),['public']);
}finally{await db.close();}});
test('superadmins see and search everyone; reviewers only profiles waiting for them',async()=>{const db=await setup();try{
 await as(db,'boss');assert.deepEqual(await slugs(db),['boss','own','pending','public']);
 assert.equal((await db.query("select * from members where school_email ilike '%pending%'")).rows.length,1);
 await db.exec(`reset role;update auth.users set raw_app_meta_data='{"design_waterloo_role":"admin"}' where id='${ids.own}';`);
 await as(db,'own');assert.deepEqual(await slugs(db),['own','pending']);
 assert.deepEqual(await slugs(db,'works'),['boss','own','pending','public']);
}finally{await db.close();}});
test('row estimates give no addresses away, and a view cannot go around the rules',async()=>{const db=await setup();try{
 await db.exec('analyze members');
 const samples=(await db.query<{n:number}>("select coalesce(max(array_length(histogram_bounds::text::text[],1)),0) n from pg_stats where tablename='members' and attname in ('school_email','auth_user_id')")).rows[0].n;
 assert.ok(samples<=2,`${samples} samples`);
}finally{await db.close();}
 const exposed=await setup('create view public.people as select * from public.members;grant select on public.people to anon;',false);try{
 await assert.rejects(exposed.exec(privacy()),/views could still show private details: people/);
}finally{await exposed.close();}});
test('signed-out visitors are granted exactly the public columns',async()=>{const db=await setup();try{
 const granted=(await db.query<{c:string}>("select attname c from pg_attribute where attrelid='members'::regclass and attnum>0 and has_column_privilege('anon','members',attname,'select') order by 1")).rows.map(r=>r.c);
 assert.deepEqual(granted,[...COLUMNS.split(',').map(c=>c.trim()),'onboarding_completed'].sort());
}finally{await db.close();}});
test('it undoes itself if public pages would lose anything',async()=>{
 // A live rule nobody wrote down: it reads a private column for signed-out visitors.
 const db=await setup(`create function public.is_real(m uuid) returns boolean language sql stable as $$select exists(select 1 from public.members x where x.id=m and x.school_email<>'')$$;
 create policy odd on public.member_experiences as restrictive for select to anon using(public.is_real(member_id));`,false);
 try{
  await assert.rejects(db.exec(privacy()));await db.exec('rollback;reset role;set role anon;');
  assert.equal((await db.query('select school_email from members')).rows.length,2);
 }finally{await db.close();}
});
test('the rollback restores the old rules, and it can be applied again',async()=>{const db=await setup();try{
 await db.exec(readFileSync('supabase/rollback/20261225010000_member_privacy.sql','utf8'));
 await as(db,'own');assert.deepEqual(await slugs(db),['boss','own','public']);
 await db.exec('reset role');await db.exec(privacy());await as(db,'own');assert.deepEqual(await slugs(db),['own']);
}finally{await db.close();}});
test('core team applications work when their table is added after the privacy rules, as on the live database',async()=>{
 const table='20260912010000_core_team_applications';
 const db=await setup('drop function public.save_core_team_application(jsonb,integer,boolean);drop table public.core_team_applications;');try{
 await db.exec(readFileSync(`supabase/migrations/${table}.sql`,'utf8'));
 await db.exec("update members set school='University of Waterloo',program='Systems Design Engineering',graduating_class='2027',profile_image_url='https://example.test/a.png',bio='Bio',specialties=array['Branding'],onboarding_completed=true where slug='own'");
 const answers=JSON.stringify({community:'x',interests:'y',proud_of:'z',work_link:'',availability:''});
 const seen=async()=>(await db.query('select * from core_team_applications')).rows.length;
 await as(db,'own');await db.query('select save_core_team_application($1,0,false)',[answers]);assert.equal(await seen(),1);
 await as(db,'boss');assert.equal(await seen(),0,'drafts are private');
 await as(db,'own');await db.query('select save_core_team_application($1,1,true)',[answers]);
 await as(db,'boss');assert.equal(await seen(),1,'reviewers see submitted applications');
 await db.exec("reset role;update members set is_admin=false where slug='boss'");
 await as(db,'boss');assert.equal(await seen(),0,'other members see nothing');
 await assert.rejects(db.query("update core_team_applications set status='draft'"),/permission denied/);
 await db.exec("reset role;select set_config('request.jwt.claim.sub','',false);set role anon");
 await assert.rejects(seen(),/permission denied/);
 await assert.rejects(db.query('select save_core_team_application($1,0,false)',[answers]),/permission denied/);
}finally{await db.close();}});
test('test accounts stay out of public pages, which no longer filter them by address',async()=>{const db=await setup();try{
 await db.exec(`insert into members(first_name,last_name,slug,school_email,review_status,is_approved,onboarding_completed) values('Demo','S','demo-account','demo@test.designwaterloo.local','approved',true,true);
 insert into member_experiences(member_id,position_title,company) select id,'Designer',slug from members where slug='demo-account';set role anon;`);
 assert.deepEqual(await slugs(db),['boss','public']);
 assert.deepEqual(await slugs(db,'member_experiences','company'),['boss','public']);
 assert.equal((await db.query<{s:string|null}>("select resolve_username('demo-account') s")).rows[0].s,null);
}finally{await db.close();}});
test('the privacy rules can be applied twice, and a column added later starts out private',async()=>{const db=await setup();try{
 await db.exec(privacy());await db.exec("alter table members add column phone text;set role anon;");
 assert.deepEqual(await slugs(db),['boss','public']);
 for(const c of ['school_email','phone'])await assert.rejects(db.query(`select ${c} from members`),/permission denied/,c);
 await as(db,'own');assert.deepEqual(await slugs(db),['own']);
}finally{await db.close();}});
test('review notes on work are private, and the same work stays visible',async()=>{const db=await setup();try{
 const file='20261229010000_work_review_privacy.sql',notes=['*','rejection_feedback','submitted_at','rejected_at','updated_at'];
 const sql=readFileSync(`supabase/migrations/${file}`,'utf8');
 const work=()=>slugs(db,'works');
 const signedOut=()=>db.exec("reset role;select set_config('request.jwt.claim.sub','',false);set role anon");
 const everyone=async()=>{const seen:string[][]=[];await signedOut();seen.push(await work());for(const who of ['own','boss'] as const){await as(db,who);seen.push(await work());}await db.exec('reset role');return seen;};
 await db.exec("update works set rejection_feedback='Synthetic note'");
 const before=await everyone();assert.deepEqual(before[0],['boss','public']);
 await signedOut();assert.equal((await db.query('select rejection_feedback from works')).rows.length,2,'readable before');
 await db.exec('reset role');await db.exec(sql);await db.exec(sql);
 assert.deepEqual(await everyone(),before);
 await db.exec('alter table works add column internal_note text');
 for(const login of [signedOut,()=>as(db,'own')]){await login();
  for(const c of [...notes,'internal_note'])await assert.rejects(db.query(`select ${c} from works`),/permission denied/,c);
  await assert.rejects(db.query("select id from works where rejection_feedback like 'S%'"),/permission denied/);}
 await db.query("update works set title='New title' where slug='own'");
 await db.exec('reset role;set role service_role');assert.equal((await db.query('select rejection_feedback from works')).rows.length,4);
 await db.exec('reset role');await db.exec(readFileSync(`supabase/rollback/${file}`,'utf8'));
 await as(db,'own');assert.ok((await db.query('select * from works')).rows.length);
}finally{await db.close();}});
