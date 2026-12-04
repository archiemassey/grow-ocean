/* wiki.js — quick-access reference + EDITOR.
   List + search, a single-article reader with "Read aloud", and an editing layer
   so the rowers can change wiki content themselves (no code, fully offline).
   They can edit a page, reset it to the original, add a new page, and export /
   import all their changes to share between the two phones. */

import { h, go, speak, stopSpeaking, toast, shareOrDownload, pickTextFile } from '../app.js';
import {
  getAllWiki, getArticle, getEditable, saveArticle, addArticle,
  resetArticle, exportWiki, importWiki
} from '../wikiStore.js';
import { ACTION_CONDITIONS } from '../safety.js';
import { RULES_DOCUMENT } from '../rules.js';
import { PLAN, FLOW_CHART, allProcedures, searchProcedures } from '../procedures.js';
import { createVoiceSettings } from '../speech.js';
import { readerActions, readerSource } from '../reader.js';

function stripHtml(html) {
  const d = document.createElement('div'); d.innerHTML = html; return d.textContent || '';
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/* ---------- single article ---------- */
async function renderArticle(view, id) {
  const enteredRoute = location.hash;
  const a = await getArticle(id);
  if (location.hash !== enteredRoute) return;
  if (!a) { view.append(h('div', { class: 'empty' }, 'Article not found.')); return; }

  const crit = a.priority === 1;
  const pdf = a.manual || (a.readOnly ? {
    file: RULES_DOCUMENT.file, openFile: a.ref,
    filename: 'Race Rules WTR - Atlantic 2025 V1.0.pdf', copyright: RULES_DOCUMENT.copyright
  } : null);
  const voiceSettings = createVoiceSettings(h, stopSpeaking);
  window.addEventListener('hashchange', () => voiceSettings.dispose(), { once: true });
  view.append(
    h('div', {}, [
      h('span', { class: 'chip ' + (crit ? 'crit' : '') }, a.category),
      crit ? h('span', { class: 'chip p1' }, 'PRIORITY 1') : '',
      a._edited ? h('span', { class: 'chip' }, a._new ? '✎ added' : '✎ edited') : ''
    ]),
    h('h2', {}, a.title),
    h('p', { class: 'sub' }, a.summary),
    readerActions(h, {
      read: () => { speak([a.title, ACTION_CONDITIONS[a.id], stripHtml(a.body)].filter(Boolean).join('. ')); toast('Reading aloud…'); },
      stop: stopSpeaking, edit: a.readOnly ? null : () => go('#/wiki/edit/' + a.id)
    }),
    ACTION_CONDITIONS[a.id] ? h('p', { class: 'hint' }, ACTION_CONDITIONS[a.id]) : '',
    h('div', { class: 'article card', html: a.body }),
    a.id === 'official-rules' ? h('div', {}, RULES_DOCUMENT.pages.map(page =>
      h('a', { class: 'listrow', href: '#/wiki/official-rules-page-' + page.page },
        `PDF page ${page.page} — ${page.topic}`))) : '',
    readerSource(h, { pdf, source: a.readOnly ? null : a.ref, voice: voiceSettings.element }),
    h('button', { type: 'button', class: 'reader-control', onclick: () => go('#/wiki') }, '← All topics')
  );
}

/* ---------- edit / new form ---------- */
async function renderEditor(view, id /* undefined = new page */) {
  const isNew = !id;
  const cur = isNew ? { title: '', summary: '', body: '', category: 'Notes', _new: true } : await getEditable(id);
  if (!cur) { view.append(h('div', { class: 'empty' }, 'Article not found.')); return; }

  const title = h('input', { type: 'text', value: cur.title, placeholder: 'Page title' });
  const summary = h('input', { type: 'text', value: cur.summary, placeholder: 'One-line summary' });
  const category = h('input', { type: 'text', value: cur.category || 'Notes', placeholder: 'Category (e.g. Safety, Medical, Notes)' });
  const body = h('textarea', { placeholder: 'Write the page here.\n\nLeave a blank line between paragraphs.\nStart a line with "- " to make a bullet list.' });
  body.value = cur.body || '';
  body.style.minHeight = '220px';

  async function save() {
    if (!title.value.trim()) { toast('Please add a title'); title.focus(); return; }
    const fields = { title: title.value.trim(), summary: summary.value.trim(), body: body.value, category: category.value.trim() || 'Notes' };
    let goId = id;
    if (isNew) goId = await addArticle(fields);
    else await saveArticle(id, fields);
    toast('Saved on this device');
    go('#/wiki/' + goId);
  }

  view.append(
    h('h2', {}, isNew ? 'New wiki page' : 'Edit page'),
    h('p', { class: 'sub' }, 'Changes save on THIS phone and work offline. Use Export to copy them to the other rower’s phone.'),
    h('label', { class: 'field' }, 'Title'), title,
    h('label', { class: 'field' }, 'Summary'), summary,
    h('label', { class: 'field' }, 'Category'), category,
    h('label', { class: 'field' }, 'Page content'), body,
    h('p', { class: 'hint' }, 'Tip: blank line = new paragraph · line starting with “- ” = bullet point.'),
    h('div', { class: 'btnrow', style: 'margin-top:14px' }, [
      h('button', { class: 'btn', onclick: save }, '💾 Save'),
      h('button', { class: 'btn secondary', onclick: () => go(isNew ? '#/wiki' : '#/wiki/' + id) }, 'Cancel')
    ]),
    isNew ? '' : h('button', {
      class: 'btn ghost', style: 'margin-top:10px;color:var(--crit)',
      onclick: async () => {
        const wasBuiltIn = await resetArticle(id);
        toast(wasBuiltIn ? 'Reset to the original' : 'Page removed');
        go(wasBuiltIn ? '#/wiki/' + id : '#/wiki');
      }
    }, cur._new ? '🗑 Delete this page' : '↩︎ Reset to original')
  );
}

/* ---------- import / export bar ---------- */
function toolbar() {
  async function doExport() {
    const json = await exportWiki();
    const ok = await shareOrDownload(`grow-ocean-wiki-${stamp()}.json`, json, 'application/json');
    toast(ok ? 'Wiki exported — share it to the other phone' : 'Could not export');
  }
  async function doImport() {
    const picked = await pickTextFile('.json,application/json');
    if (!picked) return;
    try {
      const { added } = await importWiki(picked.text);
      toast(`Imported ${added} page change${added === 1 ? '' : 's'}`);
      if (_listView) renderList(_listView);
    } catch (e) {
      toast(e.message || 'Import failed');
    }
  }
  return h('div', { class: 'btnrow', style: 'margin:4px 0 14px' }, [
    h('button', { class: 'btn small secondary', onclick: () => go('#/wiki/new') }, '➕ New page'),
    h('button', { class: 'btn small secondary', onclick: doExport }, '⤓ Export'),
    h('button', { class: 'btn small secondary', onclick: doImport }, '⤒ Import')
  ]);
}

/* ---------- list ---------- */
const WIKI_SECTIONS = [
  ['safety', 'Safety first'], ['medical', 'Medical'], ['equipment', 'Equipment'],
  ['rules', 'Race Rules'], ['boat', 'Boat'], ['other', 'Other topics']
];

function wikiSection(article) {
  if (article.readOnly) return 'rules';
  if (article.category === 'Safety') return 'safety';
  if (article.category === 'Medical') return 'medical';
  if (['Water maker', 'Garmin devices'].includes(article.category)) return 'equipment';
  if (['Admin', 'Recovery', 'Morale', 'Boat'].includes(article.category)) return 'boat';
  return 'other';
}

let _listView = null;
async function renderList(view) {
  _listView = view;
  const enteredRoute = location.hash;
  const all = await getAllWiki();
  if (_listView !== view || location.hash !== enteredRoute) return;
  view.innerHTML = '';
  const search = h('input', { type: 'search', placeholder: 'Search guides, procedures and PDFs', 'aria-label': 'Search wiki' });
  const listWrap = h('div', {});
  const headings = new Map();
  const shortcuts = h('nav', { class: 'btnrow', 'aria-label': 'Wiki sections' });
  for (const [id, title] of WIKI_SECTIONS.filter(([id]) => id !== 'other')) {
    shortcuts.append(h('button', { type: 'button', class: 'btn small secondary', onclick: () => {
      search.value = '';
      draw();
      const heading = headings.get(id);
      heading.scrollIntoView({ block: 'start' });
      heading.focus({ preventScroll: true });
    } }, title));
  }
  view.append(shortcuts, h('p', { class: 'sub' },
    'All procedures, reference guides and PDFs. Choose a section or search. Critical drills are flagged Priority 1.'),
    search, toolbar(), listWrap);
  const entries = [
    { title: 'Emergency procedures', summary: 'Official Crisis Ops finder - on-boat actions first',
      section: 'safety', href: '#/procedures', priority: 0 },
    { title: 'Crisis Ops flow chart', summary: 'Official emergency decision aid and contacts',
      section: 'safety', href: '#/procedures/flow', priority: 0 },
    ...allProcedures().map(proc => ({
      title: proc.title, summary: 'Official Crisis Ops - ' + proc.pageRefs.map(page => 'PDF page ' + page).join(', '),
      section: ['5', '6', '7', '13', '16'].includes(proc.id) ? 'medical' : 'safety',
      href: '#/procedures/' + proc.id, priority: proc.priority, procedureId: proc.id
    })),
    ...all.map(article => ({ ...article, section: wikiSection(article), href: '#/wiki/' + article.id })),
    ...[
      [PLAN.title, PLAN.file, 'safety'],
      ['Crisis Ops flow chart', FLOW_CHART.file, 'safety'],
      [RULES_DOCUMENT.title, RULES_DOCUMENT.file, 'rules'],
    ].map(([title, href, section]) => ({
      title: title + ' - full PDF', summary: 'Complete original document - available offline',
      section, href, priority: 0, pdf: true
    })),
    ...[...new Map(all.filter(article => article.manual)
      .map(article => [article.manual.file, article])).values()].map(article => ({
      title: (article.manual.title || article.title.replace(' - basic guide', '')) + ' - full PDF',
      summary: 'Complete original document - available offline', category: article.category,
      section: 'equipment', href: article.manual.file, manual: article.manual, priority: 0, pdf: true
    }))
  ];

  function draw(filter = '') {
    listWrap.innerHTML = '';
    headings.clear();
    const f = filter.trim().replace(/\s+/g, ' ').toLowerCase();
    const procedures = new Set(searchProcedures(f).map(proc => proc.id));
    const matches = entries.filter(entry => !f ||
      procedures.has(entry.procedureId) ||
      [entry.title, entry.summary, entry.category || '', stripHtml(entry.body || ''),
        WIKI_SECTIONS.find(([id]) => id === entry.section)[1]]
        .some(text => text.replace(/\s+/g, ' ').toLowerCase().includes(f)));
    if (!matches.length) { listWrap.append(h('div', { class: 'empty' }, 'No topics match.')); return; }
    WIKI_SECTIONS.forEach(([id, title]) => {
      const items = matches.filter(entry => entry.section === id).sort((a, b) => {
        if (id === 'equipment') {
          const group = (a.category || '').localeCompare(b.category || '') ||
            (a.manual?.file || a.id || '').localeCompare(b.manual?.file || b.id || '');
          if (group) return group;
        }
        return a.priority - b.priority;
      });
      if (!items.length && (f || id === 'other')) return;
      const heading = h('h2', { class: 'cat-head', id: 'wiki-section-' + id, tabindex: '-1' }, title);
      headings.set(id, heading);
      listWrap.append(heading);
      if (!items.length) listWrap.append(h('p', { class: 'hint' }, 'No topics in this section.'));
      items.forEach((w) => listWrap.append(
        h('a', { class: 'listrow', href: w.href, target: w.pdf ? '_blank' : null,
          rel: w.pdf ? 'noopener' : null }, [
          h('span', { class: 'lead' }, w.priority === 1 ? '🛟' : (w.voice ? '🔊' : (w._edited ? '✎' : '📄'))),
          h('span', { class: 'body' }, [
            h('span', { class: 't' }, w.title),
            h('span', { class: 'd' }, w.summary)
          ]),
          h('span', { class: 'chev' }, '›')
        ])));
    });
  }
  search.addEventListener('input', () => draw(search.value));
  draw();
}

/* ---------- entry ---------- */
export async function renderWiki(view, param) {
  if (param === 'new') return renderEditor(view);
  if (param && param.startsWith('edit/')) return renderEditor(view, param.slice(5));
  if (param) return renderArticle(view, param);
  return renderList(view);
}
