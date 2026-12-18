"use strict";

// 문학작품 따라쓰기
// 작품 글은 Google Sheets(Works 시트)에서 수업 코드를 확인한 뒤에만 받아 오고, 브라우저에 저장하지 않습니다.

const CONFIG = window.TYPING_RECORD_CONFIG || {};
const API_URL = String(CONFIG.APPS_SCRIPT_URL || "").trim();
const DEFAULT_YEAR = String(CONFIG.DEFAULT_YEAR || new Date().getFullYear());
const REQUEST_TIMEOUT_MS = Number(CONFIG.REQUEST_TIMEOUT_MS || 12000);
const URL_PARAMS = new URLSearchParams(window.location.search);
const FIXED_SCHOOL = String(URL_PARAMS.get("school") || CONFIG.FIXED_SCHOOL || "").trim();
// 선생님이 나눠 준 링크에는 학교별 코드가 들어 있습니다. 학교 컴퓨터가 초기화돼도 링크로 다시 들어오면 됩니다.
const URL_CODE = String(URL_PARAMS.get("code") || "").trim();
const YEAR = String(URL_PARAMS.get("year") || CONFIG.FIXED_YEAR || DEFAULT_YEAR).trim();
const STATE_KEY = "typingRecordBook.literature.v1";
const RECORD_UI_KEY = "typingRecordBook.sheets.ui.v1";
const MAX_LINE = 48;

const el = Object.fromEntries(
  [
    "syncBadge", "syncText", "loginStep", "worksStep", "typeStep", "fixedSchoolNotice", "fixedSchoolName",
    "schoolField", "codeField", "schoolSelect", "gradeSelect", "studentSelect", "codeInput", "startBtn", "worksStatus",
    "backToLoginBtn", "workList", "workTitle", "workAuthor", "cpm", "acc", "pos", "prog", "pastLine", "curLine",
    "typing", "nextLines", "toWorksBtn", "restartBtn", "fontBtn", "doneDialog", "doneTitle", "stars", "result",
    "saveText", "retrySaveBtn", "againBtn", "doneWorksBtn", "toast",
  ].map((id) => [id, document.getElementById(id)]),
);

let saved = loadState();
let student = null;
let code = "";
let works = [];
let studentRows = [];
let work = null;
let lines = [];
let lineIndex = 0;
let composing = false;
let startedAt = 0;
let lastInputAt = 0;
let strokes = 0;
let right = 0;
let total = 0;
let lastResult = null;
let toastTimer = 0;

initialise();

function initialise() {
  if (FIXED_SCHOOL && URL_CODE) {
    saved.codes = { ...(saved.codes || {}), [codeKey(FIXED_SCHOOL)]: URL_CODE };
    storeState();
  }
  bindEvents();
  applyFont(saved.font === "big");
  if (FIXED_SCHOOL) {
    el.fixedSchoolNotice.hidden = false;
    el.fixedSchoolName.textContent = `${FIXED_SCHOOL} · ${YEAR}년`;
    el.schoolField.hidden = true;
  }
  if (!API_URL) {
    setSync("error", "config.js의 Apps Script 주소를 확인해주세요");
    return;
  }
  loadSchools();
}

