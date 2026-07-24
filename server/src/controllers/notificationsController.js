const supabase = require("../config/supabaseClient");

// GET /api/notifications
async function getNotifications(req, res) {
  try {
    const { data: notifications, error } = await supabase
      .from("notifications")
      .select("*, actor:users!notifications_actor_id_fkey(username, avatar_color)")
      .eq("user_id", req.user.id)
      .order("created_at", { ascending: false })
      .limit(30);

    if (error) throw error;
    const unreadCount = notifications.filter((n) => !n.is_read).length;
    res.json({ notifications, unreadCount });
  } catch (err) {
    console.error("getNotifications error:", err.message);
    res.status(500).json({ error: "Could not load notifications." });
  }
}

// PUT /api/notifications/read-all
async function markAllRead(req, res) {
  try {
    const { error } = await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("user_id", req.user.id)
      .eq("is_read", false);
    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    console.error("markAllRead error:", err.message);
    res.status(500).json({ error: "Could not update notifications." });
  }
}

module.exports = { getNotifications, markAllRead };
