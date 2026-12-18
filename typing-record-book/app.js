"use strict";

const UI_KEY = "typingRecordBook.sheets.ui.v1";
const DATA_CACHE_PREFIX = "typingRecordBook.data.v2";
const CONFIG = window.TYPING_RECORD_CONFIG || {};
const API_URL = String(CONFIG.APPS_SCRIPT_URL || "").trim();
const DEFAULT_YEAR = String(CONFIG.DEFAULT_YEAR || new Date().getFullYear());
const REQUEST_TIMEOUT_MS = Number(CONFIG.REQUEST_TIMEOUT_MS || 12000);
const URL_PARAMS = new URLSearchParams(window.location.search);
const FIXED_SCHOOL = String(URL_PARAMS.get("school") || CONFIG.FIXED_SCHOOL || "").trim();
const FIXED_YEAR = String(URL_PARAMS.get("year") || CONFIG.FIXED_YEAR || DEFAULT_YEAR).trim();

const POSITION_STAGES = [
  "기본자리",
  "왼손윗자리",
  "왼손아랫자리",
  "가운데자리",
  "오른손윗자리",
  "오른손아래자리",
  "전체자리",
  "숫자자리",
];

const PRACTICE_GROUPS = [
  ...Array.from({ length: 3 }, (_, index) => ({
    title: `자리연습 ${index + 1}회차`,
    subtitle: "기본자리부터 숫자자리까지",
    layout: "position",
    entries: POSITION_STAGES.map((stage) => makeEntry(stage, index + 1)),
  })),
  {
    title: "낱말연습",
    subtitle: "10회차",
    layout: "word",
    entries: Array.from({ length: 10 }, (_, index) => makeEntry("낱말연습", index + 1)),
  },
  {
    title: "단문연습",
    subtitle: "10회차",
    layout: "word",
    entries: Array.from({ length: 10 }, (_, index) => makeEntry("단문연습", index + 1)),
  },
  {
    title: "장문연습",
    layout: "word",
    subtitle: "10회차",
    entries: Array.from({ length: 10 }, (_, index) => makeEntry("장문연습", index + 1)),
  },
  {
    title: "문학작품 따라쓰기",
    layout: "word",
    subtitle: "10회차 · 다 치면 자동 기록",
    entries: Array.from({ length: 10 }, (_, index) => makeEntry("문학작품 따라쓰기", index + 1)),
  },
];

const ALL_ENTRIES = PRACTICE_GROUPS.flatMap((group) => group.entries);
const TOTAL_ENTRIES = ALL_ENTRIES.length;

const elements = {
  syncBadge: document.querySelector("#syncBadge"),
  syncText: document.querySelector("#syncText"),
  setupPanel: document.querySelector("#setupPanel"),
  selectStep: document.querySelector("#selectStep"),
  recordStep: document.querySelector("#recordStep"),
  fixedSchoolNotice: document.querySelector("#fixedSchoolNotice"),
  fixedSchoolName: document.querySelector("#fixedSchoolName"),
  yearField: document.querySelector("#yearField"),
  schoolField: document.querySelector("#schoolField"),
  yearSelect: document.querySelector("#yearSelect"),
  schoolSelect: document.querySelector("#schoolSelect"),
  gradeSelect: document.querySelector("#gradeSelect"),
  studentSelect: document.querySelector("#studentSelect"),
  refreshBtn: document.querySelector("#refreshBtn"),
  startRecordsBtn: document.querySelector("#startRecordsBtn"),
  backToSelectBtn: document.querySelector("#backToSelectBtn"),
  studentStatus: document.querySelector("#studentStatus"),
  progressText: document.querySelector("#progressText"),
  progressBar: document.querySelector("#progressBar"),
  recordStatus: document.querySelector("#recordStatus"),
  entryGrid: document.querySelector("#entryGrid"),
  toast: document.querySelector("#toast"),
};

let uiState = loadUiState();
let schoolRows = [];
let gradeRows = [];
let students = [];
let records = {};
let recordsVersion = 0;
let selectedStudent = null;
let currentStep = "select";
let saveTimers = new Map();
let toastTimer = 0;
let optionsRequestId = 0;
let recordsRequestId = 0;

initialise();

function initialise() {
  bindEvents();
  setLiteratureLink();
  applyFixedSchoolUi();
  renderEmptyGrid();

  if (!API_URL) {
    setSyncState("error", "연동 주소가 비어 있습니다");
    elements.setupPanel.hidden = false;
    setSelectorsDisabled(true);
    return;
  }

  loadBootstrap();
}

function setLiteratureLink() {
  const link = document.querySelector("#literatureLink");
  if (!link) return;
  const url = new URL("./literature.html", window.location.href);
  if (FIXED_SCHOOL) {
    url.searchParams.set("year", FIXED_YEAR);
    url.searchParams.set("school", FIXED_SCHOOL);
    // 따라쓰기 링크로 한 번 들어온 학생은 코드가 기억돼 있어 바로 이어집니다.
    try {
      const literature = JSON.parse(localStorage.getItem("typingRecordBook.literature.v1") || "{}");
      const code = literature?.codes?.[`${FIXED_YEAR}|${FIXED_SCHOOL}`];
      if (code) url.searchParams.set("code", code);
    } catch (error) {
      // 코드가 없으면 따라쓰기 화면에서 안내합니다.
    }
  }
  link.href = url.toString();
}

function makeEntry(stage, attempt) {
  return {
    id: `${slug(stage)}-${attempt}`,
    stage,
    attempt,
  };
}

