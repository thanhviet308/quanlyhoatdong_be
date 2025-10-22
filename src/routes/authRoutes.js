import { Router } from "express";
import { authController } from "../controllers/authController.js";
import { authRequired } from "../middlewares/authRequired.js";

const r = Router();
r.post("/register", authController.register);
r.post("/login", authController.login);
r.get("/me", authRequired, authController.me);

export default r;
