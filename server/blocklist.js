// Names are compared after lowercasing, reading digits used as letters ("sh1t"), and dropping
// everything else, so spacing and number swaps do not get around the lists.
const DIGITS = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't' };

// Never allowed anywhere in a name.
const ANYWHERE = [
  'fuck', 'shit', 'cunt', 'bitch', 'whore', 'slut', 'nigg', 'faggot', 'retard', 'nazi', 'hitler',
  'pussy', 'penis', 'vagina', 'porn', 'twat', 'wank', 'kike', 'tranny', 'asshole', 'jizz', 'kkk',
];
// Short words that are only blocked as the whole name, because they hide inside harmless ones ("grape", "peacock").
const WHOLE = new Set(['anal', 'cum', 'spic', 'rape', 'rapist', 'cock', 'dick', 'tits', 'boob', 'boobs', 'dyke', 'fag', 'chink', 'sex', 'nude', 'ass', 'butt']);

export function isBlocked(text) {
  const letters = String(text).toLowerCase().replace(/[013457]/g, (d) => DIGITS[d]).replace(/[^a-z]/g, '');
  return WHOLE.has(letters) || ANYWHERE.some((word) => letters.includes(word));
}
