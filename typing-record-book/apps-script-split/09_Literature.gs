// 문학작품 따라쓰기
// 작품 글은 저장소(GitHub)가 아니라 이 스프레드시트의 Works 시트에만 둡니다.
// setup을 실행하면 LiteratureAccess 시트에 학교마다 코드와, 코드가 들어간 학생용 링크가 자동으로 만들어집니다.
// 선생님은 link 칸의 주소만 학생에게 나눠 주면 되고, 이 링크는 공개된 학교별 링크 페이지에는 나오지 않습니다.

const SAMPLE_WORKS = [
  {
    workId: "folk-sun-moon",
    title: "해와 달이 된 오누이",
    author: "옛이야기",
    text: [
      "옛날 옛날 깊은 산골에 엄마와 오누이가 살았어요.",
      "엄마는 고개 너머 잔칫집에서 일을 하고 떡을 받아 왔어요.",
      "첫 번째 고개를 넘는데 커다란 호랑이가 나타났어요.",
      "떡 하나 주면 안 잡아먹지!",
      "엄마는 고개를 넘을 때마다 떡을 하나씩 주었어요.",
      "떡이 다 떨어지자 호랑이는 엄마를 잡아먹었어요.",
      "호랑이는 엄마 옷을 입고 오누이의 집으로 갔어요.",
      "얘들아, 엄마 왔다. 문 좀 열어 주렴.",
      "오빠는 문틈으로 털이 숭숭 난 손을 보았어요.",
      "오누이는 뒷문으로 나가 우물가 나무 위로 올라갔어요.",
      "오누이는 하늘에 대고 두 손 모아 빌었어요.",
      "하늘에서 튼튼한 동아줄이 스르르 내려왔어요.",
      "호랑이도 따라 빌자 썩은 동아줄이 내려왔어요.",
      "호랑이는 줄을 잡고 오르다 수수밭에 쿵 떨어졌어요.",
      "하늘에 오른 오빠는 달이 되고 동생은 해가 되었어요.",
    ].join("\n"),
  },
  {
    workId: "folk-heungbu",
    title: "흥부와 놀부",
    author: "옛이야기",
    text: [
      "옛날에 놀부와 흥부 형제가 살았어요.",
      "형 놀부는 욕심이 많고 동생 흥부는 마음씨가 착했어요.",
      "어느 봄날 흥부는 다리가 부러진 제비를 보았어요.",
      "흥부는 제비 다리를 정성껏 묶어 주었어요.",
      "이듬해 봄, 제비가 박씨 하나를 물어 왔어요.",
      "흥부가 박씨를 심자 커다란 박이 주렁주렁 열렸어요.",
      "박을 타니 쌀과 금은보화가 와르르 쏟아졌어요.",
      "놀부는 일부러 제비 다리를 부러뜨렸어요.",
      "놀부가 박을 타자 도깨비들이 우르르 나왔어요.",
      "흥부는 빈털터리가 된 형을 자기 집으로 모셔 왔어요.",
      "놀부는 잘못을 뉘우치고 착한 사람이 되었어요.",
    ].join("\n"),
  },
  {
    workId: "folk-axe",
    title: "금도끼 은도끼",
    author: "옛이야기",
    text: [
      "옛날 산 아래 마을에 착한 나무꾼이 살았어요.",
      "어느 날 연못가에서 나무를 하다 도끼를 놓쳤어요.",
      "도끼는 퐁당 소리를 내며 연못에 빠졌어요.",
      "나무꾼이 울고 있자 산신령이 나타났어요.",
      "이 금도끼가 네 도끼냐?",
      "아닙니다. 제 도끼는 낡은 쇠도끼입니다.",
      "산신령은 정직한 나무꾼에게 도끼 세 개를 모두 주었어요.",
      "욕심 많은 이웃은 일부러 도끼를 빠뜨렸어요.",
      "네, 그 금도끼가 바로 제 도끼입니다!",
      "욕심쟁이는 자기 쇠도끼마저 잃고 말았답니다.",
    ].join("\n"),
  },
];

function ensureLiteratureSheets_() {
  const works = getSheet_(SHEETS.WORKS, WORK_HEADERS);
  const access = getSheet_(SHEETS.LITERATURE_ACCESS, LITERATURE_ACCESS_HEADERS);
  if (works.getLastRow() < 2) {
    works
      .getRange(2, 1, SAMPLE_WORKS.length, WORK_HEADERS.length)
      .setValues(SAMPLE_WORKS.map((work) => [work.workId, work.title, work.author, "", true, work.text]));
  }
  syncLiteratureAccess_(access);
  formatSheet_(works, WORK_HEADERS.length);
  formatSheet_(access, LITERATURE_ACCESS_HEADERS.length);
  works.setColumnWidth(WORK_HEADERS.length, 480);
}

