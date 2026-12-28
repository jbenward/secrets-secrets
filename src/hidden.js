// Hidden people shared by Intimacy Tracker, and the Looks and Snoops done here. Everything is gated by "Also sync private story details".
import { getJSON, putJSON, tell } from './kin.js';
import { putAsync, listAsync } from './sync.js';
import { HIDDEN_KIND, LOOK_KIND, HIDDEN_FILE, mergeState, safeId, uncoverPerson, addLook } from '../screen/lib/hiddenpeople.js';

const APP = 'secrets-secrets';
const LOOKS_FILE = 'sync/hidden-looks.json'; // the Looks done in this app, by Kin, published each sync
const LIVE_FILE = 'sync/hidden-live.json';
const WEEK = 168;

/** Reads Intimacy Tracker's hidden list and every app's Looks into hidden-people.json. With the box off, forgets them. */
export async function syncHidden(key, kins, extras) {
  if (!extras) {
    if ((await getJSON(LIVE_FILE, null))?.live) { await putJSON(HIDDEN_FILE, { kins: {} }); await putJSON(LIVE_FILE, { live: false }); }
    return 0;
  }
  const first = kins[0]?.id || '-';
  const its = await listAsync(key, APP, first, HIDDEN_KIND);
  const looks = await listAsync(key, APP, first, LOOK_KIND);
  const mine = (await getJSON(LOOKS_FILE, null))?.byKin || {};
  const out = {};
  for (const kin of kins) {
    const sid = safeId(kin.id);
    const it = its.find((x) => x.id === sid)?.value;
    const lookVals = looks.filter((x) => x.id.endsWith(`-${sid}`) && x.id !== `${APP}-${sid}`).map((x) => x.value);
    lookVals.push({ looks: mine[kin.id] || [] });
    const st = mergeState(it, lookVals);
    if (st.people.length) out[kin.id] = st;
    if (mine[kin.id]?.length) await putAsync(key, APP, kin.id, LOOK_KIND, `${APP}-${sid}`, { v: 1, kinId: kin.id, updatedAt: new Date().toISOString(), looks: mine[kin.id] });
  }
  await putJSON(HIDDEN_FILE, { kins: out });
  await putJSON(LIVE_FILE, { live: true });
  return Object.keys(out).length;
}

/** The user looks at or snoops on one hidden person here. Tells her when she should know. */
export async function revealHidden(key, kinId, id, mode, roll) {
  const all = (await getJSON(HIDDEN_FILE, null)) || { kins: {} };
  const res = uncoverPerson(all.kins?.[kinId], id, mode, roll);
  if (!res) return 'Already uncovered.';
  all.kins[kinId] = res.state;
  await putJSON(HIDDEN_FILE, all);
  const mine = (await getJSON(LOOKS_FILE, null)) || { byKin: {} };
  mine.byKin = { ...mine.byKin, [kinId]: addLook(mine.byKin?.[kinId], res.look) };
  await putJSON(LOOKS_FILE, mine);
  if (key) { try { await putAsync(key, APP, kinId, LOOK_KIND, `${APP}-${safeId(kinId)}`, { v: 1, kinId, updatedAt: res.look.at, looks: mine.byKin[kinId] }); } catch { /* published again next sync */ } }
  if (res.tell) { try { await tell(res.tell, { key: `hidden-${id}`, ttl: WEEK, kinId }); } catch { /* she just does not hear it */ } }
  return res.look.mode === 'look' ? 'You looked. She knows.' : res.look.caught ? 'You snooped. She noticed.' : 'You snooped. She did not notice.';
}
