const STORAGE_KEY = "expense-tracker-2026";
const REMINDER_STORAGE_KEY = "expense-tracker-2026-reminder";
const LAST_REMINDER_STORAGE_KEY = "expense-tracker-2026-last-reminder";
const REMINDER_REPEAT_KEY = "expense-tracker-2026-reminder-repeat";
const REMINDER_DAYS_KEY = "expense-tracker-2026-reminder-days";

const months = [
  "Jan 26",
  "Feb 26",
  "March 26",
  "April 26",
  "May 26",
  "June 26",
  "July 26",
  "Aug 26",
  "Sept 26",
  "Oct 26",
  "Nov 26",
  "Dec 26",
];

const state = loadState();
let activeMonth = monthLabelForDate(new Date());
let reminderTimeoutId = null;
let deferredInstallPrompt = null;

const expenseForm = document.querySelector("#expense-form");
const loanForm = document.querySelector("#loan-form");
const earningForm = document.querySelector("#earning-form");
const sheetBody = document.querySelector("#sheet-body");
const loanBody = document.querySelector("#loan-body");
const earningBody = document.querySelector("#earning-body");
const monthTabs = document.querySelector("#month-tabs");
const reminderTimeInput = document.querySelector("#reminder-time");
const reminderStatusText = document.querySelector("#reminder-status-text");
const reminderStatusSub = document.querySelector("#reminder-status-sub");
const reminderDialog = document.querySelector("#reminder-dialog");
const reminderForm = document.querySelector("#reminder-form");
const repeatEverydayRadio = document.querySelector("#repeat-everyday");
const repeatCustomRadio = document.querySelector("#repeat-custom");
const customDaysSelector = document.querySelector("#custom-days-selector");
const testReminderBtn = document.querySelector("#test-reminder");
const navItems = document.querySelectorAll(".nav-item");
const views = document.querySelectorAll(".view");

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

bootstrap();

function bootstrap() {
  if (!months.includes(activeMonth)) {
    activeMonth = months[0];
  }

  ensureMonthBuckets();
  seedToday();
  renderMonthTabs();
  renderActiveMonth();
  renderLoans();
  renderEarnings();
  bindEvents();
  hydrateReminderSettings();
  scheduleNextReminder();
}

function loadState() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    const parsed = JSON.parse(saved);
    if (!parsed.earnings) parsed.earnings = [];
    
    if (parsed.months) {
      Object.keys(parsed.months).forEach(m => {
        parsed.months[m] = parsed.months[m].filter(e => e.name.toLowerCase() !== "salary" && e.paymentType !== "Earning");
        parsed.months[m].forEach(e => {
          if (!e.id) e.id = Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
        });
      });
    }

    if (parsed.loans) {
      parsed.loans.forEach(e => {
        if (!e.id) e.id = Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
      });
    }

    if (parsed.earnings) {
      parsed.earnings.forEach(e => {
        if (!e.id) e.id = Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
      });
    }

    // Persist mapped IDs immediately to prevent desyncs on reload
    localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
    return parsed;
  }

  return {
    months: {},
    loans: [],
    earnings: [],
  };
}

