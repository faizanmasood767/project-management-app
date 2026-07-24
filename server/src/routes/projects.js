const express = require("express");
const router = express.Router();
const { requireAuth } = require("../middleware/auth");
const {
  getMyProjects,
  createProject,
  getProjectDetail,
  addMember,
  deleteProject,
} = require("../controllers/projectsController");
const { createTask } = require("../controllers/tasksController");
const { createColumn } = require("../controllers/columnsController");

router.use(requireAuth);

router.get("/", getMyProjects);
router.post("/", createProject);
router.get("/:id", getProjectDetail);
router.delete("/:id", deleteProject);

router.post("/:id/members", addMember);

router.post("/:projectId/tasks", createTask);
router.post("/:projectId/columns", createColumn);

module.exports = router;
