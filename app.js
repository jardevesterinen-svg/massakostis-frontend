/* ==========================================================
   MÄRKÄTILOJEN KOSTEUSKARTOITUS – FRONTEND v8
   Rakmentor Oy
   Ulkoasu ja rakenne samaa perhettä kuin kylpyhuone- ja
   parvekekaidetarkastus. Tallennettavan datan avaimet ovat
   samat kuin v7:ssä, joten vanhat kohteet aukeavat sellaisenaan.
========================================================== */

/* ----------------------------------------------------------
   ASETUKSET
   Tuotanto = massakostis-frontend.pages.dev, kaikki muut osoitteet
   (esim. dev.massakostis-frontend.pages.dev) käyttävät dev-ympäristöä.
---------------------------------------------------------- */

const isDev = window.location.hostname !== "massakostis-frontend.pages.dev";

const PUBLIC_URL = isDev
    ? "https://pub-b2df8ec4cb9c4142a608f7618ac6ec66.r2.dev"
    : "https://pub-9f421e06dc9f4bd49ae0adcf5690c438.r2.dev";

const API_URL = isDev
    ? "https://massakostis-backend-dev-development.up.railway.app"
    : "https://massakostis-backend-production-9111.up.railway.app";

console.log("HOST:", window.location.hostname, "| isDev:", isDev, "| API:", API_URL);

/* ----------------------------------------------------------
   LOMAKKEEN SISÄLTÖ
---------------------------------------------------------- */

// Tarkastuskohteet samassa järjestyksessä kuin raportissa
const OSIOT = [
    { key: "lattian_kosteus", nimi: "Lattian kosteus" },
    { key: "seinien_kosteus", nimi: "Seinien kosteus" },
    { key: "läpiviennit", nimi: "Läpiviennit" },
    { key: "pinnat", nimi: "Pinnat ja saumat" },
    { key: "vesikalusteet", nimi: "Vesikalusteet" },
    { key: "ilmanvaihto", nimi: "Ilmanvaihto" },
    { key: "ovikynnys", nimi: "Ovikynnys" },
    { key: "lattiakaivo", nimi: "Lattiakaivo" },
    { key: "lattiakallistukset", nimi: "Lattiakallistukset" },
    { key: "erillis-wc", nimi: "Erillis-WC", valinnainen: true },
    { key: "sauna", nimi: "Sauna", valinnainen: true },
    { key: "keittiö", nimi: "Keittiö", valinnainen: true }
];

const MATERIAALIT = [
    { field: "materiaalit_lattia_valinta", muu: "materiaalit_lattia_muu", label: "Lattian pintamateriaali",
      options: ["Laatta", "Muovimatto", "Epoksi", "Muu"] },
    { field: "materiaalit_seinat_valinta", muu: "materiaalit_seinat_muu", label: "Seinien pintamateriaali",
      options: ["Laatta", "Muovitapetti", "Maali", "Pelti", "Muu"] },
    { field: "materiaalit_katto_valinta", muu: "materiaalit_katto_muu", label: "Katon pintamateriaali",
      options: ["Betoni", "Kipsilevy", "Paneeli", "Pelti", "Maali", "Muu"] },
    { field: "materiaalit_vesiputket", multi: true, label: "Vesiputket",
      options: ["Uppoasennuksena", "Pintavetoina", "Kupari", "Muovi"] },
    { field: "materiaalit_lampoputket", multi: true, label: "Lämpöputket",
      options: ["Uppoasennuksena", "Pintavetoina", "Teräs", "Kupari"] },
    { field: "pintarakenteiden_ika", label: "Arvioitu pintarakenteiden ikä",
      options: ["0–5 vuotta", "5–10 vuotta", "10–20 vuotta", "20–30 vuotta", "yli 30 vuotta"] }
];

const KOKONAISARVIO = [
    { field: "kayttoika_jaljella", label: "Märkätilan arvioitu jäljellä oleva käyttöikä",
      options: ["> 10 vuotta", "5–10 vuotta", "2–5 vuotta", "< 2 vuotta", "saneerattava", "saneerattava välittömästi"] },
    { field: "kokonaiskunto", label: "Märkätilan kokonaiskuntoluokka", options: ["4", "3", "2", "1"], kl: true }
];

const KL_SELITYS = {
    "4": "Hyvä kunto – ei merkittäviä puutteita.",
    "3": "Vähäisiä puutteita tai kulumaa – ei välitöntä korjaustarvetta.",
    "2": "Selkeitä puutteita – korjaus lähivuosina.",
    "1": "Merkittäviä vaurioita tai kosteusriski – kiireellinen."
};

const EI_TARKASTETTU_SYYT = [
    "Huoneistoon ei päästy.",
    "Asukas ei ollut paikalla.",
    "Huoneistossa on käynnissä remontti.",
    "Asukas kielsi tarkastuksen."
];

/* ----------------------------------------------------------
   TILA
---------------------------------------------------------- */

const state = {
    kohdeId: null,
    raput: [],               // [{rappu, alku, loppu}]
    extraBathrooms: [],      // ["A1-2"] (vanhat kohteet: ["A1-1","A1-2"])
    bathroomCounts: {},      // {"A1": 2}
    huoneistot: [],          // lopullinen lista raportin järjestyksessä
    current: 0,
    kaikkiKohteet: [],
    muutettu: {},            // {kohdeId: ISO-aika} viimeisin muutos
    nimet: {},               // {kohdeId: {nimi, paiva}} metadatasta
    loading: false,
    statusCache: {},
    cur: {},                 // nykyisen huoneiston data (kaikki avaimet säilyvät)
    lauseet: {}
};

/* ----------------------------------------------------------
   APURIT
---------------------------------------------------------- */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function slugify(text) {
    return String(text)
        .toLowerCase()
        .normalize("NFD").replace(/[̀-ͯ]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
}

function debounce(fn, ms) {
    let t;
    const wrapped = (...args) => {
        clearTimeout(t);
        t = setTimeout(() => fn(...args), ms);
    };
    wrapped.flush = (...args) => { clearTimeout(t); return fn(...args); };
    return wrapped;
}

function setSaveStatus(stateName, text) {
    const el = $("#saveStatus");
    el.dataset.state = stateName;
    el.textContent = text;
}

let toastTimer;
function toast(msg, isError = false) {
    const el = $("#toast");
    el.textContent = msg;
    el.classList.toggle("error", isError);
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.hidden = true), 2800);
}

async function api(path, options = {}) {
    const res = await fetch(`${API_URL}${path}`, options);
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
    return res.json();
}

function postJSON(path, body) {
    return api(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
    });
}

function compressImage(file, maxWidth = 1600, quality = 0.75) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        const reader = new FileReader();
        reader.onload = e => (img.src = e.target.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
        img.onload = () => {
            let { width, height } = img;
            const scale = Math.min(1, maxWidth / width);
            width = Math.round(width * scale);
            height = Math.round(height * scale);
            const canvas = document.createElement("canvas");
            canvas.width = width;
            canvas.height = height;
            canvas.getContext("2d").drawImage(img, 0, 0, width, height);
            canvas.toBlob(blob => resolve(blob), "image/jpeg", quality);
        };
        img.onerror = reject;
    });
}