function ensureMonthBuckets() {
  months.forEach((month) => {
    if (!state.months[month]) {
      state.months[month] = [];
    }
  });
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function bindEvents() {
  // Bottom navigation
  navItems.forEach((btn) => {
    btn.addEventListener("click", () => {
      navItems.forEach((nav) => nav.classList.remove("active"));
      btn.classList.add("active");
      const target = btn.dataset.target;
      views.forEach((v) => {
        if (v.id === target) {
          v.classList.remove("hidden");
          v.classList.add("active");
        } else {
          v.classList.add("hidden");
          v.classList.remove("active");
        }
      });
    });
  });

  expenseForm.addEventListener("submit", handleExpenseSubmit);
  loanForm.addEventListener("submit", handleLoanSubmit);
  earningForm.addEventListener("submit", handleEarningSubmit);

  document.querySelector("#save-reminder").addEventListener("click", () => {
    const selected = reminderTimeInput.value;
    if (!selected) {
      updateReminderSummary("Not set", "Choose a time first.");
      return;
    }

    const repeatType = repeatEverydayRadio.checked ? "everyday" : "custom";
    const selectedDays = Array.from(document.querySelectorAll(".day-chip input:checked")).map(el => Number(el.value));

    if (repeatType === "custom" && selectedDays.length === 0) {
      updateReminderSummary("Not set", "Please select at least one day for custom repeat.");
      return;
    }

    localStorage.setItem(REMINDER_STORAGE_KEY, selected);
    localStorage.setItem(REMINDER_REPEAT_KEY, repeatType);
    localStorage.setItem(REMINDER_DAYS_KEY, JSON.stringify(selectedDays));
    
    scheduleNextReminder();
    hydrateReminderSettings();
  });

  document.querySelector("#enable-notifications").addEventListener("click", async () => {
    if (!("Notification" in window)) {
      updateReminderSummary("Error", "This browser does not support notifications.");
      return;
    }
    const permission = await Notification.requestPermission();
    hydrateReminderSettings(); // Will update the text automatically based on permission
  });

  repeatEverydayRadio.addEventListener("change", () => {
    customDaysSelector.classList.add("hidden");
  });
  repeatCustomRadio.addEventListener("change", () => {
    customDaysSelector.classList.remove("hidden");
  });

  testReminderBtn.addEventListener("click", () => {
    triggerReminder(true);
  });

  document.querySelector("#export-month").addEventListener("click", exportMonthCsv);
  document.querySelector("#export-loans").addEventListener("click", exportLoansCsv);
  document.querySelector("#export-earnings").addEventListener("click", exportEarningsCsv);

  document.querySelector("#dismiss-reminder").addEventListener("click", () => {
    reminderDialog.close();
  });

  reminderForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const formData = new FormData(reminderForm);
    const txnType = formData.get("txnType").toString();
    const entryData = {
      date: isoToday(),
      name: formData.get("name").toString().trim(),
      amount: Number(formData.get("amount")),
      paymentType: formData.get("paymentType").toString(),
      note: formData.get("note").toString().trim(),
    };

    if (txnType === "Earning") {
      addEarningEntry({
        date: entryData.date,
        source: entryData.name,
        amount: entryData.amount,
        paymentType: entryData.paymentType,
        note: entryData.note,
      });
    } else {
      addExpenseEntry(entryData);
    }

    reminderForm.reset();
    reminderDialog.close();
  });
}

function handleExpenseSubmit(event) {
  event.preventDefault();
  const formData = new FormData(expenseForm);
  const txnType = formData.get("txnType").toString();

  if (txnType === "Earning") {
    addEarningEntry({
      date: formData.get("date").toString(),
      source: formData.get("name").toString().trim(),
      amount: Number(formData.get("amount")),
      paymentType: formData.get("paymentType").toString(),
      note: formData.get("note").toString().trim(),
    });
  } else {
    addExpenseEntry({
      date: formData.get("date").toString(),
      name: formData.get("name").toString().trim(),
      amount: Number(formData.get("amount")),
      paymentType: formData.get("paymentType").toString(),
      note: formData.get("note").toString().trim(),
    });
  }

  expenseForm.reset();
  seedToday();
}

function handleLoanSubmit(event) {
  event.preventDefault();
  const formData = new FormData(loanForm);
  const given = Number(formData.get("given"));
  const remaining = Number(formData.get("remaining"));
  const total = given + remaining;

  state.loans.unshift({
    id: Date.now().toString(36) + Math.random().toString(36).substr(2, 5),
    name: formData.get("name").toString().trim(),
    date: formData.get("date").toString(),
    given,
    total,
    remaining,
  });

  saveState();
  renderLoans();
  loanForm.reset();
  document.querySelector("#loan-date").value = isoToday();
}

function addExpenseEntry(entry) {
  if (!entry.name || Number.isNaN(entry.amount) || entry.amount <= 0 || !entry.date) {
    return;
  }

  const monthName = monthLabelForDate(new Date(`${entry.date}T12:00:00`));
  if (!state.months[monthName]) {
    state.months[monthName] = [];
  }

  state.months[monthName].unshift({
    id: Date.now().toString(36) + Math.random().toString(36).substr(2, 5),
    date: entry.date,
    day: weekdayForDate(entry.date),
    name: entry.name,
    amount: roundMoney(entry.amount),
    paymentType: entry.paymentType,
    note: entry.note || "",
  });

  activeMonth = monthName;
  saveState();
  renderMonthTabs();
  renderActiveMonth();
}