function slug(value) {
  const map = {
    기본자리: "base",
    왼손윗자리: "left-top",
    왼손아랫자리: "left-bottom",
    가운데자리: "center",
    오른손윗자리: "right-top",
    오른손아래자리: "right-bottom",
    숫자자리: "number",
    전체자리: "all",
    낱말연습: "word",
    단문연습: "short",
    장문연습: "long",
    "문학작품 따라쓰기": "literature",
  };
  return map[value] || value;
}

function bindEvents() {
  elements.refreshBtn.addEventListener("click", () => loadBootstrap(true));

  elements.yearSelect.addEventListener("change", async () => {
    saveSelectionFromControls(false);
    renderSchoolSelect();
    await loadGrades();
  });

  elements.schoolSelect.addEventListener("change", async () => {
    saveSelectionFromControls(false);
    await loadGrades();
  });

  elements.gradeSelect.addEventListener("change", async () => {
    saveSelectionFromControls(false);
    await loadStudents();
  });

  elements.studentSelect.addEventListener("change", () => {
    saveSelectionFromControls(true);
    prepareSelection();
  });

  elements.startRecordsBtn.addEventListener("click", startRecordStep);
  elements.backToSelectBtn.addEventListener("click", showSelectStep);
  elements.entryGrid.addEventListener("focusin", handleDurationFocusIn);
  elements.entryGrid.addEventListener("click", handleDurationClick);
  elements.entryGrid.addEventListener("keydown", handleDurationKeydown);
  elements.entryGrid.addEventListener("paste", handleDurationPaste);
  elements.entryGrid.addEventListener("input", handleEntryInput);
  elements.entryGrid.addEventListener("change", handleEntryChange);
  elements.entryGrid.addEventListener("click", handleEntryClick);
}

async function loadBootstrap() {
  const requestId = ++optionsRequestId;
  setSyncState("loading", "학교 정보를 불러오는 중입니다");
  setSelectorsDisabled(true);

  try {
    if (FIXED_SCHOOL) {
      schoolRows = [{ year: FIXED_YEAR, school: FIXED_SCHOOL }];
      renderYearAndSchoolSelectors();
    } else {
      const cached = readDataCache("schools");
      if (cached?.schools?.length) {
        schoolRows = cached.schools;
        renderYearAndSchoolSelectors();
        setSelectorsDisabled(false);
        setSyncState("loading", "저장된 학교 정보를 표시하고 최신 정보를 확인하는 중입니다");
      }
      const response = await api("schools");
      if (requestId !== optionsRequestId) return;
      schoolRows = response.data?.schools || [];
      writeDataCache("schools", response.data || { schools: schoolRows });
      renderYearAndSchoolSelectors();
    }
    elements.setupPanel.hidden = true;
    await loadGrades(requestId);
  } catch (error) {
    if (schoolRows.length) {
      renderYearAndSchoolSelectors();
      await loadGrades(requestId, true);
      setSyncState("ready", "저장된 정보를 표시하고 있습니다");
    } else {
      setSyncState("error", "Google Sheets 연결을 확인해주세요");
      showToast(error.message || "학교 정보를 불러오지 못했습니다.");
    }
    setSelectorsDisabled(false);
  }
}

function normalizeStudents(rows) {
  return rows
    .map((row) => ({
      year: String(row.year || DEFAULT_YEAR).trim(),
      school: String(row.school || "").trim(),
      grade: String(row.grade || "").trim(),
      studentId: String(row.studentId || "").trim(),
      number: String(row.number || "").trim(),
      name: String(row.name || "").trim(),
    }))
    .filter((row) => row.year && row.school && row.grade && row.studentId && row.name)
    .sort(sortStudents);
}

function renderYearAndSchoolSelectors() {
  const years = unique(schoolRows.map((item) => String(item.year))).sort((a, b) => Number(b) - Number(a));
  const selectedYear = FIXED_SCHOOL ? pickValue(FIXED_YEAR, years, FIXED_YEAR) : pickValue(uiState.year, years, DEFAULT_YEAR);
  fillSelect(elements.yearSelect, years.length ? years : [DEFAULT_YEAR], selectedYear, "연도 없음");

  renderSchoolSelect();
}

function renderSchoolSelect() {
  const year = elements.yearSelect.value;
  const schools = unique(schoolRows.filter((item) => String(item.year) === year).map((item) => String(item.school)));
  const selectedSchool = FIXED_SCHOOL ? pickValue(FIXED_SCHOOL, schools, FIXED_SCHOOL) : pickExactValue(uiState.school, schools);
  fillSelect(elements.schoolSelect, schools.length ? schools : [FIXED_SCHOOL].filter(Boolean), selectedSchool, "학교 선택", (value) => value, {
    placeholder: !FIXED_SCHOOL,
  });
}

function renderGradeSelect() {
  const grades = gradeRows.map((item) => String(item.grade));
  const selectedGrade = pickExactValue(uiState.grade, grades);
  fillSelect(elements.gradeSelect, grades, selectedGrade, "학년 선택", (value) => `${value}학년`, {
    placeholder: true,
  });
}

function renderStudentSelect() {
  const visibleStudents = students;
  const selectedStudentId = pickExactValue(
    uiState.studentId,
    visibleStudents.map((student) => student.studentId),
  );
  fillSelect(
    elements.studentSelect,
    visibleStudents.map((student) => student.studentId),
    selectedStudentId,
    "이름 선택",
    (studentId) => {
      const student = visibleStudents.find((item) => item.studentId === studentId);
      return student?.number ? `${student.number}번 ${student.name}` : student?.name || studentId;
    },
    { placeholder: true },
  );

}

