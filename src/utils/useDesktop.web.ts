import { useWindowDimensions } from 'react-native';

/** Wide web windows get the desktop shell (sidebar, dialogs, ⌘K). Below this the mobile tree renders untouched. */
export const DESKTOP_MIN_WIDTH = 1024;
export const useDesktop = () => useWindowDimensions().width >= DESKTOP_MIN_WIDTH;