// 학생 명단에 있는 학교마다 코드가 없으면 새로 만들고, 모든 줄의 link 칸을 다시 채웁니다.
function syncLiteratureAccess_(sheet) {
  const rows = readObjects_(sheet, LITERATURE_ACCESS_HEADERS);
  const known = {};
  rows.forEach((row) => {
    known[normalizeYear_(row.year) + "\u0000" + String(row.school || "").trim()] = true;
  });
  const added = [];
  listStudents_().forEach((student) => {
    const key = normalizeYear_(student.year) + "\u0000" + String(student.school).trim();
    if (known[key]) return;
    known[key] = true;
    added.push({ year: normalizeYear_(student.year), school: String(student.school).trim(), code: makeLiteratureCode_(), active: true });
  });
  const all = rows.concat(added).filter((row) => String(row.school || "").trim());
  if (!all.length) return;
  sheet.getRange(2, 1, all.length, LITERATURE_ACCESS_HEADERS.length).setValues(
    all.map((row) => {
      const code = String(row.code || "").trim() || makeLiteratureCode_();
      const year = normalizeYear_(row.year);
      const school = String(row.school).trim();
      return [year, school, code, row.active === "" ? true : row.active, makeLiteratureLink_(year, school, code)];
    }),
  );
}

function makeLiteratureCode_() {
  const letters = "abcdefghjkmnpqrstuvwxyz23456789";
  let code = "";
  for (let index = 0; index < 8; index += 1) code += letters.charAt(Math.floor(Math.random() * letters.length));
  return code;
}

function makeLiteratureLink_(year, school, code) {
  return (
    LITERATURE_PAGE_URL +
    "?year=" + encodeURIComponent(year) +
    "&school=" + encodeURIComponent(school) +
    "&code=" + encodeURIComponent(code)
  );
}

function checkLiteratureCode_(year, school, code) {
  require_(year, "year");
  require_(school, "school");
  if (!String(code || "").trim()) throw new Error("선생님께 받은 따라쓰기 링크로 들어와 주세요.");
  const sheet = requireSheet_(SHEETS.LITERATURE_ACCESS);
  const rows = readObjects_(sheet, LITERATURE_ACCESS_HEADERS);
  const matched = rows.some(
    (row) =>
      normalizeYear_(row.year) === normalizeYear_(year) &&
      String(row.school || "").trim() === String(school).trim() &&
      String(row.code || "").trim() === String(code).trim() &&
      String(row.active === "" ? "TRUE" : row.active).toUpperCase() !== "FALSE",
  );
  if (!matched) throw new Error("따라쓰기 링크가 맞지 않아요. 선생님께 받은 링크로 다시 들어와 주세요.");
}

function readWorks_() {
  const sheet = requireSheet_(SHEETS.WORKS);
  return readObjects_(sheet, WORK_HEADERS)
    .filter((row) => row.workId && row.title && String(row.text || "").trim())
    .filter((row) => String(row.active === "" ? "TRUE" : row.active).toUpperCase() !== "FALSE");
}

function worksForGrade_(rows, grade) {
  const target = String(grade || "").trim();
  return rows.filter((row) => {
    const grades = String(row.grades || "").split(/[,\s]+/).filter(Boolean);
    return !grades.length || !target || grades.includes(target);
  });
}

function listWorks_(year, school, grade, code) {
  checkLiteratureCode_(year, school, code);
  return {
    works: worksForGrade_(readWorks_(), grade).map((row) => ({
      workId: String(row.workId),
      title: String(row.title),
      author: String(row.author || ""),
      length: String(row.text).replace(/\s+/g, "").length,
    })),
  };
}

function getWork_(year, school, code, workId) {
  checkLiteratureCode_(year, school, code);
  require_(workId, "workId");
  const row = readWorks_().find((item) => String(item.workId) === String(workId));
  if (!row) throw new Error("작품을 찾지 못했어요.");
  return {
    work: { workId: String(row.workId), title: String(row.title), author: String(row.author || ""), text: String(row.text) },
  };
}

// 다 친 결과를 기록장의 비어 있는 '문학작품 따라쓰기' 회차에 저장합니다.
function saveLiterature_(payload) {
  validateStudentScope_(payload.year, payload.school, payload.grade, payload.studentId);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error("다른 저장 작업이 진행 중입니다. 잠시 후 다시 시도해주세요.");
  try {
    const studentKey = makeStudentKey_(payload.year, payload.school, payload.grade, payload.studentId);
    const stored = readStudentRecordRow_(studentKey);
    const records = stored ? stored.records : listLegacyRecords_(payload.year, payload.school, payload.grade, payload.studentId);
    let attempt = 0;
    for (let index = 1; index <= LITERATURE_SLOTS; index += 1) {
      const current = records[LITERATURE_ENTRY_PREFIX + index];
      if (!current || !String(current.accuracy || "").trim()) {
        attempt = index;
        break;
      }
    }
    if (!attempt) return { full: true };

    const entryId = LITERATURE_ENTRY_PREFIX + attempt;
    const accuracy = String(payload.accuracy === undefined ? "" : payload.accuracy);
    const duration = normalizeDuration_(payload.duration);
    records[entryId] = {
      datetime: String(payload.datetime || ""),
      accuracy: accuracy,
      duration: duration,
      work: String(payload.work || ""),
      cpm: String(payload.cpm || ""),
    };
    const result = writeStudentRecordRow_(
      studentKey,
      payload.year,
      payload.school,
      payload.grade,
      payload.studentId,
      records,
      (stored ? stored.version : 0) + 1,
    );
    appendLegacyAudit_(
      Object.assign({}, payload, { entryId: entryId, stage: LITERATURE_STAGE, attempt: attempt }),
      result.updatedAt,
      "literature-v1",
    );
    cachePut_(cacheKey_("records", studentKey), result, CACHE_TTL.RECORDS);
    return { full: false, attempt: attempt, entryId: entryId, version: result.version };
  } finally {
    lock.releaseLock();
  }
}
