import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import { readerActions, readerSource } from '../js/reader.js';
import {
  PROCEDURES_DOCUMENT, PLAN, FLOW_CHART, emergencyProcedures, otherProcedures,
  getProcedure, boatSections, shoreSections, searchProcedures, withContacts, contactInsertions, pdfPage,
  flowChartGuidance, formatProcedureSteps
} from '../js/procedures.js';

const root = new URL('../', import.meta.url);

test('both official PDFs are present, valid and byte-identical to their recorded hash', async () => {
  for (const doc of [PLAN, FLOW_CHART]) {
    const bytes = await readFile(new URL(doc.file, root));
    assert.equal(bytes.subarray(0, 5).toString(), '%PDF-', doc.file);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), doc.sha256, doc.file);
  }
});

test('the plan holds all 19 official procedures with faithful, non-empty steps', () => {
  assert.equal(PLAN.procedures.length, 19);
  const rowingBoat = getProcedure('4');
  assert.equal(rowingBoat.title, 'Rowing Boat Emergency');
  assert.deepEqual(rowingBoat.pageRefs, [4]);
  const boat = boatSections(rowingBoat);
  assert.ok(boat.length >= 1);
  // Verbatim from the source PDF — never reworded.
  assert.equal(boat[0].steps[0], 'Activate 406MHz EPIRB.');
  assert.ok(boat[0].steps.some(s => /Issue Mayday via VHF/.test(s)));
  assert.ok(shoreSections(rowingBoat).length >= 1);
});

test('rower actions come first: every emergency procedure exposes on-boat steps', () => {
  const emerg = emergencyProcedures();
  assert.ok(emerg.length >= 8);
  // Curated order puts the most urgent first.
  assert.equal(emerg[0].id, '4');
  for (const proc of emerg) {
    assert.equal(proc.group, 'emergency');
    assert.ok(proc.hasBoatActions, `${proc.title} should list on-boat actions`);
    assert.ok(boatSections(proc).some(s => s.steps.length), proc.title);
  }
  // Ordering is ascending by curated priority.
  const priorities = emerg.map(p => p.priority);
  assert.deepEqual(priorities, [...priorities].sort((a, b) => a - b));
});

test('medical substeps use local numbering without changing any source action', () => {
  const steps = boatSections(getProcedure('5'))[0].steps;
  const snapshot = JSON.stringify(steps);
  const formatted = formatProcedureSteps(steps);
  assert.equal(formatted.length, steps.length);
  assert.equal(formatted[1].text, 'If the injury is considered to be life threatening:');
  assert.deepEqual(formatted[1].substeps.map(step => step.number),
    ['2.1', '2.2', '2.3', '2.4', '2.5', '2.6', '2.7', '2.8', '2.9', '2.10']);
  assert.deepEqual(formatted[1].substeps.map(step => step.text),
    steps[1].split(/\s+5\.1\.2\.\d+\s+/).slice(1));
  assert.equal(formatted[0].text, steps[0]);
  assert.deepEqual(formatted[0].substeps, []);
  assert.equal(JSON.stringify(steps), snapshot);
});

test('three- and four-part labels follow the current parent, not the source parent', () => {
  const steps = boatSections(getProcedure('9'))[0].steps;
  assert.match(steps[3], /9\.1\.3\.1/);
  assert.deepEqual(formatProcedureSteps(steps)[3].substeps.map(step => step.number), ['4.1', '4.2']);
  const source = ['An ordinary step.', 'If needed: 5.2.1 First action. 5.2.2 Second action.'];
  assert.deepEqual(formatProcedureSteps(source)[1], {
    text: 'If needed:', substeps: [
      { number: '2.1', text: 'First action.' }, { number: '2.2', text: 'Second action.' }
    ]
  });
  const vessel = shoreSections(getProcedure('18'))[0].steps;
  assert.equal(formatProcedureSteps(vessel)[1].substeps[0].number, '2.1');
});

