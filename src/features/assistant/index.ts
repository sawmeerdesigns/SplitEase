// Public API of this feature: the only file other code may import (rule 12).
export { default as AssistantScreen } from './AssistantScreen';
export { GUEST_PREFIX, buildDraft, confirmDraft, draftToPrefill, resolveGroupHint } from './assistantDraft';
export type { DraftChoices, DraftContext } from './assistantDraft';