const imageUrl = path => `${PUBLIC_URL}/${path}?t=${Date.now()}`;

function showImageIfExists(imgEl, url, onShown, onMissing) {
    const probe = new Image();
    probe.onload = () => { imgEl.src = url; imgEl.hidden = false; onShown && onShown(); };
    probe.onerror = () => { imgEl.hidden = true; imgEl.removeAttribute("src"); onMissing && onMissing(); };
    probe.src = url;
}

const isTrue = v => v === true || v === "true";
const baseName = apt => apt.replace(/-\d+$/, "");
const tilaNro = apt => (/-(\d+)$/.exec(apt) || [])[1];
const aptOtsikko = apt => tilaNro(apt) ? `${baseName(apt)} · kylpyhuone ${tilaNro(apt)}` : apt;
const lyhenna = (t, n = 95) => t.length > n ? t.slice(0, n - 1) + "…" : t;

/* ==========================================================
   KÄYNNISTYS
========================================================== */

window.addEventListener("load", async () => {
    if (isDev) $("#envBadge").hidden = false;
    try {
        state.lauseet = await (await fetch("lauseet.json")).json();
    } catch (e) {
        console.error("Lauseiden lataus epäonnistui", e);
    }
    buildHuoneistoForm();
    bindTabs();
    bindPerustiedot();
    bindHuoneisto();
    bindRaportti();
    updateKohdeIdInfo();
    haeKohteet();

    if ("serviceWorker" in navigator) {
        navigator.serviceWorker.register("sw.js").catch(() => {});
    }
});

/* ==========================================================
   TABIT
========================================================== */

function bindTabs() {
    $$(".tab").forEach(btn => btn.addEventListener("click", () => openTab(btn.dataset.tab)));
}

async function openTab(name) {
    if (name !== "perustiedot" && !state.kohdeId) {
        toast("Täytä ensin kohteen nimi ja tarkastuspäivä.", true);
        return;
    }
    if (name !== "perustiedot" && !state.huoneistot.length) {
        toast("Lisää ensin huoneistot Perustiedot-välilehdellä.", true);
        return;
    }

    if (!$("#tab-huoneistot").hidden) await saveHuoneisto.flush();

    $$(".tab").forEach(t => t.classList.toggle("active", t.dataset.tab === name));
    $$(".tab-panel").forEach(p => (p.hidden = p.id !== `tab-${name}`));
    window.scrollTo({ top: 0 });

    if (name === "huoneistot") {
        renderAptSelect();
        loadHuoneisto(state.current);
    }
    if (name === "raportti") refreshTilanne();
    if (name === "perustiedot") $("#kohde_haku").dispatchEvent(new Event("input"));
}

/* ==========================================================
   01 PERUSTIEDOT
========================================================== */

const META_FIELDS = {
    tilaaja: {
        etunimi: "tilaaja_etunimi",
        sukunimi: "tilaaja_sukunimi",
        yritys: "tilaaja_yritys",
        sahkoposti: "tilaaja_email",
        puhelin: "tilaaja_puhelin",
        osoite: "tilaaja_osoite",
        postinumero: "tilaaja_postinumero",
        postitoimipaikka: "tilaaja_postitoimipaikka"
    },
    kohde: {
        nimi: "kohde_nimi",
        osoite: "kohde_osoite",
        postinumero: "kohde_postinumero",
        postitoimipaikka: "kohde_postitoimipaikka",
        tarkastaja: "kohde_tarkastaja",
        paiva: "kohde_paiva"
    }
};

function bindPerustiedot() {
    $$("#tab-perustiedot input[id^='tilaaja_'], #tab-perustiedot input[id^='kohde_']").forEach(el => {
        if (el.id === "kohde_haku") return;
        el.addEventListener("input", () => saveMetadata());
    });
    // Kohteen tunnus luodaan vasta, kun nimi-/päiväkenttä on täytetty loppuun
    // (ei jokaisesta näppäilystä uutta kohdetta kuten v7:ssä).
    ["kohde_nimi", "kohde_paiva"].forEach(id => $("#" + id).addEventListener("change", () => {
        if (ensureKohdeId()) saveMetadata();
    }));

    $("#kohde_haku").addEventListener("input", e => {
        const q = e.target.value.toLowerCase();
        renderKohdeLista(state.kaikkiKohteet.filter(k =>
            k.toLowerCase().includes(q) || (state.nimet[k]?.nimi || "").toLowerCase().includes(q)));
    });

    $("#btnUusiKohde").addEventListener("click", resetKohde);
    $("#kansikuva").addEventListener("change", uploadKansikuva);

    $("#btnLisaRappu").addEventListener("click", lisaaRappu);
    ["rappu_nimi", "rappu_alku", "rappu_loppu"].forEach(id =>
        $("#" + id).addEventListener("keydown", e => { if (e.key === "Enter") lisaaRappu(); })
    );
}

/* Kohteen tunnus muodostetaan kerran (nimi + päivä) eikä se muutu myöhemmin. */
function ensureKohdeId() {
    if (state.kohdeId) return state.kohdeId;
    const nimi = $("#kohde_nimi").value.trim();
    const paiva = $("#kohde_paiva").value.trim();
    if (!nimi || !paiva) return null;
    state.kohdeId = `${slugify(nimi)}-${paiva}`;
    updateKohdeIdInfo();
    return state.kohdeId;
}

function updateKohdeIdInfo() {
    $("#kohdeIdInfo").textContent = state.kohdeId
        ? `Kohteen tunnus: ${state.kohdeId} (tunnus ei muutu, vaikka nimeä tai päivää korjataan)`
        : "Uusi kohde tallentuu, kun nimi ja tarkastuspäivä on täytetty.";
}

function collectMetadata() {
    const read = map => Object.fromEntries(
        Object.entries(map).map(([k, id]) => [k, $("#" + id).value])
    );
    return {
        tilaaja: read(META_FIELDS.tilaaja),
        kohde: read(META_FIELDS.kohde),
        raput: state.raput,
        huoneistot: state.huoneistot,
        extraBathrooms: state.extraBathrooms,
        bathroomCounts: state.bathroomCounts
    };
}

const saveMetadata = debounce(async () => {
    if (!state.kohdeId) return;
    setSaveStatus("saving", "Tallennetaan…");
    try {
        await postJSON("/save-metadata", { kohde_id: state.kohdeId, metadata: collectMetadata() });
        setSaveStatus("saved", "Tallennettu");
        merkitseMuutos();
        state.nimet[state.kohdeId] = { nimi: $("#kohde_nimi").value.trim(), paiva: $("#kohde_paiva").value };
        if (!$("#tab-perustiedot").hidden) $("#kohde_haku").dispatchEvent(new Event("input"));
        if (!state.kaikkiKohteet.includes(state.kohdeId)) {
            state.kaikkiKohteet.push(state.kohdeId);
            state.kaikkiKohteet.sort();
        }
    } catch (e) {
        console.error(e);
        setSaveStatus("error", "Tallennus epäonnistui");
    }
}, 600);

