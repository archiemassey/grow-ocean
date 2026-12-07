import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { analyseLights, cycleLight, explainLightArrangement, LIGHT_COLOURS, LIGHT_LABELS, LIGHT_GRID_SIZE } from '../js/navigation-lights.js';
import { primaryTab, parentRoute } from '../js/navigation.js';
import { CONTENT } from '../js/data/content.js';
import { lightDiagramModel, airCushionDiagram, diagramLightPosition } from '../js/light-diagram.js';

const p = (colour, x, y) => ({ colour, x, y });
const stack = colours => colours.map((colour, y) => p(colour, 2, y));
const ids = lights => analyseLights(lights).map(match => match.id);

test('taps cycle red, green, white, flashing yellow, empty without changing other cells or history', () => {
  const original = [p('green', 0, 0)];
  let lights = original;
  for (const colour of ['red', 'green', 'white', 'yellow-flashing']) {
    lights = cycleLight(lights, 2, 3);
    assert.equal(lights.find(light => light.x === 2).colour, colour);
    assert.deepEqual(lights[0], original[0]);
  }
  assert.deepEqual(cycleLight(lights, 2, 3), original);
  assert.deepEqual(original, [p('green', 0, 0)]);
  assert.throws(() => cycleLight([], -1, 0), RangeError);
});

test('vertical colour order distinguishes the common special signals', () => {
  for (const [colours, expected] of [
    [['red', 'red'], 'not-command'],
    [['red', 'white', 'red'], 'restricted'],
    [['red', 'red', 'red'], 'draught'],
    [['green', 'white'], 'trawling'],
    [['red', 'white'], 'fishing'],
    [['white', 'red'], 'pilot'],
    [['red', 'green'], 'sailing']
  ]) assert.ok(ids(stack(colours)).includes(expected), expected);
  assert.ok(!ids(stack(['white', 'green'])).includes('trawling'));
  assert.ok(!ids(stack(['green', 'red'])).includes('sailing'));
  assert.ok(!ids([p('red', 0, 1), p('red', 3, 1)]).includes('not-command'));
});

test('special displays can include sidelights, and colour order is not discarded', () => {
  assert.ok(ids([...stack(['red', 'white', 'red']), p('green', 0, 5), p('red', 4, 5)]).includes('restricted'));
  assert.ok(!ids([...stack(['red', 'white', 'red']), p('red', 0, 5), p('green', 4, 5)]).includes('restricted'));
});

test('bow view has green on observer left and red on observer right, with white above for power', () => {
  const bow = [p('green', 0, 4), p('red', 5, 4)];
  assert.deepEqual(ids(bow), ['bow', 'towed-bow', 'power-incomplete-bow']);
  assert.ok(ids([...bow, p('white', 2, 0)]).includes('power-bow'));
  assert.deepEqual(ids([p('red', 0, 4), p('green', 5, 4)]), []);
  assert.ok(!ids([...bow, p('white', 2, 5)]).includes('power-bow'));
});

test('matches are independent of tap order, translation and gap size', () => {
  const canonical = stack(['red', 'white', 'red']);
  const shifted = [p('red', 4, 5), p('red', 4, 1), p('white', 4, 3)];
  assert.deepEqual(ids(shifted), ids(canonical));
});

test('the reported red-left/green-right sketch gets an explanation, never a false stern identification', () => {
  const lights = [p('red', 1, 3), p('green', 3, 3)];
  const before = structuredClone(lights);
  const { matches, notes } = explainLightArrangement(lights);
  assert.deepEqual(matches, []);
  assert.equal(notes.length, 1);
  assert.match(notes[0].title, /Red on your left, green on your right/);
  assert.match(notes[0].detail, /white sternlight/);
  assert.match(notes[0].detail, /Vessel orientation and movement are not established/);
  assert.deepEqual(lights, before, 'analysis must not silently swap the colours');
  assert.equal(explainLightArrangement([...lights, p('white', 2, 0)]).notes.length, 1);
});

