// Adapted from BoardUI (MIT), components/application/app-shell/app-shell.tsx (content column width). See ./LICENSE-BoardUI.

/**
 * Routes with a desktop layout (tables, stat cards, settings rail) get the 1100px column; the rest keep their
 * mobile layout at 720px. Add a route here when its screen gains a desktop view.
 */
export const isWideRoute = (p: string) =>
  p === '/' || p === '/activity' || p === '/payments' || p === '/account' || /^\/(group|friend)\/(?!new$)[^/]+$/.test(p);
