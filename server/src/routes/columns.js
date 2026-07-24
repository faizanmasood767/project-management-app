const express = require("express");
const router = express.Router();
const { requireAuth } = require("../middleware/auth");
const { deleteColumn } = require("../controllers/columnsController");

router.delete("/:id", requireAuth, deleteColumn);

module.exports = router;
