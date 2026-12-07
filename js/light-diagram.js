const SIDELIGHTS = {
  port: { colour: 'red', x: -27, y: 0, label: 'Port sidelight' },
  starboard: { colour: 'green', x: 27, y: 0, label: 'Starboard sidelight' }
};
const SIGNALS = {
  'not-command': ['red', 'red'], restricted: ['red', 'white', 'red'],
  draught: ['red', 'red', 'red'], trawling: ['green', 'white'],
  fishing: ['red', 'white'], pilot: ['white', 'red'], sailing: ['red', 'green'],
  'aground-pair': ['red', 'red'], 'trawler-fast': ['red', 'red'],
  'trawler-hauling': ['white', 'red'], 'trawler-shooting': ['white', 'white'],
  'purse-seiner': ['yellow-flashing', 'yellow-flashing']
};
const SIZE_OPTIONS = {
  anchor: 'Under 50 m for the single-anchor-light option',
  'small-power': 'Under 12 m for the all-round-white option; under 7 m and maximum speed 7 knots for the white-only option',
  'oars-or-small-sail': 'Rowing: unspecified; sailing white-light option: under 7 m',
  'power-two-masts': 'Not established; vessels under 50 m may also carry two masthead lights',
  'two-mastheads': 'Not established; vessels under 50 m may also carry two masthead lights',
  'tow-3': 'Vessel length not established; tow length exceeds 200 m'
};
const CAPTION_TYPES = {
  red: 'Vessel', green: 'Vessel', stern: 'Powered / Sailing',
  anchor: 'Anchored', 'small-power': 'Powered', 'distant-power': 'Powered',
  'oars-or-small-sail': 'Sailing / Rowing', 'unidentified-white': 'Other white light',
  bow: 'Sailing / Rowing', 'towed-bow': 'Towed / Pushed',
  'power-incomplete-bow': 'Powered, partial', 'power-bow': 'Powered',
  'power-red': 'Powered', 'power-green': 'Powered', 'power-two-masts': 'Powered',
  'two-mastheads': 'Powered', 'anchor-pair': 'Anchored',
  'tow-2': 'Towing / Pushing', 'tow-3': 'Towing, tow >200m',
  aground: 'Aground', 'aground-pair': 'Aground, partial',
  'not-command': 'Not under command', restricted: 'Restricted manoeuvrability',
  draught: 'Draught constrained', trawling: 'Trawling', fishing: 'Fishing',
  pilot: 'Pilot', sailing: 'Sailing', dredging: 'Dredging / Underwater operations',
  'mine-clearance': 'Mine clearance', 'trawler-fast': 'Trawling, nets fast',
  'trawler-hauling': 'Trawling, hauling nets', 'trawler-shooting': 'Trawling, shooting nets',
  'purse-seiner': 'Purse seine, if alternating', 'air-cushion': 'Hovercraft',
  'other-flashing-yellow': 'Other flashing yellow'
};

function lightCaption(id, aspect) {
  const size = ({
    anchor: '<50m', 'small-power': '<12m',
    'oars-or-small-sail': 'sail <7m / rowing n/a'
  })[id] || 'n/a';
  const view = ({ bow: 'Bow', port: 'Port', starboard: 'Starboard', stern: 'Stern' })[aspect] || 'Unknown';
  return `${CAPTION_TYPES[id] || 'Unidentified'} (${size}) - ${view}`;
}

