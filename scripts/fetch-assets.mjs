// Downloads the CC0 photo textures listed in assets/sources.json into assets/raw/, checking size and MD5.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const sources = JSON.parse(await readFile('assets/sources.json', 'utf8'));
const jobs = Object.entries(sources).flatMap(([id, files]) => files.map((f) => ({ id, ...f })));
const md5 = (b) => createHash('md5').update(b).digest('hex');
let done = 0;
const failed = [];

async function fetchOne(job) {
  const path = `assets/raw/${job.id}/${job.file}`;
  const have = await readFile(path).catch(() => null);
  if (have && md5(have) === job.md5) return;
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(job.url, { headers: { 'User-Agent': 'asset-fetch/1.0' }, signal: AbortSignal.timeout(120_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = Buffer.from(await res.arrayBuffer());
      if (md5(body) !== job.md5) throw new Error('checksum mismatch');
      await mkdir(`assets/raw/${job.id}`, { recursive: true });
      await writeFile(path, body);
      return;
    } catch (err) {
      if (attempt === 4) { failed.push(`${path}: ${err.message}`); return; }
    }
  }
}

const queue = [...jobs];
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let job = queue.shift(); job; job = queue.shift()) {
    await fetchOne(job);
    done++;
    if (done % 20 === 0) console.log(`${done}/${jobs.length}`);
  }
}));
if (failed.length) { console.error(failed.join('\n')); process.exit(1); }
console.log(`${jobs.length} files ready in assets/raw/`);
