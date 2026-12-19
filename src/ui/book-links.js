// Shared book-link UI and resolution (0.49.1): Home's Current chat section, the character-linked book menus, the
// book page's linked-to sheet and character picker, and the Home link badges. Phone and desktop, Normal and Hero
// use the same helpers so roles, deduplication and persistence stay consistent. No SillyTavern imports: the app
// hands in `ctx`, `library`, `layer`, `render` and `hide`.
import { btn, el, swEl } from './dom.js';
import { icNode } from './icons.js';

export const CURRENT_CHAT_KEY = 'home:\u0000current-chat';
export const ROLE_LABEL = { main: 'Main', extra: 'Extra', chat: 'Chat' };
const ROLE_ORDER = { main: 0, extra: 1, chat: 2 };
const fileOf = avatar => String(avatar ?? '').replace(/\.[^/.]+$/, '');

/** The parts of a book's link text: the first link's name and how many more there are. */
export function linkParts(links) {
    if (!links?.length) return null;
    return { name: String(links[0].name ?? ''), more: Math.max(0, links.length - 1) };
}

/** Paints a link badge in place: the chain and the +N suffix stay visible while only the name ellipsizes. */
export function paintLinkBadge(node, links) {
    const parts = linkParts(links);
    if (!parts) return null;
    node.classList.add('badge', 'l');
    if (!node.querySelector(':scope > svg.i') || !node.querySelector(':scope > .nm') || !node.querySelector(':scope > .link-count')) {
        node.replaceChildren(icNode('chain', 's'), el('span', 'nm'), el('span', 'link-count'));
    }
    node.querySelector(':scope > .nm').textContent = parts.name;
    const more = node.querySelector(':scope > .link-count');
    more.textContent = parts.more ? ` +${parts.more}` : '';
    more.hidden = !parts.more;
    node.title = parts.more ? `${parts.name} and ${parts.more} more` : parts.name;
    return node;
}

export function linkBadge(links) {
    return paintLinkBadge(el('span', 'badge l'), links);
}

/** A noninteractive role badge (Main, Extra or Chat). */
export function roleBadge(role) {
    return el('span', `badge role-${role}`, ROLE_LABEL[role] ?? role);
}

/** A character's small portrait when SillyTavern can make one, else its initial. */
export function portraitEl(ctx, avatar, name) {
    const box = el('span', 'gav');
    const initial = String(name ?? avatar ?? '?').trim().charAt(0).toUpperCase() || '?';
    let src = null;
    try { src = avatar ? ctx().getThumbnailUrl?.('avatar', avatar) : null; } catch { src = null; }
    if (src) {
        const img = el('img');
        img.loading = 'lazy';
        img.src = src;
        img.alt = '';
        img.addEventListener('error', () => { img.remove(); box.textContent = initial; }, { once: true });
        box.append(img);
    } else box.textContent = initial;
    return box;
}

/**
 * Valid main/extra character links for a book, resolved fresh from ctx().characters by avatar (or by the aux file's
 * stable name), never by display name; deleted characters are omitted and duplicates share one entry.
 * @returns {{ role: 'main' | 'extra', avatar: string, file: string, name: string, character: object, link: object }[]}
 */
export function linkedCharacters(library, ctx, book) {
    const chars = ctx().characters ?? [];
    const seen = new Set();
    const out = [];
    for (const link of library.links(book) ?? []) {
        if (link.kind !== 'char' && link.kind !== 'aux') continue;
        const c = link.kind === 'char'
            ? chars.find(x => x?.avatar && x.avatar === link.avatar)
            : chars.find(x => x?.avatar && fileOf(x.avatar) === link.file);
        if (!c?.avatar || seen.has(c.avatar)) continue;
        seen.add(c.avatar);
        out.push({
            role: link.kind === 'char' ? 'main' : 'extra',
            avatar: c.avatar,
            file: fileOf(c.avatar),
            name: c.name || link.name || c.avatar,
            character: c,
            link,
        });
    }
    return out;
}

/**
 * Books relevant to the open chat, from the library's links index: the open single character's main and extra books
 * plus the chat's own book, each once with its roles. Group chats do not infer a character; globals without a link
 * are never included. `names` are the visible book names in display order.
 */
