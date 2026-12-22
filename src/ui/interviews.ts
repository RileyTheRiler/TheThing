import type { CrewDossier } from '../sim/perception';
import type { CrewId, CrewStatement } from '../sim/types';
import { portrait } from './cast';
import { type FieldDesk, contact } from './field-data';
import { link, type Choice } from './sheet';
import { pad, type Entry } from './watch';

// Two different sources can connect names. Only a public check-in places
// them together. A claimed companion is just part of someone's story.
export type Connection =
  | { first: CrewId; second: CrewId; turn: number; line: string }
  | { first: CrewId; second: CrewId; turn: number; claim: CrewStatement };

export function checkIn(entry?: Entry): Connection | undefined {
  if (entry?.subjectId && entry.partnerId) {
    return { first: entry.subjectId, second: entry.partnerId, turn: entry.turn, line: entry.message };
  }
}

export function mentioned(claim: CrewStatement, id: CrewId): Connection | undefined {
  if (claim.speakerId !== id && claim.claimedCompanions.includes(id)) {
    return { first: claim.speakerId, second: id, turn: claim.turn, claim };
  }
}

function latest(desk: FieldDesk, id: CrewId) {
  const { view } = desk.read();
  let selected = checkIn(desk.overheard(id));
  for (const m of view.crew) {
    if (m.isPlayer) continue;
    for (const claim of m.statements) {
      if (selected && claim.turn <= selected.turn) continue;
      for (const other of claim.claimedCompanions) {
        if (m.id !== id && other !== id) continue;
        const partner = contact(view, other);
        if (!partner || partner.isPlayer) continue;
        const item = mentioned(claim, other);
        if (item) { selected = item; break; }
      }
    }
  }
  return selected;
}

function source(desk: FieldDesk, pair: Connection) {
  if ('line' in pair) return { tag: 'Overheard · T' + pad(pair.turn), message: pair.line };
  const { view } = desk.read();
  const a = contact(view, pair.first)!, b = contact(view, pair.second)!;
  return { tag: 'Statement · T' + pad(pair.turn),
    message: a.name + ' named ' + b.name + ' in an account of T' + pad(pair.claim.aboutTurn) + '.' };
}

function account(member: CrewDossier, claim?: CrewStatement) {
  const card = document.createElement('div'), face = document.createElement('span');
  face.className = 'photo';
  face.setAttribute('aria-hidden', 'true');
  portrait(face, member.id);
  const title = document.createElement('b');
  title.textContent = member.name;
  const stamp = document.createElement('small');
  stamp.textContent = claim ? 'About T' + pad(claim.aboutTurn) + ' · Told T' + pad(claim.turn) : 'No account on file';
  card.append(face, title, stamp);
  if (claim) {
    const quote = document.createElement('p');
    quote.textContent = claim.text;
    card.append(quote);
  }
  return card;
}

export function interviews(desk: FieldDesk) {
  // Preserve the player's chosen reference for this synchronous answer
  // only. A refusal, an encounter or a new watch never inherits a command.
  let question: { id: CrewId; pair: Connection } | undefined;
  function asking(choice: Choice | undefined, id: CrewId, pair?: Connection) {
    if (!choice || !pair) return choice;
    return { ...choice, run() {
      question = { id, pair };
      try { choice.run(); } finally { question = undefined; }
    } };
  }

  function show(pair: Connection, back: () => void) {
    const { view, available } = desk.read();
    const a = contact(view, pair.first), b = contact(view, pair.second);
    if (!a || !b || a.isPlayer || b.isPlayer || view.ended) return;
    // Keep the original reference in the heading, even when either
    // witness gives a later account or names someone else.
    const one = a.statements.at(-1), two = b.statements.at(-1);
    const cards = document.createElement('div');
    cards.className = 'pair-notes';
    cards.append(account(a, one), account(b, two));
    const different = one && two && one.aboutTurn !== two.aboutTurn;
    const updated = 'claim' in pair && one && one.turn > pair.turn;
    const about = 'claim' in pair ? pair.claim.aboutTurn : pair.turn;
    function ask(m: CrewDossier) {
      const offer = available.find(o => o.action.type === 'INTERROGATE' && o.action.targetId === m.id);
      if (!offer) return link('file-' + m.id, m.name + '’s file', () => desk.profile(m.id, () => show(pair, back)));
      const choice = desk.order('ask-' + m.id, 'Ask ' + m.name, offer, 'Where were you?');
      return asking(choice, m.id, pair);
    }
    desk.show({
      kind: 'pair', title: a.name + ' & ' + b.name, ...source(desk, pair), extra: cards, back,
      choices: [
        ask(a), ask(b),
        link('compare', 'All accounts', desk.leave(() => desk.compare(about)), 'About T' + pad(about)),
        link('record', 'Timeline', desk.leave(() => desk.review(pair.turn)), 'T' + pad(pair.turn)),
      ],
      tip: [updated && 'Showing the latest accounts.', different && 'These accounts describe different times.',
        'Asking takes a turn. Reading is free.'].filter(Boolean).join(' '),
    });
  }

  function context(id: CrewId, back: () => void, picked?: Connection) {
    const pair = picked ?? (question?.id === id ? question.pair : latest(desk, id));
    if (!pair) return;
    const other = contact(desk.read().view, pair.first === id ? pair.second : pair.first);
    if (!other || other.isPlayer) return;
    const { tag, message } = source(desk, pair);
    const compare = link('pair', 'Compare with ' + other.name, () => show(pair, back), tag);
    return { pair, tag, message, choice: { ...compare, face: other.id } };
  }
  return { asking, context, show };
}
