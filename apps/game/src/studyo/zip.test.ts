import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { zipStore } from './zip';

test('zip: bağımsız bir okuyucu dosyaları aynen bulur', () => {
  const dir = mkdtempSync(join(tmpdir(), 'zip-'));
  try {
    const file = join(dir, 'a.zip');
    const big = new Uint8Array(70_000).map((_, i) => (i * 7) & 255);
    writeFileSync(
      file,
      zipStore([
        { name: 'pack.json', data: new TextEncoder().encode('{"ad":"PEHLİVAN"}') },
        { name: 'h-1.webp', data: big },
        { name: 'bos.txt', data: new Uint8Array(0) },
      ]),
    );
    const out = execFileSync(
      'python3',
      [
        '-c',
        'import sys,zipfile,hashlib;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print([(n,len(z.read(n)),hashlib.sha256(z.read(n)).hexdigest()) for n in z.namelist()])',
        file,
      ],
      { encoding: 'utf8' },
    );
    expect(out).toContain("('pack.json', 18,");
    expect(out).toContain("('h-1.webp', 70000,");
    expect(out).toContain("('bos.txt', 0,");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
