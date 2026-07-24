const express = require("express");
const router = express.Router();
const { requireAuth } = require("../middleware/auth");
const { updateTask, moveTask, deleteTask } = require("../controllers/tasksController");
const { getComments, addComment } = require("../controllers/commentsController");

router.use(requireAuth);

router.put("/:id", updateTask);
router.put("/:id/move", moveTask);
router.delete("/:id", deleteTask);

router.get("/:taskId/comments", getComments);
router.post("/:taskId/comments", addComment);

module.exports = router;
