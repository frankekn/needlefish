(() => {
  "use strict";
  const byId = id => document.getElementById(id);
  const { cases, models } = JSON.parse(byId("observations").textContent);
  const outcomes = {
    hit: ["Hit", "#63deff"],
    clean: ["Clean pass", "#648fff"],
    miss: ["Miss", "#ff925d"],
    falsePositive: ["False positive", "#ff71af"],
    invalid: ["Invalid", "#ffdf65"],
    control: ["Control", "#bfc9df"],
  };
  const positive = cases.map((item, index) => ({ ...item, index })).filter(item => item.kind === "positive");
  const number = index => String(index + 1).padStart(2, "0");
  const caseName = index => "#" + number(index) + " · " + (cases[index].label ?? "Sealed case");
  const node = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  const hits = models.map(model => model.results.map(draws => draws.filter(([result]) => result === "hit").length));
  const report = model => byId(model.evidence).querySelector("td > a").href;
  const link = (title, model) => {
    const anchor = node("a", title);
    anchor.href = report(model);
    return anchor;
  };
  const left = byId("left");
  const right = byId("right");
  const ocean = byId("ocean-model");
  ocean.add(new Option("All " + models.length + " models", ""));
  for (const select of [left, right, ocean]) {
    models.forEach((model, i) => select.add(new Option(model.name, i)));
  }
  left.value = "0";
  right.value = "1";

  const groups = { both: "Both models", a: "Only A", b: "Only B", neither: "Neither" };
  function group(index) {
    const a = hits[left.value][index] === 3;
    const b = hits[right.value][index] === 3;
    return a ? (b ? "both" : "a") : (b ? "b" : "neither");
  }

  function compare() {
    const pair = [left, right].map((select, side) => {
      const other = side === 0 ? right : left;
      for (const option of select.options) option.disabled = option.value === other.value;
      const model = models[select.value];
      const info = byId(select.id + "-info");
      info.replaceChildren(node("strong", model.score), node("span", "Balanced accuracy"));
      info.append(node("p", [model.harness, model.effort, model.qualified ? "Qualified" : "Below gate"].join(" · ")),
        link("Report · " + model.date + " ↗", model));
      return model;
    });
    const match = byId("match");
    const bar = node("div", undefined, "share");
    bar.setAttribute("aria-hidden", "true");
    const choices = node("div", undefined, "choices");
    for (const [key, label] of Object.entries(groups)) {
      const count = positive.filter(item => group(item.index) === key).length;
      const piece = node("span", undefined, key);
      piece.style.flex = String(count);
      bar.append(piece);
      const button = node("button", undefined, key);
      button.type = "button";
      button.append(node("b", count), label);
      button.title = "View cases in atlas";
      button.disabled = !count;
      button.onclick = () => {
        resetFilters(key);
        byId("atlas").scrollIntoView();
        byId("overlap").focus({ preventScroll: true });
      };
      choices.append(button);
    }
    match.replaceChildren(node("h3", "Stable hits across " + positive.length + " cases"), bar, choices,
      node("p", "Select a group to see its cases in the atlas. Neither means both models missed at least one draw."));
    const cleanCount = cases.filter(item => item.kind === "negative").length * 3;
    const count = (model, key) => model.results.flat().filter(([result]) => result === key).length;
    const rows = [
      ["Stable hits", model => model.results.filter(draws => draws.every(([result]) => result === "hit")).length + " / " + positive.length],
      ["Zero hits on defect cases", model => positive.filter(item => !model.results[item.index].some(([result]) => result === "hit")).length],
      ["False positives on clean draws", model => count(model, "falsePositive") + " / " + cleanCount],
      ["Invalid draws", model => count(model, "invalid") + " / " + (cases.length * 3)],
      ["Mean review time", model => model.seconds + " s"],
    ];
    byId("comparison").replaceChildren(...rows.map(([title, value]) => {
      const row = node("div");
      row.append(node("b", value(pair[0])), node("span", title), node("b", value(pair[1])));
      return row;
    }), node("p", "A is on the left. B is on the right. Times include differences in hardware, providers and harnesses."));
    renderAtlas();
  }

  const tier = byId("tier");
  const language = byId("language");
  const defect = byId("defect");
  const overlap = byId("overlap");
  for (const level of new Set(positive.map(item => item.tier).sort())) tier.add(new Option("Tier " + level, level));
  for (const lang of [...new Set(positive.flatMap(item => item.languages ?? []))].sort()) language.add(new Option(lang, lang));
  for (const name of [...new Set(positive.map(item => item.label).filter(Boolean))].sort()) defect.add(new Option(name, name));
  for (let i = 0; i <= 3; i++) byId("key").append(node("b", i, "hits-" + i));
  const matrix = byId("matrix");
  const previous = byId("previous-cases");
  const nextPage = byId("next-cases");
  function updatePaging() {
    previous.disabled = matrix.scrollLeft <= 1;
    nextPage.disabled = matrix.scrollLeft + matrix.clientWidth >= matrix.scrollWidth - 1;
  }
  function scrollCases(direction) {
    const heading = matrix.querySelector("b");
    if (heading) matrix.scrollBy({ left: direction * Math.max(34, matrix.clientWidth - heading.offsetWidth - 34) });
  }
  previous.onclick = () => scrollCases(-1);
  nextPage.onclick = () => scrollCases(1);
  matrix.onscroll = updatePaging;
  new ResizeObserver(updatePaging).observe(matrix);
  let active;
  function inspect(cell) {
    if (active === cell) return;
    if (active) {
      active.tabIndex = -1;
      active.removeAttribute("aria-pressed");
    }
    active = cell;
    cell.tabIndex = 0;
    cell.setAttribute("aria-pressed", "true");
    const { model, index } = cell.dataset;
    const item = cases[index];
    const name = node("div");
    name.append(node("strong", caseName(+index)), node("p", "Tier " + item.tier + (item.languages ? " · " + item.languages.join(", ") : "")));
    if (item.id) name.append(node("code", item.id));
    const results = node("div");
    results.append(link(models[model].name + " ↗", models[model]));
    const draws = models[model].results[index].map(([outcome, ms]) => outcomes[outcome][0] + " " + (ms / 1000).toFixed(1) + "s");
    results.append(node("p", draws.join("  /  ")));
    byId("inspection").replaceChildren(name, results);
  }

  function renderAtlas() {
    const filtered = positive.filter(item =>
      (!tier.value || String(item.tier) === tier.value) &&
      (!language.value || item.languages?.includes(language.value)) &&
      (!defect.value || item.label === defect.value) &&
      (!overlap.value || group(item.index) === overlap.value));
    byId("case-count").textContent = filtered.length + " of " + positive.length + " cases";
    matrix.replaceChildren();
    matrix.scrollTo(0, 0);
    active = undefined;
    previous.disabled = nextPage.disabled = true;
    const order = [+left.value, +right.value, ...models.map((_, i) => i).filter(i => i !== +left.value && i !== +right.value)];
    if (!filtered.length) {
      byId("inspection").replaceChildren(node("strong", "No matching cases. Change a filter or reset the atlas."));
      return;
    }
    const head = node("div", undefined, "matrix-row");
    head.append(node("b", "Model / case"), ...filtered.map(item => node("span", number(item.index))));
    matrix.append(head);
    for (const [position, i] of order.entries()) {
      const row = node("div", undefined, "matrix-row");
      const title = (position < 2 ? (position === 0 ? "A · " : "B · ") : "") + models[i].name;
      row.append(node("b", title));
      for (const { index } of filtered) {
        const value = hits[i][index];
        const cell = node("button", value, "hits-" + value);
        cell.type = "button";
        cell.tabIndex = -1;
        cell.dataset.model = i;
        cell.dataset.index = index;
        cell.setAttribute("aria-label", title + " · " + caseName(index) + " · " + value + " of 3 hits");
        row.append(cell);
      }
      matrix.append(row);
    }
    inspect(matrix.querySelector("button"));
    updatePaging();
  }
  matrix.addEventListener("click", event => {
    if (event.target.matches("button")) inspect(event.target);
  });
  matrix.addEventListener("keydown", event => {
    const cell = event.target;
    if (!cell.matches("button")) return;
    const row = cell.parentElement;
    const col = Array.prototype.indexOf.call(row.children, cell);
    const next = {
      ArrowLeft: cell.previousElementSibling, ArrowRight: cell.nextElementSibling,
      ArrowUp: row.previousElementSibling?.children[col], ArrowDown: row.nextElementSibling?.children[col],
      Home: row.children[1], End: row.lastElementChild,
    }[event.key];
    if (!next?.matches("button")) return;
    event.preventDefault();
    inspect(next);
    next.focus({ preventScroll: true });
    next.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
  });
  function resetFilters(key = "") {
    tier.value = language.value = defect.value = "";
    overlap.value = key;
    renderAtlas();
  }
  byId("reset").onclick = () => resetFilters();
  for (const filter of [tier, language, defect, overlap]) filter.onchange = renderAtlas;
  left.onchange = right.onchange = compare;
  compare();
  document.querySelectorAll("[data-explore]").forEach(element => { element.hidden = false; });

  const canvas = document.querySelector("#water canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    byId("water").hidden = ocean.parentElement.hidden = true;
    return;
  }
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const sample = byId("sample");
  const mast = document.querySelector(".mast");
  mast.classList.add("interactive");
  let dots = [];
  let selected = -1;
  let highlight = "";
  const tooltip = node("div", undefined, "dot-info");
  tooltip.setAttribute("aria-hidden", "true");
  canvas.after(tooltip);
  let width, height, frame;
  function choose(i) {
    if (selected === i) return;
    selected = i;
    const point = dots[i];
    const model = models[point.model];
    const label = [model.name, cases[point.index].id ?? caseName(point.index), "Draw " + (point.draw + 1), outcomes[point.outcome][0],
      (point.time / 1000).toFixed(1) + "s"].join(" · ");
    tooltip.textContent = [model.name, outcomes[point.outcome][0], (point.time / 1000).toFixed(1) + "s"].join(" · ");
    tooltip.style.setProperty("--tint", outcomes[point.outcome][1]);
    sample.textContent = label + " ↗";
    sample.href = report(model);
    canvas.setAttribute("aria-valuenow", i + 1);
    canvas.setAttribute("aria-valuetext", label);
    schedule();
  }
  function highlightOutcome(key) {
    canvas.classList.remove("pinned");
    highlight = key;
    for (const button of byId("legend").children) {
      button.setAttribute("aria-pressed", String(button.dataset.outcome === highlight));
    }
    const first = dots.findIndex(dot => dot.outcome === key);
    choose(Math.max(first, 0));
    schedule();
  }
  function loadOcean() {
    const counts = new Map();
    dots = [];
    models.forEach((model, i) => {
      if (ocean.value && i !== +ocean.value) return;
      model.results.forEach((draws, index) => draws.forEach(([outcome, time], draw) => {
        dots.push({ model: i, index, draw, outcome, time });
        counts.set(outcome, (counts.get(outcome) ?? 0) + 1);
      }));
    });
    byId("draw-count").textContent = dots.length.toLocaleString("en-US") + " draws · one dot each";
    byId("legend").replaceChildren(...Object.entries(outcomes).map(([key, [title, color]]) => {
      const entry = node("button", title + " " + (counts.get(key) ?? 0).toLocaleString("en-US"));
      entry.type = "button";
      entry.disabled = !counts.has(key);
      entry.dataset.outcome = key;
      entry.onclick = () => highlightOutcome(highlight === key ? "" : key);
      entry.style.setProperty("--tint", color);
      return entry;
    }));
    canvas.setAttribute("aria-valuemax", dots.length);
    selected = -1;
    highlightOutcome("");
  }
  function draw() {
    frame = null;
    if (!width || !height) return;
    const scroll = reduced.matches ? 0 : Math.min(1, Math.max(0, -mast.getBoundingClientRect().top / (mast.offsetHeight * .43)));
    const mix = scroll * scroll * (3 - 2 * scroll);
    ctx.clearRect(0, 0, width, height);
    const cols = ocean.value ? cases.length : cases.length * 3;
    const rows = dots.length / cols;
    const radius = Math.min(ocean.value ? 3 : 1.8, width / cols * .38);
    // Keep the rows clear of the overhanging fish and filter.
    const gridTop = 52;
    const available = height - 14;
    const selectedRow = ocean.value ? dots[selected].draw : dots[selected].model;
    for (const dot of dots) {
      const row = ocean.value ? dot.draw : dot.model;
      const col = ocean.value ? dot.index : dot.index * 3 + dot.draw;
      const x = (col + .5) / cols;
      const t = (row + .5) / rows;
      const wave = .53 + .17 * Math.sin(8 * x + t * 4) + .15 * Math.cos(5 * x - t * 2) + .28 * (t - .5) - .12 * x;
      dot.x = 6 + x * (width - 12);
      const grid = gridTop + t * (available - gridTop);
      dot.y = 7 + wave * available * (1 - mix) + grid * mix;
      ctx.fillStyle = outcomes[dot.outcome][1];
      const opacity = row === selectedRow ? 1 : (.64 + .36 * (1 - t)) * (1 - .33 * mix);
      ctx.globalAlpha = highlight && dot.outcome !== highlight ? .12 : opacity;
      ctx.beginPath();
      ctx.arc(dot.x, dot.y, Math.max(.65, radius), 0, Math.PI * 2);
      ctx.fill();
    }
    const focus = dots[selected];
    tooltip.style.left = Math.max(8, Math.min(width - 288, focus.x - 140)) + "px";
    tooltip.style.top = focus.y + "px";
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "white";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(focus.x, focus.y, 5, 0, Math.PI * 2);
    ctx.stroke();
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(draw);
  }
  new ResizeObserver(() => {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    const scale = Math.min(devicePixelRatio, 2);
    canvas.width = width * scale;
    canvas.height = height * scale;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    schedule();
  }).observe(canvas);
  canvas.addEventListener("keydown", event => {
    const next = {
      ArrowRight: selected + 1, ArrowLeft: selected - 1, ArrowUp: selected + 1, ArrowDown: selected - 1,
      Home: 0, End: dots.length - 1, PageUp: selected + 3, PageDown: selected - 3,
    }[event.key];
    if (event.key === "Enter") sample.click();
    if (event.key === "Escape") {
      canvas.classList.remove("pinned");
      highlightOutcome("");
    }
    if (!Number.isInteger(next)) return;
    event.preventDefault();
    let index = Math.min(dots.length - 1, Math.max(0, next));
    const step = next < selected ? -1 : 1;
    if (highlight && (event.key === "Home" || event.key === "End")) {
      index = event.key === "Home" ? dots.findIndex(dot => dot.outcome === highlight) : dots.findLastIndex(dot => dot.outcome === highlight);
    }
    while (highlight && dots[index] && dots[index].outcome !== highlight) index += step;
    if (dots[index]) choose(index);
  });
  function nearest(event) {
    let distance = Infinity;
    let target = 0;
    dots.forEach(({ x, y, outcome }, i) => {
      if (highlight && outcome !== highlight) return;
      const squared = (event.offsetX - x) ** 2 + (event.offsetY - y) ** 2;
      if (squared < distance) {
        target = i;
        distance = squared;
      }
    });
    if (event.type === "pointerdown" || distance <= 32 ** 2) choose(target);
  }
  canvas.addEventListener("pointermove", event => {
    if (!canvas.classList.contains("pinned")) nearest(event);
  });
  canvas.addEventListener("pointerdown", event => {
    nearest(event);
    canvas.classList.add("pinned");
  });
  canvas.addEventListener("pointerleave", () => canvas.classList.remove("pinned"));
  window.addEventListener("scroll", () => {
    if (!reduced.matches && window.scrollY < mast.offsetHeight) schedule();
  }, { passive: true });
  reduced.addEventListener("change", schedule);
  ocean.onchange = loadOcean;
  loadOcean();
})();
