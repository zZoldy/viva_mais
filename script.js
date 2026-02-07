
"use strict";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const STORE_KEY = "vivaPlus";
let session = {
  userId: null,
  key: null,
};
let chart = null;
let editingAppointmentId = null;
let editingMedicationId = null;
let editingExamId = null;
let calendarFilterDays = 30;
let selectedCalendarDate = null;

const defaultData = () => ({
  appointments: [],
  medications: [],
  medicationLogs: [],
  exams: [],
  notifications: [],
  auditLogs: [],
});

const educationContent = [
  {
    title: "Entendendo o tratamento",
    body:
      "O tratamento é decidido em conjunto com sua equipe de saúde. O Viva+ ajuda a organizar sua rotina, sem prescrever condutas.",
  },
  {
    title: "Dúvidas comuns",
    body:
      "É normal ter perguntas. Anote suas dúvidas para conversar na consulta. Procure orientações personalizadas no seu serviço de saúde.",
  },
  {
    title: "Adesão e rotina",
    body:
      "Lembretes ajudam a manter hábitos saudáveis. Você pode ajustar horários conforme sua realidade.",
  },
  {
    title: "Saúde mental e apoio",
    body:
      "Cuidado emocional é parte do cuidado integral. Se precisar, busque apoio profissional e redes de suporte.",
  },
  {
    title: "Prevenção e cuidado",
    body:
      "Prevenção é um conjunto de escolhas e cuidados. Seu serviço de saúde pode orientar o que faz sentido para você.",
  },
];

function getStore() {
  const raw = localStorage.getItem(STORE_KEY);
  if (!raw) return { users: {}, settings: { theme: "light" } };
  try {
    return JSON.parse(raw);
  } catch {
    return { users: {}, settings: { theme: "light" } };
  }
}

function saveStore(store) {
  localStorage.setItem(STORE_KEY, JSON.stringify(store));
}

function getCurrentUser() {
  const store = getStore();
  return store.users[session.userId];
}

function toast(message) {
  const el = $("#toast");
  el.textContent = message;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2500);
}

function showModal({ title, body, onConfirm, confirmText = "Confirmar", danger = true }) {
  const modal = $("#modal");
  $("#modal-title").textContent = title;
  const bodyEl = $("#modal-body");
  if (typeof body === "string") {
    bodyEl.textContent = body;
  } else {
    bodyEl.innerHTML = "";
    bodyEl.appendChild(body);
  }
  modal.hidden = false;
  const confirmBtn = $("#modal-confirm");
  const cancelBtn = $("#modal-cancel");
  confirmBtn.textContent = confirmText;
  confirmBtn.classList.toggle("danger", danger);

  const cleanup = () => {
    modal.hidden = true;
    confirmBtn.onclick = null;
    cancelBtn.onclick = null;
  };

  confirmBtn.onclick = () => {
    cleanup();
    onConfirm?.();
  };
  cancelBtn.onclick = cleanup;
}

function showRescheduleModal(apt, onSave) {
  const wrapper = document.createElement("div");
  wrapper.className = "stack";
  wrapper.innerHTML = `
    <label>Nova data e hora
      <input type="datetime-local" name="datetime" required />
    </label>
    <label>Motivo da remarcação (opcional)
      <textarea name="reason" rows="3" placeholder="Ex: conflito de agenda"></textarea>
    </label>
  `;
  const dateInput = wrapper.querySelector("input[name='datetime']");
  dateInput.value = apt.datetime;
  showModal({
    title: "Remarcar consulta",
    body: wrapper,
    confirmText: "Salvar",
    danger: false,
    onConfirm: () => {
      const next = dateInput.value;
      if (!next) {
        toast("Informe a nova data e hora.");
        return;
      }
      const reason = wrapper.querySelector("textarea[name='reason']").value.trim();
      onSave(next, reason);
    },
  });
}

function showMissedMedicationModal(med, scheduledFor, onSubmit) {
  const wrapper = document.createElement("div");
  wrapper.className = "stack";
  wrapper.innerHTML = `
    <label>Tomado em outro horário?
      <select name="takenLater">
        <option value="no">Não</option>
        <option value="yes">Sim</option>
      </select>
    </label>
    <label class="hidden" data-time-wrapper>Novo horário
      <input type="time" name="newTime" />
    </label>
    <label>Motivo (opcional)
      <textarea name="reason" rows="3" placeholder="Ex: esqueci, estava fora de casa"></textarea>
    </label>
  `;
  const select = wrapper.querySelector("select[name='takenLater']");
  const timeWrapper = wrapper.querySelector("[data-time-wrapper]");
  select.addEventListener("change", () => {
    timeWrapper.classList.toggle("hidden", select.value !== "yes");
  });
  showModal({
    title: `Registro de ${med?.name || "medicamento"}`,
    body: wrapper,
    confirmText: "Salvar",
    danger: false,
    onConfirm: () => {
      const takenLater = select.value === "yes";
      if (takenLater) {
        const newTime = wrapper.querySelector("input[name='newTime']").value;
        if (!newTime) {
          toast("Informe o novo horário.");
          return;
        }
        const base = new Date(scheduledFor);
        const [hour, minute] = newTime.split(":").map(Number);
        base.setHours(hour, minute, 0, 0);
        onSubmit({
          status: "tomado",
          takenAt: base.toISOString(),
          note: `Tomado em outro horário: ${newTime}`,
        });
        return;
      }
      const reason = wrapper.querySelector("textarea[name='reason']").value.trim();
      onSubmit({
        status: "não tomado",
        takenAt: new Date().toISOString(),
        note: reason,
      });
    },
  });
}

function formatDateTime(value) {
  const date = new Date(value);
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function formatDate(value) {
  const date = new Date(value);
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "medium",
  }).format(date);
}

function dateKey(value) {
  const date = new Date(value);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function uid(prefix) {
  return `${prefix}_${crypto.randomUUID()}`;
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  bytes.forEach((b) => (binary += String.fromCharCode(b)));
  return btoa(binary);
}

function base64ToArrayBuffer(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function deriveKey(password, salt, usage = ["encrypt", "decrypt"]) {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: base64ToArrayBuffer(salt),
      iterations: 120000,
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    usage
  );
}

async function hashPassword(password, salt) {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: base64ToArrayBuffer(salt),
      iterations: 120000,
      hash: "SHA-256",
    },
    baseKey,
    256
  );
  return arrayBufferToBase64(bits);
}

function randomSalt() {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return arrayBufferToBase64(salt.buffer);
}

async function encryptPayload(key, payload) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const enc = new TextEncoder();
  const data = enc.encode(JSON.stringify(payload));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, data);
  return {
    iv: arrayBufferToBase64(iv.buffer),
    data: arrayBufferToBase64(cipher),
  };
}

async function decryptPayload(key, encrypted) {
  if (!encrypted) return defaultData();
  const iv = base64ToArrayBuffer(encrypted.iv);
  const data = base64ToArrayBuffer(encrypted.data);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: new Uint8Array(iv) }, key, data);
  const dec = new TextDecoder();
  return JSON.parse(dec.decode(plain));
}

async function encryptString(key, value) {
  return encryptPayload(key, { value });
}