async function loadGrades(parentRequestId = optionsRequestId, cacheOnly = false) {
  const year = elements.yearSelect.value;
  const school = FIXED_SCHOOL || elements.schoolSelect.value;
  students = [];
  gradeRows = [];
  renderGradeSelect();
  renderStudentSelect();
  prepareSelection();
  if (!year || !school) {
    setSelectorsDisabled(false);
    setSyncState("ready", "학교를 선택해주세요");
    return;
  }

  const cacheKey = `grades:${year}:${school}`;
  const cached = readDataCache(cacheKey);
  if (cached?.grades) {
    gradeRows = cached.grades;
    renderGradeSelect();
    setSelectorsDisabled(false);
    if (elements.gradeSelect.value) {
      await loadStudents(parentRequestId, true);
      setSyncState("loading", "저장된 정보를 표시하고 최신 정보를 확인하는 중입니다");
    }
  }
  if (!cacheOnly) {
    const response = await api("grades", { year, school });
    if (parentRequestId !== optionsRequestId || year !== elements.yearSelect.value || school !== (FIXED_SCHOOL || elements.schoolSelect.value)) return;
    gradeRows = response.data?.grades || [];
    writeDataCache(cacheKey, response.data || { grades: gradeRows });
    renderGradeSelect();
  }
  setSelectorsDisabled(false);
  if (elements.gradeSelect.value) await loadStudents(parentRequestId, cacheOnly);
  else setSyncState("ready", "학년을 선택해주세요");
}

async function loadStudents(parentRequestId = optionsRequestId, cacheOnly = false) {
  const year = elements.yearSelect.value;
  const school = FIXED_SCHOOL || elements.schoolSelect.value;
  const grade = elements.gradeSelect.value;
  students = [];
  renderStudentSelect();
  prepareSelection();
  if (!year || !school || !grade) {
    setSyncState("ready", "학년을 선택해주세요");
    return;
  }

  const cacheKey = `students:${year}:${school}:${grade}`;
  const cached = readDataCache(cacheKey);
  if (cached?.students) {
    students = normalizeStudents(cached.students.map((student) => ({ ...student, year, school, grade })));
    renderStudentSelect();
    prepareSelection();
    setSyncState("loading", "저장된 학생 명단을 표시하고 최신 정보를 확인하는 중입니다");
  }
  if (!cacheOnly) {
    const response = await api("students", { year, school, grade });
    if (parentRequestId !== optionsRequestId || year !== elements.yearSelect.value || school !== (FIXED_SCHOOL || elements.schoolSelect.value) || grade !== elements.gradeSelect.value) return;
    const scoped = response.data?.students || [];
    writeDataCache(cacheKey, { students: scoped });
    students = normalizeStudents(scoped.map((student) => ({ ...student, year, school, grade })));
    renderStudentSelect();
  }
  prepareSelection();
  setSyncState("ready", cacheOnly ? "저장된 정보를 표시하고 있습니다" : "Google Sheets와 동기화되었습니다");
}

function prepareSelection() {
  selectedStudent = getSelectedStudent();
  records = {};
  updateStudentStatus();
  renderEmptyGrid();
  updateProgress();
  showSelectStep();
}

function applyFixedSchoolUi() {
  if (!FIXED_SCHOOL) {
    elements.fixedSchoolNotice.hidden = true;
    elements.yearField.hidden = false;
    elements.schoolField.hidden = false;
    return;
  }

  elements.fixedSchoolName.textContent = `${FIXED_SCHOOL} · ${FIXED_YEAR}년`;
  document.body.classList.add("fixed-school-link");
  elements.fixedSchoolNotice.hidden = false;
  elements.yearField.hidden = true;
  elements.schoolField.hidden = true;
}

function fillSelect(select, values, selectedValue, emptyLabel, labeler = (value) => value, options = {}) {
  select.innerHTML = "";

  if (options.placeholder || !values.length) {
    select.append(new Option(emptyLabel, ""));
  }

  for (const value of values) {
    select.append(new Option(labeler(value), value));
  }

  select.value = values.includes(selectedValue) ? selectedValue : "";
}

function pickValue(value, candidates, fallback) {
  if (value && candidates.includes(value)) {
    return value;
  }
  if (fallback && candidates.includes(fallback)) {
    return fallback;
  }
  return candidates[0] || fallback || "";
}

function pickExactValue(value, candidates) {
  return value && candidates.includes(value) ? value : "";
}

function saveSelectionFromControls(includeStudent) {
  uiState = {
    year: elements.yearSelect.value,
    school: FIXED_SCHOOL ? "" : elements.schoolSelect.value,
    grade: elements.gradeSelect.value,
    studentId: includeStudent ? elements.studentSelect.value : "",
  };
  try {
    localStorage.setItem(UI_KEY, JSON.stringify(uiState));
  } catch (error) {
    // Selection still works when browser storage is unavailable.
  }
}

