import { firebaseConfig } from "./firebase-config.js?v=202612281816";

const PEOPLE = [
  { name: "Pranjal",      img: "avatars/pranjal.jpg" },
  { name: "Nayan Jyoti",  img: "avatars/nayan.jpg" },
  { name: "Gaurav",       img: "avatars/gaurav.jpg" },
  { name: "Mriganka Das", img: "avatars/mriganka.jpg" },
];
const imgOf = (n) => PEOPLE.find((p) => p.name === n)?.img || "";

/* ---------------- Storage layer (Firestore, or localStorage demo) ---------------- */

async function createStore() {
  if (!firebaseConfig.apiKey) return createLocalStore();
  try {
    const V = "11.0.2";
    const { initializeApp } = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`);
    const fs = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`);
    const db = fs.getFirestore(initializeApp(firebaseConfig));
    const col = fs.collection(db, "expenses");
    return {
      demo: false,
      subscribe(cb, onError) {
        return fs.onSnapshot(
          fs.query(col, fs.orderBy("createdAt", "desc")),
          (snap) => cb(snap.docs.map((d) => normalize(d.id, d.data({ serverTimestamps: "estimate" })))),
          onError
        );
      },
      add: (e) => fs.addDoc(col, { ...e, createdAt: fs.serverTimestamp() }),
      update: (id, e) => fs.updateDoc(fs.doc(db, "expenses", id), { ...e, updatedAt: fs.serverTimestamp() }),
      remove: (id) => fs.deleteDoc(fs.doc(db, "expenses", id)),
    };
  } catch (err) {
    console.error("Firebase failed to load, using demo mode", err);
    return createLocalStore();
  }
}

function createLocalStore() {
  const KEY = "split-demo-expenses";
  const listeners = new Set();
  const read = () => JSON.parse(localStorage.getItem(KEY) || "[]");
  const write = (rows) => {
    localStorage.setItem(KEY, JSON.stringify(rows));
    emit();
  };
  const emit = () => {
    const rows = read().map((r) => normalize(r.id, r)).sort((a, b) => b.createdAt - a.createdAt);
    listeners.forEach((cb) => cb(rows));
  };
  window.addEventListener("storage", (e) => e.key === KEY && emit());
  return {
    demo: true,
    subscribe(cb) {
      listeners.add(cb);
      queueMicrotask(emit);
      return () => listeners.delete(cb);
    },
    async add(e) { write([...read(), { ...e, id: crypto.randomUUID(), createdAt: Date.now() }]); },
    async update(id, e) { write(read().map((r) => (r.id === id ? { ...r, ...e } : r))); },
    async remove(id) { write(read().filter((r) => r.id !== id)); },
  };
}

function normalize(id, d) {
  const t = d.createdAt;
  return {
    id,
    paidBy: d.paidBy,
    addedBy: d.addedBy,
    amount: Number(d.amount) || 0,
    note: d.note || "",
    splitBetween: Array.isArray(d.splitBetween) && d.splitBetween.length
      ? PEOPLE.map((p) => p.name).filter((n) => d.splitBetween.includes(n))
      : PEOPLE.map((p) => p.name), // older entries: everyone
    createdAt: typeof t === "number" ? t : t?.toMillis?.() ?? Date.now(),
  };
}

/* ---------------- Helpers ---------------- */

const $ = (id) => document.getElementById(id);
const inr = (n) => "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.id);
  toast.id = setTimeout(() => (t.hidden = true), 2600);
}

/* ---------------- State & navigation ---------------- */

const state = { user: localStorage.getItem("split-user"), expenses: null, editing: null };
if (!PEOPLE.some((p) => p.name === state.user)) state.user = null;

const screens = ["login", "list", "form", "split"];
function show(name) {
  screens.forEach((s) => ($("screen-" + s).hidden = s !== name));
  closeMenu();
  window.scrollTo(0, 0);
}

/* ---------------- Screen 1: login ---------------- */

function renderTiles() {
  const wrap = $("tiles");
  PEOPLE.forEach((p) => {
    const b = el("button", "tile");
    b.type = "button";
    const img = el("img");
    img.src = p.img;
    img.alt = "";
    b.append(img, el("span", "", p.name));
    b.addEventListener("click", () => login(p.name));
    wrap.append(b);
  });
}

function login(name) {
  state.user = name;
  localStorage.setItem("split-user", name);
  route();
}

// the name pill takes you back to the tile screen to switch person
$("me-pill").addEventListener("click", () => show("login"));

/* ---------------- Screen 2: list ---------------- */

