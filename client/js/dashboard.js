if (requireLoginOrRedirect()) {
  renderNavbar("dashboard");
  connectSocket();
  initDashboard();
}

function initDashboard() {
  const grid = document.getElementById("projectsGrid");
  const newProjectModalEl = document.getElementById("newProjectModal");
  const newProjectModal = new bootstrap.Modal(newProjectModalEl);
  const newProjectForm = document.getElementById("newProjectForm");

  loadProjects();

  async function loadProjects() {
    grid.innerHTML = `<div class="col-12"><div class="loading-inline">Loading projects…</div></div>`;
    try {
      const { projects } = await Api.getProjects();
      renderProjects(projects);
    } catch (err) {
      grid.innerHTML = `<div class="col-12"><div class="empty-state">${escapeHtml(err.message)}</div></div>`;
    }
  }

  function renderProjects(projects) {
    grid.innerHTML = "";

    projects.forEach((p) => {
      const col = document.createElement("div");
      col.className = "col-12 col-sm-6 col-lg-4";
      col.innerHTML = `
        <div class="project-card" data-id="${p.id}">
          <div class="project-card__name">${escapeHtml(p.name)}</div>
          <div class="project-card__desc">${p.description ? escapeHtml(p.description) : "No description yet."}</div>
          <div class="project-card__meta">
            <span>${p.memberCount} member${p.memberCount === 1 ? "" : "s"}</span>
            <span class="role-badge">${p.role}</span>
          </div>
        </div>`;
      col.querySelector(".project-card").addEventListener("click", () => {
        window.location.href = `board.html?id=${p.id}`;
      });
      grid.appendChild(col);
    });

    const newCol = document.createElement("div");
    newCol.className = "col-12 col-sm-6 col-lg-4";
    newCol.innerHTML = `
      <div class="new-project-card" id="newProjectTrigger">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>
        <span class="fw-medium">New project</span>
      </div>`;
    newCol.querySelector("#newProjectTrigger").addEventListener("click", () => newProjectModal.show());
    grid.appendChild(newCol);

    if (projects.length === 0) {
      const note = document.createElement("div");
      note.className = "col-12";
      note.innerHTML = `<div class="empty-state">You're not on any projects yet — create your first one.</div>`;
      grid.prepend(note);
    }
  }

  newProjectForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("projectName").value.trim();
    const description = document.getElementById("projectDescription").value.trim();
    if (!name) return;

    const btn = document.getElementById("createProjectBtn");
    btn.disabled = true;
    btn.textContent = "Creating...";
    try {
      const { project } = await Api.createProject(name, description);
      newProjectModal.hide();
      newProjectForm.reset();
      window.location.href = `board.html?id=${project.id}`;
    } catch (err) {
      showToast(err.message, true);
    } finally {
      btn.disabled = false;
      btn.textContent = "Create project";
    }
  });
}
