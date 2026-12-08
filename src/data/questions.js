import { QUESTIONS_100 } from "./questions_100.js";

export const WORLDS = [
  {
    id: 0,
    name: "晨曦草桥",
    subtitle: "第一关 · 晨曦草桥（第 1–20 题）",
    topic: "期末复习 1–20 题",
    skyTop: "#1e40af",
    skyMid: "#60a5fa",
    skyBot: "#fde68a",
    sunColor: "#fef08a",
    mountainFar: "#5b86c7",
    mountainNear: "#3a7d5c",
    cliffColor: "#5c4033",
    cliffTop: "#4ade80",
    waterTop: "#38bdf8",
    waterBot: "#0369a1",
    plankFill: "#d99b52",
    plankStroke: "#7c4215",
    plankText: "#231205",
    accent: "#fbbf24",
    stars: false,
  },
  {
    id: 1,
    name: "晴空石桥",
    subtitle: "第二关 · 晴空石桥（第 21–40 题）",
    topic: "期末复习 21–40 题",
    skyTop: "#0369a1",
    skyMid: "#38bdf8",
    skyBot: "#e0f2fe",
    sunColor: "#fffbeb",
    mountainFar: "#64748b",
    mountainNear: "#475569",
    cliffColor: "#475569",
    cliffTop: "#94a3b8",
    waterTop: "#0ea5e9",
    waterBot: "#075985",
    plankFill: "#cbd5e1",
    plankStroke: "#475569",
    plankText: "#0f172a",
    accent: "#38bdf8",
    stars: false,
  },
  {
    id: 2,
    name: "落日木桥",
    subtitle: "第三关 · 落日木桥（第 41–60 题）",
    topic: "期末复习 41–60 题",
    skyTop: "#4c1d95",
    skyMid: "#db2777",
    skyBot: "#fb923c",
    sunColor: "#fde047",
    mountainFar: "#7c2d6a",
    mountainNear: "#581c4f",
    cliffColor: "#451a03",
    cliffTop: "#b45309",
    waterTop: "#f97316",
    waterBot: "#7c2d12",
    plankFill: "#c97b3b",
    plankStroke: "#6b2f0e",
    plankText: "#1f0d04",
    accent: "#fb923c",
    stars: false,
  },
  {
    id: 3,
    name: "星夜晶桥",
    subtitle: "第四关 · 星夜晶桥（第 61–80 题）",
    topic: "期末复习 61–80 题",
    skyTop: "#020617",
    skyMid: "#1e1b4b",
    skyBot: "#312e81",
    sunColor: "#e2e8f0",
    mountainFar: "#1e293b",
    mountainNear: "#0f172a",
    cliffColor: "#1e1b4b",
    cliffTop: "#4338ca",
    waterTop: "#312e81",
    waterBot: "#090d24",
    plankFill: "#818cf8",
    plankStroke: "#3730a3",
    plankText: "#0b1030",
    accent: "#a78bfa",
    stars: true,
  },
  {
    id: 4,
    name: "云巅虹桥",
    subtitle: "第五关 · 云巅虹桥（第 81–100 题）",
    topic: "期末复习 81–100 题",
    skyTop: "#0f766e",
    skyMid: "#2dd4bf",
    skyBot: "#fef3c7",
    sunColor: "#fef9c3",
    mountainFar: "#0d9488",
    mountainNear: "#115e59",
    cliffColor: "#334155",
    cliffTop: "#34d399",
    waterTop: "#67e8f9",
    waterBot: "#0e7490",
    plankFill: "#fcd34d",
    plankStroke: "#b45309",
    plankText: "#231205",
    accent: "#34d399",
    stars: false,
  },
];

export const DEFAULT_QUESTIONS = QUESTIONS_100;