test('all embedded procedure lists are split without changing prose references or numerical values', () => {
  const snapshot = JSON.stringify(PLAN);
  for (const proc of PLAN.procedures) {
    for (const section of proc.sections) {
      formatProcedureSteps(section.steps).forEach((step, index) => {
        const source = section.steps[index];
        const labels = /(?:^|\s)\d+(?:\.\d+){2,3}\s+/g;
        const markers = [...source.matchAll(labels)];
        assert.equal(step.substeps.length, markers.length, proc.title);
        const displayed = [step.text, ...step.substeps.map(sub => sub.text)].join(' ');
        assert.equal(displayed.trim(), source.replace(labels, ' ').trim(), proc.title);
      });
    }
  }
  const prose = [
    'Follow Section 5.1.2.1 for further information.',
    'See Sections 5.1.2.1 and 5.1.2.2 for further information.',
    'Connect to 192.168.1.1 before 20:00.',
    'Activate 406MHz EPIRB.'
  ];
  assert.deepEqual(formatProcedureSteps(prose), prose.map(text => ({ text, substeps: [] })));
  assert.equal(JSON.stringify(PLAN), snapshot);
});

test('plain-language searches resolve to the right procedure via synonyms', () => {
  const cases = {
    'person overboard': '4', 'she\'s in the water': '4', 'mob': '4',
    'taking on water': '12', 'leak': '12',
    'no power': '11', 'batteries dead': '11',
    'radio dead': '9', 'cannot reach anyone': '9',
    'bleeding': '5'
  };
  for (const [query, id] of Object.entries(cases)) {
    const top = searchProcedures(query)[0];
    assert.ok(top, `no match for "${query}"`);
    assert.equal(top.id, id, `"${query}" → §${top.id}, expected §${id}`);
  }
});

test('an empty search returns everything, emergencies first by priority', () => {
  const all = searchProcedures('');
  assert.equal(all.length, 19);
  assert.equal(all[0].id, '4');
  assert.equal(all[0].group, 'emergency');
});

test('the flow chart carries verbatim contacts, ordered steps and valid procedure links', () => {
  assert.ok(FLOW_CHART.contacts.some(c => c.value === '+44 1329 244681'));
  assert.ok(FLOW_CHART.contacts.some(c => c.value === '+1 470-972-3338'));
  assert.equal(FLOW_CHART.emergency.steps[0], 'Activate 406 mHz EPIRB');
  assert.ok(FLOW_CHART.emergency.steps.length >= 8);
  for (const item of FLOW_CHART.nonEmergency)
    assert.ok(getProcedure(item.procId), `non-emergency "${item.problem}" links to missing §${item.procId}`);
});

test('otherProcedures holds the shore/reference sections and never overlaps emergencies', () => {
  const emerg = new Set(emergencyProcedures().map(p => p.id));
  for (const proc of otherProcedures()) assert.ok(!emerg.has(proc.id));
  assert.equal(emergencyProcedures().length + otherProcedures().length, 19);
});

test('flow guidance removes only the top-block contact numbers, retaining names and other numbers', () => {
  assert.equal(flowChartGuidance('Contact Duty Officer (DO) +1 470-972-3338.'),
    'Contact Duty Officer (DO).');
  assert.equal(flowChartGuidance('If unable to contact DO call NMOC +44 1329 244681'),
    'If unable to contact DO call NMOC');
  assert.equal(flowChartGuidance('DO-alt +1 470-972-3389. Other help +44 1234 567890. Call every 4 hours.'),
    'DO-alt. Other help +44 1234 567890. Call every 4 hours.');
});