function resetKohde() {
    if (state.kohdeId && !confirm("Aloitetaanko uusi kohde? Nykyinen kohde on tallessa ja löytyy haulla.")) return;
    Object.assign(state, {
        kohdeId: null, raput: [], extraBathrooms: [], bathroomCounts: {},
        huoneistot: [], current: 0, statusCache: {}
    });
    $$("#tab-perustiedot input").forEach(el => { if (el.type !== "file") el.value = ""; });
    $("#kansiPreview").hidden = true;
    $("#kansiText").hidden = false;
    renderRaput();
    regenerateHuoneistot(false);
    updateKohdeIdInfo();
    renderKohdeLista(state.kaikkiKohteet);
    setSaveStatus("idle", "Ei muutoksia");
}

/* ---------- Kohdehaku ---------- */

async function haeKohteet() {
    try {
        const data = await api("/list-kohteet");
        state.kaikkiKohteet = data.kohteet || [];
        state.muutettu = data.muutettu || {};
        state.nimet = data.nimet || {};
        renderKohdeLista(state.kaikkiKohteet);
    } catch (e) {
        console.error("Kohdehaku epäonnistui", e);
        $("#kohdeHakulista").innerHTML = '<span class="hint">Kohteiden haku epäonnistui (ei yhteyttä).</span>';
    }
}

function renderKohdeLista(lista) {
    const div = $("#kohdeHakulista");
    div.innerHTML = "";
    if (!lista.length) {
        div.innerHTML = '<span class="hint">Ei kohteita.</span>';
        return;
    }
    // viimeksi muutettu ensin (vanha backend ei kerro muutosaikaa → tarkastuspäivän mukaan)
    const pvm = id => (/(\d{4}-\d{2}-\d{2})$/.exec(id) || [, ""])[1];
    const aika = id => state.muutettu[id] || pvm(id);
    lista.slice().sort((a, b) => aika(b).localeCompare(aika(a)) || a.localeCompare(b)).forEach(id => {
        const b = document.createElement("button");
        b.className = "chip" + (id === state.kohdeId ? " on" : "");
        // näytetään kohteen nimi ja tarkastuspäivä (korjattu nimi näkyy heti), tunnus vain vihjeessä
        const n = state.nimet[id] || {};
        const p = n.paiva || pvm(id);
        b.textContent = (n.nimi || id) + (n.nimi && p ? ` · ${p.split("-").reverse().map(Number).join(".")}` : "");
        const m = state.muutettu[id];
        if (m) {
            const s = document.createElement("small");
            s.className = "chip-time";
            s.textContent = muutosaika(m);
            b.appendChild(s);
        }
        b.title = `Tunnus: ${id}` + (m ? `\nMuutettu ${new Date(m).toLocaleString("fi-FI")}` : "");
        b.addEventListener("click", () => lataaKohde(id));
        div.appendChild(b);
    });
}

function muutosaika(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return "";
    const nyt = new Date();
    const klo = d.toLocaleTimeString("fi-FI", { hour: "2-digit", minute: "2-digit" });
    const paiva = x => x.toDateString();
    if (paiva(d) === paiva(nyt)) return `tänään ${klo}`;
    const eilen = new Date(nyt); eilen.setDate(nyt.getDate() - 1);
    if (paiva(d) === paiva(eilen)) return `eilen ${klo}`;
    return d.toLocaleDateString("fi-FI", d.getFullYear() === nyt.getFullYear()
        ? { day: "numeric", month: "numeric" } : { day: "numeric", month: "numeric", year: "numeric" });
}

// Tallennus siirtää kohteen listan kärkeen (lista päivittyy, kun se seuraavan kerran piirretään)
function merkitseMuutos(id = state.kohdeId) {
    if (id) state.muutettu[id] = new Date().toISOString().replace(/\.\d+Z$/, "Z");
}

async function lataaKohde(id) {
    try {
        const meta = await api(`/get-metadata/${encodeURIComponent(id)}`);
        if (meta.error) throw new Error(meta.error);

        state.kohdeId = id;
        Object.entries(META_FIELDS.tilaaja).forEach(([k, elId]) => ($("#" + elId).value = meta.tilaaja?.[k] || ""));
        Object.entries(META_FIELDS.kohde).forEach(([k, elId]) => ($("#" + elId).value = meta.kohde?.[k] || ""));

        state.raput = meta.raput || [];
        state.extraBathrooms = meta.extraBathrooms || [];
        state.bathroomCounts = meta.bathroomCounts || {};
        state.current = 0;
        state.statusCache = {};

        renderRaput();
        regenerateHuoneistot(false);
        updateKohdeIdInfo();
        renderKohdeLista(state.kaikkiKohteet);

        showImageIfExists($("#kansiPreview"), imageUrl(`kohteet/${id}/kansikuva.jpg`),
            () => ($("#kansiText").hidden = true),
            () => ($("#kansiText").hidden = false));

        setSaveStatus("saved", "Kohde ladattu");
        toast(`Kohde ladattu: ${meta.kohde?.nimi || id}`);
    } catch (e) {
        console.error(e);
        toast("Kohteen lataus epäonnistui", true);
    }
}

/* ---------- Kansikuva ---------- */

async function uploadKansikuva(e) {
    const file = e.target.files[0];
    if (!file) return;
    if (!ensureKohdeId()) {
        toast("Täytä ensin kohteen nimi ja tarkastuspäivä.", true);
        e.target.value = "";
        return;
    }
    const img = $("#kansiPreview");
    img.src = URL.createObjectURL(file);
    img.hidden = false;
    $("#kansiText").hidden = true;

    try {
        setSaveStatus("saving", "Tallennetaan kuvaa…");
        const form = new FormData();
        form.append("kohde_id", state.kohdeId);
        form.append("file", await compressImage(file), "image.jpg");
        await api("/upload-kansikuva", { method: "POST", body: form });
        setSaveStatus("saved", "Kansikuva tallennettu");
        saveMetadata();
    } catch (err) {
        console.error(err);
        setSaveStatus("error", "Kuvan tallennus epäonnistui");
        toast("Kansikuvan tallennus epäonnistui", true);
    }
    e.target.value = "";
}

/* ---------- Raput ja huoneistolista ---------- */

function lisaaRappu() {
    const rappu = $("#rappu_nimi").value.trim();
    const alku = parseInt($("#rappu_alku").value, 10);
    const loppu = parseInt($("#rappu_loppu").value, 10);

    if (!rappu || isNaN(alku) || isNaN(loppu) || alku > loppu) {
        toast("Tarkista porras ja numerot.", true);
        return;
    }
    if (!ensureKohdeId()) {
        toast("Täytä ensin kohteen nimi ja tarkastuspäivä.", true);
        return;
    }
    state.raput.push({ rappu, alku, loppu });
    ["rappu_nimi", "rappu_alku", "rappu_loppu"].forEach(id => ($("#" + id).value = ""));
    $("#rappu_nimi").focus();
    renderRaput();
    regenerateHuoneistot();
}

