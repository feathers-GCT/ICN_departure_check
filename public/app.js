const board = document.getElementById("board");
const canceledBoard = document.getElementById("board-canceled");
const canceledSection = document.getElementById("canceled-section");
const summary = document.getElementById("summary");
const canceledSummary = document.getElementById("summary-canceled");
const refreshButton = document.getElementById("refresh");
const clock = document.getElementById("clock");

const searchdayInput = document.getElementById("searchday");
const fromTimeInput = document.getElementById("from_time");
const toTimeInput = document.getElementById("to_time");
const keywordInput = document.getElementById("keyword");
const statusInput = document.getElementById("status");
const AUTO_REFRESH_MS = 5 * 60 * 1000;

let previousCanceledIds = new Set();
let hasLoadedOnce = false;
let isFetching = false;

const pad = (value) => String(value).padStart(2, "0");

const toSearchDay = (date) =>
  `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;

const toTimeParam = (value) => value.replace(":", "");

const normalizeItems = (data) => {
  const items =
    data?.response?.body?.items?.item ||
    data?.response?.body?.items ||
    data?.items ||
    [];

  if (Array.isArray(items)) return items;
  if (items) return [items];
  return [];
};

const statusClass = (status = "") => {
  if (status.includes("지연") || status.includes("결항")) return "bad";
  if (status.includes("탑승") || status.includes("탑승중")) return "warn";
  return "ok";
};

const displayValue = (value, fallback = "-") => {
  if (value === undefined || value === null || value === "") return fallback;
  return value;
};

const TERMINAL_CODE_MAP = {
  P01: "제1 터미널",
  P02: "탑승동",
  P03: "제2 터미널",
  C01: "화물터미널 남측",
  C02: "화물터미널 북측",
  C03: "제2 화물터미널"
};

const formatTerminal = (value) => {
  const raw = String(value ?? "").trim();
  if (!raw) return "-";

  const upper = raw.toUpperCase();
  if (TERMINAL_CODE_MAP[upper]) return TERMINAL_CODE_MAP[upper];

  const directMatch = upper.match(/^T\s*([1-2])$/);
  if (directMatch) return `T${directMatch[1]}`;
  if (upper === "1") return "T1";
  if (upper === "2") return "T2";

  if (
    /(?:터미널|여객|TERMINAL)/i.test(raw) &&
    /1/.test(raw)
  ) {
    return "T1";
  }
  if (
    /(?:터미널|여객|TERMINAL)/i.test(raw) &&
    /2/.test(raw)
  ) {
    return "T2";
  }

  return raw;
};

const pickField = (row, keys = [], keyHints = []) => {
  for (const key of keys) {
    const value = row?.[key];
    if (value !== undefined && value !== null && value !== "") return value;
  }

  if (!row || !keyHints.length) return undefined;

  const entries = Object.entries(row);
  for (const [key, value] of entries) {
    if (value === undefined || value === null || value === "") continue;
    const normalized = key.toLowerCase();
    if (keyHints.some((hint) => normalized.includes(hint))) return value;
  }

  return undefined;
};

const renderRows = (rows, targetBoard) => {
  if (!rows.length) {
    targetBoard.innerHTML = `<div class="board-row">데이터가 없습니다.</div>`;
    return;
  }

  targetBoard.innerHTML = rows
    .map((row) => {
      const timeRaw =
        row?.scheduleDateTime?.slice(8, 12) ??
        row?.scheduledTime ??
        row?.scheduleTime;
      const timeText = displayValue(timeRaw, "--");
      const timeLabel =
        String(timeText).length === 4
          ? `${String(timeText).slice(0, 2)}:${String(timeText).slice(2)}`
          : timeText;
      const airline = displayValue(
        row?.airline ?? row?.airlineKorean ?? row?.airlineEnglish
      );
      const flight = displayValue(row?.flightId ?? row?.flightNo);
      const destination = displayValue(
        row?.airport ?? row?.airportKor ?? row?.airportEng
      );
      const terminal = formatTerminal(
        pickField(
          row,
          [
            "terminal",
            "terminalId",
            "terminalid",
            "terminalName",
            "terminalEng",
            "terminalKor",
            "boarding",
            "boardingKor",
            "boardingEng"
          ],
          ["terminal", "board", "tmnl", "tmn", "term"]
        )
      );
      const gate = displayValue(
        pickField(row, ["gatenumber", "gate", "gateNumber"], ["gate"])
      );
      const status = displayValue(
        row?.remark ?? row?.rmkEng ?? row?.rmgKor,
        "출발 예정"
      );
      const statusCls = statusClass(status);

      return `
        <div class="board-row">
          <div class="time">${timeLabel}</div>
          <div class="airline">${airline}</div>
          <div class="flight">${flight}</div>
          <div class="route">${destination}</div>
          <div class="terminal">${terminal}</div>
          <div class="gate">${gate}</div>
          <div class="status ${statusCls}">${status}</div>
        </div>
      `;
    })
    .join(" ");
};

const applyFilters = (rows) => {
  const keyword = keywordInput.value.trim().toLowerCase();
  const statusFilter = statusInput.value;

  return rows.filter((row) => {
    const values = [
      row?.airline,
      row?.airlineKorean,
      row?.airlineEnglish,
      row?.flightId,
      row?.flightNo,
      row?.airport,
      row?.airportKor,
      row?.airportEng,
      row?.terminal,
      row?.terminalId,
      row?.terminalid,
      row?.terminalName,
      row?.terminalKor,
      row?.terminalEng,
      row?.boarding,
      row?.boardingKor,
      row?.boardingEng,
      row?.gatenumber,
      row?.gate,
      row?.gateNumber,
      row?.remark,
      row?.rmgKor,
      row?.rmkEng
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    if (keyword && !values.includes(keyword)) return false;
    if (statusFilter && !values.includes(statusFilter)) return false;
    return true;
  });
};

const getSearchDay = () => {
  if (searchdayInput.value) {
    return searchdayInput.value.replace(/-/g, "");
  }
  const today = new Date();
  return toSearchDay(today);
};

const isCanceled = (row) =>
  String(row?.remark ?? row?.rmkEng ?? row?.rmgKor ?? "").includes("결항");

const rowId = (row) =>
  [
    row?.flightId ?? row?.flightNo ?? "",
    row?.scheduleDateTime ?? row?.scheduledTime ?? row?.scheduleTime ?? "",
    row?.airport ?? row?.airportKor ?? row?.airportEng ?? ""
  ].join("|");

const notifyCanceled = async (newCanceledRows) => {
  if (!newCanceledRows.length) return;

  const message = `새 결항 ${newCanceledRows.length}건: ${newCanceledRows
    .slice(0, 3)
    .map((row) => row?.flightId ?? row?.flightNo ?? "-")
    .join(", ")}`;

  if (!("Notification" in window)) {
    alert(message);
    return;
  }

  if (Notification.permission === "granted") {
    new Notification("출국편 결항 알림", { body: message });
    return;
  }

  if (Notification.permission !== "denied") {
    const permission = await Notification.requestPermission();
    if (permission === "granted") {
      new Notification("출국편 결항 알림", { body: message });
      return;
    }
  }

  alert(message);
};

const fetchData = async () => {
  if (isFetching) return;
  isFetching = true;

  const searchday = getSearchDay();
  const from_time = toTimeParam(fromTimeInput.value || "00:00");
  const to_time = toTimeParam(toTimeInput.value || "23:59");

  const url = new URL("/api/departures", window.location.origin);
  url.searchParams.set("searchday", searchday);
  url.searchParams.set("from_time", from_time);
  url.searchParams.set("to_time", to_time);
  url.searchParams.set("numOfRows", "200");

  board.innerHTML = `<div class="board-row">데이터 불러오는 중...</div>`;
  canceledBoard.innerHTML = `<div class="board-row">데이터 불러오는 중...</div>`;

  try {
    const response = await fetch(url);
    const data = await response.json();
    const items = normalizeItems(data);
    const filtered = applyFilters(items);

    const canceled = [];
    const normal = [];
    filtered.forEach((row) => {
      if (isCanceled(row)) canceled.push(row);
      else normal.push(row);
    });

    renderRows(normal, board);
    renderRows(canceled, canceledBoard);
    summary.textContent = `${normal.length} flights`;
    canceledSummary.textContent = `${canceled.length} canceled`;
    canceledSection.classList.toggle("is-hidden", canceled.length === 0);

    const canceledIds = new Set(canceled.map(rowId));
    if (hasLoadedOnce) {
      const newCanceledRows = canceled.filter((row) => !previousCanceledIds.has(rowId(row)));
      await notifyCanceled(newCanceledRows);
    } else {
      hasLoadedOnce = true;
    }
    previousCanceledIds = canceledIds;
  } catch (error) {
    board.innerHTML = `<div class="board-row">에러: ${error?.message || error}</div>`;
    canceledBoard.innerHTML = "";
    canceledSection.classList.remove("is-hidden");
  } finally {
    isFetching = false;
  }
};

const initDate = () => {
  const today = new Date();
  searchdayInput.value = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(
    today.getDate()
  )}`;
  fromTimeInput.value = `${pad(today.getHours())}:${pad(today.getMinutes())}`;
};

const updateClock = () => {
  const now = new Date();
  clock.textContent = `${now.toLocaleDateString("ko-KR", {
    month: "short",
    day: "numeric"
  })} ${now.toLocaleTimeString("ko-KR", { hour12: false })}`;
};

refreshButton.addEventListener("click", fetchData);

initDate();
updateClock();
setInterval(updateClock, 1000);

fetchData();
setInterval(fetchData, AUTO_REFRESH_MS);
