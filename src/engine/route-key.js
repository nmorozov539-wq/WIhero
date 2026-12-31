// Wire identity shared by the Logic V2 canvas and portable layout routes.
export const routeBase = (from, ref, to, kind) =>
    [from, ref.field ? 'field:' + ref.field : ref.state, to, kind].join('|');

export const routeKey = (from, ref, to, kind, occurrence) =>
    routeBase(from, ref, to, kind) + '|' + occurrence;

export const routeIdentity = r =>
    [r.from, r.field ? 'field:' + r.field : r.state, r.to, r.gate, r.occurrence].join('|');