export const SAMPLE_IMPORT_TEMPLATE = `He ___ to school every day. | go;goes;going;went | B | He,every day | 主语 He 是三单，every day 表一般现在时，动词加 es。 | 一般现在时
Look! They ___ kites in the park. | fly;flies;are flying;flew | C | Look!,They | Look! 表动作正在进行，用现在进行时 are flying。 | 现在进行时
There ___ some juice in the bottle. | is;are;have;has | A | There,some juice | juice 不可数，there be 句型用 is。 | there be
We went to Beijing ___ July 5th. | in;on;at;for | B | July 5th | 具体到某一天用介词 on。 | 时间介词
She enjoys ___ storybooks before bed. | read;to read;reading;reads | C | enjoys | enjoy 后接动名词 doing → reading。 | 固定搭配`;

export function parseImportedQuestions(rawText) {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error("请输入题目内容后再导入。");
  }

  let parsed = [];

  if (trimmed.startsWith("[")) {
    const arr = JSON.parse(trimmed);
    if (!Array.isArray(arr) || arr.length === 0) {
      throw new Error("JSON 必须是非空数组。");
    }
    parsed = arr.map((item, idx) => normalizeQuestionObj(item, idx));
  } else {
    const lines = trimmed
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#"));

    if (lines.length === 0) {
      throw new Error("未检测到有效题目行。");
    }

    parsed = lines.map((line, idx) => {
      const parts = line.split("|").map((p) => p.trim());
      if (parts.length < 3) {
        throw new Error(`第 ${idx + 1} 行格式不足 3 列，请用 | 分隔句子、选项和答案。`);
      }
      const [sentence, optStr, ansStr, clueStr = "", hint = "", tag = "语法闯关"] = parts;
      const options = optStr
        .split(/[;；]/)
        .map((o) => o.trim())
        .filter(Boolean);
      if (options.length < 2) {
        throw new Error(`第 ${idx + 1} 行选项数量不足，请用分号 ; 分隔。`);
      }
      const answer = parseAnswerIndex(ansStr, options.length, idx);
      const clues = clueStr
        ? clueStr.split(/[,，]/).map((c) => c.trim()).filter(Boolean)
        : [];
      return normalizeQuestionObj(
        { sentence, options, answer, clues, hint, tag },
        idx
      );
    });
  }

  const total = parsed.length;
  const worldsCount = Math.min(5, total);
  const perWorld = Math.ceil(total / worldsCount);
  return parsed.map((q, idx) => ({
    ...q,
    num: idx + 1,
    world: Math.min(4, Math.floor(idx / perWorld)),
  }));
}

function parseAnswerIndex(val, optLen, idx) {
  if (typeof val === "number") {
    if (val >= 0 && val < optLen) return val;
    if (val >= 1 && val <= optLen) return val - 1;
  }
  const s = String(val).trim().toUpperCase();
  const letters = ["A", "B", "C", "D"];
  if (letters.includes(s)) return letters.indexOf(s);
  const num = Number(s);
  if (!Number.isNaN(num) && num >= 1 && num <= optLen) return num - 1;
  throw new Error(`第 ${idx + 1} 行答案 "${val}" 无法识别，请填 A/B/C/D 或 1-4。`);
}

function normalizeQuestionObj(item, idx) {
  let segments = Array.isArray(item.segments) ? item.segments.map(String) : null;
  if (!segments) {
    if (item.sentence) {
      const split = item.sentence.split(/_{2,}|\(\s*\)|（\s*）/).map((s) => s.trim());
      segments = split.length >= 2 ? split.slice(0, 3) : [item.sentence.trim(), ""];
    } else {
      segments = [String(item.before || "").trim(), String(item.after || "").trim()];
    }
  }
  const options = Array.isArray(item.options) ? item.options.map(String) : [];
  if (options.length < 2) {
    throw new Error(`第 ${idx + 1} 题缺少有效选项。`);
  }
  const answer = parseAnswerIndex(item.answer, options.length, idx);
  return {
    id: item.id || `custom_${idx + 1}`,
    num: item.num || idx + 1,
    world: typeof item.world === "number" ? item.world : 0,
    context: item.context || "",
    segments,
    before: segments[0],
    after: segments[segments.length - 1],
    options: options.slice(0, 4),
    answer,
    clues: Array.isArray(item.clues) ? item.clues : [],
    hint: item.hint || `正确选项是 "${options[answer]}"，注意结合上下文语境与语法规则。`,
    tag: item.tag || "语法闯关",
  };
}
