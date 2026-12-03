const search = document.querySelector("#conference-search");
const field = document.querySelector("#conference-field");
const rank = document.querySelector("#conference-rank");
const results = document.querySelector("#conference-results");
const count = document.querySelector("#conference-count");
function element(tag, content, className) {
  const node = document.createElement(tag);
  node.textContent = content;
  if (className) node.className = className;
  return node;
}

function conferenceRow([abbr, name, publisher, url]) {
  const row = element("li", "", "conference-row");
  const details = element("div", "", "conference-details");
  const title = element("h4", abbr || name);
  details.append(title);
  if (abbr) details.append(element("p", name));
  details.append(element("span", publisher, "conference-publisher"));

  const actions = element("div", "", "conference-row-actions");
  if (url) {
    const link = element("a", "Directory link");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.setAttribute("aria-label", `Directory link for ${abbr || name}`);
    actions.append(link);
  }
  row.append(details);
  if (url) row.append(actions);
  return row;
}

function renderConferences() {
  const words = search.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const fragment = document.createDocumentFragment();
  let matches = 0;

  conferenceCategories.forEach((category, index) => {
    if (field.value && field.value !== String(index)) return;
    const panel = element("section", "", "panel conference-category");
    const heading = element("h2", category.field);
    heading.id = `conference-field-${index}`;
    panel.setAttribute("aria-labelledby", heading.id);
    const label = element("p", category.chinese, "conference-chinese");
    label.lang = "zh";
    panel.append(heading, label);

    for (const grade of ["A", "B", "C"]) {
      if (rank.value && rank.value !== grade) continue;
      const list = element("ul", "", "conference-list");
      category[grade].forEach(entry => {
        const searchable = [...entry.slice(0, 3), category.field, category.chinese].join(" ").toLowerCase();
        if (!words.every(word => searchable.includes(word))) return;
        list.append(conferenceRow(entry));
        matches++;
      });
      if (list.children.length) {
        const heading = element("h3", `Rank ${grade}`, "conference-rank");
        heading.append(element("span", String(list.children.length), "conference-rank-count"));
        panel.append(heading, list);
      }
    }
    if (panel.querySelector(".conference-list")) fragment.append(panel);
  });

  count.textContent = `${matches} ${matches === 1 ? "conference" : "conferences"}`;
  if (!matches) {
    fragment.append(element("p", "No conferences match your filters.", "panel conference-empty"));
  }
  results.replaceChildren(fragment);
}

conferenceCategories.forEach(({ field: label }, index) => {
  field.add(new Option(label, String(index)));
});
document.querySelector("#field-total").textContent = conferenceCategories.length;
const totals = document.querySelector("#rank-totals");
let total = 0;
for (const grade of ["A", "B", "C"]) {
  const subtotal = conferenceCategories.reduce((sum, category) => sum + category[grade].length, 0);
  total += subtotal;
  const group = document.createElement("div");
  group.append(element("dt", `Rank ${grade}`), element("dd", String(subtotal)));
  totals.append(group);
}
document.querySelector("#conference-total").textContent = total;
search.addEventListener("input", renderConferences);
[field, rank].forEach(control => control.addEventListener("change", renderConferences));
renderConferences();
