/** The web has no reliable haptics (and desktops none at all): the same calls, silent. */
const none = () => {};
export const haptics = { tap: none, select: none, success: none, warn: none, error: none };
