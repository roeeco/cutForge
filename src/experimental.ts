// Options not yet offered to students (the M6 crown wheel until its test pair is cut and turned on real stock): shown
// only with `?experimental` in the address or `cutforge.experimental` set to 1 in this browser's storage.
export const EXPERIMENTAL = (() => {
  try {
    return new URLSearchParams(location.search).has('experimental') || localStorage.getItem('cutforge.experimental') === '1';
  } catch {
    return false;
  }
})();
