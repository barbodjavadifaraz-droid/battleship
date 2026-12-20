import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect,
  getRedirectResult, onAuthStateChanged, signOut
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import {
  getDatabase, ref, get, set, update, onValue, runTransaction,
  push, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js";

const $ = (id) => document.getElementById(id);
const SHIPS = [
  { id: "carrier", name: "ناو بزرگ", size: 5 },
  { id: "battleship", name: "ناو محافظ", size: 4 },
  { id: "cruiser", name: "کشتی تندرو", size: 3 },
  { id: "submarine", name: "زیردریایی", size: 3 },
  { id: "patrol", name: "قایق گشتی", size: 2 }
];
const BOARD_SIZE = 10;
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const state = {
  app: null, auth: null, db: null, user: null,
  roomCode: null, meta: null, ready: {}, ownBoard: null,
  moves: {}, results: {}, history: [],
  unsubs: [], processing: new Set(),
  placement: [], selectedShip: null, orientation: "h",
  historySaved: new Set(), toastTimer: null
};

const firebaseConfig = window.BATTLESHIP_FIREBASE_CONFIG || {};
const configReady = Boolean(
  firebaseConfig.apiKey && !firebaseConfig.apiKey.startsWith("YOUR_") &&
  firebaseConfig.projectId && !firebaseConfig.projectId.startsWith("YOUR_") &&
  firebaseConfig.databaseURL && !firebaseConfig.databaseURL.includes("YOUR_") &&
  firebaseConfig.appId && !firebaseConfig.appId.startsWith("YOUR_")
);

function showToast(message, type = "info") {
  const box = $("toast");
  box.textContent = message;
  box.className = `toast show${type === "error" ? " error" : ""}`;
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => box.classList.remove("show"), 3300);
}

function faNumber(value) {
  return String(value).replace(/[0-9]/g, d => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
}

function cleanName(value) {
  const name = String(value || "بازیکن").trim().replace(/[<>]/g, "");
  return name.slice(0, 24) || "بازیکن";
}

function roomRef(code, path = "") {
  return ref(state.db, `rooms/${code}${path ? `/${path}` : ""}`);
}

function isMember(meta, uid = state.user?.uid) {
  return Boolean(meta && uid && (meta.hostUid === uid || meta.guestUid === uid));
}

function opponentUid() {
  if (!state.meta || !state.user) return null;
  return state.meta.hostUid === state.user.uid ? state.meta.guestUid : state.meta.hostUid;
}

function opponentName() {
  if (!state.meta || !state.user) return "بازیکن دوم";
  return state.meta.hostUid === state.user.uid
    ? (state.meta.guestName || "بازیکن دوم")
    : (state.meta.hostName || "میزبان");
}

function formatDate(timestamp) {
  if (!timestamp) return "زمان نامشخص";
  return new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(timestamp));
}

function showAuthError(error) {
  const messages = {
    "auth/popup-blocked": "پنجره ورود گوگل مسدود شد؛ اجازه باز شدن پنجره را بده یا دوباره تلاش کن.",
    "auth/popup-closed-by-user": "پنجره ورود بسته شد.",
    "auth/operation-not-allowed": "ورود با Google در Firebase فعال نشده است؛ Authentication → Sign-in method → Google را Enable کن.",
    "auth/unauthorized-domain": "دامنه سایت در Authorized domains ثبت نشده است؛ فقط دامنه مثل USERNAME.github.io را اضافه کن.",
    "auth/network-request-failed": "اتصال اینترنت برقرار نیست یا سرویس Firebase در دسترس نیست.",
    "auth/invalid-api-key": "apiKey در firebase-config.js اشتباه است.",
    "auth/invalid-oauth-client-id": "تنظیمات OAuth گوگل در Firebase کامل نیست.",
    "PERMISSION_DENIED": "دسترسی پایگاه داده رد شد؛ Database Rules را با فایل ارائه‌شده جایگزین کن."
  };
  const code = error?.code || error?.message || "";
  const key = Object.keys(messages).find(k => String(code).includes(k));
  return messages[key] || `خطا: ${error?.message || "اتصال ناموفق بود."}`;
}

