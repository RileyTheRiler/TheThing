import type { EndgameReport } from '../sim/gameloop';
import { buildEvidenceReceipt, type CrewDossier, type PlayerView } from '../sim/perception';
import type { CrewId, CrewStatement } from '../sim/types';
import { locationRecord, receiptDetail } from './dossier';
import { contact, type FieldDesk } from './field-data';
import { link, story } from './sheet';
import { pad, sectorName, type Hunch } from './watch';

// Copy just the public words on the card. A later sighting or changed
// testimony cannot rewrite what was on screen at the time of a decision.
function clue(view: PlayerView, m: CrewDossier, account?: CrewStatement) {
  if (account && m.statements.includes(account)) return {
    turn: account.turn, label: 'About T' + pad(account.aboutTurn) + ' · Told T' + pad(account.turn), text: account.text,
  };
  const last = buildEvidenceReceipt(m).sort((a, b) => b.turn - a.turn)[0];
  const death = view.deathReports.find(d => d.victimId === m.id);
  if (death && (!last || death.turn >= last.turn)) {
    return { turn: death.turn, label: 'Report · T' + pad(death.turn), text: death.message };
  }
  if (last) {
    const { label, conflict } = receiptDetail(m, last);
    return { turn: last.turn, label: label.replaceAll('_', ' ') + ' · T' + pad(last.turn), text: conflict?.message ?? last.text };
  }
  const fix = locationRecord(view, m);
  if (fix) return { turn: fix.turn, label: fix.label, text: m.name + ' · ' + sectorName(fix.pos) };
}

function changed(a: Hunch['clue'], b: Hunch['clue']) {
  return a?.text !== b?.text || a?.turn !== b?.turn;
}

const stamp = (call: Hunch) => 'T' + pad(call.turn) + (call.trust ? ' · Trusted' : ' · Suspected');
const privateCopy = 'Private to this watch. Loading a tape or starting over clears your hunches.';

// A single watch can have more than one reading of the same person.
// Changing a choice before time has moved corrects that entry in place.
function consider(desk: FieldDesk, id: CrewId, back: () => void, account?: CrewStatement) {
  const { view } = desk.read();
  const member = contact(view, id);
  if (!member || member.isPlayer || view.ended) return;
  const calls = desk.hunches();
  const last = calls.filter(c => c.id === id).at(-1);
  const current = clue(view, member, account);
  const latest = clue(view, member);
  const { details, row } = story();
  const name = member.name;
  if (last) row(stamp(last) + ' ' + name, last.clue?.text ?? 'No clue on file then.');
  if (current && changed(current, last?.clue)) {
    const repeated = current.text === last?.clue?.text && current.turn > last.clue.turn;
    row(current.label, repeated ? 'Same detail recorded again.' : current.text);
  }
  if (latest && latest.turn > (current?.turn ?? -1) && changed(latest, last?.clue)) row(latest.label, latest.text);
  function record(trust?: boolean) {
    if (desk.read().view !== view || desk.hunches() !== calls) return;
    if (last && (trust === undefined || last.turn === view.turn)) calls.splice(calls.indexOf(last), 1);
    if (trust !== undefined) calls.push({ id, trust, turn: view.turn, clue: current });
    back();
  }
  desk.show({
    kind: 'hunch', tag: 'Your hunch · T' + pad(view.turn), title: name, face: id,
    sub: last ? 'Change your mind?' : 'Would you trust ' + name + '?',
    extra: details, tip: privateCopy, back,
    choices: [
      (!last || !last.trust) && link('trust', 'Trust ' + name, () => record(true)),
      (!last || last.trust) && link('suspect', 'Suspect ' + name, () => record(false)),
      last && link('follow-up', 'Follow up', () => desk.profile(id, () => consider(desk, id, back, account)), 'Crew file'),
      last && link('undo-hunch', 'Undo hunch', () => record(), 'T' + pad(last.turn)),
    ],
  });
}

export function hunch(desk: FieldDesk, id: CrewId, back: () => void, account?: CrewStatement) {
  if (desk.read().view.ended) return;
  const last = desk.hunches().filter(c => c.id === id).at(-1);
  return link('hunch', last ? 'Revisit hunch' : 'My hunch', () => consider(desk, id, back, account),
    last ? 'T' + pad(last.turn) : 'Private');
}

// Called only with the sealed report. Compare the date of the decision
// with confirmed conversion time, never just the final identity.
export function reviewHunches(report: EndgameReport | null, calls: readonly Hunch[]) {
  if (!report) return [];
  return calls.flatMap(call => {
    const fate = report.crew.find(m => m.id === call.id);
    if (!fate) return [];
    const at = fate.infectedOnTurn;
    const when = 'T' + pad(call.turn);
    const finding = !fate.wasThing ? 'Human through the end of the watch.'
      : at === null ? 'A Thing at the end. Change time unknown.'
        : !at ? 'A Thing from the start.'
          : at > call.turn ? 'Human at ' + when + '. Became a Thing at T' + pad(at) + '.'
            : 'Already a Thing at ' + when + '. Changed at T' + pad(at) + '.';
    return [{ call, finding, change: fate.wasThing ? at : null }];
  });
}

function debrief(desk: FieldDesk, id: CrewId, back: () => void) {
  const { view } = desk.read();
  if (view.ended !== true) return;
  const name = contact(view, id)?.name;
  const list = desk.reviewHunches().filter(r => r.call.id === id);
  function page(i: number) {
    const result = list[i];
    if (!name || !result || desk.read().view !== view) return;
    const { call, finding, change } = result;
    const { details, row } = story();
    if (call.clue) row(call.clue.label, call.clue.text);
    row('Incident record', finding);
    desk.show({
      kind: 'hunch-review', tag: 'Decision ' + (i + 1) + ' of ' + list.length,
      title: name, face: id, sub: stamp(call), extra: details, back,
      choices: [
        i > 0 && link('earlier', 'Earlier hunch', () => page(i - 1)),
        i + 1 < list.length && link('later', 'Later hunch', () => page(i + 1)),
        link('tape', 'Review T' + pad(call.turn), desk.leave(() => desk.replayAt(call.turn))),
        change !== null && change > 0 && change !== call.turn &&
          link('change', 'Change · T' + pad(change), desk.leave(() => desk.replayAt(change))),
      ],
    });
  }
  page(0);
}

export function hunchList(desk: FieldDesk, back: () => void) {
  const calls = desk.hunches();
  if (!calls.length) return;
  function show() {
    if (!calls.length) return back();
    const { view } = desk.read();
    const latest = new Map(calls.map(c => [c.id, c]));
    desk.show({
      kind: 'hunches', tag: view.ended ? 'End of watch' : 'Casebook', title: 'My hunches', back,
      sub: view.ended ? 'Compare your calls with the incident record.' : 'Choose someone to follow up.',
      tip: view.ended ? undefined : privateCopy,
      choices: Array.from(latest.values()).sort((a, b) => b.turn - a.turn).map(call => {
        const member = contact(view, call.id)!;
        const current = !view.ended && clue(view, member);
        const fresh = current && current.turn > call.turn && current.text !== call.clue?.text;
        const open = () => view.ended ? debrief(desk, call.id, show) : consider(desk, call.id, show);
        return { ...link('hunch-' + call.id, member.name, open, fresh ? 'New detail' : stamp(call)), face: call.id };
      }),
    });
  }
  return link('hunches', 'My hunches', show, desk.read().view.ended ? 'Check your calls' : 'Private');
}
