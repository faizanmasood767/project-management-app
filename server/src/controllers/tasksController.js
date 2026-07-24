const supabase = require("../config/supabaseClient");
const { requireMembership } = require("./projectsController");
const { emitToProject, emitToUser } = require("../config/socket");

const TASK_SELECT = "*, assignee:users!tasks_assignee_id_fkey(id, username, avatar_color)";

// POST /api/projects/:projectId/tasks
async function createTask(req, res) {
  try {
    const { projectId } = req.params;
    const { column_id, title, description, priority, assignee_id, due_date } = req.body;

    const membership = await requireMembership(projectId, req.user.id);
    if (!membership) return res.status(403).json({ error: "You're not a member of this project." });

    if (!title || !title.trim()) return res.status(400).json({ error: "A task needs a title." });
    if (!column_id) return res.status(400).json({ error: "A column is required." });

    const { count: taskCount } = await supabase
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .eq("project_id", projectId);

    const { count: colCount } = await supabase
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .eq("column_id", column_id);

    const { data: task, error } = await supabase
      .from("tasks")
      .insert({
        project_id: projectId,
        column_id,
        ticket_no: (taskCount || 0) + 1,
        title: title.trim(),
        description: (description || "").trim(),
        priority: ["low", "medium", "high"].includes(priority) ? priority : "medium",
        assignee_id: assignee_id || null,
        due_date: due_date || null,
        position: colCount || 0,
        created_by: req.user.id,
      })
      .select(TASK_SELECT)
      .single();

    if (error) throw error;

    const fullTask = { ...task, commentCount: 0 };
    emitToProject(projectId, "task:created", fullTask);

    if (assignee_id && assignee_id !== req.user.id) {
      await notifyUser(assignee_id, req.user, projectId, task.id, "assigned", `${req.user.username} assigned you "${task.title}"`);
    }

    res.status(201).json({ task: fullTask });
  } catch (err) {
    console.error("createTask error:", err.message);
    res.status(500).json({ error: "Could not create the task." });
  }
}

// PUT /api/tasks/:id  -> edit fields (title, description, priority, assignee, due date)
async function updateTask(req, res) {
  try {
    const { id } = req.params;
    const { title, description, priority, assignee_id, due_date } = req.body;

    const { data: existing } = await supabase.from("tasks").select("*").eq("id", id).maybeSingle();
    if (!existing) return res.status(404).json({ error: "Task not found." });

    const membership = await requireMembership(existing.project_id, req.user.id);
    if (!membership) return res.status(403).json({ error: "You're not a member of this project." });

    const updates = { updated_at: new Date().toISOString() };
    if (title !== undefined) updates.title = title.trim();
    if (description !== undefined) updates.description = description.trim();
    if (priority !== undefined && ["low", "medium", "high"].includes(priority)) updates.priority = priority;
    if (due_date !== undefined) updates.due_date = due_date || null;
    if (assignee_id !== undefined) updates.assignee_id = assignee_id || null;

    const { data: task, error } = await supabase
      .from("tasks")
      .update(updates)
      .eq("id", id)
      .select(TASK_SELECT)
      .single();
    if (error) throw error;

    const { count } = await supabase.from("comments").select("id", { count: "exact", head: true }).eq("task_id", id);
    const fullTask = { ...task, commentCount: count || 0 };

    emitToProject(existing.project_id, "task:updated", fullTask);

    if (assignee_id && assignee_id !== existing.assignee_id && assignee_id !== req.user.id) {
      await notifyUser(
        assignee_id,
        req.user,
        existing.project_id,
        id,
        "assigned",
        `${req.user.username} assigned you "${task.title}"`
      );
    }

    res.json({ task: fullTask });
  } catch (err) {
    console.error("updateTask error:", err.message);
    res.status(500).json({ error: "Could not update the task." });
  }
}

// PUT /api/tasks/:id/move  -> drag & drop: { column_id, newIndex }
async function moveTask(req, res) {
  try {
    const { id } = req.params;
    const { column_id, newIndex } = req.body;

    const { data: task } = await supabase.from("tasks").select("*").eq("id", id).maybeSingle();
    if (!task) return res.status(404).json({ error: "Task not found." });

    const membership = await requireMembership(task.project_id, req.user.id);
    if (!membership) return res.status(403).json({ error: "You're not a member of this project." });

    const sourceColumn = task.column_id;
    const destColumn = column_id || sourceColumn;

    // Get destination column's current tasks (excluding the one moving), ordered
    const { data: destTasks } = await supabase
      .from("tasks")
      .select("id")
      .eq("column_id", destColumn)
      .neq("id", id)
      .order("position");

    const ids = destTasks.map((t) => t.id);
    const insertAt = Math.max(0, Math.min(newIndex ?? ids.length, ids.length));
    ids.splice(insertAt, 0, id);

    // Rewrite positions sequentially for destination column
    await Promise.all(ids.map((taskId, idx) => supabase.from("tasks").update({ position: idx, column_id: destColumn }).eq("id", taskId)));

    // If it moved out of a different source column, resequence what's left there too
    if (sourceColumn !== destColumn) {
      const { data: sourceTasks } = await supabase.from("tasks").select("id").eq("column_id", sourceColumn).order("position");
      await Promise.all((sourceTasks || []).map((t, idx) => supabase.from("tasks").update({ position: idx }).eq("id", t.id)));
    }

    const { data: updatedTask } = await supabase.from("tasks").select(TASK_SELECT).eq("id", id).single();
    emitToProject(task.project_id, "task:moved", {
      taskId: id,
      column_id: destColumn,
      task: updatedTask,
    });

    res.json({ task: updatedTask });
  } catch (err) {
    console.error("moveTask error:", err.message);
    res.status(500).json({ error: "Could not move the task." });
  }
}

// DELETE /api/tasks/:id
async function deleteTask(req, res) {
  try {
    const { id } = req.params;
    const { data: task } = await supabase.from("tasks").select("project_id, created_by").eq("id", id).maybeSingle();
    if (!task) return res.status(404).json({ error: "Task not found." });

    const membership = await requireMembership(task.project_id, req.user.id);
    if (!membership) return res.status(403).json({ error: "You're not a member of this project." });

    const { error } = await supabase.from("tasks").delete().eq("id", id);
    if (error) throw error;

    emitToProject(task.project_id, "task:deleted", { taskId: id });
    res.json({ deleted: true });
  } catch (err) {
    console.error("deleteTask error:", err.message);
    res.status(500).json({ error: "Could not delete the task." });
  }
}

async function notifyUser(userId, actor, projectId, taskId, type, message) {
  await supabase.from("notifications").insert({
    user_id: userId,
    actor_id: actor.id,
    type,
    message,
    project_id: projectId,
    task_id: taskId,
  });
  emitToUser(userId, "notification", { message, type, project_id: projectId, task_id: taskId });
}

module.exports = { createTask, updateTask, moveTask, deleteTask, notifyUser };
