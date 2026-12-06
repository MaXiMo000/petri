const coarse = matchMedia('(pointer: coarse)');

// Shows a short result on the button itself, then puts its label back.
function flash(button, text) {
  button.dataset.label ??= button.textContent;
  button.textContent = text;
  clearTimeout(Number(button.dataset.timer));
  button.dataset.timer = String(setTimeout(() => { button.textContent = button.dataset.label; }, 2000));
}

// Copies text, and says so on the button.
export async function copyText(button, text, done = 'Copied') {
  try {
    await navigator.clipboard.writeText(text);
    flash(button, done);
  } catch {
    flash(button, 'Could not copy');
  }
}

// Phones get the system share sheet; elsewhere the link is copied.
export async function shareLink(button, url, title) {
  if (navigator.share && coarse.matches) {
    try {
      await navigator.share({ title, url });
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return; // closed the share sheet
    }
  }
  await copyText(button, url, 'Link copied');
}
