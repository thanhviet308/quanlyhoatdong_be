// src/constants/activityStatus.js
export const ACTIVITY_STATUS = { DRAFT: 0, PUBLISHED: 1, CLOSED: 2 };
export const ACTIVITY_STATUS_NAMES = Object.keys(ACTIVITY_STATUS);

export function toStatusCode(input) {
    if (input === undefined || input === null) return undefined;
    const s = String(input).trim().toUpperCase();
    if (!(s in ACTIVITY_STATUS)) {
        throw new Error("status phải là một trong: DRAFT | PUBLISHED | CLOSED");
    }
    return ACTIVITY_STATUS[s];
}

export function fromStatusCode(code) {
    const entry = Object.entries(ACTIVITY_STATUS).find(([, v]) => v === Number(code));
    return entry ? entry[0] : null;
}
