import { h } from '../app.js';
import { LIGHT_COLOURS, LIGHT_LABELS, LIGHT_GRID_SIZE, cycleLight, explainLightArrangement } from '../navigation-lights.js';
import { renderLightDiagram } from '../light-diagram.js';

export function renderNavigationLights(view) {
  let lights = [], history = [];
  const cells = [];
  const result = h('section', { class: 'card light-result', 'aria-label': 'Possible light meanings', hidden: true });
  const status = h('p', { class: 'sub', role: 'status', 'aria-live': 'polite' });
  const board = h('div', { class: 'light-board', role: 'group', 'aria-label': 'Navigation light sketch, viewed from your boat' });
  const undo = h('button', { type: 'button', class: 'btn secondary', onclick: () => {
    if (!history.length) return;
    lights = history.pop(); paint();
  } }, 'Undo');
  const clear = h('button', { type: 'button', class: 'btn secondary', onclick: () => {
    history.push(lights); lights = []; paint();
  } }, 'Clear');
  const go = h('button', { type: 'button', class: 'btn', onclick: analyse }, 'Go');

  function paint() {
    for (const { button, x, y } of cells) {
      const light = lights.find(light => light.x === x && light.y === y);
      const colour = light?.colour || 'empty';
      const next = LIGHT_COLOURS[LIGHT_COLOURS.indexOf(colour) + 1];
      button.setAttribute('data-colour', colour);
      button.setAttribute('aria-label', `Row ${y + 1}, column ${x + 1}: ${LIGHT_LABELS[colour] || 'empty'}. Tap to ${
        next ? 'set ' + LIGHT_LABELS[next] : 'remove'}.`);
      button.replaceChildren(light ? h('span', { class: 'light-dot', 'aria-hidden': 'true' },
        colour === 'yellow-flashing' ? 'YF' : colour[0].toUpperCase()) : '');
    }
    undo.disabled = !history.length;
    clear.disabled = go.disabled = !lights.length;
    result.hidden = true;
    status.textContent = `${lights.length} light${lights.length === 1 ? '' : 's'}. ${lights.length ? 'Press Go to analyse.' : 'Tap a square to begin.'}`;
  }
  function analyse() {
    const { matches, notes } = explainLightArrangement(lights);
    result.replaceChildren(h('h2', {}, matches.length ? 'Possibilities'
      : notes.length ? 'Light arrangement' : 'No catalogue match'));
    if (!matches.length && !notes.length) result.append(
      h('p', {}, 'No catalogue entry fits all entered colours and relative positions. Vessel type and orientation are not established.')
    );
    for (const match of [...notes, ...matches]) {
      const entry = h('section', { class: 'light-possibility' });
      if (match.diagram) entry.append(
        renderLightDiagram(match.diagram),
        h('h3', {}, match.diagram.caption)
      );
      else entry.append(
        h('h3', {}, match.title),
        h('p', {}, match.detail)
      );
      entry.append(
        h('p', { class: 'sub' }, match.rule.startsWith('IALA') ? match.rule : 'COLREG ' + match.rule));
      result.append(entry);
    }
    result.hidden = false;
    status.textContent = matches.length
      ? `${matches.length} possible interpretation${matches.length === 1 ? '' : 's'} below.`
      : notes.length ? 'Arrangement explanation below.'
        : 'No catalogue match.';
  }

  for (let y = 0; y < LIGHT_GRID_SIZE; y++) {
    for (let x = 0; x < LIGHT_GRID_SIZE; x++) {
      const button = h('button', {
        type: 'button', class: 'light-cell',
        onclick: () => { history.push(lights); lights = cycleLight(lights, x, y); paint(); }
      });
      board.append(button); cells.push({ button, x, y });
    }
  }
  view.append(
    h('p', { class: 'sub' }, 'Sketch the lights as you see them from your boat, not from above. Use one vessel at a time.'),
    h('p', {}, 'Looking near the bow: green on your left, red on your right. Looking from behind: normally a white sternlight. The lights alone do not prove a boat is coming closer or moving away.'),
    h('p', {}, 'Tap a square: red → green → white → flashing yellow (YF) → empty. The grid auto-aligns rows and columns. Leave gaps to show the arrangement; spacing is not a distance measurement.'),
    h('p', { class: 'light-colour-note' }, 'This diagram keeps real red, green, white and yellow colours, including in Night vision. These colours can affect dark adaptation.'),
    board,
    h('div', { class: 'btnrow light-actions' }, [undo, clear, go]),
    status, result,
    h('details', { class: 'card' }, [
      h('summary', {}, 'Coverage & sources'),
      h('p', {}, 'Offline recognition aid for common International COLREG light arrangements: sidelights, power and sailing vessels, fishing, pilotage, restricted manoeuvrability, not under command, draught, towing, anchor/aground and some working signals. Not an exhaustive catalogue. Flashing yellow is entered as YF; its animation is symbolic, not a measured flash rate. Steady yellow, other flashing colours, flash rhythm/alternation, light sectors and movement are not entered. Hidden lights, marks, shore lights and multiple vessels can look alike.'),
      h('p', {}, 'Preserve the observed vertical order. Stacked signal lights must share a column and paired sidelights a row, with green on your left and red on your right for a bow view. A separate masthead light does not have to be centred over them in the sketch. All entered lights must fit a pattern; extra lights are never silently ignored. A reversed pair gets an explanation, not a false vessel identification.'),
      h('p', {}, 'Captions use Type (size) - aspect. Size n/a means not established; stated size limits are rule options, not measured lengths. Bow, Stern, Port and Starboard describe the viewing aspect, not measured movement. Unknown means the lights do not establish an aspect. Partial means required lights are not represented.'),
      h('a', { href: 'https://www.imo.org/en/about/conventions/pages/colreg.aspx', target: '_blank', rel: 'noopener' }, 'IMO: International COLREGs overview (online)'),
      h('p', {}, h('a', { href: 'https://bluewatermiles.com/docs/colregs-lights-and-shapes.pdf', target: '_blank', rel: 'noopener' }, 'COLREG lights and shapes reference (online PDF)')),
      h('p', {}, 'Rules 21 and 23–30; Annex II. Meanings are bundled in the app; the source link needs internet.')
    ])
  );
  paint();
}