let rappuSortable = null;
function renderRaput() {
    const c = $("#rappuListaContainer");
    c.innerHTML = "";
    state.raput.forEach((r, idx) => {
        const row = document.createElement("div");
        row.className = "rappu-row";
        row.dataset.index = idx;
        row.innerHTML = `
            <span class="drag-handle" title="Vedä järjestääksesi">&#9776;</span>
            <span class="rappu-name"><b></b><small></small></span>
            <button class="btn btn-outline btn-sm" data-act="edit">Muokkaa</button>
            <button class="btn btn-danger btn-sm" data-act="del">Poista</button>`;
        $(".rappu-name b", row).textContent = `Porras ${r.rappu}`;
        $(".rappu-name small", row).textContent = `${r.rappu}${r.alku}–${r.rappu}${r.loppu}`;
        $("[data-act=edit]", row).addEventListener("click", () => editRappu(idx));
        $("[data-act=del]", row).addEventListener("click", () => deleteRappu(idx));
        c.appendChild(row);
    });

    if (window.Sortable && !rappuSortable) {
        rappuSortable = new Sortable(c, {
            handle: ".drag-handle", animation: 150, delay: 100, delayOnTouchOnly: true,
            onEnd: () => {
                state.raput = $$(".rappu-row", c).map(r => state.raput[+r.dataset.index]);
                renderRaput();
                regenerateHuoneistot();
            }
        });
    }
}

function editRappu(i) {
    const r = state.raput[i];
    const n = prompt("Porras:", r.rappu);
    if (!n) return;
    const a = parseInt(prompt("Alku:", r.alku), 10);
    const l = parseInt(prompt("Loppu:", r.loppu), 10);
    if (isNaN(a) || isNaN(l) || a > l) {
        toast("Virheellinen alku tai loppu.", true);
        return;
    }
    state.raput[i] = { rappu: n.trim(), alku: a, loppu: l };
    renderRaput();
    regenerateHuoneistot();
}

function deleteRappu(i) {
    if (!confirm("Poistetaanko porras? Jo tallennetut huoneistotiedot säilyvät tallessa.")) return;
    state.raput.splice(i, 1);
    renderRaput();
    regenerateHuoneistot();
}

/* Lisäkylpyhuoneet:
   - uusi tapa: A1, A1-2, A1-3 (A1:n tiedot säilyvät)
   - vanhat kohteet (v7): A1 korvautui A1-1, A1-2 → näytetään kuten ennenkin */
function regenerateHuoneistot(save = true) {
    const final = [];
    state.raput.forEach(r => {
        for (let i = r.alku; i <= r.loppu; i++) {
            const b = `${r.rappu}${i}`;
            const extras = state.extraBathrooms
                .filter(e => baseName(e) === b && e !== b)
                .sort((x, y) => parseInt(x.split("-").pop()) - parseInt(y.split("-").pop()));
            const vanhaTapa = extras.includes(`${b}-1`);
            if (vanhaTapa) final.push(...extras);
            else final.push(b, ...extras);
        }
    });

    state.huoneistot = [...new Set(final)];
    if (state.current >= state.huoneistot.length) state.current = 0;

    const list = $("#huoneistoLista");
    list.innerHTML = "";
    if (!state.huoneistot.length) {
        list.innerHTML = '<span class="hint">Ei vielä huoneistoja.</span>';
    } else {
        state.huoneistot.forEach(p => {
            const s = document.createElement("span");
            s.className = "chip";
            s.textContent = p;
            list.appendChild(s);
        });
    }
    if (save) saveMetadata();
}

/* ==========================================================
   02 HUONEISTOT – LOMAKKEEN RAKENNUS
========================================================== */

function buildOptGroup(cfg) {
    const g = document.createElement("div");
    g.className = "opt-group";
    g.dataset.field = cfg.field;
    g.innerHTML = `<span class="label"></span><div class="opts"></div>`;
    $(".label", g).textContent = cfg.label + (cfg.multi ? " (voit valita useita)" : "");
    const opts = $(".opts", g);
    cfg.options.forEach(o => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "opt" + (cfg.kl ? ` opt-kl kl-${o}` : "");
        b.dataset.value = o;
        b.textContent = o;
        b.addEventListener("click", () => {
            if (cfg.multi) {
                const arr = Array.isArray(state.cur[cfg.field]) ? [...state.cur[cfg.field]] : [];
                const i = arr.indexOf(o);
                if (i >= 0) arr.splice(i, 1); else arr.push(o);
                // tallennetaan valinnat aina samassa järjestyksessä
                state.cur[cfg.field] = cfg.options.filter(x => arr.includes(x));
            } else {
                state.cur[cfg.field] = state.cur[cfg.field] === o ? "" : o;
            }
            applyOptGroup(g, cfg);
            onChange();
        });
        opts.appendChild(b);
    });
    if (cfg.muu) {
        const inp = document.createElement("input");
        inp.type = "text";
        inp.className = "opt-muu";
        inp.placeholder = "Mikä muu? (tulostuu raporttiin)";
        inp.hidden = true;
        inp.addEventListener("input", () => { state.cur[cfg.muu] = inp.value; onChange(); });
        g.appendChild(inp);
    }
    if (cfg.kl) g.appendChild(Object.assign(document.createElement("p"), { className: "hint kl-hint" }));
    g._cfg = cfg;
    return g;
}

function applyOptGroup(g, cfg = g._cfg) {
    const v = state.cur[cfg.field];
    const sel = cfg.multi ? (Array.isArray(v) ? v : (v ? String(v).split(",").map(s => s.trim()) : [])) : [v];
    $$(".opt", g).forEach(b => b.classList.toggle("on", sel.includes(b.dataset.value)));
    if (cfg.muu) {
        const inp = $(".opt-muu", g);
        inp.hidden = v !== "Muu";
        inp.value = state.cur[cfg.muu] || "";
    }
    if (cfg.kl) $(".kl-hint", g).textContent = KL_SELITYS[v] || "";
}

