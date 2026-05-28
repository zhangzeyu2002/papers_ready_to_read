const STORAGE_KEY = "papers-ready-to-read-state-v3";
const LEGACY_STORAGE_KEYS = [
  "papers-ready-to-read-state-v3",
  "papers-ready-to-read-state-v2",
  "papers-ready-to-read-state-v1"
];
const DEFAULT_TAG_COLOR = "#ad4d2f";

const state = loadState();

const form = document.getElementById("paper-form");
const pendingList = document.getElementById("pending-list");
const archivedList = document.getElementById("archived-list");
const pendingCount = document.getElementById("pending-count");
const archivedCount = document.getElementById("archived-count");
const autofillButton = document.getElementById("autofill-btn");
const submitButton = document.getElementById("submit-btn");
const template = document.getElementById("paper-card-template");
const filterBar = document.getElementById("filter-bar");
const filterSummary = document.getElementById("filter-summary");
const composerTagPicker = document.getElementById("composer-tag-picker");
const composerTagHidden = document.getElementById("paper-tags");
const newTagNameInput = document.getElementById("new-tag-name");
const newTagColorInput = document.getElementById("new-tag-color");
const createTagButton = document.getElementById("create-tag-btn");
const composerStatus = document.getElementById("composer-status");
const serverHint = document.getElementById("server-hint");
const tagLibrary = document.getElementById("tag-library");
const cursorGlow = document.getElementById("cursor-glow");

form.addEventListener("submit", handleComposerSubmit);
autofillButton.addEventListener("click", handleAutofillClick);
createTagButton.addEventListener("click", handleCreateTag);
filterBar.addEventListener("click", handleFilterClick);
tagLibrary.addEventListener("click", handleTagLibraryClick);
pendingList.addEventListener("click", handleListClick);
archivedList.addEventListener("click", handleListClick);
pendingList.addEventListener("submit", handleCardSubmit);
archivedList.addEventListener("submit", handleCardSubmit);
pendingList.addEventListener("change", handleTagPickerChange);
archivedList.addEventListener("change", handleTagPickerChange);
composerTagPicker.addEventListener("change", handleTagPickerChange);
document.addEventListener("pointermove", handlePointerMove);
document.addEventListener("pointerleave", handlePointerLeave);

render();

async function handleComposerSubmit(event) {
  event.preventDefault();

  const paper = buildPaperFromForm();
  setLoadingState(true);
  setStatus(composerStatus, "正在抓取元数据并加入清单…");

  try {
    const metadataResult = await fetchMetadataForUrl(paper.url);
    applyMetadataToPaper(paper, metadataResult.metadata);
    paper.metadataState = metadataResult.ok ? "success" : "partial";
    paper.metadataMessage = metadataResult.message;
    paper.metadataSource = metadataResult.metadata.sourceLabel;
    paper.metadataFetchedAt = new Date().toISOString();
  } catch (error) {
    paper.metadataState = "error";
    paper.metadataMessage = error.message || "抓取失败，已保留手动信息。";
  }

  state.papers.unshift(paper);
  saveState();
  render();
  resetComposer();

  const finalState = paper.metadataState === "success" ? "success" : paper.metadataState === "error" ? "error" : "";
  setStatus(composerStatus, paper.metadataMessage || "已加入清单。", finalState);
  setLoadingState(false);
}

async function handleAutofillClick() {
  const url = document.getElementById("paper-url").value.trim();
  if (!url) {
    setStatus(composerStatus, "先贴一个论文链接，再开始抓取。", "error");
    return;
  }

  setLoadingState(true);
  setStatus(composerStatus, "正在抓取题目、作者、年份和摘要…");

  try {
    const metadataResult = await fetchMetadataForUrl(url);
    hydrateComposer(metadataResult.metadata);
    const statusType = metadataResult.ok ? "success" : "";
    setStatus(composerStatus, metadataResult.message, statusType);
    saveState();
    render();
  } catch (error) {
    setStatus(composerStatus, error.message || "抓取失败。", "error");
  } finally {
    setLoadingState(false);
  }
}

function handleCreateTag() {
  const tag = createTag(newTagNameInput.value.trim(), newTagColorInput.value);
  if (!tag) {
    return;
  }

  const selected = new Set(getSelectedTagIds(form));
  selected.add(tag.id);
  form.dataset.selectedTags = Array.from(selected).join(",");
  newTagNameInput.value = "";
  newTagColorInput.value = tag.color;
  syncHiddenTagsInput(form);
  saveState();
  render();
}