function handleEarningSubmit(event) {
  event.preventDefault();
  const formData = new FormData(earningForm);
  addEarningEntry({
    date: formData.get("date").toString(),
    source: formData.get("source").toString().trim(),
    amount: Number(formData.get("amount")),
    paymentType: formData.get("paymentType").toString(),
    note: formData.get("note").toString().trim(),
  });

  earningForm.reset();
  document.querySelector("#earning-date").value = isoToday();
}

function addEarningEntry(entry) {
  if (!entry.source || Number.isNaN(entry.amount) || entry.amount <= 0 || !entry.date) {
    return;
  }
  
  state.earnings.unshift({
    id: Date.now().toString(36) + Math.random().toString(36).substr(2, 5),
    date: entry.date,
    source: entry.source,
    amount: roundMoney(entry.amount),
    paymentType: entry.paymentType || "",
    note: entry.note || "",
  });

  saveState();
  renderEarnings();
  renderActiveMonth(); // updates summary if it was the active month
}

function renderEarnings() {
  earningBody.innerHTML = "";

  if (state.earnings.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "No earning entries yet.";
    earningBody.append(empty);
    return;
  }

  state.earnings.forEach((earning) => {
    const card = document.createElement("article");
    card.className = "list-card";
    card.innerHTML = `
      <div class="list-card-main">
        <strong>${escapeHtml(earning.source)}</strong>
        <span class="list-card-amount accent">${currencyFormatter.format(earning.amount)}</span>
      </div>
      <div class="list-card-sub" style="display: flex; justify-content: space-between; align-items: center; flex-direction: row;">
        <span>${formatDate(earning.date)}</span>
        <div class="item-actions">
          <button class="icon-btn edit-btn" onclick="openEditModal('earning', '${earning.id}')"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg></button>
          <button class="icon-btn delete-btn" onclick="deleteEntry('earning', '${earning.id}')"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"></path><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg></button>
        </div>
      </div>
    `;
    earningBody.append(card);
  });
}

function renderMonthTabs() {
  monthTabs.innerHTML = "";

  months.forEach((month) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `month-tab${month === activeMonth ? " active" : ""}`;
    button.textContent = month;
    button.addEventListener("click", () => {
      activeMonth = month;
      renderMonthTabs();
      renderActiveMonth();
    });
    monthTabs.append(button);
  });
}

function renderActiveMonth() {
  const entries = [...(state.months[activeMonth] || [])].sort((a, b) =>
    a.date < b.date ? 1 : -1
  );
  const totalSpent = entries.reduce((sum, entry) => sum + entry.amount, 0);

  document.querySelector("#monthly-top-total").textContent = currencyFormatter.format(totalSpent);

  sheetBody.innerHTML = "";

  if (entries.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "No entries yet for this month.";
    sheetBody.append(empty);
  } else {
    entries.forEach((entry) => {
      const item = document.createElement("article");
      item.className = "clean-list-item";
      item.innerHTML = `
        <div class="item-left">
          <strong>${escapeHtml(entry.name)}</strong>
          <span class="item-date">${formatDate(entry.date)}</span>
        </div>
        <div class="item-right" style="display: flex; gap: 0.5rem; align-items: center;">
          <span class="item-price" style="margin-right: 0.5rem;">${currencyFormatter.format(entry.amount)}</span>
          <div class="item-actions">
            <button class="icon-btn edit-btn" onclick="openEditModal('expense', '${entry.id}')"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg></button>
            <button class="icon-btn delete-btn" onclick="deleteEntry('expense', '${entry.id}')"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"></path><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg></button>
          </div>
        </div>
      `;
      sheetBody.append(item);
    });
  }

  renderSummary(entries);
}

