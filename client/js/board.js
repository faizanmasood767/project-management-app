if (requireLoginOrRedirect()) {
  renderNavbar(null);
  initBoardPage();
}

function initBoardPage() {
  const params = new URLSearchParams(window.location.search);
  const projectId = params.get("id");
  const headerEl = document.getElementById("boardHeader");
  const bodyEl = document.getElementById("boardBody");
  const me = Auth.getUser();

  if (!projectId) {
    bodyEl.innerHTML = `<div class="empty-state">No project specified.</div>`;
    return;
  }

  let state = { project: null, columns: [], tasks: [], members: [] };
  let activeTaskId = null;
  let reloadTimer = null;

  const socket = connectSocket();
  if (socket) {
    socket.on("connect", () => socket.emit("join_project", projectId));
    ["task:created", "task:updated", "task:moved", "task:deleted", "column:created", "column:deleted"].forEach((evt) => {
      socket.on(evt, () => scheduleReload());
    });
    socket.on("comment:created", ({ taskId, comment }) => {
      if (activeTaskId === taskId) appendCommentToThread(comment);
      scheduleReload();
    });
  }

  function scheduleReload() {
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(loadBoard, 400);
  }

  // ---------- Modals ----------
  const taskModalEl = document.getElementById("taskModal");
  const taskModal = new bootstrap.Modal(taskModalEl);
  const newTaskModal = new bootstrap.Modal(document.getElementById("newTaskModal"));
  const newColumnModal = new bootstrap.Modal(document.getElementById("newColumnModal"));
  const addMemberModal = new bootstrap.Modal(document.getElementById("addMemberModal"));

  loadBoard();

  async function loadBoard() {
    try {
      const data = await Api.getProject(projectId);
      state = data;
      renderHeader();
      renderColumns();
    } catch (err) {
      bodyEl.innerHTML = `<div class="empty-state">${escapeHtml(err.message)}</div>`;
    }
  }

  // ---------- Header ----------
  function renderHeader() {
    const { project, members } = state;
    const isOwner = project.myRole === "owner";
    headerEl.innerHTML = `
      <div class="d-flex flex-wrap justify-content-between align-items-start gap-3">
        <div>
          <div class="d-flex align-items-center gap-2 mb-1">
            <a href="dashboard.html" class="text-muted small">Projects</a>
            <span class="text-muted small">/</span>
          </div>
          <h1 class="board-title">${escapeHtml(project.name)}</h1>
          ${project.description ? `<p class="board-desc mb-0">${escapeHtml(project.description)}</p>` : ""}
        </div>
        <div class="d-flex align-items-center gap-3">
          <div class="avatar-stack">
            ${members.map((m) => avatarHtml(m.user, 32)).join("")}
          </div>
          <button class="btn btn-app-ghost btn-sm" id="addMemberBtn">+ Member</button>
          ${isOwner ? `<button class="btn btn-outline-danger btn-sm" id="deleteProjectBtn">Delete project</button>` : ""}
        </div>
      </div>
    `;

    document.getElementById("addMemberBtn").addEventListener("click", () => addMemberModal.show());
    const delBtn = document.getElementById("deleteProjectBtn");
    if (delBtn) {
      delBtn.addEventListener("click", async () => {
        if (!confirm(`Delete "${project.name}"? This removes all its tasks and comments permanently.`)) return;
        try {
          await Api.deleteProject(projectId);
          window.location.href = "dashboard.html";
        } catch (err) {
          showToast(err.message, true);
        }
      });
    }
  }

  // ---------- Columns & Tasks ----------
  function renderColumns() {
    const { columns, tasks } = state;
    bodyEl.innerHTML = `
      <div class="board-columns" id="boardColumns">
        ${columns.map((col) => columnHtml(col, tasks.filter((t) => t.column_id === col.id).sort((a, b) => a.position - b.position))).join("")}
        <button class="add-column-btn" id="addColumnBtn">+ Add another column</button>
      </div>
    `;

    document.getElementById("addColumnBtn").addEventListener("click", () => newColumnModal.show());

    columns.forEach((col) => {
      const body = document.getElementById(`col-body-${col.id}`);
      wireColumnDragEvents(body, col.id);
      document.getElementById(`add-task-${col.id}`).addEventListener("click", () => openNewTaskModal(col.id));
      const delColBtn = document.getElementById(`del-col-${col.id}`);
      if (delColBtn) delColBtn.addEventListener("click", () => deleteColumn(col.id, col.name));
    });

    bodyEl.querySelectorAll(".task-card").forEach((card) => {
      card.addEventListener("click", () => openTaskModal(card.dataset.taskId));
      card.addEventListener("dragstart", () => card.classList.add("dragging"));
      card.addEventListener("dragend", () => card.classList.remove("dragging"));
    });
  }

  function columnHtml(col, tasks) {
    return `
      <div class="board-column">
        <div class="board-column__header">
          <div class="board-column__title">${escapeHtml(col.name)} <span class="board-column__count">${tasks.length}</span></div>
          <button class="btn btn-icon btn-sm" id="del-col-${col.id}" title="Delete column">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </button>
        </div>
        <div class="board-column__body" id="col-body-${col.id}" data-column-id="${col.id}">
          ${tasks.map(taskCardHtml).join("")}
        </div>
        <button class="add-task-btn" id="add-task-${col.id}">+ Add a task</button>
      </div>
    `;
  }

  function taskCardHtml(task) {
    const today = new Date().toISOString().slice(0, 10);
    const overdue = task.due_date && task.due_date < today;
    return `
      <div class="task-card task-card--priority-${task.priority}" draggable="true" data-task-id="${task.id}">
        <div class="task-card__top">
          <span class="task-card__ticket">#${task.ticket_no}</span>
          ${task.assignee ? avatarHtml(task.assignee, 24) : ""}
        </div>
        <div class="task-card__title">${escapeHtml(task.title)}</div>
        <div class="task-card__footer">
          <div class="task-card__tags">
            <span class="priority-pill priority-pill--${task.priority}">${task.priority}</span>
            ${task.due_date ? `<span class="due-pill ${overdue ? "due-pill--overdue" : ""}">${task.due_date}</span>` : ""}
          </div>
          ${task.commentCount ? `<span class="comment-count-pill">💬 ${task.commentCount}</span>` : ""}
        </div>
      </div>
    `;
  }

  // ---------- Drag & drop ----------
  function wireColumnDragEvents(body, columnId) {
    body.addEventListener("dragover", (e) => {
      e.preventDefault();
      body.classList.add("drag-over");
    });
    body.addEventListener("dragleave", () => body.classList.remove("drag-over"));
    body.addEventListener("drop", async (e) => {
      e.preventDefault();
      body.classList.remove("drag-over");
      const dragging = bodyEl.querySelector(".task-card.dragging");
      if (!dragging) return;
      const taskId = dragging.dataset.taskId;

      const afterEl = getDragAfterElement(body, e.clientY);
      const siblings = [...body.querySelectorAll(".task-card:not(.dragging)")];
      const newIndex = afterEl ? siblings.indexOf(afterEl) : siblings.length;

      try {
        await Api.moveTask(taskId, columnId, newIndex);
        loadBoard();
      } catch (err) {
        showToast(err.message, true);
        loadBoard();
      }
    });
  }

  function getDragAfterElement(container, y) {
    const cards = [...container.querySelectorAll(".task-card:not(.dragging)")];
    return cards.reduce(
      (closest, card) => {
        const box = card.getBoundingClientRect();
        const offset = y - box.top - box.height / 2;
        if (offset < 0 && offset > closest.offset) {
          return { offset, element: card };
        }
        return closest;
      },
      { offset: Number.NEGATIVE_INFINITY, element: null }
    ).element;
  }

  // ---------- New column ----------
  document.getElementById("newColumnForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("newColumnName").value.trim();
    if (!name) return;
    try {
      await Api.createColumn(projectId, name);
      document.getElementById("newColumnName").value = "";
      newColumnModal.hide();
      loadBoard();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  async function deleteColumn(columnId, name) {
    if (!confirm(`Delete column "${name}"? Any tasks inside it will be deleted too.`)) return;
    try {
      await Api.deleteColumn(columnId);
      loadBoard();
    } catch (err) {
      showToast(err.message, true);
    }
  }

  // ---------- New task ----------
  function openNewTaskModal(columnId) {
    document.getElementById("newTaskColumnId").value = columnId;
    document.getElementById("newTaskForm").reset();
    populateAssigneeSelect(document.getElementById("newTaskAssignee"));
    newTaskModal.show();
  }

  document.getElementById("newTaskForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const columnId = document.getElementById("newTaskColumnId").value;
    const task = {
      column_id: columnId,
      title: document.getElementById("newTaskTitle").value.trim(),
      description: document.getElementById("newTaskDesc").value.trim(),
      priority: document.getElementById("newTaskPriority").value,
      assignee_id: document.getElementById("newTaskAssignee").value || null,
      due_date: document.getElementById("newTaskDue").value || null,
    };
    if (!task.title) return;
    try {
      await Api.createTask(projectId, task);
      newTaskModal.hide();
      loadBoard();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  function populateAssigneeSelect(select) {
    select.innerHTML = `<option value="">Unassigned</option>` + state.members.map((m) => `<option value="${m.user.id}">${escapeHtml(m.user.username)}</option>`).join("");
  }

  // ---------- Task detail modal ----------
  function openTaskModal(taskId) {
    const task = state.tasks.find((t) => t.id === taskId);
    if (!task) return;
    activeTaskId = taskId;

    document.getElementById("taskTicketTag").textContent = `TASK-${task.ticket_no}`;
    document.getElementById("taskModalTitleView").textContent = task.title;
    document.getElementById("taskTitleInput").value = task.title;
    document.getElementById("taskDescInput").value = task.description || "";
    document.getElementById("taskPriorityInput").value = task.priority;
    document.getElementById("taskDueInput").value = task.due_date || "";
    populateAssigneeSelect(document.getElementById("taskAssigneeInput"));
    document.getElementById("taskAssigneeInput").value = task.assignee_id || "";
    document.getElementById("taskUpdatedAt").textContent = `Updated ${timeAgo(task.updated_at)}`;

    loadComments(taskId);
    taskModal.show();
  }

  document.getElementById("saveTaskBtn").addEventListener("click", async () => {
    if (!activeTaskId) return;
    const updates = {
      title: document.getElementById("taskTitleInput").value.trim(),
      description: document.getElementById("taskDescInput").value.trim(),
      priority: document.getElementById("taskPriorityInput").value,
      assignee_id: document.getElementById("taskAssigneeInput").value || null,
      due_date: document.getElementById("taskDueInput").value || null,
    };
    if (!updates.title) return showToast("Title can't be empty.", true);
    try {
      await Api.updateTask(activeTaskId, updates);
      showToast("Task updated.");
      taskModal.hide();
      loadBoard();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  document.getElementById("deleteTaskBtn").addEventListener("click", async () => {
    if (!activeTaskId) return;
    if (!confirm("Delete this task? This can't be undone.")) return;
    try {
      await Api.deleteTask(activeTaskId);
      taskModal.hide();
      loadBoard();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  async function loadComments(taskId) {
    const thread = document.getElementById("commentThread");
    thread.innerHTML = `<div class="loading-inline">Loading comments…</div>`;
    try {
      const { comments } = await Api.getComments(taskId);
      thread.innerHTML = comments.length === 0 ? `<div class="text-muted small">No comments yet.</div>` : "";
      comments.forEach((c) => thread.appendChild(commentRowEl(c)));
    } catch (err) {
      thread.innerHTML = `<div class="text-danger small">${escapeHtml(err.message)}</div>`;
    }
  }

  function commentRowEl(comment) {
    const row = document.createElement("div");
    row.className = "comment-row";
    row.innerHTML = `
      ${avatarHtml(comment.author, 28)}
      <div class="comment-bubble">
        <span class="comment-author">${escapeHtml(comment.author.username)}</span>
        <span class="comment-time">${timeAgo(comment.created_at)}</span>
        <div>${escapeHtml(comment.content)}</div>
      </div>
    `;
    return row;
  }

  function appendCommentToThread(comment) {
    const thread = document.getElementById("commentThread");
    if (thread.querySelector(".text-muted")) thread.innerHTML = "";
    thread.appendChild(commentRowEl(comment));
    thread.scrollTop = thread.scrollHeight;
  }

  document.getElementById("commentForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!activeTaskId) return;
    const input = document.getElementById("commentInput");
    const content = input.value.trim();
    if (!content) return;
    try {
      const { comment } = await Api.addComment(activeTaskId, content);
      appendCommentToThread(comment);
      input.value = "";
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // ---------- Add member ----------
  document.getElementById("addMemberForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = document.getElementById("addMemberUsername");
    const username = input.value.trim();
    if (!username) return;
    try {
      await Api.addMember(projectId, username);
      showToast(`${username} added to the project.`);
      input.value = "";
      addMemberModal.hide();
      loadBoard();
    } catch (err) {
      showToast(err.message, true);
    }
  });
}