function setScreen(screen) {
  $("authPanel").classList.toggle("hidden", screen !== "auth");
  $("appShell").classList.toggle("hidden", screen === "auth");
  $("lobbyView").classList.toggle("hidden", screen !== "lobby");
  $("gameView").classList.toggle("hidden", screen !== "game");
}

function resetRoomState() {
  state.unsubs.forEach(unsub => { try { unsub(); } catch (_) {} });
  state.unsubs = [];
  state.processing.clear();
  state.roomCode = null;
  state.meta = null;
  state.ready = {};
  state.ownBoard = null;
  state.moves = {};
  state.results = {};
  state.placement = makeEmptyFleet();
  state.selectedShip = SHIPS[0].id;
  state.orientation = "h";
}

function makeEmptyFleet() {
  return SHIPS.map(ship => ({ ...ship, cells: [], hits: [] }));
}

async function handleGoogleSignIn() {
  const button = $("googleSignInBtn");
  if (!state.auth) {
    $("authStatus").textContent = "اتصال Firebase آماده نشده است. صفحه را تازه‌سازی کن؛ اگر مشکل ادامه داشت، خطای زیر صفحه را برای پشتیبانی بفرست.";
    return;
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  button.disabled = true;
  $("authStatus").textContent = "در حال باز کردن پنجره ورود گوگل…";
  try {
    await signInWithPopup(state.auth, provider);
  } catch (error) {
    console.error("Google sign-in", error);
    if (error?.code === "auth/popup-blocked" || error?.code === "auth/cancelled-popup-request") {
      try {
        $("authStatus").textContent = "در حال انتقال به صفحه ورود گوگل…";
        await signInWithRedirect(state.auth, provider);
        return;
      } catch (redirectError) {
        error = redirectError;
      }
    }
    $("authStatus").textContent = showAuthError(error);
    button.disabled = false;
  }
}

// The classic script in index.html calls this function. This keeps the button
// responsive and lets the page show a useful message if a module/CDN fails.
window.battleShipSignIn = handleGoogleSignIn;

function initializeFirebase() {
  const button = $("googleSignInBtn");
  button.disabled = false;
  if (!configReady) {
    $("configNotice").classList.remove("hidden");
    $("authStatus").textContent = "فایل firebase-config.js ناقص است؛ اطلاعات اتصال Firebase را بررسی کن.";
    return;
  }
  try {
    state.app = initializeApp(firebaseConfig);
    state.auth = getAuth(state.app);
    state.auth.languageCode = "fa";
    state.db = getDatabase(state.app);
    $("authStatus").textContent = "اتصال آماده است؛ برای ساخت حساب یا ورود با گوگل کلیک کن.";

    getRedirectResult(state.auth).catch(error => {
      console.error(error);
      $("authStatus").textContent = showAuthError(error);
      button.disabled = false;
    });

    onAuthStateChanged(state.auth, async user => {
      state.user = user;
      if (!user) {
        if (state.historyUnsub) { state.historyUnsub(); state.historyUnsub = null; }
        $("userChip").classList.add("hidden");
        setScreen("auth");
        $("googleSignInBtn").disabled = false;
        return;
      }
      $("userChip").classList.remove("hidden");
      $("userName").textContent = cleanName(user.displayName);
      $("welcomeName").textContent = cleanName(user.displayName).split(" ")[0];
      const avatar = $("userAvatar");
      avatar.src = user.photoURL || "";
      avatar.onerror = () => { avatar.removeAttribute("src"); avatar.style.background = "#1d4d69"; };
      setScreen("lobby");
      await set(ref(state.db, `users/${user.uid}/profile`), {
        displayName: cleanName(user.displayName),
        photoURL: user.photoURL || "",
        updatedAt: Date.now()
      }).catch(error => console.warn("profile save", error));
      listenHistory();
    });
  } catch (error) {
    console.error(error);
    $("authStatus").textContent = `راه‌اندازی Firebase ناموفق بود: ${error.message}`;
  }
}

async function logout() {
  if (!state.auth) return;
  try {
    resetRoomState();
    await signOut(state.auth);
    showToast("از حساب خارج شدی.");
  } catch (error) { showToast(showAuthError(error), "error"); }
}

function listenHistory() {
  if (!state.user || !state.db) return;
  const historyRef = ref(state.db, `users/${state.user.uid}/history`);
  const unsub = onValue(historyRef, snapshot => {
    const data = snapshot.val() || {};
    state.history = Object.entries(data).map(([id, value]) => ({ id, ...value }))
      .sort((a, b) => (b.finishedAt || 0) - (a.finishedAt || 0));
    renderHistory();
  }, error => showToast(showAuthError(error), "error"));
  state.historyUnsub?.();
  state.historyUnsub = unsub;
}

function renderHistory() {
  const wins = state.history.filter(item => item.result === "win").length;
  const total = state.history.length;
  $("statTotal").textContent = faNumber(total);
  $("statWins").textContent = faNumber(wins);
  $("statRate").textContent = `${faNumber(total ? Math.round(wins / total * 100) : 0)}٪`;
  $("historyCount").textContent = `${faNumber(total)} بازی`;
  $("rankLabel").textContent = wins >= 10 ? "فرمانده ارشد" : wins >= 5 ? "فرمانده باتجربه" : wins >= 1 ? "فرمانده تازه‌کار" : "تازه‌وارد";
  const list = $("historyList");
  if (!total) {
    list.innerHTML = '<div class="empty-state"><span>◷</span><b>هنوز مسابقه‌ای ثبت نشده</b><small>بعد از اولین بازی، نتیجه اینجا نمایش داده می‌شود.</small></div>';
    return;
  }
  list.innerHTML = state.history.slice(0, 12).map(item => {
    const won = item.result === "win";
    return `<article class="history-item"><div class="history-result ${won ? "win" : "loss"}">${won ? "✓" : "×"}</div><div class="history-main"><b>${won ? "پیروزی" : "باخت"} در برابر ${escapeHtml(item.opponentName || "بازیکن")}</b><small>اتاق ${escapeHtml(item.roomCode || "------")} · ${won ? "نتیجه: برد" : "نتیجه: باخت"}</small></div><time class="history-date">${escapeHtml(formatDate(item.finishedAt))}</time></article>`;
  }).join("");
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}

function createRoomCode() {
  let code = "";
  for (let i = 0; i < 6; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
  return code;
}

async function createRoom() {
  if (!state.user) return;
  $("createRoomBtn").disabled = true;
  try {
    let code = createRoomCode();
    let created = false;
    for (let attempt = 0; attempt < 5 && !created; attempt++) {
      const metaRef = roomRef(code, "meta");
      const snap = await get(metaRef);
      if (snap.exists()) { code = createRoomCode(); continue; }
      await set(metaRef, {
        hostUid: state.user.uid,
        hostName: cleanName(state.user.displayName),
        guestUid: null,
        guestName: null,
        status: "waiting",
        turnUid: null,
        winnerUid: null,
        createdAt: Date.now()
      });
      await set(roomRef(code, `ready/${state.user.uid}`), false);
      created = true;
    }
    if (!created) throw new Error("ساخت کد اتاق ناموفق بود. دوباره تلاش کن.");
    watchRoom(code);
    showToast("اتاق ساخته شد. کد را برای بازیکن دوم بفرست.");
  } catch (error) {
    console.error(error);
    showToast(showAuthError(error), "error");
  } finally { $("createRoomBtn").disabled = false; }
}

async function joinRoom() {
  if (!state.user) return;
  const code = $("roomCodeInput").value.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length !== 6) { showToast("کد اتاق باید ۶ حرف یا عدد داشته باشد.", "error"); return; }
  $("joinRoomBtn").disabled = true;
  try {
    const metaRef = roomRef(code, "meta");
    const result = await runTransaction(metaRef, current => {
      if (!current || current.status !== "waiting" || current.guestUid || current.hostUid === state.user.uid) return;
      current.guestUid = state.user.uid;
      current.guestName = cleanName(state.user.displayName);
      current.status = "placing";
      return current;
    });
    if (!result.committed) throw new Error("اتاق پیدا نشد، پر است یا دیگر در انتظار بازیکن نیست.");
    await set(roomRef(code, `ready/${state.user.uid}`), false);
    watchRoom(code);
    showToast("به اتاق پیوستی. ناوگانت را بچین.");
  } catch (error) {
    console.error(error);
    showToast(showAuthError(error), "error");
  } finally { $("joinRoomBtn").disabled = false; }
}

function watchRoom(code) {
  resetRoomState();
  state.roomCode = code;
  state.selectedShip = SHIPS[0].id;
  $("roomCodeLabel").textContent = code;
  $("waitingRoomCode").textContent = code;
  setScreen("game");

  const subscribe = (path, handler) => {
    const unsub = onValue(roomRef(code, path), snap => handler(snap.val()), error => {
      console.error(error);
      showToast(showAuthError(error), "error");
    });
    state.unsubs.push(unsub);
  };

  subscribe("meta", meta => {
    if (!meta) { showToast("اتاق دیگر وجود ندارد.", "error"); backToLobby(); return; }
    state.meta = meta;
    renderRoom();
    if (meta.status === "finished") saveHistory(meta);
  });
  subscribe("ready", ready => { state.ready = ready || {}; renderRoom(); maybeStartGame(); });
  subscribe(`boards/${state.user.uid}`, board => {
    state.ownBoard = board || null;
    if (!board || !board.ready) {
      if (!state.placement?.length) state.placement = makeEmptyFleet();
      renderPlacement();
    }
    renderRoom();
    processIncomingMoves();
  });
  subscribe("moves", moves => { state.moves = moves || {}; renderRoom(); processIncomingMoves(); });
  subscribe("results", results => { state.results = results || {}; renderRoom(); });
}

function renderRoom() {
  const meta = state.meta;
  if (!meta || !state.user) return;
  const hasOpponent = Boolean(meta.guestUid);
  const bothReady = Boolean(state.ready?.[meta.hostUid] && state.ready?.[meta.guestUid]);
  $("waitingPanel").classList.toggle("hidden", !(meta.status === "waiting" && !hasOpponent));
  $("placementPanel").classList.toggle("hidden", !(meta.status === "placing" && !state.ownBoard?.ready));
  $("readyWaitingPanel").classList.toggle("hidden", !(meta.status === "placing" && state.ownBoard?.ready));
  $("battlePanel").classList.toggle("hidden", meta.status !== "playing");
  $("finishedPanel").classList.toggle("hidden", meta.status !== "finished");

  const statusText = {
    waiting: "در انتظار بازیکن دوم",
    placing: "چیدمان ناوگان",
    playing: "مسابقه در جریان",
    finished: "مسابقه پایان یافت"
  }[meta.status] || "وضعیت نامشخص";
  $("gameStatusPill").textContent = statusText;

  if (meta.status === "waiting") {
    $("waitingRoomCode").textContent = state.roomCode;
  }
  if (meta.status === "placing") {
    if (state.ownBoard?.ready) {
      $("readyWaitingPanel").querySelector("b").textContent = bothReady ? "هر دو آماده‌اید" : "چیدمان ثبت شد";
      $("readyWaitingPanel").querySelector("p").textContent = bothReady ? "مسابقه در حال شروع است…" : "منتظر آماده شدن بازیکن دوم هستیم…";
    }
    if (!state.ownBoard?.ready) renderPlacement();
  }
  if (meta.status === "playing") renderBattleBoards();
  if (meta.status === "finished") {
    const won = meta.winnerUid === state.user.uid;
    $("finishedTitle").textContent = won ? "پیروزی! عالی بود." : "این مسابقه را واگذار کردی.";
    $("finishedSubtitle").textContent = `حریف: ${opponentName()} · نتیجه در تاریخچه ذخیره می‌شود.`;
  }
}

async function maybeStartGame() {
  if (!state.roomCode || !state.meta || state.meta.status !== "placing") return;
  const hostUid = state.meta.hostUid;
  const guestUid = state.meta.guestUid;
  if (!hostUid || !guestUid || !state.ready?.[hostUid] || !state.ready?.[guestUid]) return;
  try {
    await runTransaction(roomRef(state.roomCode, "meta"), current => {
      if (!current || current.status !== "placing" || !current.guestUid) return;
      current.status = "playing";
      current.turnUid = current.hostUid;
      current.startedAt = Date.now();
      return current;
    });
  } catch (error) { console.error("start game", error); }
}

function renderPlacement() {
  if (!state.roomCode || state.meta?.status !== "placing" || state.ownBoard?.ready) return;
  if (!state.placement?.length) state.placement = makeEmptyFleet();
  if (!state.selectedShip) state.selectedShip = state.placement.find(ship => !ship.cells.length)?.id || null;
  renderFleetList();
  renderPlacementBoard();
  $("rotateBtn").textContent = `↻ چرخش: ${state.orientation === "h" ? "افقی" : "عمودی"}`;
  const allPlaced = state.placement.every(ship => ship.cells.length === ship.size);
  $("readyBtn").disabled = !allPlaced;
  $("placementHint").textContent = allPlaced
    ? "ناوگان کامل است. برای ورود به مسابقه، چیدمان را تأیید کن."
    : "یک کشتی را انتخاب کن و روی خانه شروع آن در صفحه بزن.";
}

function renderFleetList() {
  $("fleetList").innerHTML = state.placement.map(ship => {
    const done = ship.cells.length === ship.size;
    const active = state.selectedShip === ship.id && !done;
    const squares = Array.from({ length: ship.size }, () => "<i></i>").join("");
    return `<button class="fleet-item ${done ? "done" : ""} ${active ? "active" : ""}" data-ship="${ship.id}" ${done ? "disabled" : ""}><span class="fleet-shape">${squares}</span><b>${escapeHtml(ship.name)}</b><small>${done ? "چیده شد ✓" : `${faNumber(ship.size)} خانه`}</small></button>`;
  }).join("");
  document.querySelectorAll(".fleet-item[data-ship]").forEach(button => button.addEventListener("click", () => {
    state.selectedShip = button.dataset.ship;
    renderPlacement();
  }));
}

function renderPlacementBoard() {
  const cells = new Map();
  state.placement.forEach(ship => ship.cells.forEach(([x, y]) => cells.set(`${x},${y}`, ship.id)));
  const grid = $("placementBoard");
  grid.innerHTML = "";
  for (let y = 0; y < BOARD_SIZE; y++) {
    for (let x = 0; x < BOARD_SIZE; x++) {
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = `cell${cells.has(`${x},${y}`) ? " ship" : ""}`;
      cell.title = `${String.fromCharCode(65 + y)}${x + 1}`;
      cell.setAttribute("aria-label", `خانه ${cell.title}`);
      cell.addEventListener("click", () => placeSelectedShip(x, y));
      grid.appendChild(cell);
    }
  }
}

function placeSelectedShip(x, y) {
  const ship = state.placement.find(item => item.id === state.selectedShip);
  if (!ship || ship.cells.length) return;
  const cells = Array.from({ length: ship.size }, (_, i) => state.orientation === "h" ? [x + i, y] : [x, y + i]);
  if (cells.some(([cx, cy]) => cx < 0 || cy < 0 || cx >= BOARD_SIZE || cy >= BOARD_SIZE)) {
    showToast("این کشتی از محدوده صفحه بیرون می‌رود.", "error"); return;
  }
  const occupied = new Set(state.placement.flatMap(item => item.cells.map(([cx, cy]) => `${cx},${cy}`)));
  if (cells.some(([cx, cy]) => occupied.has(`${cx},${cy}`))) {
    showToast("این خانه با کشتی دیگری هم‌پوشانی دارد.", "error"); return;
  }
  ship.cells = cells;
  state.selectedShip = state.placement.find(item => !item.cells.length)?.id || null;
  renderPlacement();
}

function autoPlaceFleet() {
  const fleet = makeEmptyFleet();
  const occupied = new Set();
  for (const ship of fleet) {
    let placed = false;
    for (let attempt = 0; attempt < 500 && !placed; attempt++) {
      const orientation = Math.random() < .5 ? "h" : "v";
      const x = Math.floor(Math.random() * BOARD_SIZE);
      const y = Math.floor(Math.random() * BOARD_SIZE);
      const cells = Array.from({ length: ship.size }, (_, i) => orientation === "h" ? [x + i, y] : [x, y + i]);
      if (cells.some(([cx, cy]) => cx >= BOARD_SIZE || cy >= BOARD_SIZE || occupied.has(`${cx},${cy}`))) continue;
      ship.cells = cells;
      cells.forEach(([cx, cy]) => occupied.add(`${cx},${cy}`));
      placed = true;
    }
    if (!placed) { showToast("چیدمان خودکار انجام نشد؛ دوباره تلاش کن.", "error"); return; }
  }
  state.placement = fleet;
  state.selectedShip = null;
  renderPlacement();
  showToast("ناوگان به‌صورت خودکار چیده شد.");
}

async function confirmFleet() {
  if (!state.placement.every(ship => ship.cells.length === ship.size)) return;
  $("readyBtn").disabled = true;
  const board = {
    ready: true,
    ships: state.placement.map(ship => ({ id: ship.id, name: ship.name, size: ship.size, cells: ship.cells, hits: [] })),
    createdAt: Date.now()
  };
  try {
    await set(roomRef(state.roomCode, `boards/${state.user.uid}`), board);
    await set(roomRef(state.roomCode, `ready/${state.user.uid}`), true);
    state.ownBoard = board;
    showToast("چیدمان ثبت شد. منتظر حریف بمان.");
    renderRoom();
    await maybeStartGame();
  } catch (error) {
    console.error(error);
    showToast(showAuthError(error), "error");
    $("readyBtn").disabled = false;
  }
}

function renderBattleBoards() {
  if (!state.meta || state.meta.status !== "playing" || !state.user) return;
  const opponent = opponentUid();
  const incomingPending = Object.entries(state.moves).some(([id, move]) =>
    move.targetUid === state.user.uid && !state.results[id]
  );
  const myTurn = state.meta.turnUid === state.user.uid && !incomingPending;
  $("turnTitle").textContent = incomingPending ? "در حال ثبت حرکت قبلی…" : (myTurn ? "نوبت شماست" : `نوبت ${opponentName()}`);
  $("turnSubtitle").textContent = incomingPending ? "نتیجه حرکت بازیکن مقابل در حال همگام‌سازی است." : (myTurn ? "یک خانه از صفحه حریف را انتخاب کن." : "منتظر حرکت بازیکن مقابل باش.");
  $("turnBanner").style.borderColor = myTurn ? "rgba(80,207,220,.3)" : "rgba(255,190,113,.22)";
  $("enemyBoardName").textContent = `صفحه ${opponentName()}`;
  $("myBoardName").textContent = "ناوگان من";

  const incomingResults = Object.values(state.results).filter(result => result.targetUid === state.user.uid);
  const incomingByCell = new Map(incomingResults.map(result => [`${result.x},${result.y}`, result]));
  const shipCells = new Set((state.ownBoard?.ships || []).flatMap(ship => ship.cells.map(([x, y]) => `${x},${y}`)));
  const outgoingMoves = Object.entries(state.moves).filter(([, move]) => move.byUid === state.user.uid && move.targetUid === opponent);
  const outgoingByCell = new Map(outgoingMoves.map(([id, move]) => [`${move.x},${move.y}`, { ...move, result: state.results[id] || null }]));

  drawGrid($("myBattleBoard"), (x, y) => {
    const key = `${x},${y}`;
    const result = incomingByCell.get(key);
    return {
      classes: `${shipCells.has(key) ? " ship" : ""}${result ? (result.hit ? " hit" : " miss") : ""}`,
      disabled: true,
      label: result ? (result.hit ? "برخورد دریافت‌شده" : "حرکت حریف") : "خانه ناوگان"
    };
  });

  drawGrid($("enemyBattleBoard"), (x, y) => {
    const key = `${x},${y}`;
    const move = outgoingByCell.get(key);
    const result = move?.result;
    return {
      classes: result ? (result.hit ? " hit" : " miss") : move ? " pending" : "",
      disabled: !myTurn || Boolean(move) || state.meta.status !== "playing",
      clickable: myTurn && !move && state.meta.status === "playing",
      label: result ? (result.hit ? "برخورد" : "خطا") : move ? "در انتظار نتیجه" : "انتخاب خانه برای حرکت"
    };
  }, (x, y) => fireAt(x, y));

  const latest = Object.entries(state.moves).sort((a, b) => (b[1].at || 0) - (a[1].at || 0))[0];
  if (!latest) $("lastMoveNote").textContent = "هنوز حرکتی انجام نشده است.";
  else {
    const [id, move] = latest;
    const result = state.results[id];
    $("lastMoveNote").textContent = result
      ? `${move.byUid === state.user.uid ? "حرکت شما" : "حرکت حریف"}: ${result.hit ? "برخورد ثبت شد" : "این خانه خالی بود"}.`
      : "حرکت ارسال شد؛ در انتظار ثبت نتیجه…";
  }
}

function drawGrid(container, getCellState, clickHandler) {
  container.innerHTML = "";
  for (let y = 0; y < BOARD_SIZE; y++) {
    for (let x = 0; x < BOARD_SIZE; x++) {
      const spec = getCellState(x, y) || {};
      const button = document.createElement("button");
      button.type = "button";
      button.className = `cell${spec.classes || ""}${spec.clickable ? " enemy-clickable" : ""}`;
      button.disabled = Boolean(spec.disabled);
      button.title = `${String.fromCharCode(65 + y)}${x + 1} — ${spec.label || ""}`;
      button.setAttribute("aria-label", button.title);
      if (clickHandler && spec.clickable) button.addEventListener("click", () => clickHandler(x, y));
      container.appendChild(button);
    }
  }
}

async function fireAt(x, y) {
  if (!state.meta || state.meta.status !== "playing" || state.meta.turnUid !== state.user.uid) return;
  const targetUid = opponentUid();
  if (!targetUid) return;
  const duplicate = Object.values(state.moves).some(move => move.byUid === state.user.uid && move.targetUid === targetUid && move.x === x && move.y === y);
  if (duplicate) return;
  const moveRef = push(roomRef(state.roomCode, "moves"));
  const moveId = moveRef.key;
  const patch = {};
  patch[`moves/${moveId}`] = {
    byUid: state.user.uid,
    targetUid,
    x, y,
    at: Date.now()
  };
  patch["meta/turnUid"] = targetUid;
  try {
    await update(roomRef(state.roomCode), patch);
    showToast("حرکت ارسال شد.");
  } catch (error) {
    console.error(error);
    showToast(showAuthError(error), "error");
  }
}

async function processIncomingMoves() {
  if (!state.user || !state.roomCode || !state.ownBoard?.ships || state.meta?.status !== "playing") return;
  for (const [moveId, move] of Object.entries(state.moves)) {
    if (move.targetUid !== state.user.uid || state.results[moveId] || state.processing.has(moveId)) continue;
    state.processing.add(moveId);
    try {
      const resultSnap = await get(roomRef(state.roomCode, `results/${moveId}`));
      if (resultSnap.exists()) continue;
      const boardSnap = await get(roomRef(state.roomCode, `boards/${state.user.uid}`));
      const board = boardSnap.val();
      if (!board?.ships) continue;
      const ships = board.ships;
      let hit = false;
      let sunk = false;
      for (const ship of ships) {
        if (ship.cells.some(([cx, cy]) => cx === move.x && cy === move.y)) {
          hit = true;
          const key = `${move.x},${move.y}`;
          ship.hits = Array.from(new Set([...(ship.hits || []).map(([hx, hy]) => `${hx},${hy}`), key])).map(value => value.split(",").map(Number));
          sunk = ship.hits.length >= ship.size;
          break;
        }
      }
      const gameOver = ships.every(ship => (ship.hits || []).length >= ship.size);
      const result = {
        byUid: move.byUid,
        targetUid: state.user.uid,
        x: move.x,
        y: move.y,
        hit,
        sunk,
        gameOver,
        at: Date.now()
      };
      const patch = {};
      patch[`boards/${state.user.uid}`] = { ...board, ships, updatedAt: Date.now() };
      patch[`results/${moveId}`] = result;
      if (gameOver) {
        patch["meta/status"] = "finished";
        patch["meta/winnerUid"] = move.byUid;
        patch["meta/finishedAt"] = Date.now();
      } else {
        // پس از ثبت نتیجه، نوبت به بازیکنی برمی‌گردد که شلیک کرده بود.
        patch["meta/turnUid"] = move.byUid;
      }
      await update(roomRef(state.roomCode), patch);
    } catch (error) {
      console.error("process incoming move", error);
      showToast(showAuthError(error), "error");
    } finally {
      state.processing.delete(moveId);
    }
  }
}

async function saveHistory(meta) {
  if (!state.user || !state.roomCode || !meta.winnerUid || !meta.finishedAt) return;
  const key = `${state.user.uid}_${state.roomCode}`;
  if (state.historySaved.has(key)) return;
  state.historySaved.add(key);
  const result = meta.winnerUid === state.user.uid ? "win" : "loss";
  const record = {
    roomCode: state.roomCode,
    result,
    winnerUid: meta.winnerUid,
    opponentName: opponentName(),
    finishedAt: meta.finishedAt,
    savedAt: Date.now()
  };
  try {
    await set(ref(state.db, `users/${state.user.uid}/history/${state.roomCode}`), record);
  } catch (error) {
    state.historySaved.delete(key);
    console.error(error);
    showToast("ذخیره تاریخچه انجام نشد: " + showAuthError(error), "error");
  }
}

function backToLobby() {
  resetRoomState();
  setScreen("lobby");
}

async function copyRoomCode() {
  if (!state.roomCode) return;
  try {
    await navigator.clipboard.writeText(state.roomCode);
    showToast("کد اتاق کپی شد.");
  } catch (_) { showToast(`کد اتاق: ${state.roomCode}`); }
}

function bindUI() {
  $("signOutBtn").addEventListener("click", logout);
  $("createRoomBtn").addEventListener("click", createRoom);
  $("joinRoomBtn").addEventListener("click", joinRoom);
  $("roomCodeInput").addEventListener("input", event => { event.target.value = event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""); });
  $("roomCodeInput").addEventListener("keydown", event => { if (event.key === "Enter") joinRoom(); });
  $("copyRoomBtn").addEventListener("click", copyRoomCode);
  $("copyWaitingCodeBtn").addEventListener("click", copyRoomCode);
  $("backToLobbyBtn").addEventListener("click", backToLobby);
  $("finishedLobbyBtn").addEventListener("click", backToLobby);
  $("rotateBtn").addEventListener("click", () => {
    state.orientation = state.orientation === "h" ? "v" : "h";
    renderPlacement();
  });
  $("randomFleetBtn").addEventListener("click", autoPlaceFleet);
  $("readyBtn").addEventListener("click", confirmFleet);
}

bindUI();
initializeFirebase();