function handleFilterClick(event) {
  const button = event.target.closest("[data-filter-tag]");
  if (!button) {
    return;
  }

  const filterTag = button.dataset.filterTag;
  if (filterTag === "__all__") {
    state.activeFilterTagIds = [];
  } else {
    const current = new Set(state.activeFilterTagIds);
    if (current.has(filterTag)) {
      current.delete(filterTag);
    } else {
      current.add(filterTag);
    }
    state.activeFilterTagIds = Array.from(current);
  }

  saveState();
  render();
}

function handleTagLibraryClick(event) {
  const button = event.target.closest("[data-delete-tag]");
  if (!button) {
    return;
  }

  const tagId = button.dataset.deleteTag;
  deleteTag(tagId);
  saveState();
  render();
}

function handleListClick(event) {
  const action = event.target.dataset.action;
  if (!action) {
    return;
  }

  const card = event.target.closest(".paper-card");
  if (!card) {
    return;
  }

  const paper = state.papers.find((item) => item.id === card.dataset.paperId);
  if (!paper) {
    return;
  }

  if (action === "archive") {
    paper.status = "archived";
    paper.archivedAt = new Date().toISOString();
    saveState();
    render();
    return;
  }

  if (action === "restore") {
    paper.status = "pending";
    paper.archivedAt = null;
    saveState();
    render();
    return;
  }

  if (action === "delete") {
    state.papers = state.papers.filter((item) => item.id !== paper.id);
    saveState();
    render();
    return;
  }

  if (action === "refresh-metadata") {
    refreshPaperMetadata(paper.id, card);
  }
}

function handleCardSubmit(event) {
  event.preventDefault();
  const card = event.target.closest(".paper-card");
  if (!card) {
    return;
  }

  const paper = state.papers.find((item) => item.id === card.dataset.paperId);
  if (!paper) {
    return;
  }

  syncHiddenTagsInput(event.target);
  const formData = new FormData(event.target);
  paper.title = String(formData.get("title") || "").trim();
  paper.authors = String(formData.get("authors") || "").trim();
  paper.year = String(formData.get("year") || "").trim();
  paper.tags = getSelectedTagIds(event.target);
  paper.abstract = String(formData.get("abstract") || "").trim();
  paper.note = String(formData.get("note") || "").trim();
  paper.summary = String(formData.get("summary") || "").trim();

  saveState();
  render();
}

function handleTagPickerChange(event) {
  const input = event.target.closest("input[data-tag-picker='true']");
  if (!input) {
    return;
  }

  const ownerForm = input.closest("form");
  if (!ownerForm) {
    return;
  }

  const selected = Array.from(ownerForm.querySelectorAll("input[data-tag-picker='true']:checked")).map((item) => item.value);
  ownerForm.dataset.selectedTags = selected.join(",");
  syncHiddenTagsInput(ownerForm);
}

async function refreshPaperMetadata(paperId, card) {
  const paper = state.papers.find((item) => item.id === paperId);
  if (!paper) {
    return;
  }

  const statusEl = card.querySelector(".card-status");
  const button = card.querySelector("[data-action='refresh-metadata']");
  button.disabled = true;
  setStatus(statusEl, "正在刷新元数据…");

  try {
    const metadataResult = await fetchMetadataForUrl(paper.url);
    applyMetadataToPaper(paper, metadataResult.metadata);
    paper.metadataState = metadataResult.ok ? "success" : "partial";
    paper.metadataMessage = metadataResult.message;
    paper.metadataSource = metadataResult.metadata.sourceLabel;
    paper.metadataFetchedAt = new Date().toISOString();
    saveState();
    render();
  } catch (error) {
    paper.metadataState = "error";
    paper.metadataMessage = error.message || "刷新失败。";
    saveState();
    render();
  } finally {
    button.disabled = false;
  }
}

function loadState() {
  for (const key of LEGACY_STORAGE_KEYS) {
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        return normalizeState(JSON.parse(raw));
      }
    } catch (error) {
      console.warn("Failed to load state", error);
    }
  }

  return normalizeState({ papers: [], tags: [], activeFilterTagIds: [] });
}

