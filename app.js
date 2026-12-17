const STORAGE_KEY = "college-task-monitor-v1";

const subjects = [
  "Algoritma dan pemrograman",
  "Matematika dasar",
  "Pendidikan Agama Islam",
  "Pendidikan kewarganegaraan",
  "pengantar sistem informasi",
  "sistem operasi"
];

const sessionDates = [
  ["2026-09-14", "2026-09-20"],
  ["2026-09-21", "2026-09-27"],
  ["2026-09-28", "2026-10-04"],
  ["2026-10-05", "2026-10-11"],
  ["2026-10-12", "2026-10-18"],
  ["2026-10-19", "2026-10-25"],
  ["2026-10-26", "2026-11-01"],
  ["2026-11-02", "2026-11-08"]
];

const defaultTasks = subjects.flatMap((subject, subjectIndex) =>
  sessionDates.map((dates, sessionIndex) => ({
    id: `${subjectIndex + 1}-${sessionIndex + 1}`,
    subject,
    semester: 1,
    session: sessionIndex + 1,
    status: 1,
    start: dates[0],
    deadline: dates[1]
  }))
);

const defaultSettings = {
  name: "RIKI PERMANA",
  period: "2026/2027 (Ganjil)",
  nim: "057814767",
  prodi: "Sistem Informasi",
  fakultas: "Sains & Teknologi",
  photo: "profile-photo.jpeg",
  studentDetailsVersion: 1
};

function normalizeSettings(settings) {
  const source = settings || {};
  const normalized = { ...defaultSettings, ...source };
  if (source.studentDetailsVersion !== 1) {
    normalized.nim = normalized.nim || defaultSettings.nim;
    normalized.prodi = normalized.prodi || defaultSettings.prodi;
    normalized.fakultas = normalized.fakultas || defaultSettings.fakultas;
  }
  normalized.studentDetailsVersion = 1;
  return normalized;
}

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved) return { tasks: defaultTasks, settings: defaultSettings, activeSemester: 1, version: 3 };
    saved.settings = normalizeSettings(saved.settings);
    saved.tasks = saved.tasks.map(task => ({
      ...task,
      semester: Number(task.semester) || 1
    }));
    if (saved.version !== 3) {
      saved.tasks = saved.tasks.map(task => ({
        ...task,
        status: Number(task.semester) === 1 ? 1 : task.status
      }));
      saved.activeSemester = 1;
      saved.version = 3;
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    return saved;
  } catch {
    return { tasks: defaultTasks, settings: defaultSettings, activeSemester: 1, version: 3 };
  }
}

function createEmptyState() {
  return {
    tasks: [],
    settings: { ...defaultSettings, name: "Mahasiswa" },
    activeSemester: 1,
    version: 3
  };
}

let state = loadState();
let cloudClient = null;
let cloudSaveTimer = null;
let applyingRemoteUpdate = false;
let currentUser = null;
let realtimeChannel = null;
const initialUrlParams = new URLSearchParams(window.location.search);
const initialHashParams = new URLSearchParams(window.location.hash.slice(1));
let recoveryRequested = initialUrlParams.get("type") === "recovery"
  || initialHashParams.get("type") === "recovery";
const taskModal = document.querySelector("#taskModal");
const settingsModal = document.querySelector("#settingsModal");
const detailModal = document.querySelector("#detailModal");
const photoModal = document.querySelector("#photoModal");
const authPanel = document.querySelector("#authPanel");
const dashboard = document.querySelector("#dashboard");
const authMessage = document.querySelector("#authMessage");
let today = new Date();
let activeDetailType = "future";
let selectedPhoto = null;
let photoRemoved = false;
today.setHours(0, 0, 0, 0);

