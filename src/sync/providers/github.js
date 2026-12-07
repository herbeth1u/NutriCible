// src/sync/providers/github.js — fournisseur GitHub : lit et écrit `nutricible-sync.json` dans un dépôt privé par l'API « contents » (seul fichier qui connaît l'API GitHub).
// Entrées : `{ repo: 'propriétaire/dépôt', token }`, puis `{ fetch, label }` (`fetch` injecté ; `label` = identifiant de l'appareil, repris dans le message de commit).
// Sorties : createGithubProvider, qui renvoie { id, check, pull, push } (interface de `providers/index.js`) ; toute erreur est une SyncError, sans jamais citer le jeton.

import { REQUEST_TIMEOUT_MS, SYNC_PATH } from '../config.js';
import { SyncError } from '../errors.js';

const API = 'https://api.github.com';
const REPO_FORMAT = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const CHUNK = 0x8000;

/** UTF-8 → base64 (par tranches : `String.fromCharCode(...octets)` déborde de la pile sur un gros fichier). */
export function toBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(binary);
}

/** base64 → UTF-8 ; GitHub coupe le contenu en lignes de 60 caractères, les blancs sont ignorés. */
export function fromBase64(base64) {
  const binary = atob(base64.replace(/\s/g, ''));
  return new TextDecoder('utf-8').decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

const MESSAGE_MAX_CHARS = 4000;

/** Message de commit : le message donné (nettoyé) et la ligne « Appareil », sinon l'ancien `sync <label>`. */
function commitText(message, label) {
  const body = typeof message === 'string' ? Array.from(message.trim()).slice(0, MESSAGE_MAX_CHARS).join('') : '';
  if (body === '') return label ? `sync ${label}` : 'sync';
  return label ? `${body}\n\nAppareil : ${label}` : body;
}

const num = (value) => (value !== null && value.trim() !== '' && Number.isFinite(Number(value)) ? Number(value) : null);

/** Attente avant reprise (ms) : `Retry-After` (secondes), sinon `x-ratelimit-reset` (secondes epoch) moins l'heure courante ; `undefined` si inconnue. */
function retryAfterOf(headers, limitReached) {
  const after = num(headers.get('retry-after'));
  if (after !== null) return Math.max(0, after * 1000);
  const date = headers.get('retry-after') ? Date.parse(headers.get('retry-after')) : NaN; // forme « date HTTP » du même en-tête
  if (Number.isFinite(date)) return Math.max(0, date - Date.now());
  const reset = num(headers.get('x-ratelimit-reset'));
  return limitReached && reset !== null ? Math.max(0, reset * 1000 - Date.now()) : undefined;
}

/** Correspondance des erreurs : réponse GitHub en échec → SyncError (message fixe : ni corps de réponse, ni URL, ni en-tête). */
function errorOf(status, headers, body) {
  const limitReached = headers.get('x-ratelimit-remaining') === '0';
  const limited = status === 429 || (status === 403 && (limitReached || headers.has('retry-after')));
  if (limited) return new SyncError('ratelimit', `GitHub : limite de débit atteinte (${status}).`, { retryAfterMs: retryAfterOf(headers, limitReached) });
  if (status === 401 || status === 403) return new SyncError('auth', `GitHub : jeton refusé ou sans droit suffisant (${status}).`);
  if (status === 404) return new SyncError('notfound', 'GitHub : dépôt ou fichier introuvable (404).');
  if (status === 409 || (status === 422 && /\bsha\b/i.test(body))) return new SyncError('conflict', `GitHub : révision du fichier périmée (${status}).`);
  return new SyncError('server', `GitHub : réponse inattendue (${status}).`); // 5xx, et tout statut que la correspondance ne prévoit pas : reprise par recul
}

/**
 * @param {{ repo: string, token: string }} conn
 * @param {{ fetch?: Function, label?: string }} [deps]
 */
export function createGithubProvider({ repo, token } = {}, { fetch = globalThis.fetch, label } = {}) {
  if (typeof repo !== 'string' || !REPO_FORMAT.test(repo)) throw new TypeError('createGithubProvider : « repo » doit valoir « propriétaire/dépôt ».');
  if (typeof token !== 'string' || token === '') throw new TypeError('createGithubProvider : « token » est requis.');
  const base = { Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28', Accept: 'application/vnd.github+json' };
  const repoUrl = `${API}/repos/${repo}`;
  const fileUrl = `${repoUrl}/contents/${SYNC_PATH}`;

  /** Une requête, délai maximal compris (la lecture du corps l'est aussi). Succès ou 304 → { status, headers, text } ; échec HTTP → SyncError ; échec fetch ou délai → `network`. */
  async function request(url, { method = 'GET', headers = {}, body, accept = [200], keepalive = false } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    let response; let text;
    try {
      response = await fetch(url, { method, headers: { ...base, ...headers }, body, cache: 'no-store', signal: controller.signal, ...(keepalive ? { keepalive: true } : {}) });
      text = response.status === 304 ? '' : await response.text();
    } catch {
      throw new SyncError('network', 'Réseau indisponible ou délai dépassé.'); // le message d'origine est écarté : il pourrait citer la requête
    } finally {
      clearTimeout(timer);
    }
    if (!accept.includes(response.status)) throw errorOf(response.status, response.headers, text);
    return { status: response.status, headers: response.headers, text };
  }

  const json = (text) => {
    try { return JSON.parse(text); } catch { throw new SyncError('server', 'GitHub : réponse illisible.'); }
  };

  return {
    id: 'github',

    /** Le dépôt est-il joignable, et privé ? `isPrivate` n'est vrai que si GitHub renvoie `private: true`. */
    async check() {
      const { text } = await request(repoUrl);
      return { ok: true, isPrivate: json(text)?.private === true };
    },

    /** Lit le fichier. `rev` = { sha, etag } de la dernière lecture : `If-None-Match` y répond 304 → `unchanged`. */
    async pull(rev = null) {
      const conditional = rev?.etag ? { 'If-None-Match': rev.etag } : {};
      const first = await request(fileUrl, { headers: conditional, accept: [200, 304, 404] });
      if (first.status === 304) return { status: 'unchanged' };
      if (first.status === 404) return { status: 'empty' };
      const file = json(first.text);
      if (!file || Array.isArray(file) || typeof file.sha !== 'string') throw new SyncError('format', 'GitHub : le chemin du fichier de synchronisation ne désigne pas un fichier.');
      const next = { sha: file.sha, etag: first.headers.get('etag') };
      if (file.encoding === 'base64' && typeof file.content === 'string') return { status: 'ok', text: fromBase64(file.content), rev: next };
      if (!(file.encoding === 'none' && !file.content)) throw new SyncError('format', 'GitHub : encodage du fichier non reconnu.');
      // Fichier de plus de 1 Mo : l'API JSON ne renvoie pas le contenu ; on le relit brut et on garde le sha de la première réponse.
      const raw = await request(fileUrl, { headers: { Accept: 'application/vnd.github.raw+json' } });
      return { status: 'ok', text: raw.text, rev: next };
    },

    /**
     * Écrit le fichier (création sans `rev`, mise à jour avec `rev.sha`). Une révision périmée donne `conflict`. `{ keepalive: true }` : l'envoi survit à la fermeture de la page.
     * `{ message }` : texte du commit (coupé à 4 000 caractères), suivi de la ligne « Appareil » quand le fournisseur a un label ; sans message, `sync <label>` (ou `sync`).
     */
    async push(text, rev = null, { keepalive = false, message } = {}) {
      const payload = { message: commitText(message, label), content: toBase64(text), sha: rev?.sha ?? undefined };
      const { headers, text: body } = await request(fileUrl, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), accept: [200, 201], keepalive });
      const sha = json(body)?.content?.sha;
      if (typeof sha !== 'string') throw new SyncError('server', 'GitHub : réponse d\'écriture sans révision.');
      return { rev: { sha, etag: headers.get('etag') } };
    },
  };
}
