const TRANSLATIONS = {
  pl: {
    subtitle: "Najedź na sylwetkę dla Pickup Quote, wpisz nazwę u góry lub kliknij kafelek po podpowiedzi.",
    hardmodeTitle: "Brak podpowiedzi oraz wymagana dokładna pisownia (przedrostki i znaki specjalne)",
    unlockedLabel: "Odblokowano:",
    resetBtn: "Resetuj postęp",
    globalPlaceholder: "Wpisz pełną nazwę przedmiotu i wciśnij Enter...",
    globalSubmit: "Odblokuj",
    modalPlaceholder: "Wpisz nazwę przedmiotu i wciśnij Enter...",
    modalSubmit: "Sprawdź",
    hintQualityBtn: "Pokaż Quality",
    hintPoolBtn: "Pokaż Item Pool",
    otherSection: "Inne",
    loadError: "Nie udało się wczytać data/items.json. Uruchom lokalny serwer HTTP.",
    globalNotFound: (name) => `Nie znaleziono przedmiotu "${name}"`,
    globalNotFoundHard: (name) => `Niepoprawna nazwa "${name}" (Hardmode wymaga dokładnej pisowni)`,
    globalAlreadyUnlocked: (name) => `"${name}" jest już odblokowany!`,
    globalUnlocked: (name, ver) => `Odblokowano: ${name} (${ver})!`,
    modalWrong: (name) => `Niepoprawna nazwa ("${name}"). Spróbuj ponownie!`,
    modalWrongHard: (name) => `Niepoprawna nazwa ("${name}") (pamiętaj o przedrostkach i znakach specjalnych). Spróbuj ponownie!`,
    resetConfirm: "Na pewno chcesz wyczyścić wszystkie odblokowane przedmioty?"
  },
  en: {
    subtitle: "Hover over a silhouette for its Pickup Quote, type the name at the top, or click a tile for hints.",
    hardmodeTitle: "No hints and exact spelling required (prefixes and special characters)",
    unlockedLabel: "Unlocked:",
    resetBtn: "Reset progress",
    globalPlaceholder: "Type full item name and press Enter...",
    globalSubmit: "Unlock",
    modalPlaceholder: "Type item name and press Enter...",
    modalSubmit: "Check",
    hintQualityBtn: "Show Quality",
    hintPoolBtn: "Show Item Pool",
    otherSection: "Other",
    loadError: "Failed to load data/items.json. Run a local HTTP server.",
    globalNotFound: (name) => `Item "${name}" not found`,
    globalNotFoundHard: (name) => `Incorrect name "${name}" (Hardmode requires exact spelling)`,
    globalAlreadyUnlocked: (name) => `"${name}" is already unlocked!`,
    globalUnlocked: (name, ver) => `Unlocked: ${name} (${ver})!`,
    modalWrong: (name) => `Incorrect name ("${name}"). Try again!`,
    modalWrongHard: (name) => `Incorrect name ("${name}") (remember prefixes and special characters). Try again!`,
    resetConfirm: "Are you sure you want to clear all unlocked items?"
  }
};

let currentLang = localStorage.getItem("tboi_lang") || "pl";
let allItems = [];
let unlockedIds = new Set(JSON.parse(localStorage.getItem("tboi_unlocked_ids") || "[]"));
let hardmodeWins = new Set(JSON.parse(localStorage.getItem("tboi_hardmode_wins") || "[]"));
let isHardmode = localStorage.getItem("tboi_hardmode_enabled") === "true";

let activeItem = null;
let feedbackTimeout = null;

const elContainer = document.getElementById("collection-container");
const elUnlockedCount = document.getElementById("unlocked-count");
const elTotalCount = document.getElementById("total-count");
const btnReset = document.getElementById("btn-reset");
const chkHardmode = document.getElementById("hardmode-checkbox");
const elHardmodeLabel = document.getElementById("hardmode-label");
const btnLang = document.getElementById("btn-lang");
const elUiSubtitle = document.getElementById("ui-subtitle");
const elUiUnlockedLabel = document.getElementById("ui-unlocked-label");

// Globalny pasek na górze
const elGlobalInput = document.getElementById("global-guess-input");
const btnGlobalSubmit = document.getElementById("btn-global-submit");
const elGlobalFeedback = document.getElementById("global-feedback");

// Tooltip
const elTooltip = document.getElementById("hover-tooltip");
const elTooltipVersion = document.getElementById("tooltip-version");
const elTooltipQuote = document.getElementById("tooltip-quote");
const elTooltipName = document.getElementById("tooltip-name");

