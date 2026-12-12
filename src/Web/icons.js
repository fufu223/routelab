const glyphs = {
  code: [
    "方框",
    "#222c3a",
    '<path d="M4 4h16v16H4zM9 8v8h6V8z" fill-rule="evenodd"/>',
  ],
  flower: [
    "环结",
    "#00987c",
    Array.from(
      { length: 6 },
      (_, i) =>
        `<rect x="8" y="2.5" width="8" height="12" rx="4" fill="none" stroke="white" stroke-width="1.5" transform="rotate(${i * 60} 12 12)"/>`,
    ).join(""),
  ],
  wave: [
    "鲸鱼",
    "#427aff",
    '<path d="M2 11Q7 7 13 12L18 10Q17 6 22 5Q23 12 19 13Q14 23 6 17Q3 15 2 11Z"/><circle cx="7" cy="12" r="1" fill="#427aff"/>',
  ],
  sun: [
    "星芒",
    "#d56943",
    Array.from(
      { length: 12 },
      (_, i) =>
        `<path d="M11 2h2l-.4 10h-1.2Z" transform="rotate(${i * 30} 12 12)"/>`,
    ).join(""),
  ],
  bolt: ["闪电", "#6758df", '<path d="M14 1 4 14h7l-1 9 10-14h-7z"/>'],
  star: [
    "四角星",
    "#327bed",
    '<path d="M12 1Q13 11 23 12 13 13 12 23 11 13 1 12 11 11 12 1"/>',
  ],
  mountain: [
    "山峰",
    "#078c9d",
    '<path d="m2 18 7-13 4 7 3-5 6 11h-4l-2-4-3 5-4-8-4 7z"/>',
  ],
  cube: [
    "立方体",
    "#9860de",
    '<path d="m12 2 9 5-9 5-9-5zM3 9l8 4.6V22l-8-5zm18 0-8 4.6V22l8-5Z"/>',
  ],
  wings: ["飞翼", "#2372ad", '<path d="m2 5 10 6L22 5l-3 8-7 7-7-7Z"/>'],
  cloud: [
    "云端",
    "#319bc5",
    '<path d="M6 18a4.5 4.5 0 0 1-.6-9A6.5 6.5 0 0 1 18 10a4 4 0 0 1 .1 8Z"/>',
  ],
  fire: [
    "火焰",
    "#e64f56",
    '<path d="M12 2c1 6-9 9-7 15s14 7 14-2c0-4-2-5-3-6 0 3-2 4-2 4 1-6-2-11-2-11"/>',
  ],
  orbit: [
    "轨道",
    "#365583",
    '<g stroke="white" stroke-width="1.4" fill="none"><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(35 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(-35 12 12)"/></g><circle cx="12" cy="12" r="2"/>',
  ],
};
function badge(k, size = 22) {
  let [label, color, path] = Object.hasOwn(glyphs, k)
    ? glyphs[k]
    : glyphs.bolt;
  return `<svg class="badge" aria-label="${label}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="white"><rect width="24" height="24" rx="6.5" fill="${color}"/><g transform="translate(2,2) scale(.8333)">${path}</g></svg>`;
}
function providerIcon(p) {
  if (p?.icon && Object.hasOwn(glyphs, p.icon)) return p.icon;
  let n = (p?.url || p?.name || "").toLowerCase();
  return n.includes("opencode")
    ? "code"
    : n.includes("openai")
      ? "flower"
      : n.includes("anthropic")
        ? "sun"
        : n.includes("deepseek")
          ? "wave"
          : "bolt";
}
function modelBadge(m, p) {
  let n = m.toLowerCase();
  return badge(
    n.includes("deepseek")
      ? "wave"
      : /claude|anthropic/.test(n)
        ? "sun"
        : /gpt|o[134]-/.test(n)
          ? "flower"
          : n.includes("gemini")
            ? "star"
            : n.includes("qwen")
              ? "cube"
              : n.includes("glm")
                ? "mountain"
                : n.includes("kimi")
                  ? "wings"
                  : providerIcon(p),
    20,
  );
}
