function getProjectFromLocation() {
  return new URLSearchParams(window.location.search).get("project")?.trim() || "";
}

const AUTOSAVE_DELAY_MS = 500;
const initialProjectFromLocation = getProjectFromLocation();

const state = {
  token: localStorage.getItem("varsApiToken") || "",
  currentProject: initialProjectFromLocation,
  projects: [],
};

const projectList = document.getElementById("projectList");
const projectInput = document.getElementById("projectInput");
const createProjectBtn = document.getElementById("createProjectBtn");
const homeBtn = document.getElementById("homeBtn");
const logoutBtn = document.getElementById("logoutBtn");
const sidebar = document.getElementById("sidebar");
const sidebarToggleBtn = document.getElementById("sidebarToggleBtn");
const loginCard = document.getElementById("loginCard");
const editorCard = document.getElementById("editorCard");
const authTitle = document.getElementById("authTitle");
const authDescription = document.getElementById("authDescription");
const passwordLabel = document.getElementById("passwordLabel");
const tokenInput = document.getElementById("tokenInput");
const confirmField = document.getElementById("confirmField");
const confirmInput = document.getElementById("confirmInput");
const loginBtn = document.getElementById("loginBtn");
const loginError = document.getElementById("loginError");
const currentProject = document.getElementById("currentProject");
const publicUrlMeta = document.getElementById("publicUrlMeta");
const publicUrl = document.getElementById("publicUrl");
const copyPublicUrlBtn = document.getElementById("copyPublicUrlBtn");
const homeIntro = document.getElementById("homeIntro");
const importJsonBtn = document.getElementById("importJsonBtn");
const addVarBtn = document.getElementById("addVarBtn");
const statusBox = document.getElementById("status");
const editorGrid = document.getElementById("editorGrid");
const rows = document.getElementById("rows");
const rowTemplate = document.getElementById("rowTemplate");
const jsonPreview = document.getElementById("jsonPreview");
const importModal = document.getElementById("importModal");
const importModalCloseBtn = document.getElementById("importModalCloseBtn");
const importModalCancelBtn = document.getElementById("importModalCancelBtn");
const importModalApplyBtn = document.getElementById("importModalApplyBtn");
const importJsonInput = document.getElementById("importJsonInput");
const importModalError = document.getElementById("importModalError");
const deleteVariableModal = document.getElementById("deleteVariableModal");
const deleteVariableModalText = document.getElementById("deleteVariableModalText");
const deleteVariableModalCloseBtn = document.getElementById("deleteVariableModalCloseBtn");
const deleteVariableModalCancelBtn = document.getElementById("deleteVariableModalCancelBtn");
const deleteVariableModalConfirmBtn = document.getElementById("deleteVariableModalConfirmBtn");
const footerYear = document.getElementById("footerYear");
const themeIconBtn = document.getElementById("themeIconBtn");
const themeAutoBtn = document.getElementById("themeAutoBtn");
const listEditorModeGroup = document.getElementById("listEditorModeGroup");
const listEditorTextModeBtn = document.getElementById("listEditorTextModeBtn");
const listEditorBlocksModeBtn = document.getElementById("listEditorBlocksModeBtn");
const themeMediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
const HOME_INTRO_MARKDOWN = `
## Start Here

This page manages project variables and saves them automatically.

- Select an existing project on the left
- Type a project name and use \`Create\`
- Edit variables visually by name, type and value
- Import raw JSON with **Import JSON**

### Notes

- Every change is autosaved after 500ms
- Public JSON becomes available only for an opened project
- Home page stays empty until you choose a project
`.trim();
state.projectExists = false;
state.authConfigured = true;
state.authMode = "password";
state.themePreference = localStorage.getItem("varsApiThemePreference") || "auto";
state.listEditorMode = localStorage.getItem("varsApiListEditorMode") === "blocks" ? "blocks" : "text";
state.sidebarCollapsed = localStorage.getItem("varsApiSidebarCollapsed") === "true";
state.isProjectRenaming = false;
state.pendingProjectName = "";
state.autosaveTimer = null;
state.statusTimer = null;
state.saveInFlight = false;
state.saveQueued = false;
state.savedSnapshots = {};
state.pendingVariableDeleteRow = null;
state.draggedRow = null;
state.dragTargetRow = null;
state.dragTargetPosition = "";

function resolveTheme(preference) {
  if (preference === "auto") {
    return themeMediaQuery.matches ? "dark" : "light";
  }
  return preference;
}

function persistThemePreference() {
  localStorage.setItem("varsApiThemePreference", state.themePreference);
}

function setThemePreference(nextPreference) {
  state.themePreference = nextPreference;
  persistThemePreference();
  applyTheme();
}

function themeIconMarkup(name) {
  if (name === "sun") {
    return `
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="4.5"></circle>
        <path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"></path>
      </svg>
    `;
  }

  return `
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M14.5 2.8a8.9 8.9 0 1 0 6.7 13.9A9.6 9.6 0 0 1 14.5 2.8Z"></path>
    </svg>
  `;
}

function applyTheme() {
  const resolvedTheme = resolveTheme(state.themePreference);
  document.documentElement.dataset.theme = resolvedTheme;
  document.documentElement.style.colorScheme = resolvedTheme;
  const nextManualTheme = resolvedTheme === "dark" ? "light" : "dark";
  const nextIcon = nextManualTheme === "dark" ? "moon" : "sun";

  themeIconBtn.innerHTML = themeIconMarkup(nextIcon);
  themeIconBtn.setAttribute("aria-label", `Switch to ${nextManualTheme} theme`);
  themeIconBtn.title = `Switch to ${nextManualTheme} theme`;

  themeAutoBtn.classList.toggle("active", state.themePreference === "auto");
  themeAutoBtn.setAttribute("aria-pressed", String(state.themePreference === "auto"));
  if (state.themePreference === "auto") {
    themeAutoBtn.title = `Auto theme is on (${resolvedTheme})`;
  } else {
    themeAutoBtn.title = "Enable automatic theme";
  }
}

function applySidebarState() {
  document.documentElement.classList.toggle("sidebar-collapsed", state.sidebarCollapsed);
  document.body.classList.toggle("sidebar-collapsed", state.sidebarCollapsed);
  sidebar.setAttribute("aria-expanded", String(!state.sidebarCollapsed));
  sidebarToggleBtn.title = state.sidebarCollapsed ? "Show projects panel" : "Hide projects panel";
}