// Modal
const elModal = document.getElementById("guess-modal");
const btnCloseModal = document.getElementById("btn-close-modal");
const elModalVersion = document.getElementById("modal-version");
const elModalHardmodeBadge = document.getElementById("modal-hardmode-badge");
const elModalId = document.getElementById("modal-id");
const elModalSprite = document.getElementById("modal-sprite");
const elModalQuote = document.getElementById("modal-quote");
const elModalRevealedName = document.getElementById("modal-revealed-name");

const elModalHintsRow = document.getElementById("modal-hints-row");
const btnHintQuality = document.getElementById("btn-hint-quality");
const btnHintPool = document.getElementById("btn-hint-pool");
const elModalHintQuality = document.getElementById("modal-hint-quality");
const elModalHintPool = document.getElementById("modal-hint-pool");

const elSearchWrapper = document.getElementById("modal-search-wrapper");
const elInput = document.getElementById("guess-input");
const btnSubmitGuess = document.getElementById("btn-submit-guess");
const elFeedback = document.getElementById("feedback-msg");

function t() {
  return TRANSLATIONS[currentLang] || TRANSLATIONS.pl;
}

function applyLanguage() {
  const dict = t();
  document.documentElement.lang = currentLang;
  // Przycisk pokazuje język, na który przełączymy po kliknięciu
  btnLang.textContent = currentLang === "pl" ? "EN" : "PL";

  elUiSubtitle.textContent = dict.subtitle;
  elHardmodeLabel.title = dict.hardmodeTitle;
  elUiUnlockedLabel.textContent = dict.unlockedLabel;
  btnReset.textContent = dict.resetBtn;
  elGlobalInput.placeholder = dict.globalPlaceholder;
  btnGlobalSubmit.textContent = dict.globalSubmit;
  elInput.placeholder = dict.modalPlaceholder;
  btnSubmitGuess.textContent = dict.modalSubmit;
  btnHintQuality.textContent = dict.hintQualityBtn;
  btnHintPool.textContent = dict.hintPoolBtn;

  if (allItems.length > 0) {
    renderCollectionGrid();
  }
}

btnLang.addEventListener("click", () => {
  currentLang = currentLang === "pl" ? "en" : "pl";
  localStorage.setItem("tboi_lang", currentLang);
  applyLanguage();
});

// Normalizacja dla trybu normalnego:
// usuwa dopiski w nawiasach (np. "(Thin)", "(Large)"), przedrostki (the/a/an), spacje i znaki specjalne
function normalizeName(str) {
  const withoutParensAndPrefix = str
    .toLowerCase()
    .replace(/\([^)]*\)/g, "")
    .trim()
    .replace(/^(the|a|an)\s+/i, "");

  const clean = withoutParensAndPrefix.replace(/[^a-z0-9]/g, "");
  return clean || str.toLowerCase().replace(/\s+/g, "");
}

// Sprawdzanie nazwy w zależności od włączonego trybu
// Sprawdzanie nazwy w zależności od włączonego trybu
function matchesItemName(userInput, itemName) {
  if (isHardmode) {
    // Hardmode: dokładna pisownia (przedrostki, spacje i znaki specjalne), ale bez względu na wielkość liter
    return userInput.trim().toLowerCase() === itemName.trim().toLowerCase();
  }
  return normalizeName(userInput) === normalizeName(itemName);
}

async function init() {
  chkHardmode.checked = isHardmode;
  applyLanguage();

  try {
    const res = await fetch("data/items.json");
    allItems = await res.json();
    elTotalCount.textContent = allItems.length;
    updateProgress();
    renderCollectionGrid();
  } catch (err) {
    elContainer.innerHTML = `<p>${t().loadError}</p>`;
    console.error(err);
  }
}

chkHardmode.addEventListener("change", () => {
  isHardmode = chkHardmode.checked;
  localStorage.setItem("tboi_hardmode_enabled", isHardmode);

  if (!elModal.classList.contains("hidden") && activeItem && !unlockedIds.has(activeItem.id)) {
    openItemModal(activeItem);
  }
});

function updateProgress() {
  elUnlockedCount.textContent = unlockedIds.size;
  localStorage.setItem("tboi_unlocked_ids", JSON.stringify([...unlockedIds]));
  localStorage.setItem("tboi_hardmode_wins", JSON.stringify([...hardmodeWins]));
}

