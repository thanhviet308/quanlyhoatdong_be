// src/controllers/registrationController.js
import {
    listParticipants as repoListParticipants,
    myRegistrations as repoMyRegistrations,
    register as repoRegister,
    unregister as repoUnregister,
    updateRegistrationStatus as repoUpdateRegistrationStatus,
    updateAttendance as repoUpdateAttendance,
    countApproved as repoCountApproved,
    isAdmin,
    isTeacher,
    isStudent,
} from "../repositories/registrationRepository.js";

/**
 * GET /api/activities/:id/participants?status=&page=&limit=
 * ADMIN/TEACHER xem danh sách người tham gia một hoạt động
 */
export async function listParticipants(req, res) {
    try {
        const me = req.user || {};
        if (!isAdmin(me) && !isTeacher(me)) {
            return res.status(403).json({ message: "Chỉ ADMIN/TEACHER được xem danh sách tham gia." });
        }

        const activityId = Number(req.params.id);
        if (!Number.isInteger(activityId) || activityId <= 0) {
            return res.status(400).json({ message: "ID hoạt động không hợp lệ" });
        }

        const page = Math.max(parseInt(req.query.page) || 1, 1);
        const limit = Math.min(Math.max(parseInt(req.query.limit) || 20, 1), 100);
        const status = String(req.query.status || "");
        const result = await repoListParticipants({ activityId, page, limit, status });
        return res.json(result);
    } catch (e) {
        console.error("listParticipants error:", e);
        return res.status(500).json({ message: "Lỗi tải danh sách tham gia", detail: e?.message });
    }
}

/**
 * GET /api/me/registrations?page=&limit=&status=
 * STUDENT xem các đăng ký của chính mình
 */
export async function myRegistrations(req, res) {
    try {
        const me = req.user || {};
        if (!me?.id) return res.status(401).json({ message: "Chưa đăng nhập" });

        const page = Math.max(parseInt(req.query.page) || 1, 1);
        const limit = Math.min(Math.max(parseInt(req.query.limit) || 20, 1), 100);
        const status = String(req.query.status || "");
        const result = await repoMyRegistrations({ userId: me.id, page, limit, status });
        return res.json(result);
    } catch (e) {
        console.error("myRegistrations error:", e);
        return res.status(500).json({ message: "Lỗi tải đăng ký của bạn", detail: e?.message });
    }
}

/**
 * POST /api/activities/:id/register
 * STUDENT đăng ký tham gia một hoạt động
 */
export async function register(req, res) {
    try {
        const me = req.user || {};
        if (!me?.id) return res.status(401).json({ message: "Chưa đăng nhập" });
        if (!isStudent(me) && !isTeacher(me) && !isAdmin(me)) {
            return res.status(403).json({ message: "Không có quyền đăng ký" });
        }

        const activity_id = Number(req.params.id);
        if (!Number.isInteger(activity_id) || activity_id <= 0) {
            return res.status(400).json({ message: "ID hoạt động không hợp lệ" });
        }
        try {
            const reg = await repoRegister({ userId: me.id, activityId: activity_id });
            return res.json({ message: "Đăng ký thành công", id: reg.id, status: reg.status, registered_at: reg.registered_at });
        } catch (e) {
            if (e?.name === "SequelizeUniqueConstraintError") {
                return res.status(200).json({ message: "Bạn đã đăng ký hoạt động này", duplicated: true });
            }
            const code = e?.status || 500;
            return res.status(code).json({ message: e?.message || "Lỗi đăng ký" });
        }
    } catch (e) {
        console.error("register error:", e);
        return res.status(500).json({ message: "Lỗi đăng ký", detail: e?.message });
    }
}

/**
 * DELETE /api/activities/:id/register
 * STUDENT hủy đăng ký của chính mình (soft: status = CANCELED)
 */
