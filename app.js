const BRANDS = ["Li-Ning", "Yonex"]; // display order
const BRAND_NAME = { Yonex: "ヨネックス", "Li-Ning": "リーニン" };
const BRAND_CLASS = { Yonex: "yonex", "Li-Ning": "lining" };
const OLD_STATUS = ["在庫限り", "カタログ外(代理店在庫)", "在庫なし(通販ページに掲載)"];
const PRICE_BANDS = [
  { key: "a", label: "〜9,999円", min: 0, max: 9999 },
  { key: "b", label: "10,000〜13,999円", min: 10000, max: 13999 },
  { key: "c", label: "14,000〜17,999円", min: 14000, max: 17999 },
  { key: "d", label: "18,000円〜", min: 18000, max: Infinity }
];
const FILTER_OPTIONS = {
  brand: BRANDS.map(b => [b, BRAND_NAME[b]]),
  width: [["2E", "2E(スリム)"], ["3E", "3E(標準)"], ["4E", "4E(ワイド)"], ["ウィメン", "ウィメン専用足型"], ["公表なし", "公表なし"]],
  price: PRICE_BANDS.map(p => [p.key, p.label]),
  cut: [["ロー", "ローカット"], ["ミッド", "ミッドカット"], ["公表なし", "公表なし"]],
  target: [["adult", "一般・ユニ"], ["ladies", "レディース"], ["junior", "ジュニア・キッズ"]]
};
const CARBON_FEATURES = ["graphite", "powercarbon", "pc3d", "pclite", "carbonplate", "carboncloth", "supercarbon"];
const DIAL_FEATURES = ["boa", "fitgo"];
const PARTS = [["upper", "アッパー"], ["midsole", "ミッドソール"], ["sole", "アウトソール"]];

let SHOES = [];
let FEATURES = {};
let MATERIALS = [];
let MIDSOLE = null;
let lastFocus = null;

const $ = id => document.getElementById(id);

