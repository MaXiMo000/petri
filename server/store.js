import { readFileSync, mkdirSync } from 'node:fs';
import { open, rename } from 'node:fs/promises';
import { join } from 'node:path';

// Writes a file whole or not at all: to a temporary file first, flushed to disk, then renamed over the old one.
async function writeWhole(file, text) {
  const tmp = `${file}.tmp`, handle = await open(tmp, 'w');
  try {
    await handle.writeFile(text);
    await handle.sync();
  } finally {
    await handle.close();
  }
  await rename(tmp, file);
}

/** JSON files in the data folder, read at startup and saved in the background. */
export function createStore(dir) {
  mkdirSync(dir, { recursive: true });
  let queue = Promise.resolve();
  return {
    read(name) {
      try {
        return JSON.parse(readFileSync(join(dir, name), 'utf8'));
      } catch (err) {
        if (err.code !== 'ENOENT') console.error(`Could not read ${name}; starting without it.`, err.message);
        return null;
      }
    },
    // Saves { name: value } files together. Their contents are taken at the call; the writing
    // waits for any save still under way, so two never touch the same file at once.
    save(files) {
      const texts = Object.entries(files).map(([name, value]) => [join(dir, name), JSON.stringify(value)]);
      const done = queue.then(async () => {
        // Every write finishes, failed or not, before the next save may touch the same files.
        const failed = (await Promise.allSettled(texts.map(([file, text]) => writeWhole(file, text)))).find((r) => r.status === 'rejected');
        if (failed) throw failed.reason;
      });
      queue = done.catch(() => {}); // a failed save does not hold up the next one
      return done;
    },
  };
}
