import { lightDiagramModel, airCushionDiagram } from './light-diagram.js';

export const LIGHT_COLOURS = ['red', 'green', 'white', 'yellow-flashing'];
export const LIGHT_LABELS = {
  red: 'red', green: 'green', white: 'white', 'yellow-flashing': 'flashing yellow'
};
export const LIGHT_GRID_SIZE = 6;

export function cycleLight(lights, x, y) {
  if (!Number.isInteger(x) || !Number.isInteger(y) ||
      x < 0 || y < 0 || x >= LIGHT_GRID_SIZE || y >= LIGHT_GRID_SIZE)
    throw new RangeError('Light position is outside the grid');
  const previous = lights.find(light => light.x === x && light.y === y);
  const next = previous ? LIGHT_COLOURS.indexOf(previous.colour) + 1 : 0;
  const updated = lights.filter(light => light !== previous);
  if (next < LIGHT_COLOURS.length) updated.push({ x, y, colour: LIGHT_COLOURS[next] });
  return updated;
}

const point = (colour, x, y) => ({ colour, x, y });
const stack = colours => colours.map((colour, y) => point(colour, 2, y));
const ASPECTS = {
  unknown: {
    title: 'Orientation not established',
    detail: 'The arrangement does not distinguish a bow, stern or side view.'
  },
  bow: {
    title: 'Bow towards your viewpoint',
    detail: 'Both sidelights indicate a near bow-on viewing aspect. Movement towards or away from the observer is not established.'
  },
  port: {
    title: 'Port side visible; bow broadly to your left',
    detail: 'Red sidelight interpretation. This is the direction its bow faces across your view, not a measured course or direction of movement.'
  },
  starboard: {
    title: 'Starboard side visible; bow broadly to your right',
    detail: 'Green sidelight interpretation. This is the direction its bow faces across your view, not a measured course or direction of movement.'
  },
  stern: {
    title: 'Stern towards you; bow points away',
    detail: 'Sternlight interpretation. Actual movement and vessel size are not established.'
  }
};
const aspectForSides = sides => sides.length === 2 ? 'bow'
  : sides[0]?.colour === 'red' ? 'port'
    : sides[0]?.colour === 'green' ? 'starboard' : 'unknown';
const patterns = [];
function add(id, title, detail, rule, lights, xGroups = lights.map(() => 0), aspect = 'unknown') {
  patterns.push({ id, title, detail, rule, lights, xGroups, aspect });
}

add('stern', 'Vessel viewed from astern',
  'A white sternlight is visible across a 135-degree sector centred on the stern.',
  '21(c), 23 and 25', [point('white', 2, 2)], [0], 'stern');
add('anchor', 'Vessel at anchor',
  'A vessel under 50 metres may show one all-round white anchor light. Larger vessels normally show two anchor lights.',
  '30(a) and (b)', [point('white', 2, 2)]);
add('small-power', 'Small power-driven vessel',
  'A vessel under 12 metres may use an all-round white light with sidelights. A vessel under 7 metres whose maximum speed does not exceed 7 knots may show an all-round white light, with sidelights if practicable.',
  '23(d)', [point('white', 2, 2)]);
add('distant-power', 'Distant power-driven vessel — masthead light only visible',
  'A higher white masthead light can be visible above the horizon while lower sidelights and the hull are not visible.',
  '21(a) and 23', [point('white', 2, 2)]);
add('oars-or-small-sail', 'Rowing boat or small sailing vessel',
  'A vessel under oars, or a sailing vessel under 7 metres, may show a white torch or lantern instead of the usual sailing lights under the conditions in Rule 25(d).',
  '25(d)', [point('white', 2, 2)]);
add('unidentified-white', 'Other white light',
  'A shore light, working light or part of another vessel display can also appear as a single white light.',
  '20(b)', [point('white', 2, 2)]);
for (const [colour, side] of [['red', 'port (left)'], ['green', 'starboard (right)']]) {
  add(colour, `Possible ${side} sidelight`,
    `If this is a sidelight, you are seeing the vessel's ${side} side. A single ${colour} light does not establish vessel type, course or movement; it may instead be a special signal, navigation mark or unrelated light.`,
    '21', [point(colour, 2, 2)], [0], colour === 'red' ? 'port' : 'starboard');
}

