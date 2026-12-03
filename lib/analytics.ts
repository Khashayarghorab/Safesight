type EventName = '$pageview' | 'inquiry_prepared' | 'inquiry_copied' | 'inquiry_downloaded';

/** Do not pass inquiry text, email addresses, or other form values here. */
export function track(name: EventName) {
  if (typeof window === 'undefined') return;
  try { window.dispatchEvent(new CustomEvent('safesight:analytics', { detail: { name } })); } catch { /* Best effort. */ }
}