function bindEvents() {
  el.schoolSelect.addEventListener("change", () => {
    saved.school = el.schoolSelect.value;
    updateCodeField();
    loadGrades();
  });
  el.gradeSelect.addEventListener("change", () => {
    saved.grade = el.gradeSelect.value;
    loadStudents();
  });
  el.studentSelect.addEventListener("change", () => {
    saved.studentId = el.studentSelect.value;
    storeState();
  });
  el.codeInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") openWorks();
  });
  el.startBtn.addEventListener("click", openWorks);
  el.backToLoginBtn.addEventListener("click", () => showStep("login"));
  el.workList.addEventListener("click", (event) => {
    const button = event.target.closest("[data-work-id]");
    if (button) openWork(button.dataset.workId);
  });
  el.toWorksBtn.addEventListener("click", () => showStep("works"));
  el.restartBtn.addEventListener("click", () => startTyping());
  el.fontBtn.addEventListener("click", () => applyFont(el.fontBtn.getAttribute("aria-pressed") !== "true"));
  el.againBtn.addEventListener("click", () => startTyping());
  el.doneWorksBtn.addEventListener("click", () => showStep("works"));
  el.retrySaveBtn.addEventListener("click", () => saveResult());

  const input = el.typing;
  input.addEventListener("compositionstart", () => {
    composing = true;
  });
  input.addEventListener("compositionend", () => {
    composing = false;
    render();
    commitLine(false);
  });
  input.addEventListener("input", (event) => {
    composing = Boolean(event.isComposing);
    const now = Date.now();
    if (!startedAt) startedAt = now;
    lastInputAt = now;
    render();
    if (!composing) commitLine(false);
  });
  input.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    window.setTimeout(() => {
      composing = false;
      commitLine(true);
    }, 15);
  });
  // 복사해서 붙여 넣으면 연습이 되지 않으므로 막습니다.
  for (const type of ["paste", "drop"]) input.addEventListener(type, (event) => event.preventDefault());
  el.curLine.addEventListener("copy", (event) => event.preventDefault());

  window.setInterval(() => {
    if (lastInputAt && Date.now() - lastInputAt < 5000) renderStats();
  }, 1000);
}

/* ---------- 학생 확인 ---------- */

async function loadSchools() {
  if (FIXED_SCHOOL) {
    updateCodeField();
    loadGrades();
    return;
  }
  setSync("loading", "학교 목록을 불러오는 중입니다");
  try {
    const response = await api("schools");
    const schools = (response.data?.schools || []).filter((item) => String(item.year) === YEAR).map((item) => item.school);
    fillSelect(el.schoolSelect, schools, saved.school, "학교 선택");
    updateCodeField();
    if (el.schoolSelect.value) await loadGrades();
    else setSync("ready", "학교를 선택해주세요");
  } catch (error) {
    setSync("error", error.message);
  }
}

function currentSchool() {
  return FIXED_SCHOOL || el.schoolSelect.value;
}

async function loadGrades() {
  fillSelect(el.gradeSelect, [], "", "학년 선택");
  fillSelect(el.studentSelect, [], "", "이름 선택");
  const school = currentSchool();
  if (!school) return;
  setSync("loading", "학년을 불러오는 중입니다");
  try {
    const response = await api("grades", { year: YEAR, school });
    const grades = (response.data?.grades || []).map((item) => item.grade);
    fillSelect(el.gradeSelect, grades, saved.grade || recordBookUi().grade, "학년 선택", (grade) => `${grade}학년`);
    if (el.gradeSelect.value) await loadStudents();
    else setSync("ready", "학년을 선택해주세요");
  } catch (error) {
    setSync("error", error.message);
  }
}

async function loadStudents() {
  fillSelect(el.studentSelect, [], "", "이름 선택");
  const school = currentSchool();
  const grade = el.gradeSelect.value;
  if (!school || !grade) return;
  setSync("loading", "학생 명단을 불러오는 중입니다");
  try {
    const response = await api("students", { year: YEAR, school, grade });
    studentRows = response.data?.students || [];
    fillSelect(
      el.studentSelect,
      studentRows.map((item) => item.studentId),
      saved.studentId || recordBookUi().studentId,
      "이름 선택",
      (id) => {
        const item = studentRows.find((row) => row.studentId === id);
        return item?.number ? `${item.number}번 ${item.name}` : item?.name || id;
      },
    );
    setSync("ready", "이름과 수업 코드를 확인해주세요");
  } catch (error) {
    setSync("error", error.message);
  }
}

