import type { CrewId } from '../sim/types';
import { locationRecord } from './dossier';
import { checkStory, said } from './account';
import { type FieldDesk, chapter, contact, persons, seenCrew } from './field-data';
import { hunch } from './hunches';
import { byId, link, story, type Choice } from './sheet';
import { pad } from './watch';
import { pocketFile } from './pocket-file';
import { checkIn, interviews, type Connection } from './interviews';
import { sightings } from './sightings';
import { encounter, incoming, reportText, urgentReport } from './encounter';
import type { SampleChange } from './sample';

export function conversations(desk: FieldDesk) {
  const { read, show, leave, order } = desk;
  const interview = interviews(desk);
  const leads = sightings(desk, talk, () => crew(true));
  function profile(id: CrewId, back?: () => void) {
    pocketFile(desk, id, {
      talk: () => talk(id), sighting: () => leads.visit(id, () => profile(id, back)),
      story: (claim, restore) => checkStory(desk, claim, restore, named),
    }, back);
  }
  const file = (id: CrewId, back?: () => void) => link('file', 'Open file', () => profile(id, back));
  const records = (turn: number) => link('record', 'Timeline', leave(() => desk.review(turn)), 'T' + pad(turn));
  function crew(all = false, group?: CrewId[]) {
    const data = read();
    const nearby = persons(data);
    const distant = !all && !nearby.length;
    const list = group ? seenCrew(data.view).filter(m => group.includes(m.id))
      : all ? data.view.crew.filter(m => !m.isPlayer) : distant ? seenCrew(data.view) : nearby;
    const back = group ? () => crew(false, group) : undefined;
    const pass = group && desk.passGroup(group);
    const onward = data.walk && pass && link('pass', 'Walk past them', leave(pass), 'Keep heading to ' + data.walk.name);
    show({
      kind: 'people', title: group ? 'New in sight' : all ? 'Crew files' : distant ? 'In sight' : 'Who’s here?',
      sub: pass ? 'Choose someone or keep walking. New faces and reports still stop you.'
        : group ? 'Check a sighting or talk to someone in reach.' : all ? 'Choose a file'
          : distant ? 'Check a position before moving closer.' : 'Choose someone to talk to',
      choices: [...list.map(m => {
        const label = !m.alive ? 'Dead' : m.exposed ? 'Exposed' : m.restrained ? 'Restrained'
          : m.inReach ? 'In reach' : m.inSight ? 'In sight' : m.role;
        return { ...link(m.id, m.name, all ? () => profile(m.id, () => crew(true)) : () => talk(m.id, false, false, back), label), face: m.id };
      }), onward],
    });
  }

  // A name in a statement is a lead. Its own public sighting or file
  // is the only destination, even when the speaker gives a room.
  function named(id: CrewId, back: () => void, from?: Connection) {
    const data = read();
    const m = contact(data.view, id);
    if (!m || m.isPlayer) return;
    const key = 'contact-' + id;
    if (persons(data).includes(m)) return {
      ...link(key, 'Talk to ' + m.name, () => talk(id, false, false, back, from)), face: m.id,
    };
    if (m.alive && locationRecord(data.view, m)) return link(key, 'Find ' + m.name, () => leads.visit(id, back));
    return link(key, m.name + '’s file', () => profile(id, back), m.alive ? 'No sighting' : 'Death reported');
  }

  function talk(id: CrewId, reply = false, extra = false, back?: () => void, from?: Connection) {
    const data = read();
    const { view, available, recent } = data;
    const m = contact(view, id);
    if (!m || m.isPlayer) return;
    const near = persons(data).includes(m);
    if (!near && !reply && !extra) return leads.visit(id, back);
    if (near) desk.choose(id);
    const restore = (): void => talk(id, reply, extra, back, context?.pair);
    const context = interview.context(id, restore, from);
    const command = (type: string) => available.find(({ action: a }) => a.type === type && 'targetId' in a && a.targetId === id);
    const told = reply && recent.find(e => e.type === 'INTERROGATE' && e.subjectId === id);
    const tell = reply && recent.find(e => e.type === 'TELL' && e.subjectId === id);
    const line = reply && (told || tell || recent.find(e => e.type === 'OBSERVE' && e.subjectId === id && !e.partnerId));
    // Keep a witnessed tell distinct from the speaker's own words.
    // These are receiver lines about this person, never a diagnosis.
    const aside = tell && told ? story() : undefined;
    if (aside && tell) aside.row('You notice', reportText(tell));
    const statement = line && said(data, line);
    const conflict = reply && recent.find(e => e.type === 'CONTRADICTION');
    const seen = reply && (recent.find(e => e.partnerId && (e.subjectId === id || e.partnerId === id))
      ?? recent.find(e => e.partnerId));
    const details = [m.role, m.restrained && 'Restrained', !near && (m.inSight ? 'Out of reach' : 'Out of sight')];
    const primer = chapter(data) === 0 && data.questioned && view.player.room === 'lab'
      && !view.crew.some(c => c.bloodTest) && !view.bloodTest.targetId;
    const refused = !!line && line.type === 'INTERROGATE' && !statement;
    const suggestAsk = !refused && (!!context || data.observed && (!data.questioned || reply));
    const observe = order('observe', 'Observe', command('OBSERVE'), undefined, suggestAsk ? undefined : 'primary');
    const question = interview.asking(order('ask', 'Ask', command('INTERROGATE'), '“Where were you?”',
      suggestAsk ? 'primary' : undefined), id, context?.pair);
    const sample = command('BLOOD_TEST_START');
    const challenge = command('ACCUSE');
    const attack = command('ATTACK');
    const untie = command('RELEASE');
    const actions = [
      sample && link('test', 'Test a sample', () => test(id)),
      challenge && link('accuse', 'Accuse', () => confirm('accuse')),
      attack && link('attack', 'Attack', () => confirm('attack'), undefined, 'risk'),
      untie && link('untie', 'Untie', () => confirm('untie')),
    ];
    function confirm(kind: 'attack' | 'accuse' | 'untie') {
      const o = kind === 'attack' ? attack : kind === 'accuse' ? challenge : untie;
      if (!o) return;
      const message = kind === 'attack'
        ? 'They can hit back. Attacking a human raises paranoia.'
        : kind === 'accuse' ? 'Your crew weighs the accusation. Check your evidence before asking them to act.'
          : 'This releases the restraint.';
      show({ kind: 'confirm', title: o.label + '?', face: id, message, back: () => talk(id, false, true),
        choices: [order('confirm', o.label, o, undefined, 'risk'), file(id)] });
    }
    // A checked reply can go straight to preparation. Reading the
    // instructions costs nothing. Drawing still takes an explicit order.
    const prepare = sample ? (back: () => void) => link('test', 'Test ' + m.name, () => test(id, back), 'Prepare wire') : undefined;
    const lead = statement && link('compare', 'Check this story',
      () => checkStory(desk, statement, restore, named, prepare), 'Compare with what you saw', 'primary');
    const askMore = near && actions.some(Boolean) && link('more', 'More actions', () => talk(id, false, true, back, context?.pair));
    const others = reply ? recent.filter(e => e !== line) : [];
    const direct = data.injuries.some(hit => hit.isPlayer) && incoming(others, view)[0];
    const other = direct || urgentReport(others);
    const partner = seen && !conflict && !other &&
      (seen.subjectId === id ? seen.partnerId : seen.partnerId === id ? seen.subjectId : undefined);
    const follow = partner && seen ? named(partner, restore, checkIn(seen)) : undefined;
    const pair = !other && !follow && !m.exposed && context?.choice;
    const message = line ? reportText(line).replace(m.name + ': ', '')
      : reply ? 'You notice nothing new.' : '';
    const followup = other && other.type === 'DEATH' ? other.message : conflict ? conflict.message
      : other ? reportText(other) : seen ? seen.message : '';
    const info = m.exposed ? 'Exposed. You can still be hit.' : !m.alive ? 'Death reported.' : !near ? 'Move closer to talk.'
      : extra ? 'These orders take time. Reading a file is free.'
        : !data.observed && !data.questioned ? 'Ask now or watch for a tell.'
          : !data.questioned && !reply ? 'Ask what they remember. Then check their account.' : '';
    const code = m.bloodTest;
    const checks = code ? (code.verdict === 'THING' ? 'Positive' : 'Negative') + ' at T' + pad(code.turn) : '';
    const claim = m.statements.at(-1);
    const memory = !reply && !extra && !context && near && !m.exposed && claim;
    const call = tell && !other && !m.exposed && hunch(desk, id, restore);
    const detailsLink = file(id, restore);
    const prior = claim && link('prior', 'Last account',
      () => checkStory(desk, claim, () => talk(id, false, true), named), 'T' + pad(claim.turn));
    const testNow = !extra && primer && !!sample && !statement && reply && !conflict;
    let tip: string | undefined;
    if (testNow) tip = 'A blood test can expose an imitation. Stay nearby until the wire is ready.';
    else if (message && info) tip = info;
    else if (!extra && near && !m.exposed && !call) {
      if (!data.questioned) tip = reply ? 'Ask, then check their story.' : 'The crew moves when you act.';
      else if (!reply && seenCrew(view).length === 1) tip = 'No one else in sight.';
    }
    const title = memory ? 'Last answer · T' + pad(memory.turn) : extra ? 'Options' :
      statement ? 'Statement' : refused ? 'Question' :
      seen && !other ? 'Within earshot' : reply ? 'Observation' : !m.exposed && context?.tag || 'Contact';
    show({
      kind: extra ? 'more' : 'talk', tag: title,
      title: m.name, face: id, sub: [...details, checks].filter(Boolean).join(' · '),
      message: [message, followup].filter(Boolean).join('\n\n') ||
        (memory && memory.text) || (!extra && !m.exposed && context?.message) || info,
      extra: aside?.details, tip,
      back: extra ? () => talk(id, false, false, back, context?.pair) : back, alert: !!conflict || !!other && other.type !== 'REPAIR' || m.exposed,
      choices: extra ? [...actions, prior, detailsLink] : lead ? [
        lead, pair, near && link('again', 'Keep talking', () => talk(id, false, false, undefined, context?.pair)), detailsLink,
        follow ?? (call || reply && recent.length > 1 && records(view.turn)),
      ] : testNow ? [
        link('test', 'Test a sample', () => test(id), undefined, suggestAsk ? undefined : 'primary'),
        question, askMore, follow ?? records(view.turn), pair,
      ] : [
        // Keep both turn-taking choices in place while the emphasis moves.
        observe, question,
        m.exposed && near && link('danger', 'Face the threat', () => fight(id), undefined, 'risk'),
        askMore, refused && prior, follow ?? detailsLink, pair, call || !follow && reply && recent.length > 1 && records(view.turn),
      ],
    });
  }

  function test(id: CrewId, back = () => talk(id, false, true)) {
    const { available, view } = read();
    const draw = available.find(o => o.action.type === 'BLOOD_TEST_START' && o.action.targetId === id);
    if (!draw) return;
    show({ kind: 'draw', tag: 'Hot wire test', title: draw.label, face: id,
      message: 'Draw a sample, then heat the copper wire. Stay nearby until the wire is ready.',
      choices: [order('draw', 'Draw sample', draw, undefined, 'primary'), file(id, () => test(id, back))],
      tip: seenCrew(view).every(m => m.id === id)
        ? 'No one else in sight. A positive test can put you in a fight.'
        : 'Each step advances the watch.', back });
  }

  function wire(result?: SampleChange, report?: string, news?: Choice) {
    const data = read();
    const { view, available } = data;
    const id = result?.subject ?? view.bloodTest.targetId;
    const m = contact(view, id);
    if (!m || !id) return;
    const ready = view.bloodTest.phase === 'READY';
    const apply = available.find(o => o.action.type === 'BLOOD_TEST_APPLY');
    const heat = available.find(o => o.action.type === 'BLOOD_TEST_HEAT');
    const bench = document.createElement('div');
    bench.className = 'bench';
    const strip = byId('sample');
    bench.dataset.phase = strip.dataset.phase;
    const tube = strip.querySelector('.wire-assembly')!.cloneNode(true);
    const dial = byId('wire').cloneNode() as HTMLMeterElement;
    dial.removeAttribute('id');
    dial.setAttribute('aria-label', 'Wire temperature');
    bench.append(tube, dial);
    const stopped = !apply && !heat;
    const clear = result?.verdict === 'HUMAN';
    const restore = () => wire(result, report, news);
    const revisit = clear && desk.hunches().some(c => c.id === id) && hunch(desk, id, restore);
    const nearby = persons(data).filter(person => person !== m);
    const someone = nearby[0];
    const tone = news ? undefined : 'primary';
    const next = someone ? link('continue', nearby.length === 1 ? 'Talk to ' + someone.name : 'Who else is here?',
      () => nearby.length === 1 ? talk(someone.id) : crew(), 'In reach', tone)
      : link('continue', 'Check sightings', leads.list, 'Find someone else', tone);
    const message = clear ? 'No reaction. Human for now.'
      : stopped ? 'The test has stopped. Check the report for details.'
        : ready ? 'The wire is hot. Apply it to ' + m.name + '’s sample.'
          : 'Keep heating the wire. Stay close to ' + m.name + '.';
    show({ kind: 'wire', tag: 'Hot wire test', title: m.name,
      sub: stopped ? clear ? 'Negative · T' + pad(view.turn) : 'Test stopped' : (ready ? 'Ready · ' : '') + byId('heat').textContent,
      face: id, message: [message, report].filter(Boolean).join('\n\n'), extra: stopped ? undefined : bench,
      alert: !!report && data.recent.some(e => e.category === 'Alerts'), choices: [
        order('heat', 'Heat wire', heat, 'Tap once or hold', 'primary'),
        order('apply', 'Apply wire', apply, undefined, 'primary'),
        news, stopped && next, (stopped || !!report) && records(view.turn), file(id, restore), revisit,
      ], tip: heat ? 'Lift to stop heating. Each pulse advances the watch.' :
        ready ? 'Apply when you choose. The crew moves when you do.' : '' });
  }

  function fight(id?: CrewId, live = false) {
    encounter(desk, talk, id, live);
  }

  return { crew, talk, wire, fight, profile, find: leads.list, pair: interview.show };
}
