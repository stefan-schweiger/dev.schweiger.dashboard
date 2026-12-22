// Homey.hapticFeedback() for app widgets. Homey's widget SDK throws there unless a touch just ended, which a mouse or
// keyboard click never does, and a widget calls it first when pressed, so the press then does nothing. A browser has no
// haptics to give (crossframe-host.js ignores the message), so in widgets the call does nothing instead of throwing.

// Replaces the call as soon as the SDK sets window.Homey. Also serialised into widget pages, so it uses nothing from
// here.
export function silenceHaptics(frameWindow) {
  const silence = (homey) => {
    if (homey) homey.hapticFeedback = () => {};
    return homey;
  };
  let current = silence(frameWindow.Homey);
  Object.defineProperty(frameWindow, 'Homey', {
    configurable: true,
    enumerable: true,
    get: () => current,
    set: (homey) => {
      current = silence(homey);
    },
  });
}

async function fetchText(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
  return response.text();
}

// What a page loaded as srcdoc does differently: its address is about:srcdoc, it can't change its history, and without
// a doctype it isn't in quirks mode. A page that relies on one of these would break, which is worse than a click that
// does nothing.
const NEEDS_ITS_ADDRESS = /location\s*\.\s*(search|pathname)|(push|replace)State/;
const DOCTYPE = /<!doctype\s+html/i;

// The HTML of the widget page at src if it, or a script of the app it loads, uses haptics and it can be loaded as
// srcdoc; otherwise null. Scripts those scripts import aren't searched.
export async function pageWithHaptics(src) {
  const html = await fetchText(src);
  if (!DOCTYPE.test(html)) return null;
  // Only the app's own files (/app/<id>/…): Homey's SDK, on every page, has the name in it too.
  const page = new URL(src);
  const appFolder = page.pathname.split('/').slice(0, 3).join('/');
  const scripts = [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('script[src]')]
    .map((script) => new URL(script.getAttribute('src'), src))
    .filter((url) => url.origin === page.origin && url.pathname.startsWith(`${appFolder}/`));
  const sources = [html, ...await Promise.all(scripts.map((url) => fetchText(url).catch(() => '')))];
  const mentions = (pattern) => sources.some((source) => pattern.test(source));
  return mentions(/hapticFeedback/) && !mentions(NEEDS_ITS_ADDRESS) ? html : null;
}
