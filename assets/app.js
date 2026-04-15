function $(id) { return document.getElementById(id); }

function normKey(s) { return String(s || "").trim().toLowerCase(); }

function pickFirst(obj, candidates) {
    const keys = Object.keys(obj || {});
    const lowerMap = new Map(keys.map(k => [normKey(k), k]));
    for (const c of candidates) {
        const hit = lowerMap.get(normKey(c));
        if (hit) return obj[hit];
    }
    return undefined;
}

function toNumber(x) {
    const n = Number(String(x ?? "").replace(/[^0-9.-]/g, ""));
    return Number.isFinite(n) ? n : null;
}

function normText(x) {
    return String(x ?? "").trim().toUpperCase();
}

function formatTanggal(val) {
    const s = String(val ?? "").trim();
    if (!s) return "";
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) {
        const yyyy = d.getFullYear();
        const mm = String(d.getMonth() + 1).padStart(2, "0");
        const dd = String(d.getDate()).padStart(2, "0");
        return `${yyyy}-${mm}-${dd}`;
    }
    return s;
}

function kategoriHargaFromUnitPrice(unitPriceNum) {
    const p = toNumber(unitPriceNum);
    if (p === null) return "";
    if (p < 1_000_000) return "RENDAH";
    if (p <= 5_000_000) return "SEDANG";
    return "TINGGI";
}

// REVISI: batas preferensi sekarang QTY >= 5
function preferensiFromQty(qty) {
    const q = toNumber(qty);
    if (q === null) return "";
    return q >= 5 ? "DIMINATI" : "TIDAK DIMINATI";
}

function safeUpper(x) {
    return String(x ?? "").trim().toUpperCase();
}

function productName(r) {
    let merk = safeUpper(r.MERK);
    if (merk === "NO BRAND") merk = "";

    const jenis = safeUpper(r.JENIS_PRODUK);
    const ukuran = safeUpper(r.UKURAN);

    return [merk, jenis, ukuran].filter(Boolean).join(" ").trim();
}

function getLabelPreferensi(r) {
    const raw = String(r.PREFERENSI ?? "").trim().toUpperCase();
    if (!raw) return "TIDAK DIMINATI";
    if (raw.includes("TIDAK")) return "TIDAK DIMINATI";
    if (raw.includes("DIMINATI")) return "DIMINATI";
    return "TIDAK DIMINATI";
}

/* =========================
   CSV LOADER (PapaParse)
========================= */
function loadCSV(path) {
    return new Promise((resolve, reject) => {
        if (typeof Papa === "undefined") {
            return reject(new Error("PapaParse belum dimuat. Pastikan ada script papaparse di HTML."));
        }
        Papa.parse(path, {
            download: true,
            header: true,
            skipEmptyLines: true,
            complete: (res) => {
                if (!res || !res.data) return reject(new Error("CSV kosong / gagal dibaca."));
                resolve(res.data);
            },
            error: (err) => reject(err),
        });
    });
}

/* =========================
   STANDARDIZE ROW
========================= */
function standardizeRow(r, i) {
    const mapped = {
        _id: r?._id ?? null,

        NO: pickFirst(r, ["NO", "No", "no"]) ?? (i + 1),
        TGL: pickFirst(r, ["TGL", "Tanggal", "tgl"]) ?? "",
        DELIVERY: pickFirst(r, ["DELIVERY", "Wilayah", "delivery"]) ?? "",
        JENIS_PRODUK: pickFirst(r, ["JENIS_PRODUK", "Jenis Produk", "jenis_produk"]) ?? "",
        MERK: pickFirst(r, ["MERK", "merk"]) ?? "",
        UKURAN: pickFirst(r, ["UKURAN", "ukuran"]) ?? "",
        QTY: pickFirst(r, ["QTY", "qty"]) ?? "",
        UNIT_PRICE_NUM: pickFirst(r, ["UNIT_PRICE_NUM", "UNIT_PRICE_NORM", "UNIT_PRICE", "unit_price_num", "unit_price_norm", "unit_price"]) ?? "",
        KATEGORI_HARGA: pickFirst(r, ["KATEGORI_HARGA", "Kategori Harga", "kategori_harga"]) ?? "",
        PREFERENSI: pickFirst(r, ["PREFERENSI", "Preferensi", "preferensi"]) ?? "",
    };

    mapped.TGL = formatTanggal(mapped.TGL);
    mapped.DELIVERY = normText(mapped.DELIVERY);
    mapped.JENIS_PRODUK = normText(mapped.JENIS_PRODUK);
    mapped.MERK = normText(mapped.MERK);
    mapped.UKURAN = normText(mapped.UKURAN);

    const qtyN = toNumber(mapped.QTY);
    mapped.QTY = (qtyN === null) ? mapped.QTY : qtyN;

    const upN = toNumber(mapped.UNIT_PRICE_NUM);
    mapped.UNIT_PRICE_NUM = (upN === null) ? mapped.UNIT_PRICE_NUM : upN;

    mapped.KATEGORI_HARGA = normText(mapped.KATEGORI_HARGA);
    mapped.PREFERENSI = String(mapped.PREFERENSI ?? "").trim();

    if (!mapped.KATEGORI_HARGA) {
        const k = kategoriHargaFromUnitPrice(mapped.UNIT_PRICE_NUM);
        mapped.KATEGORI_HARGA = k ? (k[0] + k.slice(1).toLowerCase()) : "";
    }

    if (!mapped.PREFERENSI) {
        const p = preferensiFromQty(mapped.QTY);
        mapped.PREFERENSI = p ? (p === "DIMINATI" ? "Diminati" : "Tidak Diminati") : "";
    }

    return mapped;
}

