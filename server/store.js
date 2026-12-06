import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

/** JSON files in the data folder. Writes go to a temporary file first, so a crash never leaves half a file. */
export function createStore(dir) {
  mkdirSync(dir, { recursive: true });
  return {
    read(name) {
      try {
        return JSON.parse(readFileSync(join(dir, name), 'utf8'));
      } catch (err) {
        if (err.code !== 'ENOENT') console.error(`Could not read ${name}; starting without it.`, err.message);
        return null;
      }
    },
    write(name, value) {
      const file = join(dir, name), tmp = `${file}.tmp`;
      writeFileSync(tmp, JSON.stringify(value));
      renameSync(tmp, file);
    },
  };
}
