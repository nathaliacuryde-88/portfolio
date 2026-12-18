/* =====================================================================
   RECHNUNG — invoice generator
   Everything lives in localStorage (key below): profile, clients, invoices.
   Nothing personal (IBAN, Steuernummer…) is stored in the repository.
   PDF = browser print → "Als PDF speichern" (A4, margins none).
   ===================================================================== */
(() => {
  const KEY = "nc-rechnung-v1";
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  /* ---------- defaults ---------- */
  const DEFAULT_PROFILE = {
    name: "Nathalia Cury",
    address: "Böblinger Str. 121\n70199 Stuttgart",
    email: "nathaliacuryde@gmail.com",
    phone: "+49 176 7015644",
    web: "",
    taxId: "",
    vatId: "",
    bank: "",
    holder: "Nathalia Cury",
    iban: "",
    bic: "",
    thanks: "Vielen Dank für die Zusammenarbeit!",
  };

  const uid = () => Math.random().toString(36).slice(2, 10);
  const today = () => new Date().toISOString().slice(0, 10);

  const blankInvoice = (number) => ({
    id: uid(),
    number,
    date: today(),
    periodFrom: "",
    periodTo: today(),
    dueDays: 14,
    vatMode: "kur",
    client: { name: "", contact: "", address: "", vatId: "" },
    items: [{ id: uid(), desc: "", detail: "", qty: "1", unit: "Std.", price: "" }],
    note: "",
  });

  const firstInvoice = () => ({
    ...blankInvoice("2026-001"),
    date: "2026-12-18",
    periodFrom: "2026-10-15",
    periodTo: "2026-12-18",
    client: { name: "", contact: "Dirk", address: "", vatId: "" },
    items: [
      { id: uid(), desc: "Design- und Kreativleistungen – Projektarbeit", detail: "", qty: "13,25", unit: "Std.", price: "85,00" },
      { id: uid(), desc: "Zusätzliche Claude-Kosten (Dezember 2026)", detail: "", qty: "1", unit: "", price: "45,00" },
    ],
  });

  /* ---------- state ---------- */
  let state;
  try { state = JSON.parse(localStorage.getItem(KEY)); } catch { state = null; }
  if (!state || !Array.isArray(state.invoices) || !state.invoices.length) {
    const inv = firstInvoice();
    state = { profile: { ...DEFAULT_PROFILE }, clients: [], invoices: [inv], currentId: inv.id };
  }
  state.profile = { ...DEFAULT_PROFILE, ...state.profile };
  state.clients = state.clients || [];

  const cur = () => state.invoices.find((i) => i.id === state.currentId) || state.invoices[0];
  let saveT;
  const save = () => { clearTimeout(saveT); saveT = setTimeout(() => localStorage.setItem(KEY, JSON.stringify(state)), 150); };

  /* ---------- formatting ---------- */
  const parseNum = (v) => {
    if (typeof v === "number") return v;
    let s = String(v || "").trim().replace(/\s|€/g, "");
    if (!s) return 0;
    if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
    const n = parseFloat(s);
    return Number.isFinite(n) ? n : 0;
  };
  const eur = (n) => new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(n);
  const qtyFmt = (n) => new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 }).format(n);
  const dateFmt = (iso) => {
    if (!iso) return "";
    const [y, m, d] = iso.split("-");
    return `${d}.${m}.${y}`;
  };
  const addDays = (iso, days) => {
    if (!iso) return "";
    const d = new Date(iso + "T12:00:00");
    d.setDate(d.getDate() + (parseInt(days, 10) || 0));
    return d.toISOString().slice(0, 10);
  };
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const ph = (v, label) => (String(v || "").trim() ? esc(v) : `<span class="ph">[${label}]</span>`);
  const ibanFmt = (s) => String(s || "").replace(/\s+/g, "").toUpperCase().replace(/(.{4})/g, "$1 ").trim();

  const totals = (inv) => {
    const net = inv.items.reduce((s, it) => s + Math.round(parseNum(it.qty) * parseNum(it.price) * 100), 0) / 100;
    const rate = inv.vatMode === "kur" ? 0 : parseInt(inv.vatMode, 10) / 100;
    const vat = Math.round(net * rate * 100) / 100;
    return { net, vat, gross: Math.round((net + vat) * 100) / 100, rate };
  };

  /* ---------- sheet ---------- */
  function renderSheet() {
    const p = state.profile, inv = cur(), t = totals(inv), c = inv.client;
    const nameLines = esc(p.name).split(" ");
    const period = inv.periodFrom && inv.periodTo && inv.periodFrom !== inv.periodTo
      ? `${dateFmt(inv.periodFrom)} – ${dateFmt(inv.periodTo)}`
      : dateFmt(inv.periodTo || inv.periodFrom);

    const rows = inv.items.map((it, i) => {
      const q = parseNum(it.qty), pr = parseNum(it.price);
      return `<tr>
        <td class="pos">${String(i + 1).padStart(2, "0")}</td>
        <td>${ph(it.desc, "Beschreibung")}${it.detail ? `<small class="pre">${esc(it.detail)}</small>` : ""}</td>
        <td class="num">${qtyFmt(q)}${it.unit ? " " + esc(it.unit) : ""}</td>
        <td class="num">${eur(pr)}</td>
        <td class="num">${eur(Math.round(q * pr * 100) / 100)}</td>
      </tr>`;
    }).join("");

    const totalsHtml = inv.vatMode === "kur"
      ? `<div class="tr"><span>Gesamtbetrag</span><span class="num">${eur(t.net)}</span></div>
         <div class="tr"><span>Umsatzsteuer</span><span class="num">${eur(0)}</span></div>`
      : `<div class="tr"><span>Nettobetrag</span><span class="num">${eur(t.net)}</span></div>
         <div class="tr"><span>Umsatzsteuer ${inv.vatMode} %</span><span class="num">${eur(t.vat)}</span></div>`;

    $("#sheet").innerHTML = `
      <div class="cols s-head">
        <div class="name">${nameLines.join("<br>")}</div>
        <div class="email">${esc(p.email).replace("@", "@<wbr>")}</div>
        <div>${esc(p.phone)}${p.web ? `<br>${esc(p.web)}` : ""}</div>
        <div class="pre">${esc(p.address)}</div>
      </div>

      <div class="cols s-title">
        <div class="title">Rechnung<br>Nr. ${ph(inv.number, "Nr.")}</div>
        <dl class="meta" style="grid-column: 3 / span 2">
          <dt>Rechnungsdatum</dt><dd>${ph(dateFmt(inv.date), "Datum")}</dd>
          <dt>Leistungszeitraum</dt><dd>${ph(period, "Zeitraum")}</dd>
          <dt>Steuernummer</dt><dd>${ph(p.taxId, "Steuernummer")}</dd>
          ${p.vatId ? `<dt>USt-IdNr.</dt><dd>${esc(p.vatId)}</dd>` : ""}
        </dl>
      </div>

      <section class="cols s-sec">
        <div class="lbl">Rechnungs-<br>empfänger</div>
        <div class="c2">
          <p><strong>${ph(c.name, "Name / Firma")}</strong>${c.contact ? `<br>${esc(c.contact)}` : ""}</p>
          <p class="pre">${ph(c.address, "Adresse")}</p>
        </div>
        <div class="c3">${c.vatId ? `<span class="mute">USt-IdNr.</span><br>${esc(c.vatId)}` : ""}</div>
      </section>

      <section class="cols s-sec">
        <div class="lbl">Leistungs-<br>beschreibung</div>
        <div class="c24">
          <table class="tbl">
            <thead><tr><th class="pos">Pos.</th><th>Beschreibung</th><th class="num">Menge</th><th class="num">Einzelpreis</th><th class="num">Gesamt</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
          <div class="totals">
            ${totalsHtml}
            <div class="tr grand"><span>Rechnungsbetrag</span><span class="num amt">${eur(t.gross)}</span></div>
          </div>
          ${inv.vatMode === "kur" ? `<p class="vat-note">Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.</p>` : ""}
          ${inv.note ? `<p class="note pre">${esc(inv.note)}</p>` : ""}
        </div>
      </section>

      <section class="cols s-sec">
        <div class="lbl">Zahlungs-<br>informationen</div>
        <div class="c2">Zahlbar innerhalb von ${parseInt(inv.dueDays, 10) || 0} Tagen nach Rechnungserhalt${inv.date ? `, spätestens bis ${dateFmt(addDays(inv.date, inv.dueDays))}` : ""}.</div>
        <div class="c3"><span class="mute">Kontoinhaber</span><br>${ph(p.holder, "Kontoinhaber")}${p.bank ? `<br><span class="mute">Bank</span><br>${esc(p.bank)}` : ""}</div>
        <div class="c4"><span class="mute">IBAN</span><br>${ph(ibanFmt(p.iban), "IBAN")}${p.bic ? `<br><span class="mute">BIC</span><br>${esc(p.bic)}` : ""}</div>
      </section>

      <footer class="s-foot">
        <div class="cols"><div class="thanks">${esc(p.thanks)}</div></div>
        <div class="cols fine">
          <div>${esc(p.name)}</div>
          <div>${esc(String(p.address).replace(/\n/g, ", "))}</div>
          <div>${p.taxId ? "St.-Nr. " + esc(p.taxId) : ""}</div>
          <div>Rechnung ${esc(inv.number)}</div>
        </div>
      </footer>`;
    fit();
  }

  /* ---------- scale preview to the stage ---------- */
  function fit() {
    const stage = $("#stage"), wrap = $("#sheet-wrap"), sheet = $("#sheet");
    const avail = stage.clientWidth - 64;
    const w = sheet.offsetWidth, h = sheet.offsetHeight;
    const s = Math.min(1.25, avail / w);
    wrap.style.transform = `scale(${s})`;
    wrap.style.width = w + "px";
    wrap.style.height = h + "px";
    wrap.style.marginBottom = (h * s - h) + "px";
  }
  new ResizeObserver(fit).observe($("#stage"));

  /* ---------- form binding ---------- */
  const getPath = (obj, path) => path.split(".").reduce((o, k) => (o ? o[k] : undefined), obj);
  const setPath = (obj, path, v) => { const ks = path.split("."); const last = ks.pop(); ks.reduce((o, k) => (o[k] ??= {}), obj)[last] = v; };

  function fillForm() {
    const inv = cur();
    $$("[data-f]").forEach((el) => { el.value = getPath(inv, el.dataset.f) ?? ""; });
    $$("[data-p]").forEach((el) => { el.value = state.profile[el.dataset.p] ?? ""; });
    renderItems();
    renderArchive();
    renderClients();
    renderSheet();
  }

  document.addEventListener("input", (e) => {
    const el = e.target;
    if (el.dataset.f) { setPath(cur(), el.dataset.f, el.value); }
    else if (el.dataset.p) { state.profile[el.dataset.p] = el.value; }
    else if (el.dataset.i) {
      const it = cur().items.find((x) => x.id === el.closest(".item").dataset.id);
      if (it) it[el.dataset.i] = el.value;
    } else return;
    save();
    renderSheet();
    if (el.dataset.f === "number" || el.dataset.f?.startsWith("client") || el.dataset.i) renderArchive();
  });
  document.addEventListener("change", (e) => { if (e.target.matches("select[data-f]")) e.target.dispatchEvent(new Event("input", { bubbles: true })); });

  /* ---------- items ---------- */
  function renderItems() {
    $("#items").innerHTML = cur().items.map((it, i) => `
      <div class="item" data-id="${it.id}">
        <div class="item__tools">
          <button data-act="up" title="nach oben">↑</button>
          <button data-act="down" title="nach unten">↓</button>
          <button data-act="rm" title="entfernen">×</button>
        </div>
        <label>Pos. ${i + 1} · Beschreibung<input data-i="desc" value="${esc(it.desc)}" /></label>
        <label>Detail (optional)<input data-i="detail" value="${esc(it.detail)}" /></label>
        <div class="item__grid">
          <label>Menge<input data-i="qty" inputmode="decimal" value="${esc(it.qty)}" /></label>
          <label>Einheit<input data-i="unit" list="units" value="${esc(it.unit)}" /></label>
          <label>Einzelpreis €<input data-i="price" inputmode="decimal" value="${esc(it.price)}" /></label>
        </div>
      </div>`).join("") +
      `<datalist id="units"><option value="Std."><option value="Tag"><option value="Stk."><option value="Pauschal"></datalist>`;
  }
  $("#items").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-act]"); if (!b) return;
    const items = cur().items, i = items.findIndex((x) => x.id === b.closest(".item").dataset.id);
    if (b.dataset.act === "rm") { if (items.length > 1) items.splice(i, 1); else toast("Mindestens eine Position"); }
    if (b.dataset.act === "up" && i > 0) [items[i - 1], items[i]] = [items[i], items[i - 1]];
    if (b.dataset.act === "down" && i < items.length - 1) [items[i + 1], items[i]] = [items[i], items[i + 1]];
    save(); renderItems(); renderSheet(); renderArchive();
  });
  $("#btn-add-item").onclick = () => {
    cur().items.push({ id: uid(), desc: "", detail: "", qty: "1", unit: "Std.", price: "" });
    save(); renderItems(); renderSheet();
    $$("#items .item").pop()?.querySelector("input")?.focus();
  };

  /* ---------- archive ---------- */
  function nextNumber() {
    const y = new Date().getFullYear();
    const max = state.invoices.reduce((m, i) => {
      const r = String(i.number).match(new RegExp(`^${y}-(\\d+)$`));
      return r ? Math.max(m, parseInt(r[1], 10)) : m;
    }, 0);
    return `${y}-${String(max + 1).padStart(3, "0")}`;
  }
  function renderArchive() {
    const list = [...state.invoices].sort((a, b) => String(b.number).localeCompare(String(a.number)));
    $("#archive").innerHTML = list.map((i) => `
      <li data-id="${i.id}" class="${i.id === state.currentId ? "on" : ""}">
        <span class="a-no">${esc(i.number || "—")}</span>
        <span class="a-client">${esc(i.client?.name || i.client?.contact || "ohne Empfänger")}</span>
        <span class="a-sum">${eur(totals(i).gross)}</span>
      </li>`).join("");
    $("#arch-count").textContent = state.invoices.length;
  }
  $("#archive").addEventListener("click", (e) => {
    const li = e.target.closest("li"); if (!li) return;
    state.currentId = li.dataset.id; save(); fillForm();
  });
  $("#btn-new").onclick = () => {
    const prev = cur();
    const inv = blankInvoice(nextNumber());
    inv.vatMode = prev.vatMode; inv.dueDays = prev.dueDays;
    state.invoices.push(inv); state.currentId = inv.id; save(); fillForm(); toast(`Rechnung ${inv.number} angelegt`);
  };
  $("#btn-dup").onclick = () => {
    const src = cur();
    const inv = JSON.parse(JSON.stringify(src));
    Object.assign(inv, { id: uid(), number: nextNumber(), date: today() });
    inv.items.forEach((it) => (it.id = uid()));
    state.invoices.push(inv); state.currentId = inv.id; save(); fillForm(); toast(`Kopie als ${inv.number}`);
  };
  $("#btn-del").onclick = () => {
    const inv = cur();
    if (!confirm(`Rechnung ${inv.number} löschen?`)) return;
    state.invoices = state.invoices.filter((i) => i.id !== inv.id);
    if (!state.invoices.length) state.invoices.push(blankInvoice(nextNumber()));
    state.currentId = state.invoices[state.invoices.length - 1].id;
    save(); fillForm();
  };

  /* ---------- clients ---------- */
  function renderClients() {
    $("#client-pick").innerHTML = `<option value="">— auswählen —</option>` +
      state.clients.map((c, i) => `<option value="${i}">${esc(c.name || c.contact)}</option>`).join("");
  }
  $("#client-pick").addEventListener("change", (e) => {
    const c = state.clients[e.target.value]; if (!c) return;
    cur().client = { ...c }; save(); fillForm();
  });
  $("#btn-save-client").onclick = () => {
    const c = { ...cur().client };
    if (!c.name && !c.contact) return toast("Erst einen Namen eintragen");
    const key = (x) => (x.name || x.contact).trim().toLowerCase();
    const i = state.clients.findIndex((x) => key(x) === key(c));
    if (i >= 0) state.clients[i] = c; else state.clients.push(c);
    save(); renderClients(); toast("Kunde gespeichert");
  };

  /* ---------- PDF / backup ---------- */
  $("#btn-pdf").onclick = () => {
    const inv = cur();
    const slug = (inv.client.name || inv.client.contact || "").normalize("NFKD").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "");
    const old = document.title;
    document.title = `Rechnung_${inv.number}${slug ? "_" + slug : ""}`;
    window.addEventListener("afterprint", () => (document.title = old), { once: true });
    window.print();
  };
  $("#btn-export").onclick = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `rechnungen-backup-${today()}.json` });
    a.click(); URL.revokeObjectURL(a.href);
  };
  $("#file-import").addEventListener("change", async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!Array.isArray(data.invoices)) throw 0;
      state = { profile: { ...DEFAULT_PROFILE, ...data.profile }, clients: data.clients || [], invoices: data.invoices, currentId: data.currentId || data.invoices[0]?.id };
      localStorage.setItem(KEY, JSON.stringify(state)); fillForm(); toast("Backup importiert");
    } catch { toast("Datei nicht lesbar"); }
    e.target.value = "";
  });

  let toastT;
  function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 2200); }

  document.fonts?.ready.then(fit);
  fillForm();
})();