async function decryptString(key, encrypted) {
  const payload = await decryptPayload(key, encrypted);
  return payload.value;
}

function renderEducation() {
  const container = $("#education-content");
  container.innerHTML = "";
  educationContent.forEach((item) => {
    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `<h4>${item.title}</h4><p>${item.body}</p><p class="muted">Procure seu serviço de saúde para orientações personalizadas.</p>`;
    container.appendChild(card);
  });
}
function updateNav() {
  const hash = location.hash || "#/";
  $$("[data-route]").forEach((link) => link.classList.remove("active"));
  const active = $(`a[href='${hash}']`);
  if (active) active.classList.add("active");
}

function setPageTitle(title, subtitle) {
  $("#page-title").textContent = title;
  $("#page-subtitle").textContent = subtitle || "";
}

function showView(routeId) {
  $$("[data-view]").forEach((view) => (view.hidden = true));
  const view = $(routeId);
  if (view) view.hidden = false;
}

function isAuthenticated() {
  return Boolean(session.userId && session.key);
}

async function loadUserData() {
  if (!isAuthenticated()) return defaultData();
  const store = getStore();
  const user = store.users[session.userId];
  if (!user) return defaultData();
  try {
    return await decryptPayload(session.key, user.encrypted);
  } catch {
    return defaultData();
  }
}

async function saveUserData(data) {
  const store = getStore();
  const user = store.users[session.userId];
  if (!user) return;
  user.encrypted = await encryptPayload(session.key, data);
  store.users[session.userId] = user;
  saveStore(store);
}

function addAuditLog(data, action, metadata = {}) {
  data.auditLogs.unshift({
    id: uid("audit"),
    action,
    createdAt: new Date().toISOString(),
    metadata,
  });
}

function pushNotification(data, notification) {
  data.notifications.unshift(notification);
}

function renderNotifications(data) {
  const container = $("#notification-center");
  container.innerHTML = "";
  data.notifications.slice(0, 6).forEach((n) => {
    const div = document.createElement("div");
    div.className = "card";
    div.innerHTML = `<strong>${n.title}</strong><p>${n.body}</p><small>${formatDateTime(n.scheduledFor)}</small>`;
    container.appendChild(div);
  });
}

