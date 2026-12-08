/* Network-first: uusin versio haetaan aina verkosta, välimuistia
   käytetään vain, kun yhteyttä ei ole (offline-käyttö kohteessa). */
const CACHE = "massakostis-v10";
const ASSETS = ["/", "/index.html", "/app.js", "/styles.css", "/lauseet.json", "/manifest.json", "/piirto.js", "/rakmentor-logo.png"];

self.addEventListener("install", event => {
    self.skipWaiting();
    event.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).catch(() => {}));
});

self.addEventListener("activate", event => {
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener("fetch", event => {
    const req = event.request;
    const url = new URL(req.url);
    // Vain oman sivuston GET-pyynnöt; API-kutsut ja R2-kuvat menevät suoraan verkkoon
    if (req.method !== "GET" || url.origin !== self.location.origin) return;
    event.respondWith(
        fetch(req)
            .then(res => {
                const copy = res.clone();
                caches.open(CACHE).then(c => c.put(req, copy));
                return res;
            })
            .catch(() => caches.match(req, { ignoreSearch: true }))
    );
});