const signatures = [
  ['not-command', ['red', 'red'], 'Vessel not under command',
    'Two all-round red lights vertically indicate a vessel unable to manoeuvre as required by the rules. Sidelights and a sternlight are added when making way through the water.', '27(a)'],
  ['restricted', ['red', 'white', 'red'], 'Possible restricted ability to manoeuvre',
    'A vertical red-white-red all-round display indicates work restricting manoeuvrability, including some diving operations. Other navigation or working-side lights may also be present.', '27(b), (d) and (e)'],
  ['draught', ['red', 'red', 'red'], 'Possible vessel constrained by draught',
    'Three all-round red lights vertically may be shown by a vessel constrained by draught, in addition to its power-driven vessel lights.', '28'],
  ['trawling', ['green', 'white'], 'Possible vessel engaged in trawling',
    'Green above white all-round lights indicate trawling. A masthead light may also be present. Sidelights and a sternlight are added when making way through the water.', '26(b)'],
  ['fishing', ['red', 'white'], 'Possible fishing vessel (not trawling)',
    'Red above white all-round lights indicate fishing other than trawling. An extra white light may indicate outlying gear. Sidelights and a sternlight are added when making way through the water.', '26(c)'],
  ['pilot', ['white', 'red'], 'Pilot vessel on duty',
    'White above red all-round lights indicate pilotage duty. Navigation lights are added when underway and anchor lights when at anchor.', '29'],
  ['sailing', ['red', 'green'], 'Possible sailing vessel underway',
    'Red above green all-round lights are an optional sailing display, in addition to sidelights and a sternlight; they are not used with a combined masthead tricolour lantern.', '25(c)']
];

for (const [id, colours, title, detail, rule] of signatures) {
  const base = stack(colours);
  add(id, title, detail, rule, base);
  // These are view variants, not assertions that unseen sector lights are absent.
  for (const side of [
    [point('red', 0, colours.length + 1)],
    [point('green', 4, colours.length + 1)],
    [point('green', 0, colours.length + 1), point('red', 4, colours.length + 1)],
    [point('white', 2, colours.length + 1)]
  ]) add(id, title, detail, rule, [...base, ...side],
    [...base.map(() => 0), ...side.map(() => 1)], aspectForSides(side));
}

for (const sides of [
  [], [point('red', 0, 4)], [point('green', 4, 4)],
  [point('green', 0, 4), point('red', 4, 4)]
]) {
  const [, , title, detail, rule] = signatures.find(([id]) => id === 'trawling');
  add('trawling', title, detail, rule, [
    point('green', 2, 1), point('white', 2, 2), point('white', 2, 0), ...sides
  ], [0, 0, 1, ...sides.map(() => 2)], aspectForSides(sides));
}

add('trawler-hauling', 'Trawler hauling nets',
  'White over red can be an additional trawler signal when hauling nets, below its green-over-white trawling lights.',
  '26(d) and Annex II', stack(['white', 'red']));
add('aground-pair', 'Vessel aground — anchor lights not represented',
  'A vessel aground shows a vertical red pair in addition to its anchor lights.',
  '30(d)', stack(['red', 'red']));
add('trawler-fast', 'Trawler with nets fast on an obstruction',
  'Two red lights vertically can be an additional trawler signal when its nets are fast on an obstruction.',
  '26(d) and Annex II', stack(['red', 'red']));

const bow = [point('green', 0, 3), point('red', 4, 3)];
add('bow', 'Sailing or rowing vessel viewed near the bow',
  'Sailing lights comprise sidelights and a sternlight. A vessel under oars may also use this display. Green on the observer\'s left and red on the right is the bow-on sidelight arrangement.',
  '21 and 25', bow, [0, 0], 'bow');
add('towed-bow', 'Vessel being towed or pushed, viewed near the bow',
  'Sidelights can form the forward view of a vessel being towed or pushed.',
  '24(e) and (f)', bow, [0, 0], 'bow');
add('power-incomplete-bow', 'Power-driven vessel — white lights not represented',
  'The sidelights fit a bow-on view of a power-driven vessel, but its required white light or lights are not in this sketch.',
  '23', bow, [0, 0], 'bow');
add('power-bow', 'Possible power-driven vessel viewed near the bow',
  'White above both sidelights is consistent with a power-driven vessel seen near its bow. The white may be a masthead light or, on a small vessel, an all-round light. Missing or obscured lights prevent a firm identification.',
  '21 and 23', [...bow, point('white', 2, 0)], [0, 0, 1], 'bow');