export function lightDiagramModel(id, aspect, patternLights) {
  const model = {
    aspect, caption: lightCaption(id, aspect), size: SIZE_OPTIONS[id] || 'Not established from these lights',
    kind: ['unidentified-white', 'other-flashing-yellow'].includes(id) ? 'unidentified' : 'vessel',
    lights: [], stacks: []
  };
  const addWhite = (y, label) => model.lights.push({ colour: 'white', x: 0, y, label });
  const addSides = () => {
    if (aspect === 'bow' || aspect === 'port') model.lights.push({ ...SIDELIGHTS.port });
    if (aspect === 'bow' || aspect === 'starboard') model.lights.push({ ...SIDELIGHTS.starboard });
  };
  const addStack = (colours, x = 0, y = -10) => model.stacks.push({ colours, x, y });
  if (id === 'red') model.lights.push({ ...SIDELIGHTS.port });
  else if (id === 'green') model.lights.push({ ...SIDELIGHTS.starboard });
  else if (id === 'stern') addWhite(53, 'Sternlight');
  else if (id === 'anchor') addWhite(0, 'All-round anchor light');
  else if (id === 'small-power') addWhite(0, 'All-round white light');
  else if (id === 'distant-power') addWhite(-27, 'Visible masthead light');
  else if (id === 'oars-or-small-sail') addWhite(0, 'White torch or lantern; position illustrative');
  else if (['bow', 'towed-bow', 'power-incomplete-bow'].includes(id)) addSides();
  else if (['power-bow', 'power-red', 'power-green'].includes(id)) {
    addSides(); addWhite(-27, 'Masthead or small-vessel all-round white light');
  } else if (['power-two-masts', 'two-mastheads'].includes(id)) {
    addSides(); addWhite(-32, 'Forward masthead light'); addWhite(20, 'Higher aft masthead light');
  } else if (id === 'anchor-pair') {
    addWhite(-38, 'Forward anchor light'); addWhite(40, 'Lower aft anchor light');
  } else if (id === 'tow-2' || id === 'tow-3') {
    addSides(); addStack(Array(id === 'tow-3' ? 3 : 2).fill('white'), 0, -25);
  } else if (id === 'aground') {
    addStack(['red', 'red']); addWhite(35, 'Anchor light; mounting position illustrative');
  } else if (id === 'mine-clearance') {
    model.lights.push(
      { colour: 'green', x: -27, y: -20, label: 'Fore yard end' },
      { colour: 'green', x: 0, y: -20, label: 'Higher foremast-head light' },
      { colour: 'green', x: 27, y: -20, label: 'Fore yard end' }
    );
  } else if (id === 'dredging') {
    addStack(['red', 'white', 'red']);
    const red = patternLights.find(light => light.colour === 'red' && light.x !== 2);
    addStack(['red', 'red'], red.x === 0 ? -27 : 27, 15);
    addStack(['green', 'green'], red.x === 0 ? 27 : -27, 15);
  } else if (SIGNALS[id]) {
    addStack(SIGNALS[id]); addSides();
    const extras = patternLights.slice(SIGNALS[id].length);
    for (const extra of extras.filter(light => light.colour === 'white'))
      addWhite(extra.y < patternLights[0].y ? -35 : 45,
        extra.y < patternLights[0].y ? 'Additional masthead light' : 'Additional white light');
  }
  return model;
}

export function airCushionDiagram(base) {
  const y = base.lights.some(light => Math.hypot(light.x, light.y) < 20) ? 25 : 0;
  return {
    ...base, caption: lightCaption('air-cushion', base.aspect), lights: [...base.lights,
      { colour: 'yellow-flashing', x: 0, y, label: 'All-round flashing yellow light' }],
    stacks: [...base.stacks]
  };
}

export function diagramLightPosition(light, aspect) {
  const angle = ({ bow: 180, port: -90, starboard: 90, stern: 0 })[aspect] || 0;
  const radians = angle * Math.PI / 180;
  return {
    x: 125 + light.x * Math.cos(radians) - light.y * Math.sin(radians),
    y: 105 + light.x * Math.sin(radians) + light.y * Math.cos(radians)
  };
}