function localDateValue(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function saveState() {
  const storageKey = currentUser ? `${STORAGE_KEY}:${currentUser.id}` : STORAGE_KEY;
  localStorage.setItem(storageKey, JSON.stringify(state));
  render();
  if (cloudClient && !applyingRemoteUpdate) {
    clearTimeout(cloudSaveTimer);
    cloudSaveTimer = setTimeout(saveToCloud, 300);
  }
}

async function saveToCloud() {
  if (!cloudClient || !currentUser) return;
  const status = document.querySelector("#syncStatus");
  const { error } = await cloudClient
    .from("dashboard_state")
    .upsert({
      id: currentUser.id,
      owner_id: currentUser.id,
      data: state,
      updated_at: new Date().toISOString()
    });
  if (error) {
    status.textContent = "Gagal sinkron";
    status.classList.remove("online");
  } else {
    status.textContent = "Tersinkron";
    status.classList.add("online");
  }
  return !error;
}

function formatDate(value) {
  if (!value) return "";
  return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" })
    .format(new Date(`${value}T00:00:00`));
}

function updatePhotoElement(imageSelector, fallbackSelector, photo, name) {
  const image = document.querySelector(imageSelector);
  const fallback = document.querySelector(fallbackSelector);
  const initials = String(name || "Mahasiswa")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(part => part.charAt(0))
    .join("")
    .toUpperCase();
  image.src = photo || "";
  image.hidden = !photo;
  fallback.textContent = initials || "M";
  fallback.hidden = Boolean(photo);
}

function render() {
  today = new Date();
  today.setHours(0, 0, 0, 0);
  document.querySelector("#studentNameHeading").textContent = state.settings.name;
  document.querySelector("#studentNimText").textContent = state.settings.nim || "Belum diisi";
  document.querySelector("#studentProdiText").textContent = state.settings.prodi || "Belum diisi";
  document.querySelector("#studentFacultyText").textContent = state.settings.fakultas || "Belum diisi";
  updatePhotoElement("#studentPhoto", "#studentPhotoFallback", state.settings.photo, state.settings.name);
  document.querySelector("#openPhoto").disabled = !state.settings.photo;
  document.querySelector("#periodText").textContent = state.settings.period;
  document.querySelector("#snapshotText").textContent = new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric"
  }).format(today);

  state.activeSemester = Number(state.activeSemester) || 1;
  document.querySelector("#semesterSelect").value = String(state.activeSemester);
  const tasks = state.tasks.filter(task => Number(task.semester) === state.activeSemester);
  const completed = tasks.filter(task => task.status === 1).length;
  const remaining = tasks.length - completed;
  const total = tasks.length ? Math.round(completed / tasks.length * 1000) / 10 : 0;
  document.querySelector("#totalProgress").textContent = `${total.toFixed(1)}%`;
  document.querySelector("#totalProgressDetail").textContent = `${completed} dari ${tasks.length} tugas selesai`;
  document.querySelector("#completedCount").textContent = completed;
  document.querySelector("#remainingCount").textContent = remaining;

  const overdue = tasks.filter(task => task.status === 0 && new Date(`${task.deadline}T23:59:59`) < today);
  const active = tasks.filter(task => {
    if (task.status === 1) return false;
    const start = new Date(`${task.start}T00:00:00`);
    const deadline = new Date(`${task.deadline}T23:59:59`);
    return start <= today && today <= deadline;
  });
  const futureTasks = tasks
    .filter(task => task.status === 0 && new Date(`${task.deadline}T23:59:59`) >= today)
    .sort((a, b) => a.deadline.localeCompare(b.deadline));
  document.querySelector("#activeCount").textContent = `${active.length} sedang aktif · ${overdue.length} lewat`;
  document.querySelector("#overdueCount").textContent = `${overdue.length} tugas perlu ditinjau`;
  document.querySelector("#activeSummary").textContent = `${active.length} tugas sedang aktif`;
  document.querySelector("#urgentSummary").textContent = futureTasks.length
    ? `${futureTasks.length} deadline mendatang`
    : overdue.length ? `${overdue.length} tugas melewati deadline` : "Tidak ada deadline";

  const subjects = [...new Set(tasks.map(task => task.subject))];
  const subjectList = document.querySelector("#subjectList");
  const subjectRows = subjects.map(subject => {
    const subjectTasks = tasks.filter(task => task.subject === subject);
    const done = subjectTasks.filter(task => task.status === 1).length;
    const percent = subjectTasks.length ? done / subjectTasks.length * 100 : 0;
    return `<div class="subject-row" data-subject="${escapeHtml(subject)}">
      <div class="subject-heading"><span>${escapeHtml(subject)}</span><span>${done}/${subjectTasks.length} · ${percent.toFixed(1)}%</span></div>
      <div class="progress-track"><div class="progress-fill" style="width:${percent}%"></div></div>
    </div>`;
  });
  subjectList.innerHTML = subjectRows.join("") || `<p class="subtitle">Belum ada data tugas.</p>`;
  document.querySelectorAll(".subject-row").forEach(row => row.addEventListener("click", () => {
    openTaskEditor(tasks.find(task => task.subject === row.dataset.subject));
  }));

  const maxSession = Math.max(8, ...tasks.map(task => Number(task.session) || 1));
  const sessions = [];
  for (let session = 1; session <= maxSession; session++) {
    const sessionTasks = tasks.filter(task => Number(task.session) === session);
    const done = sessionTasks.filter(task => task.status === 1).length;
    const percent = sessionTasks.length ? done / sessionTasks.length * 100 : 0;
    const dates = sessionTasks.map(task => task.start).filter(Boolean).sort();
    const deadlines = sessionTasks.map(task => task.deadline).filter(Boolean).sort();
    const detail = sessionTasks.length
      ? `${formatDate(dates[0]).replace(/ 20\d{2}$/, "")} - ${formatDate(deadlines[deadlines.length - 1]).replace(/ 20\d{2}$/, "")}`
      : "Belum ada tugas";
    sessions.push({ session, percent, detail, count: sessionTasks.length });
  }
  document.querySelector("#sessionCount").textContent = `${maxSession} sesi`;
  document.querySelector("#sessionGrid").innerHTML = sessions.map(item => `
    <div class="session-card ${item.count && item.percent < 100 ? "active" : ""}" data-session="${item.session}" role="button" tabindex="0" aria-label="Lihat tugas Sesi ${item.session}">
      <div class="session-card-title"><span>Sesi ${item.session}</span><span>${item.percent.toFixed(1)}%</span></div>
      <p>${escapeHtml(item.detail)}</p>
      <div class="progress-track"><div class="progress-fill" style="width:${item.percent}%"></div></div>
    </div>`).join("");
  document.querySelectorAll(".session-card").forEach(card => {
    const showSession = () => showDetails("session", Number(card.dataset.session));
    card.addEventListener("click", showSession);
    card.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        showSession();
      }
    });
  });

  const nearest = [...tasks]
    .filter(task => task.status === 0)
    .sort((a, b) => a.deadline.localeCompare(b.deadline))[0];
  if (nearest) {
    document.querySelector("#focusText").textContent = `Sesi ${nearest.session}`;
    document.querySelector("#focusDetail").textContent = `${nearest.subject} · deadline ${formatDate(nearest.deadline)}`;
  } else {
    document.querySelector("#focusText").textContent = "Tidak ada";
    document.querySelector("#focusDetail").textContent = "Semua tugas selesai";
  }

  const semesterGrid = document.querySelector("#semesterGrid");
  semesterGrid.innerHTML = Array.from({ length: 8 }, (_, index) => {
    const semester = index + 1;
    const semesterTasks = state.tasks.filter(task => Number(task.semester) === semester);
    const done = semesterTasks.filter(task => task.status === 1).length;
    const percent = semesterTasks.length ? done / semesterTasks.length * 100 : 0;
    return `
      <div class="semester-card ${semester === state.activeSemester ? "active" : ""}" data-semester="${semester}">
        <strong>Semester ${semester}</strong>
        <span>${done}/${semesterTasks.length} tugas selesai</span>
        <div class="progress-track"><div class="progress-fill" style="width:${percent}%"></div></div>
      </div>`;
  }).join("");
  document.querySelectorAll(".semester-card").forEach(card => card.addEventListener("click", () => {
    state.activeSemester = Number(card.dataset.semester);
    saveState();
  }));
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[char]);
}