function renderAppointments(data) {
  const list = $("#appointments-list");
  list.innerHTML = "";
  const upcoming = [...data.appointments].sort((a, b) => new Date(a.datetime) - new Date(b.datetime));
  upcoming.forEach((apt) => {
    const status = apt.status || "agendada";
    const statusClass = status === "realizada" ? "success" : status === "remarcada" ? "warn" : "info";
    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <strong>${apt.title}</strong>
      <p>${apt.location || "Local não informado"}</p>
      <p>${formatDateTime(apt.datetime)}</p>
      <span class="chip ${statusClass}">${status}</span>
      ${apt.rescheduleReason ? `<p class="muted">Motivo: ${apt.rescheduleReason}</p>` : ""}
      <p class="muted">${apt.notes || "Sem observações"}</p>
      <div class="inline">
        <button class="btn secondary" data-edit="${apt.id}">Editar</button>
        <button class="btn danger" data-remove="${apt.id}">Cancelar</button>
      </div>
    `;
    list.appendChild(card);
  });
}

function renderCalendar(data) {
  const container = $("#calendar");
  if (!container) return;
  container.innerHTML = "";
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const appointmentsByDay = data.appointments.reduce((acc, apt) => {
    const date = new Date(apt.datetime);
    if (date.getMonth() !== month || date.getFullYear() !== year) return acc;
    const day = date.getDate();
    acc[day] = acc[day] || [];
    acc[day].push(apt);
    return acc;
  }, {});

  for (let i = 0; i < firstDay; i += 1) {
    const blank = document.createElement("div");
    blank.className = "calendar-day";
    container.appendChild(blank);
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const cell = document.createElement("div");
    const events = appointmentsByDay[day] || [];
    cell.className = `calendar-day${events.length ? " has-event" : ""}`;
    cell.innerHTML = `<strong>${day}</strong>${events
      .slice(0, 2)
      .map((event) => `<span>${event.title}</span>`)
      .join("")}${events.length > 2 ? `<span>+${events.length - 2}</span>` : ""}`;
    container.appendChild(cell);
  }
}

function renderCalendarPage(data) {
  const container = $("#calendar-page");
  if (!container) return;
  container.innerHTML = "";
  const now = new Date();
  if (!selectedCalendarDate) selectedCalendarDate = dateKey(now);
  const year = now.getFullYear();
  const month = now.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const appointmentsByDay = data.appointments.reduce((acc, apt) => {
    const date = new Date(apt.datetime);
    if (date.getMonth() !== month || date.getFullYear() !== year) return acc;
    const day = date.getDate();
    acc[day] = acc[day] || [];
    acc[day].push(apt);
    return acc;
  }, {});

  for (let i = 0; i < firstDay; i += 1) {
    const blank = document.createElement("div");
    blank.className = "calendar-day";
    container.appendChild(blank);
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const cell = document.createElement("div");
    const events = appointmentsByDay[day] || [];
    const cellDate = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    cell.className = `calendar-day${events.length ? " has-event" : ""}${cellDate === selectedCalendarDate ? " selected" : ""}`;
    cell.dataset.date = cellDate;
    cell.innerHTML = `<strong>${day}</strong>${events
      .slice(0, 2)
      .map((event) => `<span>${event.title}</span>`)
      .join("")}${events.length > 2 ? `<span>+${events.length - 2}</span>` : ""}`;
    container.appendChild(cell);
  }

  const medLogs = $("#calendar-med-logs");
  const dayTitle = $("#calendar-day-title");
  dayTitle.textContent = `Registros do dia (${selectedCalendarDate})`;
  const day = new Date(selectedCalendarDate);
  const dayWeek = day.getDay();
  const schedules = [];
  const user = getCurrentUser();
  const medsStart = user?.medicationsStart;
  data.medications.forEach((med) => {
    if (!med.isActive) return;
    if (medsStart && selectedCalendarDate < medsStart) return;
    if (!med.days.includes(String(dayWeek))) return;
    med.times.forEach((time) => {
      const [hour, minute] = time.split(":").map(Number);
      const scheduled = new Date(day);
      scheduled.setHours(hour, minute, 0, 0);
      const scheduledFor = scheduled.toISOString();
      const log = data.medicationLogs.find(
        (entry) => entry.medicationId === med.id && entry.scheduledFor === scheduledFor
      );
      const isPast = scheduled < now;
      const attention = !log && isPast;
      schedules.push({
        medicationName: med.name,
        scheduledFor,
        status: log?.status || (attention ? "ATENÇÃO" : "pendente"),
        attention,
        stockLow: Number(med.stock ?? 0) <= 5,
      });
    });
  });

  medLogs.innerHTML = "";
  if (!schedules.length) {
    medLogs.innerHTML = "<p class=\"muted\">Nenhum registro de medicamento neste dia.</p>";
  } else {
    schedules.forEach((log) => {
      const card = document.createElement("div");
      card.className = "card";
      const chipClass =
        log.status === "tomado" ? "success" : log.status === "não tomado" ? "danger" : log.attention ? "warn" : "info";
      const stockChip = log.stockLow ? `<span class="chip danger">Estoque baixo</span>` : "";
      card.innerHTML = `<strong>${log.medicationName}</strong><p>${formatDateTime(log.scheduledFor)}</p><span class="chip ${chipClass}">${log.status}</span>${stockChip}`;
      medLogs.appendChild(card);
    });
  }

  const dayAppointments = data.appointments.filter((apt) => dateKey(apt.datetime) === selectedCalendarDate);
  if (dayAppointments.length) {
    const header = document.createElement("h4");
    header.textContent = "Consultas do dia";
    medLogs.appendChild(header);
    dayAppointments.forEach((apt) => {
      const status = apt.status || "agendada";
      const statusClass = status === "realizada" ? "success" : status === "remarcada" ? "warn" : "info";
      const card = document.createElement("div");
      card.className = "card";
      card.innerHTML = `<strong>${apt.title}</strong><p>${formatDateTime(apt.datetime)}</p><span class="chip ${statusClass}">${status}</span>`;
      medLogs.appendChild(card);
    });
  }

  const dayExams = data.exams.filter((exam) => dateKey(exam.collectedAt) === selectedCalendarDate);
  if (dayExams.length) {
    const header = document.createElement("h4");
    header.textContent = "Exames do dia";
    medLogs.appendChild(header);
    dayExams.forEach((exam) => {
      const card = document.createElement("div");
      card.className = "card";
      card.innerHTML = `<strong>${exam.typeLabel}</strong><p>${formatDate(exam.collectedAt)}</p>`;
      medLogs.appendChild(card);
    });
  }

  const nextAppointments = $("#calendar-appointments");
  const nextExams = $("#calendar-exams");
  nextAppointments.innerHTML = "";
  nextExams.innerHTML = "";
  const upcomingApts = data.appointments
    .filter((apt) => {
      const date = new Date(apt.datetime);
      if (calendarFilterDays === "all") return date >= now;
      if (calendarFilterDays === 0) return dateKey(date) === dateKey(now);
      const diff = (date - now) / (1000 * 60 * 60 * 24);
      return diff >= 0 && diff <= calendarFilterDays;
    })
    .sort((a, b) => new Date(a.datetime) - new Date(b.datetime))
    .slice(0, 5);
  const upcomingExams = data.exams
    .filter((exam) => {
      const date = new Date(exam.collectedAt);
      if (calendarFilterDays === "all") return date >= now;
      if (calendarFilterDays === 0) return dateKey(date) === dateKey(now);
      const diff = (date - now) / (1000 * 60 * 60 * 24);
      return diff >= 0 && diff <= calendarFilterDays;
    })
    .sort((a, b) => new Date(a.collectedAt) - new Date(b.collectedAt))
    .slice(0, 5);

  if (!upcomingApts.length) {
    nextAppointments.innerHTML = "<p class=\"muted\">Sem consultas futuras.</p>";
  } else {
    upcomingApts.forEach((apt) => {
      const card = document.createElement("div");
      card.className = "card";
      card.innerHTML = `<strong>${apt.title}</strong><p>${formatDateTime(apt.datetime)}</p>`;
      nextAppointments.appendChild(card);
    });
  }

  if (!upcomingExams.length) {
    nextExams.innerHTML = "<p class=\"muted\">Sem exames futuros.</p>";
  } else {
    upcomingExams.forEach((exam) => {
      const card = document.createElement("div");
      card.className = "card";
      card.innerHTML = `<strong>${exam.typeLabel}</strong><p>${formatDate(exam.collectedAt)}</p>`;
      nextExams.appendChild(card);
    });
  }
}

function renderWeeklyList(data) {
  const container = $("#weekly-list");
  if (!container) return;
  container.innerHTML = "";
  const today = new Date();
  const end = new Date();
  end.setDate(today.getDate() + 6);

  const upcoming = data.appointments.filter((apt) => {
    const date = new Date(apt.datetime);
    return date >= today && date <= end;
  });

  if (!upcoming.length) {
    container.innerHTML = "<p class=\"muted\">Nenhuma consulta nesta semana.</p>";
    return;
  }

  upcoming
    .sort((a, b) => new Date(a.datetime) - new Date(b.datetime))
    .forEach((apt) => {
      const card = document.createElement("div");
      card.className = "card";
      card.innerHTML = `<strong>${apt.title}</strong><p>${formatDateTime(apt.datetime)}</p>`;
      container.appendChild(card);
    });
}

function renderMedications(data) {
  const list = $("#medications-list");
  list.innerHTML = "";
  data.medications.filter((med) => med.isActive).forEach((med) => {
    const daysLabel = med.days
      .map((day) => ({
        "0": "Dom",
        "1": "Seg",
        "2": "Ter",
        "3": "Qua",
        "4": "Qui",
        "5": "Sex",
        "6": "Sáb",
      }[day]))
      .join(", ");
    const card = document.createElement("div");
    const lowStock = Number(med.stock ?? 0) <= 5;
    card.className = "card";
    card.innerHTML = `
      <strong>${med.name}</strong>
      <p>${med.form || "Forma não informada"}</p>
      <p>Período: ${med.period || "Flexível"}</p>
      <p>Duração: ${med.duration || "Indeterminado"}</p>
      <p>Estoque: ${med.stock ?? "—"} comprimidos</p>
      ${lowStock ? `<span class="chip danger">Estoque baixo</span>` : ""}
      <p>Horários: ${med.times.join(", ")}</p>
      <p>Dias: ${daysLabel || "Não informado"}</p>
      <div class="inline">
        <button class="btn secondary" data-edit-med="${med.id}">Editar</button>
        <button class="btn danger" data-remove-med="${med.id}">Desativar</button>
      </div>
    `;
    list.appendChild(card);
  });
}

function renderMedicationLogs(data) {
  const list = $("#medication-logs");
  list.innerHTML = "";
  const filter = $("#med-log-filter")?.value || "30";
  const now = new Date();
  const filtered = data.medicationLogs.filter((log) => {
    if (filter === "all") return true;
    const days = Number(filter);
    const diff = (now - new Date(log.scheduledFor)) / (1000 * 60 * 60 * 24);
    return diff <= days;
  });
  filtered.slice(0, 20).forEach((log) => {
    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <strong>${log.medicationName}</strong>
      <span class="chip ${log.status === "tomado" ? "success" : "danger"}">${log.status}</span>
      <p>${formatDateTime(log.scheduledFor)}</p>
      <p>${log.note || ""}</p>
    `;
    list.appendChild(card);
  });
}