function normalizeState(raw) {
  const tags = Array.isArray(raw.tags) ? raw.tags.map(normalizeTag).filter(Boolean) : [];
  const tagMap = new Map(tags.map((tag) => [tag.id, tag]));
  const papers = Array.isArray(raw.papers) ? raw.papers.map((paper) => normalizePaper(paper, tagMap)) : [];

  papers.forEach((paper) => {
    paper.tags.forEach((tagId) => {
      if (!tagMap.has(tagId)) {
        const label = prettifySlug(tagId);
        const tag = normalizeTag({ id: slugify(label), label, color: DEFAULT_TAG_COLOR });
        if (tag) {
          tagMap.set(tag.id, tag);
        }
      }
    });
  });

  return {
    papers,
    tags: Array.from(tagMap.values()),
    activeFilterTagIds: Array.isArray(raw.activeFilterTagIds) ? raw.activeFilterTagIds.filter((id) => tagMap.has(id)) : []
  };
}

function normalizePaper(rawPaper, tagMap) {
  const rawTags = Array.isArray(rawPaper.tags) ? rawPaper.tags : normalizeLegacyTags(rawPaper.tags);
  const normalizedTags = rawTags
    .map((tagValue) => {
      if (tagMap.has(tagValue)) {
        return tagValue;
      }

      const label = String(tagValue || "").trim();
      if (!label) {
        return "";
      }

      const existing = Array.from(tagMap.values()).find((tag) => tag.label === label);
      if (existing) {
        return existing.id;
      }

      const newTag = normalizeTag({ id: slugify(label), label, color: DEFAULT_TAG_COLOR });
      if (!newTag) {
        return "";
      }
      tagMap.set(newTag.id, newTag);
      return newTag.id;
    })
    .filter(Boolean);

  return {
    id: rawPaper.id || crypto.randomUUID(),
    url: String(rawPaper.url || "").trim(),
    title: String(rawPaper.title || "").trim(),
    authors: String(rawPaper.authors || "").trim(),
    year: String(rawPaper.year || "").trim(),
    source: String(rawPaper.source || "Link").trim(),
    tags: Array.from(new Set(normalizedTags)),
    abstract: String(rawPaper.abstract || "").trim(),
    note: String(rawPaper.note || "").trim(),
    summary: String(rawPaper.summary || "").trim(),
    status: rawPaper.status === "archived" ? "archived" : "pending",
    createdAt: rawPaper.createdAt || new Date().toISOString(),
    archivedAt: rawPaper.archivedAt || null,
    metadataState: rawPaper.metadataState || "",
    metadataMessage: String(rawPaper.metadataMessage || "").trim(),
    metadataSource: String(rawPaper.metadataSource || "").trim(),
    metadataFetchedAt: rawPaper.metadataFetchedAt || null
  };
}

function normalizeTag(rawTag) {
  if (!rawTag) {
    return null;
  }

  const label = String(rawTag.label || "").trim();
  const id = slugify(rawTag.id || label);
  if (!label || !id) {
    return null;
  }

  return {
    id,
    label,
    color: normalizeHexColor(rawTag.color)
  };
}

function buildPaperFromForm() {
  const url = document.getElementById("paper-url").value.trim();
  const inferred = inferPaperData(url);
  const selectedTagIds = getSelectedTagIds(form);

  inferred.tags.forEach((tagLabel) => {
    const tag = ensureTagByLabel(tagLabel);
    if (tag && !selectedTagIds.includes(tag.id)) {
      selectedTagIds.push(tag.id);
    }
  });

  return {
    id: crypto.randomUUID(),
    url,
    title: valueOrFallback(document.getElementById("paper-title").value, inferred.title),
    authors: valueOrFallback(document.getElementById("paper-authors").value, inferred.authors),
    year: valueOrFallback(document.getElementById("paper-year").value, inferred.year),
    source: inferred.source,
    tags: Array.from(new Set(selectedTagIds)),
    abstract: document.getElementById("paper-abstract").value.trim(),
    note: document.getElementById("paper-note").value.trim(),
    summary: "",
    status: "pending",
    createdAt: new Date().toISOString(),
    archivedAt: null,
    metadataState: "",
    metadataMessage: "",
    metadataSource: "",
    metadataFetchedAt: null
  };
}