function openTaskEditor(task) {
  document.querySelector("#modalTitle").textContent = task ? "Edit tugas" : "Tambah tugas";
  document.querySelector("#taskId").value = task?.id || "";
  document.querySelector("#taskSubject").value = task?.subject || "";
  document.querySelector("#taskSession").value = task?.session || 1;
  document.querySelector("#taskSemester").value = String(task?.semester || state.activeSemester);
  document.querySelector("#taskStatus").value = String(task?.status ?? 0);
  document.querySelector("#taskStart").value = task?.start || localDateValue();
  document.querySelector("#taskDeadline").value = task?.deadline || localDateValue();
  document.querySelector("#deleteTask").hidden = !task;
  taskModal.showModal();
}

document.querySelector("#addTask").addEventListener("click", () => openTaskEditor(null));
document.querySelector("#closeModal").addEventListener("click", () => taskModal.close());
document.querySelector("#taskForm").addEventListener("submit", event => {
  event.preventDefault();
  const id = document.querySelector("#taskId").value;
  const task = {
    id: id || crypto.randomUUID(),
    subject: document.querySelector("#taskSubject").value.trim(),
    semester: Number(document.querySelector("#taskSemester").value),
    session: Number(document.querySelector("#taskSession").value),
    status: Number(document.querySelector("#taskStatus").value),
    start: document.querySelector("#taskStart").value,
    deadline: document.querySelector("#taskDeadline").value
  };
  if (id) state.tasks = state.tasks.map(item => item.id === id ? task : item);
  else state.tasks.push(task);
  taskModal.close();
  if (detailModal.open) detailModal.close();
  saveState();
});