test('rendered flow chart keeps contacts unique and labels links with the destination plan pages', async () => {
  const source = await readFile(new URL('js/views/procedures.js', root), 'utf8');
  const nodes = [];
  const h = (tag, attrs, children = []) => {
    const node = { tag, ...attrs, children };
    nodes.push(node);
    return node;
  };
  const render = runInNewContext(
    source.slice(source.indexOf('function pageLabel('), source.indexOf('/* ---------- entry ---------- */')) +
      '\nrenderFlowChart;',
    { h, FLOW_CHART, getProcedure, flowChartGuidance, formatProcedureSteps, contactInsertions, readerSource, go() {} }
  );
  const snapshot = JSON.stringify(FLOW_CHART);
  render({ append() {} });
  const text = node => typeof node === 'string' ? node :
    Array.isArray(node) ? node.map(text).join(' ') : text(node.children);
  const contacts = nodes.find(n => n.class === 'card proc-contacts');
  for (const contact of FLOW_CHART.contacts) {
    assert.ok(text(contacts).includes(contact.value));
    assert.ok(nodes.some(n => n.href === 'tel:' + contact.value.replace(/[^+\d]/g, '')));
  }
  const below = nodes.filter(n => n.class === 'card proc-boat' || n.class === 'card');
  for (const section of below) {
    for (const contact of FLOW_CHART.contacts) assert.ok(!text(section).includes(contact.value));
  }
  assert.ok(text(below).includes('Contact Duty Officer (DO).'));
  assert.ok(text(below).includes('If unable to contact DO call NMOC'));
  assert.equal(nodes.filter(n => n.href?.startsWith('tel:')).length, FLOW_CHART.contacts.length);
  for (const item of FLOW_CHART.nonEmergency) {
    const link = nodes.find(node => node.href === '#/procedures/' + item.procId);
    const refs = getProcedure(item.procId).pageRefs;
    const badge = link.children[0].children[0].children.find(node => node?.class === 'chip');
    assert.deepEqual([...text(badge).matchAll(/\d+/g)].map(match => Number(match[0])), refs,
      item.problem + ': badge must match the linked plan pages');
    assert.ok(text(link).includes(flowChartGuidance(item.guidance)), 'retain original chart wording');
  }
  assert.equal(JSON.stringify(FLOW_CHART), snapshot, 'source data must remain unchanged');
});

test('contact numbers are inlined where a step says to contact someone, without inventing or duplicating', () => {
  // NMOC number is appended right after the mention.
  assert.equal(
    withContacts('If contact with the Safety Officer has not been possible, contact NMOC.'),
    'If contact with the Safety Officer (call +1 470-972-3338; out-of-hours emergencies only +1 470-972-3389) has not been possible, contact NMOC (call +44 1329 244681).'
  );
  // Safety Officer / Duty Officer both resolve to the DO numbers.
  assert.ok(withContacts('Contact Safety Officer as soon as possible.').includes('+1 470-972-3338'));
  assert.ok(withContacts('contact DO by any means on board').includes('+1 470-972-3389'));
  // Never duplicated when the step already prints the number (verbatim flow chart line).
  const already = 'Contact Duty Officer (DO) +1 470-972-3338.';
  assert.equal(withContacts(already), already);
  // Steps with no contact are untouched.
  assert.equal(withContacts('Activate 406MHz EPIRB.'), 'Activate 406MHz EPIRB.');
});

test('contact insertions expose tap-to-dial numbers and never fire when the number is already printed', () => {
  const pts = contactInsertions('Contact Safety Officer as soon as possible.');
  assert.equal(pts.length, 1);
  assert.equal(pts[0].contact.numbers[0].tel, '+14709723338');
  assert.equal(pts[0].contact.numbers[1].tel, '+14709723389');
  // NMOC resolves to the UK number.
  assert.equal(contactInsertions('If unable, contact NMOC.')[0].contact.numbers[0].tel, '+441329244681');
  // Already-printed number → no insertion (no duplicate link).
  assert.deepEqual(contactInsertions('Contact Duty Officer (DO) +1 470-972-3338.'), []);
  // Plain step → nothing to inline.
  assert.deepEqual(contactInsertions('Activate 406MHz EPIRB.'), []);
});

test('procedures assets and both PDFs are precached for offline use', async () => {
  const sw = await readFile(new URL('service-worker.js', root), 'utf8');
  const entries = [...sw.matchAll(/'(\.\/[^']*)'/g)].map(m => m[1]);
  for (const expected of [
    './js/procedures.js', './js/data/procedures-data.js', './js/views/procedures.js',
    './' + PLAN.file, './' + FLOW_CHART.file])
    assert.ok(entries.includes(expected), expected);
  for (const file of entries) await access(new URL(file, root));
});

