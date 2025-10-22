// src/routes/registrationRoutes.js
import { Router } from "express";
import { authRequired } from "../middlewares/authRequired.js";
import {
    listParticipants,
    myRegistrations,
    register,
    unregister,
    updateRegistrationStatus,
    updateAttendance,
    countApproved,
} from "../controllers/registrationController.js";

const router = Router();

// Xem danh sách tham gia của một activity (ADMIN/TEACHER)
router.get("/activities/:id/participants", authRequired, listParticipants);
// Đếm số APPROVED
router.get("/activities/:id/participants/count", authRequired, countApproved);

// Sinh viên thao tác đăng ký/hủy
router.post("/activities/:id/register", authRequired, register);
router.delete("/activities/:id/register", authRequired, unregister);

// ADMIN/TEACHER duyệt đăng ký + cập nhật điểm danh
router.put(
    "/activities/:id/participants/:userId/status",
    authRequired,
    updateRegistrationStatus
);
router.put(
    "/activities/:id/participants/:userId/attendance",
    authRequired,
    updateAttendance
);

// Sinh viên xem các đăng ký của chính mình
router.get("/me/registrations", authRequired, myRegistrations);

export default router;