function inferPaperData(url) {
  const fallback = {
    title: "",
    authors: "",
    year: "",
    source: "Link",
    tags: []
  };

  if (!url) {
    return fallback;
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(url);
  } catch {
    return fallback;
  }

  const host = parsedUrl.hostname.replace(/^www\./, "");
  const pathname = parsedUrl.pathname;

  if (host.includes("arxiv.org")) {
    const match = pathname.match(/\/(abs|pdf)\/([^/]+?)(\.pdf)?$/i);
    const paperId = match?.[2] || "unknown";
    return {
      title: `arXiv ${paperId}`,
      authors: "",
      year: inferYearFromId(paperId),
      source: "arXiv",
      tags: ["arXiv"]
    };
  }

  if (host.includes("doi.org")) {
    const doi = pathname.replace(/^\/+/, "");
    return {
      title: doi ? `DOI ${doi}` : "",
      authors: "",
      year: "",
      source: "DOI",
      tags: ["DOI"]
    };
  }

  if (pathname.endsWith(".pdf")) {
    const filename = pathname.split("/").pop()?.replace(/\.pdf$/i, "") || "paper";
    return {
      title: prettifySlug(filename),
      authors: "",
      year: extractYear(`${host}${pathname}`),
      source: "PDF",
      tags: ["PDF"]
    };
  }

  return {
    title: prettifySlug(pathname.split("/").filter(Boolean).pop() || host),
    authors: "",
    year: extractYear(`${host}${pathname}`),
    source: host,
    tags: []
  };
}

async function fetchMetadataForUrl(url) {
  if (location.protocol === "file:") {
    const inferred = inferPaperData(url);
    return {
      ok: false,
      message: "当前是直接打开文件模式，已用链接规则生成基础信息；如果想抓真实题目、作者和摘要，再启动本地服务即可。",
      metadata: {
        title: inferred.title,
        authors: inferred.authors,
        year: inferred.year,
        abstract: "",
        primarySource: inferred.source,
        sourceLabel: "本地离线模式",
        suggestedTags: inferred.tags
      }
    };
  }

  const response = await fetch(`/api/metadata?url=${encodeURIComponent(url)}`);
  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(payload?.message || `抓取失败（HTTP ${response.status}）`);
  }

  if (!payload || !payload.metadata) {
    throw new Error("元数据接口没有返回有效内容。");
  }

  return payload;
}

function applyMetadataToPaper(paper, metadata) {
  paper.title = metadata.title || paper.title;
  paper.authors = metadata.authors || paper.authors;
  paper.year = metadata.year || paper.year;
  paper.abstract = metadata.abstract || paper.abstract;
  paper.source = metadata.primarySource || paper.source;

  if (Array.isArray(metadata.suggestedTags)) {
    metadata.suggestedTags.forEach((tagLabel) => {
      const tag = ensureTagByLabel(tagLabel);
      if (tag && !paper.tags.includes(tag.id)) {
        paper.tags.push(tag.id);
      }
    });
  }
}

function hydrateComposer(metadata) {
  document.getElementById("paper-title").value = metadata.title || document.getElementById("paper-title").value;
  document.getElementById("paper-authors").value = metadata.authors || document.getElementById("paper-authors").value;
  document.getElementById("paper-year").value = metadata.year || document.getElementById("paper-year").value;
  document.getElementById("paper-abstract").value = metadata.abstract || document.getElementById("paper-abstract").value;

  const selected = new Set(getSelectedTagIds(form));
  metadata.suggestedTags?.forEach((tagLabel) => {
    const tag = ensureTagByLabel(tagLabel);
    if (tag) {
      selected.add(tag.id);
    }
  });
  form.dataset.selectedTags = Array.from(selected).join(",");
  syncHiddenTagsInput(form);
}

function render() {
  const pending = filterPapers(state.papers.filter((paper) => paper.status === "pending"));
  const archived = filterPapers(state.papers.filter((paper) => paper.status === "archived"));

  pendingCount.textContent = String(state.papers.filter((paper) => paper.status === "pending").length);
  archivedCount.textContent = String(state.papers.filter((paper) => paper.status === "archived").length);

  renderFilters();
  renderTagLibrary();
  renderTagPicker(composerTagPicker, getSelectedTagIds(form), "composer");
  renderList(pendingList, pending, false);
  renderList(archivedList, archived, true);
  syncHiddenTagsInput(form);
  updateServerHint();
}