function renderAuthMode() {
  const isSetup = state.authConfigured === false;

  authTitle.textContent = isSetup ? "Create access password" : "Enter access password";
  passwordLabel.textContent = isSetup ? "New password" : "Password";
  tokenInput.placeholder = isSetup ? "new password" : "access password";
  tokenInput.autocomplete = isSetup ? "new-password" : "current-password";
  confirmField.classList.toggle("hidden", !isSetup);
  loginBtn.textContent = isSetup ? "Create password" : "Login";

  if (isSetup) {
    authDescription.textContent =
      "Set the password for this service. It is stored on the server only as a secure hash.";
    return;
  }

  if (state.authMode === "env") {
    authDescription.innerHTML =
      'Use the password configured in <code>AUTH_TOKEN</code>. This service accepts a single password without usernames.';
    return;
  }

  authDescription.textContent =
    "Use the password you created for this service. The server stores only its hash.";
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function renderMarkdownInline(text) {
  return escapeHtml(text)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
}

function renderMarkdown(markdown) {
  const lines = markdown.split("\n");
  const blocks = [];
  let paragraph = [];
  let listItems = [];

  function flushParagraph() {
    if (!paragraph.length) {
      return;
    }
    blocks.push(`<p>${renderMarkdownInline(paragraph.join(" "))}</p>`);
    paragraph = [];
  }

  function flushList() {
    if (!listItems.length) {
      return;
    }
    blocks.push(`<ul>${listItems.map((item) => `<li>${renderMarkdownInline(item)}</li>`).join("")}</ul>`);
    listItems = [];
  }

  for (const line of lines) {
    const trimmed = line.trim();

    if (!trimmed) {
      flushParagraph();
      flushList();
      continue;
    }

    if (trimmed.startsWith("## ")) {
      flushParagraph();
      flushList();
      blocks.push(`<h3>${renderMarkdownInline(trimmed.slice(3))}</h3>`);
      continue;
    }

    if (trimmed.startsWith("### ")) {
      flushParagraph();
      flushList();
      blocks.push(`<h4>${renderMarkdownInline(trimmed.slice(4))}</h4>`);
      continue;
    }

    if (trimmed.startsWith("- ")) {
      flushParagraph();
      listItems.push(trimmed.slice(2));
      continue;
    }

    flushList();
    paragraph.push(trimmed);
  }

  flushParagraph();
  flushList();
  return blocks.join("");
}

function applyEditorState() {
  const hasProject = Boolean(state.currentProject);
  publicUrlMeta.hidden = !hasProject;
  publicUrlMeta.classList.toggle("hidden", !hasProject);
  editorGrid.classList.toggle("hidden", !hasProject);
  homeIntro.classList.toggle("hidden", hasProject);
}

function clearStatusTimer() {
  if (state.statusTimer) {
    window.clearTimeout(state.statusTimer);
    state.statusTimer = null;
  }
}

function setStatus(message, kind = "info") {
  clearStatusTimer();
  statusBox.textContent = message;
  statusBox.className = `status ${kind}`;

  if (kind === "info" || kind === "success") {
    state.statusTimer = window.setTimeout(() => {
      clearStatus();
    }, 2200);
  }
}

function clearStatus() {
  clearStatusTimer();
  statusBox.textContent = "";
  statusBox.className = "status hidden";
}

function setPreview(content, isError = false) {
  if (!jsonPreview) {
    return;
  }
  jsonPreview.textContent = content;
  jsonPreview.classList.toggle("invalid", isError);
}

function normalizeErrorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const input = document.createElement("textarea");
  input.value = text;
  input.setAttribute("readonly", "");
  input.style.position = "absolute";
  input.style.left = "-9999px";
  document.body.appendChild(input);
  input.select();

  try {
    document.execCommand("copy");
  } finally {
    input.remove();
  }
}

function serializeProjectSnapshot(projectData) {
  return JSON.stringify({
    content: projectData?.content || {},
    comments: projectData?.comments || {},
  });
}

function savedSnapshotFor(project) {
  return state.savedSnapshots[project] || "";
}

function rememberProjectContent(project, content, comments = {}) {
  if (!project) {
    return;
  }
  state.savedSnapshots[project] = serializeProjectSnapshot({
    content: content || {},
    comments: comments || {},
  });
}

function forgetProjectContent(project) {
  if (!project) {
    return;
  }
  delete state.savedSnapshots[project];
}

function cancelAutosave() {
  if (state.autosaveTimer) {
    window.clearTimeout(state.autosaveTimer);
    state.autosaveTimer = null;
  }
}

function handleEditorMutation(options = {}) {
  const { immediateAutosave = false } = options;
  clearStatus();
  updateActionButtons();
  refreshPreview();
  scheduleAutosave({ immediate: immediateAutosave });
}

function scheduleAutosave(options = {}) {
  const { immediate = false } = options;
  if (!state.currentProject) {
    return;
  }

  cancelAutosave();
  state.autosaveTimer = window.setTimeout(() => {
    runAutosave().catch((error) => {
      setStatus(normalizeErrorMessage(error), "error");
    });
  }, immediate ? 0 : AUTOSAVE_DELAY_MS);
}

async function persistProjectContent(options = {}) {
  const {
    project = state.currentProject,
    projectData = null,
    content = null,
    comments = null,
    successMessage = "Saved",
    savingMessage = null,
    skipIfUnchanged = false,
  } = options;

  if (!project) {
    throw new Error("Open or create a project first");
  }

  const resolvedProjectData = projectData ?? buildProjectDocument();
  const nextProjectData = {
    content: content ?? resolvedProjectData.content,
    comments: comments ?? resolvedProjectData.comments,
  };
  const nextSnapshot = serializeProjectSnapshot(nextProjectData);

  if (skipIfUnchanged && nextSnapshot === savedSnapshotFor(project)) {
    return { changed: false, snapshot: nextSnapshot };
  }

  if (savingMessage) {
    setStatus(savingMessage, "info");
  }

  await api(`/api/v1/projects/${encodeURIComponent(project)}`, {
    method: "PUT",
    headers: authHeaders(),
    body: JSON.stringify(nextProjectData),
  });

  state.projectExists = true;
  rememberProjectContent(project, nextProjectData.content, nextProjectData.comments);

  if (successMessage) {
    setStatus(successMessage, "success");
  }

  return { changed: true, snapshot: nextSnapshot };
}

