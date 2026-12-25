// Halo mascot: 40x40 pixel grid -> mascot.png (nearest-neighbour). Run: node mascot.source.js
const fs = require("fs"), path = require("path"), zlib = require("zlib");
const N = 40, SCALE = 24;

const PALETTE = {
  o: "#a9775a", W: "#fffaf0", I: "#f8e8cf", S: "#e6c8a4", l: "#fff0b8", // body
  u: "#8f9fdb", w: "#ffffff", v: "#cbd6fa",                            // wings
  g: "#e0912b", y: "#ffd048", Y: "#fff6b5",                            // gold
  e: "#33233f", h: "#ffffff", P: "#8a5a94", b: "#ff9d9c",              // face
  "1": "#ffc83c70", "2": "#ffb93030",                                  // halo glow
};

// 20-char rows are the left half and get mirrored; 40-char rows are drawn as is.
const ROWS = [
  "....................",
  "..............gyyyyy",
  "...........gyyYYYYYY",
  "..........gyYyg.....",
  "..........gyYg......",
  "..........gyYyg.....",
  "...........gyYYyyyyy",
  ".............gyyYYYY",
  "...............ggggg",
  "....................",
  "...............ooooo",
  ".............oolllll",
  "............oWWWWlll",
  "..uu.......oWWWWWWWW",
  ".uwwu.....oWWWWWWWWW",
  ".uwwwu...oWWWWWWWWWW",
  ".uwwwwu..oWWWWWWWWWW",
  "uwwwwwwuoWWWWWWWWWWW",
  "uwvwwwwwoWWWeeWWWWWW",
  "uwwvwwwwoWWehheWWWWW",
  ".uwwvvwwoWWeheeWWWWW",
  "..uuwwvwoWWeeeeWWWWW",
  ".uwwuwwwoWWeePeWWWeW",
  ".uwwwvwwoWbbeeWWWWWe",
  "..uwwwvwoWbbbWWWWWWW",
  "...uuwwwoIWbbWWWWWWW",
  ".....uuu.oIWWWWWWWWW",
  ".........oIIWWWWWWWy",
  "..........oIIIooWWWy",
  "..........oIIoWWoyyY",
  "...........oIoWWWoyY",
  "...........oSIoooIgy",
  "............oSIIIIIg",
  ".............oSIIIIIIIIIISSo............",
  "..............ooSIIIIIIIISSSo...........",
  "................ooSIIIIISSSSo...........",
  "..................ooSSSSSSSo............",
  "....................oooSSSo.............",
  ".......................ooo..............",
  "........................................",
];

const grid = ROWS.map((r) => [...(r.length === N ? r : r + [...r].reverse().join(""))]);
const put = (x, y, c) => (grid[y][x] = c);

// Light falls from the upper left, so eye glints match and the right edge is shaded.
for (const [x, y, c] of [[26,20,"h"],[27,20,"e"],[26,22,"e"],[27,22,"P"]]) put(x, y, c);
for (let y = 14; y < 33; y++) {
  const edge = grid[y].lastIndexOf("o");
  for (const [d, c] of [[1, "S"], [2, "I"], [3, "I"]]) if ("WI".includes(grid[y][edge - d])) put(edge - d, y, c);
}

const twinkle = (x, y, big) => {
  put(x, y, "Y");
  for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
    put(x + dx, y + dy, "y");
    if (big) put(x + 2 * dx, y + 2 * dy, "g");
  }
};
twinkle(4, 7, true); twinkle(35, 33, true); twinkle(35, 5); twinkle(6, 32);
put(8, 36, "y"); put(32, 37, "Y"); put(37, 10, "y");

// Two stepped rings of glow; stops at the halo base so it never reads as a neck.
const near = (x, y, set) => [[1,0],[-1,0],[0,1],[0,-1]].some(([a, b]) => set.includes(grid[y + b]?.[x + a]));
for (const [from, c] of [["gyY", "1"], ["1", "2"]]) {
  const hits = [];
  for (let y = 0; y < 9; y++) for (let x = 8; x < 32; x++) if (grid[y][x] === "." && near(x, y, from)) hits.push([x, y]);
  hits.forEach(([x, y]) => put(x, y, c));
}

const rgba = (c) => (c === "." ? [0, 0, 0, 0] : [...Buffer.from(PALETTE[c].slice(1).padEnd(8, "f"), "hex")]);
grid.forEach((r, y) => { if (r.length !== N) throw Error(`row ${y}: ${r.length} px`); });

const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(zlib.crc32(body), body.length + 4);
  return out;
};
const head = Buffer.alloc(13);
head.writeUInt32BE(N * SCALE, 0); head.writeUInt32BE(N * SCALE, 4); head.set([8, 6], 8);
const lines = grid.flatMap((r) => {
  const line = Buffer.from([0, ...r.flatMap((c) => Array(SCALE).fill(rgba(c)).flat())]);
  return Array(SCALE).fill(line);
});
fs.writeFileSync(path.join(__dirname, "mascot.png"), Buffer.concat([
  Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", head),
  chunk("IDAT", zlib.deflateSync(Buffer.concat(lines), { level: 9 })), chunk("IEND", Buffer.alloc(0)),
]));
