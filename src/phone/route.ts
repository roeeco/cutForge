// How the phone mode is reached (PHONE_SENTENCE_PLAN.md §5, question 1; this build's answer, until the owner's): both.
// At its own address, `#/phone`, on any screen; and by itself on a phone (a touch screen with no mouse whose shorter
// side is under 600 px, `isPhone`), where the computer's app is said not to fit. *Open the full app* in its menu goes
// to the computer's app for the rest of the visit, where the phone notice still says it is made for a computer.
import { isPhone } from '../ui/MobileNotice';

const FULL = 'cutforge.fullApp';

function fullChosen(): boolean {
  try {
    return sessionStorage.getItem(FULL) === '1';
  } catch {
    return false;
  }
}

/** Is the phone mode the one to show for this address and screen? */
export function wantsPhone(hash = typeof location === 'undefined' ? '' : location.hash): boolean {
  if (hash.startsWith('#/phone')) return true;
  if (hash.startsWith('#/teacher')) return false;
  return isPhone() && !fullChosen();
}

/** To the computer's app, for the rest of the visit. */
export function leavePhone() {
  try {
    sessionStorage.setItem(FULL, '1');
  } catch {
    /* private mode: the address alone decides */
  }
  if (location.hash.startsWith('#/phone')) location.hash = '';
  window.dispatchEvent(new Event('cutforge:route'));
}

/** To the phone mode (from the phone notice). */
export function openPhone() {
  try {
    sessionStorage.removeItem(FULL);
  } catch {
    /* nothing to forget */
  }
  location.hash = '#/phone';
}