function renderTagLibrary() {
  tagLibrary.innerHTML = "";

  if (!state.tags.length) {
    const helper = document.createElement("div");
    helper.className = "picker-helper";
    helper.textContent = "还没有标签，先创建一个。";
    tagLibrary.appendChild(helper);
    return;
  }

  state.tags.forEach((tag) => {
    const item = document.createElement("div");
    item.className = "tag-library-item";
    item.style.setProperty("--tag-color", tag.color);

    const name = document.createElement("span");
    name.className = "tag-library-name";
    name.textContent = tag.label;

    const button = document.createElement("button");
    button.type = "button";
    button.className = "tag-delete-btn";
    button.dataset.deleteTag = tag.id;
    button.setAttribute("aria-label", `删除标签 ${tag.label}`);
    button.textContent = "×";

    item.append(name, button);
    tagLibrary.appendChild(item);
  });
}

function renderFilters() {
  filterBar.innerHTML = "";

  const allButton = document.createElement("button");
  allButton.type = "button";
  allButton.className = `filter-chip ${state.activeFilterTagIds.length ? "" : "active"}`.trim();
  allButton.dataset.filterTag = "__all__";
  allButton.textContent = "全部";
  filterBar.appendChild(allButton);

  state.tags.forEach((tag) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `filter-chip ${state.activeFilterTagIds.includes(tag.id) ? "active" : ""}`.trim();
    button.dataset.filterTag = tag.id;
    button.textContent = tag.label;
    button.style.setProperty("--tag-color", tag.color);
    filterBar.appendChild(button);
  });

  filterSummary.textContent = state.activeFilterTagIds.length
    ? `当前按 ${state.activeFilterTagIds.map((tagId) => getTagById(tagId)?.label || tagId).join(" + ")} 筛选`
    : "可按标签筛选待阅读和已归档论文";
}

function renderList(container, papers, isArchived) {
  container.innerHTML = "";

  if (!papers.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = isArchived
      ? "当前筛选条件下没有已归档论文。"
      : "当前筛选条件下没有待阅读论文。";
    container.appendChild(empty);
    return;
  }

  papers.forEach((paper) => {
    const fragment = template.content.cloneNode(true);
    const card = fragment.querySelector(".paper-card");
    card.dataset.paperId = paper.id;
    if (isArchived) {
      card.classList.add("archived");
    }

    fragment.querySelector(".source-badge").textContent = paper.source || "Link";
    fragment.querySelector(".paper-year").textContent = paper.year || "年份待补";
    fragment.querySelector(".paper-title").textContent = paper.title || "未命名论文";
    fragment.querySelector(".paper-authors").textContent = paper.authors || "作者待补";

    const linkEl = fragment.querySelector(".paper-link");
    linkEl.href = paper.url;
    linkEl.textContent = paper.url;

    const metadataLine = fragment.querySelector(".metadata-line");
    metadataLine.textContent = buildMetadataLine(paper);

    const tagsEl = fragment.querySelector(".tag-list");
    renderTagChips(tagsEl, paper.tags);

    const abstractEl = fragment.querySelector(".paper-abstract");
    abstractEl.innerHTML = paper.abstract ? escapeHtml(paper.abstract) : "摘要暂未抓取或尚未填写。";

    const formEl = fragment.querySelector(".card-form");
    formEl.dataset.selectedTags = paper.tags.join(",");
    formEl.elements.title.value = paper.title;
    formEl.elements.authors.value = paper.authors;
    formEl.elements.year.value = paper.year;
    formEl.elements.tags.value = paper.tags.join(",");
    formEl.elements.abstract.value = paper.abstract;
    formEl.elements.note.value = paper.note;
    formEl.elements.summary.value = paper.summary;

    const pickerHost = fragment.querySelector(".tag-picker-host");
    renderTagPicker(pickerHost, paper.tags, `card-${paper.id}`);

    const actions = fragment.querySelector(".paper-actions");
    actions.appendChild(makeActionButton(isArchived ? "移回待读" : "归档", "status-btn", isArchived ? "restore" : "archive"));
    actions.appendChild(makeActionButton("删除", "status-btn danger-btn", "delete"));

    const cardStatus = fragment.querySelector(".card-status");
    setStatus(cardStatus, paper.metadataMessage || "等待操作。", paper.metadataState === "success" ? "success" : paper.metadataState === "error" ? "error" : "");

    if (paper.note) {
      const note = document.createElement("div");
      note.className = "archived-note";
      note.innerHTML = `<strong>笔记</strong><div>${escapeHtml(paper.note)}</div>`;
      card.appendChild(note);
    }

    if (isArchived && paper.summary) {
      const summary = document.createElement("div");
      summary.className = "archived-summary";
      summary.innerHTML = `<strong>总结</strong><div>${escapeHtml(paper.summary)}</div>`;
      card.appendChild(summary);
    }

    container.appendChild(fragment);
  });
}

