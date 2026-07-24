const supabase = require("../config/supabaseClient");
const { requireMembership } = require("./projectsController");
const { emitToProject } = require("../config/socket");
const { notifyUser } = require("./tasksController");

// GET /api/tasks/:taskId/comments
async function getComments(req, res) {
  try {
    const { taskId } = req.params;
    const { data: comments, error } = await supabase
      .from("comments")
      .select("id, content, created_at, user_id, author:users(id, username, avatar_color)")
      .eq("task_id", taskId)
      .order("created_at", { ascending: true });

    if (error) throw error;
    res.json({ comments });
  } catch (err) {
    console.error("getComments error:", err.message);
    res.status(500).json({ error: "Could not load comments." });
  }
}

// POST /api/tasks/:taskId/comments
async function addComment(req, res) {
  try {
    const { taskId } = req.params;
    const { content } = req.body;
    if (!content || !content.trim()) return res.status(400).json({ error: "A comment can't be empty." });

    const { data: task } = await supabase.from("tasks").select("project_id, title, assignee_id, created_by").eq("id", taskId).maybeSingle();
    if (!task) return res.status(404).json({ error: "Task not found." });

    const membership = await requireMembership(task.project_id, req.user.id);
    if (!membership) return res.status(403).json({ error: "You're not a member of this project." });

    const { data: comment, error } = await supabase
      .from("comments")
      .insert({ task_id: taskId, user_id: req.user.id, content: content.trim() })
      .select("id, content, created_at, user_id, author:users(id, username, avatar_color)")
      .single();
    if (error) throw error;

    emitToProject(task.project_id, "comment:created", { taskId, comment });

    // Notify the assignee (and task creator, if different) that someone commented
    const notifyTargets = new Set([task.assignee_id, task.created_by].filter((id) => id && id !== req.user.id));
    for (const userId of notifyTargets) {
      await notifyUser(userId, req.user, task.project_id, taskId, "comment", `${req.user.username} commented on "${task.title}"`);
    }

    res.status(201).json({ comment });
  } catch (err) {
    console.error("addComment error:", err.message);
    res.status(500).json({ error: "Could not add your comment." });
  }
}

module.exports = { getComments, addComment };