export function renderLightDiagram(model) {
  const ns = 'http://www.w3.org/2000/svg';
  const element = (tag, attrs = {}, text) => {
    const node = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    if (text) node.textContent = text;
    return node;
  };
  const figure = document.createElement('figure');
  figure.className = 'light-vessel-diagram';
  if (model.kind !== 'vessel') {
    const text = document.createElement('p');
    text.textContent = 'No vessel outline or dimensions are established for this possibility.';
    figure.append(text); return figure;
  }
  const angle = ({ bow: 180, port: -90, starboard: 90, stern: 0 })[model.aspect] || 0;
  const svg = element('svg', {
    viewBox: '0 0 350 255', role: 'img',
    'aria-label': `Bird's-eye schematic. ${model.aspect === 'unknown' ? 'Orientation unknown.' : 'Viewing aspect: ' + model.aspect + '.'} ${
      [...model.lights.map(light => light.label),
        ...model.stacks.map(stack => 'Vertical stack: ' + stack.colours.join(', '))].join('; ')}`
  });
  const hull = element('g', { transform: `translate(125 105) rotate(${angle})` });
  hull.append(element('path', { d: 'M0 -67 C24 -53 34 -20 30 39 L24 55 L-24 55 L-30 39 C-34 -20 -24 -53 0 -67 Z', class: 'light-hull' }));
  if (model.aspect !== 'unknown') hull.append(
    element('path', { d: 'M0 25 L0 -40 M-6 -30 L0 -40 L6 -30', class: 'light-bow-arrow' })
  );
  svg.append(hull);
  svg.append(element('text', { x: 125, y: 20, 'text-anchor': 'middle', class: 'light-diagram-label' },
    model.aspect === 'unknown' ? 'Orientation unknown' : "Bird's-eye view"));
  svg.append(element('circle', { cx: 125, cy: 219, r: 7, class: 'light-observer' }));
  svg.append(element('text', { x: 125, y: 244, 'text-anchor': 'middle', class: 'light-diagram-label' }, 'You / observer'));
  const colours = { red: '#ff4545', green: '#25d36b', white: '#fff', 'yellow-flashing': '#ffd43b' };
  function dot(colour, x, y, label) {
    const group = element('g');
    group.append(element('title', {}, label));
    group.append(element('circle', {
      cx: x, cy: y, r: 10, fill: colours[colour], stroke: '#111', 'stroke-width': 1.5,
      class: colour === 'yellow-flashing' ? 'light-diagram-flashing' : ''
    }));
    group.append(element('text', { x, y: y + 4, 'text-anchor': 'middle', class: 'light-diagram-letter' },
      colour === 'yellow-flashing' ? 'YF' : colour[0].toUpperCase()));
    return group;
  }
  for (const light of model.lights) {
    const at = diagramLightPosition(light, model.aspect);
    svg.append(dot(light.colour, at.x, at.y, light.label));
  }
  for (const [index, stack] of model.stacks.entries()) {
    const at = diagramLightPosition(stack, model.aspect);
    svg.append(dot(stack.colours[0], at.x, at.y, 'Vertical stack ' + (index + 1)));
    svg.append(element('text', {
      x: at.x + 14, y: at.y + 4, class: 'light-diagram-label'
    }, 'S' + (index + 1)));
    const column = 237 + index * 36;
    svg.append(element('text', { x: column, y: 45, 'text-anchor': 'middle', class: 'light-diagram-label' }, 'S' + (index + 1)));
    for (const [level, colour] of stack.colours.entries())
      svg.append(dot(colour, column, 67 + level * 28, colour + ' at vertical level ' + (level + 1)));
  }
  if (model.stacks.length) svg.append(element('text', {
    x: 270, y: 170, 'text-anchor': 'middle', class: 'light-diagram-label'
  }, 'Top to bottom'));
  const caption = document.createElement('figcaption');
  caption.textContent = 'Schematic mounting positions, not to scale.' +
    (model.stacks.length ? ' S = vertical stack; its lower lights overlap in the bird\'s-eye view.' : '') +
    (model.aspect === 'unknown' ? ' The outline does not indicate a known heading.' : '');
  figure.append(svg, caption);
  return figure;
}
