// Service worker • CondoLeve (aumente a versão para forçar atualização)
const VERSION = "v113";
const SHELL = `gestao-shell-${VERSION}`;
const RUNTIME = `gestao-runtime-${VERSION}`;
const SHELL_FILES = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./logo-emblema.png", "./logo-nome.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => ![SHELL, RUNTIME].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Nunca interceptar dados/login do Firebase (sempre rede)
  if (/firestore\.googleapis\.com|identitytoolkit|securetoken|firebasestorage|googleapis\.com\/v/.test(url.hostname + url.pathname)) return;
  // Previsão do tempo: sempre da rede (o app guarda a última no próprio aparelho)
  if (/open-meteo\.com$/.test(url.hostname)) return;

  // Páginas: rede primeiro (pega versão nova), cai para o cache se estiver offline
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(SHELL).then((c) => c.put("./index.html", copy));
        return res;
      }).catch(() => caches.match("./index.html", { ignoreSearch: true }))
    );
    return;
  }

  // Scripts, fontes e imagens: cache primeiro e atualiza em segundo plano
  e.respondWith(
    caches.match(req).then((hit) => {
      const net = fetch(req).then((res) => {
        if (res && (res.status === 200 || res.type === "opaque")) {
          const copy = res.clone();
          caches.open(RUNTIME).then((c) => c.put(req, copy));
        }
        return res;
      }).catch(() => hit);
      return hit || net;
    })
  );
});

// Notificações (enviadas pelo leitor do Gmail via Firebase Cloud Messaging)
self.addEventListener("push", (e) => {
  let j = {};
  try { j = e.data ? e.data.json() : {}; } catch (_) { j = { data: { body: e.data ? e.data.text() : "" } }; }
  const d = Object.assign({}, j.notification || {}, j.data || {});
  const title = d.title || "CondoLeve";
  e.waitUntil(self.registration.showNotification(title, {
    body: d.body || "",
    icon: "./icon-192.png",
    badge: "./icon-192.png",
    tag: d.tag || undefined,
    renotify: !!d.tag,
    data: { url: d.url || "./" }
  }));
});

// Tocar na notificação: abre o app na aba certa (ou traz o app aberto para a frente e troca de aba)
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const alvo = new URL((e.notification.data && e.notification.data.url) || "./", self.registration.scope);
  const aba = alvo.searchParams.get("abrir") || "";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cs) => {
    for (const c of cs) {
      if (c.url.startsWith(self.registration.scope) && "focus" in c) { if (aba) c.postMessage({ tipo: "abrir", aba }); return c.focus(); }
    }
    return self.clients.openWindow(alvo.href);
  }));
});
