/* SaaraKaam service worker.
 * Today: makes the app installable and shows phone alerts.
 * With a backend: the server sends a Web Push message (free, via VAPID) and this file shows it even
 * when the app and the browser are closed. That is how a worker learns about a booking at no cost.
 * Payload shape: { "title": "New booking request", "body": "Anjali · Dharampeth · tomorrow 10 AM", "url": "/worker?tab=requests" }
 */
const CACHE = "sabkaam-v1";
const OFFLINE = "/offline.html";
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.add(OFFLINE))
      .catch(() => undefined),
  );
  self.skipWaiting();
});
self.addEventListener("activate", (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  ),
);
// Static build files are cached as they are used. Pages go to the network first and fall back to a small offline page.
// API calls and anything with a login are never cached.
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.open(CACHE).then(async (c) => {
        const hit = await c.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) c.put(req, res.clone());
        return res;
      }),
    );
  } else if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).catch(() => caches.match(OFFLINE).then((r) => r || Response.error())),
    );
  }
});

// The page registers this file as /sw.js?api=<backend address>, so the buttons below know where to send the answer.
const API = (() => {
  try {
    return (new URL(self.location.href).searchParams.get("api") || "").replace(/\/$/, "");
  } catch (_) {
    return "";
  }
})();

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (_) {
    data = { title: "SaaraKaam", body: event.data ? event.data.text() : "" };
  }
  const url = typeof data.url === "string" && data.url.startsWith("/") ? data.url : "/";
  if (data.type === "cancel_request") {
    event.waitUntil((async () => {
      const bookingId = typeof data.bookingId === "string" ? data.bookingId : "";
      const tag = typeof data.tag === "string" ? data.tag : (bookingId ? `req-${bookingId}` : "");
      await closeBookingNotification(bookingId, tag);
      // Chrome expects a visible notification for a push event. This silent, immediately-closed
      // notification suppresses the generic background-update alert without requesting sound or vibration.
      await self.registration.showNotification(" ", {
        body: " ",
        tag: tag || "sabkaam-cancel",
        renotify: false,
        silent: true,
        vibrate: [],
        data: { bookingId },
      });
      const transient = await self.registration.getNotifications({ tag: tag || "sabkaam-cancel" });
      for (const notification of transient) notification.close();
    })());
    return;
  }
  const actions = Array.isArray(data.actions)
    ? data.actions.slice(0, 2).map((a) => ({ action: String(a.action), title: String(a.title) }))
    : [];
  const urgent = Boolean(data.urgent);
  event.waitUntil(
    (async () => {
      await self.registration.showNotification(data.title || "SaaraKaam", {
        body: data.body || "",
        icon: "/icon-192.png",
        badge: "/icon-192.png",
        tag: data.tag || "sabkaam",
        renotify: true,
        // A booking request stays on screen until the worker answers it, buzzes in a ring-like pattern and uses the
        // phone's normal alert sound (a web page cannot pick a custom sound for a phone alert).
        requireInteraction: urgent,
        silent: false,
        vibrate: urgent ? [600, 250, 600, 250, 600, 250, 600] : [200, 100, 200],
        actions,
        data: { url, token: data.token || "", bookingId: data.bookingId || "" },
      });
      // If the app is open on this phone, let it ring too (it plays the ring sound until the request is answered).
      if (data.ring) {
        const list = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        for (const c of list) {
          if (c.visibilityState === "visible") c.postMessage({ type: "ring", bookingId: data.bookingId || "" });
        }
      }
    })(),
  );
});

async function answer(token, action) {
  if (!token) throw new Error("This button has expired. Open SaaraKaam to answer.");
  const res = await fetch(`${API}/push/respond`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token, action }),
  });
  let body = {};
  try {
    body = await res.json();
  } catch (_) {
    /* no body */
  }
  if (!res.ok) throw new Error(body.error || "Could not send your answer. Open SaaraKaam to answer.");
  return body;
}

async function closeBookingNotification(bookingId, tag) {
  const notifications = await self.registration.getNotifications(tag ? { tag } : {});
  for (const notification of notifications) {
    const id = notification.data && notification.data.bookingId;
    if (!bookingId || id === bookingId || notification.tag === tag) notification.close();
  }
  const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const client of clients) client.postMessage({ type: "stop", bookingId });
}

self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "stop") {
    const bookingId = typeof data.bookingId === "string" ? data.bookingId : "";
    event.waitUntil(closeBookingNotification(bookingId, bookingId ? `req-${bookingId}` : ""));
  }
});

self.addEventListener("notificationclose", (event) => {
  const data = event.notification.data || {};
  if (!data.bookingId) return;
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of clients) client.postMessage({ type: "stop", bookingId: data.bookingId });
  })());
});

self.addEventListener("notificationclick", (event) => {
  const n = event.notification;
  const d = n.data || {};
  const url = d.url || "/";
  n.close();
  if ((event.action === "accept" || event.action === "decline") && d.token) {
    event.waitUntil(closeBookingNotification(d.bookingId || "", n.tag));
    const accepted = event.action === "accept";
    event.waitUntil(
      answer(d.token, event.action)
        .then(() =>
          self.registration.showNotification(accepted ? "Booking accepted" : "Booking rejected", {
            body: accepted ? "The customer has been told and can pay now. Tap to open it." : "The customer has been told.",
            icon: "/icon-192.png",
            tag: n.tag,
            data: { url },
          }),
        )
        .catch((e) =>
          self.registration.showNotification("Could not answer", {
            body: (e && e.message) || "Open SaaraKaam to answer.",
            icon: "/icon-192.png",
            tag: n.tag,
            requireInteraction: true,
            data: { url },
          }),
        ),
    );
    return;
  }
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ("focus" in client) {
          client.navigate(url);
          return client.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