function buildHuoneistoForm() {
    MATERIAALIT.forEach(cfg => $("#materiaalit").appendChild(buildOptGroup(cfg)));
    KOKONAISARVIO.forEach(cfg => $("#kokonaisarvio").appendChild(buildOptGroup(cfg)));

    const acc = $("#osiot");
    OSIOT.forEach((o, i) => {
        const item = document.createElement("div");
        item.className = "acc-item";
        item.dataset.osio = o.key;
        item.innerHTML = `
            <button type="button" class="acc-head">
                <span class="acc-num">${String(i + 1).padStart(2, "0")}</span>
                <span class="acc-title"></span>
                <span class="pill pill-huomio" hidden>Huomio</span>
                <span class="pill pill-teksti" hidden>Havaintoja</span>
                <span class="pill pill-kl">KL –</span>
                <span class="acc-chevron"></span>
            </button>
            <div class="acc-body">
                <div class="kl-row">
                    <span class="label">Kuntoluokka</span>
                    <div class="opts">${["4", "3", "2", "1"].map(k =>
                        `<button type="button" class="opt opt-kl kl-${k}" data-kl="${k}">${k}</button>`).join("")}</div>
                    <p class="hint kl-hint"></p>
                </div>
                <label class="check-field">
                    <input type="checkbox" data-huomio>
                    <span class="check-box"></span>
                    <span>Välittömästi huomiota vaativa</span>
                </label>
                ${["havainnot", "toimenpiteet"].map(t => `
                <div class="phrase-row">
                    <span class="label">${t === "havainnot" ? "Havainnot" : "Toimenpiteet"}</span>
                    <select data-lause="${t}"><option value="">+ Lisää valmis lause…</option></select>
                    <textarea data-teksti="${t}" rows="3"></textarea>
                </div>`).join("")}
            </div>`;
        $(".acc-title", item).textContent = o.nimi;
        if (o.valinnainen) {
            const b = document.createElement("span");
            b.className = "badge";
            b.textContent = "valinnainen";
            $(".acc-title", item).appendChild(b);
        }

        $(".acc-head", item).addEventListener("click", () => item.classList.toggle("open"));

        $$("[data-kl]", item).forEach(b => b.addEventListener("click", () => {
            const f = `kuntoluokka__${o.key}`;
            state.cur[f] = state.cur[f] === b.dataset.kl ? "" : b.dataset.kl;
            applyOsio(item);
            onChange();
        }));

        $("[data-huomio]", item).addEventListener("change", e => {
            state.cur[`${o.key}_huomio`] = e.target.checked ? "Kyllä" : "Ei";
            applyOsio(item);
            onChange();
        });

        ["havainnot", "toimenpiteet"].forEach(t => {
            const field = `${o.key}_${t}_textarea`;
            const sel = $(`[data-lause=${t}]`, item);
            const ta = $(`[data-teksti=${t}]`, item);
            ta.placeholder = t === "havainnot" ? "Ei havaittu puutteita" : "Ei toimenpiteitä";
            (state.lauseet[`${o.key}_${t}`] || []).filter(l => l !== "Muu").forEach(l => sel.add(new Option(lyhenna(l), l)));
            sel.addEventListener("change", () => {
                const v = sel.value;
                sel.value = "";
                if (!v || ta.value.includes(v)) return;
                ta.value = (ta.value.trim() ? ta.value.trim() + "\n" : "") + v;
                state.cur[field] = ta.value;
                applyOsio(item);
                onChange();
            });
            ta.addEventListener("input", () => {
                state.cur[field] = ta.value;
                applyOsio(item);
                onChange();
            });
        });
        acc.appendChild(item);
    });
}

// Raportissa kuntoluokka on 4, jos kohteessa ei ole valittua kuntoluokkaa,
// havaintoja, toimenpiteitä eikä huomiota (sama sääntö kuin backendissä).
const KL_OLETUS = "4";

function oletusKL(k, d = state.cur) {
    const osio = OSIOT.find(o => o.key === k);
    if (!osio || osio.valinnainen || d[`kuntoluokka__${k}`] || d[`${k}_huomio`] === "Kyllä") return "";
    const teksti = ["havainnot", "toimenpiteet"].some(t =>
        (d[`${k}_${t}_textarea`] || d[`${k}_${t}_select`] || "").trim());
    return teksti ? "" : KL_OLETUS;
}

function applyOsio(item) {
    const k = item.dataset.osio;
    const d = state.cur;
    const kl = d[`kuntoluokka__${k}`] || "";
    const oletus = oletusKL(k);
    $$("[data-kl]", item).forEach(b => {
        b.classList.toggle("on", b.dataset.kl === kl);
        b.classList.toggle("default", b.dataset.kl === oletus);
    });
    $(".kl-hint", item).textContent = kl ? (KL_SELITYS[kl] || "")
        : oletus ? `Ei havaintoja → raporttiin tulee kuntoluokka ${oletus}. Valitse toinen kuntoluokka tarvittaessa.` : "";
    const pill = $(".pill-kl", item);
    const shown = kl || oletus;
    pill.textContent = shown ? `KL ${shown}` : "KL –";
    pill.className = "pill pill-kl" + (shown ? ` kl-${shown}` : "") + (!kl && oletus ? " pill-oletus" : "");
    pill.title = !kl && oletus ? "Oletus: ei havaintoja" : "";
    const huomio = d[`${k}_huomio`] === "Kyllä";
    $("[data-huomio]", item).checked = huomio;
    $(".pill-huomio", item).hidden = !huomio;
    ["havainnot", "toimenpiteet"].forEach(t => {
        const ta = $(`[data-teksti=${t}]`, item);
        const v = d[`${k}_${t}_textarea`] || d[`${k}_${t}_select`] || "";
        if (document.activeElement !== ta) ta.value = v;
    });
    const teksti = ["havainnot", "toimenpiteet"].some(t => (d[`${k}_${t}_textarea`] || "").trim());
    $(".pill-teksti", item).hidden = !teksti;
}

/* ==========================================================
   02 HUONEISTOT – TOIMINNOT
========================================================== */

function bindHuoneisto() {
    $("#ei_tarkastettu").addEventListener("change", e => {
        state.cur.ei_tarkastettu = e.target.checked;
        applyEiTarkastettu();
        onChange();
    });
    $("#ei_tarkastettu_syy").addEventListener("input", e => {
        state.cur.ei_tarkastettu_syy = e.target.value;
        onChange();
    });
    $("#muukommentti").addEventListener("input", e => {
        state.cur.muukommentti = e.target.value;
        onChange();
    });

    const syySel = $("#syyValinta");
    EI_TARKASTETTU_SYYT.forEach(t => syySel.add(new Option(t, t)));
    syySel.addEventListener("change", () => {
        const v = syySel.value;
        syySel.value = "";
        const ta = $("#ei_tarkastettu_syy");
        if (!v || ta.value.includes(v)) return;
        ta.value = (ta.value.trim() ? ta.value.trim() + " " : "") + v;
        ta.dispatchEvent(new Event("input", { bubbles: true }));
    });

    $$(".photo-slot").forEach(slot => {
        $("input[type=file]", slot).addEventListener("change", e => uploadKuva(slot, e));
        $(".photo-delete", slot).addEventListener("click", () => poistaKuva(slot));
        $(".photo-draw", slot).addEventListener("click", () => avaaPiirto(slot));
    });

    $("#btnAvaaKaikki").addEventListener("click", () => {
        const items = $$("#osiot .acc-item");
        const open = !items.every(i => i.classList.contains("open"));
        items.forEach(i => i.classList.toggle("open", open));
        $("#btnAvaaKaikki").textContent = open ? "Sulje kaikki" : "Avaa kaikki";
    });

    $("#btnKopioiMat").addEventListener("click", kopioiMateriaalit);

    const go = delta => gotoHuoneisto(state.current + delta);
    $("#prevApt").addEventListener("click", () => go(-1));
    $("#nextApt").addEventListener("click", () => go(1));
    $("#prevApt2").addEventListener("click", () => go(-1));
    $("#nextApt2").addEventListener("click", () => go(1));
    $("#aptSelect").addEventListener("change", e => gotoHuoneisto(+e.target.value));

    $("#btnAddTila").addEventListener("click", lisaaKylpyhuone);
    $("#btnDelTila").addEventListener("click", poistaKylpyhuone);
}

