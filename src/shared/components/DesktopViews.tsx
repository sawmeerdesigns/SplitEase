import type * as Web from './DesktopViews.web';

// Native: the desktop views never render (useDesktop() is always false there). Type-only import, erased at build,
// so nothing from src/desktop or react-aria reaches the iOS/Android bundle.
const none = () => null;
export const ActivityTable: typeof Web.ActivityTable = none;
export const LedgerTable: typeof Web.LedgerTable = none;
export const StatCards: typeof Web.StatCards = none;
export const Dashboard: typeof Web.Dashboard = none;
export const AccountSettings: typeof Web.AccountSettings = none;
export const Dropzone: typeof Web.Dropzone = none;
export const DateInput: typeof Web.DateInput = none;