function renderToday(data) {
  const list = $("#today-list");
  list.innerHTML = "";
  const today = new Date();
  const weekday = today.getDay();
  const items = [];
  const now = new Date();
  const user = getCurrentUser();
  const medsStart = user?.medicationsStart;

  data.medications.forEach((med) => {
    if (!med.isActive) return;
    if (medsStart && dateKey(today) < medsStart) return;
    if (!med.days.includes(String(weekday))) return;
    med.times.forEach((time) => {
      const [hour, minute] = time.split(":").map(Number);
      const scheduled = new Date(today);
      scheduled.setHours(hour, minute, 0, 0);
      const scheduledKey = scheduled.toISOString();
      const log = data.medicationLogs.find(
        (entry) => entry.medicationId === med.id && entry.scheduledFor === scheduledKey
      );
      if (log?.status === "tomado") return;
      const attention = !log && scheduled < now;
      items.push({
        id: uid("today"),
        title: med.name,
        scheduledFor: scheduledKey,
        medicationId: med.id,
        status: log?.status || "pendente",
        attention,
      });
    });
  });

  items.sort((a, b) => new Date(a.scheduledFor) - new Date(b.scheduledFor));

  const medSection = document.createElement("div");
  medSection.className = "stack";
  medSection.innerHTML = "<h4>Medicamentos de hoje</h4>";
  if (!items.length) {
    medSection.innerHTML += "<p class=\"muted\">Nenhum lembrete de medicamento para hoje.</p>";
  }
  items.forEach((item) => {
    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <strong>${item.title}</strong>
      <p>${formatDateTime(item.scheduledFor)}</p>
      ${item.attention ? `<span class="chip warn">ATENÇÃO</span>` : ""}
      ${item.status === "não tomado" ? `<span class="chip danger">Não tomado</span>` : ""}
      <div class="inline">
        <button class="btn primary" data-taken="${item.medicationId}" data-when="${item.scheduledFor}">Tomei</button>
        <button class="btn secondary" data-missed="${item.medicationId}" data-when="${item.scheduledFor}">Não tomei</button>
      </div>
    `;
    medSection.appendChild(card);
  });

  const startDay = new Date(today);
  startDay.setHours(0, 0, 0, 0);
  const endDay = new Date(today);
  endDay.setHours(23, 59, 59, 999);
  const todayAppointments = data.appointments.filter((apt) => {
    const date = new Date(apt.datetime);
    return date >= startDay && date <= endDay;
  });

  const aptSection = document.createElement("div");
  aptSection.className = "stack";
  aptSection.innerHTML = "<h4>Consultas de hoje</h4>";
  if (!todayAppointments.length) {
    aptSection.innerHTML += "<p class=\"muted\">Nenhuma consulta para hoje.</p>";
  }
  todayAppointments
    .sort((a, b) => new Date(a.datetime) - new Date(b.datetime))
    .forEach((apt) => {
      const status = apt.status || "agendada";
      const statusClass = status === "realizada" ? "success" : status === "remarcada" ? "warn" : "info";
      const card = document.createElement("div");
      card.className = "card";
      card.innerHTML = `
        <strong>${apt.title}</strong>
        <p>${formatDateTime(apt.datetime)}</p>
        <span class="chip ${statusClass}">${status}</span>
        ${apt.rescheduleReason ? `<p class="muted">Motivo: ${apt.rescheduleReason}</p>` : ""}
        <div class="inline">
          <button class="btn primary" data-apt-done="${apt.id}">Realizada</button>
          <button class="btn secondary" data-apt-reschedule="${apt.id}">Remarcar</button>
        </div>
      `;
      aptSection.appendChild(card);
    });

  list.appendChild(medSection);
  list.appendChild(aptSection);
}

function renderStats(data) {
  $("#stat-appointments").textContent = data.appointments.length;
  $("#stat-medications").textContent = data.medications.length;
  $("#stat-exams").textContent = data.exams.length;
}

function renderExams(data) {
  const list = $("#exams-list");
  list.innerHTML = "";
  const filter = $("#exam-filter").value;
  const now = new Date();
  const filtered = data.exams.filter((exam) => {
    if (filter === "all") return true;
    const days = Number(filter);
    const diff = (now - new Date(exam.collectedAt)) / (1000 * 60 * 60 * 24);
    return diff <= days;
  });

  filtered.forEach((exam) => {
    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <strong>${exam.typeLabel}</strong>
      <p>${formatDate(exam.collectedAt)}</p>
      <p>${exam.lab || "Laboratório não informado"}</p>
      <p>${exam.notes || ""}</p>
      ${exam.file ? `<a class="btn secondary" data-download="${exam.id}">Baixar arquivo</a>` : ""}
      <div class="inline">
        <button class="btn secondary" data-edit-exam="${exam.id}">Editar</button>
        <button class="btn danger" data-remove-exam="${exam.id}">Excluir</button>
      </div>
    `;
    list.appendChild(card);
  });

  renderExamTable(filtered);
  renderExamChart(filtered);
}

function renderExamTable(exams) {
  const table = $("#exam-table");
  table.innerHTML = "";
  exams.forEach((exam) => {
    const row = document.createElement("tr");
    const values = exam.values
      .map((v) => `${v.key}: ${v.value}${v.unit ? " " + v.unit : ""}`)
      .join(" | ");
    row.innerHTML = `
      <td>${formatDate(exam.collectedAt)}</td>
      <td>${exam.typeLabel}</td>
      <td>${values}</td>
    `;
    table.appendChild(row);
  });
}

function renderExamChart(exams) {
  const ctx = $("#exam-chart");
  if (!window.Chart) return;
  const cd4 = exams.filter((e) => e.type === "cd4");
  const cv = exams.filter((e) => e.type === "carga_viral");

  const labels = Array.from(new Set([...cd4, ...cv].map((e) => formatDate(e.collectedAt))));
  const mapValues = (arr, key) => {
    const map = new Map();
    arr.forEach((exam) => {
      const val = exam.values.find((v) => v.key === key);
      if (val) map.set(formatDate(exam.collectedAt), val.value);
    });
    return labels.map((label) => map.get(label) ?? null);
  };

  if (chart) chart.destroy();
  chart = new Chart(ctx, {
    type: "line",
    data: {
      labels,
      datasets: [
        {
          label: "CD4",
          data: mapValues(cd4, "CD4"),
          borderColor: "#2a5c9a",
          backgroundColor: "rgba(42, 92, 154, 0.2)",
        },
        {
          label: "Carga viral",
          data: mapValues(cv, "Carga viral"),
          borderColor: "#c98f3a",
          backgroundColor: "rgba(201, 143, 58, 0.2)",
        },
      ],
    },
    options: {
      responsive: true,
      plugins: {
        legend: { position: "bottom" },
      },
    },
  });
}

function updateUserUI(user) {
  $("#user-chip").hidden = !user;
  $("#logout-btn").hidden = !user;
  if (user) {
    $("#user-name").textContent = user.name || user.email;
  }
}

