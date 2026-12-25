import test from 'node:test';
import assert from 'node:assert/strict';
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
