import { Router } from "express";
import { userController } from "../controllers/userController.js";

const router = Router();

router.get("/", userController.list);
router.get("/:id", userController.detail);
router.post("/", userController.create);
router.put("/:id", userController.update);
router.patch("/:id/password", userController.changePassword);
router.delete("/:id", userController.remove);

export default router;