export function currentChatEntries(library, ctx, names) {
    if (!library.chatOpen?.()) return [];
    const c = ctx();
    const char = !c.groupId && c.characterId !== undefined && c.characterId !== null ? c.characters?.[c.characterId] : null;
    const avatar = char?.avatar ?? null;
    const file = avatar ? fileOf(avatar) : null;
    const found = [];
    names.forEach((name, index) => {
        const roles = new Set();
        for (const link of library.links(name) ?? []) {
            if (link.kind === 'char' && avatar && link.avatar === avatar) roles.add('main');
            else if (link.kind === 'aux' && file && link.file === file) roles.add('extra');
            else if (link.kind === 'chat') roles.add('chat');
        }
        if (!roles.size) return;
        const sorted = [...roles].sort((a, b) => ROLE_ORDER[a] - ROLE_ORDER[b]);
        found.push({ book: name, roles: sorted, rank: ROLE_ORDER[sorted[0]], index });
    });
    found.sort((a, b) => a.rank - b.rank || a.index - b.index);
    return found.map(({ book, roles }) => ({ book, roles }));
}

function roleForLink(link) {
    return link.kind === 'char' ? 'main' : link.kind === 'aux' ? 'extra' : 'chat';
}

function appendBadge(row, badge) {
    const val = row.querySelector(':scope > .val');
    if (val) row.insertBefore(badge, val);
    else row.append(badge);
}

/**
 * @param {object} A { ctx, library, layer, render, hide }
 */