async function runAutosave() {
  state.autosaveTimer = null;
  if (!state.currentProject) {
    return;
  }

  let projectData;
  try {
    projectData = buildProjectDocument();
  } catch (error) {
    setStatus(normalizeErrorMessage(error), "error");
    refreshPreview();
    return;
  }

  const project = state.currentProject;
  if (serializeProjectSnapshot(projectData) === savedSnapshotFor(project)) {
    return;
  }

  if (state.saveInFlight) {
    state.saveQueued = true;
    return;
  }

  state.saveInFlight = true;
  try {
    await persistProjectContent({
      project,
      projectData,
      savingMessage: "Autosaving...",
      successMessage: "Autosaved",
      skipIfUnchanged: true,
    });
  } catch (error) {
    if (state.currentProject === project) {
      setStatus(normalizeErrorMessage(error), "error");
    }
  } finally {
    state.saveInFlight = false;
    if (state.saveQueued) {
      state.saveQueued = false;
      scheduleAutosave({ immediate: true });
    }
  }
}

function persistCurrentProjectSelection() {
  if (state.currentProject) {
    localStorage.setItem("varsApiCurrentProject", state.currentProject);
    return;
  }

  localStorage.removeItem("varsApiCurrentProject");
}

function syncProjectUrl() {
  const url = new URL(window.location.href);

  if (state.currentProject) {
    url.searchParams.set("project", state.currentProject);
  } else {
    url.searchParams.delete("project");
  }

  const nextUrl = `${url.pathname}${url.search}${url.hash}`;
  const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;

  if (nextUrl !== currentUrl) {
    window.history.replaceState({ project: state.currentProject || null }, "", nextUrl);
  }
}

function resetCurrentProjectState() {
  cancelAutosave();
  state.saveQueued = false;
  state.currentProject = "";
  persistCurrentProjectSelection();
  state.projectExists = false;
  state.isProjectRenaming = false;
  state.pendingProjectName = "";
  renderProjects();
  updateProjectMeta();
  loadRowsFromContent({}, {});
  showEditor();
}

async function handleHomeClick() {
  if (state.currentProject) {
    cancelAutosave();
    state.saveQueued = false;

    try {
      await persistProjectContent({
        successMessage: null,
        savingMessage: null,
        skipIfUnchanged: true,
      });
    } catch (error) {
      setStatus(normalizeErrorMessage(error), "error");
      refreshPreview();
      return;
    }
  }

  clearStatus();
  resetCurrentProjectState();
}

async function handleCopyPublicUrl() {
  if (!state.currentProject || !publicUrl.href || publicUrl.href === "#") {
    return;
  }

  try {
    await copyText(publicUrl.href);
    setStatus("Link copied", "success");
  } catch (error) {
    setStatus(normalizeErrorMessage(error), "error");
  }
}