function renderList() {
  $("me-avatar").src = imgOf(state.user);
  $("me-name").textContent = state.user;
  const rows = state.expenses || [];
  const total = rows.reduce((s, r) => s + r.amount, 0);
  $("summary").textContent = `${inr(total)} total · ${rows.length} ${rows.length === 1 ? "entry" : "entries"}`;

  const cards = $("cards");
  cards.replaceChildren();
  for (const r of rows) {
    const card = el("div", "card");
    const img = el("img");
    img.src = imgOf(r.paidBy);
    img.alt = "";
    const main = el("div", "card-main");
    const top = el("div", "card-top");
    top.append(el("span", "card-note", r.note), el("span", "card-amt", inr(r.amount)));
    const meta = el("div", "card-meta", `Paid by ${r.paidBy}`);
    const n = r.splitBetween.length;
    const split = el("div", "card-split");
    split.append(el("div", "card-split-text", `Split ${n} ${n === 1 ? "way" : "ways"} · ${inr(Math.round((r.amount / n) * 100) / 100)} each`));
    const stack = el("div", "avatar-stack");
    for (const name of r.splitBetween) {
      const a = el("img");
      a.src = imgOf(name);
      a.alt = name;
      a.title = name;
      stack.append(a);
    }
    split.append(stack);
    main.append(top, meta, split);
    const more = el("button", "more-btn", "⋯");
    more.type = "button";
    more.setAttribute("aria-label", `Options for ${r.note}`);
    more.addEventListener("click", (e) => {
      e.stopPropagation();
      openMenu(more, r);
    });
    card.append(img, main, more);
    cards.append(card);
  }
}

$("add-btn").addEventListener("click", () => openForm(null));

/* Menu */
let menuTarget = null;
function openMenu(anchor, expense) {
  const menu = $("menu");
  menuTarget = expense;
  menu.hidden = false;
  const a = anchor.getBoundingClientRect();
  const host = document.querySelector(".app").getBoundingClientRect();
  const top = a.bottom - host.top + window.scrollY + 4;
  menu.style.top = top + "px";
  menu.style.left = Math.max(8, a.right - host.left - menu.offsetWidth) + "px";
}
function closeMenu() { $("menu").hidden = true; menuTarget = null; }
document.addEventListener("click", (e) => { if (!$("menu").contains(e.target)) closeMenu(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenu(); });
window.addEventListener("scroll", closeMenu, { passive: true });

$("menu").addEventListener("click", async (e) => {
  const act = e.target.closest("button")?.dataset.act;
  const target = menuTarget;
  closeMenu();
  if (!act || !target) return;
  if (act === "edit") return openForm(target);
  if (confirm(`Delete "${target.note}" (${inr(target.amount)})?`)) {
    try { await store.remove(target.id); toast("Expense deleted"); }
    catch (err) { console.error(err); toast("Couldn't delete. Try again."); }
  }
});

/* ---------------- Screen 3: add / edit ---------------- */

const payer = $("payer"), amount = $("amount"), note = $("note"), saveBtn = $("save-btn");
PEOPLE.forEach((p) => payer.append(new Option(p.name, p.name)));

const splitSet = new Set(PEOPLE.map((p) => p.name));
const pillWrap = $("pills");
PEOPLE.forEach((p) => {
  const b = el("button", "pill");
  b.type = "button";
  b.dataset.name = p.name;
  const img = el("img");
  img.src = p.img;
  img.alt = "";
  b.append(img, el("span", "", p.name), el("span", "tick", "✓"));
  b.addEventListener("click", () => {
    if (splitSet.has(p.name)) splitSet.delete(p.name);
    else splitSet.add(p.name);
    syncForm();
  });
  pillWrap.append(b);
});

function openForm(expense) {
  state.editing = expense;
  $("form-title").textContent = expense ? "Edit expense" : "Add expense";
  saveBtn.textContent = expense ? "Save changes" : "+ Add expense";
  payer.value = expense ? expense.paidBy : state.user;
  amount.value = expense ? String(expense.amount) : "";
  note.value = expense ? expense.note : "";
  splitSet.clear();
  (expense ? expense.splitBetween : PEOPLE.map((p) => p.name)).forEach((n) => splitSet.add(n));
  syncForm();
  // no Back when there is nothing to go back to
  $("back-btn").hidden = !(state.expenses && state.expenses.length);
  show("form");
  if (!expense) amount.focus({ preventScroll: true });
}

function parseAmount() {
  const v = parseFloat(amount.value);
  return Number.isFinite(v) ? Math.round(v * 100) / 100 : 0;
}
function syncForm() {
  $("payer-avatar").src = imgOf(payer.value);
  pillWrap.querySelectorAll(".pill").forEach((b) => {
    const on = splitSet.has(b.dataset.name);
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", on);
  });
  const n = splitSet.size, amt = parseAmount();
  $("split-hint").textContent = n === 0
    ? "Select at least one person"
    : `${amt > 0 ? inr(Math.round((amt / n) * 100) / 100) + " each · " : ""}${n} ${n === 1 ? "person" : "people"}`;
  saveBtn.disabled = !(amt > 0 && note.value.trim() && n > 0);
}
payer.addEventListener("change", syncForm);
note.addEventListener("input", syncForm);
amount.addEventListener("input", () => {
  // digits and one decimal point, max 2 decimals
  let v = amount.value.replace(/[^\d.]/g, "");
  const i = v.indexOf(".");
  if (i !== -1) v = v.slice(0, i + 1) + v.slice(i + 1).replace(/\./g, "").slice(0, 2);
  amount.value = v;
  syncForm();
});
$("back-btn").addEventListener("click", () => route());

$("expense-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (saveBtn.disabled) return;
  const data = {
    paidBy: payer.value,
    amount: parseAmount(),
    note: note.value.trim().slice(0, 80),
    splitBetween: PEOPLE.map((p) => p.name).filter((n) => splitSet.has(n)),
    addedBy: state.editing?.addedBy || state.user,
  };
  saveBtn.disabled = true;
  try {
    if (state.editing) await store.update(state.editing.id, data);
    else await store.add(data);
    state.editing = null;
    toast("Saved");
    // show the list directly; the live listener will refresh it
    state.forceList = true;
    route();
  } catch (err) {
    console.error(err);
    toast("Couldn't save. Check your connection.");
    syncForm();
  }
});

