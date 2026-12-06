import { save, NAME_KEY } from '../storage.js';
import { isVisitorKey } from '../live/connection.js';
import { createSheet } from './sheet.js';
import { copyText } from './share.js';

/**
 * "Your designer key": the browser's visitor key, which owns its designer names. Copied to
 * another browser and pasted there, it brings the names, today's treats and your families
 * along. Using a pasted key reloads the page as that visitor.
 */
export function createKeySheet({ dialog, connection, mine }) {
  createSheet(dialog);
  const own = dialog.querySelector('.key-value'), copy = dialog.querySelector('.key-copy');
  const form = dialog.querySelector('.key-form'), input = form.elements.key, use = form.querySelector('button');
  const error = dialog.querySelector('.key-error');

  function fail(text) {
    error.textContent = text;
    error.hidden = !text;
    use.disabled = false;
    use.textContent = 'Use this key';
  }

  async function adopt(candidate) {
    use.disabled = true;
    use.textContent = 'Checking…';
    const me = await connection.call('/api/me', undefined, candidate);
    if (!me.ok) return fail(me.error);
    if (!me.data.handle) return fail('No designer name belongs to that key yet. Release a creature with it first.');
    const page = await connection.call(`/api/designers/${me.data.handle}`);
    // Added oldest first, so the newest families end up at the top of the list.
    if (page.ok) for (const f of [...page.data.families].reverse()) mine.add(f);
    save(NAME_KEY, me.data.handle);
    connection.adopt(candidate);
    location.reload();
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const candidate = input.value.trim().toLowerCase();
    if (!isVisitorKey(candidate)) fail('A designer key is 64 letters and digits. Check that all of it was copied.');
    else if (candidate === connection.key) fail('That is already the key of this browser.');
    else adopt(candidate);
  });
  input.addEventListener('input', () => fail(''));
  copy.addEventListener('click', () => copyText(copy, connection.key));

  return {
    open() {
      own.value = connection.key;
      input.value = '';
      fail('');
      dialog.showModal();
    },
  };
}