function authHeaders() {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${state.token}`,
  };
}

async function api(path, options = {}) {
  const response = await fetch(path, options);
  if (response.status === 401) {
    logout();
    throw new Error("Unauthorized");
  }

  if (!response.ok) {
    let detail = response.statusText;
    try {
      const payload = await response.json();
      detail = payload.detail || JSON.stringify(payload);
    } catch (_) {
      // keep status text
    }
    throw new Error(detail);
  }

  return response.json();
}

async function loadAuthStatus() {
  const payload = await api("/api/v1/auth/status");
  state.authConfigured = Boolean(payload.configured);
  state.authMode = payload.mode || (state.authConfigured ? "password" : "setup");
  renderAuthMode();
  return payload;
}

function logout() {
  cancelAutosave();
  clearStatus();
  closeImportModal();
  localStorage.removeItem("varsApiToken");
  state.token = "";
  state.projects = [];
  state.currentProject = "";
  state.projectExists = false;
  state.isProjectRenaming = false;
  state.pendingProjectName = "";
  projectList.innerHTML = "";
  projectInput.value = "";
  rows.innerHTML = "";
  tokenInput.value = "";
  confirmInput.value = "";
  persistCurrentProjectSelection();
  updateProjectMeta();
  showLogin();
}

function showLogin() {
  renderAuthMode();
  document.documentElement.classList.add("auth-screen");
  document.body.classList.add("auth-screen");
  loginCard.classList.remove("hidden");
  editorCard.classList.add("hidden");
  clearLoginError();
}

function showEditor() {
  document.documentElement.classList.remove("auth-screen");
  document.body.classList.remove("auth-screen");
  loginCard.classList.add("hidden");
  editorCard.classList.remove("hidden");
  applyEditorState();
}

function updateActionButtons() {
  const hasProject = Boolean(state.currentProject);
  const hasListVariables = Array.from(rows.querySelectorAll(".type-input")).some((input) => input.value === "list");
  importJsonBtn.disabled = !hasProject;
  importJsonBtn.classList.toggle("hidden", !hasProject);
  listEditorModeGroup.classList.toggle("hidden", !hasProject || !hasListVariables);
  addVarBtn.disabled = !hasProject;
}

function focusInlineProjectEditor() {
  const input = document.querySelector(".project-inline-input");
  if (!input) {
    return;
  }
  input.focus();
  input.select();
}

function clearLoginError() {
  loginError.textContent = "";
  loginError.classList.add("hidden");
}

function setLoginError(message) {
  loginError.textContent = message;
  loginError.classList.remove("hidden");
}

function clearImportError() {
  importModalError.textContent = "";
  importModalError.classList.add("hidden");
}

function syncModalState() {
  const hasOpenModal =
    !importModal.classList.contains("hidden") || !deleteVariableModal.classList.contains("hidden");
  document.body.classList.toggle("modal-open", hasOpenModal);
}

function setImportError(message) {
  importModalError.textContent = message;
  importModalError.classList.remove("hidden");
}

function closeImportModal() {
  importModal.classList.add("hidden");
  syncModalState();
  clearImportError();
}

function openImportModal() {
  if (!state.currentProject) {
    setStatus("Open or create a project first", "error");
    return;
  }

  clearImportError();
  importJsonInput.value = "";
  importModal.classList.remove("hidden");
  syncModalState();
  requestAnimationFrame(() => {
    importJsonInput.focus();
  });
}

function closeDeleteVariableModal() {
  deleteVariableModal.classList.add("hidden");
  deleteVariableModalText.textContent = "This variable will be removed from the current project.";
  state.pendingVariableDeleteRow = null;
  syncModalState();
}

function openDeleteVariableModal(row) {
  const variableName = row.querySelector(".name-input")?.value.trim();
  state.pendingVariableDeleteRow = row;
  deleteVariableModalText.textContent = variableName
    ? `Variable "${variableName}" will be removed from the current project.`
    : "This variable will be removed from the current project.";
  deleteVariableModal.classList.remove("hidden");
  syncModalState();
  requestAnimationFrame(() => {
    deleteVariableModalConfirmBtn.focus();
  });
}

function confirmDeleteVariable() {
  const row = state.pendingVariableDeleteRow;
  closeDeleteVariableModal();

  if (!row || !row.isConnected) {
    return;
  }

  row.remove();
  if (!rows.children.length) {
    addRow();
  }
  handleEditorMutation();
}

function handleImportJson() {
  const raw = importJsonInput.value.trim();
  if (!raw) {
    setImportError("Paste a JSON object first");
    return;
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    setImportError(`Invalid JSON: ${message}`);
    return;
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    setImportError("JSON must be an object");
    return;
  }

  clearImportError();
  loadRowsFromContent(parsed, {});
  closeImportModal();
  handleEditorMutation({ immediateAutosave: true });
}

async function handleProjectEditAction() {
  if (state.isProjectRenaming) {
    await handleRename();
    return;
  }

  state.isProjectRenaming = true;
  state.pendingProjectName = state.currentProject;
  renderProjects();
  requestAnimationFrame(() => {
    focusInlineProjectEditor();
  });
}

function projectActionIcon(name) {
  if (name === "check") {
    return `
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 12.5l4.2 4.2L19 7"></path>
      </svg>
    `;
  }

  if (name === "trash") {
    return `
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M7 7l10 10M17 7 7 17"></path>
      </svg>
    `;
  }

  return `
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 20l4.2-1 9.6-9.6a1.9 1.9 0 0 0 0-2.7l-.5-.5a1.9 1.9 0 0 0-2.7 0L5 15.8 4 20Z"></path>
      <path d="M13.5 7.5l3 3"></path>
    </svg>
  `;
}

function renderProjects() {
  projectList.innerHTML = "";

  state.projects.forEach((project) => {
    const isActive = project === state.currentProject;
    const item = document.createElement("div");
    item.className = isActive ? "project-item active" : "project-item";

    if (isActive) {
      const card = document.createElement("div");
      card.className = "project-active-card";

      if (state.isProjectRenaming) {
        const input = document.createElement("input");
        input.type = "text";
        input.className = "project-inline-input";
        input.value = state.pendingProjectName || project;
        input.placeholder = "project-name";
        input.addEventListener("input", (event) => {
          state.pendingProjectName = event.target.value;
        });
        input.addEventListener("keydown", async (event) => {
          if (event.key === "Enter") {
            await handleRename();
          }
          if (event.key === "Escape") {
            state.isProjectRenaming = false;
            state.pendingProjectName = state.currentProject;
            renderProjects();
          }
        });
        card.appendChild(input);
      } else {
        const label = document.createElement("div");
        label.className = "project-active-name";
        label.textContent = project;
        card.appendChild(label);
      }

      item.appendChild(card);

      const actions = document.createElement("div");
      actions.className = "project-item-actions";

      const primaryActionBtn = document.createElement("button");
      primaryActionBtn.type = "button";
      primaryActionBtn.className = "project-action-btn";
      primaryActionBtn.innerHTML = projectActionIcon(state.isProjectRenaming ? "check" : "pencil");
      primaryActionBtn.title = state.isProjectRenaming ? "Save project name" : "Rename project";
      primaryActionBtn.setAttribute(
        "aria-label",
        state.isProjectRenaming ? "Save project name" : "Rename project"
      );
      primaryActionBtn.addEventListener("click", async (event) => {
        event.stopPropagation();
        await handleProjectEditAction();
      });

      const deleteBtn = document.createElement("button");
      deleteBtn.type = "button";
      deleteBtn.className = "project-action-btn danger";
      deleteBtn.innerHTML = projectActionIcon("trash");
      deleteBtn.title = "Delete project";
      deleteBtn.setAttribute("aria-label", "Delete project");
      deleteBtn.addEventListener("click", async (event) => {
        event.stopPropagation();
        await handleDelete();
      });

      actions.appendChild(primaryActionBtn);
      actions.appendChild(deleteBtn);
      item.appendChild(actions);
    } else {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = project;
      button.className = "project-btn";
      button.addEventListener("click", () => loadProject(project));
      item.appendChild(button);
    }

    projectList.appendChild(item);
  });
}

function projectPublicPath(project) {
  return `/projects/${encodeURIComponent(project)}.json`;
}

function updateProjectMeta() {
  currentProject.textContent = state.currentProject || "Select a project";
  syncProjectUrl();

  if (state.currentProject) {
    publicUrl.textContent = `${window.location.origin}${projectPublicPath(state.currentProject)}`;
    publicUrl.href = projectPublicPath(state.currentProject);
  } else {
    publicUrl.textContent = "";
    publicUrl.removeAttribute("href");
  }

  applyEditorState();
  updateActionButtons();
}

function inferType(value) {
  if (Array.isArray(value)) {
    return value.every((item) => typeof item === "string") ? "list" : "json";
  }
  if (typeof value === "number") {
    return "number";
  }
  if (typeof value === "boolean") {
    return "boolean";
  }
  if (value && typeof value === "object") {
    return "json";
  }
  return "string";
}

function defaultValueForType(type) {
  if (type === "number") {
    return "";
  }
  if (type === "boolean") {
    return false;
  }
  if (type === "list") {
    return [""];
  }
  if (type === "json") {
    return {};
  }
  return "";
}

function normalizeListEditorMode(mode) {
  return mode === "blocks" ? "blocks" : "text";
}

function persistListEditorMode() {
  localStorage.setItem("varsApiListEditorMode", state.listEditorMode);
}

function applyListEditorModeControls() {
  const isTextMode = normalizeListEditorMode(state.listEditorMode) === "text";

  listEditorTextModeBtn.classList.toggle("active", isTextMode);
  listEditorTextModeBtn.setAttribute("aria-pressed", String(isTextMode));

  listEditorBlocksModeBtn.classList.toggle("active", !isTextMode);
  listEditorBlocksModeBtn.setAttribute("aria-pressed", String(!isTextMode));
}

function compactListSignature(raw) {
  return String(raw).replace(/\s+/g, "");
}

function splitListChunks(raw) {
  return String(raw)
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function formatListText(values) {
  return values.join(",\n");
}

function normalizeListText(raw) {
  return formatListText(splitListChunks(raw));
}

function getListTextValidationMessage(raw) {
  const trimmed = String(raw).trim();
  if (!trimmed) {
    return "";
  }

  if (compactListSignature(trimmed) === compactListSignature(normalizeListText(trimmed))) {
    return getListItemsValidationMessage(splitListChunks(trimmed));
  }

  return "Use commas between list items. The last item must not end with a comma.";
}

function findDuplicateListItems(values) {
  const seen = new Set();
  const duplicates = new Set();

  values.forEach((value) => {
    const normalized = String(value).trim();
    if (!normalized) {
      return;
    }

    if (seen.has(normalized)) {
      duplicates.add(normalized);
      return;
    }

    seen.add(normalized);
  });

  return Array.from(duplicates);
}

function getListItemsValidationMessage(values) {
  const duplicates = findDuplicateListItems(values);
  if (!duplicates.length) {
    return "";
  }

  return `Items must be unique within this list: ${duplicates.join(", ")}`;
}

function readListDraftValue(row) {
  const textarea = row.querySelector(".list-textarea");
  if (textarea) {
    return splitListChunks(textarea.value);
  }

  return Array.from(row.querySelectorAll(".list-value-input")).flatMap((input) =>
    splitListChunks(input.value)
  );
}

function rerenderListEditors() {
  Array.from(rows.querySelectorAll(".editor-row")).forEach((row) => {
    const typeInput = row.querySelector(".type-input");
    if (!typeInput || typeInput.value !== "list") {
      return;
    }

    renderValueEditor(row, "list", readListDraftValue(row));
  });
}

function setListEditorMode(mode) {
  const nextMode = normalizeListEditorMode(mode);
  if (state.listEditorMode === nextMode) {
    return;
  }

  state.listEditorMode = nextMode;
  persistListEditorMode();
  applyListEditorModeControls();
  rerenderListEditors();
  handleEditorMutation();
}

function setRowDragTarget(row, position = "") {
  if (state.dragTargetRow) {
    state.dragTargetRow.classList.remove("drag-target-before", "drag-target-after");
  }

  state.dragTargetRow = row;
  state.dragTargetPosition = row ? position : "";

  if (row && position) {
    row.classList.add(position === "before" ? "drag-target-before" : "drag-target-after");
  }
}

function clearRowDragState() {
  if (state.draggedRow) {
    state.draggedRow.classList.remove("is-dragging");
  }

  setRowDragTarget(null);
  state.draggedRow = null;
  rows.classList.remove("is-row-dragging");
}

function findRowDropTarget(clientY) {
  const rowList = Array.from(rows.querySelectorAll(".editor-row")).filter((row) => row !== state.draggedRow);
  if (!rowList.length) {
    return { row: null, position: "" };
  }

  for (const row of rowList) {
    const rect = row.getBoundingClientRect();
    const midpoint = rect.top + rect.height / 2;
    if (clientY < midpoint) {
      return { row, position: "before" };
    }
  }

  return { row: rowList[rowList.length - 1], position: "after" };
}

function reorderDraggedRow() {
  if (!state.draggedRow || !state.dragTargetRow || !state.dragTargetPosition) {
    return false;
  }

  const originalPrev = state.draggedRow.previousElementSibling;
  const originalNext = state.draggedRow.nextElementSibling;
  const reference =
    state.dragTargetPosition === "before"
      ? state.dragTargetRow
      : state.dragTargetRow.nextElementSibling;

  rows.insertBefore(state.draggedRow, reference);

  const moved =
    state.draggedRow.previousElementSibling !== originalPrev ||
    state.draggedRow.nextElementSibling !== originalNext;

  return moved;
}

function bindRowEvents(row) {
  const nameInput = row.querySelector(".name-input");
  const typeInput = row.querySelector(".type-input");
  const commentInput = row.querySelector(".comment-input");
  const dragHandleBtn = row.querySelector(".drag-handle-btn");
  const removeBtn = row.querySelector(".remove-btn");

  nameInput.addEventListener("input", () => {
    handleEditorMutation();
  });

  typeInput.addEventListener("change", () => {
    renderValueEditor(row, typeInput.value, defaultValueForType(typeInput.value));
    handleEditorMutation();
  });

  commentInput.addEventListener("input", () => {
    handleEditorMutation();
  });

  dragHandleBtn.addEventListener("dragstart", (event) => {
    state.draggedRow = row;
    row.classList.add("is-dragging");
    rows.classList.add("is-row-dragging");
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", row.querySelector(".name-input")?.value || "");

    try {
      event.dataTransfer.setDragImage(row, 24, 24);
    } catch (_) {
      // Browsers may reject custom drag images for some elements.
    }
  });

  dragHandleBtn.addEventListener("dragend", () => {
    clearRowDragState();
  });

  removeBtn.addEventListener("click", () => {
    openDeleteVariableModal(row);
  });
}

function createInput(type = "text", placeholder = "") {
  const input = document.createElement("input");
  input.type = type;
  input.placeholder = placeholder;
  input.className = "value-input";
  input.addEventListener("input", () => {
    handleEditorMutation();
  });
  return input;
}

rows.addEventListener("dragover", (event) => {
  if (!state.draggedRow) {
    return;
  }

  event.preventDefault();
  const { row, position } = findRowDropTarget(event.clientY);
  setRowDragTarget(row, position);
});

rows.addEventListener("drop", (event) => {
  if (!state.draggedRow) {
    return;
  }

  event.preventDefault();
  const moved = reorderDraggedRow();
  clearRowDragState();

  if (moved) {
    handleEditorMutation();
  }
});

function createTextarea(placeholder = "", rowsCount = 5) {
  const textarea = document.createElement("textarea");
  textarea.className = "value-textarea";
  textarea.placeholder = placeholder;
  textarea.rows = rowsCount;
  textarea.addEventListener("input", () => {
    handleEditorMutation();
  });
  return textarea;
}

function appendListItem(listItems, value = "", options = {}) {
  const itemRow = document.createElement("div");
  itemRow.className = "list-item-row";

  const input = createInput("text");
  input.classList.add("list-value-input");
  input.value = value;
  input.addEventListener("input", () => {
    options.onInputChange?.();
  });

  const removeBtn = document.createElement("button");
  removeBtn.type = "button";
  removeBtn.className = "ghost-btn";
  removeBtn.textContent = "Remove";
  removeBtn.addEventListener("click", () => {
    itemRow.remove();
    if (!listItems.children.length) {
      appendListItem(listItems, "", options);
    }
    options.onAfterRemove?.();
    handleEditorMutation();
  });

  itemRow.appendChild(input);
  itemRow.appendChild(removeBtn);
  listItems.appendChild(itemRow);
}

function updateRowHelper(row, type) {
  const helper = row.querySelector(".row-helper");
  const valueHelper = row.querySelector(".value-helper");
  const isList = type === "list";
  const isBlocksMode = normalizeListEditorMode(state.listEditorMode) === "blocks";

  row.classList.toggle("has-row-helper", isList);
  helper.classList.toggle("hidden", !isList);
  valueHelper.classList.toggle("hidden", !isList);
  helper.textContent = isList
    ? "Edit as a comma-separated list or switch modes from the header."
    : "";
  valueHelper.textContent = isList ? (isBlocksMode ? "Item blocks" : "Text editor") : "";
}

function renderValueEditor(row, type, value) {
  const host = row.querySelector(".value-editor");
  host.innerHTML = "";
  row.dataset.type = type;
  updateRowHelper(row, type);

  if (type === "string") {
    const input = createInput("text");
    input.value = value == null ? "" : String(value);
    host.appendChild(input);
    return;
  }

  if (type === "number") {
    const input = createInput("text");
    input.inputMode = "decimal";
    input.value = value == null ? "" : String(value);
    host.appendChild(input);
    return;
  }

  if (type === "boolean") {
    const select = document.createElement("select");
    select.className = "value-select";

    const trueOption = document.createElement("option");
    trueOption.value = "true";
    trueOption.textContent = "true";

    const falseOption = document.createElement("option");
    falseOption.value = "false";
    falseOption.textContent = "false";

    select.appendChild(trueOption);
    select.appendChild(falseOption);
    select.value = value ? "true" : "false";
    select.addEventListener("change", () => {
      handleEditorMutation();
    });

    host.appendChild(select);
    return;
  }

  if (type === "list") {
    const wrapper = document.createElement("div");
    wrapper.className = "list-editor";
    const isTextMode = normalizeListEditorMode(state.listEditorMode) === "text";
    const values = Array.isArray(value) ? value.map((item) => (item == null ? "" : String(item))) : [];

    const textarea = createTextarea("", 6);
    textarea.classList.add("list-textarea");
    const textEditorShell = document.createElement("div");
    textEditorShell.className = "list-text-editor-shell";

    const lineNumbers = document.createElement("div");
    lineNumbers.className = "list-line-numbers";

    const lineNumbersContent = document.createElement("div");
    lineNumbersContent.className = "list-line-numbers-content";
    lineNumbers.appendChild(lineNumbersContent);
    textEditorShell.appendChild(lineNumbers);
    textEditorShell.appendChild(textarea);

    const textSection = document.createElement("div");
    textSection.className = "list-mode-panel";
    textSection.appendChild(textEditorShell);

    const textValidation = document.createElement("p");
    textValidation.className = "list-validation hidden";
    textSection.appendChild(textValidation);

    const syncListTextLineNumbers = () => {
      const lineCount = Math.max(textarea.value.split("\n").length, 1);
      lineNumbersContent.innerHTML = Array.from(
        { length: lineCount },
        (_, index) => `<span>${index + 1}</span>`
      ).join("");
      lineNumbersContent.style.transform = `translateY(${-textarea.scrollTop}px)`;
    };

    const syncListTextValidation = () => {
      const message = getListTextValidationMessage(textarea.value);
      const hasError = Boolean(message);

      textarea.classList.toggle("input-invalid", hasError);
      textarea.classList.toggle("duplicate-invalid", hasError);
      textEditorShell.classList.toggle("input-invalid", hasError);
      textEditorShell.classList.toggle("duplicate-invalid", hasError);
      textValidation.classList.toggle("hidden", !hasError);
      textValidation.textContent = message;
    };

    if (isTextMode) {
      textarea.value = formatListText(values.filter(Boolean));
      textarea.addEventListener("input", () => {
        syncListTextLineNumbers();
        syncListTextValidation();
      });
      textarea.addEventListener("scroll", () => {
        syncListTextLineNumbers();
      });
      syncListTextLineNumbers();
      syncListTextValidation();
      wrapper.appendChild(textSection);
      host.appendChild(wrapper);
      return;
    }

    const listItems = document.createElement("div");
    listItems.className = "list-items";

    const blocksSection = document.createElement("div");
    blocksSection.className = "list-mode-panel";
    blocksSection.appendChild(listItems);

    const blocksValidation = document.createElement("p");
    blocksValidation.className = "list-validation hidden";

    const syncListBlocksValidation = () => {
      const itemInputs = Array.from(listItems.querySelectorAll(".list-value-input"));
      const duplicates = new Set(findDuplicateListItems(itemInputs.map((input) => input.value)));

      itemInputs.forEach((input) => {
        const normalized = input.value.trim();
        input.classList.toggle("duplicate-invalid", Boolean(normalized) && duplicates.has(normalized));
      });

      const message = duplicates.size
        ? `Items must be unique within this list: ${Array.from(duplicates).join(", ")}`
        : "";
      blocksValidation.classList.toggle("hidden", !message);
      blocksValidation.textContent = message;
    };

    const nextValues = values.length ? values : [""];
    nextValues.forEach((item) =>
      appendListItem(listItems, item, {
        onInputChange: syncListBlocksValidation,
        onAfterRemove: syncListBlocksValidation,
      })
    );

    const addItemBtn = document.createElement("button");
    addItemBtn.type = "button";
    addItemBtn.className = "ghost-btn";
    addItemBtn.textContent = "Add item";
    addItemBtn.addEventListener("click", () => {
      appendListItem(listItems, "", {
        onInputChange: syncListBlocksValidation,
        onAfterRemove: syncListBlocksValidation,
      });
      syncListBlocksValidation();
      handleEditorMutation();
    });
    blocksSection.appendChild(addItemBtn);
    blocksSection.appendChild(blocksValidation);
    syncListBlocksValidation();

    wrapper.appendChild(blocksSection);
    host.appendChild(wrapper);
    return;
  }

  const textarea = createTextarea();
  textarea.value =
    value == null || value === "" ? "{\n  \n}" : JSON.stringify(value, null, 2);
  host.appendChild(textarea);
}

function addRow(item = { name: "", type: "string", value: "", comment: "" }) {
  const fragment = rowTemplate.content.cloneNode(true);
  const row = fragment.querySelector(".editor-row");
  const nameInput = row.querySelector(".name-input");
  const typeInput = row.querySelector(".type-input");
  const commentInput = row.querySelector(".comment-input");

  nameInput.value = item.name || "";
  typeInput.value = item.type || "string";
  commentInput.value = item.comment || "";
  bindRowEvents(row);
  renderValueEditor(row, typeInput.value, item.value);
  rows.appendChild(fragment);
}

function loadRowsFromContent(content, comments = {}) {
  rows.innerHTML = "";

  const entries = Object.entries(content || {});
  if (!entries.length) {
    addRow();
    refreshPreview();
    return;
  }

  entries.forEach(([name, value]) => {
    addRow({
      name,
      type: inferType(value),
      value,
      comment: comments[name] || "",
    });
  });

  refreshPreview();
  updateActionButtons();
}

function collectListValue(row) {
  const textarea = row.querySelector(".list-textarea");
  if (textarea) {
    const validationMessage = getListTextValidationMessage(textarea.value);
    if (validationMessage) {
      throw new Error(validationMessage);
    }
  }

  const values = readListDraftValue(row);
  const duplicateMessage = getListItemsValidationMessage(values);
  if (duplicateMessage) {
    throw new Error(duplicateMessage);
  }

  return values;
}

function collectRowValue(row) {
  const type = row.querySelector(".type-input").value;

  if (type === "string") {
    return row.querySelector(".value-input").value;
  }

  if (type === "number") {
    const raw = row.querySelector(".value-input").value.trim();
    if (!raw) {
      throw new Error("Number value is required");
    }
    const parsed = Number(raw);
    if (Number.isNaN(parsed)) {
      throw new Error(`Invalid number: ${raw}`);
    }
    return parsed;
  }

  if (type === "boolean") {
    return row.querySelector(".value-select").value === "true";
  }

  if (type === "list") {
    return collectListValue(row);
  }

  const raw = row.querySelector(".value-textarea").value.trim();
  if (!raw) {
    return {};
  }
  return JSON.parse(raw);
}

function collectCommentValue(row) {
  const commentInput = row.querySelector(".comment-input");
  if (!commentInput) {
    return "";
  }

  const raw = commentInput.value;
  return raw.trim() ? raw : "";
}

function buildProjectDocument() {
  const content = {};
  const comments = {};
  const seen = new Set();

  Array.from(rows.querySelectorAll(".editor-row")).forEach((row) => {
    const name = row.querySelector(".name-input").value.trim();
    if (!name) {
      return;
    }

    if (seen.has(name)) {
      throw new Error(`Duplicate variable name: ${name}`);
    }

    seen.add(name);
    const value = collectRowValue(row);
    content[name] = value;
    const comment = collectCommentValue(row);
    if (comment) {
      comments[name] = comment;
    }
  });

  return { content, comments };
}

function refreshPreview() {
  try {
    const { content } = buildProjectDocument();
    setPreview(`${JSON.stringify(content, null, 2)}\n`);
  } catch (error) {
    setPreview(error.message, true);
  }
}

async function loadProjects() {
  const payload = await api("/api/v1/projects", {
    headers: authHeaders(),
  });
  state.projects = payload.projects || [];
  renderProjects();
}

async function loadProject(project) {
  if (state.currentProject && project !== state.currentProject) {
    cancelAutosave();
    state.saveQueued = false;

    try {
      await persistProjectContent({
        successMessage: null,
        savingMessage: null,
        skipIfUnchanged: true,
      });
    } catch (error) {
      setStatus(normalizeErrorMessage(error), "error");
      refreshPreview();
      return;
    }
  }

  clearStatus();
  cancelAutosave();
  state.saveQueued = false;
  const payload = await api(`/api/v1/projects/${encodeURIComponent(project)}`, {
    headers: authHeaders(),
  });

  state.currentProject = project;
  persistCurrentProjectSelection();
  state.projectExists = Boolean(payload.exists);
  state.isProjectRenaming = false;
  state.pendingProjectName = project;
  rememberProjectContent(project, payload.content || {}, payload.comments || {});
  updateProjectMeta();

  loadRowsFromContent(payload.content || {}, payload.comments || {});
  renderProjects();
  showEditor();
}

async function finishAuthenticatedSession(password) {
  state.token = password;
  localStorage.setItem("varsApiToken", password);
  await loadProjects();
  showEditor();

  const projectFromLocation = getProjectFromLocation();
  if (projectFromLocation && state.projects.includes(projectFromLocation)) {
    await loadProject(projectFromLocation);
  } else {
    resetCurrentProjectState();
    if (projectFromLocation) {
      setStatus(`Project "${projectFromLocation}" not found`, "error");
    }
  }
}

async function handleLogin() {
  clearLoginError();
  const password = tokenInput.value.trim();
  if (!password) {
    setLoginError("Password is required");
    return;
  }

  try {
    if (state.authConfigured === false) {
      const confirmPassword = confirmInput.value.trim();
      if (!confirmPassword) {
        setLoginError("Repeat the password to confirm it");
        return;
      }
      if (password !== confirmPassword) {
        setLoginError("Passwords do not match");
        return;
      }

      await api("/api/v1/auth/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });

      state.authConfigured = true;
      state.authMode = "password";
      confirmInput.value = "";
      renderAuthMode();
      setStatus("Password created", "success");
    } else {
      await api("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
    }

    await finishAuthenticatedSession(password);
  } catch (error) {
    setLoginError(normalizeErrorMessage(error));
  }
}

async function handleCreateProject() {
  const project = projectInput.value.trim();
  if (!project) {
    setStatus("Project name is required", "error");
    return;
  }

  const exists = state.projects.includes(project);
  if (exists) {
    await loadProject(project);
    projectInput.value = "";
    return;
  }

  try {
    await api(`/api/v1/projects/${encodeURIComponent(project)}`, {
      method: "PUT",
      headers: authHeaders(),
      body: JSON.stringify({}),
    });

    await loadProjects();
    await loadProject(project);
    projectInput.value = "";
    setStatus("Project created", "success");
  } catch (error) {
    setStatus(error.message, "error");
  }
}

async function handleRename() {
  if (!state.currentProject) {
    setStatus("Open or create a project first", "error");
    return;
  }

  const oldName = state.currentProject;
  const newName = state.pendingProjectName.trim();
  if (!newName) {
    setStatus("Project name is required", "error");
    return;
  }

  if (newName === oldName) {
    state.isProjectRenaming = false;
    state.pendingProjectName = oldName;
    renderProjects();
    return;
  }

  if (state.projects.includes(newName)) {
    setStatus("Project with this name already exists", "error");
    return;
  }

  try {
    cancelAutosave();
    state.saveQueued = false;
    await persistProjectContent({
      successMessage: null,
      savingMessage: null,
      skipIfUnchanged: true,
    });

    await api(`/api/v1/projects/${encodeURIComponent(oldName)}/rename`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ name: newName }),
    });

    forgetProjectContent(oldName);
    await loadProjects();
    await loadProject(newName);
    setStatus("Renamed", "success");
  } catch (error) {
    setStatus(error.message, "error");
    state.pendingProjectName = oldName;
    renderProjects();
  }
}

async function handleDelete() {
  if (!state.currentProject) {
    setStatus("Open or create a project first", "error");
    return;
  }

  const project = state.currentProject;
  if (!window.confirm(`Delete project "${project}"?`)) {
    return;
  }

  try {
    cancelAutosave();
    state.saveQueued = false;
    await api(`/api/v1/projects/${encodeURIComponent(project)}`, {
      method: "DELETE",
      headers: authHeaders(),
    });

    forgetProjectContent(project);
    await loadProjects();
    resetCurrentProjectState();
    setStatus("Deleted", "success");
  } catch (error) {
    setStatus(error.message, "error");
  }
}

loginBtn.addEventListener("click", handleLogin);
homeBtn.addEventListener("click", () => {
  handleHomeClick().catch((error) => {
    setStatus(normalizeErrorMessage(error), "error");
  });
});
copyPublicUrlBtn.addEventListener("click", () => {
  handleCopyPublicUrl().catch((error) => {
    setStatus(normalizeErrorMessage(error), "error");
  });
});
importJsonBtn.addEventListener("click", openImportModal);
addVarBtn.addEventListener("click", () => {
  addRow();
  handleEditorMutation();
});
createProjectBtn.addEventListener("click", handleCreateProject);
logoutBtn.addEventListener("click", logout);
tokenInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    handleLogin();
  }
});
confirmInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    handleLogin();
  }
});
projectInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    handleCreateProject();
  }
});

themeIconBtn.addEventListener("click", () => {
  const nextManualTheme = resolveTheme(state.themePreference) === "dark" ? "light" : "dark";
  setThemePreference(nextManualTheme);
});

themeAutoBtn.addEventListener("click", () => {
  if (state.themePreference === "auto") {
    setThemePreference(resolveTheme(state.themePreference));
    return;
  }

  setThemePreference("auto");
});

listEditorTextModeBtn.addEventListener("click", () => {
  setListEditorMode("text");
});

listEditorBlocksModeBtn.addEventListener("click", () => {
  setListEditorMode("blocks");
});

sidebarToggleBtn.addEventListener("click", () => {
  state.sidebarCollapsed = !state.sidebarCollapsed;
  localStorage.setItem("varsApiSidebarCollapsed", String(state.sidebarCollapsed));
  applySidebarState();
});

importModalCloseBtn.addEventListener("click", closeImportModal);
importModalCancelBtn.addEventListener("click", closeImportModal);
importModalApplyBtn.addEventListener("click", handleImportJson);
deleteVariableModalCloseBtn.addEventListener("click", closeDeleteVariableModal);
deleteVariableModalCancelBtn.addEventListener("click", closeDeleteVariableModal);
deleteVariableModalConfirmBtn.addEventListener("click", confirmDeleteVariable);
importJsonInput.addEventListener("input", clearImportError);
importJsonInput.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
    handleImportJson();
  }
});
importModal.addEventListener("click", (event) => {
  const target = event.target;
  if (target instanceof HTMLElement && target.dataset.closeModal === "true") {
    closeImportModal();
  }
});
deleteVariableModal.addEventListener("click", (event) => {
  const target = event.target;
  if (target instanceof HTMLElement && target.dataset.closeVariableModal === "true") {
    closeDeleteVariableModal();
  }
});

if (typeof themeMediaQuery.addEventListener === "function") {
  themeMediaQuery.addEventListener("change", () => {
    if (state.themePreference === "auto") {
      applyTheme();
    }
  });
} else if (typeof themeMediaQuery.addListener === "function") {
  themeMediaQuery.addListener(() => {
    if (state.themePreference === "auto") {
      applyTheme();
    }
  });
}

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !deleteVariableModal.classList.contains("hidden")) {
    closeDeleteVariableModal();
    return;
  }

  if (event.key === "Escape" && !importModal.classList.contains("hidden")) {
    closeImportModal();
  }
});

homeIntro.innerHTML = renderMarkdown(HOME_INTRO_MARKDOWN);
footerYear.textContent = String(new Date().getFullYear());
applyTheme();
applyListEditorModeControls();
applySidebarState();
updateActionButtons();

async function initializeApp() {
  try {
    await loadAuthStatus();

    if (!state.authConfigured) {
      localStorage.removeItem("varsApiToken");
      state.token = "";
      tokenInput.value = "";
      confirmInput.value = "";
      showLogin();
      return;
    }

    if (state.token) {
      tokenInput.value = state.token;
      try {
        await api("/api/v1/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password: state.token }),
        });
        await finishAuthenticatedSession(state.token);
        return;
      } catch (_) {
        tokenInput.value = "";
      }
    }

    showLogin();
  } catch (error) {
    showLogin();
    setLoginError(normalizeErrorMessage(error));
  }
}

initializeApp();