function renderHuoneisto() {
    const d = state.cur;
    $("#ei_tarkastettu").checked = isTrue(d.ei_tarkastettu);
    $("#ei_tarkastettu_syy").value = d.ei_tarkastettu_syy || "";
    $("#muukommentti").value = d.muukommentti || "";
    $$(".opt-group").forEach(g => applyOptGroup(g));
    $$("#osiot .acc-item").forEach(applyOsio);
    applyEiTarkastettu();
}

function applyEiTarkastettu() {
    const on = $("#ei_tarkastettu").checked;
    $("#eiTarkastettuSyy").hidden = !on;
    $("#huoneistoForm").classList.toggle("form-disabled", on);
}

function onChange() {
    if (state.loading) return;
    const apt = state.huoneistot[state.current];
    if (!apt) return;
    const data = { ...state.cur };
    localStorage.setItem(pendingKey(apt), JSON.stringify({ data, ts: Date.now() }));
    state.statusCache[apt] = data;
    setSaveStatus("saving", "Tallennetaan…");
    saveHuoneisto();
}

const pendingKey = apt => `pending_${state.kohdeId}_${apt}`;

const saveHuoneisto = debounce(async () => {
    const apt = state.huoneistot[state.current];
    if (!apt || !state.kohdeId) return;
    await syncHuoneisto(apt);
}, 700);

async function syncHuoneisto(apt, kohdeId = state.kohdeId) {
    const key = `pending_${kohdeId}_${apt}`;
    const raw = localStorage.getItem(key);
    if (!raw) return;
    if (!navigator.onLine) {
        setSaveStatus("offline", "Offline – tallennetaan myöhemmin");
        return;
    }
    try {
        const { data, ts } = JSON.parse(raw);
        await postJSON("/upload-data", { kohde_id: kohdeId, huoneisto_slug: slugify(apt), data });
        const now = JSON.parse(localStorage.getItem(key) || "null");
        if (now && now.ts === ts) localStorage.removeItem(key);
        merkitseMuutos(kohdeId);
        setSaveStatus("saved", "Tallennettu");
    } catch (e) {
        console.error(e);
        setSaveStatus("offline", "Ei yhteyttä – tallennetaan myöhemmin");
    }
}

function renderAptSelect() {
    const sel = $("#aptSelect");
    sel.innerHTML = "";
    state.huoneistot.forEach((p, i) => sel.add(new Option(aptOtsikko(p), i)));
    sel.value = state.current;
}

async function gotoHuoneisto(i) {
    if (i < 0 || i >= state.huoneistot.length || i === state.current) return;
    await saveHuoneisto.flush();
    state.current = i;
    loadHuoneisto(i);
    window.scrollTo({ top: 0, behavior: "smooth" });
}

async function fetchHuoneisto(apt) {
    const pending = localStorage.getItem(pendingKey(apt));
    if (pending) {
        syncHuoneisto(apt);
        return JSON.parse(pending).data;
    }
    return api(`/get-apartment/${encodeURIComponent(state.kohdeId)}/${slugify(apt)}`);
}

async function loadHuoneisto(i) {
    const apt = state.huoneistot[i];
    if (!apt) return;

    state.loading = true;
    state.current = i;
    $("#aptSelect").value = i;
    $("#aptCounter").textContent = `${i + 1} / ${state.huoneistot.length}`;
    $("#prevApt").disabled = $("#prevApt2").disabled = i === 0;
    $("#nextApt").disabled = $("#nextApt2").disabled = i === state.huoneistot.length - 1;
    $("#btnDelTila").hidden = !(+tilaNro(apt) >= 2);
    $("#btnKopioiMat").disabled = i === 0;

    state.cur = {};
    renderHuoneisto();
    $$(".photo-slot").forEach(s => setSlotImage(s, null));
    $("#huoneistoForm").classList.add("loading");

    let data = null;
    try {
        data = await fetchHuoneisto(apt);
    } catch (e) {
        console.error(e);
        toast("Huoneiston tietojen haku epäonnistui", true);
    }
    if (state.huoneistot[state.current] !== apt) return; // käyttäjä siirtyi jo eteenpäin

    state.cur = data && !data.error ? data : {};
    state.statusCache[apt] = state.cur;
    renderHuoneisto();
    // Avataan valmiiksi ne kohteet, joissa on jotain täytettyä
    $$("#osiot .acc-item").forEach(item => {
        const k = item.dataset.osio;
        item.classList.toggle("open", !!(state.cur[`kuntoluokka__${k}`] || (state.cur[`${k}_havainnot_textarea`] || "").trim()
            || (state.cur[`${k}_toimenpiteet_textarea`] || "").trim()));
    });
    $("#btnAvaaKaikki").textContent = "Avaa kaikki";
    $("#huoneistoForm").classList.remove("loading");
    loadKuvat(apt);
    updatePhotoBadges();
    state.loading = false;
}

/* ---------- Kopioi materiaalit edellisestä huoneistosta ---------- */

async function kopioiMateriaalit() {
    const prev = state.huoneistot[state.current - 1];
    if (!prev) return;
    let d = state.statusCache[prev];
    if (!d) {
        try { d = await fetchHuoneisto(prev); } catch { d = null; }
    }
    if (!d) { toast("Edellisen huoneiston tietoja ei saatu haettua.", true); return; }
    const keys = MATERIAALIT.flatMap(c => [c.field, c.muu].filter(Boolean));
    if (!keys.some(k => d[k] && (!Array.isArray(d[k]) || d[k].length))) {
        toast(`Huoneistossa ${prev} ei ole materiaalitietoja.`, true);
        return;
    }
    keys.forEach(k => { state.cur[k] = Array.isArray(d[k]) ? [...d[k]] : (d[k] || ""); });
    $$("#materiaalit .opt-group").forEach(g => applyOptGroup(g));
    onChange();
    toast(`Materiaalit kopioitu huoneistosta ${prev}`);
}

/* ---------- Toinen kylpyhuone samaan huoneistoon ---------- */

async function lisaaKylpyhuone() {
    const apt = state.huoneistot[state.current];
    if (!apt) return;
    await saveHuoneisto.flush();

    const base = baseName(apt);
    const olemassa = state.extraBathrooms.filter(e => baseName(e) === base).map(e => +tilaNro(e));
    const count = Math.max(state.bathroomCounts[base] || 1, ...olemassa) + 1;
    const uusi = `${base}-${count}`;
    state.bathroomCounts[base] = count;
    state.extraBathrooms.push(uusi);
    regenerateHuoneistot();
    renderAptSelect();

    toast(`Lisätty: ${aptOtsikko(uusi)}`);
    const idx = state.huoneistot.indexOf(uusi);
    state.current = idx;
    loadHuoneisto(idx);
    window.scrollTo({ top: 0, behavior: "smooth" });
}