document.querySelector("#deleteTask").addEventListener("click", () => {
  const id = document.querySelector("#taskId").value;
  if (id && confirm("Hapus tugas ini?")) {
    state.tasks = state.tasks.filter(task => task.id !== id);
    taskModal.close();
    if (detailModal.open) detailModal.close();
    saveState();
  }
});

document.querySelector("#semesterSelect").addEventListener("change", event => {
  state.activeSemester = Number(event.target.value);
  saveState();
});

document.querySelector("#openSettings").addEventListener("click", () => {
  document.querySelector("#studentName").value = state.settings.name;
  document.querySelector("#studentNim").value = state.settings.nim || "";
  document.querySelector("#studentProdi").value = state.settings.prodi || "";
  document.querySelector("#studentFaculty").value = state.settings.fakultas || "";
  document.querySelector("#periodInput").value = state.settings.period;
  selectedPhoto = null;
  photoRemoved = false;
  document.querySelector("#photoInput").value = "";
  document.querySelector("#photoMessage").textContent = "";
  updatePhotoElement("#photoPreview", "#photoPreviewFallback", state.settings.photo, state.settings.name);
  settingsModal.showModal();
});
document.querySelector("#openPhoto").addEventListener("click", () => {
  const photo = state.settings.photo;
  if (!photo) return;
  const expandedPhoto = document.querySelector("#expandedPhoto");
  expandedPhoto.src = photo;
  expandedPhoto.alt = `Foto profil ${state.settings.name}`;
  photoModal.showModal();
});
document.querySelector("#closePhoto").addEventListener("click", () => photoModal.close());
photoModal.addEventListener("click", event => {
  if (event.target === photoModal) photoModal.close();
});
document.querySelector("#closeSettings").addEventListener("click", () => settingsModal.close());
document.querySelector("#photoInput").addEventListener("change", event => {
  const file = event.target.files[0];
  if (!file) return;
  const message = document.querySelector("#photoMessage");
  if (!file.type.startsWith("image/")) {
    message.textContent = "File harus berupa gambar.";
    event.target.value = "";
    return;
  }
  if (file.size > 1.5 * 1024 * 1024) {
    message.textContent = "Ukuran foto melebihi batas 1,5 MB.";
    event.target.value = "";
    return;
  }

  const reader = new FileReader();
  reader.addEventListener("load", () => {
    if (typeof reader.result !== "string" || !reader.result.startsWith("data:image/")) {
      message.textContent = "Foto tidak dapat dibaca. Silakan pilih file gambar lain.";
      return;
    }
    selectedPhoto = reader.result;
    photoRemoved = false;
    message.textContent = "";
    updatePhotoElement(
      "#photoPreview",
      "#photoPreviewFallback",
      selectedPhoto,
      document.querySelector("#studentName").value
    );
  });
  reader.addEventListener("error", () => {
    message.textContent = "Gagal membaca foto. Silakan coba lagi.";
  });
  reader.readAsDataURL(file);
});
document.querySelector("#removePhotoButton").addEventListener("click", () => {
  selectedPhoto = null;
  photoRemoved = true;
  document.querySelector("#photoInput").value = "";
  document.querySelector("#photoMessage").textContent = "";
  updatePhotoElement(
    "#photoPreview",
    "#photoPreviewFallback",
    null,
    document.querySelector("#studentName").value
  );
});
document.querySelector("#settingsForm").addEventListener("submit", event => {
  event.preventDefault();
  state.settings = {
    ...state.settings,
    name: document.querySelector("#studentName").value.trim(),
    nim: document.querySelector("#studentNim").value.trim(),
    prodi: document.querySelector("#studentProdi").value.trim(),
    fakultas: document.querySelector("#studentFaculty").value.trim(),
    studentDetailsVersion: 1,
    period: document.querySelector("#periodInput").value.trim(),
    ...(selectedPhoto ? { photo: selectedPhoto } : {}),
    ...(photoRemoved ? { photo: null } : {})
  };
  settingsModal.close();
  saveState();
});