function protectRoutes() {
  const isAuth = isAuthenticated();
  $$("[data-protected]").forEach((link) => {
    link.style.display = isAuth ? "block" : "none";
  });
  $$("[data-auth]").forEach((link) => {
    link.style.display = isAuth ? "none" : "block";
  });
}
async function handleRouter() {
  updateNav();
  protectRoutes();

  const hash = location.hash || "#/";
  const protectedRoutes = ["#/app/dashboard", "#/app/appointments", "#/app/medications", "#/app/calendar", "#/app/exams", "#/app/settings"];
  if (protectedRoutes.includes(hash) && !isAuthenticated()) {
    location.hash = "#/auth/login";
    return;
  }

  switch (hash) {
    case "#/":
      showView("#route-home");
      setPageTitle("Bem-vindo(a) ao Viva+", "Organize seus cuidados com segurança, sem julgamentos.");
      break;
    case "#/auth/login":
      showView("#route-login");
      setPageTitle("Entrar", "Acesse seu painel.");
      break;
    case "#/auth/register":
      showView("#route-register");
      setPageTitle("Criar conta", "Dados mínimos para começar.");
      break;
    case "#/auth/forgot":
      showView("#route-forgot");
      setPageTitle("Recuperar senha", "Gere um token local.");
      break;
    case "#/auth/reset":
      showView("#route-reset");
      setPageTitle("Redefinir senha", "Atualize sua senha.");
      break;
    case "#/app/dashboard":
      showView("#route-dashboard");
      setPageTitle("Hoje", "Lembretes e notificações.");
      await refreshDashboard();
      break;
    case "#/app/appointments":
      showView("#route-appointments");
      setPageTitle("Consultas", "Agende e acompanhe suas consultas.");
      await refreshAppointments();
      break;
    case "#/app/calendar":
      showView("#route-calendar");
      setPageTitle("Calendário", "Visão de rotina, registros e próximos eventos.");
      await refreshCalendarPage();
      break;
    case "#/app/medications":
      showView("#route-medications");
      setPageTitle("Medicamentos", "Lembretes e histórico de adesão.");
      await refreshMedications();
      break;
    case "#/app/exams":
      showView("#route-exams");
      setPageTitle("Exames", "Organize e compare seus resultados.");
      await refreshExams();
      break;
    case "#/app/education":
      showView("#route-education");
      setPageTitle("Conteúdo educativo", "Informações gerais e acolhedoras.");
      renderEducation();
      break;
    case "#/app/settings":
      showView("#route-settings");
      setPageTitle("Configurações", "Privacidade e preferências.");
      await refreshSettings();
      break;
    case "#/terms":
      showView("#route-terms");
      setPageTitle("Termos", "Informações importantes.");
      break;
    case "#/privacy":
      showView("#route-privacy");
      setPageTitle("Privacidade", "Como cuidamos dos seus dados.");
      break;
    default:
      showView("#route-home");
  }
}

async function registerUser(form) {
  const store = getStore();
  const email = form.email.value.trim().toLowerCase();
  if (store.users[email]) {
    toast("E-mail já cadastrado.");
    return false;
  }
  const authSalt = randomSalt();
  const encSalt = randomSalt();
  const authHash = await hashPassword(form.password.value, authSalt);
  const user = {
    id: email,
    email,
    name: form.name.value.trim(),
    treatmentStart: form.treatmentStart?.value || "",
    medicationsStart: form.medicationsStart?.value || "",
    authSalt,
    authHash,
    encSalt,
    consent: {
      acceptedAt: new Date().toISOString(),
      version: "1.0",
    },
    createdAt: new Date().toISOString(),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    settings: {
      locale: "pt-BR",
      emailNotifications: "off",
    },
    twoFA: { enabled: false, secretEnc: null },
    resetToken: null,
    encrypted: null,
  };
  store.users[email] = user;
  saveStore(store);
  toast("Conta criada! Agora faça login.");
  location.hash = "#/auth/login";
  return true;
}

async function loginUser(form) {
  const store = getStore();
  const email = form.email.value.trim().toLowerCase();
  const user = store.users[email];
  if (!user) {
    toast("Usuário não encontrado.");
    return;
  }
  const attemptKey = `loginAttempts_${email}`;
  const attempts = Number(localStorage.getItem(attemptKey) || "0");
  if (attempts >= 5) {
    toast("Muitas tentativas. Aguarde alguns minutos.");
    return;
  }

  const hash = await hashPassword(form.password.value, user.authSalt);
  if (hash !== user.authHash) {
    localStorage.setItem(attemptKey, String(attempts + 1));
    toast("Senha incorreta.");
    return;
  }

  localStorage.removeItem(attemptKey);

  session.userId = user.id;
  session.key = await deriveKey(form.password.value, user.encSalt);

  if (user.twoFA?.enabled) {
    const code = form.totp?.value?.trim();
    let secret = null;
    if (user.twoFA.secretEnc) {
      try {
        secret = await decryptString(session.key, user.twoFA.secretEnc);
      } catch {
        secret = null;
      }
    }
    const isValid = await verifyTotp(code, secret);
    if (!isValid) {
      toast("Código 2FA inválido.");
      session.userId = null;
      session.key = null;
      return;
    }
  }

  updateUserUI(user);
  toast("Login realizado.");
  location.hash = "#/app/dashboard";
}

function logoutUser() {
  session = { userId: null, key: null };
  updateUserUI(null);
  toast("Você saiu.");
  location.hash = "#/";
}

async function refreshDashboard() {
  const data = await loadUserData();
  renderToday(data);
  renderStats(data);
  renderNotifications(data);
}

async function refreshAppointments() {
  const data = await loadUserData();
  renderAppointments(data);
  renderWeeklyList(data);
}

async function refreshCalendarPage() {
  const data = await loadUserData();
  renderCalendarPage(data);
}

async function refreshMedications() {
  const data = await loadUserData();
  renderMedications(data);
  renderMedicationLogs(data);
}

async function refreshExams() {
  const data = await loadUserData();
  renderExams(data);
}

async function refreshSettings() {
  const store = getStore();
  const user = store.users[session.userId];
  const form = $("#settings-form");
  form.timezone.value = user.timezone || "";
  form.emailNotifications.value = user.settings?.emailNotifications || "off";
  form.locale.value = user.settings?.locale || "pt-BR";
}

