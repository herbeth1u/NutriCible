// tests/sync/fake-github.mjs — faux serveur GitHub (API « contents ») derrière un faux `fetch`, avec état : lecture conditionnelle (ETag), création, mise à jour, conflits.
// Chaque écriture est un commit gardé dans `state.log` (sha de 40 caractères hexadécimaux, date, message, texte) : liste des commits (409 si aucun), lecture d'une version par `ref`.
// Ce fichier n'est pas un test : il sert à github.test.mjs et à la suite de contrat (provider-contract.mjs). Aucun réseau.
import { createFakeFetch } from './helpers.mjs';

export const FAKE_TOKEN = 'ghp_FAKE0123456789abcdefTOKEN';
export const FAKE_REPO = 'octo/prive';
const PATH = 'nutricible-sync.json';
const BIG = 1_000_000;

/** Sha de commit factice du n-ième commit : 40 caractères hexadécimaux. */
export const commitSha = (n) => n.toString(16).padStart(40, '0');

/**
 * Renvoie { fetch, state, conn } : `state.file` = { text, sha, message } ou null ; `state.log` = les commits, du plus ancien au plus récent ({ id, at, message, text }) ;
 * `conn` = { repo, token } à passer au fournisseur. `now()` : date (ms) d'un commit, par défaut une minute de plus à chaque commit.
 */
export function createFakeGithub({ repo = FAKE_REPO, token = FAKE_TOKEN, isPrivate = true, now = null } = {}) {
  const state = { file: null, commits: 0, log: [] };
  const clock = now ?? (() => Date.UTC(2026, 11, 1) + state.commits * 60_000);
  const etagOf = (sha) => `"etag-${sha}"`;
  const denied = { status: 401, json: { message: 'Bad credentials' } };
  const authed = (call) => call.headers.authorization === `Bearer ${token}`;
  const base = `https://api.github.com/repos/${repo}`;
  /** Réponse « contents » d'un texte : base64 par lignes de 60 caractères, brut si l'appel le demande, contenu vide (encoding « none ») au-delà de 1 Mo. */
  const contentReply = (call, text, sha, extra) => {
    if (call.headers.accept === 'application/vnd.github.raw+json') return { text };
    const bytes = Buffer.from(text, 'utf8');
    const big = bytes.length > BIG;
    const content = big ? '' : bytes.toString('base64').replace(/(.{60})/g, '$1\n');
    return { ...extra, json: { type: 'file', name: PATH, path: PATH, sha, size: bytes.length, encoding: big ? 'none' : 'base64', content } };
  };
  const fetch = createFakeFetch([
    { method: 'GET', url: base, reply: (call) => (authed(call) ? { json: { full_name: repo, private: isPrivate } } : denied) },
    {
      method: 'GET',
      url: `${base}/contents/${PATH}`,
      reply: (call) => {
        const f = state.file;
        if (!authed(call)) return denied;
        if (!f) return { status: 404, json: { message: 'Not Found' } };
        if (call.headers['if-none-match'] === etagOf(f.sha)) return { status: 304, headers: { etag: etagOf(f.sha) } };
        return contentReply(call, f.text, f.sha, { headers: { etag: etagOf(f.sha) } });
      },
    },
    {
      method: 'GET',
      url: new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/contents/${PATH.replace('.', '\\.')}\\?ref=([0-9a-f]{40})$`),
      reply: (call) => {
        if (!authed(call)) return denied;
        const commit = state.log.find((c) => c.id === call.url.slice(-40));
        if (!commit) return { status: 404, json: { message: 'No commit found for the ref' } };
        return contentReply(call, commit.text, `blob${commit.id.slice(-6)}`, {});
      },
    },
    {
      method: 'GET',
      url: new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/commits\\?path=${PATH.replace('.', '\\.')}&per_page=(\\d+)&page=(\\d+)$`),
      reply: (call) => {
        if (!authed(call)) return denied;
        if (state.log.length === 0) return { status: 409, json: { message: 'Git Repository is empty.' } };
        const [, perPage, page] = /per_page=(\d+)&page=(\d+)$/.exec(call.url).map(Number);
        const newestFirst = [...state.log].reverse().slice((page - 1) * perPage, page * perPage);
        return { json: newestFirst.map((c) => ({ sha: c.id, commit: { message: c.message, author: { date: new Date(c.at).toISOString() } } })) };
      },
    },
    {
      method: 'PUT',
      url: `${base}/contents/${PATH}`,
      reply: (call) => {
        if (!authed(call)) return denied;
        const body = JSON.parse(call.body);
        const f = state.file;
        if (f && body.sha === undefined) return { status: 422, json: { message: 'Invalid request.\n\n"sha" wasn\'t supplied.' } };
        if (body.sha !== f?.sha) return { status: 409, json: { message: `${PATH} does not match` } };
        state.commits += 1;
        state.file = { text: Buffer.from(body.content, 'base64').toString('utf8'), sha: `sha${state.commits}`, message: body.message };
        state.log.push({ id: commitSha(state.commits), at: clock(), message: body.message, text: state.file.text });
        return { status: f ? 200 : 201, headers: { etag: etagOf(state.file.sha) }, json: { content: { sha: state.file.sha }, commit: { message: body.message } } };
      },
    },
  ]);
  return { fetch, state, conn: { repo, token } };
}