function showDetails(type, session) {
  const tasks = state.tasks.filter(task => Number(task.semester) === state.activeSemester);
  let title = "";
  let eyebrow = "";
  let items = [];

  if (type === "overdue") {
    title = "Tugas perlu ditinjau";
    eyebrow = "MELEWATI DEADLINE";
    items = tasks.filter(task => task.status === 0 && new Date(`${task.deadline}T23:59:59`) < today);
  } else if (type === "active") {
    title = "Tugas sedang aktif";
    eyebrow = "BERLANGSUNG SAAT INI";
    items = tasks.filter(task => {
      if (task.status === 1) return false;
      const start = new Date(`${task.start}T00:00:00`);
      const deadline = new Date(`${task.deadline}T23:59:59`);
      return start <= today && today <= deadline;
    });
  } else if (type === "session") {
    title = `Tugas Sesi ${session}`;
    eyebrow = `SEMESTER ${state.activeSemester}`;
    items = tasks
      .filter(task => Number(task.session) === session)
      .sort((a, b) => a.subject.localeCompare(b.subject));
  } else if (type === "progress") {
    title = "Semua tugas semester ini";
    eyebrow = `SEMESTER ${state.activeSemester} · SELURUH DATA`;
    items = [...tasks].sort((a, b) =>
      Number(a.session) - Number(b.session) || a.subject.localeCompare(b.subject)
    );
  } else if (type === "completed") {
    title = "Tugas sudah selesai";
    eyebrow = `SEMESTER ${state.activeSemester} · SELESAI`;
    items = tasks
      .filter(task => task.status === 1)
      .sort((a, b) => Number(a.session) - Number(b.session) || a.subject.localeCompare(b.subject));
  } else if (type === "remaining") {
    title = "Tugas belum selesai";
    eyebrow = `SEMESTER ${state.activeSemester} · BELUM SELESAI`;
    items = tasks
      .filter(task => task.status !== 1)
      .sort((a, b) => a.deadline.localeCompare(b.deadline) || a.subject.localeCompare(b.subject));
  } else if (type === "focus") {
    title = "Fokus terdekat";
    eyebrow = `SEMESTER ${state.activeSemester} · DEADLINE TERDEKAT`;
    const nearest = tasks
      .filter(task => task.status !== 1)
      .sort((a, b) => a.deadline.localeCompare(b.deadline) || a.subject.localeCompare(b.subject))[0];
    items = nearest ? [nearest] : [];
  } else {
    title = "Deadline mendatang";
    eyebrow = "JADWAL TERDEKAT";
    items = tasks
      .filter(task => task.status === 0 && new Date(`${task.deadline}T23:59:59`) >= today)
      .sort((a, b) => a.deadline.localeCompare(b.deadline));
  }

  document.querySelector("#detailEyebrow").textContent = eyebrow;
  document.querySelector("#detailTitle").textContent = title;
  const emptyMessages = {
    session: `Belum ada tugas pada Sesi ${session} di Semester ${state.activeSemester}.`,
    progress: `Belum ada tugas pada Semester ${state.activeSemester}.`,
    completed: "Belum ada tugas yang selesai pada semester ini.",
    remaining: "Semua tugas pada semester ini sudah selesai.",
    focus: "Tidak ada tugas yang perlu dikerjakan. Semua tugas sudah selesai.",
    overdue: "Tidak ada tugas yang melewati deadline.",
    active: "Tidak ada tugas yang sedang aktif.",
    future: "Tidak ada deadline mendatang."
  };
  const emptyMessage = emptyMessages[type] || "Tidak ada tugas dalam kategori ini.";
  document.querySelector("#detailList").innerHTML = items.length ? items.map(task => `
    <div class="detail-item" data-task-id="${escapeHtml(task.id)}" role="button" tabindex="0" title="Klik untuk mengedit tugas">
      <div>
        <strong>${escapeHtml(task.subject)}</strong>
        <p>Sesi ${task.session} · ${formatDate(task.start)} s/d ${formatDate(task.deadline)}</p>
      </div>
      <span class="detail-status">${task.status === 1 ? "Selesai · Edit" : "Belum selesai · Edit"}</span>
    </div>`).join("") : `<div class="detail-empty">${emptyMessage}</div>`;
  activeDetailType = type;
  document.querySelectorAll(".detail-item").forEach(item => {
    const editItem = () => {
      const task = state.tasks.find(entry => entry.id === item.dataset.taskId);
      if (task) openTaskEditor(task);
    };
    item.addEventListener("click", editItem);
    item.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        editItem();
      }
    });
  });
  detailModal.showModal();
}

