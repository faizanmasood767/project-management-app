const express = require("express");
const router = express.Router();
const { requireAuth } = require("../middleware/auth");
const { getNotifications, markAllRead } = require("../controllers/notificationsController");

router.use(requireAuth);
router.get("/", getNotifications);
router.put("/read-all", markAllRead);

module.exports = router;