export async function unregister(req, res) {
    try {
        const me = req.user || {};
        if (!me?.id) return res.status(401).json({ message: "Chưa đăng nhập" });

        const activity_id = Number(req.params.id);
        if (!Number.isInteger(activity_id) || activity_id <= 0) {
            return res.status(400).json({ message: "ID hoạt động không hợp lệ" });
        }
        try {
            const reg = await repoUnregister({ userId: me.id, activityId: activity_id });
            return res.json({ message: "Đã hủy đăng ký", id: reg.id });
        } catch (e) {
            const code = e?.status || 500;
            return res.status(code).json({ message: e?.message || "Lỗi hủy đăng ký" });
        }
    } catch (e) {
        console.error("unregister error:", e);
        return res.status(500).json({ message: "Lỗi hủy đăng ký", detail: e?.message });
    }
}

/**
 * PUT /api/activities/:id/participants/:userId/status
 * ADMIN/TEACHER duyệt hoặc hủy đăng ký của một user trong một hoạt động
 * body: { status: "PENDING" | "APPROVED" | "CANCELED" }
 */
export async function updateRegistrationStatus(req, res) {
    try {
        const me = req.user || {};
        if (!isAdmin(me) && !isTeacher(me)) {
            return res.status(403).json({ message: "Chỉ ADMIN/TEACHER được đổi trạng thái đăng ký" });
        }

        const activity_id = Number(req.params.id);
        const user_id = Number(req.params.userId);
        const status = String(req.body?.status || "");
        try {
            const reg = await repoUpdateRegistrationStatus({ activityId: activity_id, userId: user_id, status });
            return res.json({ message: "Đã cập nhật trạng thái", id: reg.id, status: reg.status });
        } catch (e) {
            const code = e?.status || 500;
            return res.status(code).json({ message: e?.message || "Lỗi cập nhật trạng thái" });
        }
    } catch (e) {
        console.error("updateRegistrationStatus error:", e);
        return res.status(500).json({ message: "Lỗi cập nhật trạng thái", detail: e?.message });
    }
}

/**
 * PUT /api/activities/:id/participants/:userId/attendance
 * ADMIN/TEACHER cập nhật điểm danh
 * body: { attendance_status: "PRESENT" | "ABSENT" | "LATE", checked_at?: ISOString }
 */
export async function updateAttendance(req, res) {
    try {
        const me = req.user || {};
        if (!isAdmin(me) && !isTeacher(me)) {
            return res.status(403).json({ message: "Chỉ ADMIN/TEACHER được điểm danh" });
        }

        const activity_id = Number(req.params.id);
        const user_id = Number(req.params.userId);
        const attendance_status = String(req.body?.attendance_status || "");
        const checked_at = req.body?.checked_at;
        try {
            const reg = await repoUpdateAttendance({ activityId: activity_id, userId: user_id, attendance_status, checked_at, actor: me });
            return res.json({ message: "Đã cập nhật điểm danh", id: reg.id, attendance_status: reg.attendance_status, checked_at: reg.checked_at });
        } catch (e) {
            const code = e?.status || 500;
            return res.status(code).json({ message: e?.message || "Lỗi cập nhật điểm danh" });
        }
    } catch (e) {
        console.error("updateAttendance error:", e);
        return res.status(500).json({ message: "Lỗi cập nhật điểm danh", detail: e?.message });
    }
}

/**
 * GET /api/activities/:id/participants/count
 * Đếm số người đã APPROVED (để hiển thị enrolled_count/capacity)
 */
export async function countApproved(req, res) {
    try {
        const activity_id = Number(req.params.id);
        if (!Number.isInteger(activity_id) || activity_id <= 0) {
            return res.status(400).json({ message: "ID hoạt động không hợp lệ" });
        }
        const result = await repoCountApproved({ activityId: activity_id });
        return res.json(result);
    } catch (e) {
        console.error("countApproved error:", e);
        return res.status(500).json({ message: "Lỗi đếm số người tham gia", detail: e?.message });
    }
}
