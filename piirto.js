/* ==========================================================
   PIIRTOTYÖKALU – merkinnät valokuvan päälle
   (esim. kopot laatat, halkeamat, kosteat alueet)

   Merkinnät tallennetaan vektorimuodossa (koordinaatit 0–1
   suhteessa kuvaan), joten niitä voi muokata myöhemmin.
   Tallennettaessa merkinnät poltetaan kuvaan, joka menee raporttiin.
========================================================== */

const Piirto = (() => {
    const VARIT = [
        { c: "#E3001B", nimi: "Punainen" },
        { c: "#FFD400", nimi: "Keltainen" },
        { c: "#1E6FD9", nimi: "Sininen" },
        { c: "#FFFFFF", nimi: "Valkoinen" }
    ];
    const PAKSUUS = { ohut: 0.004, paksu: 0.008 };   // suhteessa kuvan leveyteen

    let el, canvas, ctx, img, shapes, current, opts, onSave, rect;
    let textBox, textInput, editing = null;   // editing = { index, pt }
    const TEKSTIKOKO = { ohut: 0.042, paksu: 0.06 };    // fonttikoko suhteessa kuvan leveyteen (PDF:ssä n. 10 pt / 15 pt)
    const tool = { t: "rect", c: VARIT[0].c, w: PAKSUUS.paksu, f: false };

    /* ---------- DOM (rakennetaan kerran) ---------- */
    function build() {
        el = document.createElement("div");
        el.className = "piirto";
        el.hidden = true;
        el.innerHTML = `
            <div class="piirto-bar">
                <div class="piirto-group" data-g="tool">
                    <button type="button" data-t="rect" title="Suorakaide">▭<span>Alue</span></button>
                    <button type="button" data-t="ellipse" title="Ellipsi">◯<span>Ellipsi</span></button>
                    <button type="button" data-t="pen" title="Vapaa piirto">✎<span>Kynä</span></button>
                    <button type="button" data-t="arrow" title="Nuoli">➚<span>Nuoli</span></button>
                    <button type="button" data-t="text" title="Teksti – napauta kuvaa">T<span>Teksti</span></button>
                </div>
                <div class="piirto-group" data-g="color">
                    ${VARIT.map(v => `<button type="button" class="swatch" data-c="${v.c}" title="${v.nimi}" style="--sw:${v.c}"></button>`).join("")}
                </div>
                <div class="piirto-group">
                    <button type="button" data-w="ohut" title="Ohut viiva">—<span>Ohut</span></button>
                    <button type="button" data-w="paksu" title="Paksu viiva">━<span>Paksu</span></button>
                    <button type="button" data-f title="Läpikuultava täyttö alueille">▨<span>Täyttö</span></button>
                </div>
                <div class="piirto-group">
                    <button type="button" data-act="undo" title="Kumoa viimeisin">↶<span>Kumoa</span></button>
                    <button type="button" data-act="clear" title="Poista kaikki merkinnät">✕<span>Tyhjennä</span></button>
                </div>
            </div>
            <div class="piirto-stage"><canvas></canvas>
                <div class="piirto-text" hidden>
                    <input type="text" maxlength="60" placeholder="Kirjoita teksti, esim. kopo" enterkeyhint="done">
                    <button type="button" class="btn btn-primary btn-sm" data-act="text-ok">OK</button>
                    <button type="button" class="btn btn-outline btn-sm" data-act="text-del" hidden>Poista</button>
                </div>
            </div>
            <div class="piirto-foot">
                <span class="hint piirto-hint">Vedä kuvan päälle. Tekstin lisäät napauttamalla kuvaa, ja olemassa olevaa tekstiä napauttamalla voit muokata sitä.</span>
                <button type="button" class="btn btn-outline" data-act="cancel">Peruuta</button>
                <button type="button" class="btn btn-primary" data-act="save">Tallenna merkinnät</button>
            </div>`;
        document.body.appendChild(el);
        canvas = el.querySelector("canvas");
        ctx = canvas.getContext("2d");

        el.querySelectorAll("[data-t]").forEach(b => b.addEventListener("click", () => { tool.t = b.dataset.t; syncBar(); }));
        el.querySelectorAll("[data-c]").forEach(b => b.addEventListener("click", () => { tool.c = b.dataset.c; syncBar(); }));
        el.querySelectorAll("[data-w]").forEach(b => b.addEventListener("click", () => { tool.w = PAKSUUS[b.dataset.w]; syncBar(); }));
        el.querySelector("[data-f]").addEventListener("click", () => { tool.f = !tool.f; syncBar(); });
        el.querySelector("[data-act=undo]").addEventListener("click", () => { shapes.pop(); render(); });
        el.querySelector("[data-act=clear]").addEventListener("click", () => {
            if (shapes.length && confirm("Poistetaanko kaikki merkinnät?")) { shapes = []; render(); }
        });
        el.querySelector("[data-act=cancel]").addEventListener("click", () => {
            if (dirty() && !confirm("Hylätäänkö tallentamattomat merkinnät?")) return;
            close();
        });
        el.querySelector("[data-act=save]").addEventListener("click", save);

        textBox = el.querySelector(".piirto-text");
        textInput = textBox.querySelector("input");
        textBox.querySelector("[data-act=text-ok]").addEventListener("click", commitText);
        textBox.querySelector("[data-act=text-del]").addEventListener("click", () => {
            if (editing && editing.index >= 0) shapes.splice(editing.index, 1);
            editing = null;
            textBox.hidden = true;
            render();
        });
        textInput.addEventListener("keydown", e => {
            if (e.key === "Enter") { e.preventDefault(); commitText(); }
            if (e.key === "Escape") { e.preventDefault(); cancelText(); }
        });

        canvas.addEventListener("pointerdown", down);
        canvas.addEventListener("pointermove", move);
        canvas.addEventListener("pointerup", up);
        canvas.addEventListener("pointercancel", up);
        window.addEventListener("resize", () => { if (!el.hidden) layout(); });
        document.addEventListener("keydown", e => {
            if (el.hidden) return;
            if (editing) return;
            if ((e.ctrlKey || e.metaKey) && e.key === "z") { e.preventDefault(); shapes.pop(); render(); }
        });
    }

    function syncBar() {
        el.querySelectorAll("[data-t]").forEach(b => b.classList.toggle("on", b.dataset.t === tool.t));
        el.querySelectorAll("[data-c]").forEach(b => b.classList.toggle("on", b.dataset.c === tool.c));
        el.querySelectorAll("[data-w]").forEach(b => b.classList.toggle("on", PAKSUUS[b.dataset.w] === tool.w));
        el.querySelector("[data-f]").classList.toggle("on", tool.f);
    }

    let alku = "[]";
    const puhdas = arr => JSON.stringify(arr.map(({ _bb, ...s }) => s));
    const dirty = () => puhdas(shapes) !== alku;

    /* ---------- Avaus / sulku ---------- */
    function open(image, existing, saveCb) {
        if (!el) build();
        img = image;
        shapes = JSON.parse(JSON.stringify(existing || []));
        alku = puhdas(shapes);
        onSave = saveCb;
        current = null;
        editing = null;
        if (textBox) textBox.hidden = true;
        el.hidden = false;
        document.body.classList.add("no-scroll");
        syncBar();
        requestAnimationFrame(layout);
    }

    function close() {
        editing = null;
        textBox.hidden = true;
        el.hidden = true;
        document.body.classList.remove("no-scroll");
    }

    function layout() {
        const stage = el.querySelector(".piirto-stage");
        const maxW = stage.clientWidth, maxH = stage.clientHeight;
        const s = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
        const cw = Math.floor(img.naturalWidth * s), ch = Math.floor(img.naturalHeight * s);
        const dpr = window.devicePixelRatio || 1;
        canvas.style.width = cw + "px";
        canvas.style.height = ch + "px";
        canvas.width = Math.round(cw * dpr);
        canvas.height = Math.round(ch * dpr);
        render();
    }

    /* ---------- Piirtäminen ---------- */
    function drawShape(c, s, W, H) {
        const lw = Math.max(1.5, s.w * W);
        c.lineWidth = lw;
        c.strokeStyle = s.c;
        c.fillStyle = s.c;
        c.lineCap = "round";
        c.lineJoin = "round";
        const P = s.pts.map(([x, y]) => [x * W, y * H]);
        if (!P.length) return;

        // tumma reunus vaaleille väreille, jotta merkintä erottuu laattapinnasta
        const varjo = s.c.toUpperCase() === "#FFFFFF" || s.c.toUpperCase() === "#FFD400";
        c.shadowColor = varjo ? "rgba(0,0,0,.55)" : "rgba(0,0,0,.25)";
        c.shadowBlur = lw * 0.8;

        if (s.t === "text") {
            drawText(c, s, W, H);
            return;
        }

        c.beginPath();
        if (s.t === "pen") {
            c.moveTo(...P[0]);
            if (P.length === 1) c.lineTo(P[0][0] + 0.1, P[0][1]);
            for (let i = 1; i < P.length; i++) c.lineTo(...P[i]);
            c.stroke();
        } else {
            const [[x1, y1], [x2, y2]] = [P[0], P[P.length - 1]];
            if (s.t === "rect") {
                c.rect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
            } else if (s.t === "ellipse") {
                c.ellipse((x1 + x2) / 2, (y1 + y2) / 2, Math.abs(x2 - x1) / 2, Math.abs(y2 - y1) / 2, 0, 0, Math.PI * 2);
            } else if (s.t === "arrow") {
                const a = Math.atan2(y2 - y1, x2 - x1);
                const head = Math.max(lw * 4, 12);
                c.moveTo(x1, y1);
                c.lineTo(x2, y2);
                c.stroke();
                c.beginPath();
                c.moveTo(x2, y2);
                c.lineTo(x2 - head * Math.cos(a - 0.45), y2 - head * Math.sin(a - 0.45));
                c.lineTo(x2 - head * Math.cos(a + 0.45), y2 - head * Math.sin(a + 0.45));
                c.closePath();
                c.fill();
                c.shadowBlur = 0;
                return;
            }
            if (s.f) {
                c.save();
                c.shadowBlur = 0;
                c.globalAlpha = 0.28;
                c.fill();
                c.restore();
            }
            c.stroke();
        }
        c.shadowBlur = 0;
    }

    function textFont(s, W) {
        const px = Math.max(12, (s.s || TEKSTIKOKO.paksu) * W);
        return { px, font: `bold ${px}px "Atkinson Hyperlegible", Arial, sans-serif` };
    }

    /* Teksti: ääriviiva vastavärillä, jotta se erottuu kaikilta pinnoilta.
       Piste = tekstin vasen yläkulma. */
    function drawText(c, s, W, H) {
        const { px, font } = textFont(s, W);
        const [x, y] = [s.pts[0][0] * W, s.pts[0][1] * H];
        c.save();
        c.shadowBlur = 0;
        c.font = font;
        c.textBaseline = "top";
        const vaalea = ["#FFFFFF", "#FFD400"].includes(s.c.toUpperCase());
        c.lineJoin = "round";
        c.lineWidth = px * 0.22;
        c.strokeStyle = vaalea ? "rgba(0,0,0,.85)" : "rgba(255,255,255,.95)";
        c.strokeText(s.text, x, y);
        c.fillStyle = s.c;
        c.fillText(s.text, x, y);
        s._bb = [x / W, y / H, (x + c.measureText(s.text).width) / W, (y + px * 1.15) / H];
        c.restore();
    }

    function hitText(p) {
        for (let i = shapes.length - 1; i >= 0; i--) {
            const s = shapes[i];
            if (s.t !== "text" || !s._bb) continue;
            const [x1, y1, x2, y2] = s._bb, m = 0.01;
            if (p[0] >= x1 - m && p[0] <= x2 + m && p[1] >= y1 - m && p[1] <= y2 + m) return i;
        }
        return -1;
    }

    function startText(p) {
        const i = hitText(p);
        editing = { index: i, pt: i >= 0 ? shapes[i].pts[0] : p };
        textInput.value = i >= 0 ? shapes[i].text : "";
        textBox.querySelector("[data-act=text-del]").hidden = i < 0;
        // syöttökenttä napautuskohtaan (pysyy kuvan sisällä)
        const stage = el.querySelector(".piirto-stage").getBoundingClientRect();
        const r = canvas.getBoundingClientRect();
        textBox.hidden = false;
        const bw = textBox.offsetWidth, bh = textBox.offsetHeight;
        const left = Math.min(Math.max(r.left + editing.pt[0] * r.width - stage.left, 8), stage.width - bw - 8);
        const top = Math.min(Math.max(r.top + editing.pt[1] * r.height - stage.top - bh - 8, 8), stage.height - bh - 8);
        textBox.style.left = left + "px";
        textBox.style.top = top + "px";
        textInput.focus();
        textInput.select();
    }

    function commitText() {
        if (!editing) return;
        const t = textInput.value.trim();
        if (editing.index >= 0) {
            if (t) shapes[editing.index].text = t;
            else shapes.splice(editing.index, 1);
        } else if (t) {
            shapes.push({ t: "text", c: tool.c, s: tool.w === PAKSUUS.ohut ? TEKSTIKOKO.ohut : TEKSTIKOKO.paksu,
                          pts: [[+editing.pt[0].toFixed(4), +editing.pt[1].toFixed(4)]], text: t });
        }
        editing = null;
        textBox.hidden = true;
        textInput.blur();
        render();
    }

    function cancelText() {
        editing = null;
        textBox.hidden = true;
        render();
    }

    function render() {
        const W = canvas.width, H = canvas.height;
        ctx.clearRect(0, 0, W, H);
        ctx.drawImage(img, 0, 0, W, H);
        shapes.concat(current ? [current] : []).forEach(s => drawShape(ctx, s, W, H));
        el.querySelector("[data-act=undo]").disabled = !shapes.length;
    }

    /* ---------- Osoitin (hiiri, kosketus, kynä) ---------- */
    function pos(e) {
        return [
            Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
            Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height))
        ];
    }

    function down(e) {
        if (current) return;   // toinen sormi (zoomaus tms.) ei aloita uutta merkintää
        rect = canvas.getBoundingClientRect();
        const p = pos(e);
        if (editing) { commitText(); return; }        // napautus muualle hyväksyy kirjoitetun tekstin
        if (tool.t === "text") { e.preventDefault(); startText(p); return; }
        canvas.setPointerCapture(e.pointerId);
        current = { t: tool.t, c: tool.c, w: tool.w, f: tool.f && (tool.t === "rect" || tool.t === "ellipse"), pts: [p, p] };
        if (tool.t === "pen") current.pts = [p];
        current._id = e.pointerId;
        render();
    }

    function move(e) {
        if (!current || e.pointerId !== current._id) return;
        const p = pos(e);
        if (current.t === "pen") {
            const last = current.pts[current.pts.length - 1];
            if (Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.003) current.pts.push(p);
        } else {
            current.pts[1] = p;
        }
        render();
    }

    function up(e) {
        if (!current || e.pointerId !== current._id) return;
        const s = current;
        current = null;
        delete s._id;
        const [a, b] = [s.pts[0], s.pts[s.pts.length - 1]];
        const liianPieni = s.t !== "pen" && Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.015;
        if (!liianPieni) {
            s.pts = s.pts.map(([x, y]) => [+x.toFixed(4), +y.toFixed(4)]);
            shapes.push(s);
        }
        render();
    }

    /* ---------- Tallennus: merkinnät poltetaan täysikokoiseen kuvaan ---------- */
    async function save() {
        if (editing) commitText();
        const btn = el.querySelector("[data-act=save]");
        btn.disabled = true;
        try {
            const W = img.naturalWidth, H = img.naturalHeight;
            const out = document.createElement("canvas");
            out.width = W;
            out.height = H;
            const c = out.getContext("2d");
            c.drawImage(img, 0, 0, W, H);
            shapes.forEach(s => drawShape(c, s, W, H));
            const blob = await new Promise(r => out.toBlob(r, "image/jpeg", 0.85));
            await onSave(blob, shapes.map(({ _bb, ...s }) => s));
            close();
        } catch (err) {
            console.error(err);
            alert("Merkintöjen tallennus epäonnistui. Tarkista yhteys ja yritä uudelleen.");
        } finally {
            btn.disabled = false;
        }
    }

    return { open };
})();