test('basic bow and stern recognition works across the whole grid, not just example coordinates', () => {
  for (let y = 0; y < LIGHT_GRID_SIZE; y++) {
    for (let left = 0; left < LIGHT_GRID_SIZE; left++) {
      const single = analyseLights([p('white', left, y)]);
      assert.deepEqual(single.map(match => match.id), ['stern', 'anchor', 'small-power', 'distant-power', 'oars-or-small-sail', 'unidentified-white']);
      assert.equal(single[0].orientation.title, 'Stern towards you; bow points away');
      for (let right = left + 1; right < LIGHT_GRID_SIZE; right++) {
        const bow = [p('green', left, y), p('red', right, y)];
        assert.deepEqual(ids(bow), ['bow', 'towed-bow', 'power-incomplete-bow']);
        const reversed = explainLightArrangement([p('red', left, y), p('green', right, y)]);
        assert.equal(reversed.matches.length, 0);
        assert.equal(reversed.notes.length, 1);
        for (let whiteY = 0; whiteY < y; whiteY++) {
          for (let whiteX = 0; whiteX < LIGHT_GRID_SIZE; whiteX++) {
            assert.ok(ids([...bow, p('white', whiteX, whiteY)]).includes('power-bow'),
              `mast at ${whiteX},${whiteY}; sidelights at ${left}/${right},${y}`);
          }
        }
      }
    }
  }
});

test('separate sidelights and masthead lights do not have artificial column constraints', () => {
  assert.ok(ids([...stack(['red', 'white', 'red']), p('red', 2, 5)]).includes('restricted'));
  assert.ok(ids([p('white', 5, 0), p('green', 2, 1), p('white', 2, 2)]).includes('trawling'));
  assert.ok(ids([p('white', 5, 0), p('green', 2, 1), p('white', 2, 2),
    p('green', 0, 5), p('red', 4, 5)]).includes('trawling'));
  assert.ok(ids([p('white', 0, 0), p('white', 5, 1), p('red', 3, 5)]).includes('power-two-masts'));
  assert.ok(!ids([p('red', 0, 0), p('white', 1, 1), p('red', 2, 2)]).includes('restricted'),
    'the all-round signal itself must still be vertical');
  assert.deepEqual(explainLightArrangement([p('red', 0, 0), p('green', 1, 1)]).matches, []);
  assert.match(explainLightArrangement([p('red', 0, 0), p('green', 1, 1)]).notes[0].title, /different heights/);
});

test('orientation distinguishes a vessel facing a direction from actually travelling that way', () => {
  for (const [light, expected, caution] of [
    [p('red', 0, 0), /bow broadly to your left/, /not a measured course/],
    [p('green', 0, 0), /bow broadly to your right/, /not a measured course/],
    [p('white', 0, 0), /Stern towards you; bow points away/, /Actual movement and vessel size are not established/]
  ]) {
    const [match] = analyseLights([light]);
    assert.match(match.orientation.title, expected);
    assert.match(match.orientation.detail, caution);
  }
  const [bow] = analyseLights([p('green', 0, 3), p('red', 4, 3)]);
  assert.equal(bow.orientation.title, 'Bow towards your viewpoint');
  assert.match(bow.orientation.detail, /Movement towards or away from the observer is not established/);
  const pilot = analyseLights(stack(['white', 'red'])).find(match => match.id === 'pilot');
  const power = analyseLights(stack(['white', 'red'])).find(match => match.id === 'power-red');
  assert.equal(pilot.orientation.title, 'Orientation not established');
  assert.match(power.orientation.title, /bow broadly to your left/);
});

test('white over red preserves pilot and power ambiguity; white-only alternatives remain separate', () => {
  assert.ok(ids(stack(['white', 'red'])).includes('pilot'));
  assert.ok(ids(stack(['white', 'red'])).includes('power-red'));
  const single = analyseLights([p('white', 0, 0)]);
  assert.match(single.find(match => match.id === 'stern').detail, /sternlight/);
  assert.match(single.find(match => match.id === 'anchor').detail, /anchor/);
  assert.ok(single.every(match => match.orientation));
});

test('towing, masthead, aground and mine-clearance arrangements retain limitations', () => {
  const bow = [p('green', 0, 5), p('red', 4, 5)];
  const whites = stack(['white', 'white']);
  assert.ok(ids([...whites, ...bow]).includes('tow-2'));
  assert.ok(ids([...whites, ...bow]).includes('power-two-masts'));
  assert.ok(ids([...stack(['white', 'white', 'white']), ...bow]).includes('tow-3'));
  assert.ok(ids([p('red', 2, 0), p('red', 2, 1), p('white', 2, 4)]).includes('aground'));
  const mine = analyseLights([p('green', 2, 0), p('green', 0, 2), p('green', 4, 2)]);
  assert.equal(mine[0].id, 'mine-clearance');
  assert.match(mine[0].detail, /1,000 metres/);
  assert.deepEqual(ids(stack(['green', 'green', 'green'])), []);
});