export function createBookLinks({ ctx, library, layer, render, hide }) {
    const charsNow = () => (ctx().characters ?? []).filter(c => c?.avatar);
    const charByAvatar = avatar => (ctx().characters ?? []).find(c => c?.avatar && c.avatar === avatar) ?? null;
    const currentCharacterNow = () => {
        const c = ctx();
        if (c.groupId) return null;
        const ch = c.characterId !== undefined && c.characterId !== null ? c.characters?.[c.characterId] : null;
        return ch?.avatar ? ch : null;
    };

    /** Saves edits before returning to the chat; a failed save keeps the editor open. */
    async function returnToChat() {
        try { await library.flush?.(); }
        catch (e) { layer.toast(`Could not save your edits: ${e?.message || 'save failed'}`); return false; }
        hide();
        return true;
    }

    /** Opens a character by fresh avatar identity, verifying ST actually switched before closing WI Hero. */
    async function openCharacter(avatar) {
        const target = charByAvatar(avatar);
        if (!target) { layer.toast('That character is no longer available'); return; }
        if (currentCharacterNow()?.avatar === avatar) { await returnToChat(); return; }
        try { await library.flush?.(); }
        catch (e) { layer.toast(`Could not save your edits: ${e?.message || 'save failed'}`); return; }
        const before = ctx();
        const chars = before.characters ?? [];
        const id = chars.findIndex(c => c?.avatar === avatar);
        if (id < 0) { layer.toast('That character is no longer available'); return; }
        const selectCharacterById = before.selectCharacterById;
        if (typeof selectCharacterById !== 'function') { layer.toast('This SillyTavern cannot open a character from here'); return; }
        try { await selectCharacterById.call(before, id, { switchMenu: false }); }
        catch (e) { layer.toast(`Could not open ${target.name}: ${e?.message || 'it failed'}`); return; }
        const after = ctx();
        const nowAvatar = after.characters?.[after.characterId]?.avatar ?? null;
        if (after.groupId || nowAvatar !== avatar) {
            layer.toast(`Could not open ${target.name}. SillyTavern may be busy saving or generating.`);
            return;
        }
        hide();
    }

    function openCharacterPicker(book) {
        layer.sheet('Open character', sh => {
            const chars = linkedCharacters(library, ctx, book);
            if (!chars.length) { sh.append(el('p', 'help', 'This book is not linked to an available character.')); return; }
            for (const c of chars) {
                const row = btn('opt gopt', '', () => { layer.close(); openCharacter(c.avatar); });
                row.append(portraitEl(ctx, c.avatar, c.name));
                const grow = el('span', 'grow');
                grow.append(el('span', 'lab', c.name));
                row.append(grow);
                const roles = el('span', 'rolebadges');
                roles.append(roleBadge(c.role));
                row.append(roles);
                row.addEventListener('pointerdown', e => e.stopPropagation());
                sh.append(row);
            }
        }, { help: 'Open a linked character and return to their chat.' });
    }

    /**
     * Adds the first book-menu item when the book has valid main/extra linked characters:
     * Open <name> for one, or the character picker for several. Returns true when a row was added.
     */
    function appendCharacterOpen(sh, book) {
        const chars = linkedCharacters(library, ctx, book);
        if (!chars.length) return false;
        if (chars.length === 1) {
            const c = chars[0];
            const row = layer.opt(`Open ${c.name}`, () => { layer.close(); openCharacter(c.avatar); }, { icon: 'user' });
            appendBadge(row, roleBadge(c.role));
            sh.append(row);
            return true;
        }
        sh.append(layer.opt('Open character…', () => openCharacterPicker(book), { icon: 'user' }));
        return true;
    }

    async function act(fn, message) {
        try {
            const out = await fn();
            render();
            if (message) layer.toast(typeof message === 'function' ? message(out) : message);
            return out;
        } catch (e) {
            render();
            layer.toast(e?.message || 'Could not update the links');
            return null;
        }
    }

    function confirmReplaceMain(book, avatar, name, oldMain) {
        layer.sheet('Replace main book', sh => {
            sh.append(el('p', 'help', `${book} will become ${name}'s main book.`));
            sh.append(el('p', 'help', `${oldMain} is kept as an extra book by default, so nothing is lost. Turn it off only if you want to remove it from ${name}.`));
            let keep = true;
            let sw = null;
            function setKeep(v) {
                keep = !!v;
                sw?.classList.toggle('on', keep);
                sw?.setAttribute('aria-checked', String(keep));
            }
            sw = swEl(true, setKeep, `Keep ${oldMain} as an extra book`);
            const row = el('label', 'opt');
            row.append(el('span', 'grow', `Keep ${oldMain} as an extra book`), sw);
            sh.append(row, el('div', 'div'));
            sh.append(layer.opt('Replace main book', () => {
                layer.close();
                act(async () => {
                    await library.setCharacterMain(book, avatar, { keepPrevious: keep, expectedMain: oldMain });
                    return { keep };
                }, () => (keep ? `${book} is now ${name}'s main book; ${oldMain} stays as an extra book` : `${book} is now ${name}'s main book`));
            }, { icon: 'book' }));
            sh.append(layer.opt('Cancel', () => layer.close()));
        });
    }

    function chooseCharacterLink(book, avatar) {
        const ch = charByAvatar(avatar);
        if (!ch) { layer.toast('That character is no longer available'); return; }
        const name = ch.name || avatar;
        const mainBook = library.characterMain?.(ch) ?? ch.data?.extensions?.world ?? '';
        const linked = linkedCharacters(library, ctx, book).find(x => x.avatar === avatar);
        const role = mainBook === book ? 'main' : linked?.role ?? null;
        if (role === 'main') { layer.toast(`${book} is already ${name}'s main book`); return; }
        if (!mainBook || mainBook === book) {
            act(async () => {
                await library.setCharacterMain(book, avatar, { expectedMain: '' });
            }, `${book} is now ${name}'s main book`);
            return;
        }
        if (role === 'extra') {
            layer.sheet(name, sh => {
                sh.append(layer.opt('Make main book…', () => {
                    layer.close();
                    confirmReplaceMain(book, avatar, name, mainBook);
                }, { icon: 'book', sub: `Replaces ${mainBook} as the main book` }));
                sh.append(layer.opt('Cancel', () => layer.close()));
            }, { help: `This book is already an extra book for ${name}. ${mainBook} is their main book.` });
            return;
        }
        layer.sheet(name, sh => {
            sh.append(layer.opt('Add as extra book', () => {
                layer.close();
                act(async () => {
                    await library.addCharacterExtra(book, avatar);
                }, `${book} is now an extra book for ${name}`);
            }, { icon: 'plus', sub: `Keeps ${mainBook} as ${name}'s main book` }));
            sh.append(layer.opt('Replace main book…', () => {
                layer.close();
                confirmReplaceMain(book, avatar, name, mainBook);
            }, { icon: 'book', sub: `Replaces ${mainBook} as the main book` }));
            sh.append(layer.opt('Cancel', () => layer.close()));
        }, { help: `${name}'s main book is ${mainBook}.` });
    }

    function linkCharacterPicker(book) {
        layer.sheet('Link to a character', sh => {
            const q = el('input', 'kin');
            q.placeholder = 'Search characters';
            q.setAttribute('aria-label', 'Search characters');
            const wrap = el('div', 'pickq');
            wrap.append(q);
            const list = el('div', 'picklist');
            sh.append(wrap, list);
            const fill = () => {
                list.innerHTML = '';
                const chars = charsNow();
                if (!chars.length) { list.append(el('p', 'help', 'No characters are available.')); return; }
                const needle = q.value.trim().toLowerCase();
                const matches = chars.filter(c => !needle || String(c.name ?? '').toLowerCase().includes(needle));
                if (!matches.length) { list.append(el('p', 'help', 'No characters match.')); return; }
                const linked = new Map(linkedCharacters(library, ctx, book).map(x => [x.avatar, x.role]));
                for (const ch of matches) {
                    const mainBook = library.characterMain?.(ch) ?? ch.data?.extensions?.world ?? '';
                    const role = mainBook === book ? 'main' : linked.get(ch.avatar) ?? null;
                    const row = btn('opt gopt', '', () => {
                        if (role === 'main') { layer.toast(`${book} is already ${ch.name}'s main book`); return; }
                        layer.close();
                        chooseCharacterLink(book, ch.avatar);
                    });
                    row.append(portraitEl(ctx, ch.avatar, ch.name));
                    const grow = el('span', 'grow');
                    grow.append(el('span', 'lab', ch.name || ch.avatar));
                    const state = role === 'main' ? 'Already linked as main book'
                        : role === 'extra' ? 'Already linked as an extra book — tap to make main'
                            : mainBook ? `Main book: ${mainBook}` : 'No main book yet';
                    grow.append(el('small', '', state));
                    row.append(grow);
                    if (role) {
                        const badges = el('span', 'rolebadges');
                        badges.append(roleBadge(role));
                        row.append(badges);
                    }
                    row.addEventListener('pointerdown', e => e.stopPropagation());
                    list.append(row);
                }
            };
            q.addEventListener('input', fill);
            fill();
        }, { help: 'Choose a character to link this book to. An extra book keeps their main book.' });
    }

    /** The shared Linked-to sheet for a book's links chip, on phones and desktop. */
    function linksSheet(book, at = null) {
        layer.sheet('Linked to', sh => {
            const links = library.links(book) ?? [];
            if (!links.length) sh.append(el('p', 'help', 'Not linked to any character or chat.'));
            for (const l of links) {
                const role = roleForLink(l);
                const row = layer.opt(l.name, async () => {
                    layer.close();
                    await act(() => library.unlink(book, l), `Unlinked from ${l.name}`);
                }, { val: 'Unlink', icon: l.kind === 'chat' ? 'entry' : 'user', explain: { key: 'blocked.command', title: l.name, text: 'Unlinks this book from that character or chat.' } });
                appendBadge(row, roleBadge(role));
                sh.append(row);
            }
            if (library.chatOpen() && library.chatBook() !== book) {
                const other = library.chatBook();
                sh.append(layer.opt('Link to this chat', async () => {
                    layer.close();
                    await act(() => library.linkChat(book));
                }, { icon: 'plus', sub: other ? `Instead of ${other}` : undefined, explain: { key: 'blocked.command', title: 'Link to this chat', text: 'Turns this book on for the open chat.' } }));
            }
            sh.append(layer.opt('Link to a character…', () => linkCharacterPicker(book), { icon: 'user' }));
        }, at ? { at } : undefined);
    }

    return { appendCharacterOpen, linksSheet, openCharacter, returnToChat };
}
