// Talks to the Kindroid page around this screen with postMessage.
// Every request carries an id; the answer comes back with the same id.
(function () {
  const pending = new Map();
  const kinsListeners = [];
  let seq = 1;

  window.addEventListener('message', (event) => {
    const m = event.data;
    if (!m || typeof m !== 'object' || typeof m.kin !== 'string') return;
    if (m.id != null && pending.has(m.id)) {
      const { resolve, timer } = pending.get(m.id);
      clearTimeout(timer);
      pending.delete(m.id);
      resolve(m);
      return;
    }
    if (m.kin === 'kins') kinsListeners.forEach((fn) => fn(m)); // sent again when attached Kins change
  });

  function request(msg, timeoutMs) {
    const id = seq++;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        resolve({ ...msg, id, ok: false, timeout: true, summary: 'No answer came back.' });
      }, timeoutMs || 15000);
      pending.set(id, { resolve, timer });
      parent.postMessage({ ...msg, id }, '*');
    });
  }

  async function readJSON(path, fallback) {
    const r = await request({ kin: 'files.read', path });
    if (r.ok === false) throw new Error('Could not read saved data.');
    if (r.body == null) return fallback;
    const text = typeof r.body === 'string' ? r.body : await new Response(r.body).text();
    try { return JSON.parse(text); } catch { return fallback; }
  }

  async function writeJSON(path, value) {
    const r = await request({ kin: 'files.write', path, body: JSON.stringify(value, null, 1) });
    if (!r.ok) throw new Error('Could not save.');
  }

  window.Kin = {
    request,
    readJSON,
    writeJSON,
    kins: () => request({ kin: 'kins' }, 5000),
    onKins: (fn) => kinsListeners.push(fn),
    action: (name, input) => request({ kin: 'action', name, input }, 5 * 60 * 1000),
    save: (name, body) => request({ kin: 'save', name, body }, 10 * 60 * 1000),
  };
})();