test('dredging obstruction can be on either side and uses the factual rule description', () => {
  for (const [redX, greenX] of [[0, 4], [4, 0]]) {
    const matches = analyseLights([
      ...stack(['red', 'white', 'red']),
      p('red', redX, 1), p('red', redX, 2),
      p('green', greenX, 1), p('green', greenX, 2)
    ]);
    assert.equal(matches[0].id, 'dredging');
    assert.match(matches[0].detail, /red pair marks the obstructed side/);
    assert.equal(matches[0].rule, '27(d)');
  }
});

test('unknown, empty, extra and invalid lights are not silently identified as a known subset', () => {
  assert.deepEqual(analyseLights([]), []);
  assert.deepEqual(analyseLights([...stack(['red', 'white', 'red']), p('green', 5, 0)]), []);
  assert.throws(() => analyseLights([p('yellow', 0, 0)]), RangeError);
  assert.throws(() => analyseLights([p('red', 0, 0), p('white', 0, 0)]), RangeError);
  assert.throws(() => analyseLights([p('red', NaN, 0)]), RangeError);
});

test('flashing yellow is not a steady towing light and has separate factual interpretations', () => {
  const single = analyseLights([p('yellow-flashing', 0, 0)]);
  assert.deepEqual(single.map(match => match.id), ['air-cushion', 'other-flashing-yellow']);
  assert.ok(single.every(match => !match.id.startsWith('tow-')));
  const pair = analyseLights(stack(['yellow-flashing', 'yellow-flashing']));
  assert.equal(pair[0].id, 'purse-seiner');
  assert.match(pair[0].title, /if the lights alternate/);
  assert.match(pair[0].detail, /not whether the two lights alternate/);
  assert.deepEqual(ids([p('yellow-flashing', 0, 0), p('yellow-flashing', 2, 0)]), []);
  const bow = [p('green', 0, 4), p('red', 4, 4), p('white', 2, 1)];
  for (const yellow of [p('yellow-flashing', 5, 0), p('yellow-flashing', 2, 5)]) {
    const hovercraft = analyseLights([...bow, yellow]);
    assert.deepEqual(hovercraft.map(match => match.id), ['air-cushion']);
    assert.equal(hovercraft[0].orientation.title, 'Bow towards your viewpoint');
  }
  assert.deepEqual(ids([...bow, p('yellow-flashing', 5, 0), p('red', 1, 0)]), [],
    'yellow handling must still account for every other entered light');
  const [whiteAndYellow] = analyseLights([p('white', 0, 0), p('yellow-flashing', 3, 0)]);
  assert.equal(whiteAndYellow.orientation.title, 'Orientation not established');
  assert.equal(whiteAndYellow.diagram.aspect, 'unknown');
  const [whiteLight, yellowLight] = whiteAndYellow.diagram.lights;
  assert.ok(Math.hypot(whiteLight.x - yellowLight.x, whiteLight.y - yellowLight.y) >= 20,
    'separate drawn lights must not obscure each other');
});

test('bird-eye geometry preserves observer-side colours and points the bow in the stated direction', () => {
  const [bow] = analyseLights([p('green', 0, 3), p('red', 4, 3)]);
  const red = bow.diagram.lights.find(light => light.colour === 'red');
  const green = bow.diagram.lights.find(light => light.colour === 'green');
  assert.ok(diagramLightPosition(green, 'bow').x < diagramLightPosition(red, 'bow').x);
  assert.ok(diagramLightPosition({ x: 0, y: -60 }, 'bow').y > 105);
  assert.ok(diagramLightPosition({ x: 0, y: -60 }, 'port').x < 125);
  assert.ok(diagramLightPosition({ x: 0, y: -60 }, 'starboard').x > 125);
  const [port] = analyseLights([p('red', 0, 0)]);
  const [starboard] = analyseLights([p('green', 0, 0)]);
  assert.ok(diagramLightPosition(port.diagram.lights[0], 'port').y > 105);
  assert.ok(diagramLightPosition(starboard.diagram.lights[0], 'starboard').y > 105);
  const [stern] = analyseLights([p('white', 0, 0)]);
  assert.equal(stern.diagram.aspect, 'stern');
  assert.ok(diagramLightPosition(stern.diagram.lights[0], 'stern').y > 105);
  assert.equal(stern.diagram.size, 'Not established from these lights');
});