for (const colour of ['red', 'green']) {
  add('power-' + colour, 'Possible power-driven vessel seen from one side',
    `A white light above a ${colour} sidelight is consistent with a power-driven vessel. If the white and coloured light are all-round lights vertically aligned, special vessel signals may also fit. Colour and position alone cannot distinguish their light sectors.`,
    '21 and 23', [point(colour, 2, 3), point('white', 2, 0)], [0, 1], colour === 'red' ? 'port' : 'starboard');
}
for (const sides of [
  bow, [point('red', 0, 4)], [point('green', 4, 4)]
]) {
  add('power-two-masts', 'Possible power-driven vessel with two masthead lights',
    'Two white lights, one higher and abaft the other, together with sidelights are consistent with a power-driven vessel. Vessels below 50 metres may also carry a second masthead light, so two whites do not prove vessel length. A vertical white pair can instead be a towing display.',
    '23 and 24', [...sides, point('white', 2, 0), point('white', 2, 1)],
    [...sides.map(() => 0), 1, 2], aspectForSides(sides));
}
for (const count of [2, 3]) {
  const detail = count === 3
    ? 'Three white masthead lights vertically indicate a tow exceeding 200 metres. Towing astern also requires a yellow towing light above the sternlight.'
    : 'Two white masthead lights vertically form part of a towing or pushing display. Other required lights depend on the towing arrangement.';
  for (const sides of [[], bow, [point('red', 0, 4)], [point('green', 4, 4)]])
    add('tow-' + count, 'Possible towing or pushing display', detail,
      '24 and Annex II', [...stack(Array(count).fill('white')), ...sides],
      [...Array(count).fill(0), ...sides.map(() => 1)], aspectForSides(sides));
}
add('two-mastheads', 'Power-driven vessel — two masthead lights',
  'A power-driven vessel can show a higher, aft masthead light and a lower, forward masthead light. Its sidelights are not represented in this sketch.',
  '23(a)', stack(['white', 'white']), [0, 1]);
add('anchor-pair', 'Vessel at anchor — two anchor lights',
  'A vessel at anchor can show one all-round white light forward and a lower one near the stern.',
  '30(a)', stack(['white', 'white']), [0, 1]);
add('trawler-shooting', 'Trawler shooting nets',
  'Two white lights vertically can be an additional signal when a trawler is shooting nets.',
  '26(d) and Annex II', stack(['white', 'white']));
for (const y of [0, 4]) {
  add('aground', 'Possible vessel aground',
    'A vertical red pair together with a white anchor light is consistent with a vessel aground. Larger vessels have additional anchor lights.',
    '27(a) and 30(d)', [point('red', 2, 1), point('red', 2, 2), point('white', 2, y)], [0, 0, 1]);
}
for (const [redX, greenX] of [[0, 4], [4, 0]]) {
  add('dredging', 'Possible dredging or underwater operations',
    'The central red-white-red display indicates restricted manoeuvrability. The separate red pair marks the obstructed side; the green pair marks the side on which another vessel may pass under Rule 27(d).',
    '27(d)', [
      ...stack(['red', 'white', 'red']),
      point('red', redX, 1), point('red', redX, 2), point('green', greenX, 1), point('green', greenX, 2)
    ]);
}
add('mine-clearance', 'Possible mine-clearance operations',
  'Three all-round green lights, one high and one at each end of the fore yard, indicate mine-clearance operations. Rule 27 states that approaching within 1,000 metres is dangerous. Other navigation or anchor lights are also required.',
  '27(f)', [point('green', 2, 0), point('green', 0, 2), point('green', 4, 2)]);

const airCushionDetail = 'An air-cushion vessel operating in non-displacement mode shows an all-round flashing yellow light in addition to its power-driven navigation lights.';
add('air-cushion', 'Air-cushion vessel in non-displacement mode',
  airCushionDetail + ' Its other navigation lights are not represented in this sketch.',
  '23(b)', [point('yellow-flashing', 2, 2)]);
add('other-flashing-yellow', 'Other flashing yellow light',
  'A yellow flashing light can also belong to a navigation mark or another light installation. The flash rhythm is not recorded by this sketch.',
  'IALA Maritime Buoyage System', [point('yellow-flashing', 2, 2)]);