/* =========================
   COMBINED DATA (MASTER + INPUT)
========================= */
const MASTER_CSV_PATH = "data/Book1_preprocessed.csv";
const INPUT_KEY = "SISTEM_PREDIKSI_INPUT_V1";

function loadInputRowsLocal() {
    try {
        const raw = JSON.parse(localStorage.getItem(INPUT_KEY) || "[]");
        if (!Array.isArray(raw)) return [];
        return raw;
    } catch {
        return [];
    }
}

async function loadCombinedRows() {
    const rawMaster = await loadCSV(MASTER_CSV_PATH);
    const masterRows = rawMaster.map((r, i) => standardizeRow(r, i));

    const rawInput = loadInputRowsLocal();
    const inputRows = rawInput.map((r, i) => standardizeRow(r, i));

    return {
        masterRows,
        inputRows,
        allRows: masterRows.concat(inputRows)
    };
}

/* =========================================================
   CHART HELPERS
========================================================= */
function mapCount(rows, getKeyFn, filterFn = null) {
    const m = new Map();
    for (const r of rows) {
        if (filterFn && !filterFn(r)) continue;
        const k = getKeyFn(r);
        if (!k) continue;
        m.set(k, (m.get(k) || 0) + 1);
    }
    return m;
}

function sortedEntriesDesc(m) {
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

function destroyChart(refName) {
    const c = window[refName];
    if (c && typeof c.destroy === "function") c.destroy();
    window[refName] = null;
}

/* =========================================================
   DASHBOARD (index.html)
========================================================= */
async function initDashboardPage() {
    try {
        const { allRows } = await loadCombinedRows();

        const total = allRows.length;
        const diminati = allRows.filter(r => getLabelPreferensi(r) === "DIMINATI").length;
        const tidak = total - diminati;
        const persen = total ? (diminati / total) * 100 : 0;

        if ($("statTotal")) $("statTotal").textContent = String(total);
        if ($("statDiminati")) $("statDiminati").textContent = String(diminati);
        if ($("statTidak")) $("statTidak").textContent = String(tidak);
        if ($("statPersen")) $("statPersen").textContent = `${persen.toFixed(2)}%`;

        const mProd = mapCount(
            allRows,
            r => productName(r),
            r => getLabelPreferensi(r) === "DIMINATI"
        );

        const top5 = sortedEntriesDesc(mProd)
            .slice(0, 5)
            .map(([produk, jumlah], idx) => ({ no: idx + 1, produk, jumlah }));

        const topBody = $("topProdukBody");
        if (topBody) {
            if (!top5.length) {
                topBody.innerHTML = `<tr><td colspan="3" class="muted">Tidak ada data “Diminati”.</td></tr>`;
            } else {
                topBody.innerHTML = top5.map(x => `
          <tr>
            <td>${x.no}</td>
            <td>${x.produk}</td>
            <td>${x.jumlah}</td>
          </tr>
        `).join("");
            }
        }

        if (typeof Chart !== "undefined") {
            const c1 = $("chartPreferensiMini");
            if (c1) {
                destroyChart("__chartPreferensiMini");
                window.__chartPreferensiMini = new Chart(c1.getContext("2d"), {
                    type: "doughnut",
                    data: {
                        labels: ["Diminati", "Tidak Diminati"],
                        datasets: [{ data: [diminati, tidak] }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: { legend: { position: "top" } },
                        cutout: "60%"
                    }
                });
            }

            const c2 = $("chartWilayahDashboard");
            if (c2) {
                const mWil = mapCount(allRows, r => safeUpper(r.DELIVERY));
                const entries = sortedEntriesDesc(mWil);
                const labels = entries.map(x => x[0]);
                const data = entries.map(x => x[1]);

                destroyChart("__chartWilayahDashboard");
                window.__chartWilayahDashboard = new Chart(c2.getContext("2d"), {
                    type: "bar",
                    data: { labels, datasets: [{ data }] },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: { legend: { display: false } },
                        scales: {
                            x: { ticks: { autoSkip: false, maxRotation: 0, minRotation: 0 } },
                            y: { beginAtZero: true }
                        }
                    }
                });
            }
        }
    } catch (e) {
        console.error(e);
    }
}

async function initAnalisisPage() {
    try {
        const { masterRows, inputRows, allRows } = await loadCombinedRows();

        const total = allRows.length;
        const diminati = allRows.filter(r => getLabelPreferensi(r) === "DIMINATI").length;
        const tidak = total - diminati;

        if ($("anaSourceInfo")) {
            $("anaSourceInfo").textContent = `Sumber: Master (${masterRows.length}) + Input (${inputRows.length})`;
        }

        if (typeof Chart === "undefined") return;

        const cPref = $("chartPreferensi");
        if (cPref) {
            destroyChart("__chartPreferensi");
            window.__chartPreferensi = new Chart(cPref.getContext("2d"), {
                type: "doughnut",
                data: {
                    labels: ["Diminati", "Tidak Diminati"],
                    datasets: [{ data: [diminati, tidak] }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: { legend: { position: "top" } },
                    cutout: "60%"
                }
            });
        }

        const cJenis = $("chartJenis");
        if (cJenis) {
            const mJenis = mapCount(allRows, r => safeUpper(r.JENIS_PRODUK) || "UNKNOWN");
            const entries = sortedEntriesDesc(mJenis);
            const labels = entries.map(x => x[0]);
            const data = entries.map(x => x[1]);

            destroyChart("__chartJenis");
            window.__chartJenis = new Chart(cJenis.getContext("2d"), {
                type: "bar",
                data: { labels, datasets: [{ data }] },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: { legend: { display: false } },
                    scales: { y: { beginAtZero: true } }
                }
            });
        }

        const cWil = $("chartWilayah");
        if (cWil) {
            const mWil = mapCount(allRows, r => safeUpper(r.DELIVERY) || "UNKNOWN");
            const entries = sortedEntriesDesc(mWil);

            const labels = entries.map(x => x[0]);
            const data = entries.map(x => x[1]);

            destroyChart("__chartWilayah");
            window.__chartWilayah = new Chart(cWil.getContext("2d"), {
                type: "bar",
                data: { labels, datasets: [{ data }] },
                options: {
                    indexAxis: "y",
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { display: false },
                        tooltip: { enabled: true }
                    },
                    scales: {
                        x: { beginAtZero: true },
                        y: { ticks: { autoSkip: false } }
                    }
                }
            });
        }

        const cMerk = $("chartMerk");
        if (cMerk) {
            const mMerk = mapCount(allRows, r => safeUpper(r.MERK) || "UNKNOWN");
            const entries = sortedEntriesDesc(mMerk);

            const labels = entries.map(x => x[0]);
            const data = entries.map(x => x[1]);

            destroyChart("__chartMerk");
            window.__chartMerk = new Chart(cMerk.getContext("2d"), {
                type: "bar",
                data: { labels, datasets: [{ data }] },
                options: {
                    indexAxis: "y",
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: { tooltip: { enabled: true }, legend: { display: false } },
                    scales: {
                        x: { beginAtZero: true },
                        y: { ticks: { autoSkip: false } }
                    }
                }
            });
        }

        const cHarga = $("chartUnitPrice");
        if (cHarga) {
            const mHarga = mapCount(allRows, r => safeUpper(r.KATEGORI_HARGA) || "UNKNOWN");

            const order = ["RENDAH", "SEDANG", "TINGGI", "UNKNOWN"];
            const labels = order.filter(k => mHarga.has(k)).concat(
                [...mHarga.keys()].filter(k => !order.includes(k)).sort()
            );
            const data = labels.map(k => mHarga.get(k) || 0);

            destroyChart("__chartUnitPrice");
            window.__chartUnitPrice = new Chart(cHarga.getContext("2d"), {
                type: "bar",
                data: { labels, datasets: [{ data }] },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: { legend: { display: false } },
                    scales: { y: { beginAtZero: true } }
                }
            });
        }

    } catch (e) {
        console.error(e);
    }
}