test('diagram metadata keeps vertical signals separate from fore/aft position and never invents measured size', () => {
  const restricted = analyseLights(stack(['red', 'white', 'red'])).find(match => match.id === 'restricted');
  assert.deepEqual(restricted.diagram.stacks[0].colours, ['red', 'white', 'red']);
  assert.equal(restricted.diagram.aspect, 'unknown');
  const tow = analyseLights(stack(['white', 'white', 'white'])).find(match => match.id === 'tow-3');
  assert.match(tow.diagram.size, /Vessel length not established; tow length exceeds 200 m/);
  assert.deepEqual(tow.diagram.stacks[0].colours, ['white', 'white', 'white']);
  const single = analyseLights([p('white', 0, 0)]);
  assert.match(single.find(match => match.id === 'anchor').diagram.size, /Under 50 m.*option/);
  assert.equal(single.find(match => match.id === 'unidentified-white').diagram.kind, 'unidentified');
  const base = lightDiagramModel('power-green', 'starboard', [p('green', 2, 3), p('white', 2, 0)]);
  const hovercraft = airCushionDiagram(base);
  assert.ok(hovercraft.lights.some(light => light.colour === 'yellow-flashing'));
  assert.ok(!base.lights.some(light => light.colour === 'yellow-flashing'));
});

test('compact captions combine type, supported size and aspect without inventing a length', () => {
  const white = analyseLights([p('white', 0, 0)]);
  assert.equal(white.find(match => match.id === 'stern').diagram.caption, 'Powered / Sailing (n/a) - Stern');
  assert.equal(white.find(match => match.id === 'small-power').diagram.caption, 'Powered (<12m) - Unknown');
  assert.equal(white.find(match => match.id === 'anchor').diagram.caption, 'Anchored (<50m) - Unknown');
  const bow = [p('green', 0, 5), p('red', 4, 5)];
  const trawler = analyseLights([...stack(['green', 'white']), ...bow]).find(match => match.id === 'trawling');
  assert.equal(trawler.diagram.caption, 'Trawling (n/a) - Bow');
  const twoMasts = analyseLights([...stack(['white', 'white']), ...bow]);
  assert.equal(twoMasts.find(match => match.id === 'power-two-masts').diagram.caption, 'Powered (n/a) - Bow');
  assert.equal(twoMasts.find(match => match.id === 'tow-2').diagram.caption, 'Towing / Pushing (n/a) - Bow');
  const purseSeiner = analyseLights(stack(['yellow-flashing', 'yellow-flashing']))[0];
  assert.match(purseSeiner.diagram.caption, /if alternating/);
  const hovercraft = analyseLights([...bow, p('white', 2, 1), p('yellow-flashing', 5, 0)])[0];
  assert.equal(hovercraft.diagram.caption, 'Hovercraft (n/a) - Bow');
});

test('navigation light route belongs to Boat, including a cold-start back action', () => {
  assert.equal(primaryTab('lights'), 'boat');
  assert.equal(parentRoute('lights'), '#/boat');
});

test('Wiki links to the sketch and does not infer a head-on encounter from lights alone', () => {
  const article = CONTENT.wiki.find(article => article.id === 'lights');
  assert.match(article.body, /href="#\/lights"/);
  assert.match(article.body, /does not establish a head-on encounter/);
  assert.match(article.body, /Do not assume/);
  assert.doesNotMatch(article.body, /heading toward you|alter course early/);
});