async function loadSelectedStudentRecords() {
  selectedStudent = getSelectedStudent();
  records = {};
  recordsVersion = 0;
  renderEntries();

  if (!selectedStudent) {
    setSyncState(API_URL ? "ready" : "error", API_URL ? "학생을 선택해주세요" : "연동 주소가 비어 있습니다");
    return;
  }

  const requestId = ++recordsRequestId;
  const cacheKey = recordDataCacheKey(selectedStudent);
  const cached = readDataCache(cacheKey);
  if (cached?.records) {
    records = cached.records;
    recordsVersion = Number(cached.version || 0);
    renderEntries();
    setSyncState("loading", "저장된 기록을 표시하고 최신 기록을 확인하는 중입니다");
  } else {
    setSyncState("loading", "기록을 불러오는 중입니다");
  }
  try {
    const response = await api("studentRecords", {
      year: selectedStudent.year,
      school: selectedStudent.school,
      grade: selectedStudent.grade,
      studentId: selectedStudent.studentId,
    });
    if (requestId !== recordsRequestId || cacheKey !== recordDataCacheKey(getSelectedStudent())) return;
    const incomingVersion = Number(response.data?.version || 0);
    if (incomingVersion >= recordsVersion) {
      records = response.data?.records || {};
      recordsVersion = incomingVersion;
      writeDataCache(cacheKey, { records, version: recordsVersion, updatedAt: response.data?.updatedAt || "" });
    }
    renderEntries();
    setSyncState("ready", "기록이 동기화되었습니다");
  } catch (error) {
    if (cached?.records) {
      setSyncState("ready", "저장된 기록을 표시하고 있습니다");
    } else {
      setSyncState("error", "기록을 불러오지 못했습니다");
      showToast(error.message || "기록을 불러오지 못했습니다.");
    }
  }
}

async function startRecordStep() {
  selectedStudent = getSelectedStudent();
  if (!selectedStudent) {
    showToast("학교, 학년, 이름을 선택해주세요.");
    return;
  }

  currentStep = "record";
  elements.selectStep.hidden = true;
  elements.recordStep.hidden = false;
  await loadSelectedStudentRecords();
}

function showSelectStep() {
  currentStep = "select";
  elements.selectStep.hidden = false;
  elements.recordStep.hidden = true;
}

function getSelectedStudent() {
  const year = elements.yearSelect.value;
  const school = FIXED_SCHOOL || elements.schoolSelect.value;
  const grade = elements.gradeSelect.value;
  const studentId = elements.studentSelect.value;
  return (
    students.find(
      (student) =>
        student.year === year &&
        student.school === school &&
        student.grade === grade &&
        student.studentId === studentId,
    ) || null
  );
}

function renderEntries() {
  elements.entryGrid.innerHTML = "";
  updateStudentStatus();

  if (!selectedStudent) {
    renderEmptyGrid();
    updateProgress();
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const group of PRACTICE_GROUPS) {
    const section = document.createElement("section");
    section.className = ["stage-section", group.layout ? `${group.layout}-section` : ""].filter(Boolean).join(" ");

    const title = document.createElement("div");
    title.className = "stage-title";
    const heading = document.createElement("h3");
    heading.textContent = group.title;
    const subtitle = document.createElement("span");
    subtitle.textContent = group.subtitle;
    title.append(heading, subtitle);
    section.append(title);

    const entries = document.createElement("div");
    entries.className = "stage-entries";
    for (const entry of group.entries) {
      entries.append(createEntryRow(entry, records[entry.id] || {}));
    }
    section.append(entries);

    fragment.append(section);
  }

  elements.entryGrid.append(fragment);
  updateProgress();
}

function renderEmptyGrid() {
  elements.entryGrid.innerHTML = `<div class="empty-state">학교, 학년, 이름을 선택하면 기록표가 나타납니다.</div>`;
}

function createEntryRow(entry, record) {
  const row = document.createElement("div");
  row.className = "entry-row";
  row.dataset.entryId = entry.id;

  const nameCell = document.createElement("div");
  nameCell.className = "entry-name";
  const badge = document.createElement("span");
  badge.className = "attempt-badge";
  badge.textContent = `${entry.attempt}회차`;
  const stageName = document.createElement("span");
  stageName.className = "stage-name";
  stageName.textContent = entry.stage;
  nameCell.append(badge, stageName);
  if (record.work) {
    const meta = document.createElement("span");
    meta.className = "entry-meta";
    meta.textContent = record.cpm ? `${record.work} · ${record.cpm}타` : record.work;
    nameCell.append(meta);
  }

  const accuracyValue = fieldValue(record.accuracy);
  const durationValue = accuracyValue ? normalizeDuration(record.duration) : "";
  const datetimeValue = hasRecordMetrics({ accuracy: accuracyValue, duration: durationValue }) ? toDateFieldValue(record.datetime) : "";
  const datetimeLabel = makeLabeledInput("날짜", "date", "datetime", datetimeValue);
  const accuracyLabel = makeLabeledInput("정확도 %", "number", "accuracy", accuracyValue);
  const durationLabel = makeLabeledInput("소요시간", "text", "duration", durationValue);

  accuracyLabel.querySelector("input").setAttribute("min", "0");
  accuracyLabel.querySelector("input").setAttribute("max", "100");
  accuracyLabel.querySelector("input").setAttribute("step", "0.01");
  accuracyLabel.querySelector("input").placeholder = "99.01";
  durationLabel.querySelector("input").placeholder = "";
  durationLabel.querySelector("input").inputMode = "numeric";
  durationLabel.querySelector("input").setAttribute("autocomplete", "off");
  durationLabel.querySelector("input").setAttribute("maxlength", "5");

  row.append(nameCell, accuracyLabel, durationLabel, datetimeLabel);
  updateRowState(row, record);
  return row;
}