function renderCollectionGrid() {
  elContainer.innerHTML = "";

  const versionOrder = ["Rebirth", "Afterbirth", "Afterbirth+", "Repentance", "Repentance+"];
  const grouped = {};

  allItems.forEach((item) => {
    const ver = item.version || t().otherSection;
    if (!grouped[ver]) grouped[ver] = [];
    grouped[ver].push(item);
  });

  const sortedVersions = [
    ...versionOrder.filter((v) => grouped[v]),
    ...Object.keys(grouped).filter((v) => !versionOrder.includes(v))
  ];

  sortedVersions.forEach((version) => {
    const section = document.createElement("section");
    section.className = "version-section";

    const heading = document.createElement("h2");
    heading.className = "version-title";
    heading.textContent = `${version} (${grouped[version].length})`;
    section.appendChild(heading);

    const grid = document.createElement("div");
    grid.className = "items-grid";

    grouped[version].forEach((item) => {
      const cell = document.createElement("div");
      cell.className = "item-cell";
      cell.dataset.id = item.id;

      if (unlockedIds.has(item.id)) {
        cell.classList.add("unlocked");
        if (hardmodeWins.has(item.id)) {
          cell.classList.add("hardmode-win");
        }
      }

      if (item.sprite) {
        const img = document.createElement("img");
        img.src = item.sprite;
        img.alt = "Item";
        img.loading = "lazy";
        cell.appendChild(img);
      }

      cell.addEventListener("mouseenter", (e) => showTooltip(e, item));
      cell.addEventListener("mousemove", moveTooltip);
      cell.addEventListener("mouseleave", hideTooltip);
      cell.addEventListener("click", () => openItemModal(item));

      grid.appendChild(cell);
    });

    section.appendChild(grid);
    elContainer.appendChild(section);
  });
}

function unlockItemOnGrid(item, scrollToCell = false) {
  unlockedIds.add(item.id);
  if (isHardmode) {
    hardmodeWins.add(item.id);
  }
  updateProgress();

  const cell = elContainer.querySelector(`.item-cell[data-id="${item.id}"]`);
  if (cell) {
    cell.classList.add("unlocked");
    if (isHardmode) cell.classList.add("hardmode-win");

    if (scrollToCell) {
      cell.scrollIntoView({ behavior: "smooth", block: "center" });
      cell.classList.remove("just-unlocked");
      void cell.offsetWidth;
      cell.classList.add("just-unlocked");
    }
  }
}

// --- GLOBALNY PASEK NA GÓRZE ---
function setGlobalFeedback(text, type) {
  elGlobalFeedback.textContent = text;
  elGlobalFeedback.className = `global-feedback ${type}`;
  clearTimeout(feedbackTimeout);
  feedbackTimeout = setTimeout(() => {
    elGlobalFeedback.textContent = "";
    elGlobalFeedback.className = "global-feedback";
  }, 3500);
}

elGlobalInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    handleGlobalTextSubmit(elGlobalInput.value);
  }
});

btnGlobalSubmit.addEventListener("click", () => {
  handleGlobalTextSubmit(elGlobalInput.value);
});

function handleGlobalTextSubmit(rawText) {
  const dict = t();
  if (!rawText.trim()) return;

  const matchedItems = allItems.filter((item) => matchesItemName(rawText, item.name));

  if (matchedItems.length === 0) {
    const msg = isHardmode
      ? dict.globalNotFoundHard(rawText.trim())
      : dict.globalNotFound(rawText.trim());
    setGlobalFeedback(msg, "error");
    elGlobalInput.select();
    return;
  }

  elGlobalInput.value = "";

  // Szukamy tych z dopasowanych przedmiotów, które nie są jeszcze odblokowane
  const toUnlock = matchedItems.filter((item) => !unlockedIds.has(item.id));

  if (toUnlock.length === 0) {
    const first = matchedItems[0];
    setGlobalFeedback(dict.globalAlreadyUnlocked(first.name), "info");
    const cell = elContainer.querySelector(`.item-cell[data-id="${first.id}"]`);
    if (cell) cell.scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }

  toUnlock.forEach((item, idx) => {
    unlockItemOnGrid(item, idx === 0);
  });

  const unlockedNames = toUnlock.map((i) => `${i.name} (${i.version})`).join(", ");
  setGlobalFeedback(
    currentLang === "pl" ? `Odblokowano: ${unlockedNames}!` : `Unlocked: ${unlockedNames}!`,
    "success"
  );
  elGlobalInput.focus();
}

// --- Tooltip (Hover) ---
function showTooltip(e, item) {
  elTooltipVersion.textContent = item.version;
  elTooltipQuote.textContent = `"${item.pickup_quote}"`;

  if (unlockedIds.has(item.id)) {
    const hmTag = hardmodeWins.has(item.id) ? " ★" : "";
    elTooltipName.textContent = `${item.name} (ID: ${item.id})${hmTag}`;
    elTooltipName.classList.remove("hidden");
  } else {
    elTooltipName.classList.add("hidden");
  }

  elTooltip.classList.remove("hidden");
  moveTooltip(e);
}

