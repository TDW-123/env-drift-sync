import { performance } from 'node:perf_hooks';
import { compareSources } from '../dist/index.mjs';
const envA = Array.from({ length: 100 }, (_, i) => `VAR_${i}=value_${i}`).join('\n');
const envB = Array.from({ length: 100 }, (_, i) => `VAR_${i}=value_${i}`).join('\n');
const iterations = 1000;
const start = performance.now();
for (let i = 0; i < iterations; i += 1) compareSources([{ name: '.env', content: envA }, { name: '.env.prod', content: envB }]);
const elapsedMs = performance.now() - start;
console.log(JSON.stringify({ workload: '100 keys SHA-256 diff x 1000 runs', elapsedMs: Number(elapsedMs.toFixed(2)), diffsPerSec: Math.round((iterations / elapsedMs) * 1000) }, null, 2));
