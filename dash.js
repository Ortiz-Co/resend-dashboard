// Stands in for the parts of Claude's dashboard that the page uses: loads the numbers and draws each part of the page.
(() => {
  let state = { status: 'loading' };
  const draws = [];
  const open = (el) => !el.closest('[hidden]');
  const run = () => draws.forEach(([name, fn]) => document.querySelectorAll(`[data-draw="${name}"]`).forEach((el) => { if (open(el)) fn(el); }));
  window.dash = {
    data: (id) => (state.status === 'ok' ? { status: 'ok', data: state[id] || [] } : { status: state.status, data: [] }),
    draw: (name, fn) => { draws.push([name, fn]); document.querySelectorAll(`[data-draw="${name}"]`).forEach((el) => { if (open(el)) fn(el); }); },
    setLink: (id) => history.replaceState(null, '', `#${id}`),
  };
  window.dash.draw('person', (el) => { el.textContent = state.person || ''; });
  window.dash.draw('updated', (el) => {
    el.textContent = state.status === 'ok' ? `Updated ${new Date(state.updated).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} New York time. Numbers refresh every 10 minutes when the page is opened or reloaded.`
      : state.status === 'loading' ? 'Getting the latest numbers from Resend…' : 'The numbers couldn’t be loaded from Resend. Reload the page to try again.';
  });
  let width = 0;
  addEventListener('resize', () => { if (innerWidth !== width) { width = innerWidth; run(); } });
  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('.rd-page').forEach((p) => new MutationObserver(run).observe(p, { attributes: true, attributeFilter: ['hidden'] }));
  });
  fetch('/api/data', { headers: { Accept: 'application/json' } }).then(async (r) => {
    if (r.status === 401) return location.reload(); // the site then shows the sign-in page
    if (!r.ok) throw new Error(r.status);
    state = { ...await r.json(), status: 'ok' };
    run();
  }).catch(() => { state = { status: 'error' }; run(); });
})();