function moveTooltip(e) {
  const offset = 14;
  let x = e.clientX + offset;
  let y = e.clientY + offset;

  const rect = elTooltip.getBoundingClientRect();
  if (x + rect.width > window.innerWidth - 10) {
    x = e.clientX - rect.width - offset;
  }
  if (y + rect.height > window.innerHeight - 10) {
    y = e.clientY - rect.height - offset;
  }

  elTooltip.style.left = `${x}px`;
  elTooltip.style.top = `${y}px`;
}

function hideTooltip() {
  elTooltip.classList.add("hidden");
}

// --- Modal (Kliknięcie w ikonę) ---
function openItemModal(item) {
  hideTooltip();
  activeItem = item;
  const isUnlocked = unlockedIds.has(item.id);

  elModalVersion.textContent = item.version;
  elModalQuote.textContent = `"${item.pickup_quote}"`;
  elModalSprite.src = item.sprite || "";

  elInput.value = "";
  elFeedback.classList.add("hidden");

  if (isUnlocked) {
    showUnlockedState();
  } else {
    elModalSprite.classList.add("silhouette");
    elModalId.classList.add("hidden");
    elModalRevealedName.classList.add("hidden");
    elModalHintQuality.classList.add("hidden");
    elModalHintPool.classList.add("hidden");
    elSearchWrapper.classList.remove("hidden");

    if (isHardmode) {
      elModalHardmodeBadge.classList.remove("hidden");
      elModalHintsRow.classList.add("hidden");
    } else {
      elModalHardmodeBadge.classList.add("hidden");
      elModalHintsRow.classList.remove("hidden");
      btnHintQuality.disabled = false;
      btnHintPool.disabled = false;
    }
  }

  elModal.classList.remove("hidden");
  if (!isUnlocked) elInput.focus();
}

function showUnlockedState() {
  elModalSprite.classList.remove("silhouette");
  elModalId.textContent = `ID: ${activeItem.id}`;
  elModalId.classList.remove("hidden");

  if (hardmodeWins.has(activeItem.id)) {
    elModalHardmodeBadge.classList.remove("hidden");
  } else {
    elModalHardmodeBadge.classList.add("hidden");
  }

  elModalRevealedName.textContent = activeItem.name;
  elModalRevealedName.classList.remove("hidden");

  elModalHintsRow.classList.add("hidden");
  const stars = "⭐".repeat(Number(activeItem.quality) || 0);
  elModalHintQuality.textContent = `Quality: ${activeItem.quality} ${stars}`;
  elModalHintQuality.classList.remove("hidden");

  elModalHintPool.textContent = `Item Pool: ${activeItem.pools.join(", ")}`;
  elModalHintPool.classList.remove("hidden");

  elSearchWrapper.classList.add("hidden");
  elFeedback.classList.add("hidden");
}

btnHintQuality.addEventListener("click", () => {
  if (!activeItem || isHardmode) return;
  const stars = "⭐".repeat(Number(activeItem.quality) || 0);
  elModalHintQuality.textContent = `Quality: ${activeItem.quality} ${stars}`;
  elModalHintQuality.classList.remove("hidden");
  btnHintQuality.disabled = true;
});

btnHintPool.addEventListener("click", () => {
  if (!activeItem || isHardmode) return;
  elModalHintPool.textContent = `Item Pool: ${activeItem.pools.join(", ")}`;
  elModalHintPool.classList.remove("hidden");
  btnHintPool.disabled = true;
});

elInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    checkModalGuessByText(elInput.value);
  }
});

btnSubmitGuess.addEventListener("click", () => {
  checkModalGuessByText(elInput.value);
});

function checkModalGuessByText(rawText) {
  const dict = t();
  if (!activeItem || !rawText.trim()) return;

  if (matchesItemName(rawText, activeItem.name)) {
    unlockItemOnGrid(activeItem, false);
    showUnlockedState();
  } else {
    elFeedback.textContent = isHardmode
      ? dict.modalWrongHard(rawText.trim())
      : dict.modalWrong(rawText.trim());
    elFeedback.classList.remove("hidden");
    elInput.select();
  }
}

// Zamykanie modala
btnCloseModal.addEventListener("click", () => elModal.classList.add("hidden"));
elModal.addEventListener("click", (e) => {
  if (e.target === elModal) elModal.classList.add("hidden");
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !elModal.classList.contains("hidden")) {
    elModal.classList.add("hidden");
  }
});

// Reset postępu
btnReset.addEventListener("click", () => {
  if (confirm(t().resetConfirm)) {
    unlockedIds.clear();
    hardmodeWins.clear();
    updateProgress();
    renderCollectionGrid();
  }
});

init();