async function openWorks() {
  const school = currentSchool();
  const grade = el.gradeSelect.value;
  const row = studentRows.find((item) => item.studentId === el.studentSelect.value);
  const typedCode = el.codeField.hidden ? savedCode() : el.codeInput.value.trim();
  if (!school || !grade || !row) return showToast("학교, 학년, 이름을 골라주세요.");
  if (!typedCode) {
    el.codeField.hidden = false;
    el.codeInput.focus();
    return showToast("선생님께 받은 따라쓰기 링크로 들어와 주세요.");
  }
  el.startBtn.disabled = true;
  setSync("loading", "작품 목록을 불러오는 중입니다");
  try {
    const response = await api("works", { year: YEAR, school, grade, code: typedCode });
    works = response.data?.works || [];
    code = typedCode;
    student = { year: YEAR, school, grade, studentId: row.studentId, number: row.number, name: row.name };
    saved = { ...saved, school, grade, studentId: row.studentId, codes: { ...(saved.codes || {}), [codeKey(school)]: typedCode } };
    storeState();
    renderWorks();
    showStep("works");
    setSync("ready", "작품을 골라주세요");
  } catch (error) {
    setSync("error", "확인이 필요해요");
    showToast(error.message);
    if (/링크/.test(error.message)) {
      el.codeField.hidden = false;
      el.codeInput.value = "";
    }
  } finally {
    el.startBtn.disabled = false;
  }
}

/* ---------- 작품 고르기 ---------- */

function renderWorks() {
  el.worksStatus.textContent = `${student.grade}학년 ${student.name} · 다 치면 기록장 '문학작품 따라쓰기'에 저장돼요.`;
  if (!works.length) {
    el.workList.innerHTML = `<div class="empty-state">아직 올라온 작품이 없어요. 선생님께 알려 주세요.</div>`;
    return;
  }
  el.workList.innerHTML = works
    .map(
      (item, index) => `
      <button class="work-card" type="button" data-work-id="${escapeHtml(item.workId)}">
        <span class="work-no">${index + 1}</span>
        <span class="work-text">
          <strong>${escapeHtml(item.title)}</strong>
          <span>${escapeHtml(item.author || "")}${item.author ? " · " : ""}${escapeHtml(String(item.length || 0))}자</span>
        </span>
      </button>`,
    )
    .join("");
}

async function openWork(workId) {
  setSync("loading", "작품을 불러오는 중입니다");
  try {
    const response = await api("work", { year: student.year, school: student.school, code, workId });
    work = response.data?.work;
    lines = splitLines(work.text);
    if (!lines.length) throw new Error("작품 글이 비어 있어요.");
    el.workTitle.textContent = work.title;
    el.workAuthor.textContent = work.author || "";
    showStep("type");
    startTyping();
    setSync("ready", `${student.name} 학생이 연습 중입니다`);
  } catch (error) {
    setSync("error", "확인이 필요해요");
    showToast(error.message);
  }
}

function splitLines(text) {
  const clean = String(text || "")
    .replace(/\r/g, "")
    .replace(/[“”„]/g, '"')
    .replace(/[‘’‚]/g, "'")
    .replace(/…/g, "...")
    .replace(/[\u00a0\u3000\t]/g, " ")
    .replace(/[―—–]/g, "-");
  const result = [];
  for (const paragraph of clean.split(/\n+/)) {
    const sentences = paragraph.trim().replace(/ {2,}/g, " ").split(/(?<=[.!?])\s+/);
    for (let sentence of sentences) {
      sentence = sentence.trim();
      while (sentence.length > MAX_LINE) {
        let cut = sentence.lastIndexOf(" ", MAX_LINE);
        if (cut < MAX_LINE / 2) cut = MAX_LINE;
        result.push(sentence.slice(0, cut).trim());
        sentence = sentence.slice(cut).trim();
      }
      if (sentence) result.push(sentence);
    }
  }
  return result;
}

/* ---------- 따라 치기 ---------- */

function startTyping() {
  lineIndex = 0;
  composing = false;
  startedAt = 0;
  lastInputAt = 0;
  strokes = 0;
  right = 0;
  total = 0;
  lastResult = null;
  el.typing.value = "";
  el.typing.disabled = false;
  el.doneDialog.hidden = true;
  render();
  el.typing.focus({ preventScroll: true });
}

const COMPOUND_VOWELS = [9, 10, 11, 14, 15, 16, 19];
const COMPOUND_FINALS = [3, 5, 6, 9, 10, 11, 12, 13, 14, 15, 18];
function keyCount(char) {
  const code = char.charCodeAt(0) - 0xac00;
  if (code < 0 || code > 11171) return 1;
  const vowel = Math.floor((code % 588) / 28);
  const final = code % 28;
  return 1 + (COMPOUND_VOWELS.includes(vowel) ? 2 : 1) + (final ? (COMPOUND_FINALS.includes(final) ? 2 : 1) : 0);
}

