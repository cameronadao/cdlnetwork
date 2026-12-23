import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const script = readFileSync(new URL('../js/project-inquiry-confirmed.js', import.meta.url), 'utf8');
const page = 'https://cdbprojects.com/project-inquiry-confirmation';
async function send(answer) {
  let submit, resets = 0;
  const status = {dataset: {}, focus() {}}, button = {}, leads = [];
  const form = {
    dataset: {}, addEventListener: (_, run) => { submit = run; }, contains: () => false, reset: () => { resets++; },
    querySelector: selector => selector.startsWith('button') ? button : status
  };
  class FormData { get(name) { return name === 'form-name' ? 'project-inquiry' : ''; } *[Symbol.iterator]() {} }
  class DOMParser { parseFromString(html) { return {title: html.title || '', body: {getAttribute: () => html.ack ?? null}}; } }
  vm.runInNewContext(script, {
    window: {CDLMeasurement: {event: name => leads.push(name)}}, FormData, DOMParser, URL, URLSearchParams, AbortController, setTimeout, clearTimeout,
    location: {origin: 'https://cdbprojects.com'},
    document: {querySelectorAll: () => [form], documentElement: {lang: 'fr'}, body: {}, activeElement: null},
    fetch: async () => { if (answer instanceof Error) throw answer; return {ok: true, url: page, text: async () => answer.html, ...answer}; }
  });
  await submit({preventDefault() {}});
  return {text: status.textContent, resets, leads: leads.length, disabled: button.disabled};
}

test('an inquiry Netlify accepted is confirmed, whichever thank-you page it answers with', async () => {
  for (const html of [{title: 'Thank you!'}, {ack: 'project-inquiry'}]) {
    const sent = await send({html});
    assert.match(sent.text, /bien été reçue/);
    assert.deepEqual([sent.resets, sent.leads, sent.disabled], [1, 1, false]);
  }
});

test('any other answer keeps the visitor\'s text and never claims the inquiry was received', async () => {
  for (const answer of [{html: {title: 'Page not found'}}, {html: {title: 'Thank you!'}, ok: false}, {html: {title: 'Thank you!'}, url: 'https://example.com/'}, new Error('offline')]) {
    const failed = await send(answer);
    assert.match(failed.text, /pas pu confirmer/);
    assert.deepEqual([failed.resets, failed.leads, failed.disabled], [0, 0, false]);
  }
});
