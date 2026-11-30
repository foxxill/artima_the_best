import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = dirname(fileURLToPath(import.meta.url));
const foreignSchemas = /"(catalog|cart|orders)"\./;

function files(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

describe('search schema isolation', () => {
  it('runtime-код `search` не обращается к catalog/cart/orders', () => {
    const offenders = files(root)
      .filter((path) => path.endsWith('.ts') && !path.endsWith('.spec.ts'))
      .filter((path) => foreignSchemas.test(readFileSync(path, 'utf8')));

    expect(offenders).toEqual([]);
  });
});