function renderTagChips(container, tagIds) {
  container.innerHTML = "";

  if (!tagIds.length) {
    const chip = document.createElement("span");
    chip.className = "tag";
    chip.textContent = "未分类";
    container.appendChild(chip);
    return;
  }

  tagIds.forEach((tagId) => {
    const tag = getTagById(tagId);
    const chip = document.createElement("span");
    chip.className = "tag";
    chip.textContent = tag?.label || tagId;
    chip.style.setProperty("--tag-color", tag?.color || DEFAULT_TAG_COLOR);
    container.appendChild(chip);
  });
}

function renderTagPicker(container, selectedTagIds, scopeKey) {
  container.innerHTML = "";
  container.dataset.scopeKey = scopeKey;

  if (!state.tags.length) {
    const helper = document.createElement("div");
    helper.className = "picker-helper";
    helper.textContent = "先创建一个标签，再分配给论文。";
    container.appendChild(helper);
    return;
  }

  const dropdown = document.createElement("details");
  dropdown.className = "tag-dropdown";

  const summary = document.createElement("summary");
  summary.className = "tag-dropdown-toggle";

  const summaryContent = document.createElement("div");
  summaryContent.className = "tag-dropdown-summary";

  if (!selectedTagIds.length) {
    const placeholder = document.createElement("span");
    placeholder.className = "tag-dropdown-placeholder";
    placeholder.textContent = "选择标签";
    summaryContent.appendChild(placeholder);
  } else {
    selectedTagIds.forEach((tagId) => {
      const tag = getTagById(tagId);
      const chip = document.createElement("span");
      chip.className = "tag";
      chip.textContent = tag?.label || tagId;
      chip.style.setProperty("--tag-color", tag?.color || DEFAULT_TAG_COLOR);
      summaryContent.appendChild(chip);
    });
  }

  summary.appendChild(summaryContent);

  const panel = document.createElement("div");
  panel.className = "tag-dropdown-panel";

  const hint = document.createElement("p");
  hint.className = "tag-dropdown-hint";
  hint.textContent = "可多选，点击标签即可切换。";
  panel.appendChild(hint);

  const options = document.createElement("div");
  options.className = "tag-dropdown-options";

  state.tags.forEach((tag) => {
    const label = document.createElement("label");
    label.className = "tag-option";
    label.style.setProperty("--tag-color", tag.color);

    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = tag.id;
    input.checked = selectedTagIds.includes(tag.id);
    input.dataset.tagPicker = "true";

    const text = document.createElement("span");
    text.textContent = tag.label;

    label.append(input, text);
    options.appendChild(label);
  });

  panel.appendChild(options);
  dropdown.append(summary, panel);
  container.appendChild(dropdown);
}

function filterPapers(papers) {
  if (!state.activeFilterTagIds.length) {
    return papers;
  }

  return papers.filter((paper) => state.activeFilterTagIds.every((tagId) => paper.tags.includes(tagId)));
}

function makeActionButton(label, className, action) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.dataset.action = action;
  button.textContent = label;
  return button;
}

function syncHiddenTagsInput(ownerForm) {
  const selected = getSelectedTagIds(ownerForm);
  const hiddenInput = ownerForm.querySelector("input[name='tags']");
  if (hiddenInput) {
    hiddenInput.value = selected.join(",");
  }
}