function makeLabeledInput(labelText, type, field, value) {
  const label = document.createElement("label");
  const span = document.createElement("span");
  const input = document.createElement("input");
  span.textContent = labelText;
  input.type = type;
  input.dataset.field = field;
  input.value = value;
  input.disabled = !selectedStudent;
  label.append(span, input);
  return label;
}

function fieldValue(value) {
  return value === undefined || value === null ? "" : String(value);
}

function hasRecordMetrics(record) {
  return Boolean(fieldValue(record?.accuracy).trim() || fieldValue(record?.duration).trim());
}

function handleEntryInput(event) {
  const input = event.target.closest("[data-field]");
  if (!input || !selectedStudent) {
    return;
  }

  const row = input.closest("[data-entry-id]");
  const record = updateRecordFromRow(row);
  validateInput(input);
  updateRowState(row, record);
  updateProgress();
}

function handleEntryChange(event) {
  const input = event.target.closest("[data-field]");
  if (!input || !selectedStudent) {
    return;
  }

  if (input.dataset.field === "duration" && input.value) {
    const normalized = normalizeDuration(input.value);
    if (normalized) {
      input.value = normalized;
    }
  }

  if (input.dataset.field === "accuracy" && input.value) {
    const normalized = normalizeAccuracy(input.value);
    if (normalized !== "") {
      input.value = normalized;
    }
  }

  const row = input.closest("[data-entry-id]");
  const record = updateRecordFromRow(row);
  updateRowState(row, record);
  updateProgress();
  scheduleSave(row.dataset.entryId);
}

function handleEntryClick(event) {
  const button = event.target.closest("button[data-action]");
  if (!button || !selectedStudent) {
    return;
  }

  const row = button.closest("[data-entry-id]");
  const entryId = row.dataset.entryId;

  if (button.dataset.action === "clear-entry") {
    clearRecord(entryId, row);
  }
}

function handleDurationFocusIn(event) {
  const input = getDurationInput(event.target);
  if (!input) {
    return;
  }

  if (!input.value) {
    input.dataset.durationMode = "sequence";
    input.dataset.durationDigits = "";
  }
  input.dataset.durationPart = input.dataset.durationPart || "minute";
  input.dataset.secondBuffer = "";
  window.setTimeout(() => selectDurationPart(input, input.dataset.durationPart), 0);
}

function handleDurationClick(event) {
  const input = getDurationInput(event.target);
  if (!input) {
    return;
  }

  window.setTimeout(() => {
    const part = (input.selectionStart || 0) <= 2 ? "minute" : "second";
    selectDurationPart(input, part);
  }, 0);
}

function handleDurationKeydown(event) {
  const input = getDurationInput(event.target);
  if (!input) {
    return;
  }

  if (event.ctrlKey || event.metaKey || event.altKey) {
    return;
  }

  if (/^\d$/.test(event.key)) {
    event.preventDefault();
    applyDurationDigit(input, event.key);
    return;
  }

  if (event.key === "Backspace" || event.key === "Delete") {
    event.preventDefault();
    clearDurationPart(input);
    return;
  }

  if (event.key === "ArrowLeft") {
    event.preventDefault();
    selectDurationPart(input, "minute");
    return;
  }

  if (event.key === "ArrowRight") {
    event.preventDefault();
    selectDurationPart(input, "second");
    return;
  }

  if (event.key === "Tab" || event.key === "Enter" || event.key === "Escape") {
    return;
  }

  if (event.key.length === 1) {
    event.preventDefault();
  }
}

function handleDurationPaste(event) {
  const input = getDurationInput(event.target);
  if (!input) {
    return;
  }

  event.preventDefault();
  const digits = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, 4);
  if (!digits) {
    return;
  }

  input.dataset.durationMode = "sequence";
  input.dataset.durationDigits = digits;
  input.value = formatDurationDigits(digits);
  input.dataset.durationPart = "second";
  input.dataset.secondBuffer = "";
  commitDurationInput(input);
  selectDurationPart(input, "second");
}

function getDurationInput(target) {
  const input = target.closest?.('[data-field="duration"]');
  return input || null;
}

function applyDurationDigit(input, digit) {
  if (input.dataset.durationMode === "sequence" || !input.value) {
    applyDurationSequenceDigit(input, digit);
    return;
  }

  const parts = readDurationParts(input);
  const part = input.dataset.durationPart || "minute";

  if (part === "minute") {
    parts.minutes = `0${digit}`;
    input.dataset.secondBuffer = "";
    writeDurationParts(input, parts);
    commitDurationInput(input);
    selectDurationPart(input, "second");
    return;
  }

  const buffer = input.dataset.secondBuffer || "";
  if (!buffer) {
    parts.seconds = `0${digit}`;
    input.dataset.secondBuffer = digit;
  } else {
    const candidate = `${buffer}${digit}`;
    if (Number(candidate) < 60) {
      parts.seconds = candidate;
      input.dataset.secondBuffer = "";
    } else {
      parts.seconds = `0${digit}`;
      input.dataset.secondBuffer = digit;
    }
  }

  writeDurationParts(input, parts);
  commitDurationInput(input);
  selectDurationPart(input, "second");
}

function applyDurationSequenceDigit(input, digit) {
  const digits = `${input.dataset.durationDigits || ""}${digit}`.slice(0, 4);
  input.dataset.durationMode = "sequence";
  input.dataset.durationDigits = digits;
  input.value = formatDurationDigits(digits);
  input.dataset.durationPart = digits.length <= 1 ? "minute" : "second";
  input.dataset.secondBuffer = "";
  commitDurationInput(input);
  selectDurationPart(input, input.dataset.durationPart);
}

