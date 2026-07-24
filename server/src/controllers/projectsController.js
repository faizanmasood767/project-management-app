const supabase = require("../config/supabaseClient");
const { emitToUser } = require("../config/socket");

const DEFAULT_COLUMNS = ["To Do", "In Progress", "Done"];

// GET /api/projects  -> all projects the current user is a member of
async function getMyProjects(req, res) {
  try {
    const { data: memberships, error } = await supabase
      .from("project_members")
      .select("role, project:projects(id, name, description, owner_id, created_at)")
      .eq("user_id", req.user.id);

    if (error) throw error;

    const projectIds = memberships.map((m) => m.project.id);
    let counts = {};
    if (projectIds.length) {
      const { data: memberRows } = await supabase
        .from("project_members")
        .select("project_id")
        .in("project_id", projectIds);
      (memberRows || []).forEach((r) => {
        counts[r.project_id] = (counts[r.project_id] || 0) + 1;
      });
    }

    const projects = memberships.map((m) => ({
      ...m.project,
      role: m.role,
      memberCount: counts[m.project.id] || 1,
    }));

    projects.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    res.json({ projects });
  } catch (err) {
    console.error("getMyProjects error:", err.message);
    res.status(500).json({ error: "Could not load your projects." });
  }
}

// POST /api/projects  -> create a project, seed default columns, add creator as owner
async function createProject(req, res) {
  try {
    const { name, description } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ error: "A project needs a name." });
    }

    const { data: project, error } = await supabase
      .from("projects")
      .insert({ name: name.trim(), description: (description || "").trim(), owner_id: req.user.id })
      .select()
      .single();
    if (error) throw error;

    await supabase.from("project_members").insert({
      project_id: project.id,
      user_id: req.user.id,
      role: "owner",
    });

    const columnRows = DEFAULT_COLUMNS.map((name, i) => ({
      project_id: project.id,
      name,
      position: i,
    }));
    await supabase.from("columns").insert(columnRows);

    res.status(201).json({ project: { ...project, role: "owner", memberCount: 1 } });
  } catch (err) {
    console.error("createProject error:", err.message);
    res.status(500).json({ error: "Could not create the project." });
  }
}

// GET /api/projects/:id  -> full board: project, columns, tasks, members
async function getProjectDetail(req, res) {
  try {
    const { id } = req.params;

    const membership = await requireMembership(id, req.user.id);
    if (!membership) return res.status(403).json({ error: "You're not a member of this project." });

    const [{ data: project }, { data: columns }, { data: tasks }, { data: members }] = await Promise.all([
      supabase.from("projects").select("*").eq("id", id).maybeSingle(),
      supabase.from("columns").select("*").eq("project_id", id).order("position"),
      supabase
        .from("tasks")
        .select("*, assignee:users!tasks_assignee_id_fkey(id, username, avatar_color)")
        .eq("project_id", id)
        .order("position"),
      supabase
        .from("project_members")
        .select("role, joined_at, user:users(id, username, avatar_color)")
        .eq("project_id", id),
    ]);

    if (!project) return res.status(404).json({ error: "Project not found." });

    // Attach comment counts to tasks
    const taskIds = tasks.map((t) => t.id);
    let commentCounts = {};
    if (taskIds.length) {
      const { data: commentRows } = await supabase.from("comments").select("task_id").in("task_id", taskIds);
      (commentRows || []).forEach((r) => {
        commentCounts[r.task_id] = (commentCounts[r.task_id] || 0) + 1;
      });
    }

    res.json({
      project: { ...project, myRole: membership.role },
      columns,
      tasks: tasks.map((t) => ({ ...t, commentCount: commentCounts[t.id] || 0 })),
      members,
    });
  } catch (err) {
    console.error("getProjectDetail error:", err.message);
    res.status(500).json({ error: "Could not load this project." });
  }
}

// POST /api/projects/:id/members  -> add a member by username (owner only)
async function addMember(req, res) {
  try {
    const { id } = req.params;
    const { username } = req.body;

    const membership = await requireMembership(id, req.user.id);
    if (!membership || membership.role !== "owner") {
      return res.status(403).json({ error: "Only the project owner can add members." });
    }

    const { data: user } = await supabase.from("users").select("id, username, avatar_color").eq("username", username).maybeSingle();
    if (!user) return res.status(404).json({ error: "No user found with that username." });

    const { error } = await supabase.from("project_members").insert({ project_id: id, user_id: user.id });
    if (error && error.code !== "23505") throw error;
    if (error && error.code === "23505") {
      return res.status(409).json({ error: `${username} is already a member.` });
    }

    const { data: project } = await supabase.from("projects").select("name").eq("id", id).maybeSingle();
    await supabase.from("notifications").insert({
      user_id: user.id,
      actor_id: req.user.id,
      type: "invited",
      message: `${req.user.username} added you to "${project.name}"`,
      project_id: id,
    });
    emitToUser(user.id, "notification", { message: `${req.user.username} added you to "${project.name}"` });

    res.status(201).json({ member: { role: "member", user } });
  } catch (err) {
    console.error("addMember error:", err.message);
    res.status(500).json({ error: "Could not add that member." });
  }
}

// DELETE /api/projects/:id  -> owner only
async function deleteProject(req, res) {
  try {
    const { id } = req.params;
    const { data: project } = await supabase.from("projects").select("owner_id").eq("id", id).maybeSingle();
    if (!project) return res.status(404).json({ error: "Project not found." });
    if (project.owner_id !== req.user.id) {
      return res.status(403).json({ error: "Only the project owner can delete this project." });
    }
    const { error } = await supabase.from("projects").delete().eq("id", id);
    if (error) throw error;
    res.json({ deleted: true });
  } catch (err) {
    console.error("deleteProject error:", err.message);
    res.status(500).json({ error: "Could not delete the project." });
  }
}

// Helper used by this controller and by tasks/comments controllers
async function requireMembership(projectId, userId) {
  const { data } = await supabase
    .from("project_members")
    .select("role")
    .eq("project_id", projectId)
    .eq("user_id", userId)
    .maybeSingle();
  return data;
}

module.exports = { getMyProjects, createProject, getProjectDetail, addMember, deleteProject, requireMembership };
