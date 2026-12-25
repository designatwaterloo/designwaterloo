import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import config from '../next.config';
// The CDN ignores Vary and cookies, so these responses must refuse to be stored.
// (The dev server overrides page caching, so the browser suite can't see this.)
test('visitor-dependent responses are kept out of the shared cache',async()=>{
 const rules=await config.headers!();
 const cacheControl=(rule?:(typeof rules)[number])=>rule?.headers.find(h=>h.key==='Cache-Control')?.value;
 assert.equal(cacheControl(rules.find(r=>r.source==='/sign-in')),'private, no-store');
 const last=rules.at(-1);
 assert.equal(last?.source,'/:path*');
 assert.deepEqual(last?.has,[{type:'header',key:'rsc'}]);
 assert.equal(cacheControl(last),'private, no-store');
});
test('the CDN never keeps a page or picture for long, as deploys may not clear it',async()=>{
 const age=/export const revalidate = (\d+);/.exec(readFileSync('src/app/layout.tsx','utf8'));
 assert.ok(age&&Number(age[1])<=300);
 for(const {headers} of await config.headers!())for(const {value} of headers)assert.ok(Number(/s-maxage=(\d+)/.exec(value)?.[1]??0)<=3600,value);
});
