import type { CrewId } from '../sim/types';
import { checkStory, said } from './account';
import { type FieldDesk, chapter, contact, persons } from './field-data';
import { byId, link, type Choice } from './sheet';
import { pad } from './watch';
import { visibleThreat } from './pursuit';
import type { SampleChange } from './sample';

export function conversations(desk: FieldDesk) {
  const { read, show, leave, order, close } = desk;
  const file = (id: CrewId) => link('file', 'Open file', leave(() => desk.file(id)));
  const records = (turn: number) => link('record', 'Read full report', leave(() => desk.review(turn)));
  function crew(all = false) {
    const data = read();
    const nearby = persons(data);
    const list = all ? data.view.crew.filter(m => !m.isPlayer) : nearby;
    show({
      kind: 'people', title: all ? 'Crew files' : 'Who’s here?',
      sub: all ? 'Choose a file' : 'Choose someone to talk to',
      choices: list.map(m => {
        const label = !m.alive ? 'Dead' : m.exposed ? 'Exposed' : m.restrained ? 'Restrained'
          : m.inReach ? 'In reach' : m.inSight ? 'In sight' : m.role;
        return { ...link(m.id, m.name, all ? leave(() => desk.file(m.id)) : () => talk(m.id), label), face: m.id };
      }),
    });
  }

  function talk(id: CrewId, reply = false, extra = false) {
    const data = read();
    const { view, available, recent } = data;
    const m = contact(view, id);
    if (!m || m.isPlayer) return;
    const near = persons(data).includes(m);
    if (near) desk.choose(id);
    const command = (type: string) => available.find(({ action: a }) => a.type === type && 'targetId' in a && a.targetId === id);
    const line = reply && (recent.find(e => e.type === 'INTERROGATE' && e.subjectId === id)
      ?? recent.find(e => e.type === 'TELL' && e.subjectId === id)
      ?? recent.find(e => e.type === 'OBSERVE' && e.subjectId === id && !e.partnerId));
    const statement = line && said(data, line);
    const conflict = reply && recent.find(e => e.type === 'CONTRADICTION');
    const seen = reply && recent.find(e => e.partnerId);
    const details = [m.role, m.restrained && 'Restrained', !near && (m.inSight ? 'Out of reach' : 'Out of sight')];
    const primer = chapter(data) === 0 && data.questioned && view.player.room === 'lab'
      && !view.crew.some(c => c.bloodTest) && !view.bloodTest.targetId;
    const questionFirst = data.observed && (!data.questioned || !!reply);
    const observe = order('observe', 'Observe', command('OBSERVE'), 'Watch for a tell', !questionFirst ? 'primary' : undefined);
    const question = order('ask', 'Ask where they were', command('INTERROGATE'), undefined,
      questionFirst && !primer ? 'primary' : undefined);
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
    const lead = statement && link('compare', 'Check this story',
      () => checkStory(desk, statement, () => talk(id, true)), 'Compare with what you saw', 'primary');
    const askMore = near && actions.some(Boolean) && link('more', 'More actions', () => talk(id, false, true));
    const message = line ? line.message.replace(m.name + ': ', '') : reply ? 'No new reading.' : '';
    const followup = conflict ? conflict.message : seen ? seen.message : '';
    const info = m.exposed ? 'Exposed. You can still be hit.' : !m.alive ? 'Death reported.' : !near ? 'Move closer to talk.'
      : extra ? 'These orders take time. Reading a file is free.'
        : !data.observed && !data.questioned ? 'Watch for a tell, or ask about the last shift.'
          : !data.questioned && !reply ? 'Ask what they remember. Then check their account.' : '';
    const code = m.bloodTest;
    const checks = code ? (code.verdict === 'THING' ? 'Positive' : 'Negative') + ' at T' + pad(code.turn) : '';
    const claim = m.statements.at(-1);
    const prior = claim && link('prior', 'Last account',
      () => checkStory(desk, claim, () => talk(id, false, true)), 'T' + pad(claim.turn));
    const testNow = !extra && primer && !!sample && !statement && reply && !conflict;
    const title = extra ? 'Options' : statement ? 'Statement' : seen ? 'Within earshot' : reply ? 'Observation' : 'Contact';
    show({
      kind: extra ? 'more' : 'talk', tag: title,
      title: m.name, face: id, sub: [...details, checks].filter(Boolean).join(' · '),
      message: [message, followup].filter(Boolean).join('\n\n') || info,
      tip: testNow ? 'A blood test can expose an imitation. Stay nearby until the wire is ready.'
        : message && info ? info : !reply && !extra && near ? 'Reading is free. Asking or observing takes time.' : '',
      back: extra ? () => talk(id) : undefined, alert: !!conflict || m.exposed,
      choices: extra ? [...actions, prior, file(id)] : lead ? [
        lead, near && link('again', 'Keep talking', () => talk(id)), file(id),
        reply && recent.length > 1 && records(view.turn),
      ] : testNow ? [
        link('test', 'Test a sample', () => test(id), undefined, 'primary'),
        question, askMore, records(view.turn),
      ] : [
        questionFirst ? question : observe, questionFirst ? observe : question,
        m.exposed && near && link('danger', 'Face the threat', () => fight(id), undefined, 'risk'),
        askMore, file(id), reply && recent.length > 1 && records(view.turn),
      ],
    });
  }

  function test(id: CrewId) {
    const { available } = read();
    const draw = available.find(o => o.action.type === 'BLOOD_TEST_START' && o.action.targetId === id);
    if (!draw) return;
    show({ kind: 'draw', tag: 'Hot wire test', title: draw.label, face: id,
      message: 'Draw a sample, then heat the copper wire. Stay nearby until the wire is ready.',
      choices: [order('draw', 'Draw sample', draw, undefined, 'primary'), file(id)],
      tip: 'Each step advances the watch.', back: () => talk(id, false, true) });
  }

  function wire(result?: SampleChange) {
    const { view, available } = read();
    const id = result?.subject ?? view.bloodTest.targetId;
    const m = contact(view, id);
    if (!m || !id) return;
    const ready = view.bloodTest.phase === 'READY';
    const apply = available.find(o => o.action.type === 'BLOOD_TEST_APPLY');
    const heat = available.find(o => o.action.type === 'BLOOD_TEST_HEAT');
    const dial = byId('wire').cloneNode() as HTMLMeterElement;
    dial.removeAttribute('id');
    dial.setAttribute('aria-label', 'Wire temperature');
    const stopped = !apply && !heat;
    const clear = result?.verdict === 'HUMAN';
    const message = clear ? 'No reaction. The result only clears ' + m.name + ' at the time of this test.'
      : stopped ? 'The test has stopped. Check the report for details.'
        : ready ? 'The wire is hot. Apply it to ' + m.name + '’s sample.'
          : 'Keep heating the wire. Stay close to ' + m.name + '.';
    show({ kind: 'wire', tag: 'Hot wire test', title: m.name,
      sub: stopped ? clear ? 'Negative' : 'Test stopped' : (ready ? 'Ready · ' : '') + byId('heat').textContent,
      face: id, message, extra: stopped ? undefined : dial, choices: [
        order('heat', 'Heat wire', heat, undefined, 'primary'),
        order('apply', 'Apply wire', apply, undefined, 'primary'),
        stopped && records(view.turn), file(id),
      ], tip: stopped ? '' : 'Each action advances the watch. Reading is free.' });
  }

  function fight(id?: CrewId, result?: SampleChange) {
    const { view, recent, available } = read();
    const m = contact(view, id) ?? visibleThreat(view);
    const target = m?.inSight && m.exposed ? m : undefined;
    const hit = target && available.find(o => o.action.type === 'ATTACK' && o.action.targetId === target.id);
    const report = recent.find(e => e.type === 'ATTACK' || e.type === 'ASSIMILATION');
    const choices: (Choice | undefined | false)[] = [
      order('fight', 'Attack ' + target?.name, hit, 'They can hit back', 'risk'),
      link('move', 'Return to map', close, 'Choose your next move'),
      target?.inReach && link('speak', 'Talk', () => talk(target.id)),
      records(view.turn),
    ];
    const life = 'Your health · ' + view.player.hp + '/' + view.player.maxHp;
    const health = target && target.hp !== null ? target.name + ' · ' + target.hp + '/' + target.maxHp : '';
    const last = recent.find(e => e.type === 'BLOOD_TEST_RESULT');
    const title = result?.verdict === 'THING' ? 'Positive test' : target ? target.name + ' exposed' : 'Combat';
    show({ kind: 'fight', title, tag: 'Danger', alert: true, face: target?.id,
      sub: [life, health].filter(Boolean).join('     '),
      message: [last?.message, report?.message].filter(Boolean).join('\n') ||
        (hit ? 'You’re close enough to strike. You can also move away.' : 'Take stock before moving closer.'),
      choices });
  }

  return { crew, talk, wire, fight };
}