async function poistaKylpyhuone() {
    const apt = state.huoneistot[state.current];
    if (!apt || !(+tilaNro(apt) >= 2)) return;
    if (!confirm(`Poistetaanko ${aptOtsikko(apt)} raportilta? Tallennetut tiedot jäävät talteen.`)) return;
    await saveHuoneisto.flush();
    state.extraBathrooms = state.extraBathrooms.filter(e => e !== apt);
    const idx = Math.max(0, state.current - 1);
    regenerateHuoneistot();
    renderAptSelect();
    state.current = Math.min(idx, state.huoneistot.length - 1);
    loadHuoneisto(state.current);
}

/* ---------- Valokuvat (kuva1.jpg / kuva2.jpg) ---------- */

const kuvaPath = (apt, idx) => `kohteet/${state.kohdeId}/huoneistot/${slugify(apt)}/kuva${idx}.jpg`;

function setSlotImage(slot, src) {
    const img = $("img", slot);
    slot.dataset.uploaded = src ? "1" : "0";
    if (src) {
        img.src = src;
        img.hidden = false;
        $(".photo-text", slot).hidden = true;
    } else {
        img.hidden = true;
        img.removeAttribute("src");
        $(".photo-text", slot).hidden = false;
    }
    updatePhotoBadges();
    updatePhotoCount();
}

const merkinnatKey = idx => `kuva${idx}_merkinnat`;

function updatePhotoBadges() {
    $$(".photo-slot").forEach(slot => {
        const m = state.cur[merkinnatKey(slot.dataset.index)];
        $(".photo-badge", slot).hidden = !(slot.dataset.uploaded === "1" && Array.isArray(m) && m.length);
        $(".photo-draw", slot).innerHTML = Array.isArray(m) && m.length ? "&#9998; Muokkaa merkintöjä" : "&#9998; Piirrä merkinnät";
    });
}

function updatePhotoCount() {
    const n = $$(".photo-slot").filter(s => s.dataset.uploaded === "1").length;
    $("#photoCount").textContent = `${n} / 2 kuvaa`;
}

function loadKuvat(apt) {
    $$(".photo-slot").forEach(slot => {
        const url = imageUrl(kuvaPath(apt, slot.dataset.index));
        const probe = new Image();
        probe.onload = () => { if (state.huoneistot[state.current] === apt) setSlotImage(slot, url); };
        probe.src = url;
    });
}

async function uploadKuva(slot, e) {
    const file = e.target.files[0];
    e.target.value = "";
    const apt = state.huoneistot[state.current];
    if (!file || !apt) return;

    const idx = slot.dataset.index;
    const wasUploaded = slot.dataset.uploaded === "1";
    const oldSrc = $("img", slot).src;
    setSlotImage(slot, URL.createObjectURL(file));
    slot.classList.add("uploading");

    try {
        setSaveStatus("saving", "Tallennetaan kuvaa…");
        const form = new FormData();
        form.append("kohde_id", state.kohdeId);
        form.append("huoneisto_slug", slugify(apt));
        form.append("index", idx);
        form.append("file", await compressImage(file), "image.jpg");
        await api("/upload-image", { method: "POST", body: form });
        // uusi kuva → vanhat merkinnät ja alkuperäinen kuva eivät enää koske sitä
        poistaOrig(apt, idx);
        if (state.huoneistot[state.current] === apt && state.cur[merkinnatKey(idx)]) {
            delete state.cur[merkinnatKey(idx)];
            onChange();
        }
        updatePhotoBadges();
        setSaveStatus("saved", "Kuva tallennettu");
    } catch (err) {
        console.error(err);
        toast("Kuvan tallennus epäonnistui. Tarkista yhteys ja yritä uudelleen.", true);
        setSaveStatus("error", "Kuvan tallennus epäonnistui");
        setSlotImage(slot, wasUploaded ? oldSrc : null);
    } finally {
        slot.classList.remove("uploading");
    }
}

async function poistaKuva(slot) {
    const apt = state.huoneistot[state.current];
    if (!apt || slot.dataset.uploaded !== "1") return;
    if (!confirm("Poistetaanko kuva?")) return;
    try {
        const idx = slot.dataset.index;
        await postJSON("/delete-image", { kohdeId: state.kohdeId, huoneisto: slugify(apt), filename: `kuva${idx}.jpg` });
        poistaOrig(apt, idx);
        if (state.cur[merkinnatKey(idx)]) { delete state.cur[merkinnatKey(idx)]; onChange(); }
        setSlotImage(slot, null);
        toast("Kuva poistettu");
    } catch (e) {
        console.error(e);
        toast("Kuvan poisto epäonnistui", true);
    }
}

/* ---------- Piirtotyökalu ----------
   kuvaN.jpg      = raporttiin menevä kuva (merkinnät poltettuna)
   kuvaN_orig.jpg = alkuperäinen kuva ilman merkintöjä
   data: kuvaN_merkinnat = merkinnät vektorimuodossa (muokattavissa) */

function poistaOrig(apt, idx) {
    postJSON("/delete-image", { kohdeId: state.kohdeId, huoneisto: slugify(apt), filename: `kuva${idx}_orig.jpg` })
        .catch(() => {});
}

async function haeKuvaBlob(apt, filename) {
    const res = await fetch(`${API_URL}/get-image/${encodeURIComponent(state.kohdeId)}/${slugify(apt)}/${filename}?t=${Date.now()}`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`${res.status}`);
    return res.blob();
}

function blobToImage(blob) {
    return new Promise((resolve, reject) => {
        const im = new Image();
        im.onload = () => resolve(im);
        im.onerror = reject;
        im.src = URL.createObjectURL(blob);
    });
}

async function uploadKuvaBlob(apt, index, blob) {
    const form = new FormData();
    form.append("kohde_id", state.kohdeId);
    form.append("huoneisto_slug", slugify(apt));
    form.append("index", index);
    form.append("file", blob, "image.jpg");
    await api("/upload-image", { method: "POST", body: form });
}