document.querySelector("#overdueCard").addEventListener("click", () => showDetails("overdue"));
document.querySelector("#activeCard").addEventListener("click", () => showDetails("active"));
document.querySelector("#urgentCard").addEventListener("click", () => showDetails("future"));
[
  ["#progressCard", "progress"],
  ["#completedTasksCard", "completed"],
  ["#remainingTasksCard", "remaining"],
  ["#focusTasksCard", "focus"]
].forEach(([selector, type]) => {
  const card = document.querySelector(selector);
  card.addEventListener("click", () => showDetails(type));
  card.addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      showDetails(type);
    }
  });
});
document.querySelector("#closeDetail").addEventListener("click", () => detailModal.close());

function showAuth(message, mode = "login") {
  authPanel.hidden = false;
  dashboard.hidden = true;
  document.querySelector("#authForm").hidden = mode !== "login";
  document.querySelector("#passwordUpdateForm").hidden = mode !== "recovery";
  authMessage.textContent = message || "";
}

async function loadAuthenticatedDashboard(user) {
  if (recoveryRequested) {
    showAuth("Masukkan password baru.", "recovery");
    return;
  }
  currentUser = user;
  const status = document.querySelector("#syncStatus");
  status.textContent = "Memuat data...";

  const { data, error } = await cloudClient
    .from("dashboard_state")
    .select("data")
    .eq("id", user.id)
    .eq("owner_id", user.id)
    .maybeSingle();

  if (recoveryRequested) {
    showAuth("Masukkan password baru.", "recovery");
    return;
  }

  if (error) {
    currentUser = null;
    showAuth(`Gagal memuat data. Pastikan SQL sudah dijalankan. ${error.message}`);
    return;
  }

  if (data?.data) {
    applyingRemoteUpdate = true;
    const needsProfileMigration = data.data.settings?.studentDetailsVersion !== 1;
    state = {
      ...data.data,
      settings: normalizeSettings(data.data.settings)
    };
    state.needsProfileMigration = needsProfileMigration;
  } else {
    const userStorageKey = `${STORAGE_KEY}:${user.id}`;
    try {
      state = JSON.parse(localStorage.getItem(userStorageKey)) || createEmptyState();
    } catch {
      state = createEmptyState();
    }
    applyingRemoteUpdate = true;
  }
  state.settings = normalizeSettings(state.settings);
  const needsProfileMigration = state.needsProfileMigration;
  delete state.needsProfileMigration;
  localStorage.setItem(`${STORAGE_KEY}:${user.id}`, JSON.stringify(state));
  applyingRemoteUpdate = false;

  authPanel.hidden = true;
  dashboard.hidden = false;
  document.querySelector("#signOutButton").hidden = false;
  render();

  if (!data) {
    const saved = await saveToCloud();
    if (!saved) {
      showAuth("Gagal menyimpan data awal. Periksa konfigurasi tabel dan kebijakan SQL.");
      return;
    }
  } else if (needsProfileMigration) {
    await saveToCloud();
  }

  status.textContent = "Tersinkron";
  status.classList.add("online");

  if (realtimeChannel) await cloudClient.removeChannel(realtimeChannel);
  realtimeChannel = cloudClient
    .channel(`dashboard-state-${user.id}`)
    .on("postgres_changes", {
      event: "*",
      schema: "public",
      table: "dashboard_state",
      filter: `owner_id=eq.${user.id}`
    }, payload => {
      if (!payload.new?.data || payload.new.owner_id !== currentUser?.id) return;
      applyingRemoteUpdate = true;
      state = {
        ...payload.new.data,
        settings: normalizeSettings(payload.new.data.settings)
      };
      localStorage.setItem(`${STORAGE_KEY}:${user.id}`, JSON.stringify(state));
      render();
      applyingRemoteUpdate = false;
      status.textContent = "Diperbarui live";
      status.classList.add("online");
    })
    .subscribe();
}

