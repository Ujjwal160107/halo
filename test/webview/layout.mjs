/** Runs inside the page. Returns what is wrong with what is on screen, in words. */
export function findLayoutProblems() {
  const problems = [];
  const app = document.querySelector("#app");
  const folded = document.querySelector(".topics-toggle");
  if (folded?.offsetParent && folded.getAttribute("aria-expanded") === "false") folded.click();

  const visible = (element) => !!element.offsetParent;
  const numbers = (color) => color.match(/[\d.]+/g).map(Number);
  const luminance = ([r, g, b]) => {
    const [x, y, z] = [r, g, b].map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * x + 0.7152 * y + 0.0722 * z;
  };
  const background = (element) => {
    for (let e = element; e; e = e.parentElement) {
      const color = numbers(getComputedStyle(e).backgroundColor);
      if (color.length < 4 || color[3] > 0) return color;
    }
    return [0, 0, 0];
  };

  for (const element of app.querySelectorAll("*")) {
    if (!visible(element) || element.tagName === "OPTION" || element.classList.contains("sr-only")) continue;
    const name = `${element.tagName.toLowerCase()}.${element.getAttribute("class") ?? ""}`;
    const box = element.getBoundingClientRect();
    if (box.right > innerWidth + 0.5 || box.left < -0.5) problems.push(`${name} is off the side`);
    // Selects and one-line labels are cut short with an ellipsis on purpose.
    const mayShorten = ["SPAN", "SELECT", "B"].includes(element.tagName) || getComputedStyle(element).display === "inline";
    if (!mayShorten && element.scrollWidth > element.clientWidth + 1) problems.push(`${name} overflows, ${element.scrollWidth} > ${element.clientWidth}`);
    if ([...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.data.trim())) {
      const [low, high] = [luminance(numbers(getComputedStyle(element).color)), luminance(background(element))].sort((a, b) => a - b);
      const contrast = (high + 0.05) / (low + 0.05);
      if (contrast < 4.5) problems.push(`${name} has contrast ${contrast.toFixed(2)}`);
    }
  }
  if (app.scrollWidth > innerWidth) problems.push("the page scrolls sideways");
  for (const [selector, what] of [[".mascot", "mascots"], [".primary", "primary buttons"]]) {
    if ([...document.querySelectorAll(selector)].filter(visible).length > 1) problems.push(`more than one of: ${what}`);
  }
  if (document.querySelector('img[src="x"]')) problems.push("a topic name became markup");
  return problems;
}