add('purse-seiner', 'Purse-seine fishing vessel — if the lights alternate',
  'Two yellow lights vertically, flashing alternately every second, may be shown by a purse seiner hampered by its fishing gear. This sketch records flashing yellow, but not whether the two lights alternate.',
  '26(d) and Annex II', stack(['yellow-flashing', 'yellow-flashing']));

const airCushionViews = new Set(['stern', 'power-bow', 'power-red', 'power-green', 'power-two-masts']);

function sameLayout(lights, template, xGroups) {
  if (lights.length !== template.length) return false;
  const used = new Set(), placed = [];
  function visit(index) {
    if (index === template.length) return true;
    const target = template[index];
    for (let i = 0; i < lights.length; i++) {
      if (used.has(i) || lights[i].colour !== target.colour) continue;
      const light = lights[i];
      if (!placed.every((other, j) =>
        (xGroups[index] !== xGroups[j] ||
          Math.sign(light.x - other.x) === Math.sign(target.x - template[j].x)) &&
        Math.sign(light.y - other.y) === Math.sign(target.y - template[j].y))) continue;
      used.add(i); placed.push(light);
      if (visit(index + 1)) return true;
      used.delete(i); placed.pop();
    }
    return false;
  }
  return visit(0);
}

export function analyseLights(lights) {
  const cells = new Set();
  for (const { x, y, colour } of lights) {
    if (!Number.isInteger(x) || !Number.isInteger(y) ||
        x < 0 || y < 0 || x >= LIGHT_GRID_SIZE || y >= LIGHT_GRID_SIZE ||
        !LIGHT_COLOURS.includes(colour) || cells.has(`${x},${y}`))
      throw new RangeError('Invalid or overlapping navigation lights');
    cells.add(`${x},${y}`);
  }
  const matches = new Map();
  for (const pattern of patterns) {
    if (sameLayout(lights, pattern.lights, pattern.xGroups)) {
      const { id, title, detail, rule } = pattern;
      const base = lightDiagramModel(id, pattern.aspect, pattern.lights);
      matches.set(id, {
        id, title, detail, rule, orientation: ASPECTS[pattern.aspect],
        diagram: id === 'air-cushion' ? airCushionDiagram(base) : base
      });
    }
  }
  const flashingYellow = lights.filter(light => light.colour === 'yellow-flashing');
  if (flashingYellow.length === 1 && lights.length > 1) {
    const navigationLights = lights.filter(light => light.colour !== 'yellow-flashing');
    for (const pattern of patterns) {
      if (airCushionViews.has(pattern.id) &&
          sameLayout(navigationLights, pattern.lights, pattern.xGroups)) {
        const aspect = pattern.id === 'stern' ? 'unknown' : pattern.aspect;
        matches.set('air-cushion', {
          id: 'air-cushion', title: 'Air-cushion vessel in non-displacement mode',
          detail: airCushionDetail, rule: '23(b)', orientation: ASPECTS[aspect],
          diagram: airCushionDiagram(lightDiagramModel(
            pattern.id === 'stern' ? 'small-power' : pattern.id, aspect, pattern.lights))
        });
      }
    }
  }
  return [...matches.values()];
}

export function explainLightArrangement(lights) {
  const matches = analyseLights(lights);
  const red = lights.filter(light => light.colour === 'red');
  const green = lights.filter(light => light.colour === 'green');
  const notes = [];
  if (!matches.length && red.length === 1 && green.length === 1) {
    const r = red[0], g = green[0];
    if (r.y === g.y && r.x < g.x) {
      notes.push({
        title: 'Red on your left, green on your right',
        detail: 'This is not the normal sidelight arrangement of one vessel viewed from another boat. A bow-on view has green on the observer\'s left and red on the right. A stern view normally shows a white sternlight. Red-left/green-right can result from a plan-view or mirrored drawing, separate vessels, or non-vessel lights. Vessel orientation and movement are not established.',
        rule: '21'
      });
    } else if (r.y !== g.y && r.x !== g.x) {
      notes.push({
        title: 'Red and green at different heights',
        detail: 'The red and green lights are in different rows and columns. This fits neither the level pair of sidelights nor the vertical red-over-green sailing signal in this catalogue. Vessel orientation and movement are not established.',
        rule: '21 and 25(c)'
      });
    }
  }
  return { matches, notes };
}