function renderRekomList(items) {
    if (!items.length) return `<div class="muted">Tidak ada transaksi “Diminati”.</div>`;
    return `
    <ol style="margin:10px 0 0 18px;">
      ${items.map(x => `<li><b>${x.produk}</b> <span class="muted">(${x.jumlah})</span></li>`).join("")}
    </ol>
  `;
}

async function initRekomendasiPage() {
    try {
        const { allRows } = await loadCombinedRows();

        const sel = $("rekomWilayah");
        const btnGen = $("btnGenerate");
        const btnAll = $("btnShowAll");
        const info = $("rekomInfo");
        const outOne = $("rekomResultOne");
        const outAll = $("rekomAll");
        const search = $("rekomSearch");

        if (!sel || !btnGen || !btnAll || !outOne || !outAll) return;

        const wilayahSet = new Set(
            allRows.map(r => safeUpper(r.DELIVERY)).filter(Boolean)
        );
        const wilayahList = [...wilayahSet].sort();

        function fillSelect(list) {
            const current = sel.value;
            sel.innerHTML = `<option value="">Pilih Wilayah...</option>`;
            list.forEach(w => {
                const opt = document.createElement("option");
                opt.value = w;
                opt.textContent = w;
                sel.appendChild(opt);
            });
            if ([...sel.options].some(o => o.value === current)) sel.value = current;
        }

        fillSelect(wilayahList);

        function topProdukByWilayah(w) {
            const m = new Map();
            for (const r of allRows) {
                if (safeUpper(r.DELIVERY) !== w) continue;
                if (getLabelPreferensi(r) !== "DIMINATI") continue;
                const key = productName(r);
                if (!key) continue;
                m.set(key, (m.get(key) || 0) + 1);
            }
            return sortedEntriesDesc(m).slice(0, 5).map(([produk, jumlah]) => ({ produk, jumlah }));
        }

        function showOne(w) {
            if (!w) {
                outOne.innerHTML = `Silakan pilih wilayah lalu klik <b>Tampilkan</b>.`;
                if (info) info.textContent = "";
                return;
            }
            const top = topProdukByWilayah(w);
            outOne.innerHTML = `
        <div>
          <h2 class="h2" style="margin:0;">${w}</h2>
          <div class="muted small">Top produk “Diminati” (gabungan Master + Input).</div>
          ${renderRekomList(top)}
        </div>
      `;
            if (info) info.textContent = `Wilayah dipilih: ${w}`;
        }

        function showAll() {
            const blocks = wilayahList.map(w => {
                const top = topProdukByWilayah(w);
                return `
          <div class="card-soft" style="padding:14px;">
            <div style="font-weight:800; margin-bottom:6px;">${w}</div>
            ${renderRekomList(top)}
          </div>
        `;
            }).join("");
            outAll.innerHTML = blocks || `<div class="muted">Tidak ada wilayah.</div>`;
        }

        btnGen.addEventListener("click", () => showOne(sel.value));
        btnAll.addEventListener("click", showAll);

        search?.addEventListener("input", () => {
            const q = String(search.value || "").trim().toUpperCase();
            if (!q) return fillSelect(wilayahList);
            const filtered = wilayahList.filter(w => w.includes(q));
            fillSelect(filtered);
        });

        showOne("");
        outAll.innerHTML = "";

    } catch (e) {
        console.error(e);
    }
}

