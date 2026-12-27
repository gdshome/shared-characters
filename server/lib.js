// Small helpers for the server part.
import fs from 'node:fs';
import path from 'node:path';

/** An error that the person should read. */
export class Refused extends Error { }

/** A missing file is empty. A damaged one is an error, so that it is never replaced by an empty one. */
export function readJson(file, empty) {
    let text;
    try {
        text = fs.readFileSync(file, 'utf8');
    } catch (error) {
        if (error.code === 'ENOENT') return empty;
        throw error;
    }
    return JSON.parse(text);
}

export function writeJson(file, data) {
    const temporary = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(data, null, 1));
    fs.renameSync(temporary, file);
}

/** SillyTavern's data folder. */
export const dataRoot = () => path.resolve(globalThis.DATA_ROOT ?? './data');

/** This plugin's own folder in it. */
export function ownFolder(name) {
    const folder = path.join(dataRoot(), `_${name}`);
    fs.mkdirSync(folder, { recursive: true });
    return folder;
}

export function safeHandle(handle) {
    if (!/^[\w.-]+$/.test(handle) || handle.startsWith('.') || handle.startsWith('_')) throw new Error('Unexpected account name');
    return handle;
}

/** The accounts of this server, as folder names. */
export function accounts() {
    const root = dataRoot();
    return fs.readdirSync(root).filter(h => /^[\w-][\w.-]*$/.test(h) && !h.startsWith('_') && fs.existsSync(path.join(root, h, 'settings.json')) && fs.existsSync(path.join(root, h, 'characters')));
}

/** A character's card, or null when the name isn't a plain file name or the file isn't there. */
export function cardFile(directory, avatar) {
    if (typeof avatar !== 'string' || !avatar || avatar.startsWith('.') || /[/\\\0]/.test(avatar)) return null;
    const file = path.join(directory, avatar);
    return fs.existsSync(file) ? file : null;
}

/** The parts of a PNG: [{ type, data }]. */
export function chunks(png) {
    if (png.toString('latin1', 0, 8) !== '\x89PNG\r\n\x1a\n') throw new Error('Not a PNG file');
    const out = [];
    for (let at = 8; at + 12 <= png.length;) {
        const size = png.readUInt32BE(at);
        out.push({ type: png.toString('latin1', at + 4, at + 8), data: png.subarray(at + 8, at + 8 + size) });
        at += size + 12;
    }
    return out;
}

export const isCard = chunk => chunk.type === 'tEXt' && /^(chara|ccv3)\0/i.test(chunk.data.toString('latin1', 0, 6));

/** The character in a card. Like SillyTavern, it prefers the newer format. */
export function readCard(file) {
    const texts = chunks(fs.readFileSync(file)).filter(isCard);
    const best = texts.find(c => /^ccv3/i.test(c.data.toString('latin1', 0, 4))) ?? texts[0];
    if (!best) throw new Error('Not a character card');
    return JSON.parse(Buffer.from(best.data.toString('latin1', best.data.indexOf(0) + 1), 'base64').toString('utf8'));
}

export const nameOf = card => String(card.data?.name ?? card.name ?? '');

export const sameName = (a, b) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

/** Turns a function into a request handler that answers with JSON. */
export const answer = (label, job) => async (request, response) => {
    try {
        const result = await job(request);
        response.set('Cache-Control', 'no-store');
        response.json(result);
    } catch (error) {
        if (error instanceof Refused) return response.status(400).json({ error: error.message });
        console.error(`[${label}]`, error);
        response.status(500).json({ error: 'The server could not do this. Its log says why.' });
    }
};

export const admin = (request, response, next) => request.user.profile.admin ? next() : response.sendStatus(403);