test('screen grid, Go, colour cycling, stale results, Undo and Clear work together', async () => {
  const source = await readFile(new URL('../js/views/navigation-lights.js', import.meta.url), 'utf8');
  const nodes = [];
  function h(tag, attrs = {}, children = []) {
    const node = {
      tag, ...attrs,
      children: Array.isArray(children) ? children : [children],
      append(...values) { this.children.push(...values); },
      replaceChildren(...values) { this.children = values; },
      setAttribute(key, value) { this[key] = value; }
    };
    nodes.push(node); return node;
  }
  const render = vm.runInNewContext(source.slice(source.indexOf('export function'))
    .replace('export function', 'function') + '\nrenderNavigationLights;',
  { h, LIGHT_COLOURS, LIGHT_LABELS, LIGHT_GRID_SIZE, cycleLight, explainLightArrangement,
    renderLightDiagram: () => ({ class: 'light-vessel-diagram', children: [] }) });
  render({ append() {} });
  const cells = nodes.filter(node => node.class === 'light-cell');
  const button = label => nodes.find(node => node.tag === 'button' && node.children[0] === label);
  const result = nodes.find(node => node.class === 'card light-result');
  const status = nodes.find(node => node.role === 'status');
  assert.equal(cells.length, 36);
  assert.equal(button('Go').disabled, true);
  cells[0].onclick();
  assert.equal(cells[0]['data-colour'], 'red');
  assert.equal(button('Go').disabled, false);
  button('Go').onclick();
  assert.equal(result.hidden, false);
  assert.match(status.textContent, /possible interpretation/);
  cells[0].onclick();
  assert.equal(cells[0]['data-colour'], 'green');
  assert.equal(result.hidden, true, 'an edited sketch invalidates the previous answer');
  button('Undo').onclick();
  assert.equal(cells[0]['data-colour'], 'red');
  button('Clear').onclick();
  assert.equal(cells[0]['data-colour'], 'empty');
  assert.equal(button('Go').disabled, true);
  button('Undo').onclick();
  assert.equal(cells[0]['data-colour'], 'red', 'Clear can be undone');
  assert.match(cells[0]['aria-label'], /Row 1, column 1: red/);
  cells[0].onclick(); cells[0].onclick(); cells[0].onclick();
  assert.equal(cells[0]['data-colour'], 'yellow-flashing');
  assert.match(cells[0]['aria-label'], /flashing yellow. Tap to remove/);
  assert.equal(cells[0].children[0].children[0], 'YF');
  cells[0].onclick();
  assert.equal(cells[0]['data-colour'], 'empty');
  assert.equal(button('Go').disabled, true);
});

test('Go preserves arrangement diagnostics and shows only a compact caption beneath each diagram', async () => {
  const source = await readFile(new URL('../js/views/navigation-lights.js', import.meta.url), 'utf8');
  const nodes = [];
  function h(tag, attrs = {}, children = []) {
    const node = {
      tag, ...attrs,
      children: Array.isArray(children) ? children : [children],
      append(...values) { this.children.push(...values); },
      replaceChildren(...values) { this.children = values; },
      setAttribute(key, value) { this[key] = value; }
    };
    nodes.push(node); return node;
  }
  const render = vm.runInNewContext(source.slice(source.indexOf('export function'))
    .replace('export function', 'function') + '\nrenderNavigationLights;',
  { h, LIGHT_COLOURS, LIGHT_LABELS, LIGHT_GRID_SIZE, cycleLight, explainLightArrangement,
    renderLightDiagram: () => ({ class: 'light-vessel-diagram', children: [] }) });
  render({ append() {} });
  const cells = nodes.filter(node => node.class === 'light-cell');
  const button = label => nodes.find(node => node.tag === 'button' && node.children[0] === label);
  const result = nodes.find(node => node.class === 'card light-result');
  const text = node => typeof node === 'string' ? node : (node.children || []).map(text).join(' ');
  cells[19].onclick();
  cells[21].onclick(); cells[21].onclick();
  button('Go').onclick();
  assert.match(text(result), /Light arrangement/);
  assert.match(text(result), /white sternlight/);
  assert.doesNotMatch(text(result), /No catalogue match/);
  assert.equal(cells[19]['data-colour'], 'red');
  assert.equal(cells[21]['data-colour'], 'green');
  button('Clear').onclick();
  cells[0].onclick(); cells[0].onclick(); cells[0].onclick();
  button('Go').onclick();
  assert.match(text(result), /Powered \/ Sailing \(n\/a\) - Stern/);
  const possibilities = result.children.filter(node => node.class === 'light-possibility');
  assert.equal(possibilities.length, 6);
  assert.equal(possibilities[0].children[0].class, 'light-vessel-diagram');
  assert.equal(text(possibilities[0].children[1]), 'Powered / Sailing (n/a) - Stern');
  assert.match(text(possibilities[0].children[2]), /^COLREG /);
  assert.doesNotMatch(text(result), /Vessel type:|Vessel size:|Vessel orientation:|Actual movement/);
  assert.doesNotMatch(text(result), /proper lookout|Keep a|Do not|Confirm|right-of-way|collision risk|clearance/i);
  button('Clear').onclick();
  for (const index of [14, 20]) {
    cells[index].onclick(); cells[index].onclick(); cells[index].onclick();
  }
  cells[25].onclick(); cells[25].onclick();
  cells[27].onclick();
  button('Go').onclick();
  const captions = result.children.filter(node => node.class === 'light-possibility')
    .map(node => text(node.children[1]));
  assert.deepEqual(captions, ['Powered (n/a) - Bow', 'Towing / Pushing (n/a) - Bow']);
  assert.doesNotMatch(text(result), /Both sidelights indicate|Two white lights, one higher|Vessel type:|Vessel size:|Vessel orientation:/);
});