function renderSummary(entries) {
  const totals = entries.reduce(
    (accumulator, entry) => {
      accumulator.spent += entry.amount;

      if (entry.paymentType === "Debit") {
        accumulator.debit += entry.amount;
      } else if (entry.paymentType === "Credit") {
        accumulator.credit += entry.amount;
      } else if (entry.paymentType === "Cash") {
        accumulator.cash += entry.amount;
      } else if (entry.paymentType === "Loan") {
        accumulator.loan += entry.amount;
      }

      return accumulator;
    },
    { spent: 0, debit: 0, credit: 0, cash: 0, loan: 0 }
  );

  const earningsThisMonth = state.earnings
    .filter(e => monthLabelForDate(new Date(`${e.date}T12:00:00`)) === activeMonth)
    .reduce((sum, e) => sum + e.amount, 0);

  document.querySelector("#total-spent").textContent = currencyFormatter.format(totals.spent);
  document.querySelector("#total-debit").textContent = currencyFormatter.format(totals.debit);
  document.querySelector("#total-credit").textContent = currencyFormatter.format(totals.credit);
  document.querySelector("#total-cash").textContent = currencyFormatter.format(totals.cash);
  document.querySelector("#total-loan").textContent = currencyFormatter.format(totals.loan);
  
  const earningsEl = document.querySelector("#total-earnings");
  if (earningsEl) {
    earningsEl.textContent = currencyFormatter.format(earningsThisMonth);
  }
}

function renderLoans() {
  loanBody.innerHTML = "";

  if (state.loans.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "No loan entries yet.";
    loanBody.append(empty);
    return;
  }

  state.loans.forEach((loan) => {
    const card = document.createElement("article");
    card.className = "list-card";
    card.innerHTML = `
      <div class="list-card-main">
        <strong>${escapeHtml(loan.name)}</strong>
        <span class="list-card-amount">${currencyFormatter.format(loan.remaining)} remaining</span>
      </div>
      <div class="list-card-sub" style="display: flex; justify-content: space-between; align-items: center; flex-direction: row;">
        <div>
          <span style="display: block; margin-bottom: 0.15rem;">${formatDate(loan.date)}</span>
          <span>Given: ${currencyFormatter.format(loan.given)}</span>
        </div>
        <div class="item-actions">
          <button class="icon-btn edit-btn" onclick="openEditModal('loan', '${loan.id}')"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg></button>
          <button class="icon-btn delete-btn" onclick="deleteEntry('loan', '${loan.id}')"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"></path><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg></button>
        </div>
      </div>
    `;
    loanBody.append(card);
  });
}

function hydrateReminderSettings() {
  const savedTime = localStorage.getItem(REMINDER_STORAGE_KEY);
  const repeatType = localStorage.getItem(REMINDER_REPEAT_KEY) || "everyday";
  const customDays = JSON.parse(localStorage.getItem(REMINDER_DAYS_KEY) || "[]");

  if (repeatType === "custom") {
    repeatCustomRadio.checked = true;
    customDaysSelector.classList.remove("hidden");
    customDays.forEach(d => {
      const checkbox = document.querySelector(`.day-chip input[value="${d}"]`);
      if (checkbox) checkbox.checked = true;
    });
  } else {
    repeatEverydayRadio.checked = true;
    customDaysSelector.classList.add("hidden");
  }

  if (savedTime) {
    reminderTimeInput.value = savedTime;
    let notifState = ("Notification" in window && Notification.permission === "granted") ? "Notifications enabled" : "Notifications not enabled";
    let repeatText = repeatType === "everyday" ? "Repeats every day" : `Repeats on selected days`;

    updateReminderSummary("Active", `${notifState} • Scheduled for ${formatTime(savedTime)} • ${repeatText}`);
  } else {
    reminderTimeInput.value = "20:00";
    updateReminderSummary("Not set", "Configure your reminder to get started.");
  }
}

function updateReminderSummary(statusLabel, statusDetail) {
  reminderStatusText.innerHTML = `Status: <strong>${statusLabel}</strong>`;
  reminderStatusSub.textContent = statusDetail;
}

function bindPwaEvents() {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    installAppButton.hidden = false;
    installStatus.textContent =
      "This app can be installed on Android. Tap Install app or use Chrome menu > Add to Home screen.";
  });

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    installAppButton.hidden = true;
    installStatus.textContent = "App installed. You can launch it from your home screen.";
  });
}

