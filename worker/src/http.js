/**
 * Just enough HTTP to behave like a browser without being one.
 *
 * Vansale turned out to need no browser at all: the login is a plain form,
 * the search is a plain POST, and the export is a plain GET. That removes
 * Playwright, and with it the need for a machine that can run Chrome - which
 * is what made a VPS necessary in the first place.
 */

/** A cookie jar scoped to one host. Session cookies only; nothing is stored. */
export class Session {
  constructor() { this.jar = new Map(); }

  #take(res) {
    // getSetCookie keeps repeated Set-Cookie headers apart, which a plain
    // get() would have joined into one unparseable string.
    const all = res.headers.getSetCookie?.() ?? [];
    for (const line of all) {
      const [pair] = line.split(';');
      const eq = pair.indexOf('=');
      if (eq > 0) this.jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
    }
  }

  get cookieHeader() {
    return [...this.jar].map(([k, v]) => `${k}=${v}`).join('; ');
  }

  async fetch(url, init = {}) {
    const headers = {
      'user-agent': 'kc-fleet-worker',
      'accept-language': 'th,en;q=0.8',
      ...(init.headers ?? {}),
    };
    if (this.jar.size) headers.cookie = this.cookieHeader;

    // redirect:manual so a 302 to the login page is visible as itself rather
    // than arriving as a 200 full of markup that looks like a working page.
    const res = await fetch(url, { ...init, headers, redirect: 'manual' });
    this.#take(res);

    if (res.status >= 300 && res.status < 400) {
      const to = res.headers.get('location');
      if (to && (init.follow ?? 5) > 0) {
        return this.fetch(new URL(to, url).toString(), {
          method: 'GET', headers: init.headers, follow: (init.follow ?? 5) - 1,
        });
      }
    }
    return res;
  }
}

/** The fields of the first form on the page that has a password box. */
export function readLoginForm(html, pageUrl) {
  const forms = html.match(/<form\b[\s\S]*?<\/form>/gi) ?? [];
  for (const form of forms) {
    const inputs = [...form.matchAll(/<input\b([^>]*)>/gi)].map((m) => attrs(m[1]));
    const password = inputs.find((i) => (i.type ?? '').toLowerCase() === 'password');
    if (!password?.name) continue;

    // The text box before the password box is the user name. Going by
    // position rather than by guessing at names, which differ per product.
    const user = inputs
      .slice(0, inputs.indexOf(password))
      .reverse()
      .find((i) => ['text', 'email', undefined, ''].includes((i.type ?? '').toLowerCase()) && i.name);

    if (!user) continue;

    // Hidden fields are carried through untouched: a CSRF token lives here,
    // and dropping it turns a working login into a silent rejection.
    const hidden = Object.fromEntries(
      inputs
        .filter((i) => (i.type ?? '').toLowerCase() === 'hidden' && i.name)
        .map((i) => [i.name, i.value ?? '']),
    );

    const action = /<form\b[^>]*\baction\s*=\s*["']([^"']*)["']/i.exec(form)?.[1] ?? '';
    return {
      action: new URL(action || pageUrl, pageUrl).toString(),
      userField: user.name,
      passField: password.name,
      hidden,
    };
  }
  return null;
}

function attrs(text) {
  const out = {};
  for (const m of text.matchAll(/([a-zA-Z_:][-\w:.]*)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
    out[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? '';
  }
  return out;
}