function getSelectedTagIds(ownerForm) {
  return String(ownerForm.dataset.selectedTags || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function createTag(label, color) {
  if (!label) {
    return null;
  }

  const existing = state.tags.find((tag) => tag.label.toLowerCase() === label.toLowerCase());
  if (existing) {
    return existing;
  }

  const tag = normalizeTag({
    id: slugify(label),
    label,
    color
  });

  if (!tag) {
    return null;
  }

  state.tags.push(tag);
  state.tags.sort((a, b) => a.label.localeCompare(b.label, "zh-CN"));
  return tag;
}

function deleteTag(tagId) {
  state.tags = state.tags.filter((tag) => tag.id !== tagId);
  state.activeFilterTagIds = state.activeFilterTagIds.filter((id) => id !== tagId);

  if (getSelectedTagIds(form).includes(tagId)) {
    form.dataset.selectedTags = getSelectedTagIds(form).filter((id) => id !== tagId).join(",");
  }

  state.papers.forEach((paper) => {
    paper.tags = paper.tags.filter((id) => id !== tagId);
  });
}

function ensureTagByLabel(label) {
  const trimmed = String(label || "").trim();
  if (!trimmed) {
    return null;
  }

  const existing = state.tags.find((tag) => tag.label.toLowerCase() === trimmed.toLowerCase());
  if (existing) {
    return existing;
  }

  return createTag(trimmed, DEFAULT_TAG_COLOR);
}

function getTagById(tagId) {
  return state.tags.find((tag) => tag.id === tagId) || null;
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function setStatus(target, message, stateClass = "") {
  target.textContent = message;
  target.classList.remove("success", "error");
  if (stateClass) {
    target.classList.add(stateClass);
  }
}

function setLoadingState(isLoading) {
  submitButton.disabled = isLoading;
  autofillButton.disabled = isLoading;
}

function resetComposer() {
  form.reset();
  form.dataset.selectedTags = "";
  newTagColorInput.value = DEFAULT_TAG_COLOR;
  composerTagHidden.value = "";
  renderTagPicker(composerTagPicker, [], "composer");
}

function handlePointerMove(event) {
  if (!cursorGlow) {
    return;
  }

  cursorGlow.style.opacity = "1";
  cursorGlow.style.left = `${event.clientX}px`;
  cursorGlow.style.top = `${event.clientY}px`;
}

function handlePointerLeave() {
  if (!cursorGlow) {
    return;
  }

  cursorGlow.style.opacity = "0";
}

function buildMetadataLine(paper) {
  const parts = [];
  if (paper.metadataSource) {
    parts.push(`抓取来源：${paper.metadataSource}`);
  }
  if (paper.metadataFetchedAt) {
    parts.push(`更新时间：${new Date(paper.metadataFetchedAt).toLocaleString("zh-CN")}`);
  }
  return parts.length ? parts.join(" · ") : "尚未抓取元数据";
}

function updateServerHint() {
  if (location.protocol === "file:") {
    serverHint.classList.add("warning");
    serverHint.textContent = "你现在可以直接使用这个工具，列表、标签、归档和笔记都会正常保存；只是元数据抓取会降级成链接推断。想抓真实题目、作者和摘要时，再运行 node server.js 并访问 http://localhost:8732。";
    return;
  }

  serverHint.classList.remove("warning");
  serverHint.textContent = "已连接本地服务，可使用 arXiv / Crossref / Semantic Scholar 自动抓取元数据。";
}

function normalizeLegacyTags(raw) {
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item || "").trim()).filter(Boolean);
  }

  return String(raw || "")
    .split(/[，,]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function inferYearFromId(arxivId) {
  const modernId = arxivId.match(/^(\d{2})(\d{2})\./);
  if (!modernId) {
    return "";
  }
  const year = Number(modernId[1]);
  return year >= 90 ? `19${year}` : `20${year}`;
}

function extractYear(text) {
  const match = text.match(/(19|20)\d{2}/);
  return match ? match[0] : "";
}

function prettifySlug(text) {
  return decodeURIComponent(text)
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function valueOrFallback(value, fallback) {
  const trimmed = String(value || "").trim();
  return trimmed || fallback || "";
}

function slugify(text) {
  return String(text || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function normalizeHexColor(color) {
  const raw = String(color || "").trim();
  if (/^#[0-9a-fA-F]{6}$/.test(raw)) {
    return raw;
  }
  return DEFAULT_TAG_COLOR;
}

function escapeHtml(text) {
  return String(text || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
    .replaceAll("\n", "<br>");
}