async function installApp() {
  if (!deferredInstallPrompt) {
    installStatus.textContent =
      "If the install button does not appear on Android, open Chrome menu and choose Add to Home screen.";
    return;
  }

  deferredInstallPrompt.prompt();
  const result = await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  installAppButton.hidden = true;
  installStatus.textContent =
    result.outcome === "accepted"
      ? "Install accepted. Check your home screen."
      : "Install canceled. You can still use Chrome menu > Add to Home screen.";
}

async function shareApp() {
  const shareData = {
    title: "Expense Tracker 2026",
    text: "Install this expense tracker on your Android phone.",
    url: window.location.href,
  };

  if (navigator.share) {
    await navigator.share(shareData);
    return;
  }

  if (navigator.clipboard) {
    await navigator.clipboard.writeText(window.location.href);
    installStatus.textContent = "App link copied.";
    return;
  }

  installStatus.textContent = "Sharing is not supported in this browser.";
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) {
    installStatus.textContent = "Offline install is limited in this browser.";
    return;
  }

  window.addEventListener("load", async () => {
    try {
      await navigator.serviceWorker.register("./sw.js");
    } catch (error) {
      installStatus.textContent = "Could not enable offline mode for this device.";
    }
  });
}

function scheduleNextReminder() {
  if (reminderTimeoutId) {
    clearTimeout(reminderTimeoutId);
  }

  const reminderTime = localStorage.getItem(REMINDER_STORAGE_KEY);
  if (!reminderTime) return;

  const repeatType = localStorage.getItem(REMINDER_REPEAT_KEY) || "everyday";
  const customDays = JSON.parse(localStorage.getItem(REMINDER_DAYS_KEY) || "[]");

  const [hours, minutes] = reminderTime.split(":").map(Number);
  
  let next = new Date();
  next.setHours(hours, minutes, 0, 0);

  if (next <= new Date()) {
    next.setDate(next.getDate() + 1);
  }

  if (repeatType === "custom" && customDays.length > 0) {
    while (!customDays.includes(next.getDay())) {
      next.setDate(next.getDate() + 1);
    }
  }

  const delay = next.getTime() - Date.now();
  reminderTimeoutId = window.setTimeout(() => {
    triggerReminder();
    scheduleNextReminder();
  }, delay);
}

function triggerReminder(isTest = false) {
  const today = isoToday();
  const lastPromptDay = localStorage.getItem(LAST_REMINDER_STORAGE_KEY);

  if (!isTest && lastPromptDay === today) {
    return;
  }

  if (!isTest) {
    localStorage.setItem(LAST_REMINDER_STORAGE_KEY, today);
  }

  if ("Notification" in window && Notification.permission === "granted") {
    new Notification("Expense Tracker", {
      body: "What kind of service or product did you buy today, and how much did you spend?",
    });
  }

  document.querySelector("#modal-name").value = "";
  document.querySelector("#modal-amount").value = "";
  document.querySelector("#modal-payment").value = "Debit";
  document.querySelector("#modal-note").value = "";
  reminderDialog.showModal();
}

function exportMonthCsv() {
  const entries = state.months[activeMonth] || [];
  const lines = [
    ["Date", "Day", "Name", "Amount", "Payment Type", "Note", "Record Type", "Month"].join(","),
    ...entries.map((entry) =>
      [
        entry.date,
        csvEscape(entry.day),
        csvEscape(entry.name),
        entry.amount.toFixed(2),
        csvEscape(entry.paymentType),
        csvEscape(entry.note || ""),
        "Expense",
        csvEscape(activeMonth)
      ].join(",")
    )
  ];

  downloadCsv(lines.join("\n"), `${activeMonth.replace(/\s+/g, "-").toLowerCase()}-expenses.csv`);
}

function exportLoansCsv() {
  const lines = [
    ["Name", "Date", "Given", "Total", "Remaining"].join(","),
    ...state.loans.map((loan) =>
      [
        csvEscape(loan.name),
        loan.date,
        loan.given.toFixed(2),
        loan.total.toFixed(2),
        loan.remaining.toFixed(2)
      ].join(",")
    )
  ];
  downloadCsv(lines.join("\n"), "loans-export.csv");
}