async function avaaPiirto(slot) {
    const apt = state.huoneistot[state.current];
    const idx = slot.dataset.index;
    if (!apt || slot.dataset.uploaded !== "1") return;
    if (slot.classList.contains("uploading")) { toast("Odota, kuva tallentuu vielä…"); return; }
    if (!navigator.onLine) { toast("Piirtotyökalu tarvitsee verkkoyhteyden.", true); return; }

    slot.classList.add("uploading");
    let base, tarvitseeOrig = false;
    try {
        let blob = await haeKuvaBlob(apt, `kuva${idx}_orig.jpg`);
        if (!blob) {
            blob = await haeKuvaBlob(apt, `kuva${idx}.jpg`);
            tarvitseeOrig = true;
        }
        if (!blob) throw new Error("kuvaa ei löytynyt");
        base = { blob, img: await blobToImage(blob) };
    } catch (e) {
        console.error(e);
        toast("Kuvan avaus piirtotyökaluun epäonnistui.", true);
        return;
    } finally {
        slot.classList.remove("uploading");
    }

    Piirto.open(base.img, state.cur[merkinnatKey(idx)], async (blob, shapes) => {
        setSaveStatus("saving", "Tallennetaan merkintöjä…");
        if (tarvitseeOrig) {
            await uploadKuvaBlob(apt, `${idx}_orig`, base.blob);
            tarvitseeOrig = false;
        }
        await uploadKuvaBlob(apt, idx, blob);
        if (state.huoneistot[state.current] === apt) {
            if (shapes.length) state.cur[merkinnatKey(idx)] = shapes;
            else delete state.cur[merkinnatKey(idx)];
            onChange();
            setSlotImage(slot, URL.createObjectURL(blob));
        }
        setSaveStatus("saved", "Merkinnät tallennettu");
        toast(shapes.length ? "Merkinnät tallennettu raportin kuvaan" : "Merkinnät poistettu kuvasta");
    });
}

/* ==========================================================
   03 RAPORTTI
========================================================== */

function bindRaportti() {
    $("#btnPaivitaTilanne").addEventListener("click", () => refreshTilanne(true));
    $("#btnCreatePdf").addEventListener("click", generatePDF);
    // valinta muistetaan tällä laitteella
    const ppi = $("#pienennaKuvat");
    ppi.checked = localStorage.getItem("pdf_pienenna_kuvat") === "1";
    ppi.addEventListener("change", () => localStorage.setItem("pdf_pienenna_kuvat", ppi.checked ? "1" : "0"));
}

async function fetchAll(force = false) {
    await Promise.all(state.huoneistot.map(async apt => {
        const pending = localStorage.getItem(pendingKey(apt));
        if (pending) { state.statusCache[apt] = JSON.parse(pending).data; return; }
        if (state.statusCache[apt] && !force) return;
        try {
            state.statusCache[apt] = await api(`/get-apartment/${encodeURIComponent(state.kohdeId)}/${slugify(apt)}`);
        } catch {
            state.statusCache[apt] = state.statusCache[apt] || {};
        }
    }));
}

async function refreshTilanne(force = false) {
    const root = $("#tilanne");
    root.innerHTML = '<span class="hint">Haetaan…</span>';
    $("#jakauma").innerHTML = "";
    await fetchAll(force);
    root.innerHTML = "";

    const counts = { "4": 0, "3": 0, "2": 0, "1": 0 };
    let puuttuu = 0, eiTarkLkm = 0;

    state.huoneistot.forEach((apt, i) => {
        const d = state.statusCache[apt] || {};
        const eiTark = isTrue(d.ei_tarkastettu);
        const kl = String(d.kokonaiskunto || "");
        if (counts[kl] !== undefined) counts[kl]++;
        const huomiot = OSIOT.filter(o => d[`${o.key}_huomio`] === "Kyllä").map(o => o.nimi);

        let tila, pill;
        if (eiTark) {
            eiTarkLkm++;
            tila = (d.ei_tarkastettu_syy || "").trim() || "Ei tarkastettu";
            pill = '<span class="pill has">Ei tarkastettu</span>';
        } else if (!kl) {
            puuttuu++;
            const osia = OSIOT.filter(o => d[`kuntoluokka__${o.key}`]).length;
            tila = osia ? `${osia} kohdetta arvioitu – kokonaiskuntoluokka puuttuu` : "Täyttämättä";
            pill = '<span class="pill">Kesken</span>';
        } else {
            tila = [d.kayttoika_jaljella ? `Käyttöikä ${d.kayttoika_jaljella}` : "Käyttöikä puuttuu",
                    huomiot.length ? `Huomio: ${huomiot.join(", ")}` : ""].filter(Boolean).join(" · ");
            pill = `<span class="pill pill-kl kl-${kl}">KL ${kl}</span>`;
        }

        const row = document.createElement("div");
        row.className = "status-row";
        row.innerHTML = `<b></b><span class="muted"></span>${pill}`;
        $("b", row).textContent = apt;
        $(".muted", row).textContent = tila;
        row.title = "Avaa huoneisto";
        row.addEventListener("click", () => { state.current = i; openTab("huoneistot"); });
        root.appendChild(row);
    });

    const max = Math.max(1, ...Object.values(counts));
    $("#jakauma").innerHTML = ["4", "3", "2", "1"].map(k => `
        <div class="jakauma-row"><span class="pill pill-kl kl-${k}">KL ${k}</span>
        <span class="jakauma-bar"><span class="kl-bg-${k}" style="width:${counts[k] / max * 100}%"></span></span>
        <b>${counts[k]}</b></div>`).join("") +
        `<p class="hint">${state.huoneistot.length} huoneistoa · ${eiTarkLkm} ei tarkastettu · ${puuttuu} kesken</p>`;
}

async function generatePDF() {
    if (!state.kohdeId) {
        toast("Täytä ensin kohteen tiedot.", true);
        return;
    }
    await saveHuoneisto.flush();
    for (const apt of state.huoneistot) await syncHuoneisto(apt);
    await saveMetadata.flush();

    const isMobile = window.innerWidth < 768;
    const win = isMobile ? null : window.open("", "_blank");

    $("#pdfOverlay").hidden = false;
    try {
        const ppi = $("#pienennaKuvat").checked ? "?ppi=150" : "";
        const data = await api(`/generate-report/${encodeURIComponent(state.kohdeId)}${ppi}`, { method: "POST" });
        if (!data.url) throw new Error(data.error || "Tuntematon virhe");
        if (data.koko_kt) {
            const koko = data.koko_kt >= 1024 ? `${(data.koko_kt / 1024).toFixed(1).replace(".", ",")} Mt` : `${data.koko_kt} kt`;
            toast(`Raportti valmis (${koko}${data.ppi ? `, kuvat ${data.ppi} ppi` : ""})`);
        }
        const url = data.url + "?t=" + Date.now();
        if (win) win.location.href = url;
        else window.location.href = url;
    } catch (e) {
        console.error(e);
        if (win) win.close();
        toast("Raportin luonti epäonnistui: " + e.message, true);
    } finally {
        $("#pdfOverlay").hidden = true;
    }
}

/* ==========================================================
   SYNKRONOINTI KUN YHTEYS PALAA
========================================================== */

window.addEventListener("online", async () => {
    const keys = Object.keys(localStorage).filter(k => k.startsWith("pending_"));
    for (const k of keys) {
        const rest = k.slice("pending_".length);
        const i = rest.lastIndexOf("_");
        await syncHuoneisto(rest.slice(i + 1), rest.slice(0, i));
    }
    saveMetadata();
});

window.addEventListener("offline", () => setSaveStatus("offline", "Offline"));