async function initializeCloud() {
  const config = window.SUPABASE_CONFIG;
  const status = document.querySelector("#syncStatus");
  if (!config?.url || !config?.anonKey || config.url.includes("YOUR_")) {
    status.textContent = "Mode lokal";
    dashboard.hidden = false;
    render();
    return;
  }

  cloudClient = window.supabase.createClient(config.url, config.anonKey);
  showAuth("Masuk dengan akun Anda untuk melanjutkan.");

  cloudClient.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") {
      currentUser = null;
      document.querySelector("#signOutButton").hidden = true;
      showAuth("Anda sudah keluar.");
    } else if (event === "SIGNED_IN" && session?.user) {
      setTimeout(() => {
        if (recoveryRequested) showAuth("Masukkan password baru.", "recovery");
        else loadAuthenticatedDashboard(session.user);
      }, 0);
    } else if (event === "PASSWORD_RECOVERY") {
      recoveryRequested = true;
      setTimeout(() => showAuth("Masukkan password baru.", "recovery"), 0);
    }
  });

  const { data, error } = await cloudClient.auth.getSession();
  if (error) {
    showAuth(`Gagal menghubungkan akun. ${error.message}`);
  } else if (recoveryRequested) {
    showAuth("Masukkan password baru.", "recovery");
  } else if (data.session?.user) {
    await loadAuthenticatedDashboard(data.session.user);
  }
}

document.querySelector("#authForm").addEventListener("submit", async event => {
  event.preventDefault();
  authMessage.textContent = "Sedang masuk...";
  const email = document.querySelector("#authEmail").value.trim();
  const password = document.querySelector("#authPassword").value;
  const { error } = await cloudClient.auth.signInWithPassword({ email, password });
  if (error) authMessage.textContent = `Gagal masuk: ${error.message}`;
});