function createIcs(appointments) {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Viva+//PT-BR"];
  appointments.forEach((apt) => {
    const dt = new Date(apt.datetime);
    const stamp = dt.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${apt.id}`);
    lines.push(`DTSTAMP:${stamp}`);
    lines.push(`DTSTART:${stamp}`);
    lines.push(`SUMMARY:${apt.title}`);
    if (apt.location) lines.push(`LOCATION:${apt.location}`);
    lines.push("END:VEVENT");
  });
  lines.push("END:VCALENDAR");
  return lines.join("\n");
}

function downloadFile(filename, content, type = "text/plain") {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

async function exportDataJson() {
  const data = await loadUserData();
  downloadFile("viva-plus-dados.json", JSON.stringify(data, null, 2), "application/json");
}

async function exportDataCsv() {
  const data = await loadUserData();
  const rows = ["tipo,data,detalhe"]; 
  data.appointments.forEach((apt) => rows.push(`consulta,${apt.datetime},${apt.title}`));
  data.medicationLogs.forEach((log) => rows.push(`medicamento,${log.scheduledFor},${log.medicationName} - ${log.status}`));
  data.exams.forEach((exam) => rows.push(`exame,${exam.collectedAt},${exam.typeLabel}`));
  downloadFile("viva-plus-registros.csv", rows.join("\n"), "text/csv");
}

function parseTimes(input) {
  return input
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => (t.length === 4 && !t.includes(":") ? `${t.slice(0, 2)}:${t.slice(2)}` : t));
}

function setupExamFields(type) {
  const container = $("#exam-values");
  container.innerHTML = "";

  if (type === "carga_viral") {
    container.innerHTML = `
      <label>Valor (cópias/mL)
        <input type="number" name="value" required />
      </label>
    `;
  } else if (type === "cd4") {
    container.innerHTML = `
      <label>Valor (células/mm³)
        <input type="number" name="value" required />
      </label>
    `;
  } else {
    container.innerHTML = `
      <label>Parâmetros (ex: ALT: 32)
        <textarea name="pairs" rows="3" placeholder="ALT: 32\nAST: 28"></textarea>
      </label>
    `;
  }
}

async function handleExamSubmit(form) {
  const data = await loadUserData();
  const type = form.type.value;
  const typeLabelMap = {
    carga_viral: "Carga viral",
    cd4: "CD4",
    hemograma: "Hemograma",
    outros: "Outros",
  };
  const values = [];

  if (type === "carga_viral") {
    values.push({ key: "Carga viral", value: Number(form.value.value), unit: "cópias/mL" });
  } else if (type === "cd4") {
    values.push({ key: "CD4", value: Number(form.value.value), unit: "células/mm³" });
  } else {
    const pairs = form.pairs.value.split("\n").map((line) => line.trim()).filter(Boolean);
    pairs.forEach((pair) => {
      const [key, value] = pair.split(":");
      if (key && value) values.push({ key: key.trim(), value: value.trim(), unit: "" });
    });
  }

  let fileData = null;
  const file = form.file.files[0];
  if (file) {
    if (file.size > 5 * 1024 * 1024) {
      toast("Arquivo muito grande.");
      return;
    }
    const buffer = await file.arrayBuffer();
    fileData = {
      name: file.name,
      type: file.type,
      size: file.size,
      data: arrayBufferToBase64(buffer),
    };
  }

  if (editingExamId && !fileData) {
    const current = data.exams.find((exam) => exam.id === editingExamId);
    fileData = current?.file || null;
  }

  const payload = {
    id: uid("exam"),
    type,
    typeLabel: typeLabelMap[type],
    collectedAt: form.date.value,
    lab: form.lab.value.trim(),
    notes: form.notes.value.trim(),
    values,
    file: fileData,
  };

  if (editingExamId) {
    data.exams = data.exams.map((exam) =>
      exam.id === editingExamId ? { ...exam, ...payload, id: editingExamId } : exam
    );
    editingExamId = null;
  } else {
    data.exams.unshift(payload);
  }

  addAuditLog(data, "exam_created", { type });
  await saveUserData(data);
  toast("Exame registrado.");
  form.reset();
  setupExamFields("carga_viral");
  await refreshExams();
}

function buildTOTP(secret, timeStep = 30) {
  const epoch = Math.floor(Date.now() / 1000);
  const counter = Math.floor(epoch / timeStep);
  return generateTotp(secret, counter);
}

async function verifyTotp(code, secret) {
  if (!secret) return false;
  const current = await buildTOTP(secret);
  return code === current;
}

function base32Encode(buffer) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0;
  let value = 0;
  let output = "";
  const bytes = new Uint8Array(buffer);
  bytes.forEach((byte) => {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  });
  if (bits > 0) output += alphabet[(value << (5 - bits)) & 31];
  return output;
}

function base32Decode(input) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0;
  let value = 0;
  const output = [];
  input.replace(/=+$/, "").split("").forEach((char) => {
    const idx = alphabet.indexOf(char);
    if (idx === -1) return;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  });
  return new Uint8Array(output).buffer;
}

async function generateTotp(secret, counter) {
  const keyData = base32Decode(secret);
  const key = await crypto.subtle.importKey("raw", keyData, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const buffer = new ArrayBuffer(8);
  const view = new DataView(buffer);
  view.setUint32(4, counter);
  const hmac = await crypto.subtle.sign("HMAC", key, buffer);
  const hmacBytes = new Uint8Array(hmac);
  const offset = hmacBytes[hmacBytes.length - 1] & 0xf;
  const code =
    ((hmacBytes[offset] & 0x7f) << 24) |
    ((hmacBytes[offset + 1] & 0xff) << 16) |
    ((hmacBytes[offset + 2] & 0xff) << 8) |
    (hmacBytes[offset + 3] & 0xff);
  return String(code % 1000000).padStart(6, "0");
}

async function setup2FA(form) {
  const store = getStore();
  const user = store.users[session.userId];
  if (!user) return;
  const enable = form.enable2fa.checked;

  if (enable && !user.twoFA?.secretEnc) {
    const secret = base32Encode(crypto.getRandomValues(new Uint8Array(20)).buffer);
    const secretEnc = await encryptString(session.key, secret);
    user.twoFA = { enabled: true, secretEnc };
    $("#twofa-secret").hidden = false;
    $("#twofa-secret").textContent = `Chave 2FA: ${secret}`;
  } else {
    user.twoFA = { enabled: enable, secretEnc: enable ? user.twoFA?.secretEnc || null : null };
    $("#twofa-secret").hidden = true;
  }

  store.users[session.userId] = user;
  saveStore(store);
  toast("Configuração 2FA atualizada.");
}

async function setupNotifications() {
  if (!isAuthenticated()) return;
  const data = await loadUserData();
  const now = new Date();

  data.appointments.forEach((apt) => {
    const reminderMap = { day: 24 * 60, "2h": 120, "30m": 30 };
    const offsetMinutes = reminderMap[apt.reminderPolicy];
    if (!offsetMinutes) return;
    const reminderAt = new Date(new Date(apt.datetime).getTime() - offsetMinutes * 60000);
    if (reminderAt <= now && !apt.remindedAt) {
      apt.remindedAt = now.toISOString();
      pushNotification(data, {
        id: uid("notif"),
        title: "Lembrete de consulta",
        body: `${apt.title} em ${formatDateTime(apt.datetime)}`,
        scheduledFor: now.toISOString(),
      });
    }
  });

  data.medications.forEach((med) => {
    const today = new Date();
    if (!med.isActive) return;
    if (!med.days.includes(String(today.getDay()))) return;
    med.times.forEach((time) => {
      const [hour, minute] = time.split(":").map(Number);
      const scheduled = new Date(today);
      scheduled.setHours(hour, minute, 0, 0);
      const key = `${med.id}_${scheduled.toISOString()}`;
      if (scheduled <= now && !med.reminders?.includes(key)) {
        med.reminders = med.reminders || [];
        med.reminders.push(key);
        pushNotification(data, {
          id: uid("notif"),
          title: "Lembrete de medicamento",
          body: `${med.name} (${time})`,
          scheduledFor: now.toISOString(),
        });
      }
    });
  });

  await saveUserData(data);
  renderNotifications(data);
}
function attachHandlers() {
  window.addEventListener("hashchange", handleRouter);
  $("#theme-toggle").addEventListener("click", toggleTheme);
  $("#logout-btn").addEventListener("click", logoutUser);
  $("#notify-btn").addEventListener("click", async () => {
    location.hash = "#/app/dashboard";
    await refreshDashboard();
  });

  const loginForm = $("#login-form");
  const totpInput = document.createElement("label");
  totpInput.innerHTML = `Código 2FA (se ativado)
    <input type="text" name="totp" maxlength="6" />`;
  loginForm.insertBefore(totpInput, loginForm.querySelector("button"));

  $("#register-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const ok = await registerUser(e.target);
    if (ok) e.target.reset();
  });

  $("#login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    await loginUser(e.target);
  });

  $("#forgot-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const store = getStore();
    const email = e.target.email.value.trim().toLowerCase();
    const user = store.users[email];
    if (!user) {
      toast("E-mail não encontrado.");
      return;
    }
    const token = Math.random().toString(36).slice(2, 8).toUpperCase();
    user.resetToken = { token, expiresAt: Date.now() + 15 * 60 * 1000 };
    store.users[email] = user;
    saveStore(store);
    $("#reset-token").textContent = token;
    $("#reset-token-box").hidden = false;
  });

  $("#reset-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const store = getStore();
    const email = e.target.email.value.trim().toLowerCase();
    const user = store.users[email];
    if (!user?.resetToken) {
      toast("Token inválido.");
      return;
    }
    if (user.resetToken.token !== e.target.token.value.trim()) {
      toast("Token inválido.");
      return;
    }
    if (Date.now() > user.resetToken.expiresAt) {
      toast("Token expirado.");
      return;
    }
    user.authSalt = randomSalt();
    user.encSalt = randomSalt();
    user.authHash = await hashPassword(e.target.password.value, user.authSalt);
    user.resetToken = null;
    store.users[email] = user;
    saveStore(store);
    toast("Senha atualizada.");
    location.hash = "#/auth/login";
  });

  $("#appointment-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const data = await loadUserData();
    const payload = {
      id: uid("apt"),
      title: e.target.title.value.trim(),
      location: e.target.location.value.trim(),
      datetime: e.target.datetime.value,
      notes: e.target.notes.value.trim(),
      reminderPolicy: e.target.reminder.value,
    };
    if (editingAppointmentId) {
      data.appointments = data.appointments.map((apt) =>
        apt.id === editingAppointmentId ? { ...apt, ...payload, id: editingAppointmentId } : apt
      );
      editingAppointmentId = null;
    } else {
      data.appointments.unshift({ ...payload, status: "agendada" });
    }
    addAuditLog(data, "appointment_created");
    await saveUserData(data);
    toast("Consulta salva.");
    e.target.reset();
    await refreshAppointments();
  });

  $("#appointments-list").addEventListener("click", async (e) => {
    const id = e.target.dataset.remove || e.target.dataset.edit;
    if (!id) return;
    if (e.target.dataset.edit) {
      const data = await loadUserData();
      const apt = data.appointments.find((a) => a.id === id);
      if (!apt) return;
      const form = $("#appointment-form");
      form.title.value = apt.title;
      form.location.value = apt.location || "";
      form.datetime.value = apt.datetime;
      form.notes.value = apt.notes || "";
      form.reminder.value = apt.reminderPolicy || "none";
      editingAppointmentId = id;
      toast("Editando consulta.");
      return;
    }
    showModal({
      title: "Cancelar consulta",
      body: "Tem certeza que deseja cancelar?",
      onConfirm: async () => {
        const data = await loadUserData();
        data.appointments = data.appointments.filter((a) => a.id !== id);
        addAuditLog(data, "appointment_deleted");
        await saveUserData(data);
        await refreshAppointments();
      },
    });
  });

  $("#export-ics").addEventListener("click", async () => {
    const data = await loadUserData();
    const ics = createIcs(data.appointments);
    downloadFile("consultas.ics", ics, "text/calendar");
  });

  $("#medication-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const data = await loadUserData();
    const days = Array.from(e.target.days.selectedOptions).map((opt) => opt.value);
    const payload = {
      id: uid("med"),
      name: e.target.name.value.trim(),
      form: e.target.form.value.trim(),
      stock: Number(e.target.stock.value),
      times: parseTimes(e.target.times.value),
      period: e.target.period.value,
      duration: e.target.duration.value.trim(),
      days,
      notes: e.target.notes.value.trim(),
      isActive: true,
      reminders: [],
    };
    if (editingMedicationId) {
      data.medications = data.medications.map((med) =>
        med.id === editingMedicationId ? { ...med, ...payload, id: editingMedicationId } : med
      );
      editingMedicationId = null;
    } else {
      data.medications.unshift(payload);
    }
    addAuditLog(data, "medication_created");
    await saveUserData(data);
    toast("Medicamento adicionado.");
    e.target.reset();
    await refreshMedications();
  });

  const timesInput = $("#medication-form input[name='times']");
  timesInput.addEventListener("blur", (e) => {
    const parts = e.target.value.split(",").map((t) => t.trim()).filter(Boolean);
    const formatted = parts.map((part) => {
      if (/^\d{4}$/.test(part)) {
        return `${part.slice(0, 2)}:${part.slice(2)}`;
      }
      return part;
    });
    e.target.value = formatted.join(", ");
  });

  $("#medications-list").addEventListener("click", async (e) => {
    const id = e.target.dataset.removeMed || e.target.dataset.editMed;
    if (!id) return;
    if (e.target.dataset.editMed) {
      const data = await loadUserData();
      const med = data.medications.find((m) => m.id === id);
      if (!med) return;
      const form = $("#medication-form");
      form.name.value = med.name;
      form.form.value = med.form || "";
      form.stock.value = med.stock ?? "";
      form.times.value = med.times.join(", ");
      form.period.value = med.period || "flexivel";
      form.duration.value = med.duration || "";
      Array.from(form.days.options).forEach((opt) => {
        opt.selected = med.days.includes(opt.value);
      });
      form.notes.value = med.notes || "";
      editingMedicationId = id;
      toast("Editando medicamento.");
      return;
    }
    const data = await loadUserData();
    data.medications = data.medications.map((med) =>
      med.id === id ? { ...med, isActive: false } : med
    );
    addAuditLog(data, "medication_deactivated");
    await saveUserData(data);
    await refreshMedications();
  });

  $("#today-list").addEventListener("click", async (e) => {
    const medId = e.target.dataset.taken || e.target.dataset.missed;
    const aptDoneId = e.target.dataset.aptDone;
    const aptRescheduleId = e.target.dataset.aptReschedule;

    if (aptDoneId) {
      const data = await loadUserData();
      data.appointments = data.appointments.map((apt) =>
        apt.id === aptDoneId ? { ...apt, status: "realizada" } : apt
      );
      addAuditLog(data, "appointment_completed");
      await saveUserData(data);
      await refreshDashboard();
      await refreshAppointments();
      return;
    }

    if (aptRescheduleId) {
      const data = await loadUserData();
      const apt = data.appointments.find((a) => a.id === aptRescheduleId);
      if (!apt) return;
      showRescheduleModal(apt, async (next, reason) => {
        data.appointments = data.appointments.map((item) =>
          item.id === aptRescheduleId
            ? { ...item, datetime: next, status: "remarcada", rescheduleReason: reason }
            : item
        );
        addAuditLog(data, "appointment_rescheduled");
        await saveUserData(data);
        await refreshDashboard();
        await refreshAppointments();
      });
      return;
    }

    if (!medId) return;
    const status = e.target.dataset.taken ? "tomado" : "não tomado";
    const scheduledFor = e.target.dataset.when;
    const data = await loadUserData();
    const med = data.medications.find((m) => m.id === medId);

    if (status === "não tomado") {
      showMissedMedicationModal(med, scheduledFor, async (result) => {
        const existing = data.medicationLogs.find(
          (log) => log.medicationId === medId && log.scheduledFor === scheduledFor
        );
        if (existing) {
          existing.status = result.status;
          existing.note = result.note;
          existing.takenAt = result.takenAt;
        } else {
          data.medicationLogs.unshift({
            id: uid("log"),
            medicationId: medId,
            medicationName: med?.name || "Medicamento",
            scheduledFor,
            takenAt: result.takenAt,
            status: result.status,
            note: result.note,
          });
        }

        if (result.status === "tomado" && med) {
          med.stock = Math.max(0, Number(med.stock ?? 0) - 1);
          if (med.stock <= 5) {
            pushNotification(data, {
              id: uid("notif"),
              title: "Reposição de medicamento",
              body: `${med.name} com estoque baixo (${med.stock}).`,
              scheduledFor: new Date().toISOString(),
            });
          }
        }
        addAuditLog(data, "medication_checkin", { status: result.status });
        await saveUserData(data);
        if (result.status === "tomado") {
          location.hash = "#/app/calendar";
          await refreshCalendarPage();
        } else {
          await refreshDashboard();
          await refreshMedications();
        }
      });
      return;
    }

    const existing = data.medicationLogs.find(
      (log) => log.medicationId === medId && log.scheduledFor === scheduledFor
    );
    if (existing) {
      existing.status = status;
      existing.note = "";
      existing.takenAt = new Date().toISOString();
    } else {
      data.medicationLogs.unshift({
        id: uid("log"),
        medicationId: medId,
        medicationName: med?.name || "Medicamento",
        scheduledFor,
        takenAt: new Date().toISOString(),
        status,
        note: "",
      });
    }

    if (med) {
      med.stock = Math.max(0, Number(med.stock ?? 0) - 1);
      if (med.stock <= 5) {
        pushNotification(data, {
          id: uid("notif"),
          title: "Reposição de medicamento",
          body: `${med.name} com estoque baixo (${med.stock}).`,
          scheduledFor: new Date().toISOString(),
        });
      }
    }
    addAuditLog(data, "medication_checkin", { status });
    await saveUserData(data);
    location.hash = "#/app/calendar";
    await refreshCalendarPage();
  });

  $("#export-medications").addEventListener("click", async () => {
    const data = await loadUserData();
    const rows = ["medicamento,status,agendado"];
    data.medicationLogs.forEach((log) => rows.push(`${log.medicationName},${log.status},${log.scheduledFor}`));
    downloadFile("medicamentos.csv", rows.join("\n"), "text/csv");
  });

  $("#exam-filter").addEventListener("change", refreshExams);
  $("#exam-form").addEventListener("submit", (e) => {
    e.preventDefault();
    handleExamSubmit(e.target);
  });
  $("#exam-form select[name='type']").addEventListener("change", (e) => {
    setupExamFields(e.target.value);
  });

  $("#exams-list").addEventListener("click", async (e) => {
    const id = e.target.dataset.download || e.target.dataset.editExam || e.target.dataset.removeExam;
    if (!id) return;
    if (e.target.dataset.editExam) {
      const data = await loadUserData();
      const exam = data.exams.find((ex) => ex.id === id);
      if (!exam) return;
      const form = $("#exam-form");
      form.type.value = exam.type;
      setupExamFields(exam.type);
      form.date.value = exam.collectedAt;
      form.lab.value = exam.lab || "";
      form.notes.value = exam.notes || "";
      if (exam.type === "carga_viral" || exam.type === "cd4") {
        form.value.value = exam.values[0]?.value || "";
      } else {
        form.pairs.value = exam.values.map((v) => `${v.key}: ${v.value}`).join("\n");
      }
      editingExamId = id;
      toast("Editando exame.");
      return;
    }
    if (e.target.dataset.removeExam) {
      showModal({
        title: "Excluir exame",
        body: "Tem certeza que deseja excluir este exame?",
        onConfirm: async () => {
          const data = await loadUserData();
          data.exams = data.exams.filter((ex) => ex.id !== id);
          addAuditLog(data, "exam_deleted");
          await saveUserData(data);
          await refreshExams();
        },
      });
      return;
    }
    const data = await loadUserData();
    const exam = data.exams.find((ex) => ex.id === id);
    if (!exam?.file) return;
    const buffer = base64ToArrayBuffer(exam.file.data);
    downloadFile(exam.file.name, buffer, exam.file.type);
  });

  const calendarFilter = $("#calendar-filter");
  if (calendarFilter) {
    calendarFilter.addEventListener("change", async (e) => {
      const value = e.target.value;
      calendarFilterDays = value === "all" ? "all" : Number(value);
      await refreshCalendarPage();
    });
  }

  const calendarPage = $("#calendar-page");
  if (calendarPage) {
    calendarPage.addEventListener("click", async (e) => {
      const cell = e.target.closest(".calendar-day");
      if (!cell || !cell.dataset.date) return;
      selectedCalendarDate = cell.dataset.date;
      await refreshCalendarPage();
    });
  }

  const medLogFilter = $("#med-log-filter");
  if (medLogFilter) {
    medLogFilter.addEventListener("change", refreshMedications);
  }

  $("#settings-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const store = getStore();
    const user = store.users[session.userId];
    if (!user) return;
    user.timezone = e.target.timezone.value.trim();
    user.settings = {
      locale: e.target.locale.value,
      emailNotifications: e.target.emailNotifications.value,
    };
    store.users[session.userId] = user;
    saveStore(store);
    toast("Preferências salvas.");
  });

  $("#twofa-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    await setup2FA(e.target);
  });

  $("#password-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const store = getStore();
    const user = store.users[session.userId];
    if (!user) return;
    const currentHash = await hashPassword(e.target.current.value, user.authSalt);
    if (currentHash !== user.authHash) {
      toast("Senha atual incorreta.");
      return;
    }
    user.authSalt = randomSalt();
    user.encSalt = randomSalt();
    user.authHash = await hashPassword(e.target.next.value, user.authSalt);
    store.users[session.userId] = user;
    saveStore(store);
    toast("Senha atualizada.");
  });

  $("#export-json").addEventListener("click", exportDataJson);
  $("#export-csv").addEventListener("click", exportDataCsv);

  $("#delete-account").addEventListener("click", () => {
    showModal({
      title: "Excluir conta",
      body: "Essa ação remove todos os dados locais. Deseja continuar?",
      onConfirm: () => {
        const store = getStore();
        delete store.users[session.userId];
        saveStore(store);
        logoutUser();
      },
    });
  });
}

function toggleTheme() {
  const store = getStore();
  const isDark = document.body.classList.toggle("dark");
  store.settings.theme = isDark ? "dark" : "light";
  saveStore(store);
}

function initTheme() {
  const store = getStore();
  if (store.settings.theme === "dark") {
    document.body.classList.add("dark");
  }
}

function init() {
  initTheme();
  setupExamFields("carga_viral");
  renderEducation();
  attachHandlers();
  handleRouter();
  setInterval(setupNotifications, 60000);
}

init();