function exportEarningsCsv() {
  const lines = [
    ["Date", "Source", "Amount", "Payment Type", "Note"].join(","),
    ...state.earnings.map((earning) =>
      [
        earning.date,
        csvEscape(earning.source),
        earning.amount.toFixed(2),
        csvEscape(earning.paymentType),
        csvEscape(earning.note || "")
      ].join(",")
    )
  ];
  downloadCsv(lines.join("\n"), "earnings-export.csv");
}

function downloadCsv(csvContent, filename) {
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function monthLabelForDate(date) {
  return months[date.getMonth()];
}

function weekdayForDate(dateString) {
  return new Date(`${dateString}T12:00:00`).toLocaleDateString("en-US", {
    weekday: "short",
  });
}

function formatDate(dateString) {
  return new Date(`${dateString}T12:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatTime(timeString) {
  const [hours, minutes] = timeString.split(":").map(Number);
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);
  return date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
}

function isoToday() {
  const today = new Date();
  const month = `${today.getMonth() + 1}`.padStart(2, "0");
  const day = `${today.getDate()}`.padStart(2, "0");
  return `${today.getFullYear()}-${month}-${day}`;
}

function seedToday() {
  document.querySelector("#entry-date").value = isoToday();
  document.querySelector("#loan-date").value = isoToday();
}

function csvEscape(value) {
  const text = String(value ?? "");
  if (text.includes(",") || text.includes('"') || text.includes("\n")) {
    return `"${text.replaceAll('"', '""')}"`;
  }

  return text;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function roundMoney(amount) {
  return Math.round(amount * 100) / 100;
}

window.deleteEntry = function(type, id) {
  const dialog = document.createElement("dialog");
  dialog.className = "reminder-dialog";
  dialog.innerHTML = `
    <form id="dynamic-delete-form" class="reminder-dialog-form">
      <div>
        <h2 style="color: #D94646; margin-bottom: 0.5rem;">Delete Entry</h2>
        <p style="color: var(--text-light); line-height: 1.4; font-size: 0.95rem;">Are you sure you want to permanently delete this entry? This action cannot be undone.</p>
      </div>
      <div class="reminder-actions mt-3">
        <button type="button" class="ghost-button dismiss-delete">Cancel</button>
        <button type="button" class="primary-button confirm-delete" style="background: #D94646;">Delete</button>
      </div>
    </form>
  `;
  document.body.appendChild(dialog);
  dialog.showModal();

  dialog.querySelector(".dismiss-delete").addEventListener("click", () => {
    dialog.close();
    dialog.remove();
  });

  dialog.querySelector(".confirm-delete").addEventListener("click", () => {
    if (type === "expense") {
      for (const month in state.months) {
        const idx = state.months[month].findIndex(e => e.id === id);
        if (idx !== -1) {
          state.months[month].splice(idx, 1);
          break;
        }
      }
      saveState();
      renderActiveMonth();
    } else if (type === "loan") {
      const idx = state.loans.findIndex(e => e.id === id);
      if (idx !== -1) state.loans.splice(idx, 1);
      saveState();
      renderLoans();
    } else if (type === "earning") {
      const idx = state.earnings.findIndex(e => e.id === id);
      if (idx !== -1) state.earnings.splice(idx, 1);
      saveState();
      renderEarnings();
      renderActiveMonth();
    }
    
    dialog.close();
    dialog.remove();
  });
};

window.openEditModal = function(type, id) {
  let entry = null;
  let title = "Edit Entry";
  let fieldsHtml = "";

  if (type === "expense") {
    for (const month in state.months) {
      entry = state.months[month].find(e => e.id === id);
      if (entry) break;
    }
    if (!entry) return;
    title = "Edit Expense";
    fieldsHtml = `
      <label class="stacked-field full-width mt-3">
        <span>Product</span>
        <input id="edit-name" type="text" value="${escapeHtml(entry.name)}" required />
      </label>
      <label class="stacked-field mt-3">
        <span>Price</span>
        <input id="edit-amount" type="number" inputmode="decimal" step="0.01" min="0" value="${entry.amount}" required />
      </label>
      <label class="stacked-field mt-3">
        <span>Date</span>
        <input id="edit-date" type="date" value="${entry.date}" required />
      </label>
    `;
  } else if (type === "loan") {
    entry = state.loans.find(e => e.id === id);
    if (!entry) return;
    title = "Edit Loan";
    fieldsHtml = `
      <label class="stacked-field full-width mt-3">
        <span>Name</span>
        <input id="edit-name" type="text" value="${escapeHtml(entry.name)}" required />
      </label>
      <div class="row-flex mt-3" style="display: flex; gap: 1rem;">
        <label class="stacked-field" style="flex: 1;">
          <span>Amount Given</span>
          <input id="edit-given" type="number" inputmode="decimal" step="0.01" min="0" value="${entry.given}" required />
        </label>
        <label class="stacked-field" style="flex: 1;">
          <span>Remaining</span>
          <input id="edit-remaining" type="number" inputmode="decimal" step="0.01" min="0" value="${entry.remaining}" required />
        </label>
      </div>
      <label class="stacked-field mt-3">
        <span>Date</span>
        <input id="edit-date" type="date" value="${entry.date}" required />
      </label>
    `;
  } else if (type === "earning") {
    entry = state.earnings.find(e => e.id === id);
    if (!entry) return;
    title = "Edit Earning";
    fieldsHtml = `
      <label class="stacked-field full-width mt-3">
        <span>Source</span>
        <input id="edit-source" type="text" value="${escapeHtml(entry.source)}" required />
      </label>
      <label class="stacked-field mt-3">
        <span>Amount</span>
        <input id="edit-amount" type="number" inputmode="decimal" step="0.01" min="0" value="${entry.amount}" required />
      </label>
      <label class="stacked-field mt-3">
        <span>Date</span>
        <input id="edit-date" type="date" value="${entry.date}" required />
      </label>
    `;
  }

  const dialog = document.createElement("dialog");
  dialog.className = "reminder-dialog";
  dialog.innerHTML = `
    <form id="dynamic-edit-form" class="reminder-dialog-form">
      <div>
        <p class="eyebrow">Modify</p>
        <h2>${title}</h2>
      </div>
      ${fieldsHtml}
      <div class="reminder-actions mt-3">
        <button type="button" class="ghost-button dismiss-edit">Cancel</button>
        <button type="submit" class="primary-button">Save Changes</button>
      </div>
    </form>
  `;
  document.body.appendChild(dialog);
  dialog.showModal();

  dialog.querySelector(".dismiss-edit").addEventListener("click", () => {
    dialog.close();
    dialog.remove();
  });

  dialog.querySelector("#dynamic-edit-form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (type === "expense") {
      const oldDate = new Date(entry.date + "T12:00:00");
      const oldMonthName = monthLabelForDate(oldDate);
      const newDateStr = document.querySelector("#edit-date").value;
      const newMonthName = monthLabelForDate(new Date(newDateStr + "T12:00:00"));
      
      entry.name = document.querySelector("#edit-name").value.trim();
      entry.amount = Number(document.querySelector("#edit-amount").value);
      entry.date = newDateStr;

      if (oldMonthName !== newMonthName) {
        state.months[oldMonthName] = state.months[oldMonthName].filter(x => x.id !== id);
        if (!state.months[newMonthName]) state.months[newMonthName] = [];
        state.months[newMonthName].unshift(entry);
      }
      renderActiveMonth();

    } else if (type === "loan") {
      entry.name = document.querySelector("#edit-name").value.trim();
      entry.given = Number(document.querySelector("#edit-given").value);
      entry.remaining = Number(document.querySelector("#edit-remaining").value);
      entry.total = entry.given + entry.remaining;
      entry.date = document.querySelector("#edit-date").value;
      renderLoans();

    } else if (type === "earning") {
      entry.source = document.querySelector("#edit-source").value.trim();
      entry.amount = Number(document.querySelector("#edit-amount").value);
      entry.date = document.querySelector("#edit-date").value;
      renderEarnings();
      renderActiveMonth();
    }
    
    saveState();
    dialog.close();
    dialog.remove();
  });
};