/* ---------------- Screen 4: split summary ---------------- */

// All maths in whole paise so balances always add up to exactly zero.
function computeSplit(expenses) {
  const net = Object.fromEntries(PEOPLE.map((p) => [p.name, 0]));
  let total = 0;
  for (const e of expenses) {
    const paise = Math.round(e.amount * 100);
    const who = e.splitBetween.length ? e.splitBetween : PEOPLE.map((p) => p.name);
    const base = Math.floor(paise / who.length);
    const rem = paise - base * who.length; // leftover paise stay with the payer
    total += paise;
    net[e.paidBy] += paise - rem;
    who.forEach((n) => (net[n] -= base));
  }
  // match biggest debtor with biggest creditor until everyone is square
  const side = (sign) =>
    PEOPLE.map((p) => ({ name: p.name, left: net[p.name] * sign })).filter((x) => x.left > 0);
  const creditors = side(1), debtors = side(-1), transfers = [];
  const biggest = (arr) => arr.reduce((a, b) => (b.left > a.left ? b : a));
  while (debtors.some((d) => d.left > 0) && creditors.some((c) => c.left > 0)) {
    const d = biggest(debtors.filter((x) => x.left > 0));
    const c = biggest(creditors.filter((x) => x.left > 0));
    const amt = Math.min(d.left, c.left);
    transfers.push({ from: d.name, to: c.name, paise: amt });
    d.left -= amt;
    c.left -= amt;
  }
  return { net, transfers, total };
}
const inrP = (paise) => inr(paise / 100);

// Effect of one expense on one person's balance, in paise (negative = they owe)
function entryEffect(e, p) {
  const paise = Math.round(e.amount * 100);
  const who = e.splitBetween.length ? e.splitBetween : PEOPLE.map((x) => x.name);
  const base = Math.floor(paise / who.length);
  const rem = paise - base * who.length;
  return (e.paidBy === p ? paise - rem : 0) - (who.includes(p) ? base : 0);
}
const fmtSigned = (p) => (p < 0 ? "−" : "") + inrP(Math.abs(p));

// Itemised "how does this add up" block for a debtor's amount
function ledgerBlock(person, mode, toMe) {
  const wrap = el("div", "ledger");
  const line = (label, text, cls) => {
    const r = el("div", "ledger-row" + (cls ? " " + cls : ""));
    r.append(el("span", "", label), el("span", "", text));
    wrap.append(r);
  };
  let owed = 0;
  for (const e of splitRows) {
    const eff = entryEffect(e, person);
    if (eff === 0) continue;
    owed -= eff;
    line(e.note, fmtSigned(-eff));
  }
  const others = splitTransfers.filter((t) => t.from === person && (mode === "get" ? t.to !== state.user : false));
  if (others.length) {
    line(`${person === state.user ? "You owe" : person + " owes"} in total`, inrP(owed), "total");
    others.forEach((t) => line(`Paid separately to ${t.to}`, "−" + inrP(t.paise)));
    line("Comes to you", inrP(toMe), "total");
  } else {
    line("Total", inrP(owed), "total");
  }
  return wrap;
}

