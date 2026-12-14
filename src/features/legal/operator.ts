/**
 * Who runs fracX, as the footer and the legal pages name them. FILL THESE IN before the pages go live:
 * the privacy laws fracX follows (India's DPDP Act, Nepal's Individual Privacy Act, the GDPR) all require a
 * real name and a way to reach the person responsible for the data. Square brackets mark what's missing.
 */
export const OPERATOR = {
  /** fracX is run by an individual, not a company */
  name: '[Your full name]',
  address: '[Street, city, postcode, country]',
  /** Also the grievance contact the DPDP Act asks for */
  email: '[contact email]',
  /** The country whose courts and law the terms name */
  country: '[country]',
};

/** True once every blank above is filled in. */
export const OPERATOR_READY = !Object.values(OPERATOR).some((v) => v.includes('['));

/** Shown at the top of every legal page and kept on the account with each consent (auth.repo CONSENT_VERSION). */
export const LEGAL_UPDATED = '14 December 2026';
