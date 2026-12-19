// Small registry of unfinished text drafts (the keyword editors). Android Back arrives as popstate and can replace
// the page before an input ever blurs; the app flushes these drafts first so the draft is saved once, through the
// same commit path an explicit Done or blur uses. A commit unregisters itself, so a later blur or flush never saves
// the same draft twice.
export function createDraftRegistry() {
    const active = new Set();
    let flushing = false;

    /** Adds a commit callback; returns its unsubscribe. The callback returns true when it changed the book. */
    function add(commit) {
        active.add(commit);
        return () => active.delete(commit);
    }

    /** Commits every active draft once. Re-entrant flushes are ignored; a failing draft does not stop the others. */
    function flush() {
        if (flushing) return false;
        flushing = true;
        let changed = false;
        try {
            for (const commit of [...active]) {
                try {
                    if (commit()) changed = true;
                } catch (e) {
                    console.error('[WI Hero] Could not save a draft', e);
                }
            }
        } finally {
            flushing = false;
        }
        return changed;
    }

    return { add, flush, get size() { return active.size; } };
}

/** The editor's live keyword drafts, shared by the phone box and the desktop chips. */
export const keywordDrafts = createDraftRegistry();