function downloadCSV(filename, rows, columns) {
    const header = columns.join(",");
    const lines = rows.map(r => columns.map(c => {
        const v = r[c] ?? "";
        const s = String(v).replace(/"/g, '""');
        return `"${s}"`;
    }).join(","));
    const csv = [header, ...lines].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
}

function makeTableController(opts) {
    const {
        getRows,
        bodyId, pagesId,
        showCountId, totalCountId,
        pageSizeId,
        firstId, prevId, nextId, lastId,
        filterWilayahId, filterJenisId, filterMerkId, filterUnitPriceId,
        filterUkuranId, searchId,
        resetBtnId,
        exportBtnId,
        isInputTable
    } = opts;

    let page = 1;
    let pageSize = 10;

    function currentFilters() {
        return {
            wilayah: $(filterWilayahId)?.value ?? "",
            jenis: $(filterJenisId)?.value ?? "",
            merk: $(filterMerkId)?.value ?? "",
            kat: $(filterUnitPriceId)?.value ?? "",
            ukuran: ($(filterUkuranId)?.value ?? "").trim().toUpperCase(),
            q: ($(searchId)?.value ?? "").trim().toUpperCase(),
        };
    }

    function rowToSearchString(r) {
        const cols = ["NO", "TGL", "DELIVERY", "JENIS_PRODUK", "MERK", "UKURAN", "QTY", "KATEGORI_HARGA", "PREFERENSI", "UNIT_PRICE_NUM"];
        return cols.map(c => String(r[c] ?? "")).join(" ").toUpperCase();
    }

    function applyFilters(rows) {
        const f = currentFilters();
        return rows.filter(r => {
            const wilayah = String(r.DELIVERY ?? "").toUpperCase();
            const jenis = String(r.JENIS_PRODUK ?? "").toUpperCase();
            const merk = String(r.MERK ?? "").toUpperCase();
            const kat = String(r.KATEGORI_HARGA ?? "").toUpperCase();
            const ukuran = String(r.UKURAN ?? "").toUpperCase();

            if (f.wilayah && wilayah !== f.wilayah.toUpperCase()) return false;
            if (f.jenis && jenis !== f.jenis.toUpperCase()) return false;
            if (f.merk && merk !== f.merk.toUpperCase()) return false;
            if (f.kat && kat !== f.kat.toUpperCase()) return false;
            if (f.ukuran && !ukuran.includes(f.ukuran)) return false;

            if (f.q) {
                const s = rowToSearchString(r);
                if (!s.includes(f.q)) return false;
            }
            return true;
        });
    }

    function paginate(rows) {
        const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
        page = Math.min(page, totalPages);
        page = Math.max(page, 1);
        const start = (page - 1) * pageSize;
        return { totalPages, pageRows: rows.slice(start, start + pageSize) };
    }

    function renderPager(totalPages) {
        const el = $(pagesId);
        if (!el) return;
        el.innerHTML = "";

        const maxBtns = 7;
        let start = Math.max(1, page - 3);
        let end = Math.min(totalPages, start + (maxBtns - 1));
        start = Math.max(1, end - (maxBtns - 1));

        for (let p = start; p <= end; p++) {
            const b = document.createElement("button");
            b.type = "button";
            b.className = (p === page) ? "btn" : "btn ghost";
            b.textContent = String(p);
            b.addEventListener("click", () => { page = p; render(); });
            el.appendChild(b);
        }
    }

    function renderRows(pageRows) {
        const body = $(bodyId);
        if (!body) return;

        if (!pageRows.length) {
            const colCount = isInputTable ? 10 : 9;
            body.innerHTML = `<tr><td colspan="${colCount}" class="muted">Tidak ada data.</td></tr>`;
            return;
        }

        body.innerHTML = pageRows.map((r, idx) => {
            const no = r.NO ?? ((page - 1) * pageSize + idx + 1);
            const tgl = formatTanggal(r.TGL);
            const wilayah = r.DELIVERY ?? "";
            const jenis = r.JENIS_PRODUK ?? "";
            const merk = r.MERK ?? "";
            const ukuran = r.UKURAN ?? "";
            const qty = r.QTY ?? "";
            const kat = r.KATEGORI_HARGA ?? "";
            const pref = r.PREFERENSI ?? "";

            if (!isInputTable) {
                return `
          <tr>
            <td>${no}</td>
            <td>${tgl}</td>
            <td>${wilayah}</td>
            <td>${jenis}</td>
            <td>${merk}</td>
            <td>${ukuran}</td>
            <td>${qty}</td>
            <td>${kat}</td>
            <td>${pref}</td>
          </tr>
        `;
            }

            return `
        <tr>
          <td>${no}</td>
          <td>${tgl}</td>
          <td>${wilayah}</td>
          <td>${jenis}</td>
          <td>${merk}</td>
          <td>${ukuran}</td>
          <td>${qty}</td>
          <td>${kat}</td>
          <td>${pref}</td>
          <td>
            <button class="btn ghost" data-act="edit" data-id="${r._id}">Edit</button>
            <button class="btn ghost" data-act="del" data-id="${r._id}">Hapus</button>
          </td>
        </tr>
      `;
        }).join("");

        if (isInputTable) {
            body.querySelectorAll("button[data-act]").forEach(btn => {
                btn.addEventListener("click", () => {
                    const act = btn.getAttribute("data-act");
                    const id = btn.getAttribute("data-id");
                    if (act === "edit") window.__openEditInput?.(id);
                    if (act === "del") window.__deleteInput?.(id);
                });
            });
        }
    }

    function refreshDropdownOptions(rows) {
        function fillSelect(id, values, labelPrefix) {
            const el = $(id);
            if (!el) return;
            const current = el.value;
            const firstLabel = labelPrefix || (el.options?.[0]?.textContent ?? "Semua");
            el.innerHTML = `<option value="">${firstLabel}</option>`;
            values.forEach(v => {
                const o = document.createElement("option");
                o.value = v;
                o.textContent = v;
                el.appendChild(o);
            });
            if ([...el.options].some(o => o.value === current)) el.value = current;
        }

        const wilayah = [...new Set(rows.map(r => String(r.DELIVERY ?? "").trim()).filter(Boolean))].sort();
        const jenis = [...new Set(rows.map(r => String(r.JENIS_PRODUK ?? "").trim()).filter(Boolean))].sort();
        const merk = [...new Set(rows.map(r => String(r.MERK ?? "").trim()).filter(Boolean))].sort();
        const kat = [...new Set(rows.map(r => String(r.KATEGORI_HARGA ?? "").trim()).filter(Boolean))].sort();

        fillSelect(filterWilayahId, wilayah, "Wilayah: Semua");
        fillSelect(filterJenisId, jenis, "Jenis Produk: Semua");
        fillSelect(filterMerkId, merk, "Merk: Semua");
        fillSelect(filterUnitPriceId, kat, "Kategori Harga: Semua");
    }

    function render() {
        const rows = getRows() || [];
        pageSize = Number($(pageSizeId)?.value ?? 10) || 10;

        const filtered = applyFilters(rows);
        const { totalPages, pageRows } = paginate(filtered);

        if ($(totalCountId)) $(totalCountId).textContent = String(filtered.length);
        if ($(showCountId)) $(showCountId).textContent = String(pageRows.length);

        renderRows(pageRows);
        renderPager(totalPages);
    }

    function bindUI() {
        $(pageSizeId)?.addEventListener("change", () => { page = 1; render(); });

        [filterWilayahId, filterJenisId, filterMerkId, filterUnitPriceId].forEach(id => {
            $(id)?.addEventListener("change", () => { page = 1; render(); });
        });

        $(filterUkuranId)?.addEventListener("input", () => { page = 1; render(); });
        $(searchId)?.addEventListener("input", () => { page = 1; render(); });

        $(resetBtnId)?.addEventListener("click", () => {
            if ($(filterWilayahId)) $(filterWilayahId).value = "";
            if ($(filterJenisId)) $(filterJenisId).value = "";
            if ($(filterMerkId)) $(filterMerkId).value = "";
            if ($(filterUnitPriceId)) $(filterUnitPriceId).value = "";
            if ($(filterUkuranId)) $(filterUkuranId).value = "";
            if ($(searchId)) $(searchId).value = "";
            page = 1;
            render();
        });

        $(firstId)?.addEventListener("click", () => { page = 1; render(); });
        $(prevId)?.addEventListener("click", () => { page = Math.max(1, page - 1); render(); });
        $(nextId)?.addEventListener("click", () => { page = page + 1; render(); });
        $(lastId)?.addEventListener("click", () => { page = 999999; render(); });

        $(exportBtnId)?.addEventListener("click", () => {
            const rows = getRows() || [];
            const cols = ["NO", "TGL", "DELIVERY", "JENIS_PRODUK", "MERK", "UKURAN", "QTY", "UNIT_PRICE_NUM", "KATEGORI_HARGA", "PREFERENSI"];
            downloadCSV(`${exportBtnId}.csv`, rows, cols);
        });
    }

    return { render, bindUI, refreshDropdownOptions };
}

async function initDataPage() {
    const tabMaster = $("tabMaster");
    const tabInput = $("tabInput");
    const masterSection = $("masterSection");
    const inputSection = $("inputSection");

    function showMaster() {
        tabMaster?.classList.add("active");
        tabInput?.classList.remove("active");
        masterSection?.classList.remove("section-hidden");
        inputSection?.classList.add("section-hidden");
    }
    function showInput() {
        tabInput?.classList.add("active");
        tabMaster?.classList.remove("active");
        inputSection?.classList.remove("section-hidden");
        masterSection?.classList.add("section-hidden");
    }
    tabMaster?.addEventListener("click", showMaster);
    tabInput?.addEventListener("click", showInput);

    // MASTER
    let masterRows = [];
    const masterTable = makeTableController({
        getRows: () => masterRows,
        bodyId: "masterBody",
        pagesId: "pagesMaster",
        showCountId: "showCountMaster",
        totalCountId: "totalCountMaster",
        pageSizeId: "pageSizeMaster",
        firstId: "firstPageMaster",
        prevId: "prevPageMaster",
        nextId: "nextPageMaster",
        lastId: "lastPageMaster",
        filterWilayahId: "filterWilayahMaster",
        filterJenisId: "filterJenisMaster",
        filterMerkId: "filterMerkMaster",
        filterUnitPriceId: "filterUnitPriceMaster",
        filterUkuranId: "filterUkuranInputMaster",
        searchId: "globalSearchMaster",
        resetBtnId: "resetBtnMaster",
        exportBtnId: "btnExportMaster",
        isInputTable: false
    });
    masterTable.bindUI();

    try {
        const raw = await loadCSV(MASTER_CSV_PATH);
        masterRows = raw.map((r, i) => standardizeRow(r, i));
        masterTable.refreshDropdownOptions(masterRows);
        masterTable.render();
    } catch (e) {
        console.error(e);
        const body = $("masterBody");
        if (body) body.innerHTML = `<tr><td colspan="9" class="muted">Gagal memuat Master Data. Cek path: <b>${MASTER_CSV_PATH}</b></td></tr>`;
    }

    // INPUT CRUD
    let inputRows = [];

    function loadInputRows() { return loadInputRowsLocal(); }
    function saveInputRows(rows) { localStorage.setItem(INPUT_KEY, JSON.stringify(rows)); }
    function rebuildNo(rows) { return rows.map((r, idx) => ({ ...r, NO: idx + 1 })); }

    const overlay = $("crudOverlay");
    const btnClose = $("crudCloseBtn");
    const btnCancel = $("crudCancelBtn");
    const btnSave = $("crudSaveBtn");
    const modeText = $("crudModeText");

    const fTgl = $("fTgl");
    const fDelivery = $("fDelivery");
    const fJenis = $("fJenis");
    const fMerk = $("fMerk");
    const fUkuran = $("fUkuran");
    const fQty = $("fQty");
    const fUnitPriceNum = $("fUnitPriceNum");

    let editingId = null;

    function openModal(mode) {
        if (overlay) overlay.hidden = false;
        if (modeText) modeText.textContent = mode;
    }
    function closeModal() {
        if (overlay) overlay.hidden = true;
    }

    btnClose?.addEventListener("click", closeModal);
    btnCancel?.addEventListener("click", closeModal);

    const inputTable = makeTableController({
        getRows: () => inputRows,
        bodyId: "inputBody",
        pagesId: "pagesInput",
        showCountId: "showCountInput",
        totalCountId: "totalCountInput",
        pageSizeId: "pageSizeInput",
        firstId: "firstPageInput",
        prevId: "prevPageInput",
        nextId: "nextPageInput",
        lastId: "lastPageInput",
        filterWilayahId: "filterWilayahInput",
        filterJenisId: "filterJenisInput",
        filterMerkId: "filterMerkInput",
        filterUnitPriceId: "filterUnitPriceInput",
        filterUkuranId: "filterUkuranInputInput",
        searchId: "globalSearchInput",
        resetBtnId: "resetBtnInput",
        exportBtnId: "btnExportInput",
        isInputTable: true
    });
    inputTable.bindUI();

    function refreshInput() {
        inputRows = rebuildNo(loadInputRows()).map((r, i) => {
            const s = standardizeRow(r, i);
            s._id = r._id ?? s._id ?? String(Date.now() + i);
            return s;
        });
        inputTable.refreshDropdownOptions(inputRows);
        inputTable.render();
    }

    function resetModal() {
        editingId = null;
        if (fTgl) fTgl.value = "";
        if (fDelivery) fDelivery.value = "";
        if (fJenis) fJenis.value = "";
        if (fMerk) fMerk.value = "";
        if (fUkuran) fUkuran.value = "";
        if (fQty) fQty.value = "";
        if (fUnitPriceNum) fUnitPriceNum.value = "";
    }

    function fillModalFromRow(r) {
        if (fTgl) fTgl.value = formatTanggal(r.TGL);
        if (fDelivery) fDelivery.value = r.DELIVERY ?? "";
        if (fJenis) fJenis.value = r.JENIS_PRODUK ?? "";
        if (fMerk) fMerk.value = r.MERK ?? "";
        if (fUkuran) fUkuran.value = r.UKURAN ?? "";
        if (fQty) fQty.value = r.QTY ?? "";
        if (fUnitPriceNum) fUnitPriceNum.value = r.UNIT_PRICE_NUM ?? "";
    }

    function getRowFromModal() {
        const qty = toNumber(fQty?.value) ?? 0;
        const unitPriceNum = toNumber(fUnitPriceNum?.value) ?? 0;

        const kat = kategoriHargaFromUnitPrice(unitPriceNum);
        const pref = preferensiFromQty(qty);

        return {
            TGL: fTgl?.value ?? "",
            DELIVERY: normText(fDelivery?.value),
            JENIS_PRODUK: normText(fJenis?.value),
            MERK: normText(fMerk?.value),
            UKURAN: normText(fUkuran?.value),
            QTY: qty,
            UNIT_PRICE_NUM: unitPriceNum,
            KATEGORI_HARGA: kat ? (kat[0] + kat.slice(1).toLowerCase()) : "",
            PREFERENSI: pref ? (pref === "DIMINATI" ? "Diminati" : "Tidak Diminati") : "",
        };
    }

    window.__openEditInput = (id) => {
        const rows = loadInputRows();
        const row = rows.find(x => String(x._id) === String(id));
        if (!row) return;
        editingId = String(id);
        fillModalFromRow(row);
        openModal("Edit Data (Input)");
    };

    window.__deleteInput = (id) => {
        const ok = confirm("Yakin mau hapus data ini?");
        if (!ok) return;
        let rows = loadInputRows();
        rows = rows.filter(x => String(x._id) !== String(id));
        saveInputRows(rows);
        refreshInput();
    };

    $("btnAddInput")?.addEventListener("click", () => {
        resetModal();
        openModal("Tambah Data (Input)");
    });

    $("resetInputBtn")?.addEventListener("click", () => {
        const ok = confirm("Yakin hapus semua data input?");
        if (!ok) return;
        localStorage.removeItem(INPUT_KEY);
        refreshInput();
    });

    btnSave?.addEventListener("click", () => {
        const payload = getRowFromModal();
        if (!payload.TGL || !payload.DELIVERY || !payload.JENIS_PRODUK) {
            alert("Minimal isi: Tanggal, Wilayah (Delivery), dan Jenis Produk.");
            return;
        }
        let rows = loadInputRows();
        if (editingId) {
            rows = rows.map(r => (String(r._id) === String(editingId) ? { ...r, ...payload, _id: r._id } : r));
        } else {
            const newId = String(Date.now());
            rows.unshift({ _id: newId, ...payload });
        }
        saveInputRows(rows);
        closeModal();
        refreshInput();
    });

    refreshInput();
}

document.addEventListener("DOMContentLoaded", () => {
    const page = document.body?.dataset?.page;

    if (page === "dashboard" || page === "index" || page === "home" || !page) {
        initDashboardPage();
        return;
    }
    if (page === "analisis") {
        initAnalisisPage();
        return;
    }
    if (page === "rekomendasi") {
        initRekomendasiPage();
        return;
    }
    if (page === "data") {
        initDataPage();
        return;
    }
});