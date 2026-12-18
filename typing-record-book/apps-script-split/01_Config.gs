const SPREADSHEET_ID = "1Q8o3xDW17Db2eNDu-r7b--uevIMgGg9uVOBiMskfB1Q";

const SHEETS = {
  STUDENTS: "Students",
  RECORDS: "Records",
  STUDENT_RECORDS: "StudentRecords",
  WORKS: "Works",
  LITERATURE_ACCESS: "LiteratureAccess",
};

const STUDENT_HEADERS = ["year", "school", "grade", "studentId", "number", "name", "active", "createdAt"];

const RECORD_HEADERS = [
  "recordKey",
  "savedAt",
  "year",
  "school",
  "grade",
  "studentId",
  "number",
  "name",
  "stage",
  "attempt",
  "entryId",
  "practicedAt",
  "accuracy",
  "duration",
  "complete",
  "source",
];
const RECORD_DURATION_COLUMN = RECORD_HEADERS.indexOf("duration") + 1;

const STUDENT_RECORD_HEADERS = [
  "studentKey",
  "year",
  "school",
  "grade",
  "studentId",
  "updatedAt",
  "version",
  "recordsJson",
];

const CACHE_VERSION = "v2";
const CACHE_TTL = {
  STUDENT_ROWS: 300,
  SCHOOLS: 600,
  GRADES: 600,
  STUDENTS: 300,
  RECORDS: 300,
  RECORD_ROW: 1800,
};

const WORK_HEADERS = ["workId", "title", "author", "grades", "active", "text"];
const LITERATURE_ACCESS_HEADERS = ["year", "school", "code", "active", "link"];
// 학생에게 나눠 줄 따라쓰기 링크의 주소입니다. 사이트 주소가 바뀌면 여기만 고치면 됩니다.
const LITERATURE_PAGE_URL = "https://happyhyeok.github.io/afterschool/typing-record-book/literature.html";
const LITERATURE_STAGE = "문학작품 따라쓰기";
const LITERATURE_ENTRY_PREFIX = "literature-";
const LITERATURE_SLOTS = 10;
