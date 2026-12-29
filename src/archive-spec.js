// What this app holds about one Kin, for src/gone.js to move out of the main files when she is cleared.
const safe = (id) => String(id).replace(/[^A-Za-z0-9_-]/g, '_');
export const SPEC = {
  files: (id) => [`secrets/${id}.json`, `sync/relpriv/${safe(id)}.json`, `sync/relreply/${safe(id)}.json`, `shared/relationships-private/${safe(id)}.json`, `shared/relationships-private/${safe(id)}.reply.json`, `shared/clue-seeds/${safe(id)}.secrets.json`],
  slices: [{ file: 'hidden-people.json', mode: 'kins' }],
  ids: (mem, names) => names.map((n) => /^secrets\/([^/]+)\.json$/.exec(n)?.[1]).filter(Boolean),
};