function clearDurationPart(input) {
  if (input.dataset.durationMode === "sequence") {
    const digits = (input.dataset.durationDigits || "").slice(0, -1);
    input.dataset.durationDigits = digits;
    input.dataset.secondBuffer = "";
    if (!digits) {
      input.value = "";
      input.dataset.durationPart = "minute";
      commitDurationInput(input);
      return;
    }
    input.value = formatDurationDigits(digits);
    input.dataset.durationPart = digits.length <= 1 ? "minute" : "second";
    commitDurationInput(input);
    selectDurationPart(input, input.dataset.durationPart);
    return;
  }

  const parts = readDurationParts(input);
  const part = input.dataset.durationPart || "minute";

  if (part === "second" && parts.seconds !== "00") {
    parts.seconds = "00";
    input.dataset.secondBuffer = "";
    writeDurationParts(input, parts);
    commitDurationInput(input);
    selectDurationPart(input, "second");
    return;
  }

  if (part === "second") {
    input.dataset.secondBuffer = "";
    selectDurationPart(input, "minute");
    return;
  }

  input.value = "";
  input.dataset.secondBuffer = "";
  commitDurationInput(input);
}

function readDurationParts(input) {
  const normalized = normalizeDuration(input.value);
  if (!normalized) {
    return { minutes: "00", seconds: "00" };
  }

  const [minutes, seconds] = normalized.split(":");
  return {
    minutes: minutes.padStart(2, "0").slice(-2),
    seconds: seconds.padStart(2, "0").slice(-2),
  };
}

function writeDurationParts(input, parts) {
  input.value = `${parts.minutes}:${parts.seconds}`;
}

function selectDurationPart(input, part) {
  input.dataset.durationPart = part;
  const start = part === "minute" ? 0 : 3;
  const end = part === "minute" ? 2 : 5;
  input.setSelectionRange(start, end);
}

function commitDurationInput(input) {
  input.dispatchEvent(new Event("input", { bubbles: true }));
  const row = input.closest("[data-entry-id]");
  if (row) {
    scheduleSave(row.dataset.entryId);
  }
}