function currentStrokes() {
  const line = lines[lineIndex] || "";
  const value = el.typing.value;
  let count = 0;
  for (let index = 0; index < value.length && index < line.length; index += 1) {
    if (index === value.length - 1 && composing) break;
    if (value[index] === line[index]) count += keyCount(value[index]);
  }
  return count;
}

function elapsedMs() {
  return startedAt ? Date.now() - startedAt : 0;
}

function speed() {
  const minutes = elapsedMs() / 60000;
  return minutes > 0.02 ? Math.round((strokes + currentStrokes()) / minutes) : 0;
}

function accuracy() {
  return total ? (right / total) * 100 : 100;
}

function renderStats() {
  el.cpm.textContent = speed();
  el.acc.textContent = `${Math.round(accuracy())}%`;
}

function render() {
  const line = lines[lineIndex] || "";
  const value = el.typing.value;
  el.pos.textContent = `${Math.min(lineIndex + 1, lines.length)}/${lines.length}`;
  el.prog.style.width = `${(lineIndex / lines.length) * 100}%`;
  el.pastLine.textContent = lineIndex ? lines[lineIndex - 1] : "";
  el.nextLines.textContent = lines.slice(lineIndex + 1, lineIndex + 3).join("\n");
  let html = "";
  for (let index = 0; index < line.length; index += 1) {
    let state = "wait";
    if (index < value.length) {
      state = index === value.length - 1 && composing ? "now" : value[index] === line[index] ? "ok" : "bad";
    } else if (index === value.length) {
      state = "here";
    }
    html += `<span class="${state}">${escapeHtml(line[index])}</span>`;
  }
  el.curLine.innerHTML = html;
  el.typing.maxLength = line.length + 2;
  renderStats();
}

function commitLine(force) {
  const line = lines[lineIndex];
  if (!line) return;
  const value = el.typing.value;
  if (!force && value !== line) return;
  // Enter로 넘길 때는 끝의 마침표 하나쯤 빠져도 넘어가고, 빠진 글자는 틀린 것으로 셉니다.
  if (value.length < line.length - (force ? 1 : 0)) return;
  for (let index = 0; index < line.length; index += 1) {
    total += 1;
    if (value[index] === line[index]) {
      right += 1;
      strokes += keyCount(line[index]);
    }
  }
  total += Math.max(0, value.length - line.length);
  el.typing.value = "";
  lineIndex += 1;
  if (lineIndex >= lines.length) {
    finish();
    return;
  }
  render();
}

function finish() {
  const seconds = Math.max(1, Math.round(elapsedMs() / 1000));
  const cpm = speed();
  const acc = Math.round(accuracy() * 100) / 100;
  el.prog.style.width = "100%";
  el.typing.disabled = true;
  renderStats();
  lastResult = {
    accuracy: acc.toFixed(2),
    duration: `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`,
    cpm: String(cpm),
    work: work.author ? `${work.title} (${work.author})` : work.title,
    datetime: todayText(),
  };
  const starCount = acc >= 95 ? 3 : acc >= 85 ? 2 : 1;
  el.doneTitle.textContent = starCount === 3 ? "정말 잘했어요!" : starCount === 2 ? "다 쳤어요!" : "끝까지 쳤어요!";
  el.stars.innerHTML = [0, 1, 2].map((index) => starSvg(index < starCount)).join("");
  el.result.innerHTML = [
    [lastResult.cpm, "타수"],
    [`${lastResult.accuracy}%`, "정확도"],
    [lastResult.duration, "걸린 시간"],
  ]
    .map(([value, label]) => `<div><b>${escapeHtml(value)}</b><span>${label}</span></div>`)
    .join("");
  el.doneDialog.hidden = false;
  el.doneWorksBtn.focus();
  saveResult();
}

