// Gives characters of an administrator to every account, new accounts included. Each account gets its own copy, so
// chats, favourites and tags stay private. A copy follows changes of the original until its owner edits or deletes it.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { accounts, admin, answer, cardFile, chunks, dataRoot, isCard, nameOf, ownFolder, readCard, readJson, Refused, writeJson } from './lib.js';

export const info = { id: 'shared-characters', name: 'Shared Characters', description: 'Gives characters of an administrator to every account.' };

const LABEL = 'Shared Characters';
const HERE = path.dirname(fileURLToPath(import.meta.url));
let file = '';

// { shared: { avatar: handle of the owner }, given: { handle: { avatar: { source, copy } } } }
const read = () => readJson(file, { version: 1, shared: {}, given: {} });
const cards = handle => path.join(dataRoot(), handle, 'characters');
const sha = data => crypto.createHash('sha256').update(data).digest('hex').slice(0, 32);

/* ---------- comparing cards ---------- */

const sorted = value => Array.isArray(value) ? value.map(sorted)
    : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(k => [k, sorted(value[k])])) : value;

/** What the character is, without what SillyTavern writes into the card while somebody uses it. */
function content(card) {
    const c = structuredClone(card);
    for (const key of ['chat', 'fav', 'create_date', 'spec', 'spec_version', 'avatar', 'json_data']) delete c[key];
    if (c.data?.extensions) delete c.data.extensions.fav;
    return sha(JSON.stringify(sorted(c)));
}

const cache = new Map(); // file -> { time, text, picture }
function digest(place) {
    const time = fs.statSync(place).mtimeMs;
    const known = cache.get(place);
    if (known?.time === time) return known;
    const picture = crypto.createHash('sha256');
    for (const chunk of chunks(fs.readFileSync(place))) if (chunk.type === 'IDAT') picture.update(chunk.data);
    const result = { time, text: content(readCard(place)), picture: picture.digest('hex').slice(0, 32) };
    cache.set(place, result);
    return result;
}

/* ---------- writing cards ---------- */

const TABLE = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
function crc(data) {
    let c = 0xFFFFFFFF;
    for (const byte of data) c = TABLE[(c ^ byte) & 255] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
}

function chunk(type, data) {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
}

const text = (key, card) => chunk('tEXt', Buffer.from(`${key}\0${Buffer.from(JSON.stringify(card), 'utf8').toString('base64')}`, 'latin1'));

/** The original's picture with this character in it, in both formats, as SillyTavern does it. */
function build(original, card) {
    const parts = [Buffer.from('\x89PNG\r\n\x1a\n', 'latin1')];
    for (const c of chunks(original)) {
        if (isCard(c)) continue;
        if (c.type === 'IEND') parts.push(text('chara', card), text('ccv3', { ...card, spec: 'chara_card_v3', spec_version: '3.0' }));
        parts.push(chunk(c.type, c.data));
    }
    return Buffer.concat(parts);
}

function give(original, target, old) {
    const card = readCard(original);
    card.fav = old?.fav ?? false;
    if (card.data) card.data.extensions = { ...card.data.extensions, fav: old?.data?.extensions?.fav ?? false };
    // The chat that opens for this account. Its own, never the administrator's.
    card.chat = old?.chat ?? `${nameOf(card)} - ${new Date().toISOString().slice(0, 19).replace('T', '@').replace(':', 'h').replace(':', 'm')}s`;
    const temporary = `${target}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, build(fs.readFileSync(original), card));
    fs.renameSync(temporary, target);
}

/* ---------- keeping the copies up to date ---------- */

/** Returns what each account has: 'given', 'own' (another card with this file name), 'edited' or 'deleted'. */
function sync() {
    const all = read();
    const before = JSON.stringify(all);
    const states = {};
    for (const [avatar, owner] of Object.entries(all.shared)) {
        states[avatar] = {};
        const original = cardFile(cards(owner), avatar);
        if (!original) continue; // the administrator deleted it. The copies stay.
        const now = digest(original), source = `${now.text}.${now.picture}`;
        for (const handle of accounts()) {
            if (handle === owner) continue;
            try {
                const mine = all.given[handle] ??= {};
                const record = Object.hasOwn(mine, avatar) ? mine[avatar] : null;
                const target = path.join(cards(handle), avatar);
                const there = fs.existsSync(target);
                if (record && !there) { states[avatar][handle] = 'deleted'; continue; }
                if (!record && there) { states[avatar][handle] = 'own'; continue; }
                if (record && digest(target).text !== record.copy) { states[avatar][handle] = 'edited'; continue; }
                if (!record || record.source !== source) {
                    give(original, target, there ? readCard(target) : null);
                    // SillyTavern keeps small pictures and doesn't notice a new one.
                    fs.rmSync(path.join(dataRoot(), handle, 'thumbnails', 'avatar', avatar), { force: true });
                    mine[avatar] = { source, copy: digest(target).text };
                }
                states[avatar][handle] = 'given';
            } catch (error) {
                console.error(`[${LABEL}] ${avatar} could not be given to ${handle}.`, error);
                states[avatar][handle] = 'failed';
            }
        }
    }
    if (JSON.stringify(all) !== before) writeJson(file, all);
    return states;
}

function list(request) {
    const states = sync();
    return { shared: read().shared, states, me: request.user.profile.handle, accounts: accounts().length };
}

function share(request) {
    const { avatar, avatars, on } = request.body;
    const me = request.user.profile.handle;
    const all = read();
    for (const one of Array.isArray(avatars) ? avatars : [avatar]) {
        const owner = Object.hasOwn(all.shared, one) ? all.shared[one] : null;
        if (on) {
            if (!cardFile(cards(me), one)) throw new Refused('You don\'t have this character any more. Reload the page.');
            if (owner && owner !== me) throw new Refused(`${owner} already shares a character with this file name.`);
            all.shared[one] = me;
        } else {
            delete all.shared[one];
        }
    }
    writeJson(file, all);
    return list(request);
}

/** For accounts that deleted their copy. */
function again(request) {
    const all = read();
    const { avatar } = request.body;
    for (const [handle, mine] of Object.entries(all.given)) {
        if (Object.hasOwn(mine, avatar) && !cardFile(cards(handle), avatar)) delete mine[avatar];
    }
    writeJson(file, all);
    return list(request);
}

const quietly = () => { try { sync(); } catch (error) { console.error(`[${LABEL}]`, error); } };
let timer;

export async function init(router) {
    file = path.join(ownFolder('shared-characters'), 'shared.json');
    router.get('/status', answer(LABEL, request => ({ admin: !!request.user.profile.admin })));
    router.get('/manage', admin, (_, response) => response.set('Cache-Control', 'no-cache').sendFile('manage.html', { root: HERE, cacheControl: false }));
    router.get('/list', admin, answer(LABEL, list));
    router.post('/share', admin, answer(LABEL, share));
    router.post('/again', admin, answer(LABEL, again));
    quietly();
    // Finds new accounts and changed originals. Cards that didn't change aren't read again.
    timer = setInterval(quietly, 2 * 60 * 1000);
    timer.unref();
}

export async function exit() { clearInterval(timer); }
