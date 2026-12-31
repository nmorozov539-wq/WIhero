// An alias supplies native scan options for one copy of the original. Never
// change the book, the model inputs or the host's cached entry.
export function aliasEntry(entry, alias) {
    if (!alias) return entry;
    const copy = { ...entry };
    if (alias.permanent || alias.keys !== undefined || alias.vectorized) {
        copy.constant = !!alias.permanent;
        copy.vectorized = !!alias.vectorized;
    }
    if (alias.keys !== undefined) copy.key = [...alias.keys];
    if (alias.secondary !== undefined) {
        copy.keysecondary = [...alias.secondary];
        copy.selective = alias.secondary.length > 0;
        copy.selectiveLogic = alias.selectiveLogic ?? 0;
    }
    if (alias.probability !== undefined) {
        copy.probability = alias.probability;
        copy.useProbability = true;
    }
    return copy;
}

export function scanEntry(entry, node, state) {
    if (!node?.aliases?.length) return entry;
    const record = state.logic?.[node.key];
    return record?.status === 'open' ? aliasEntry(entry, node.aliases[record.aliases[0]]) : entry;
}
