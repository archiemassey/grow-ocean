/* reminders.js (view) — manage scheduled reminders (toggles) and trigger
   event-based reminders (manual "fire now" buttons for the prototype). */

import { h, toast } from '../app.js';
import { CONTENT } from '../data/content.js';
import { getReminderState, listScheduled, isPersonalReminder, saveReminder, deleteReminder,
  setReminderEnabled, snooze, markDoneNow, rescheduleAllNative } from '../reminders.js';
import { isNative } from '../notify.js';

function timeLabel(s) {
  if (!s.on || !s.nextDue) return 'off';
  const mins = Math.round((s.nextDue - Date.now()) / 60000);
  if (mins <= 0) return 'due now';
  if (mins < 60) return 'in ' + mins + 'm';
  if (mins < 60 * 24) return 'in ' + Math.round(mins / 60) + 'h';
  return 'in ' + Math.round(mins / 1440) + 'd';
}

function reminderEditor(wrap, reminder, state, onSaved) {
  const title = h('input', { id: 'reminder-title', type: 'text', required: true, maxlength: 120, value: reminder?.title || '' });
  const detail = h('textarea', { id: 'reminder-detail', maxlength: 1000 });
  detail.value = reminder?.detail || '';
  const category = h('input', { id: 'reminder-category', type: 'text', maxlength: 60, value: reminder?.category || 'Personal' });
  const mode = h('select', { id: 'reminder-mode' }, [
    h('option', { value: 'interval' }, 'Repeat every'),
    h('option', { value: 'daily' }, 'Daily at')
  ]);
  mode.value = reminder?.time ? 'daily' : 'interval';
  const hours = h('input', { id: 'reminder-hours', type: 'number', min: 1 / 60, max: 8760, step: 'any',
    value: reminder?.intervalH ?? 2 });
  const time = h('input', { id: 'reminder-time', type: 'time', value: reminder?.time || '08:00' });
  const enabled = h('input', { type: 'checkbox' });
  enabled.checked = state ? state.on : true;
  const error = h('p', { role: 'alert', class: 'hint' });
  const save = h('button', { class: 'btn', type: 'submit' }, 'Save reminder');
  const cancel = h('button', { class: 'btn secondary', type: 'button', onclick: onSaved }, 'Cancel');
  const intervalField = h('div', {}, [h('label', { class: 'field', for: 'reminder-hours' }, 'Interval (hours; 0.5 = 30 minutes)'), hours]);
  const dailyField = h('div', {}, [h('label', { class: 'field', for: 'reminder-time' }, 'Time (phone local time)'), time]);
  function changeMode() {
    intervalField.hidden = mode.value !== 'interval';
    dailyField.hidden = mode.value !== 'daily';
    hours.disabled = intervalField.hidden; hours.required = !hours.disabled;
    time.disabled = dailyField.hidden; time.required = !time.disabled;
  }
  mode.addEventListener('change', changeMode);
  changeMode();
  const form = h('form', { class: 'card', 'aria-label': reminder ? 'Edit reminder' : 'Add reminder' }, [
    h('h3', {}, reminder ? 'Edit reminder' : 'Add reminder'),
    h('label', { class: 'field', for: 'reminder-title' }, 'Title'), title,
    h('label', { class: 'field', for: 'reminder-detail' }, 'Details (optional)'), detail,
    h('label', { class: 'field', for: 'reminder-category' }, 'Category'), category,
    h('label', { class: 'field', for: 'reminder-mode' }, 'Schedule'), mode,
    intervalField, dailyField,
    h('label', { class: 'check' }, [enabled, h('span', {}, 'Reminder on')]),
    h('p', { class: 'hint' }, 'Changing the schedule starts a new countdown when you save. Changes stay on this device.'),
    error, h('div', { class: 'btnrow' }, [save, cancel])
  ]);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    save.disabled = true; cancel.disabled = true; error.textContent = '';
    try {
      await saveReminder(reminder?.id, { title: title.value, detail: detail.value, category: category.value,
        on: enabled.checked, ...(mode.value === 'daily' ? { time: time.value } : { intervalH: hours.value }) });
      await onSaved();
      toast('Reminder saved on this device');
    } catch (failure) {
      console.error('Could not save reminder', failure);
      if (failure.saved) await onSaved(failure.message);
      else error.textContent = failure.message;
    } finally { save.disabled = false; cancel.disabled = false; }
  });
  wrap.replaceChildren(form);
  title.focus();
}

