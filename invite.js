// The invite page. The token is after # in the link, so the server hosting this page never sees
// it. The page hands it to the app and keeps no record of it. It also asks the app's own server
// for a glimpse of any note with the invite, sending it nothing but the token.

import { server } from "./config.js";

// Must match _token in app/lib/core/deep_links.dart. A test checks they stay the same.
const tokenPattern = /^[A-Za-z0-9_-]{20,}$/;

// Characters that show as nothing, which chat apps and keyboards can add to a link.
// Must match _invisible in app/lib/core/deep_links.dart. A test checks they stay the same.
const invisible = /[\u00AD\u180E\u200B-\u200D\u2060\uFEFF]/g;

/** The token in the page's #, or null if there isn't a valid one. Invisible characters, as typed
 * or as the browser encodes them, are ignored; nothing else is forgiven. */
export function tokenFrom(hash) {
  let token = hash.startsWith("#") ? hash.slice(1) : "";
  try {
    token = decodeURIComponent(token);
  } catch {
    // Broken encoding is left as it is, and fails the check below.
  }
  token = token.replace(invisible, "");
  return tokenPattern.test(token) ? token : null;
}

/** The link that opens the app on this invite. */
export function appLink(token) {
  return `privatecircle://open/i/${token}`;
}

/** Where each phone gets the app. Empty until there is somewhere, and then only Copy is offered. */
export const stores = {
  android: "https://play.google.com/apps/internaltest/4699353918281410718",
  ios: "https://testflight.apple.com/join/xfTKx3uf",
};

/** The kind of phone, from the browser's own description of itself. */
export function platformOf(userAgent) {
  if (/android/i.test(userAgent)) return "android";
  if (/iphone|ipad|ipod/i.test(userAgent)) return "ios";
  return "other";
}

/** Copies the invite, then goes to the store. False, going nowhere, if it can't be copied. */
export async function getApp(copyText, go, link, storeUrl) {
  try {
    await copyText(link);
  } catch {
    return false;
  }
  go(storeUrl);
  return true;
}

/**
 * A glimpse of the invite's note: who it's from, its first line and its tiny picture. Null when
 * there's no server set, no note, or no answer, so the page works just as it would without one.
 */
export async function glimpseOf(token, server, fetchFn) {
  if (!server.url) return null;
  try {
    const response = await fetchFn(`${server.url}/rest/v1/rpc/preview_invite`, {
      method: "POST",
      headers: {
        apikey: server.key,
        Authorization: `Bearer ${server.key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_token: token }),
      referrerPolicy: "no-referrer",
    });
    if (!response.ok) return null;
    const [row] = await response.json();
    if (!row?.has_note) return null;
    return {
      name: row.inviter_name ?? null,
      line: row.glimpse_line ?? null,
      picture: row.glimpse ? `data:image/jpeg;base64,${row.glimpse}` : null,
    };
  } catch {
    return null;
  }
}

// Text only, never markup: the name and line are written by people.
function showGlimpse(glimpse) {
  if (!glimpse) return;
  if (glimpse.name) document.getElementById("heading").textContent = `${glimpse.name} wrote you something`;
  if (!glimpse.picture && !glimpse.line) return;
  const picture = document.getElementById("glimpse-picture");
  if (glimpse.picture) picture.src = glimpse.picture;
  picture.hidden = !glimpse.picture;
  const line = document.getElementById("glimpse-line");
  line.textContent = glimpse.line ? `“${glimpse.line}”` : "";
  line.hidden = !glimpse.line;
  show("glimpse");
}

function show(id) {
  document.getElementById(id).hidden = false;
}

function setUp() {
  const token = tokenFrom(location.hash);
  if (!token) {
    show("broken");
    return;
  }

  show("invite");
  document.getElementById("open").href = appLink(token);
  glimpseOf(token, server, (url, init) => fetch(url, init)).then(showGlimpse);

  const platform = platformOf(navigator.userAgent);
  const store = stores[platform] ?? "";
  const main = document.getElementById("main");
  const note = document.getElementById("note");
  const copyText = (text) => navigator.clipboard.writeText(text);

  if (store) {
    main.textContent = "Get Diary of Ten";
    note.textContent = "We'll copy your invite, so the app can pick it up.";
    document.getElementById("store").href = store;
    main.addEventListener("click", async () => {
      const went = await getApp(copyText, (url) => location.assign(url), location.href, store);
      if (went) return;
      main.hidden = true;
      note.textContent =
        "We couldn't copy your invite. Get the app, then come back and tap “Open the app” below.";
      document.getElementById("store").hidden = false;
    });
  } else {
    main.textContent = "Copy the invite";
    note.textContent = platform === "other"
      ? "Open this link on your phone, or copy it there."
      : "Then ask the person who invited you how to get the app.";
    main.addEventListener("click", async () => {
      try {
        await copyText(location.href);
        main.textContent = "Copied";
      } catch {
        note.textContent = "We couldn't copy it. Copy the address from the address bar instead.";
      }
    });
  }
  if (platform === "other") document.getElementById("have").hidden = true;
}

if (typeof document !== "undefined") setUp();
