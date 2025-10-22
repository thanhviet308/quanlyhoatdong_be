import express from "express";
import * as activityController from "../controllers/activityController.js";

const router = express.Router();

router.get("/", activityController.list);
router.get("/:id", activityController.getById);
router.post("/", activityController.create);
router.put("/:id", activityController.update);
router.delete("/:id", activityController.remove);

export default router;