async function drawScheduled(wrap, errorMessage = '') {
  wrap.innerHTML = '';
  const editor = h('div', {});
  const status = h('p', { role: 'alert', class: 'hint' }, errorMessage);
  const redraw = (message = '') => drawScheduled(wrap, typeof message === 'string' ? message : '');
  const run = async action => {
    try { await action(); await redraw(); }
    catch (error) { console.error('Could not update reminder', error); await redraw(error.message); }
  };
  wrap.append(h('p', { class: 'hint' }, isNative()
    ? 'Reminders are saved on this device. Phone notifications need permission and work while locked; reopen regularly to top up the queue.'
    : 'Reminders are saved on this device. In the web/home-screen app, reminders only work reliably while the app is open and active.'),
  h('button', { class: 'btn', onclick: () => reminderEditor(editor, null, null, redraw) }, 'Add reminder'),
  editor, status);
  if (errorMessage && isNative()) wrap.append(h('button', {
    class: 'btn small secondary', onclick: () => run(rescheduleAllNative)
  }, 'Retry phone notifications'));
  const reminders = await listScheduled();
  if (!reminders.length) wrap.append(h('p', { class: 'empty' }, 'No scheduled reminders. Add one to get started.'));
  for (const personal of [true, false]) {
      const group = reminders.filter(r => isPersonalReminder(r) === personal);
      if (!group.length) continue;
      wrap.append(h('h3', {}, personal ? 'Personal reminders' : 'Built-in reminders'));
      const cats = [...new Set(group.map((r) => r.category))];
      for (const cat of cats) {
        wrap.append(h('div', { class: 'cat-head' }, cat));
        for (const r of group.filter((x) => x.category === cat)) {
          const s = await getReminderState(r.id);
          if (!s) continue;
          const every = r.time ? ('daily ' + r.time) : ('every ' + r.intervalH + 'h');
          const due = h('span', { class: 'd' }, every + ' · ' + timeLabel(s));

          const input = h('input', { type: 'checkbox', 'aria-label': r.title + ' on' });
          input.checked = s.on;
          input.addEventListener('change', async () => {
            input.disabled = true;
            await run(() => setReminderEnabled(r.id, input.checked));
          });
          const sw = h('label', { class: 'switch' }, [input, h('span', { class: 'slider' })]);

          const row = h('div', { class: 'listrow' }, [
            h('span', { class: 'lead' }, r.voice ? '🔊' : '⏰'),
            h('span', { class: 'body' }, [h('span', { class: 't' }, r.title), h('span', { class: 'd' }, r.detail), due]),
            sw
          ]);
          const actions = h('div', { class: 'btnrow', style: 'margin:-4px 0 10px' }, [
            h('button', { class: 'btn small ghost', onclick: () => run(() => markDoneNow(r.id)) }, '✓ Done'),
            h('button', { class: 'btn small ghost', disabled: !s.on, onclick: () => run(() => snooze(r.id, 15)) }, '😴 +15m'),
            h('button', { class: 'btn small ghost', 'aria-label': 'Edit ' + r.title,
              onclick: () => reminderEditor(editor, r, s, redraw) }, 'Edit'),
            h('button', { class: 'btn small ghost', 'aria-label': 'Delete ' + r.title, onclick: () => {
              if (window.confirm('Delete "' + r.title + '" on this device? This cannot be undone.'))
                return run(() => deleteReminder(r.id));
            } }, 'Delete'),
          ]);
          wrap.append(row, actions);
        }
    }
    }
}

function drawEvents(wrap) {
  wrap.innerHTML = '';
  wrap.append(h('p', { class: 'hint' }, 'Tap an event to show its prompt.'));
  for (const e of CONTENT.events) {
    wrap.append(h('button', {
      class: 'listrow', style: e.crit ? 'border-color:var(--crit)' : '',
      onclick: () => {
        const t = document.getElementById('toast');
        t.textContent = (e.crit ? '⚠️ ' : '🔔 ') + e.title + ' — ' + e.detail;
        t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 5000);
        if ('Notification' in window && Notification.permission === 'granted')
          try { new Notification((e.crit ? '⚠️ ' : '🔔 ') + e.title, { body: e.detail, icon: 'icons/icon-192.png' }); } catch (_) {}
        if (navigator.vibrate) navigator.vibrate(e.crit ? [120, 60, 120] : 80);
      }
    }, [
      h('span', { class: 'lead' }, e.crit ? '⚠️' : '🔔'),
      h('span', { class: 'body' }, [h('span', { class: 't' }, e.title), h('span', { class: 'd' }, e.detail)]),
      h('span', { class: 'chev' }, '›')
    ]));
  }
}

export async function renderReminders(view) {
  const scheduledWrap = h('div', {});
  const eventsWrap = h('div', {});

  const tabs = h('div', { class: 'btnrow', style: 'margin-bottom:12px' }, []);
  const btnSched = h('button', { class: 'btn small' }, 'Scheduled');
  const btnEvent = h('button', { class: 'btn small secondary' }, 'Event-based');
  tabs.append(btnSched, btnEvent);

  function show(which) {
    btnSched.className = 'btn small' + (which === 's' ? '' : ' secondary');
    btnEvent.className = 'btn small' + (which === 'e' ? '' : ' secondary');
    scheduledWrap.hidden = which !== 's';
    eventsWrap.hidden = which !== 'e';
  }
  btnSched.onclick = () => show('s');
  btnEvent.onclick = () => show('e');

  view.append(tabs, scheduledWrap, eventsWrap);
  try { await drawScheduled(scheduledWrap); }
  catch (error) {
    console.error('Could not load reminders', error);
    scheduledWrap.replaceChildren(h('p', { role: 'alert' }, 'Could not load saved reminders. Reopen Reminders to retry.'));
  }
  drawEvents(eventsWrap);
  show('s');
}