test('procedure and flow-chart readers share collapsed original-PDF controls while keeping actions first', async () => {
  const source = await readFile(new URL('js/views/procedures.js', root), 'utf8');
  for (const id of [...PLAN.procedures.map(proc => proc.id), 'flow']) {
    const nodes = [], content = [], spoken = [];
    let stopped = 0;
    const h = (tag, attrs = {}, children = []) => {
      const node = { tag, ...attrs, children: Array.isArray(children) ? children : [children] };
      nodes.push(node);
      return node;
    };
    const render = runInNewContext(source.slice(source.indexOf('function pageLabel'))
      .replace('export function renderProcedures', 'function renderProcedures') + '\nrenderProcedures;', {
      h, PLAN, FLOW_CHART, getProcedure, boatSections, shoreSections, pdfPage,
      withContacts, contactInsertions, flowChartGuidance, formatProcedureSteps, readerActions, readerSource,
      window: new EventTarget(), createVoiceSettings: () => ({ element: h('div', {}, 'Voice choices'), dispose() {} }),
      speak: text => spoken.push(text), stopSpeaking: () => stopped++, toast() {}, go() {}
    });
    render({ append(...items) { content.push(...items); } }, id);
    const details = nodes.find(node => node.class === 'card reader-details');
    assert.ok(details, id);
    assert.ok(!details.open, id + ': original PDF must start collapsed');
    const links = details.children.find(node => node?.class === 'reader-actions').children;
    const open = links.find(node => node.children[0] === 'Open original PDF');
    const save = links.find(node => node.children[0] === 'Save PDF');
    assert.equal(open.class, 'reader-control');
    assert.equal(save.class, 'reader-control');
    assert.equal(save.href, id === 'flow' ? FLOW_CHART.file : PLAN.file);
    if (id === 'flow') {
      assert.equal(open.href, FLOW_CHART.file);
      assert.ok(content.indexOf(details) > content.findIndex(node => node?.class === 'card proc-boat'));
      continue;
    }
    const proc = getProcedure(id);
    assert.equal(open.href, proc.pageRefs.length ? pdfPage(proc.pageRefs[0]) : PLAN.file);
    const actions = nodes.filter(node => node.class === 'article card proc-boat');
    for (const action of actions) assert.ok(content.indexOf(action) < content.indexOf(details));
    if (id === '5') {
      const parent = actions[0].children.find(node => node.class === 'proc-steps').children[1];
      const nested = parent.children.find(node => node?.class === 'proc-substeps');
      assert.equal(nested.tag, 'ol');
      assert.equal(nested.children.length, 10);
      assert.deepEqual(Array.from(nested.children, node => node.children[0].children[0]),
        ['2.1', '2.2', '2.3', '2.4', '2.5', '2.6', '2.7', '2.8', '2.9', '2.10']);
      assert.doesNotMatch(JSON.stringify(parent), /5\.1\.2\.\d/);
      assert.ok(JSON.stringify(nested.children[2]).includes('tel:+441329244681'));
      assert.ok(JSON.stringify(nested.children[3]).includes('tel:+14709723338'));
    }
    if (actions.length) {
      const read = nodes.find(node => node.children[0] === 'Read our actions');
      assert.equal(read.class, 'reader-control');
      assert.deepEqual(spoken, []);
      read.onclick();
      assert.deepEqual(spoken, [[proc.title, proc.intro,
        ...boatSections(proc).flatMap(section => formatProcedureSteps(section.steps).flatMap(step => [
          withContacts(step.text), ...step.substeps.map(sub => sub.number + '. ' + withContacts(sub.text))
        ]))].filter(Boolean).join('. ')]);
      if (id === '5') {
        assert.match(spoken[0], /2\.1\. Activate 406MHz EPIRB/);
        assert.match(spoken[0], /2\.10\. Treat the patient/);
        assert.doesNotMatch(spoken[0], /5\.1\.2\.\d/);
      }
      nodes.find(node => node.children[0] === 'Stop').onclick();
      assert.equal(stopped, 1);
    }
  }
});