document.querySelector("#signUpButton").addEventListener("click", async () => {
  authMessage.textContent = "Membuat akun...";
  const email = document.querySelector("#authEmail").value.trim();
  const password = document.querySelector("#authPassword").value;
  if (!email || password.length < 8) {
    authMessage.textContent = "Isi email dan password minimal 8 karakter.";
    return;
  }
  const { data, error } = await cloudClient.auth.signUp({ email, password });
  if (error) {
    authMessage.textContent = `Gagal membuat akun: ${error.message}`;
  } else if (!data.session) {
    authMessage.textContent = "Akun dibuat. Periksa email untuk konfirmasi, lalu masuk.";
  } else {
    authMessage.textContent = "Akun berhasil dibuat.";
  }
});

document.querySelector("#forgotPasswordButton").addEventListener("click", async () => {
  const emailInput = document.querySelector("#authEmail");
  if (!emailInput.value || !emailInput.checkValidity()) {
    authMessage.textContent = "Masukkan email akun Anda terlebih dahulu.";
    emailInput.focus();
    return;
  }
  authMessage.textContent = "Mengirim tautan pemulihan...";
  const { error } = await cloudClient.auth.resetPasswordForEmail(emailInput.value.trim(), {
    redirectTo: `${window.location.origin}${window.location.pathname}`
  });
  authMessage.textContent = error
    ? `Gagal mengirim email pemulihan: ${error.message}`
    : "Tautan pemulihan dikirim. Periksa inbox atau folder spam email Anda.";
});

document.querySelector("#passwordUpdateForm").addEventListener("submit", async event => {
  event.preventDefault();
  authMessage.textContent = "Menyimpan password baru...";
  const password = document.querySelector("#newPassword").value;
  const { data, error } = await cloudClient.auth.updateUser({ password });
  if (error) {
    authMessage.textContent = `Gagal memperbarui password: ${error.message}`;
    return;
  }
  recoveryRequested = false;
  window.history.replaceState(null, "", window.location.pathname);
  await loadAuthenticatedDashboard(data.user);
});

document.querySelector("#backToSignIn").addEventListener("click", () => {
  showAuth("Silakan masuk dengan password Anda.");
});

document.querySelectorAll(".password-toggle").forEach(button => {
  button.addEventListener("click", () => {
    const input = document.getElementById(button.dataset.target);
    const visible = input.type === "password";
    input.type = visible ? "text" : "password";
    button.textContent = visible ? "Sembunyikan" : "Lihat";
    button.setAttribute("aria-label", visible ? "Sembunyikan password" : "Tampilkan password");
    button.setAttribute("aria-pressed", String(visible));
  });
});

document.querySelector("#signOutButton").addEventListener("click", async () => {
  const { error } = await cloudClient.auth.signOut();
  if (error) document.querySelector("#syncStatus").textContent = `Gagal keluar: ${error.message}`;
});

let deferredInstallPrompt = null;
const installButtons = document.querySelectorAll(".install-app-button");

window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  deferredInstallPrompt = event;
  installButtons.forEach(button => { button.hidden = false; });
});

installButtons.forEach(button => {
  button.addEventListener("click", async () => {
    if (!deferredInstallPrompt) return;
    await deferredInstallPrompt.prompt();
    deferredInstallPrompt = null;
    installButtons.forEach(installButton => { installButton.hidden = true; });
  });
});

window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  installButtons.forEach(button => { button.hidden = true; });
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js")
      .catch(error => console.error("Service worker registration failed:", error));
  });
}

let dailyRefreshTimer;
function scheduleDailyRefresh() {
  clearTimeout(dailyRefreshTimer);
  const nextDay = new Date();
  nextDay.setHours(24, 0, 0, 100);
  dailyRefreshTimer = setTimeout(() => {
    render();
    scheduleDailyRefresh();
  }, nextDay.getTime() - Date.now());
}

window.addEventListener("focus", render);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) render();
});
scheduleDailyRefresh();
initializeCloud();
