"use strict";

(() => {
  const STORAGE_KEY = "daymark.dashboard.v1";
  const LEGACY_KEYS = ["tasks", "notes", "progress"];
  const QUOTES = [
    "Great things are done by a series of small things brought together.",
    "You do not have to see the whole staircase, just take the first step.",
    "It always seems impossible until it's done.",
    "The secret of getting ahead is getting started.",
    "Make each day your masterpiece."
  ];
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const byId = (id) => document.getElementById(id);
  const makeId = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const todayKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const parseDate = (value) => {
    if (!value) return null;
    const date = new Date(`${value.slice(0, 10)}T00:00:00`);
    return Number.isNaN(date.getTime()) ? null : date;
  };
  const dateLabel = (value, options = { month: "short", day: "numeric" }) => {
    const date = parseDate(value);
    return date ? date.toLocaleDateString(undefined, options) : "No due date";
  };
  const clamp = (number, minimum, maximum) => Math.min(maximum, Math.max(minimum, number));
  const text = (value, max = 500) => typeof value === "string" ? value.trim().slice(0, max) : "";

  function initialState() {
    return {
      schemaVersion: 1,
      profile: { name: "", accent: "#6d5ce8", theme: "system", sidebarCollapsed: false },
      dailyGoalMinutes: 60,
      studyTimer: defaultStudyTimer(),
      tasks: [],
      notes: [],
      events: [],
      sessions: [],
      documentFolders: ["Unfiled"]
    };
  }

  function defaultStudyTimer() {
    return {
      mode: "pomodoro", phase: "focus", running: false, startedAt: null,
      plannedSeconds: 25 * 60, remainingSeconds: 25 * 60, accumulatedSeconds: 0,
      subject: "", customDurationMinutes: 45
    };
  }

  function normalizeState(candidate) {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) throw new Error("The backup must contain a dashboard object.");
    if (candidate.schemaVersion !== 1) throw new Error("This backup uses an unsupported schema version.");
    const state = initialState();
    const profile = candidate.profile && typeof candidate.profile === "object" ? candidate.profile : {};
    state.profile.name = text(profile.name, 60);
    state.profile.accent = /^#[0-9a-f]{6}$/i.test(profile.accent) ? profile.accent : state.profile.accent;
    state.profile.theme = ["system", "light", "dark"].includes(profile.theme) ? profile.theme : "light";
    state.profile.sidebarCollapsed = profile.sidebarCollapsed === true;
    state.dailyGoalMinutes = Number.isFinite(candidate.dailyGoalMinutes) ? clamp(Math.round(candidate.dailyGoalMinutes), 5, 1440) : 60;
    const timer = candidate.studyTimer && typeof candidate.studyTimer === "object" ? candidate.studyTimer : {};
    const timerMode = ["pomodoro", "custom", "stopwatch"].includes(timer.mode) ? timer.mode : "pomodoro";
    const timerPhase = timerMode !== "stopwatch" && timer.phase === "break" ? "break" : "focus";
    const customDurationMinutes = Number.isFinite(timer.customDurationMinutes) ? clamp(Math.round(timer.customDurationMinutes), 1, 180) : 45;
    const timerStart = Number.isFinite(timer.startedAt) && timer.startedAt > 0 && timer.startedAt <= Date.now() ? timer.startedAt : null;
    const timerRunning = timer.running === true && timerStart !== null;
    const defaultPlannedSeconds = timerPhase === "break" ? 5 * 60 : timerMode === "custom" ? customDurationMinutes * 60 : 25 * 60;
    state.studyTimer = {
      mode: timerMode,
      phase: timerPhase,
      running: timerRunning,
      startedAt: timerRunning ? timerStart : null,
      plannedSeconds: timerMode === "stopwatch" ? 0 : Number.isFinite(timer.plannedSeconds) ? clamp(Math.round(timer.plannedSeconds), 1, 10800) : defaultPlannedSeconds,
      remainingSeconds: timerMode === "stopwatch" ? 0 : Number.isFinite(timer.remainingSeconds) ? clamp(Math.round(timer.remainingSeconds), 1, 10800) : defaultPlannedSeconds,
      accumulatedSeconds: Number.isFinite(timer.accumulatedSeconds) ? clamp(Math.round(timer.accumulatedSeconds), 0, 86400) : 0,
      subject: text(timer.subject, 60),
      customDurationMinutes
    };

    const list = (key) => {
      if (candidate[key] === undefined) return [];
      if (!Array.isArray(candidate[key])) throw new Error(`The ${key} field must be a list.`);
      if (candidate[key].length > 10000) throw new Error(`The ${key} list is too large.`);
      return candidate[key];
    };
    const validId = (item) => typeof item.id === "string" && item.id.length > 0 && item.id.length <= 100;
    const dateOrEmpty = (value) => {
      if (value === "") return true;
      if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
      const date = new Date(`${value}T00:00:00`);
      return !Number.isNaN(date.getTime()) && todayKey(date) === value;
    };

    state.tasks = list("tasks").map((item) => {
      if (!item || typeof item !== "object" || !validId(item) || !text(item.title, 160)) throw new Error("A task in this backup is invalid.");
      if (!dateOrEmpty(item.dueDate)) throw new Error("A task due date in this backup is invalid.");
      const priority = ["High", "Med", "Low"].includes(item.priority) ? item.priority : "Med";
      const reminder = typeof item.reminderAt === "string" && item.reminderAt.length <= 40 && !Number.isNaN(Date.parse(item.reminderAt)) ? new Date(item.reminderAt).toISOString() : "";
      const subtasks = Array.isArray(item.subtasks) ? item.subtasks.slice(0, 100).map((subtask) => ({
        id: subtask && typeof subtask === "object" && validId(subtask) ? subtask.id : makeId(),
        title: text(typeof subtask === "string" ? subtask : subtask && subtask.title, 120),
        completed: Boolean(subtask && typeof subtask === "object" && subtask.completed)
      })).filter((subtask) => subtask.title) : [];
      const completed = item.completed === true || item.status === "done";
      return {
        id: item.id, title: text(item.title, 160), priority, category: text(item.category, 40) || "Personal",
        categoryColor: /^#[0-9a-f]{6}$/i.test(item.categoryColor) ? item.categoryColor : "#6d5ce8",
        notes: text(item.notes, 2000), subtasks, recurrence: ["daily", "weekly", "monthly"].includes(item.recurrence) ? item.recurrence : "none",
        status: completed ? "done" : item.status === "inprogress" ? "inprogress" : "todo",
        dueDate: item.dueDate || "", reminderAt: reminder, completed, createdAt: validTimestamp(item.createdAt),
        completedAt: optionalTimestamp(item.completedAt), reminderSent: item.reminderSent === true
      };
    });
    state.notes = list("notes").map((item) => {
      if (!item || typeof item !== "object" || !validId(item) || typeof item.title !== "string") throw new Error("A note in this backup is invalid.");
      return { id: item.id, title: text(item.title, 120), content: typeof item.content === "string" ? item.content.slice(0, 20000) : "", category: text(item.category, 40) || "Personal", pinned: item.pinned === true, createdAt: validTimestamp(item.createdAt), updatedAt: validTimestamp(item.updatedAt) };
    });
    state.events = list("events").map((item) => {
      if (!item || typeof item !== "object" || !validId(item) || !text(item.title, 120) || typeof item.start !== "string" || item.start.length > 40 || Number.isNaN(Date.parse(item.start))) throw new Error("An event in this backup is invalid.");
      const end = typeof item.end === "string" && item.end.length <= 40 && !Number.isNaN(Date.parse(item.end)) ? new Date(item.end).toISOString() : "";
      const start = new Date(item.start).toISOString();
      if (end && Date.parse(end) < Date.parse(start)) throw new Error("An event end in this backup must be after its start.");
      return { id: item.id, title: text(item.title, 120), start, end, category: text(item.category, 40) || "Personal", reminderSent: item.reminderSent === true };
    });
    state.sessions = list("sessions").map((item) => {
      if (!item || typeof item !== "object" || !validId(item) || typeof item.date !== "string" || !item.date || !dateOrEmpty(item.date) || !Number.isFinite(item.durationSeconds) || item.durationSeconds <= 0) throw new Error("A study session in this backup is invalid.");
      return { id: item.id, date: item.date, subject: text(item.subject, 60) || "General", durationSeconds: clamp(Math.round(item.durationSeconds), 1, 86400), completedAt: validTimestamp(item.completedAt) };
    });
    const folders = Array.isArray(candidate.documentFolders) ? candidate.documentFolders : ["Unfiled"];
    state.documentFolders = ["Unfiled", ...new Set(folders.map((folder) => text(folder, 40)).filter(Boolean).filter((folder) => folder !== "Unfiled"))].slice(0, 100);
    return state;
  }

  function validTimestamp(value) {
    return typeof value === "string" && value.length <= 40 && !Number.isNaN(Date.parse(value)) ? new Date(value).toISOString() : new Date().toISOString();
  }

  function optionalTimestamp(value) {
    return typeof value === "string" && value.length <= 40 && !Number.isNaN(Date.parse(value)) ? new Date(value).toISOString() : "";
  }

  let shouldPersistLoadedState = false;

  function loadState() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return normalizeState(JSON.parse(saved));
      const legacyTasks = JSON.parse(localStorage.getItem("tasks") || "[]");
      const state = initialState();
      if (Array.isArray(legacyTasks)) {
        state.tasks = legacyTasks.filter((task) => typeof task === "string" && task.trim()).map((title) => ({
          id: makeId(), title: text(title, 160), priority: "Med", category: "Personal", categoryColor: "#6d5ce8",
          notes: "", subtasks: [], recurrence: "none", status: "todo", dueDate: "", reminderAt: "",
          completed: false, createdAt: new Date().toISOString(), completedAt: "", reminderSent: false
        }));
      }
      const legacyNote = localStorage.getItem("notes") || "";
      if (legacyNote.trim()) state.notes.push({ id: makeId(), title: "My notes", content: legacyNote.slice(0, 20000), category: "Personal", pinned: false, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
      const oldProgress = Number(localStorage.getItem("progress"));
      if (Number.isFinite(oldProgress) && oldProgress > 0) state.dailyGoalMinutes = 60;
      shouldPersistLoadedState = state.tasks.length > 0 || state.notes.length > 0;
      return state;
    } catch (error) {
      console.error("Could not read dashboard data.", error);
      window.setTimeout(() => showToast("Saved dashboard data could not be read. A new dashboard was opened.", "error"), 0);
      return initialState();
    }
  }

  let state = loadState();
  if (shouldPersistLoadedState) saveState();
  let activeNoteId = null;
  let taskDateView = "all";
  let taskDisplay = "list";
  let calendarView = "week";
  let calendarCursor = new Date();
  let selectedCalendarDate = todayKey();
  let timerMode = state.studyTimer.mode;
  let timerPhase = state.studyTimer.phase;
  let timerRemaining = state.studyTimer.remainingSeconds;
  let timerInterval = null;
  let timerStartedAt = state.studyTimer.startedAt || 0;
  let timerPlannedSeconds = state.studyTimer.plannedSeconds;
  let timerAccumulatedSeconds = state.studyTimer.accumulatedSeconds;
  let timerSubject = state.studyTimer.subject;
  let waitingWorker = null;
  let noteSaveTimeout = null;
  let docsDb = null;
  let docsLoaded = false;
  let docsLoading = false;
  let docsLoadError = false;
  let docsRecords = [];
  let docLayout = "grid";
  let draggedTaskId = null;
  let previewObjectUrl = null;
  const DOC_DB_NAME = "daymark-documents-v1";
  const DOC_STORE_NAME = "files";
  const DOC_MAX_BYTES = 20 * 1024 * 1024;
  const DOC_TYPES = {
    pdf: ["application/pdf"],
    doc: ["application/msword"],
    docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
    txt: ["text/plain"],
    xls: ["application/vnd.ms-excel"],
    xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
    ppt: ["application/vnd.ms-powerpoint"],
    pptx: ["application/vnd.openxmlformats-officedocument.presentationml.presentation"]
  };

  function saveState(showError = true) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (error) {
      console.error("Could not save dashboard data.", error);
      if (showError) showToast("Could not save. Your browser storage may be full or disabled.", "error");
      return false;
    }
  }

  function node(tag, className = "", content = "") {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (content !== "") element.textContent = content;
    return element;
  }

  function clear(element) {
    while (element.firstChild) element.removeChild(element.firstChild);
  }

  function showToast(message, type = "success") {
    const region = byId("toastRegion");
    const toast = node("div", `toast toast-${type}`, message);
    toast.setAttribute("role", type === "error" ? "alert" : "status");
    region.appendChild(toast);
    window.setTimeout(() => toast.remove(), 4200);
  }

  function setTheme() {
    const effectiveTheme = state.profile.theme === "system"
      ? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
      : state.profile.theme;
    document.documentElement.dataset.theme = effectiveTheme;
    document.documentElement.style.setProperty("--accent", state.profile.accent);
    document.querySelector('meta[name="theme-color"]').content = effectiveTheme === "dark" ? "#151923" : "#f5f7fb";
    byId("themeModeLabel").textContent = state.profile.theme.charAt(0).toUpperCase() + state.profile.theme.slice(1);
    byId("themeModeLabel").parentElement.title = `Theme: ${state.profile.theme}`;
    byId("themeModeLabel").parentElement.setAttribute("aria-label", `Theme: ${state.profile.theme}. Activate to change.`);
    document.body.classList.toggle("sidebar-collapsed", state.profile.sidebarCollapsed);
    const name = state.profile.name || "Your dashboard";
    byId("profileName").textContent = name;
    byId("profileAvatar").textContent = name.charAt(0).toUpperCase() || "Y";
  }

  function goToView(viewName) {
    const allowed = ["overview", "tasks", "notes", "docs", "study", "calendar"];
    if (!allowed.includes(viewName)) return;
    $$(".view-panel").forEach((panel) => {
      const active = panel.id === `view-${viewName}`;
      panel.hidden = !active;
      panel.classList.toggle("active", active);
    });
    $$(".nav-link[data-view]").forEach((link) => link.classList.toggle("active", link.dataset.view === viewName));
    byId("currentSection").textContent = viewName.charAt(0).toUpperCase() + viewName.slice(1);
    if (viewName === "overview" || viewName === "study") drawCharts();
    if (viewName === "calendar") renderCalendar();
    if (viewName === "docs" && !docsLoaded) loadDocs();
    window.location.hash = viewName;
  }

  function renderDateAndClock() {
    const now = new Date();
    byId("todayLabel").textContent = now.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
    byId("welcomeDate").textContent = now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
    const hour = now.getHours();
    const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
    byId("welcomeTitle").textContent = `${greeting}${state.profile.name ? `, ${state.profile.name}` : ""}`;
    byId("liveClock").textContent = now.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    byId("dailyQuote").textContent = QUOTES[Math.floor(now.getDate() % QUOTES.length)];
  }

  function startOfWeek(date) {
    const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    return start;
  }

  function dateInRange(value, start, endExclusive) {
    const date = parseDate(value);
    return date && date >= start && date < endExclusive;
  }

  function taskMatchesDateView(task) {
    if (taskDateView === "all") return true;
    if (!task.dueDate) return false;
    const due = parseDate(task.dueDate);
    const today = new Date();
    const start = taskDateView === "day" ? new Date(today.getFullYear(), today.getMonth(), today.getDate()) :
      taskDateView === "week" ? startOfWeek(today) : new Date(today.getFullYear(), today.getMonth(), 1);
    const end = taskDateView === "day" ? new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1) :
      taskDateView === "week" ? new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7) :
        new Date(start.getFullYear(), start.getMonth() + 1, 1);
    return due && due >= start && due < end;
  }

  function renderTasks() {
    const list = byId("taskList");
    const board = byId("taskBoard");
    clear(list);
    ["kanbanTodo", "kanbanInprogress", "kanbanDone"].forEach((id) => clear(byId(id)));
    const query = byId("taskSearch").value.trim().toLowerCase();
    const status = byId("taskStatusFilter").value;
    const priority = byId("taskPriorityFilter").value;
    const sort = byId("taskSort").value;
    const priorities = { High: 0, Med: 1, Low: 2 };
    const visible = state.tasks.filter((task) => {
      const matchesQuery = `${task.title} ${task.category} ${task.notes} ${task.subtasks.map((subtask) => subtask.title).join(" ")}`.toLowerCase().includes(query);
      return matchesQuery && taskMatchesDateView(task) && (status === "all" || (status === "done") === task.completed) && (priority === "all" || task.priority === priority);
    }).sort((a, b) => {
      if (sort === "priority") return priorities[a.priority] - priorities[b.priority];
      if (sort === "created") return b.createdAt.localeCompare(a.createdAt);
      if (sort === "title") return a.title.localeCompare(b.title);
      return (a.dueDate || "9999-12-31").localeCompare(b.dueDate || "9999-12-31");
    });
    list.hidden = taskDisplay !== "list";
    board.hidden = taskDisplay !== "kanban";
    $$(".view-tab[data-task-display]").forEach((button) => button.classList.toggle("active", button.dataset.taskDisplay === taskDisplay));
    if (taskDisplay === "list") {
      if (!visible.length) list.appendChild(taskEmptyState(query));
      visible.forEach((task) => list.appendChild(createTaskRow(task)));
    } else {
      const columns = { todo: byId("kanbanTodo"), inprogress: byId("kanbanInprogress"), done: byId("kanbanDone") };
      const counts = { todo: "kanbanTodoCount", inprogress: "kanbanInprogressCount", done: "kanbanDoneCount" };
      Object.keys(columns).forEach((statusName) => {
        const tasks = visible.filter((task) => task.status === statusName);
        byId(counts[statusName]).textContent = String(tasks.length);
        if (!tasks.length) columns[statusName].appendChild(node("p", "kanban-empty", query ? "No matching tasks" : "Drop tasks here"));
        tasks.forEach((task) => columns[statusName].appendChild(createTaskCard(task)));
      });
    }
    const completed = state.tasks.filter((task) => task.completed).length;
    const open = state.tasks.length - completed;
    const overdue = state.tasks.filter((task) => !task.completed && task.dueDate && task.dueDate < todayKey()).length;
    byId("taskStatAll").textContent = String(state.tasks.length);
    byId("taskStatOpen").textContent = String(open);
    byId("taskStatDone").textContent = String(completed);
    byId("taskStatOverdue").textContent = String(overdue);
    byId("navTaskCount").textContent = String(open);
  }

  function taskEmptyState(query) {
    const empty = node("div", "empty-state compact-empty");
    empty.append(node("span", "empty-icon", "✓"), node("h2", "", query ? "No matching tasks" : "Nothing on your list"), node("p", "", query ? "Try a different search or filter." : "Create a task to give your day a clear next step."));
    if (!query) {
      const button = node("button", "button button-secondary", "Add your first task");
      button.type = "button";
      button.dataset.action = "new-task";
      empty.appendChild(button);
    }
    return empty;
  }

  function createTaskMeta(task) {
    const metadata = node("div", "task-meta");
    metadata.appendChild(node("span", `priority-tag priority-${task.priority.toLowerCase()}`, task.priority === "Med" ? "Medium" : task.priority));
    if (task.category) {
      const category = node("span", "category-tag", task.category);
      category.style.setProperty("--category-color", task.categoryColor);
      metadata.appendChild(category);
    }
    if (task.dueDate) metadata.appendChild(node("span", `due-tag${!task.completed && task.dueDate < todayKey() ? " overdue" : ""}`, dateLabel(task.dueDate)));
    if (task.recurrence !== "none") metadata.appendChild(node("span", "recurrence-tag", `Repeats ${task.recurrence}`));
    return metadata;
  }

  function createTaskSubtasks(task) {
    const container = node("div", "task-subtasks");
    task.subtasks.forEach((subtask) => {
      const button = node("button", `subtask-toggle${subtask.completed ? " complete" : ""}`, subtask.completed ? "✓" : "○");
      button.type = "button";
      button.dataset.action = "toggle-subtask";
      button.dataset.id = task.id;
      button.dataset.subtaskId = subtask.id;
      button.setAttribute("aria-label", `${subtask.completed ? "Reopen" : "Complete"} subtask: ${subtask.title}`);
      const label = node("span", subtask.completed ? "subtask-done" : "", subtask.title);
      container.append(button, label);
    });
    return container;
  }

  function createTaskRow(task) {
    const row = node("article", `task-row${task.completed ? " task-done" : ""}`);
    row.style.borderLeftColor = task.categoryColor;
    const checkbox = node("button", "task-check", task.completed ? "✓" : "");
    checkbox.type = "button";
    checkbox.dataset.action = "toggle-task";
    checkbox.dataset.id = task.id;
    checkbox.setAttribute("aria-label", task.completed ? "Mark task as open" : "Mark task as completed");
    checkbox.setAttribute("aria-pressed", String(task.completed));
    const content = node("div", "task-row-content");
    const title = node("button", "task-title", task.title);
    title.type = "button";
    title.dataset.action = "edit-task";
    title.dataset.id = task.id;
    content.append(title, createTaskMeta(task));
    if (task.notes) content.appendChild(node("p", "task-note-preview", task.notes));
    if (task.subtasks.length) content.appendChild(createTaskSubtasks(task));
    const actions = node("div", "row-actions");
    const edit = node("button", "icon-button", "✎");
    edit.type = "button"; edit.dataset.action = "edit-task"; edit.dataset.id = task.id; edit.setAttribute("aria-label", "Edit task");
    const remove = node("button", "icon-button danger-quiet", "×");
    remove.type = "button"; remove.dataset.action = "delete-task"; remove.dataset.id = task.id; remove.setAttribute("aria-label", "Delete task");
    actions.append(edit, remove);
    row.append(checkbox, content, actions);
    return row;
  }

  function createTaskCard(task) {
    const card = node("article", `task-card${task.completed ? " task-done" : ""}`);
    card.draggable = true;
    card.dataset.taskCard = task.id;
    card.style.borderTopColor = task.categoryColor;
    const title = node("button", "task-title", task.title);
    title.type = "button";
    title.dataset.action = "edit-task"; title.dataset.id = task.id;
    card.append(title, createTaskMeta(task));
    if (task.notes) card.appendChild(node("p", "task-note-preview", task.notes));
    if (task.subtasks.length) card.appendChild(createTaskSubtasks(task));
    const footer = node("div", "kanban-card-footer");
    const status = document.createElement("select");
    status.className = "kanban-status-select";
    status.dataset.action = "move-task";
    status.dataset.id = task.id;
    status.setAttribute("aria-label", `Move ${task.title}`);
    [["todo", "To do"], ["inprogress", "In progress"], ["done", "Done"]].forEach(([value, label]) => {
      const option = node("option", "", label); option.value = value; status.appendChild(option);
    });
    status.value = task.status;
    footer.appendChild(status);
    const edit = node("button", "icon-button", "✎");
    edit.type = "button"; edit.dataset.action = "edit-task"; edit.dataset.id = task.id; edit.setAttribute("aria-label", "Edit task");
    footer.appendChild(edit);
    card.appendChild(footer);
    return card;
  }

  function renderNotes() {
    const list = byId("noteList");
    const categorySelect = byId("noteCategoryFilter");
    const selectedCategory = categorySelect.value;
    const categories = [...new Set(state.notes.map((note) => note.category).filter(Boolean))].sort();
    clear(categorySelect);
    const allOption = node("option", "", "All categories");
    allOption.value = "all";
    categorySelect.appendChild(allOption);
    categories.forEach((category) => {
      const option = node("option", "", category);
      option.value = category;
      categorySelect.appendChild(option);
    });
    categorySelect.value = categories.includes(selectedCategory) ? selectedCategory : "all";
    clear(list);
    const query = byId("noteSearch").value.trim().toLowerCase();
    const notes = state.notes.filter((note) => (categorySelect.value === "all" || note.category === categorySelect.value) && `${note.title} ${note.content} ${note.category}`.toLowerCase().includes(query))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt));
    if (!notes.length) list.appendChild(node("p", "muted note-list-empty", query ? "No notes match your search." : "No notes yet. Create one to capture an idea."));
    notes.forEach((note) => {
      const button = node("button", `note-list-item${note.id === activeNoteId ? " selected" : ""}`);
      button.type = "button";
      button.dataset.action = "select-note";
      button.dataset.id = note.id;
      const title = node("span", "note-list-title");
      title.append(node("strong", "", note.title || "Untitled note"));
      if (note.pinned) title.appendChild(node("span", "pin-indicator", "★"));
      button.append(title, node("span", "note-list-preview", note.content.slice(0, 96) || "No content yet"), node("small", "", `${note.category} · ${new Date(note.updatedAt).toLocaleDateString()}`));
      list.appendChild(button);
    });
  }

  function openDocsDatabase() {
    if (!("indexedDB" in window)) return Promise.reject(new Error("This browser does not support local document storage."));
    if (docsDb) return Promise.resolve(docsDb);
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DOC_DB_NAME, 1);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(DOC_STORE_NAME)) {
          const store = database.createObjectStore(DOC_STORE_NAME, { keyPath: "id" });
          store.createIndex("folder", "folder", { unique: false });
          store.createIndex("updatedAt", "updatedAt", { unique: false });
        }
      };
      request.onsuccess = () => {
        docsDb = request.result;
        docsDb.onversionchange = () => { docsDb.close(); docsDb = null; };
        resolve(docsDb);
      };
      request.onerror = () => reject(request.error || new Error("Could not open document storage."));
      request.onblocked = () => reject(new Error("Document storage upgrade is blocked by another open tab."));
    });
  }

  function docsRequest(mode, operation) {
    return openDocsDatabase().then((database) => new Promise((resolve, reject) => {
      const transaction = database.transaction(DOC_STORE_NAME, mode);
      let result;
      const request = operation(transaction.objectStore(DOC_STORE_NAME));
      request.onsuccess = () => { result = request.result; };
      request.onerror = () => reject(request.error || new Error("Document storage request failed."));
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = () => reject(transaction.error || new Error("Document storage transaction failed."));
      transaction.onabort = () => reject(transaction.error || new Error("Document storage transaction was aborted."));
    }));
  }

  async function loadDocs() {
    if (docsLoaded || docsLoading) return;
    docsLoading = true;
    docsLoadError = false;
    byId("docStatus").textContent = "Loading local documents…";
    try {
      docsRecords = await docsRequest("readonly", (store) => store.getAll());
      docsLoaded = true;
      renderDocs();
      renderOverview();
    } catch (error) {
      docsLoadError = true;
      console.error("Could not load local documents.", error);
      byId("docStatus").textContent = "Local document storage could not be opened.";
      showToast(error.message || "Could not load documents.", "error");
      renderOverview();
    } finally {
      docsLoading = false;
    }
  }

  function renderDocs() {
    const list = byId("docList");
    const folderFilter = byId("docFolderFilter");
    const previousFolder = folderFilter.value;
    clear(folderFilter);
    const allFolders = node("option", "", "All folders");
    allFolders.value = "all";
    folderFilter.appendChild(allFolders);
    state.documentFolders.forEach((folder) => {
      const option = node("option", "", folder);
      option.value = folder;
      folderFilter.appendChild(option);
    });
    folderFilter.value = state.documentFolders.includes(previousFolder) ? previousFolder : "all";
    const query = byId("docSearch").value.trim().toLowerCase();
    const visible = docsRecords.filter((record) =>
      (folderFilter.value === "all" || record.folder === folderFilter.value) &&
      `${record.name} ${record.folder}`.toLowerCase().includes(query)
    ).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    clear(list);
    list.classList.toggle("docs-list-view", docLayout === "list");
    $$(".view-tab[data-doc-layout]").forEach((button) => button.classList.toggle("active", button.dataset.docLayout === docLayout));
    const bytes = docsRecords.reduce((sum, record) => sum + record.size, 0);
    byId("docStatus").textContent = `${docsRecords.length} file${docsRecords.length === 1 ? "" : "s"} · ${formatBytes(bytes)} stored in this browser`;
    if (!visible.length) {
      const empty = node("div", "empty-state docs-empty");
      empty.append(node("span", "empty-icon", "▣"), node("h2", "", query || folderFilter.value !== "all" ? "No files found" : "Your document library is empty"), node("p", "", query || folderFilter.value !== "all" ? "Try another search or folder." : "Drop a file here or upload your first document."));
      if (!query && folderFilter.value === "all") {
        const button = node("button", "button button-secondary", "Choose files");
        button.type = "button"; button.dataset.action = "choose-docs";
        empty.appendChild(button);
      }
      list.appendChild(empty);
      return;
    }
    visible.forEach((record) => list.appendChild(createDocumentCard(record)));
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
  }

  function createDocumentCard(record) {
    const extension = record.name.split(".").pop().toLowerCase();
    const card = node("article", "document-card");
    const icon = node("span", `document-type document-${extension}`, extension.toUpperCase());
    const name = node("strong", "document-name", record.name);
    name.title = record.name;
    const details = node("small", "document-details", `${formatBytes(record.size)} · ${record.folder} · ${new Date(record.updatedAt).toLocaleDateString()}`);
    const folder = document.createElement("select");
    folder.className = "document-folder-select";
    folder.dataset.action = "move-document";
    folder.dataset.id = record.id;
    folder.setAttribute("aria-label", `Move ${record.name} to folder`);
    state.documentFolders.forEach((folderName) => {
      const option = node("option", "", folderName);
      option.value = folderName;
      folder.appendChild(option);
    });
    folder.value = state.documentFolders.includes(record.folder) ? record.folder : "Unfiled";
    const actions = node("div", "document-actions");
    if (extension === "pdf" || extension === "txt") {
      const preview = node("button", "icon-button", "◉");
      preview.type = "button"; preview.dataset.action = "preview-document"; preview.dataset.id = record.id; preview.setAttribute("aria-label", `Preview ${record.name}`);
      actions.appendChild(preview);
    }
    const download = node("button", "icon-button", "↓");
    download.type = "button"; download.dataset.action = "download-document"; download.dataset.id = record.id; download.setAttribute("aria-label", `Download ${record.name}`);
    const rename = node("button", "icon-button", "✎");
    rename.type = "button"; rename.dataset.action = "rename-document"; rename.dataset.id = record.id; rename.setAttribute("aria-label", `Rename ${record.name}`);
    const remove = node("button", "icon-button danger-quiet", "×");
    remove.type = "button"; remove.dataset.action = "delete-document"; remove.dataset.id = record.id; remove.setAttribute("aria-label", `Delete ${record.name}`);
    actions.append(download, rename, remove);
    card.append(icon, name, details, folder, actions);
    card.addEventListener("dblclick", () => previewDocument(record.id));
    return card;
  }

  function documentExtension(name) {
    const match = /\.([a-z0-9]+)$/i.exec(name);
    return match ? match[1].toLowerCase() : "";
  }

  async function uploadDocuments(files) {
    const candidates = Array.from(files || []);
    if (!candidates.length) return;
    const valid = [];
    candidates.forEach((file) => {
      const extension = documentExtension(file.name);
      if (!Object.prototype.hasOwnProperty.call(DOC_TYPES, extension)) {
        showToast(`${file.name}: file type is not allowed.`, "error");
      } else if (file.size > DOC_MAX_BYTES) {
        showToast(`${file.name}: exceeds the 20 MiB file limit.`, "error");
      } else if (!file.size) {
        showToast(`${file.name}: empty files are not stored.`, "error");
      } else {
        valid.push({ file, extension });
      }
    });
    if (!valid.length) return;
    byId("docStatus").textContent = `Saving ${valid.length} file${valid.length === 1 ? "" : "s"}…`;
    const folder = byId("docFolderFilter").value === "all" ? "Unfiled" : byId("docFolderFilter").value;
    try {
      const database = await openDocsDatabase();
      const transaction = database.transaction(DOC_STORE_NAME, "readwrite");
      valid.forEach(({ file, extension }) => {
        transaction.objectStore(DOC_STORE_NAME).put({
          id: makeId(),
          name: text(file.name, 180),
          type: DOC_TYPES[extension][0],
          extension,
          size: file.size,
          folder,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          blob: file.slice(0, file.size, DOC_TYPES[extension][0])
        });
      });
      await new Promise((resolve, reject) => {
        transaction.oncomplete = resolve;
        transaction.onerror = () => reject(transaction.error || new Error("Could not save uploaded files."));
        transaction.onabort = () => reject(transaction.error || new Error("Upload was cancelled by browser storage."));
      });
      docsRecords = await docsRequest("readonly", (store) => store.getAll());
      docsLoaded = true;
      renderDocs();
      showToast(`${valid.length} file${valid.length === 1 ? "" : "s"} added to Docs.`);
      renderOverview();
    } catch (error) {
      console.error("Could not store uploaded documents.", error);
      byId("docStatus").textContent = "Upload failed. Check this browser’s available storage.";
      showToast(error.message || "Could not save files to local storage.", "error");
    } finally {
      byId("docFileInput").value = "";
    }
  }

  function findDoc(id) {
    return docsRecords.find((record) => record.id === id);
  }

  async function updateDoc(record) {
    await docsRequest("readwrite", (store) => store.put(record));
    docsRecords = await docsRequest("readonly", (store) => store.getAll());
    renderDocs();
    renderOverview();
  }

  async function moveDocument(id, folder) {
    const record = findDoc(id);
    if (!record || !state.documentFolders.includes(folder)) return;
    const updated = { ...record, folder, updatedAt: new Date().toISOString() };
    try {
      await updateDoc(updated);
      showToast(`Moved to ${folder}.`);
    } catch (error) {
      console.error("Could not move document.", error);
      showToast(error.message || "Could not move document.", "error");
    }
  }

  async function renameDocument(id) {
    const record = findDoc(id);
    if (!record) return;
    const input = window.prompt("Rename file (keep its extension):", record.name);
    if (input === null) return;
    const name = text(input, 180);
    if (!name || /[\\/\u0000-\u001f]/.test(name) || documentExtension(name) !== record.extension) {
      showToast("Use a valid filename and keep its existing extension.", "error");
      return;
    }
    if (docsRecords.some((item) => item.id !== id && item.name.toLowerCase() === name.toLowerCase())) {
      showToast("A file with that name already exists.", "error");
      return;
    }
    const updated = { ...record, name, updatedAt: new Date().toISOString() };
    try {
      await updateDoc(updated);
      showToast("File renamed.");
    } catch (error) {
      console.error("Could not rename document.", error);
      showToast(error.message || "Could not rename file.", "error");
    }
  }

  async function deleteDocument(id) {
    const record = findDoc(id);
    if (!record || !window.confirm(`Delete "${record.name}" from this device? This cannot be undone.`)) return;
    try {
      await docsRequest("readwrite", (store) => store.delete(id));
      docsRecords = docsRecords.filter((item) => item.id !== id);
      renderDocs();
      renderOverview();
      showToast("File deleted from this device.");
    } catch (error) {
      console.error("Could not delete document.", error);
      showToast(error.message || "Could not delete file.", "error");
    }
  }

  function downloadDocument(id) {
    const record = findDoc(id);
    if (!record) return;
    const url = URL.createObjectURL(record.blob);
    const link = node("a");
    link.href = url;
    link.download = record.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  async function previewDocument(id) {
    const record = findDoc(id);
    if (!record || !["pdf", "txt"].includes(record.extension)) return;
    byId("documentPreviewTitle").textContent = record.name;
    byId("documentPreviewStatus").textContent = `${formatBytes(record.size)} · Stored only on this device`;
    byId("documentTextPreview").hidden = true;
    byId("documentPdfPreview").hidden = true;
    if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
    previewObjectUrl = null;
    if (record.extension === "txt") {
      try {
        byId("documentTextPreview").textContent = await record.blob.text();
        byId("documentTextPreview").hidden = false;
      } catch (error) {
        console.error("Could not read text preview.", error);
        showToast("Could not preview this text file.", "error");
        return;
      }
    } else {
      previewObjectUrl = URL.createObjectURL(record.blob);
      byId("documentPdfPreview").src = previewObjectUrl;
      byId("documentPdfPreview").hidden = false;
    }
    byId("documentPreviewDialog").showModal();
  }

  function addDocumentFolder() {
    const value = window.prompt("Folder name:");
    if (value === null) return;
    const folder = text(value, 40);
    if (!folder || /[\\/\u0000-\u001f]/.test(folder)) {
      showToast("Enter a folder name without path separators.", "error");
      return;
    }
    if (state.documentFolders.some((item) => item.toLowerCase() === folder.toLowerCase())) {
      showToast("That folder already exists.", "error");
      return;
    }
    if (state.documentFolders.length >= 100) {
      showToast("The folder limit is 100.", "error");
      return;
    }
    state.documentFolders.push(folder);
    saveState();
    renderDocs();
    byId("docFolderFilter").value = folder;
    renderDocs();
    showToast(`Folder "${folder}" created.`);
  }

  function closeDocumentPreview() {
    if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
    previewObjectUrl = null;
    byId("documentPdfPreview").removeAttribute("src");
  }

  function openNote(note) {
    activeNoteId = note.id;
    byId("noteEmpty").hidden = true;
    byId("noteForm").hidden = false;
    byId("noteTitleInput").value = note.title;
    byId("noteContentInput").value = note.content;
    if (![...byId("noteCategoryInput").options].some((option) => option.value === note.category)) {
      const customCategory = node("option", "", note.category);
      customCategory.value = note.category;
      byId("noteCategoryInput").appendChild(customCategory);
    }
    byId("noteCategoryInput").value = note.category;
    byId("notePinButton").textContent = note.pinned ? "★ Pinned" : "☆ Pin";
    byId("notePinButton").classList.toggle("active", note.pinned);
    byId("noteTimestamp").textContent = `Edited ${new Date(note.updatedAt).toLocaleString()}`;
    byId("noteSaveStatus").textContent = "Saved on this device";
    renderNotes();
  }

  function updateActiveNote() {
    const note = state.notes.find((item) => item.id === activeNoteId);
    if (!note) return;
    note.title = text(byId("noteTitleInput").value, 120) || "Untitled note";
    note.content = byId("noteContentInput").value.slice(0, 20000);
    note.category = text(byId("noteCategoryInput").value, 40) || "Personal";
    note.updatedAt = new Date().toISOString();
    byId("noteTimestamp").textContent = `Edited ${new Date(note.updatedAt).toLocaleString()}`;
    byId("noteSaveStatus").textContent = "Saving…";
    window.clearTimeout(noteSaveTimeout);
    noteSaveTimeout = window.setTimeout(() => {
      noteSaveTimeout = null;
      if (saveState()) {
        byId("noteSaveStatus").textContent = "Saved on this device";
        renderNotes();
        renderOverview();
      } else byId("noteSaveStatus").textContent = "Save failed";
    }, 350);
  }

  function renderOverview() {
    const completed = state.tasks.filter((task) => task.completed).length;
    const open = state.tasks.length - completed;
    const today = todayKey();
    const studiedToday = state.sessions.filter((session) => session.date === today).reduce((sum, session) => sum + session.durationSeconds, 0);
    const sessionsToday = state.sessions.filter((session) => session.date === today).length;
    const streak = calculateStreak();
    byId("overviewCompleted").textContent = String(completed);
    byId("overviewTaskMeta").textContent = `${open} open task${open === 1 ? "" : "s"}`;
    byId("overviewStudy").textContent = formatDuration(studiedToday);
    byId("overviewStudyMeta").textContent = `Daily goal: ${state.dailyGoalMinutes}m · ${sessionsToday} session${sessionsToday === 1 ? "" : "s"}`;
    byId("overviewNotes").textContent = String(state.notes.length);
    byId("overviewStreak").textContent = `${streak} day${streak === 1 ? "" : "s"}`;
    const upcoming = state.tasks.filter((task) => !task.completed && task.dueDate >= today).sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 5);
    const upcomingList = byId("upcomingList");
    clear(upcomingList);
    if (!upcoming.length) upcomingList.appendChild(node("p", "muted empty-inline", "No upcoming deadlines. Add a due date to a task to see it here."));
    upcoming.forEach((task) => {
      const row = node("div", "compact-item");
      const marker = node("span", `compact-marker marker-${task.priority.toLowerCase()}`);
      const details = node("div", "compact-item-main");
      details.append(node("strong", "", task.title), node("small", "", task.category || "Task"));
      row.append(marker, details, node("span", "compact-date", dateLabel(task.dueDate)));
      row.addEventListener("click", () => goToView("tasks"));
      row.tabIndex = 0;
      upcomingList.appendChild(row);
    });

    const agenda = byId("agendaList");
    clear(agenda);
    const now = new Date();
    const endOfAgenda = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7);
    const agendaEntries = [];
    state.events.forEach((event) => {
      const start = new Date(event.start);
      if (!Number.isNaN(start.getTime()) && start >= now && start < endOfAgenda) {
        agendaEntries.push({ kind: "event", date: todayKey(start), time: start.getTime(), title: event.title, detail: start.toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) });
      }
    });
    state.tasks.forEach((task) => {
      const due = parseDate(task.dueDate);
      if (!task.completed && due && due >= new Date(now.getFullYear(), now.getMonth(), now.getDate()) && due < endOfAgenda) {
        agendaEntries.push({ kind: "task", date: task.dueDate, time: due.getTime(), title: task.title, detail: `Task deadline · ${task.priority}` });
      }
    });
    agendaEntries.sort((a, b) => a.time - b.time);
    if (!agendaEntries.length) agenda.appendChild(node("p", "muted empty-inline", "No events or task deadlines in the next seven days."));
    agendaEntries.slice(0, 6).forEach((item) => {
      const row = node("button", "compact-item overview-entry");
      row.type = "button";
      row.dataset.action = "select-agenda-date";
      row.dataset.date = item.date;
      row.appendChild(node("span", `compact-marker ${item.kind === "event" ? "marker-event" : "marker-low"}`));
      const details = node("span", "overview-entry-main");
      details.append(node("strong", "", item.title), node("small", "", item.detail));
      row.appendChild(details);
      agenda.appendChild(row);
    });

    const recentNotes = byId("recentNotesList");
    clear(recentNotes);
    const notes = [...state.notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 4);
    if (!notes.length) recentNotes.appendChild(node("p", "muted empty-inline", "No notes saved on this device."));
    notes.forEach((note) => {
      const row = node("button", "compact-item overview-entry");
      row.type = "button";
      row.dataset.action = "recent-note";
      row.dataset.id = note.id;
      row.appendChild(node("span", "compact-marker"));
      const details = node("span", "overview-entry-main");
      details.append(node("strong", "", note.title || "Untitled note"), node("small", "", `${note.category} · Edited ${new Date(note.updatedAt).toLocaleDateString()}`));
      row.appendChild(details);
      recentNotes.appendChild(row);
    });

    const recentDocs = byId("recentDocsList");
    clear(recentDocs);
    if (!docsLoaded) {
      recentDocs.appendChild(node("p", "muted empty-inline", docsLoadError ? "Local document storage could not be loaded." : "Loading local documents…"));
    } else {
      const documents = [...docsRecords].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 4);
      if (!documents.length) recentDocs.appendChild(node("p", "muted empty-inline", "No documents saved in this browser."));
      documents.forEach((record) => {
        const row = node("button", "compact-item overview-entry");
        row.type = "button";
        row.dataset.action = "navigate";
        row.dataset.target = "docs";
        row.appendChild(node("span", "compact-marker marker-event"));
        const details = node("span", "overview-entry-main");
        details.append(node("strong", "", record.name), node("small", "", `${record.extension.toUpperCase()} · ${formatBytes(record.size)}`));
        row.appendChild(details);
        recentDocs.appendChild(row);
      });
    }
  }

  function calculateStreak() {
    const days = new Set(state.sessions.map((session) => session.date));
    let cursor = new Date();
    if (!days.has(todayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
    let streak = 0;
    while (days.has(todayKey(cursor)) && streak < 3650) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    return streak;
  }

  function formatDuration(seconds) {
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    return hours ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
  }

  function weeklyDates() {
    const start = startOfWeek(new Date());
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(start);
      date.setDate(start.getDate() + index);
      return date;
    });
  }

  function drawBarChart(canvas, values, labels, color, suffix = "") {
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(240, rect.width || 480);
    const height = Number(canvas.getAttribute("height")) || 200;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.scale(ratio, ratio);
    context.clearRect(0, 0, width, height);
    const styles = getComputedStyle(document.documentElement);
    const muted = styles.getPropertyValue("--muted").trim() || "#858b9b";
    const line = styles.getPropertyValue("--border").trim() || "#e8eaf0";
    const accent = color || styles.getPropertyValue("--accent").trim();
    const left = 30, right = 10, top = 12, bottom = 32;
    const chartWidth = width - left - right;
    const chartHeight = height - top - bottom;
    const max = Math.max(1, ...values);
    context.font = "11px system-ui, sans-serif";
    context.textAlign = "center";
    context.strokeStyle = line;
    context.fillStyle = muted;
    for (let index = 0; index < 3; index += 1) {
      const y = top + chartHeight * index / 2;
      context.beginPath(); context.moveTo(left, y); context.lineTo(width - right, y); context.stroke();
    }
    const slot = chartWidth / Math.max(1, values.length);
    const barWidth = Math.min(28, slot * 0.48);
    values.forEach((value, index) => {
      const barHeight = Math.max(value > 0 ? 3 : 0, chartHeight * value / max);
      const x = left + slot * index + (slot - barWidth) / 2;
      const y = top + chartHeight - barHeight;
      context.fillStyle = accent;
      context.beginPath();
      context.roundRect ? context.roundRect(x, y, barWidth, barHeight, 5) : context.rect(x, y, barWidth, barHeight);
      context.fill();
      context.fillStyle = muted;
      context.fillText(labels[index], x + barWidth / 2, height - 9);
      if (value > 0) {
        context.fillStyle = muted;
        context.fillText(`${Math.round(value)}${suffix}`, x + barWidth / 2, Math.max(top + 10, y - 5));
      }
    });
  }

  function drawCharts() {
    const dates = weeklyDates();
    const labels = dates.map((date) => date.toLocaleDateString(undefined, { weekday: "short" }));
    const dateKeys = new Set(dates.map((date) => todayKey(date)));
    const studyByDate = new Map();
    const completedByDate = new Map();
    state.sessions.forEach((session) => {
      if (dateKeys.has(session.date)) studyByDate.set(session.date, (studyByDate.get(session.date) || 0) + session.durationSeconds / 60);
    });
    state.tasks.forEach((task) => {
      const completedAt = task.completedAt ? new Date(task.completedAt) : null;
      const completedDate = completedAt && !Number.isNaN(completedAt.getTime()) ? todayKey(completedAt) : "";
      if (completedDate && dateKeys.has(completedDate)) completedByDate.set(completedDate, (completedByDate.get(completedDate) || 0) + 1);
    });
    const study = dates.map((date) => studyByDate.get(todayKey(date)) || 0);
    const completedTasks = dates.map((date) => completedByDate.get(todayKey(date)) || 0);
    drawBarChart(byId("weeklyChart"), study, labels, null, "m");
    drawBarChart(byId("taskChart"), completedTasks, labels, "#31a879");
    drawBarChart(byId("studyReportChart"), study, labels, null, "m");
    const total = study.reduce((sum, minutes) => sum + minutes, 0);
    const sessions = state.sessions.filter((session) => dateKeys.has(session.date));
    byId("weekStudyTotal").textContent = `${Math.round(total)} min`;
    byId("weekSessionCount").textContent = String(sessions.length);
    byId("weekStudyAverage").textContent = `${Math.round(total / 7)} min`;
    byId("studyStreak").textContent = String(calculateStreak());
    renderStudyProgress();
  }

  function renderStudyProgress() {
    const today = todayKey();
    const todaysSessions = state.sessions.filter((session) => session.date === today);
    const seconds = todaysSessions.reduce((sum, session) => sum + session.durationSeconds, 0);
    const minutes = Math.floor(seconds / 60);
    byId("studyGoalLabel").textContent = `${minutes} / ${state.dailyGoalMinutes} min`;
    byId("studyGoalBar").style.width = `${Math.min(100, minutes / state.dailyGoalMinutes * 100)}%`;
    byId("dailyGoalInput").value = String(state.dailyGoalMinutes);
    byId("todaySessionCount").textContent = `${todaysSessions.length} today`;
    const history = byId("studyHistory");
    clear(history);
    const recentSessions = [...state.sessions].sort((a, b) => b.completedAt.localeCompare(a.completedAt)).slice(0, 8);
    if (!recentSessions.length) history.appendChild(node("p", "muted empty-inline", "No completed study sessions yet."));
    recentSessions.forEach((session) => {
      const row = node("div", "study-session-row");
      const main = node("div", "study-session-main");
      const completedAt = new Date(session.completedAt);
      main.append(
        node("strong", "", session.subject || "General"),
        node("small", "", completedAt.toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }))
      );
      const duration = session.durationSeconds < 60 ? `${session.durationSeconds}s` : formatDuration(session.durationSeconds);
      row.append(main, node("span", "study-session-duration", duration));
      history.appendChild(row);
    });
    const weekStart = startOfWeek(new Date());
    const weekEnd = new Date(weekStart); weekEnd.setDate(weekStart.getDate() + 7);
    const bySubject = new Map();
    state.sessions.filter((session) => {
      const date = parseDate(session.date);
      return date && date >= weekStart && date < weekEnd;
    }).forEach((session) => bySubject.set(session.subject, (bySubject.get(session.subject) || 0) + session.durationSeconds));
    const container = byId("subjectProgress");
    clear(container);
    const subjects = [...bySubject.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    if (!subjects.length) container.appendChild(node("p", "muted empty-inline", "Complete a focus session to start tracking subjects."));
    subjects.forEach(([subject, secondsForSubject]) => {
      const row = node("div", "subject-row");
      const header = node("div", "subject-row-heading");
      header.append(node("strong", "", subject), node("span", "", formatDuration(secondsForSubject)));
      const track = node("div", "progress-track subject-track");
      const fill = node("span");
      fill.style.width = `${Math.min(100, secondsForSubject / (state.dailyGoalMinutes * 60) * 100)}%`;
      track.appendChild(fill);
      row.append(header, track);
      container.appendChild(row);
    });
  }

  function renderCalendar() {
    const grid = byId("calendarGrid");
    clear(grid);
    const base = new Date(calendarCursor.getFullYear(), calendarCursor.getMonth(), calendarCursor.getDate());
    const firstOfMonth = new Date(base.getFullYear(), base.getMonth(), 1);
    const start = calendarView === "month" ? startOfWeek(firstOfMonth) : calendarView === "week" ? startOfWeek(base) : base;
    const days = calendarView === "month" ? 42 : calendarView === "week" ? 7 : 1;
    const end = new Date(start); end.setDate(end.getDate() + days);
    byId("calendarPeriodLabel").textContent = calendarView === "day"
      ? base.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })
      : calendarView === "month"
        ? base.toLocaleDateString(undefined, { month: "long", year: "numeric" })
        : `${start.toLocaleDateString(undefined, { month: "short", day: "numeric" })} – ${new Date(end.getTime() - 86400000).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`;
    if (calendarView !== "day") ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].forEach((day) => grid.appendChild(node("div", "calendar-day-heading", day)));
    for (let index = 0; index < days; index += 1) {
      const date = new Date(start); date.setDate(start.getDate() + index);
      const key = todayKey(date);
      const outsideMonth = calendarView === "month" && date.getMonth() !== base.getMonth();
      const dayTasks = state.tasks.filter((task) => task.dueDate === key);
      const dayEvents = state.events.filter((event) => todayKey(new Date(event.start)) === key);
      const cell = node("button", `calendar-day${key === todayKey() ? " is-today" : ""}${key === selectedCalendarDate ? " is-selected" : ""}${outsideMonth ? " is-other-month" : ""}${dayTasks.length || dayEvents.length ? " has-items" : ""}`);
      cell.type = "button"; cell.dataset.action = "select-calendar-day"; cell.dataset.date = key;
      const header = node("span", "calendar-date-number", calendarView === "day" ? date.toLocaleDateString(undefined, { weekday: "long" }) : `${date.getDate()}`);
      cell.appendChild(header);
      const entries = [...dayEvents.map((event) => ({ title: event.title, kind: "event" })), ...dayTasks.map((task) => ({ title: task.title, kind: task.completed ? "completed" : "task" }))].slice(0, calendarView === "month" ? 2 : calendarView === "week" ? 3 : 8);
      entries.forEach((entry) => {
        const chip = node("span", `calendar-chip ${entry.kind}`, entry.title);
        cell.appendChild(chip);
      });
      const count = dayEvents.length + dayTasks.length;
      if (count > entries.length) cell.appendChild(node("small", "calendar-more", `+${count - entries.length} more`));
      grid.appendChild(cell);
    }
    grid.classList.toggle("single-day", calendarView === "day");
    grid.classList.toggle("month-view", calendarView === "month");
    renderSelectedDay();
  }

  function renderSelectedDay() {
    const key = selectedCalendarDate;
    byId("selectedDayTitle").textContent = parseDate(key)?.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }) || "Selected day";
    const list = byId("selectedDayItems");
    clear(list);
    const tasks = state.tasks.filter((task) => task.dueDate === key);
    const events = state.events.filter((event) => todayKey(new Date(event.start)) === key).sort((a, b) => a.start.localeCompare(b.start));
    if (!tasks.length && !events.length) list.appendChild(node("p", "muted empty-inline", "No tasks or events scheduled for this day."));
    events.forEach((event) => {
      const row = node("div", "compact-item");
      row.append(node("span", "compact-marker marker-event"), node("div", "compact-item-main", event.title), node("span", "compact-date", new Date(event.start).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })));
      const edit = node("button", "icon-button", "✎");
      edit.type = "button"; edit.dataset.action = "edit-event"; edit.dataset.id = event.id; edit.setAttribute("aria-label", "Edit event");
      const remove = node("button", "icon-button danger-quiet", "×");
      remove.type = "button"; remove.dataset.action = "delete-event"; remove.dataset.id = event.id; remove.setAttribute("aria-label", "Delete event");
      row.append(edit, remove);
      list.appendChild(row);
    });
    tasks.forEach((task) => {
      const row = node("div", "compact-item");
      row.append(node("span", `compact-marker marker-${task.priority.toLowerCase()}`), node("div", "compact-item-main", task.title), node("span", "compact-date", task.completed ? "Done" : task.priority));
      const toggle = node("button", "icon-button", task.completed ? "↶" : "✓");
      toggle.type = "button"; toggle.dataset.action = "toggle-task"; toggle.dataset.id = task.id; toggle.setAttribute("aria-label", task.completed ? "Reopen task" : "Complete task");
      row.appendChild(toggle);
      list.appendChild(row);
    });
  }

  function openTaskDialog(task = null) {
    byId("taskForm").reset();
    byId("taskIdInput").value = task ? task.id : "";
    byId("taskDialogTitle").textContent = task ? "Edit task" : "New task";
    if (task) {
      byId("taskTitleInput").value = task.title;
      byId("taskPriorityInput").value = task.priority;
      byId("taskCategoryInput").value = task.category;
      byId("taskCategoryColorInput").value = task.categoryColor;
      byId("taskDueInput").value = task.dueDate;
      byId("taskReminderInput").value = task.reminderAt ? task.reminderAt.slice(0, 16) : "";
      byId("taskNotesInput").value = task.notes;
      byId("taskRecurrenceInput").value = task.recurrence;
      byId("taskSubtasksInput").value = task.subtasks.map((subtask) => subtask.title).join("\n");
    } else {
      byId("taskCategoryColorInput").value = "#6d5ce8";
    }
    byId("taskDialog").showModal();
    byId("taskTitleInput").focus();
  }

  function openEventDialog() {
    openEventEditor(null);
  }

  function localDateTimeInput(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }

  function openEventEditor(event) {
    byId("eventForm").reset();
    byId("eventIdInput").value = event ? event.id : "";
    byId("eventDialogTitle").textContent = event ? "Edit event" : "New event";
    if (event) {
      byId("eventTitleInput").value = event.title;
      byId("eventStartInput").value = localDateTimeInput(event.start);
      byId("eventEndInput").value = localDateTimeInput(event.end);
      byId("eventCategoryInput").value = event.category;
    } else {
      const selected = parseDate(selectedCalendarDate) || new Date();
      byId("eventStartInput").value = `${todayKey(selected)}T09:00`;
      byId("eventEndInput").value = `${todayKey(selected)}T10:00`;
    }
    byId("eventDialog").showModal();
    byId("eventTitleInput").focus();
  }

  function activeTimerSeconds(now = Date.now()) {
    if (timerMode === "stopwatch") {
      return Math.min(86400, timerAccumulatedSeconds + (timerInterval ? Math.max(0, Math.floor((now - timerStartedAt) / 1000)) : 0));
    }
    return timerInterval ? Math.max(0, timerPlannedSeconds - Math.max(0, Math.floor((now - timerStartedAt) / 1000))) : timerRemaining;
  }

  function selectedDuration() {
    if (timerPhase === "break") return 5 * 60;
    if (timerMode === "stopwatch") return 0;
    if (timerMode === "custom") return clamp(Number(byId("customDuration").value) || 45, 1, 180) * 60;
    return 25 * 60;
  }

  function syncTimerState() {
    state.studyTimer = {
      mode: timerMode,
      phase: timerMode === "stopwatch" ? "focus" : timerPhase,
      running: Boolean(timerInterval),
      startedAt: timerInterval ? timerStartedAt : null,
      plannedSeconds: timerMode === "stopwatch" ? 0 : timerPlannedSeconds,
      remainingSeconds: timerMode === "stopwatch" ? 0 : timerRemaining,
      accumulatedSeconds: timerAccumulatedSeconds,
      subject: timerSubject,
      customDurationMinutes: clamp(Number(byId("customDuration").value) || 45, 1, 180)
    };
  }

  function persistTimerState() {
    syncTimerState();
    return saveState();
  }

  function updateTimerModeButtons() {
    $$(".timer-mode [data-timer-mode]").forEach((button) => {
      const active = button.dataset.timerMode === timerMode;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  function formatStopwatch(seconds) {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor(seconds % 3600 / 60);
    const remainder = seconds % 60;
    return hours
      ? `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`
      : `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
  }

  function setTimerDisplay() {
    const elapsedOrRemaining = activeTimerSeconds();
    if (timerMode === "stopwatch") {
      byId("timerDisplay").textContent = formatStopwatch(elapsedOrRemaining);
      byId("timerState").textContent = timerInterval ? "Stopwatch running" : elapsedOrRemaining ? "Stopwatch paused" : "Ready to start";
    } else {
      const minutes = Math.floor(elapsedOrRemaining / 60);
      const seconds = elapsedOrRemaining % 60;
      byId("timerDisplay").textContent = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
      byId("timerState").textContent = timerInterval ? (timerPhase === "focus" ? "Focus in progress" : "Break in progress") : (timerPhase === "break" ? "Break ready" : "Ready to focus");
    }
    byId("timerStartButton").textContent = timerInterval
      ? "Pause"
      : timerMode === "stopwatch" && elapsedOrRemaining
        ? "Resume stopwatch"
        : timerMode === "stopwatch"
          ? "Start stopwatch"
          : timerPhase === "break" ? "Start break" : "Start focus";
    byId("timerFinishButton").hidden = timerMode !== "stopwatch";
    byId("timerFinishButton").disabled = elapsedOrRemaining <= 0;
    byId("timerRing").classList.toggle("timer-running", Boolean(timerInterval));
    updateTimerModeButtons();
  }

  function timerTick() {
    timerRemaining = activeTimerSeconds();
    if (timerMode !== "stopwatch" && timerRemaining <= 0) finishTimerPhase();
    else setTimerDisplay();
  }

  function startTimer() {
    const now = Date.now();
    if (timerInterval) {
      const elapsed = timerMode === "stopwatch"
        ? Math.max(0, Math.floor((now - timerStartedAt) / 1000))
        : Math.min(timerPlannedSeconds, Math.max(0, Math.floor((now - timerStartedAt) / 1000)));
      if (timerMode !== "stopwatch" && elapsed >= timerPlannedSeconds) {
        finishTimerPhase();
        return;
      }
      window.clearInterval(timerInterval);
      timerInterval = null;
      if (timerMode === "stopwatch") {
        timerAccumulatedSeconds = Math.min(86400, timerAccumulatedSeconds + elapsed);
        timerRemaining = timerAccumulatedSeconds;
        timerPlannedSeconds = 0;
      } else {
        if (timerPhase === "focus") timerAccumulatedSeconds += elapsed;
        timerRemaining = Math.max(1, timerPlannedSeconds - elapsed);
        timerPlannedSeconds = timerRemaining;
      }
      timerStartedAt = 0;
      persistTimerState();
      setTimerDisplay();
      return;
    }
    if (timerAccumulatedSeconds === 0 && timerPhase === "focus") timerSubject = text(byId("studySubject").value, 60) || "General";
    if (timerMode === "stopwatch") {
      timerRemaining = timerAccumulatedSeconds;
      timerPlannedSeconds = 0;
    } else {
      if (timerRemaining <= 0) timerRemaining = selectedDuration();
      timerPlannedSeconds = timerRemaining;
    }
    timerStartedAt = now;
    timerInterval = window.setInterval(timerTick, 1000);
    persistTimerState();
    setTimerDisplay();
  }

  function finishTimerPhase() {
    const phaseStartedAt = timerStartedAt;
    const phaseDuration = timerPlannedSeconds;
    if (timerInterval) window.clearInterval(timerInterval);
    timerInterval = null;
    timerStartedAt = 0;
    if (timerPhase === "focus") {
      const completedAt = new Date(phaseStartedAt + phaseDuration * 1000);
      const durationSeconds = Math.min(86400, timerAccumulatedSeconds + phaseDuration);
      state.sessions.push({ id: makeId(), date: todayKey(completedAt), subject: timerSubject || "General", durationSeconds, completedAt: completedAt.toISOString() });
      timerAccumulatedSeconds = 0;
      timerPhase = "break";
      timerRemaining = 5 * 60;
      timerPlannedSeconds = timerRemaining;
      persistTimerState();
      renderOverview();
      drawCharts();
      showToast("Focus session complete. Take a short break.");
      showBrowserNotification("Focus session complete", "Your study session was saved. Time for a break.");
    } else {
      timerPhase = "focus";
      timerAccumulatedSeconds = 0;
      timerRemaining = selectedDuration();
      timerPlannedSeconds = timerRemaining;
      persistTimerState();
      showToast("Break finished. Ready for another focus session?");
    }
    setTimerDisplay();
  }

  function finishStopwatch() {
    const durationSeconds = activeTimerSeconds();
    if (timerInterval) window.clearInterval(timerInterval);
    timerInterval = null;
    timerStartedAt = 0;
    if (durationSeconds > 0) {
      const completedAt = new Date();
      state.sessions.push({ id: makeId(), date: todayKey(completedAt), subject: timerSubject || "General", durationSeconds, completedAt: completedAt.toISOString() });
      timerAccumulatedSeconds = 0;
      timerRemaining = 0;
      timerPlannedSeconds = 0;
      persistTimerState();
      renderOverview();
      drawCharts();
      showToast("Stopwatch session saved.");
    }
    setTimerDisplay();
  }

  function resetTimer() {
    if (timerInterval) window.clearInterval(timerInterval);
    timerInterval = null;
    timerStartedAt = 0;
    timerPhase = "focus";
    timerAccumulatedSeconds = 0;
    timerSubject = text(byId("studySubject").value, 60);
    timerRemaining = timerMode === "stopwatch" ? 0 : selectedDuration();
    timerPlannedSeconds = timerMode === "stopwatch" ? 0 : timerRemaining;
    persistTimerState();
    setTimerDisplay();
  }

  function restoreStudyTimer() {
    const saved = state.studyTimer;
    if (timerInterval) window.clearInterval(timerInterval);
    timerInterval = null;
    timerMode = saved.mode;
    timerPhase = saved.phase;
    timerRemaining = saved.remainingSeconds;
    timerStartedAt = saved.startedAt || 0;
    timerPlannedSeconds = saved.plannedSeconds;
    timerAccumulatedSeconds = saved.accumulatedSeconds;
    timerSubject = saved.subject;
    byId("studySubject").value = saved.subject === "General" ? "" : saved.subject;
    byId("customDuration").value = String(saved.customDurationMinutes);
    byId("customDurationWrap").hidden = timerMode !== "custom";
    updateTimerModeButtons();
    if (saved.running && saved.startedAt) {
      timerStartedAt = saved.startedAt;
      if (timerMode === "stopwatch") {
        timerInterval = window.setInterval(timerTick, 1000);
      } else {
        const elapsed = Math.max(0, Math.floor((Date.now() - timerStartedAt) / 1000));
        if (elapsed >= timerPlannedSeconds) finishTimerPhase();
        else timerInterval = window.setInterval(timerTick, 1000);
      }
    }
    setTimerDisplay();
  }

  function checkReminders() {
    const now = Date.now();
    let changed = false;
    state.tasks.forEach((task) => {
      if (!task.completed && task.reminderAt && !task.reminderSent && new Date(task.reminderAt).getTime() <= now) {
        task.reminderSent = true;
        changed = true;
        const message = `Reminder: ${task.title}`;
        showToast(message);
        showBrowserNotification("Task reminder", task.title);
      }
    });
    state.events.forEach((item) => {
      const reminderTime = new Date(item.start).getTime() - 5 * 60 * 1000;
      if (!item.reminderSent && reminderTime <= now && reminderTime > now - 10 * 60 * 1000) {
        item.reminderSent = true;
        changed = true;
        showToast(`Upcoming event: ${item.title}`);
        showBrowserNotification("Upcoming event", item.title);
      }
    });
    if (changed) saveState(false);
  }

  function exportData() {
    try {
      syncTimerState();
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = node("a");
      anchor.href = url;
      anchor.download = `daymark-backup-${todayKey()}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      showToast("Backup exported.");
    } catch (error) {
      console.error("Could not export dashboard data.", error);
      showToast("Could not export your data.", "error");
    }
  }

  async function importData(file) {
    if (!file || file.size > 5 * 1024 * 1024) {
      showToast("Choose a JSON backup smaller than 5 MB.", "error");
      return;
    }
    try {
      const parsed = JSON.parse(await file.text());
      const imported = normalizeState(parsed);
      if (!window.confirm("Importing replaces the dashboard data currently stored on this device. Continue?")) return;
      const previousState = state;
      state = imported;
      activeNoteId = null;
      if (!saveState()) {
        state = previousState;
        return;
      }
      if (noteSaveTimeout) {
        window.clearTimeout(noteSaveTimeout);
        noteSaveTimeout = null;
      }
      if (timerInterval) {
        window.clearInterval(timerInterval);
        timerInterval = null;
      }
      byId("noteForm").hidden = true;
      byId("noteEmpty").hidden = false;
      renderAll();
      restoreStudyTimer();
      showToast("Backup imported successfully.");
    } catch (error) {
      console.error("Could not import dashboard data.", error);
      showToast(error instanceof SyntaxError ? "That file is not valid JSON." : error.message || "Could not import this backup.", "error");
    } finally {
      byId("importFileInput").value = "";
    }
  }

  function renderAll() {
    setTheme();
    renderDateAndClock();
    renderTasks();
    renderNotes();
    renderOverview();
    drawCharts();
    renderCalendar();
    if (docsLoaded) renderDocs();
    setTimerDisplay();
  }

  function handleClick(event) {
    const target = event.target.closest("[data-action], [data-view], [data-task-view], [data-task-display], [data-calendar-view], [data-doc-layout], [data-timer-mode], [data-format]");
    if (!target) return;
    if (target.matches("[data-view]")) {
      event.preventDefault();
      goToView(target.dataset.view);
      return;
    }
    if (target.dataset.taskView) {
      taskDateView = target.dataset.taskView;
      $$(".view-tab[data-task-view]").forEach((button) => button.classList.toggle("active", button === target));
      renderTasks();
      return;
    }
    if (target.dataset.taskDisplay) {
      taskDisplay = target.dataset.taskDisplay;
      renderTasks();
      return;
    }
    if (target.dataset.docLayout) {
      docLayout = target.dataset.docLayout;
      renderDocs();
      return;
    }
    if (target.dataset.calendarView) {
      calendarView = target.dataset.calendarView;
      $$(".view-tab[data-calendar-view]").forEach((button) => button.classList.toggle("active", button === target));
      renderCalendar();
      return;
    }
    if (target.dataset.timerMode) {
      if (timerInterval) {
        showToast("Pause the timer before changing modes.", "error");
        return;
      }
      if (target.dataset.timerMode === timerMode) return;
      if (timerAccumulatedSeconds > 0 && !window.confirm("Switching timer modes will discard the unfinished session. Continue?")) return;
      timerMode = target.dataset.timerMode;
      timerPhase = "focus";
      timerAccumulatedSeconds = 0;
      timerSubject = text(byId("studySubject").value, 60);
      byId("customDurationWrap").hidden = timerMode !== "custom";
      timerRemaining = selectedDuration();
      timerPlannedSeconds = timerMode === "stopwatch" ? 0 : timerRemaining;
      persistTimerState();
      setTimerDisplay();
      return;
    }
    if (target.dataset.format) {
      formatNote(target.dataset.format);
      return;
    }
    const action = target.dataset.action;
    if (action === "toggle-sidebar") {
      state.profile.sidebarCollapsed = !state.profile.sidebarCollapsed;
      document.body.classList.toggle("sidebar-collapsed", state.profile.sidebarCollapsed);
      saveState();
    } else if (action === "toggle-theme") {
      const modes = ["system", "light", "dark"];
      state.profile.theme = modes[(modes.indexOf(state.profile.theme) + 1) % modes.length];
      setTheme(); saveState(); drawCharts();
    } else if (action === "new-task") openTaskDialog();
    else if (action === "edit-task") {
      const task = state.tasks.find((item) => item.id === target.dataset.id);
      if (task) openTaskDialog(task);
    } else if (action === "toggle-task") toggleTask(target.dataset.id);
    else if (action === "toggle-subtask") toggleSubtask(target.dataset.id, target.dataset.subtaskId);
    else if (action === "delete-task") deleteTask(target.dataset.id);
    else if (action === "new-note") createNote();
    else if (action === "select-note") {
      updateActiveNote(); const note = state.notes.find((item) => item.id === target.dataset.id); if (note) openNote(note);
    } else if (action === "recent-note") {
      updateActiveNote();
      const note = state.notes.find((item) => item.id === target.dataset.id);
      if (note) { openNote(note); goToView("notes"); }
    } else if (action === "delete-note") deleteNote();
    else if (action === "toggle-pin") toggleNotePin();
    else if (action === "open-settings") openSettings();
    else if (action === "close-dialog") target.closest("dialog").close();
    else if (action === "navigate") goToView(target.dataset.target);
    else if (action === "choose-docs") byId("docFileInput").click();
    else if (action === "new-doc-folder") addDocumentFolder();
    else if (action === "preview-document") previewDocument(target.dataset.id);
    else if (action === "download-document") downloadDocument(target.dataset.id);
    else if (action === "rename-document") renameDocument(target.dataset.id);
    else if (action === "delete-document") deleteDocument(target.dataset.id);
    else if (action === "new-event") openEventDialog();
    else if (action === "calendar-add-task") {
      openTaskDialog();
      byId("taskDueInput").value = selectedCalendarDate;
    }
    else if (action === "edit-event") {
      const event = state.events.find((item) => item.id === target.dataset.id);
      if (event) openEventEditor(event);
    }
    else if (action === "calendar-prev") shiftCalendar(-1);
    else if (action === "calendar-next") shiftCalendar(1);
    else if (action === "calendar-today") { calendarCursor = new Date(); selectedCalendarDate = todayKey(); renderCalendar(); }
    else if (action === "select-calendar-day") { selectedCalendarDate = target.dataset.date; calendarCursor = parseDate(selectedCalendarDate); renderCalendar(); }
    else if (action === "select-agenda-date") {
      const date = parseDate(target.dataset.date);
      if (date) { selectedCalendarDate = target.dataset.date; calendarCursor = date; goToView("calendar"); }
    }
    else if (action === "delete-event") deleteEvent(target.dataset.id);
    else if (action === "timer-start") startTimer();
    else if (action === "timer-reset") resetTimer();
    else if (action === "timer-finish") finishStopwatch();
    else if (action === "export-data") exportData();
    else if (action === "import-data") byId("importFileInput").click();
    else if (action === "enable-notifications") enableNotifications();
    else if (action === "apply-update" && waitingWorker) {
      waitingWorker.postMessage({ type: "SKIP_WAITING" });
      byId("updateBanner").hidden = true;
    } else if (action === "dismiss-update") byId("updateBanner").hidden = true;
  }

  function createNote() {
    updateActiveNote();
    const now = new Date().toISOString();
    const note = { id: makeId(), title: "", content: "", category: "Personal", pinned: false, createdAt: now, updatedAt: now };
    state.notes.unshift(note);
    activeNoteId = note.id;
    saveState();
    renderOverview();
    openNote(note);
    byId("noteTitleInput").focus();
    goToView("notes");
  }

  function deleteNote() {
    if (!activeNoteId) return;
    if (!window.confirm("Delete this note? This cannot be undone.")) return;
    state.notes = state.notes.filter((note) => note.id !== activeNoteId);
    activeNoteId = null;
    saveState();
    byId("noteForm").hidden = true;
    byId("noteEmpty").hidden = false;
    renderNotes();
    renderOverview();
    showToast("Note deleted.");
  }

  function toggleNotePin() {
    const note = state.notes.find((item) => item.id === activeNoteId);
    if (!note) return;
    note.pinned = !note.pinned;
    note.updatedAt = new Date().toISOString();
    saveState();
    openNote(note);
    renderOverview();
    showToast(note.pinned ? "Note pinned." : "Note unpinned.");
  }

  function formatNote(format) {
    const input = byId("noteContentInput");
    input.focus();
    const start = input.selectionStart, end = input.selectionEnd;
    const selected = input.value.slice(start, end);
    const wrappers = { bold: ["**", "**"], italic: ["*", "*"], list: ["- ", ""] };
    const [before, after] = wrappers[format];
    const replacement = `${before}${selected || (format === "list" ? "List item" : "text")}${after}`;
    input.setRangeText(replacement, start, end, "select");
    updateActiveNote();
  }

  function toggleTask(id) {
    const task = state.tasks.find((item) => item.id === id);
    if (!task) return;
    setTaskStatus(id, task.completed ? "todo" : "done");
  }

  function setTaskStatus(id, status) {
    const task = state.tasks.find((item) => item.id === id);
    if (!task || !["todo", "inprogress", "done"].includes(status)) return;
    const newlyCompleted = task.status !== "done" && status === "done";
    task.status = status;
    task.completed = status === "done";
    task.completedAt = task.completed ? new Date().toISOString() : "";
    if (newlyCompleted && task.recurrence !== "none" && task.dueDate) {
      state.tasks.unshift({
        ...task,
        id: makeId(),
        title: task.title,
        dueDate: nextRecurringDate(task.dueDate, task.recurrence),
        reminderAt: "",
        reminderSent: false,
        status: "todo",
        completed: false,
        completedAt: "",
        createdAt: new Date().toISOString(),
        subtasks: task.subtasks.map((subtask) => ({ id: makeId(), title: subtask.title, completed: false }))
      });
    }
    saveState();
    renderTasks(); renderOverview(); drawCharts(); renderSelectedDay();
  }

  function nextRecurringDate(value, recurrence) {
    const date = parseDate(value);
    if (!date) return "";
    if (recurrence === "daily") date.setDate(date.getDate() + 1);
    else if (recurrence === "weekly") date.setDate(date.getDate() + 7);
    else if (recurrence === "monthly") {
      const desiredDay = date.getDate();
      date.setDate(1);
      date.setMonth(date.getMonth() + 1);
      const finalDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
      date.setDate(Math.min(desiredDay, finalDay));
    }
    return todayKey(date);
  }

  function toggleSubtask(taskId, subtaskId) {
    const task = state.tasks.find((item) => item.id === taskId);
    const subtask = task && task.subtasks.find((item) => item.id === subtaskId);
    if (!subtask) return;
    subtask.completed = !subtask.completed;
    saveState();
    renderTasks();
  }

  function deleteTask(id) {
    const task = state.tasks.find((item) => item.id === id);
    if (!task || !window.confirm(`Delete "${task.title}"? This cannot be undone.`)) return;
    state.tasks = state.tasks.filter((item) => item.id !== id);
    saveState();
    renderTasks(); renderOverview(); renderCalendar();
    showToast("Task deleted.");
  }

  function deleteEvent(id) {
    const event = state.events.find((item) => item.id === id);
    if (!event || !window.confirm(`Delete "${event.title}"? This cannot be undone.`)) return;
    state.events = state.events.filter((item) => item.id !== id);
    saveState(); renderCalendar(); renderOverview(); showToast("Event deleted.");
  }

  function shiftCalendar(amount) {
    const date = calendarView === "month"
      ? addMonthsClamped(calendarCursor, amount)
      : new Date(calendarCursor);
    if (calendarView === "week") date.setDate(date.getDate() + amount * 7);
    else if (calendarView === "day") date.setDate(date.getDate() + amount);
    calendarCursor = date;
    selectedCalendarDate = todayKey(date);
    renderCalendar();
  }

  function addMonthsClamped(date, amount) {
    const desiredDay = date.getDate();
    const target = new Date(date.getFullYear(), date.getMonth() + amount, 1);
    const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    target.setDate(Math.min(desiredDay, lastDay));
    return target;
  }

  async function enableNotifications() {
    if (!("Notification" in window)) {
      showToast("Notifications are not supported by this browser.", "error");
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      showToast(permission === "granted" ? "Browser reminders enabled while Daymark is open." : "Notification permission was not granted.", permission === "granted" ? "success" : "error");
    } catch (error) {
      console.error("Could not request notification permission.", error);
      showToast("Could not enable browser notifications.", "error");
    }
  }

  function showBrowserNotification(title, body) {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    try {
      new Notification(title, { body });
    } catch (error) {
      console.error("Could not display a browser notification.", error);
    }
  }

  function openSettings() {
    byId("profileNameInput").value = state.profile.name;
    byId("accentInput").value = state.profile.accent;
    byId("themeModeInput").value = state.profile.theme;
    byId("settingsDialog").showModal();
  }

  function setupForms() {
    byId("taskForm").addEventListener("submit", (event) => {
      event.preventDefault();
      const title = text(byId("taskTitleInput").value, 160);
      if (!title) return;
      const id = byId("taskIdInput").value;
      const reminderInput = byId("taskReminderInput").value;
      const dueDate = byId("taskDueInput").value || "";
      const recurrence = byId("taskRecurrenceInput").value;
      if (recurrence !== "none" && !dueDate) {
        showToast("Choose a due date for a repeating task.", "error");
        return;
      }
      const existing = state.tasks.find((task) => task.id === id);
      const previousSubtasks = existing ? existing.subtasks : [];
      const subtasks = byId("taskSubtasksInput").value.split(/\r?\n/).map((title) => title.trim()).filter(Boolean).slice(0, 100).map((title) => {
        const previous = previousSubtasks.find((subtask) => subtask.title.toLowerCase() === title.toLowerCase());
        return previous ? { ...previous, title } : { id: makeId(), title: text(title, 120), completed: false };
      });
      const task = {
        id: existing ? existing.id : makeId(), title, priority: byId("taskPriorityInput").value,
        category: text(byId("taskCategoryInput").value, 40) || "Personal",
        categoryColor: byId("taskCategoryColorInput").value,
        notes: text(byId("taskNotesInput").value, 2000),
        subtasks,
        recurrence,
        status: existing ? existing.status : "todo",
        dueDate, reminderAt: reminderInput ? new Date(reminderInput).toISOString() : "",
        completed: existing ? existing.completed : false, createdAt: existing ? existing.createdAt : new Date().toISOString(),
        completedAt: existing ? existing.completedAt : "", reminderSent: existing && existing.reminderAt === (reminderInput ? new Date(reminderInput).toISOString() : "") ? existing.reminderSent : false
      };
      if (existing) state.tasks[state.tasks.indexOf(existing)] = task;
      else state.tasks.unshift(task);
      saveState(); byId("taskDialog").close(); renderTasks(); renderOverview(); renderCalendar();
      showToast(existing ? "Task updated." : "Task added.");
    });

    byId("eventForm").addEventListener("submit", (event) => {
      event.preventDefault();
      const start = byId("eventStartInput").value;
      const end = byId("eventEndInput").value;
      if (end && new Date(end) < new Date(start)) {
        showToast("Event end must be after its start.", "error");
        return;
      }
      const id = byId("eventIdInput").value;
      const existing = state.events.find((item) => item.id === id);
      const startIso = new Date(start).toISOString();
      const updated = { id: existing ? existing.id : makeId(), title: text(byId("eventTitleInput").value, 120), start: startIso, end: end ? new Date(end).toISOString() : "", category: text(byId("eventCategoryInput").value, 40) || "Personal", reminderSent: existing && existing.start === startIso ? existing.reminderSent : false };
      if (existing) state.events[state.events.indexOf(existing)] = updated;
      else state.events.push(updated);
      saveState(); byId("eventDialog").close(); renderCalendar(); renderOverview(); showToast(existing ? "Event updated." : "Event added.");
    });

    byId("settingsForm").addEventListener("submit", (event) => {
      event.preventDefault();
      state.profile.name = text(byId("profileNameInput").value, 60);
      state.profile.accent = byId("accentInput").value;
      state.profile.theme = byId("themeModeInput").value;
      saveState(); setTheme(); renderDateAndClock(); drawCharts(); byId("settingsDialog").close(); showToast("Preferences saved.");
    });
  }

  function setupServiceWorker() {
    if (!("serviceWorker" in navigator) || location.protocol === "file:") return;
    window.addEventListener("load", async () => {
      try {
        const registration = await navigator.serviceWorker.register("./sw.js");
        if (registration.waiting) offerUpdate(registration.waiting);
        registration.addEventListener("updatefound", () => {
          const worker = registration.installing;
          if (!worker) return;
          worker.addEventListener("statechange", () => {
            if (worker.state === "installed" && navigator.serviceWorker.controller) offerUpdate(worker);
            if (worker.state === "redundant" && navigator.serviceWorker.controller) {
              showToast("The update could not be installed. The current offline version is still available.", "error");
            }
          });
        });
        navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload());
      } catch (error) {
        console.error("Service worker registration failed.", error);
        showToast("Offline support could not be enabled. The app is still usable online.", "error");
      }
    });
  }

  function offerUpdate(worker) {
    waitingWorker = worker;
    byId("updateBanner").hidden = false;
  }

  function setupSyncAdapter() {
    let adapter = null;
    window.DaymarkSyncAdapter = Object.freeze({
      configure(candidate) {
        if (!candidate || typeof candidate.load !== "function" || typeof candidate.save !== "function") {
          throw new TypeError("A sync adapter must provide async load() and save(data) functions.");
        }
        adapter = candidate;
      },
      async sync() {
        if (!adapter) throw new Error("No sync adapter is configured.");
        const remote = await adapter.load();
        if (remote !== null && remote !== undefined) state = normalizeState(remote);
        await adapter.save(JSON.parse(JSON.stringify(state)));
        if (!saveState()) throw new Error("Synced data could not be saved to local storage.");
        renderAll();
      }
    });
  }

  function setupEvents() {
    document.addEventListener("click", handleClick);
    document.addEventListener("change", (event) => {
      if (event.target.matches('[data-action="move-document"]')) moveDocument(event.target.dataset.id, event.target.value);
      if (event.target.matches('[data-action="move-task"]')) setTaskStatus(event.target.dataset.id, event.target.value);
    });
    ["taskSearch", "taskStatusFilter", "taskPriorityFilter", "taskSort"].forEach((id) => byId(id).addEventListener(id === "taskSearch" ? "input" : "change", renderTasks));
    byId("docSearch").addEventListener("input", renderDocs);
    byId("docFolderFilter").addEventListener("change", renderDocs);
    byId("docFileInput").addEventListener("change", (event) => uploadDocuments(event.target.files));
    const dropzone = byId("docDropzone");
    dropzone.addEventListener("click", (event) => { if (event.target === dropzone || event.target.closest(".drop-icon, .doc-drop-copy")) byId("docFileInput").click(); });
    dropzone.addEventListener("keydown", (event) => {
      if ((event.key === "Enter" || event.key === " ") && event.target === dropzone) {
        event.preventDefault();
        byId("docFileInput").click();
      }
    });
    ["dragenter", "dragover"].forEach((type) => dropzone.addEventListener(type, (event) => {
      event.preventDefault();
      dropzone.classList.add("is-dragging");
    }));
    ["dragleave", "drop"].forEach((type) => dropzone.addEventListener(type, (event) => {
      event.preventDefault();
      if (type === "drop") uploadDocuments(event.dataTransfer.files);
      dropzone.classList.remove("is-dragging");
    }));
    byId("taskBoard").addEventListener("dragstart", (event) => {
      const card = event.target.closest("[data-task-card]");
      if (!card) return;
      draggedTaskId = card.dataset.taskCard;
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", draggedTaskId);
    });
    byId("taskBoard").addEventListener("dragover", (event) => {
      const column = event.target.closest(".kanban-column");
      if (!column) return;
      event.preventDefault();
      column.classList.add("drag-over");
    });
    byId("taskBoard").addEventListener("dragleave", (event) => {
      const column = event.target.closest(".kanban-column");
      if (column && !column.contains(event.relatedTarget)) column.classList.remove("drag-over");
    });
    byId("taskBoard").addEventListener("drop", (event) => {
      const column = event.target.closest(".kanban-column");
      if (!column) return;
      event.preventDefault();
      column.classList.remove("drag-over");
      const id = event.dataTransfer.getData("text/plain") || draggedTaskId;
      setTaskStatus(id, column.dataset.column);
      draggedTaskId = null;
    });
    byId("taskBoard").addEventListener("dragend", () => { draggedTaskId = null; $$(".kanban-column").forEach((column) => column.classList.remove("drag-over")); });
    ["noteSearch", "noteCategoryFilter"].forEach((id) => byId(id).addEventListener(id === "noteSearch" ? "input" : "change", renderNotes));
    ["noteTitleInput", "noteContentInput", "noteCategoryInput"].forEach((id) => byId(id).addEventListener("input", updateActiveNote));
    byId("noteCategoryInput").addEventListener("change", updateActiveNote);
    byId("dailyGoalInput").addEventListener("change", () => {
      state.dailyGoalMinutes = clamp(Number(byId("dailyGoalInput").value) || 60, 5, 1440);
      saveState(); renderStudyProgress(); renderOverview();
    });
    byId("customDuration").addEventListener("input", () => {
      if (!timerInterval && timerAccumulatedSeconds === 0 && timerMode === "custom" && timerPhase === "focus") {
        timerRemaining = selectedDuration();
        timerPlannedSeconds = timerRemaining;
        setTimerDisplay();
      }
    });
    byId("customDuration").addEventListener("change", persistTimerState);
    byId("studySubject").addEventListener("change", () => {
      if (!timerInterval && timerAccumulatedSeconds === 0) timerSubject = text(byId("studySubject").value, 60);
      persistTimerState();
    });
    byId("importFileInput").addEventListener("change", (event) => importData(event.target.files[0]));
    ["taskDialog", "eventDialog", "settingsDialog", "documentPreviewDialog"].forEach((id) => {
      byId(id).addEventListener("click", (event) => { if (event.target === event.currentTarget) event.currentTarget.close(); });
    });
    byId("documentPreviewDialog").addEventListener("close", closeDocumentPreview);
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
      if (state.profile.theme === "system") { setTheme(); drawCharts(); }
    });
    window.addEventListener("resize", drawCharts);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && timerInterval) timerTick();
    });
    window.addEventListener("pagehide", () => {
      if (noteSaveTimeout) {
        window.clearTimeout(noteSaveTimeout);
        noteSaveTimeout = null;
        syncTimerState();
        saveState(false);
      }
    });
    window.addEventListener("hashchange", () => goToView(location.hash.slice(1) || "overview"));
  }

  setTheme();
  setupForms();
  setupEvents();
  setupSyncAdapter();
  renderAll();
  restoreStudyTimer();
  loadDocs();
  goToView(location.hash.slice(1) || "overview");
  window.setInterval(renderDateAndClock, 1000);
  window.setInterval(checkReminders, 15000);
  setupServiceWorker();
})();