function personCard(name, mode, rows, isYou) {
  const card = el("div", "pcard" + (isYou ? " you" : ""));
  const head = el("div", "pcard-head");
  const img = el("img");
  img.src = imgOf(name);
  img.alt = "";
  const sum = rows.reduce((s, r) => s + r.paise, 0);
  const who = el("div", "pcard-who");
  who.append(
    el("div", "pcard-name", isYou ? `${name} (you)` : name),
    el("div", "pcard-sum", `${mode === "pay" ? "pays" : "gets"} ${inrP(sum)}`)
  );
  head.append(img, who);
  card.append(head);
  if (isYou && mode === "pay") card.append(ledgerBlock(name, "pay", sum)); // your entries → your total, then who gets what
  for (const r of rows) {
    const other = mode === "pay" ? r.to : r.from;
    const row = el("div", "pcard-row");
    const left = el("span", "pcard-other");
    const a = el("img");
    a.src = imgOf(other);
    a.alt = "";
    left.append(el("span", "pcard-dir", mode === "pay" ? "to" : "from"), a, other);
    row.append(left, el("span", "pcard-amt", inrP(r.paise)));
    card.append(row);
    if (isYou && mode === "get") card.append(ledgerBlock(other, "get", r.paise));
  }
  return card;
}

let splitRows = [], splitTransfers = [];
function renderSplit() {
  const rows = state.expenses || [];
  splitRows = rows;
  const body = $("split-body");
  body.replaceChildren();
  if (!rows.length) {
    $("split-sub").textContent = "";
    body.append(el("div", "empty", "Nothing to split yet."));
    return;
  }
  const { net, transfers, total } = computeSplit(rows);
  splitTransfers = transfers;
  $("split-sub").textContent = `Based on ${rows.length} ${rows.length === 1 ? "expense" : "expenses"} · ${inrP(total)}`;

  const me = state.user, mine = net[me];
  const hero = el("div", "hero-card " + (mine > 0 ? "get" : mine < 0 ? "owe" : "even"));
  if (mine === 0) {
    hero.append(el("div", "hero-label", "You're all settled"), el("div", "hero-amt", "₹0"));
  } else {
    const n = transfers.filter((t) => (mine > 0 ? t.to : t.from) === me).length;
    hero.append(
      el("div", "hero-label", mine > 0 ? "You get back" : "You owe"),
      el("div", "hero-amt", inrP(Math.abs(mine))),
      el("div", "hero-sub", `${mine > 0 ? "from" : "to"} ${n} ${n === 1 ? "person" : "people"}`)
    );
  }
  body.append(hero);

  if (!transfers.length) return;
  body.append(el("h2", "section-title", "Who pays whom"));
  const list = el("div", "pcards");
  const payers = [...new Set(transfers.map((t) => t.from))];
  // your own card first
  if (mine > 0) list.append(personCard(me, "get", transfers.filter((t) => t.to === me), true));
  const ordered = payers.includes(me) ? [me, ...payers.filter((p) => p !== me)] : payers;
  for (const p of ordered) list.append(personCard(p, "pay", transfers.filter((t) => t.from === p), p === me));
  body.append(list);

  const idle = PEOPLE.map((p) => p.name).filter((n) => n !== me && !payers.includes(n));
  if (idle.length) body.append(el("p", "hint", `Nothing to pay: ${idle.join(", ")}`));
}

$("split-btn").addEventListener("click", () => { renderSplit(); show("split"); });
$("split-back").addEventListener("click", () => route());

/* ---------------- Routing ---------------- */

function route() {
  if (!state.user) { show("login"); return; }
  if (state.expenses === null) return; // wait for first data load
  if (state.forceList || state.expenses.length) {
    state.forceList = false;
    renderList();
    show("list");
  } else {
    openForm(null);
  }
}

/* ---------------- Boot ---------------- */

renderTiles();
show(state.user ? "list" : "login");
if (state.user) { renderList(); $("cards").replaceChildren(el("div", "loading", "Loading…")); }

const store = await createStore();
$("banner").hidden = !store.demo;

store.subscribe(
  (rows) => {
    const first = state.expenses === null;
    state.expenses = rows;
    if (first) return route();
    // live update: only re-render if the list screen is visible
    if (!$("screen-list").hidden) renderList();
    if (!$("screen-split").hidden) renderSplit();
  },
  (err) => {
    console.error(err);
    toast("Can't reach the database.");
  }
);