function formatDurationDigits(digits) {
  if (digits.length <= 1) {
    return `0${digits || "0"}:00`;
  }

  if (digits.length === 2) {
    return `0${digits.slice(0, 1)}:0${digits.slice(1)}`;
  }

  if (digits.length === 3) {
    const secondsCandidate = Number(digits.slice(1));
    if (secondsCandidate < 60) {
      return `0${digits.slice(0, 1)}:${digits.slice(1)}`;
    }
    return `${digits.slice(0, 2)}:0${digits.slice(2)}`;
  }

  const minutes = digits.slice(0, -2).slice(-2);
  const seconds = Math.min(Number(digits.slice(-2)), 59);
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function updateRecordFromRow(row) {
  const entryId = row.dataset.entryId;
  const record = {
    datetime: row.querySelector('[data-field="datetime"]').value.trim(),
    accuracy: row.querySelector('[data-field="accuracy"]').value.trim(),
    duration: row.querySelector('[data-field="duration"]').value.trim(),
  };
  const previous = records[entryId] || {};
  if (record.accuracy && previous.work) record.work = previous.work;
  if (record.accuracy && previous.cpm) record.cpm = previous.cpm;
  syncRecordDate(row, record);
  records[entryId] = record;
  return record;
}

function syncRecordDate(row, record) {
  const datetimeInput = row.querySelector('[data-field="datetime"]');
  if (!hasRecordMetrics(record)) {
    record.datetime = "";
    if (datetimeInput) {
      datetimeInput.value = "";
    }
    return;
  }

  if (!record.datetime) {
    record.datetime = toDateInputValue(new Date());
    if (datetimeInput) {
      datetimeInput.value = record.datetime;
    }
  }
}

function scheduleSave(entryId, delay = 650) {
  window.clearTimeout(saveTimers.get(entryId));
  saveTimers.set(
    entryId,
    window.setTimeout(() => {
      saveRecord(entryId);
    }, delay),
  );
}

async function saveRecord(entryId) {
  if (!selectedStudent || !entryId) {
    return;
  }

  const entry = ALL_ENTRIES.find((item) => item.id === entryId);
  const record = records[entryId] || {};
  const row = elements.entryGrid.querySelector(`[data-entry-id="${entryId}"]`);
  if (row && !validateRow(row)) {
    showToast("정확도와 소요시간 형식을 확인해주세요.");
    return;
  }

  if (!hasRecordMetrics(record)) {
    record.datetime = "";
  } else if (!record.datetime) {
    record.datetime = toDateInputValue(new Date());
    const datetimeInput = row?.querySelector('[data-field="datetime"]');
    if (datetimeInput) {
      datetimeInput.value = record.datetime;
    }
    updateProgress();
  }

  row?.classList.add("saving");
  setSyncState("loading", "기록 저장 중입니다");

  try {
    const response = await api("saveRecord", {
      payload: {
        ...selectedStudent,
        entryId,
        stage: entry.stage,
        attempt: entry.attempt,
        datetime: record.datetime || "",
        accuracy: normalizeAccuracy(record.accuracy),
        duration: normalizeDuration(record.duration) || record.duration || "",
      },
    });
    const responseVersion = Number(response.data?.record?.version || recordsVersion + 1);
    const serverRecords = response.data?.record?.records;
    if (responseVersion >= recordsVersion) {
      recordsVersion = responseVersion;
      if (serverRecords) records = serverRecords;
    }
    writeCurrentRecordsCache();
    row?.classList.remove("save-error");
    row?.classList.add("saved");
    updateRowState(row, records[entryId]);
    updateProgress();
    setSyncState("ready", "저장되었습니다");
  } catch (error) {
    row?.classList.add("save-error");
    setSyncState("error", "저장에 실패했습니다");
    showToast(error.message || "기록을 저장하지 못했습니다.");
  } finally {
    row?.classList.remove("saving");
    window.setTimeout(() => row?.classList.remove("saved"), 900);
  }
}

async function clearRecord(entryId, row) {
  const confirmed = window.confirm("이 회차 기록을 비울까요?");
  if (!confirmed) {
    return;
  }

  const previousRecord = records[entryId] ? { ...records[entryId] } : null;
  delete records[entryId];
  for (const input of row.querySelectorAll("[data-field]")) {
    input.value = "";
    input.classList.remove("invalid");
  }
  updateRowState(row, {});
  updateProgress();

  setSyncState("loading", "기록을 비우는 중입니다");
  try {
    const response = await api("clearRecord", {
      year: selectedStudent.year,
      school: selectedStudent.school,
      grade: selectedStudent.grade,
      studentId: selectedStudent.studentId,
      entryId,
    });
    const responseVersion = Number(response.data?.version || recordsVersion + 1);
    if (responseVersion >= recordsVersion) {
      recordsVersion = responseVersion;
      if (response.data?.records) records = response.data.records;
    }
    writeCurrentRecordsCache();
    setSyncState("ready", "기록을 비웠습니다");
  } catch (error) {
    if (previousRecord) records[entryId] = previousRecord;
    renderEntries();
    row.classList.add("save-error");
    setSyncState("error", "기록을 비우지 못했습니다");
    showToast(error.message || "기록을 비우지 못했습니다.");
  }
}

function validateRow(row) {
  return [...row.querySelectorAll("[data-field]")].every(validateInput);
}

function validateInput(input) {
  const field = input.dataset.field;
  let valid = true;

  if (field === "accuracy" && input.value) {
    const number = Number(input.value);
    valid = Number.isFinite(number) && number >= 0 && number <= 100;
  }

  if (field === "duration" && input.value) {
    valid = Boolean(normalizeDuration(input.value));
  }

  input.classList.toggle("invalid", !valid);
  return valid;
}

function updateRowState(row, record) {
  if (!row) {
    return;
  }

  const complete = isRecordComplete(record);
  const invalid = [...row.querySelectorAll("[data-field]")].some((input) => !validateInput(input));
  row.classList.toggle("complete", complete);
  row.classList.toggle("invalid-row", invalid);
}

function isRecordComplete(record) {
  if (!record) {
    return false;
  }

  const accuracyText = fieldValue(record.accuracy).trim();
  const accuracy = Number(accuracyText);
  return Boolean(
    record.datetime &&
      record.duration &&
      normalizeDuration(record.duration) &&
      accuracyText &&
      Number.isFinite(accuracy) &&
      accuracy >= 0 &&
      accuracy <= 100,
  );
}

function updateProgress() {
  const completed = ALL_ENTRIES.filter((entry) => isRecordComplete(records[entry.id])).length;
  const percent = TOTAL_ENTRIES ? Math.round((completed / TOTAL_ENTRIES) * 100) : 0;
  elements.progressText.textContent = `${completed} / ${TOTAL_ENTRIES}`;
  elements.progressBar.style.width = `${percent}%`;
}

function updateStudentStatus() {
  if (!selectedStudent) {
    elements.studentStatus.textContent = "학생을 선택해주세요";
    elements.recordStatus.textContent = "학교, 학년, 이름을 선택하면 기록표가 나타납니다.";
    return;
  }

  const name = selectedStudent.number ? `${selectedStudent.number}번 ${selectedStudent.name}` : selectedStudent.name;
  elements.studentStatus.textContent = `${selectedStudent.year}년 ${selectedStudent.school} ${selectedStudent.grade}학년 · ${name}`;
  elements.recordStatus.textContent = name;
}

function setSelectorsDisabled(disabled) {
  for (const element of [
    elements.yearSelect,
    elements.schoolSelect,
    elements.gradeSelect,
    elements.studentSelect,
    elements.refreshBtn,
  ]) {
    element.disabled = disabled;
  }
}

function setSyncState(state, text) {
  elements.syncBadge.className = `sync-badge ${state}`;
  elements.syncBadge.textContent =
    {
      loading: "동기화 중",
      ready: "연결됨",
      error: "확인 필요",
    }[state] || "상태";
  elements.syncText.textContent = text;
}

function api(action, params = {}) {
  return new Promise((resolve, reject) => {
    if (!API_URL) {
      reject(new Error("Apps Script 주소가 설정되지 않았습니다."));
      return;
    }

    const callbackName = `__typingRecordBook_${Date.now()}_${Math.random().toString(16).slice(2)}`;
    const script = document.createElement("script");
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error("요청 시간이 초과되었습니다."));
    }, REQUEST_TIMEOUT_MS);

    function cleanup() {
      window.clearTimeout(timeout);
      delete window[callbackName];
      script.remove();
    }

    window[callbackName] = (response) => {
      cleanup();
      if (response?.ok) {
        resolve(response);
      } else {
        reject(new Error(response?.error || "요청을 처리하지 못했습니다."));
      }
    };

    const url = new URL(API_URL);
    url.searchParams.set("action", action);
    url.searchParams.set("callback", callbackName);

    for (const [key, value] of Object.entries(params)) {
      if (value === undefined || value === null) {
        continue;
      }
      url.searchParams.set(key, typeof value === "object" ? JSON.stringify(value) : String(value));
    }

    script.onerror = () => {
      cleanup();
      reject(new Error("Apps Script 응답을 읽지 못했습니다."));
    };
    script.src = url.toString();
    document.head.append(script);
  });
}

