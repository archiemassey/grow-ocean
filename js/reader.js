export function readerActions(h, { read, stop, edit, readLabel = 'Read aloud' }) {
  return h('div', { class: 'reader-actions', role: 'group', 'aria-label': 'Reading controls' }, [
    h('button', { type: 'button', class: 'reader-control', onclick: read }, readLabel),
    h('button', { type: 'button', class: 'reader-control', onclick: stop }, 'Stop'),
    edit ? h('button', { type: 'button', class: 'reader-control', onclick: edit }, 'Edit') : ''
  ]);
}

export function readerSource(h, { pdf, source, voice }) {
  return h('details', { class: 'card reader-details' }, [
    h('summary', {}, pdf ? (voice ? 'Original PDF & voice settings' : 'Original PDF') : 'Source & voice settings'),
    pdf ? h('div', { class: 'reader-actions' }, [
      h('a', { class: 'reader-control', href: pdf.openFile || pdf.file, target: '_blank', rel: 'noopener' }, 'Open original PDF'),
      h('a', { class: 'reader-control', href: pdf.file, download: pdf.filename }, 'Save PDF')
    ]) : '',
    pdf?.copyright ? h('p', { class: 'hint' }, pdf.copyright) : '',
    source ? h('p', { class: 'ref' },
      h('a', { href: source, target: '_blank', rel: 'noopener' }, 'Source website')) : '',
    voice || ''
  ]);
}