async function saveResult() {
  if (!lastResult || !student) return;
  el.retrySaveBtn.hidden = true;
  el.saveText.className = "lit-save";
  el.saveText.textContent = "기록장에 저장하는 중이에요.";
  setSync("loading", "기록 저장 중입니다");
  try {
    const response = await api("saveLiterature", { payload: { ...student, ...lastResult } });
    if (response.data?.full) {
      el.saveText.className = "lit-save warn";
      el.saveText.textContent = "기록장 10칸이 다 찼어요. 선생님께 알려 주세요.";
    } else {
      el.saveText.className = "lit-save ok";
      el.saveText.textContent = `기록장 '문학작품 따라쓰기' ${response.data.attempt}회차에 저장했어요.`;
    }
    setSync("ready", "저장되었습니다");
    lastResult = response.data?.full ? lastResult : null;
  } catch (error) {
    el.saveText.className = "lit-save warn";
    el.saveText.textContent = "저장하지 못했어요. 다시 저장을 눌러 주세요.";
    el.retrySaveBtn.hidden = false;
    setSync("error", "저장에 실패했습니다");
  }
}

function starSvg(on) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l3 6.6 7.2.8-5.4 4.9 1.5 7.1L12 17.8 5.7 21.4l1.5-7.1L1.8 9.4 9 8.6z" fill="${on ? "#ffc23d" : "#e3e7ee"}" stroke="${on ? "#d99a12" : "none"}"/></svg>`;
}

/* ---------- 공통 ---------- */

function showStep(step) {
  el.loginStep.hidden = step !== "login";
  el.worksStep.hidden = step !== "works";
  el.typeStep.hidden = step !== "type";
  el.doneDialog.hidden = true;
  if (step !== "type") el.typing.blur();
  window.scrollTo({ top: 0 });
}

function applyFont(big) {
  document.documentElement.classList.toggle("lit-big", big);
  el.fontBtn.setAttribute("aria-pressed", String(big));
  el.fontBtn.textContent = big ? "글자 보통" : "글자 크게";
  saved.font = big ? "big" : "normal";
  storeState();
}

function fillSelect(select, values, selected, placeholder, labeler = (value) => value) {
  select.innerHTML = "";
  select.append(new Option(placeholder, ""));
  for (const value of values) select.append(new Option(labeler(value), value));
  select.value = values.includes(selected) ? selected : values.length === 1 ? values[0] : "";
}

function codeKey(school) {
  return `${YEAR}|${school}`;
}

function savedCode() {
  return saved.codes?.[codeKey(currentSchool())] || "";
}

function updateCodeField() {
  const known = savedCode();
  el.codeField.hidden = Boolean(known);
  el.codeInput.value = "";
}

function loadState() {
  try {
    return JSON.parse(localStorage.getItem(STATE_KEY) || "{}") || {};
  } catch (error) {
    return {};
  }
}

function storeState() {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(saved));
  } catch (error) {
    // 브라우저 저장소를 못 써도 연습은 할 수 있습니다.
  }
}

function recordBookUi() {
  try {
    return JSON.parse(localStorage.getItem(RECORD_UI_KEY) || "{}") || {};
  } catch (error) {
    return {};
  }
}

function todayText() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function setSync(state, text) {
  el.syncBadge.className = `sync-badge ${state}`;
  el.syncBadge.textContent = { loading: "동기화 중", ready: "연결됨", error: "확인 필요" }[state] || "상태";
  el.syncText.textContent = text;
}

function showToast(message) {
  window.clearTimeout(toastTimer);
  el.toast.textContent = message;
  el.toast.classList.add("show");
  toastTimer = window.setTimeout(() => el.toast.classList.remove("show"), 2600);
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function api(action, params = {}) {
  return new Promise((resolve, reject) => {
    const callbackName = `__typingLiterature_${Date.now()}_${Math.random().toString(16).slice(2)}`;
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
      response?.ok ? resolve(response) : reject(new Error(response?.error || "요청을 처리하지 못했습니다."));
    };

    const url = new URL(API_URL);
    url.searchParams.set("action", action);
    url.searchParams.set("callback", callbackName);
    for (const [key, value] of Object.entries(params)) {
      if (value === undefined || value === null) continue;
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
