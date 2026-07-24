const supabase = require("../config/supabaseClient");
const { requireMembership } = require("./projectsController");
const { emitToProject } = require("../config/socket");

// POST /api/projects/:projectId/columns
async function createColumn(req, res) {
  try {
    const { projectId } = req.params;
    const { name } = req.body;
    if (!name || !name.trim()) return res.status(400).json({ error: "A column needs a name." });

    const membership = await requireMembership(projectId, req.user.id);
    if (!membership) return res.status(403).json({ error: "You're not a member of this project." });

    const { count } = await supabase.from("columns").select("id", { count: "exact", head: true }).eq("project_id", projectId);

    const { data: column, error } = await supabase
      .from("columns")
      .insert({ project_id: projectId, name: name.trim(), position: count || 0 })
      .select()
      .single();
    if (error) throw error;

    emitToProject(projectId, "column:created", column);
    res.status(201).json({ column });
  } catch (err) {
    console.error("createColumn error:", err.message);
    res.status(500).json({ error: "Could not create the column." });
  }
}

// DELETE /api/columns/:id  (also deletes any tasks inside it — cascade)
async function deleteColumn(req, res) {
  try {
    const { id } = req.params;
    const { data: column } = await supabase.from("columns").select("project_id").eq("id", id).maybeSingle();
    if (!column) return res.status(404).json({ error: "Column not found." });

    const membership = await requireMembership(column.project_id, req.user.id);
    if (!membership) return res.status(403).json({ error: "You're not a member of this project." });

    const { error } = await supabase.from("columns").delete().eq("id", id);
    if (error) throw error;

    emitToProject(column.project_id, "column:deleted", { columnId: id });
    res.json({ deleted: true });
  } catch (err) {
    console.error("deleteColumn error:", err.message);
    res.status(500).json({ error: "Could not delete the column." });
  }
}

module.exports = { createColumn, deleteColumn };