function esc(s) {
  if (s === null || s === undefined) return "";
  return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function link(url, label) {
  if (!/^https?:\/\//.test(url || "")) return esc(label);
  return `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(label)}</a>`;
}

const yen = n => "¥" + Number(n).toLocaleString("ja-JP");
const uniq = a => [...new Set(a)];

/* ---------- per-shoe helpers ---------- */
const mainVariant = s => s.variants[0];
const mainPrice = s => mainVariant(s).price;
const WIDTH_ORDER = ["2E", "3E", "4E", "ウィメン", "ジュニア", "キッズ", "公表なし"];
const widthsOf = s => uniq(s.variants.map(v => v.width)).sort((a, b) => WIDTH_ORDER.indexOf(a) - WIDTH_ORDER.indexOf(b));
const cutsOf = s => uniq(s.variants.map(v => v.cut));
const isReferencePrice = s => !mainVariant(s).price_type.startsWith("定価");

function priceText(s) {
  const p = mainPrice(s);
  if (p == null) return "価格未確認";
  return yen(p) + (isReferencePrice(s) ? "*" : "");
}

// Li-Ning: Funport price (list price or Funport shop price) and SUNFAST price are shown side by side
const isSunfastOnly = v => v.price_type.startsWith("SUNFAST");
const funportPrice = v => (v.price == null || isSunfastOnly(v) ? null : v.price);
function sunfastText(v) {
  if (v.price_sunfast == null) return null;
  return v.price_sunfast_max ? `${yen(v.price_sunfast_min)}〜${yen(v.price_sunfast_max)}` : yen(v.price_sunfast);
}
function priceLinesHtml(s) {
  const v = mainVariant(s);
  if (s.brand !== "Li-Ning") return priceText(s);
  const fp = funportPrice(v), sf = sunfastText(v);
  const fpStar = fp != null && !v.price_type.startsWith("定価") ? "*" : "";
  return `<span class="pl"><i>Funport</i>${fp != null ? yen(fp) + fpStar : '<span class="muted">掲載なし</span>'}</span>` +
    `<span class="pl"><i>SUNFAST</i>${sf ?? '<span class="muted">掲載なし</span>'}</span>`;
}

function targetsOf(s) {
  if (s.audience.startsWith("ジュニア")) return ["junior"];
  const t = [];
  if (s.audience === "レディース") t.push("ladies");
  else t.push("adult");
  if (s.variants.some(v => v.width === "ウィメン")) t.push("ladies");
  // AYAP009 is sold down to junior sizes
  if (s.variants.some(v => v.size_min != null && v.size_min < 19)) t.push("junior");
  return uniq(t);
}

/* "22〜30, 31, 32 cm" -> true when the size is one of the listed ones */
function hasSize(variant, size) {
  return variant.sizes.replace(/\s*cm$/, "").split(",").some(part => {
    const [a, b] = part.split("〜").map(Number);
    return b === undefined ? a === size : size >= a && size <= b;
  });
}

function featureNames(s) {
  return s.features.map(id => (FEATURES[id] ? FEATURES[id].name : id));
}

/* ---------- filtering ---------- */
function checked(key) {
  return [...document.querySelectorAll(`[data-panel="${key}"] input:checked`)].map(el => el.value);
}

// Li-Ning codes are AY + class letter + year letter + 3 digits; models newer than M are always listed
const yearLetter = s => { const m = /^AY[A-Z]([A-Z])\d{3}/.exec(s.variants[0].code); return m ? m[1] : ""; };
const isNewerThanM = s => yearLetter(s) > "M";

function getFiltered() {
  const q = $("search-input").value.trim().toLowerCase();
  const brands = checked("brand"), widths = checked("width"), prices = checked("price");
  const cuts = checked("cut"), targets = checked("target");
  const size = Number($("size-select").value) || null;
  const showOld = $("show-old").checked;
  return SHOES.filter(s => {
    // a text search also finds old-stock models, so a searched code is never silently missing
    if (!showOld && !q && OLD_STATUS.includes(s.status) && !isNewerThanM(s)) return false;
    if (brands.length && !brands.includes(s.brand)) return false;
    if (prices.length) {
      const p = mainPrice(s);
      const band = PRICE_BANDS.find(b => p >= b.min && p <= b.max);
      if (p == null || !band || !prices.includes(band.key)) return false;
    }
    if (targets.length && !targetsOf(s).some(t => targets.includes(t))) return false;
    // width, cut and size must be satisfied by one and the same variant
    if (!s.variants.some(v =>
      (!widths.length || widths.includes(v.width)) &&
      (!cuts.length || cuts.includes(v.cut)) &&
      (!size || hasSize(v, size)))) return false;
    if (q) {
      const hay = [s.brand, BRAND_NAME[s.brand], s.model, s.series, s.class,
        ...s.variants.map(v => v.code), ...featureNames(s)].join(" ").toLowerCase();
      if (!q.split(/\s+/).every(w => hay.includes(w))) return false;
    }
    return true;
  });
}

// 新しい順の並び替えキー。リーニンは品番(AY+区分+年代記号+番号)の年代記号→番号→区分の順。
// ヨネックスは品番に年が入らないので、発売時期(launch)を使う。
function newestKey(s) {
  if (s.brand !== "Li-Ning") return s.launch || "";
  const m = s.variants[0].code.match(/^AY([A-Z])([A-Z])(\d{3})/);
  return m ? `${m[2]}${m[3]}${m[1] === "A" ? 3 : m[1] === "Z" ? 2 : 1}` : "";
}

function sortShoes(list) {
  const mode = $("sort-select").value;
  const byName = (a, b) => a.model.localeCompare(b.model, "ja");
  if (mode === "new") {
    return list.slice().sort((a, b) => newestKey(b).localeCompare(newestKey(a)) || byName(a, b));
  }
  const dir = mode === "asc" ? 1 : -1;
  return list.slice().sort((a, b) => dir * ((mainPrice(a) ?? 0) - (mainPrice(b) ?? 0)) || byName(a, b));
}

/* ---------- list ---------- */
function statusTag(s) {
  return s.status === "現行" ? "" : `<span class="tag warn">${esc(s.status)}</span>`;
}

function cardHtml(s) {
  const widths = widthsOf(s).map(w => `<span class="tag">${esc(w === "公表なし" ? "幅公表なし" : w)}</span>`).join("");
  const cuts = cutsOf(s).filter(c => c !== "公表なし").map(c => `<span class="tag plain">${esc(c)}</span>`).join("");
  return `<button type="button" class="shoe-card ${BRAND_CLASS[s.brand]}" data-id="${esc(s.id)}">
    <span class="card-model">${esc(s.model)}</span>
    <span class="card-price">${priceLinesHtml(s)}</span>
    <span class="tag-row">${widths}${cuts}${statusTag(s)}</span>
    <span class="card-review">${s.review.length ? "💬 レビューあり" : "レビュー未発見"}</span>
  </button>`;
}

function renderList() {
  const list = sortShoes(getFiltered());
  const grid = $("shoe-grid");
  $("result-count").textContent = `${list.length}モデルを表示`;
  if (!list.length) {
    grid.innerHTML = '<p class="empty">条件に合うシューズがありません。</p>';
  } else {
    grid.innerHTML = BRANDS.map(brand => {
      const items = list.filter(s => s.brand === brand);
      if (!items.length) return "";
      return `<div class="brand-group">
        <h3 class="brand-group-title ${BRAND_CLASS[brand]}">${BRAND_NAME[brand]} <small>${items.length}モデル</small></h3>
        <div class="card-grid">${items.map(cardHtml).join("")}</div>
      </div>`;
    }).join("") + (list.some(isReferencePrice) ? '<p class="hint">* は定価ではなく、代理店通販の販売価格(オープン価格や値下げ価格)です。</p>' : "");
  }
  renderMatrix(list);
}

function renderMatrix(list) {
  const cell = items => items.length
    ? items.map(s => `<button type="button" class="mini ${BRAND_CLASS[s.brand]}" data-id="${esc(s.id)}">${esc(shortName(s))} <small>${priceText(s)}</small></button>`).join("")
    : '<span class="muted">―</span>';
  const rows = PRICE_BANDS.slice().reverse().map(band => {
    const inBand = list.filter(s => mainPrice(s) >= band.min && mainPrice(s) <= band.max);
    return `<tr><th>${band.label}</th>${BRANDS.map(b => `<td>${cell(inBand.filter(s => s.brand === b))}</td>`).join("")}</tr>`;
  }).join("");
  $("price-matrix").innerHTML = `<table class="matrix-table">
    <tr><th>価格帯</th>${BRANDS.map(b => `<th class="${BRAND_CLASS[b]}">${BRAND_NAME[b]}</th>`).join("")}</tr>${rows}</table>`;
}

function shortName(s) {
  return s.model.replace(/^パワークッション\s*/, "").replace(/\s*\([^()]*\)\s*$/, m => (/代目|初代/.test(m) ? m : ""));
}

/* ---------- chips ---------- */
function materialsIn(text) {
  return MATERIALS.filter(m => new RegExp(m.pattern, "i").test(text || ""));
}

const moreLinks = x => (x.more || []).map(m => link(m.url, m.label)).join(" ");

function featureDetail(id) {
  const f = FEATURES[id];
  return `<strong>${esc(f.name)}</strong>${f.en ? ` <span class="muted">(${esc(f.en)})</span>` : ""}
    <span class="muted small">${esc([f.brand, f.category].filter(Boolean).join("・"))}</span>
    <p>${esc(f.description)}</p>
    <p><b>近い機能との違い:</b> ${esc(f.compare)}</p>
    ${f.shop_note ? `<p><b>販売店の感想:</b> ${esc(f.shop_note)}</p>` : ""}
    <div class="muted small">${esc(f.basis)} ${f.source ? link(f.source, "出典") : ""} ${moreLinks(f)}</div>`;
}

function materialDetail(id) {
  const m = MATERIALS.find(x => x.id === id);
  return `<strong>${esc(m.name)}</strong> <span class="muted small">${esc(m.short)}</span>
    <p>${esc(m.summary)}</p>
    <p><b>近い素材との違い:</b> ${esc(m.compare)}</p>
    <div class="muted small">${esc(m.basis)} ${moreLinks(m)}</div>`;
}

const chip = (kind, id, name) => `<button type="button" class="chip" data-${kind}="${esc(id)}" aria-expanded="false">${esc(name)}</button>`;

/* One open explanation per [data-chipbox] */
function toggleChip(btn) {
  const box = btn.closest("[data-chipbox]");
  const panel = box.querySelector(".chip-detail");
  const wasActive = btn.classList.contains("active");
  box.querySelectorAll(".chip").forEach(c => { c.classList.remove("active"); c.setAttribute("aria-expanded", "false"); });
  panel.hidden = wasActive;
  if (wasActive) return;
  btn.classList.add("active");
  btn.setAttribute("aria-expanded", "true");
  panel.innerHTML = btn.dataset.feature ? featureDetail(btn.dataset.feature) : materialDetail(btn.dataset.material);
}

function renderGuides() {
  const order = ["リーニン", "ヨネックス", "ヨネックス・リーニン", "リーニン公式(掲載モデルでの搭載は未確認)"];
  $("feature-guide").innerHTML = order.map(brand => {
    const ids = Object.keys(FEATURES).filter(id => FEATURES[id].brand === brand);
    const cats = uniq(ids.map(id => FEATURES[id].category));
    return `<h3 class="guide-title">${brand}</h3><div data-chipbox>
      ${cats.map(c => `<div class="guide-row"><span class="guide-cat">${esc(c)}</span><span class="chips">${ids.filter(id => FEATURES[id].category === c).map(id => chip("feature", id, FEATURES[id].name)).join("")}</span></div>`).join("")}
      <div class="chip-detail" hidden></div></div>`;
  }).join("");
  $("material-guide").innerHTML = `<div data-chipbox>
    <div class="chips">${MATERIALS.map(m => chip("material", m.id, m.name)).join("")}</div>
    <div class="chip-detail" hidden></div></div>`;
}

function renderMidsole() {
  if (!MIDSOLE) return;
  const rows = MIDSOLE.rows.map(r => {
    const max = Math.max(...r.values);
    return `<tr><th>${esc(r.label)}<span class="muted small">${esc(r.note)}</span></th>${r.values.map(v =>
      `<td>${v}<span class="bar"><span style="width:${Math.round(v / max * 100)}%"></span></span></td>`).join("")}</tr>`;
  }).join("");
  $("midsole-table").innerHTML = `<h3 class="guide-title">${esc(MIDSOLE.title)}</h3>
    <table class="midsole-table"><tr><th></th>${MIDSOLE.columns.map(c => `<th>${esc(c)}</th>`).join("")}</tr>${rows}</table>
    <p class="hint">${esc(MIDSOLE.caution)}</p>
    <p class="hint">出典: ${link(MIDSOLE.source.url, MIDSOLE.source.label)}</p>`;
}

/* ---------- detail ---------- */
function priceRowsHtml(v, price, brand, first) {
  if (brand !== "Li-Ning") return `<dt>価格</dt><dd>${price} <span class="muted small">${esc(v.price_type)}</span></dd>`;
  const fp = funportPrice(v);
  const fpRow = fp != null
    ? `<dt>Funport</dt><dd>${yen(fp)} <span class="muted small">${esc(v.price_type)}</span></dd>`
    : `<dt>Funport</dt><dd><span class="muted">掲載なし(カタログ・通販カテゴリーに見当たりませんでした)</span></dd>`;
  if (!first && v.price_sunfast == null) return fpRow;
  const sf = sunfastText(v) ?? '<span class="muted">掲載なし(カテゴリーページに見当たりませんでした)</span>';
  const diff = fp != null && v.price_sunfast != null && !v.price_sunfast_max
    ? ` <span class="muted small">(Funportより${v.price_sunfast === fp ? "同額" : yen(Math.abs(fp - v.price_sunfast)) + (v.price_sunfast < fp ? "安い" : "高い")})</span>` : "";
  const msrp = v.sunfast_msrp ? `<div class="muted small">SUNFASTが表示するメーカー希望小売価格: ${yen(v.sunfast_msrp)}(税込かは表示なし)</div>` : "";
  const multi = v.price_sunfast_max ? `<div class="muted small">色違いの別ページで価格が異なります(限定色など)。上のリンク先が通常色のページです。</div>` : "";
  return fpRow + `<dt>SUNFAST</dt><dd>${sf}${diff} ${v.sunfast_url ? `<span class="muted small">販売価格(税込)</span> ${link(v.sunfast_url, "SUNFASTのページ")}` : ""}${msrp}${multi}</dd>`;
}

function variantHtml(v, brand, first) {
  const price = v.price == null ? "未確認" : yen(v.price) + (v.price_original ? ` <s class="muted">${yen(v.price_original)}</s>` : "");
  return `<div class="variant">
    <div class="variant-head">${link(v.url, v.code)}
      <span class="tag">${esc(v.width === "公表なし" ? "幅公表なし" : v.width)}</span>
      <span class="tag plain">${esc(v.cut === "公表なし" ? "カット公表なし" : v.cut)}</span>
      ${v.label ? `<span class="tag warn">${esc(v.label)}</span>` : ""}</div>
    <dl>
      ${priceRowsHtml(v, price, brand, first)}
      <dt>サイズ</dt><dd>${esc(v.sizes)}</dd>
      <dt>重量</dt><dd>${v.weight ? esc(v.weight) : '<span class="muted">公表なし</span>'}</dd>
      <dt>カラー</dt><dd>${v.colors.map(esc).join("、") || '<span class="muted">未確認</span>'}</dd>
    </dl>
    ${v.note ? `<div class="muted small">${esc(v.note)}</div>` : ""}
  </div>`;
}

function midsolePartsHtml(s) {
  const parts = s.midsole_parts || [];
  if (!parts.length) return "";
  return `<ul class="ms-parts">${parts.map(q => `<li><b>${esc(q.name)}</b><span class="ms-where">${esc(q.where)}</span><span class="ms-src">根拠: ${esc(q.src)}</span></li>`).join("")}</ul>`;
}

function specRow(label, value) {
  return `<tr><th>${label}</th><td>${value}</td></tr>`;
}

function diffHtml(s, other, why) {
  const rows = [];
  const add = (label, a, b, big) => rows.push(`<tr${big ? ' class="big"' : ""}><th>${label}</th><td>${a}</td><td>${b}</td></tr>`);
  const carbon = x => {
    const n = x.features.filter(f => CARBON_FEATURES.includes(f)).map(f => FEATURES[f].name);
    return n.length ? esc(n.join("、")) : "記載なし";
  };
  const dial = x => (x.features.some(f => DIAL_FEATURES.includes(f)) ? "ダイヤル式" : "ひも・ベルトなど");
  const sizes = x => {
    const mins = x.variants.map(v => v.size_min).filter(n => n != null), maxs = x.variants.map(v => v.size_max).filter(n => n != null);
    if (!mins.length) return "未確認";
    return `${Math.min(...mins)}〜${Math.max(...maxs)}cm`;
  };
  const weight = x => (mainVariant(x).weight ? esc(mainVariant(x).weight) : "公表なし");
  const w = x => esc(widthsOf(x).join("/"));
  const c = x => esc(cutsOf(x).join("/"));
  let priceDiff = "価格未確認";
  if (mainPrice(s) != null && mainPrice(other) != null) {
    const d = mainPrice(other) - mainPrice(s);
    priceDiff = d === 0 ? "同じ価格" : `相手が${yen(Math.abs(d))}${d > 0 ? "高い" : "安い"}`;
    if (Math.abs(d) > 10000) priceDiff += "(差が1万円超)";
  }
  add("価格", priceText(s), priceText(other), false);
  add("足幅", w(s), w(other), w(s) !== w(other));
  add("カット", c(s), c(other), c(s) !== c(other));
  add("サイズ", sizes(s), sizes(other), false);
  add("重量", weight(s), weight(other), false);
  add("炭素系パーツ", carbon(s), carbon(other), (carbon(s) === "記載なし") !== (carbon(other) === "記載なし"));
  add("締め方", dial(s), dial(other), dial(s) !== dial(other));
  return `<div class="similar">
    <button type="button" class="mini ${BRAND_CLASS[other.brand]}" data-id="${esc(other.id)}">${BRAND_NAME[other.brand]} ${esc(other.model)} →</button>
    <p>${esc(why)} <span class="muted">${priceDiff}。</span></p>
    <table class="diff-table"><tr><th></th><th>このモデル</th><th>相手</th></tr>${rows.join("")}</table>
  </div>`;
}

// bar rows: [label, number][]; max sets the full bar length
const barRows = (rows, max, unit) => rows.map(([label, n]) => `<div class="bar-row">
  <span>${esc(label)}</span><span class="bar"><span style="width:${Math.round(n / max * 100)}%"></span></span><span class="num">${n}${unit}</span></div>`).join("");

function scoreHtml(r) {
  if (!r.score) return "";
  return `<div class="score"><div><b>${esc(r.score)}</b><span class="muted small"> / 10</span><div class="muted small">${r.count}件の平均</div></div>
    <div class="stars">${r.stars ? barRows(r.stars.map((v, i) => [`★${5 - i}`, v]), 100, "%") : ""}</div></div>`;
}

function traitsHtml(r) {
  const groups = [["good", "好評として選ばれた特徴"], ["bad", "不満として選ばれた特徴"]].filter(([k]) => r[k]?.length);
  if (!groups.length && !r.fit?.length) return "";
  const max = Math.max(1, ...groups.flatMap(([k]) => r[k].map(x => x[1])));
  return groups.map(([k, title]) => `<h5>${title}(人数)</h5><div class="traits ${k}">${barRows(r[k], max, "")}</div>`).join("")
    + (r.fit?.length ? `<h5>サイズ感として選ばれた特徴</h5><div class="chips">${r.fit.map(([l, n]) => `<span class="tag">${esc(l)} ${n}人</span>`).join("")}</div>` : "");
}

function reviewHtml(s) {
  if (!s.review.length) {
    return '<p class="muted">このモデルのレビューは見つかりませんでした。</p>';
  }
  return s.review.map(r => `<div class="review">
    <span class="tag ${r.kind.includes("旧世代") || r.kind.includes("前世代") || r.kind.includes("未確認") ? "warn" : ""}">${esc(r.kind)}</span>
    <div class="small muted">${esc(r.about)}</div>
    ${scoreHtml(r)}
    <p>${esc(r.text)}</p>
    ${traitsHtml(r)}
    ${(r.sections || []).map(([title, items]) => `<h5>${esc(title)}</h5><ul>${items.map(i => `<li>${esc(i)}</li>`).join("")}</ul>`).join("")}
    ${r.voices?.length ? `<h5>投稿の例(要約)</h5>${r.voices.map(v => `<div class="voice">
      <div class="small muted">${v.stars ? `<span class="voice-stars" aria-label="5段階で${v.stars}">${"★".repeat(v.stars)}${"☆".repeat(5 - v.stars)}</span> ` : ""}${esc(v.who)}</div>
      <p>${esc(v.text)}</p></div>`).join("")}` : ""}
    <div class="small">出典: ${link(r.url, r.source)}</div>
  </div>`).join("") + (s.review.some(r => /^(中国|海外)/.test(r.kind))
    ? '<p class="hint">中国・海外の評価は、その地域で売られた製品への感想です。日本で売られている仕様や色と同じとは限りません。原文を日本語で要約しています。</p>' : "");
}

function openDetail(id) {
  const s = SHOES.find(x => x.id === id);
  if (!s) return;
  const materialText = PARTS.map(([k]) => s[k]).join(" ");
  const mats = materialsIn(materialText);
  const similar = s.similar.map(m => [SHOES.find(x => x.id === m.id), m.why]).filter(([o]) => o);
  const specs = [
    s.class ? specRow("性能分類", esc(s.class)) : "",
    ...PARTS.map(([k, label]) => specRow(label, (s[k] ? esc(s[k]) : '<span class="muted">公表なし</span>') + (k === "midsole" ? midsolePartsHtml(s) : ""))),
    specRow("原産国", esc(s.origin)),
    specRow("発売時期", s.release ? esc(s.release) : '<span class="muted">未確認</span>'),
    specRow("対象", esc(s.audience)),
    specRow("公式戦", s.jba ? esc(s.jba) : '<span class="muted">この一覧では未確認</span>')
  ].join("");

  $("detail-content").innerHTML = `
    <div class="detail-brand ${BRAND_CLASS[s.brand]}">${BRAND_NAME[s.brand]}${s.series ? "・" + esc(s.series) : ""}</div>
    <h3 id="detail-title">${esc(s.model)}</h3>
    <div class="tag-row">${statusTag(s)}</div>

    <h4>バリエーションと価格</h4>
    ${s.variants.map((v, i) => variantHtml(v, s.brand, i === 0)).join("")}

    <h4>素材・仕様</h4>
    <table class="spec-table">${specs}</table>
    ${mats.length ? `<div data-chipbox><div class="chips">${mats.map(m => chip("material", m.id, m.name)).join("")}</div><div class="chip-detail" hidden></div></div>` : ""}

    <h4>搭載機能</h4>
    ${s.features.length ? `<div data-chipbox><div class="chips">${s.features.map(f => chip("feature", f, FEATURES[f].name)).join("")}</div><div class="chip-detail" hidden></div></div>
      <p class="hint">名前を押すと説明と近い機能との違いが表示されます。</p>` : '<p class="muted">確認できた商品説明に、機能名の記載はありませんでした。</p>'}

    <h4>レビュー</h4>
    ${reviewHtml(s)}

    <h4>${s.brand === "Yonex" ? "リーニン" : "ヨネックス"}の近いモデル</h4>
    ${similar.map(([o, why]) => diffHtml(s, o, why)).join("")}
    <p class="hint">用途が近いと考えられる候補を価格と仕様から選んだもので、メーカーの対応表ではありません。</p>

    ${s.notes.length ? `<h4>注意・未確認の点</h4><ul class="note-list">${s.notes.map(n => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}

    <h4>日本展開の確認元</h4>
    <ul class="source-list">${s.japan.map(x => `<li>${link(x.url, x.label)}</li>`).join("")}</ul>
    <h4>商品ページ</h4>
    <ul class="source-list">${s.sources.map(x => `<li>${link(x.url, x.label)}</li>`).join("")}</ul>
    <p class="hint">確認日: ${esc(s.checked)}</p>
  `;
  const overlay = $("detail-overlay");
  if (overlay.classList.contains("hidden")) lastFocus = document.activeElement;
  overlay.classList.remove("hidden");
  document.body.classList.add("modal-open");
  overlay.scrollTop = 0;
  $("detail-close").focus({ preventScroll: true });
}

function closeDetail() {
  if ($("detail-overlay").classList.contains("hidden")) return;
  $("detail-overlay").classList.add("hidden");
  document.body.classList.remove("modal-open");
  if (lastFocus && lastFocus.isConnected) lastFocus.focus({ preventScroll: true });
}

/* ---------- setup ---------- */
function closeFilterPanels(except) {
  document.querySelectorAll(".filter-panel.open").forEach(p => { if (p !== except) p.classList.remove("open"); });
}

function updateFilterButtons() {
  document.querySelectorAll("[data-filter]").forEach(btn => {
    const n = checked(btn.dataset.filter).length;
    btn.textContent = btn.dataset.label + (n ? ` (${n})` : "") + " ▾";
    btn.classList.toggle("active", n > 0);
  });
}

function setup() {
  Object.entries(FILTER_OPTIONS).forEach(([key, options]) => {
    document.querySelector(`[data-panel="${key}"]`).innerHTML =
      options.map(([v, label]) => `<label><input type="checkbox" value="${esc(v)}"> ${esc(label)}</label>`).join("");
  });

  const sizes = [];
  for (let x = 15; x <= 32; x += (x >= 18 ? 0.5 : 1)) sizes.push(x);
  $("size-select").innerHTML = '<option value="">サイズ指定なし</option>' + sizes.map(x => `<option value="${x}">${x.toFixed(1)} cm</option>`).join("");

  document.addEventListener("click", e => {
    const filterBtn = e.target.closest("[data-filter]");
    if (filterBtn) {
      const panel = document.querySelector(`[data-panel="${filterBtn.dataset.filter}"]`);
      closeFilterPanels(panel);
      panel.classList.toggle("open");
      // keep the dropdown inside the viewport on narrow screens
      panel.style.left = "0px";
      const over = panel.getBoundingClientRect().right - (document.documentElement.clientWidth - 8);
      if (over > 0) panel.style.left = `${-over}px`;
      return;
    }
    if (!e.target.closest(".filter-panel")) closeFilterPanels();
    const card = e.target.closest("[data-id]");
    if (card) return openDetail(card.dataset.id);
    const c = e.target.closest(".chip");
    if (c) toggleChip(c);
  });

  document.querySelectorAll(".filter-panel").forEach(p => p.addEventListener("change", () => { updateFilterButtons(); renderList(); }));
  $("search-input").addEventListener("input", renderList);
  ["size-select", "sort-select", "show-old"].forEach(id => $(id).addEventListener("change", renderList));
  $("reset-btn").addEventListener("click", () => {
    document.querySelectorAll(".filter-panel input").forEach(i => { i.checked = false; });
    $("search-input").value = "";
    $("size-select").value = "";
    $("show-old").checked = false;
    updateFilterButtons();
    renderList();
  });

  $("detail-close").addEventListener("click", closeDetail);
  $("detail-overlay").addEventListener("click", e => { if (e.target.id === "detail-overlay") closeDetail(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") { closeFilterPanels(); closeDetail(); } });
}

async function fetchJson(path) {
  const res = await fetch(path, { cache: "no-store" });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}

async function init() {
  setup();
  try {
    [SHOES, FEATURES, MATERIALS] = await Promise.all(
      ["data/shoes.json", "data/features.json", "data/materials.json"].map(fetchJson));
  } catch (err) {
    console.error(err);
    $("shoe-grid").innerHTML = '<p class="empty">データを読み込めませんでした。serve.ps1 で起動して開いてください。</p>';
    return;
  }
  // optional: the page still works without the comparison sheet
  MIDSOLE = await fetchJson("data/midsole.json").catch(err => { console.warn(err); return null; });
  const count = b => SHOES.filter(s => s.brand === b).length;
  $("data-summary").textContent = `(全${SHOES.length}モデル: ${BRANDS.map(b => BRAND_NAME[b] + count(b)).join("・")}、${SHOES.map(x => x.checked).sort().pop()}確認)`;
  renderGuides();
  renderMidsole();
  renderList();
}

init();
