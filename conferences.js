const search = document.querySelector("#conference-search");
const field = document.querySelector("#conference-field");
const rank = document.querySelector("#conference-rank");
const bk21Filter = document.querySelector("#conference-bk21");
const upcoming = document.querySelector("#conference-upcoming");
const sort = document.querySelector("#conference-sort");
const deadlineSort = document.querySelector("#conference-sort-deadline");
const results = document.querySelector("#conference-results");
const count = document.querySelector("#conference-count");
const syncStatus = document.querySelector("#conference-sync-status");
const grades = ["A", "B", "C"];
const abbreviationOrder = new Intl.Collator("en", { sensitivity: "base", ignorePunctuation: true });
let deadlines = null;
let events = {};

function element(tag, content, className) {
  const node = document.createElement(tag);
  node.textContent = content;
  if (className) node.className = className;
  return node;
}

function externalLink(label, url) {
  const link = element("a", label);
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

function nextDeadline(venueKey, now) {
  const rounds = deadlines?.[venueKey] || [];
  return rounds.reduce((next, round) => {
    const instant = Math.min(...[round.abstract, round.submission]
      .map(date => Date.parse(date?.utc))
      .filter(date => date >= now));
    return instant < (next?.instant ?? Infinity) ? { ...round, instant } : next;
  }, null);
}

function conferenceRow({ entry: [abbr, name, publisher, url, bk21], next, event, category, grade }, sorted = false) {
  const row = element("li", "", "conference-row");
  const details = element("div", "", "conference-details");
  const title = element("h4", abbr || name);
  const heading = element("div", "", "conference-row-heading");
  heading.append(title, element("span", `CCF ${grade}`, "conference-badge conference-badge-ccf"));
  if (bk21) {
    heading.append(element("span", `BK21 IF ${bk21}`, "conference-badge conference-badge-bk21"));
  }
  details.append(heading);
  if (abbr) details.append(element("p", name));
  if (event) {
    const eventDetails = [
      event.place && `Location: ${event.place}`,
      event.eventDates && `Conference dates: ${event.eventDates}`,
    ].filter(Boolean);
    if (eventDetails.length) {
      details.append(element("p", eventDetails.join(" · "), "conference-event-details"));
    }
  }
  details.append(element("span", publisher, "conference-publisher"));
  if (sorted) {
    details.append(element("p", category.field, "conference-publisher"));
  }

  const actions = element("div", "", "conference-row-actions");
  if (url) {
    const link = externalLink("Directory link", url);
    link.setAttribute("aria-label", `Directory link for ${abbr || name}`);
    actions.append(link);
  }
  row.append(details);
  if (next) {
    const dates = element("div", "", "conference-dates");
    const caption = element("p", `${next.year}${next.comment ? ` · ${next.comment}` : ""}`, "conference-publisher");
    dates.append(caption);
    for (const [label, date] of [["Abstract registration", next.abstract], ["Paper submission", next.submission]]) {
      if (!date) continue;
      const line = element("p", `${label} `);
      const time = element("time", `${date.local.slice(0, 16)} ${next.timezone}`);
      time.dateTime = date.utc;
      line.append(time);
      dates.append(line);
    }
    const links = element("div", "", "conference-row-actions");
    if (next.website) links.append(externalLink("Conference website", next.website));
    links.append(externalLink("CCFDDL record", next.source));
    dates.append(links);
    row.append(dates);
  } else if (deadlines) {
    const dates = element("div", "", "conference-dates");
    dates.append(element("p", "No upcoming deadline available", "conference-publisher"));
    if (event) {
      const links = element("div", "", "conference-row-actions");
      if (event.website) links.append(externalLink("Conference website", event.website));
      links.append(externalLink("CCFDDL record", event.source));
      dates.append(links);
    }
    row.append(dates);
  }
  if (actions.children.length) row.append(actions);
  return row;
}

function renderConferences() {
  const words = search.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const fragment = document.createDocumentFragment();
  const now = Date.now();
  const matches = [];

  conferenceCategories.forEach((category, index) => {
    if (field.value && field.value !== String(index)) return;
    for (const grade of grades) {
      if (rank.value && rank.value !== grade) continue;
      category[grade].forEach(entry => {
        const bk21 = entry[4];
        if (bk21Filter.value === "missing" && bk21) return;
        if (bk21Filter.value && bk21Filter.value !== "missing") {
          const scores = bk21?.split(" / ").map(score => score.split(" ")[0]) || [];
          if (!scores.includes(bk21Filter.value)) return;
        }
        const searchable = [...entry.slice(0, 3), category.field, category.chinese].join(" ").toLowerCase();
        if (!words.every(word => searchable.includes(word))) return;
        const venueKey = JSON.stringify([category.field, entry[0] || entry[1]]);
        const next = nextDeadline(venueKey, now);
        if (upcoming.checked && !next) return;
        const event = next ?? events[venueKey]?.find(edition => edition.endsAt
          ? Date.parse(edition.endsAt) >= now
          : edition.year > new Date(now).getUTCFullYear());
        matches.push({ category, grade, entry, next, event });
      });
    }
  });

  count.textContent = `${matches.length} ${matches.length === 1 ? "conference" : "conferences"}`;
  if (!matches.length) {
    fragment.append(element("p", "No conferences match your filters.", "panel conference-empty"));
  } else if (sort.value !== "directory") {
    const byDeadline = sort.value === "deadline";
    matches.sort((a, b) => {
      const deadlineOrder = byDeadline ? (a.next?.instant ?? Infinity) - (b.next?.instant ?? Infinity) : 0;
      return deadlineOrder || abbreviationOrder.compare(a.entry[0] || a.entry[1], b.entry[0] || b.entry[1]);
    });
    const panel = element("section", "", "panel conference-category");
    const list = element("ul", "", "conference-list");
    matches.forEach(match => list.append(conferenceRow(match, true)));
    panel.append(element("h2", byDeadline ? "Conferences by deadline" : "Conferences A–Z"), list);
    fragment.append(panel);
  } else {
    for (const [index, category] of conferenceCategories.entries()) {
      const group = matches.filter(match => match.category === category);
      if (!group.length) continue;
      const panel = element("section", "", "panel conference-category");
      const heading = element("h2", category.field);
      heading.id = `conference-field-${index}`;
      panel.setAttribute("aria-labelledby", heading.id);
      const label = element("p", category.chinese, "conference-chinese");
      label.lang = "zh";
      panel.append(heading, label);
      for (const grade of grades) {
        const rows = group.filter(match => match.grade === grade);
        if (!rows.length) continue;
        const rankHeading = element("h3", `Rank ${grade}`, "conference-rank");
        rankHeading.append(element("span", String(rows.length), "conference-rank-count"));
        const list = element("ul", "", "conference-list");
        rows.forEach(match => list.append(conferenceRow(match)));
        panel.append(rankHeading, list);
      }
      fragment.append(panel);
    }
  }
  results.replaceChildren(fragment);
}

conferenceCategories.forEach(({ field: label }, index) => {
  field.add(new Option(label, String(index)));
});
document.querySelector("#field-total").textContent = conferenceCategories.length;
const totals = document.querySelector("#rank-totals");
let total = 0;
for (const grade of grades) {
  const subtotal = conferenceCategories.reduce((sum, category) => sum + category[grade].length, 0);
  total += subtotal;
  const group = document.createElement("div");
  group.append(element("dt", `Rank ${grade}`), element("dd", String(subtotal)));
  totals.append(group);
}
document.querySelector("#conference-total").textContent = total;
search.addEventListener("input", renderConferences);
[field, rank, bk21Filter, upcoming, sort].forEach(control => control.addEventListener("change", renderConferences));
renderConferences();

async function loadDeadlines() {
  try {
    const response = await fetch("conference-deadlines.json");
    if (!response.ok) throw new Error("Deadline data unavailable");
    const snapshot = await response.json();
    const syncedAt = new Date(snapshot.syncedAt);
    if (!Number.isFinite(syncedAt.getTime()) || !snapshot.deadlines) throw new Error("Invalid snapshot");
    deadlines = snapshot.deadlines;
    events = snapshot.events || {};
    upcoming.disabled = false;
    deadlineSort.disabled = false;
    const updated = new Intl.DateTimeFormat("en", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    }).format(syncedAt);
    syncStatus.textContent = `Last synced ${updated} UTC.`;
    renderConferences();
  } catch {
    syncStatus.textContent = "Deadline data is currently unavailable.";
  }
}

loadDeadlines();