function normalizeAccuracy(value) {
  if (!String(value).trim()) {
    return "";
  }
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > 100) {
    return "";
  }
  return number.toFixed(2);
}

function normalizeDuration(value) {
  const seconds = durationToSeconds(value);
  return seconds === null ? "" : secondsToDuration(seconds);
}

function durationToSeconds(value) {
  const text = String(value || "").trim();
  if (!text) {
    return null;
  }

  if (/^0?\.\d+$/.test(text)) {
    return sheetTimeSerialToSeconds(Number(text));
  }

  const dateTimeMatch = text.match(/\b(\d{1,2}):(\d{2})(?::\d{2})?\b/);
  if (dateTimeMatch && /GMT|UTC|\d{4}|[A-Za-z]{3}/.test(text)) {
    const minutes = Number(dateTimeMatch[1]);
    const seconds = Number(dateTimeMatch[2]);
    if (Number.isInteger(minutes) && Number.isInteger(seconds) && minutes >= 0 && seconds >= 0 && seconds < 60) {
      return minutes * 60 + seconds;
    }
  }

  const parts = text.split(":").map((part) => part.trim());
  if (parts.length === 2) {
    const minutes = Number(parts[0]);
    const seconds = Number(parts[1]);
    if (Number.isInteger(minutes) && Number.isInteger(seconds) && minutes >= 0 && seconds >= 0 && seconds < 60) {
      return minutes * 60 + seconds;
    }
  }

  if (parts.length === 3) {
    const hours = Number(parts[0]);
    const minutes = Number(parts[1]);
    const seconds = Number(parts[2]);
    if (
      Number.isInteger(hours) &&
      Number.isInteger(minutes) &&
      Number.isInteger(seconds) &&
      hours >= 0 &&
      minutes >= 0 &&
      minutes < 60 &&
      seconds >= 0 &&
      seconds < 60
    ) {
      return hours * 3600 + minutes * 60 + seconds;
    }
  }

  return null;
}

function sheetTimeSerialToSeconds(value) {
  if (!Number.isFinite(value) || value < 0 || value >= 1) {
    return null;
  }

  const totalMinutes = Math.round(value * 24 * 60);
  const minutes = Math.floor(totalMinutes / 60);
  const seconds = totalMinutes % 60;
  return minutes * 60 + seconds;
}

function secondsToDuration(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function toDatetimeLocalValue(date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

function toDateInputValue(date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function toDateFieldValue(value) {
  const text = String(value || "").trim();
  if (!text) {
    return toDateInputValue(new Date());
  }
  const isoDate = text.match(/\d{4}-\d{2}-\d{2}/);
  if (isoDate) {
    return isoDate[0];
  }
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? toDateInputValue(new Date()) : toDateInputValue(parsed);
}

function sortStudents(a, b) {
  if (a.year !== b.year) {
    return Number(b.year) - Number(a.year);
  }
  if (a.school !== b.school) {
    return a.school.localeCompare(b.school, "ko-KR");
  }
  if (a.grade !== b.grade) {
    return Number(a.grade) - Number(b.grade);
  }
  const aNumber = Number(a.number);
  const bNumber = Number(b.number);
  if (Number.isFinite(aNumber) && Number.isFinite(bNumber) && aNumber !== bNumber) {
    return aNumber - bNumber;
  }
  return a.name.localeCompare(b.name, "ko-KR");
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function loadUiState() {
  try {
    const raw = localStorage.getItem(UI_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      year: FIXED_SCHOOL ? FIXED_YEAR : String(parsed.year || ""),
      school: FIXED_SCHOOL ? "" : String(parsed.school || ""),
      grade: String(parsed.grade || ""),
      studentId: String(parsed.studentId || ""),
    };
  } catch (error) {
    return {};
  }
}

function dataCacheStorageKey(key) {
  return `${DATA_CACHE_PREFIX}:${key}`;
}

function readDataCache(key) {
  try {
    const raw = localStorage.getItem(dataCacheStorageKey(key));
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed?.schemaVersion === 2 ? parsed.data : null;
  } catch (error) {
    return null;
  }
}

function writeDataCache(key, data) {
  try {
    localStorage.setItem(
      dataCacheStorageKey(key),
      JSON.stringify({ schemaVersion: 2, savedAt: Date.now(), data }),
    );
  } catch (error) {
    // Storage may be unavailable or full; live API data still works.
  }
}

function recordDataCacheKey(student) {
  if (!student) return "";
  return ["records", student.year, student.school, student.grade, student.studentId]
    .map((value) => encodeURIComponent(String(value || "")))
    .join(":");
}

function writeCurrentRecordsCache() {
  const key = recordDataCacheKey(selectedStudent);
  if (key) writeDataCache(key, { records, version: recordsVersion });
}

function showToast(message) {
  window.clearTimeout(toastTimer);
  elements.toast.textContent = message;
  elements.toast.classList.add("show");
  toastTimer = window.setTimeout(() => {
    elements.toast.classList.remove("show");
  }, 2400);
}
