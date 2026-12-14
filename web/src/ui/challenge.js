import { plural, andList } from '../util.js';
import { binomial } from '../sim/names.js';
import { el, setText } from './dom.js';
import { familyRow } from './family-row.js';

const HOUR = 36e5;

function timeLeft(endsAt) {
  const hours = Math.max(0, endsAt - Date.now()) / HOUR;
  if (hours < 1) return 'Less than an hour left';
  return hours < 48 ? `${plural(Math.floor(hours), 'hour')} left` : `${Math.floor(hours / 24)} days left`;
}

const designers = (r) => andList([r.by, r.partner].filter(Boolean));

/**
 * The weekly challenge: a line in the side panel and a section at the top of the pool records.
 * show(challenge) fills both from the records board.
 */
export function createChallenge({ button, section, onProfile }) {
  const line = button.querySelector('.challenge-title'), leader = button.querySelector('.challenge-lead');
  const title = section.querySelector('.challenge-name'), rules = section.querySelector('.challenge-rules');
  const list = section.querySelector('.rec-list'), past = section.querySelector('.challenge-past');

  return {
    show(ch) {
      const [best] = ch.leaders;
      setText(line, ch.title);
      setText(leader, best ? `${best.by} leads with ${best.score}` : 'Nobody has entered yet');
      button.hidden = section.hidden = false;
      setText(title, `This week: ${ch.title.toLowerCase()}`);
      setText(rules, `${timeLeft(ch.endsAt)}. Families released this week enter automatically.`);
      list.replaceChildren(...(ch.leaders.length
        ? ch.leaders.map((r) => {
          const row = familyRow(r, () => onProfile(r.by));
          row.meta.textContent = `${r.score}, by ${designers(r)}${r.alive ? ', still alive' : ''}`;
          return row.li;
        })
        : [el('li', 'rec-empty', 'Nobody has entered yet. Release one and take the lead.')]));
      past.hidden = !ch.last;
      if (ch.last) past.replaceChildren('Last week, ', el('i', '', binomial(ch.last)), ` by ${designers(ch.last)} won ${ch.last.title.toLowerCase()}.`);
    },
  };
}
