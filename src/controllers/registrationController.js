// src/controllers/registrationController.js
import { Op } from "sequelize";
import { Registration } from "../models/Registration.js";
import { User } from "../models/User.js";           // cần có model User
import { Activity } from "../models/Activity.js";   // cần có model Activity (nếu bạn muốn include)

const ALLOWED_REG_STATUS = ["PENDING", "APPROVED", "CANCELED"];
const ALLOWED_ATT_STATUS = ["PRESENT", "ABSENT", "LATE"];

function roleOf(me) {
    const raw = me?.role || me?.vai_tro?.ma || me?.vai_tro || "";
    return String(raw).trim().toUpperCase();
}
function isAdmin(me) { return roleOf(me) === "ADMIN"; }
function isTeacher(me) { return roleOf(me) === "TEACHER"; }
function isStudent(me) { return roleOf(me) === "STUDENT"; }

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
        const status = String(req.query.status || "").toUpperCase();

        const where = { activity_id: activityId };
        if (ALLOWED_REG_STATUS.includes(status)) where.status = status;

        const { rows, count } = await Registration.findAndCountAll({
            where,
            include: [
                {
                    model: User,
                    as: "user",
                    attributes: ["id", "username", "full_name", "email", "role"],
                },
            ],
            order: [["id", "DESC"]],
            offset: (page - 1) * limit,
            limit,
        });

        const items = rows.map(r => ({
            id: r.id,
            activity_id: r.activity_id,
            user_id: r.user_id,
            status: r.status,
            registered_at: r.registered_at,
            attendance_status: r.attendance_status,
            checked_at: r.checked_at,
            // flatten user
            username: r.user?.username,
            full_name: r.user?.full_name,
            email: r.user?.email,
            role: r.user?.role,
        }));

        const pages = Math.max(Math.ceil(count / limit), 1);
        return res.json({ items, total: count, page, pages, limit });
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
        const status = String(req.query.status || "").toUpperCase();

        const where = { user_id: me.id };
        if (ALLOWED_REG_STATUS.includes(status)) where.status = status;

        const { rows, count } = await Registration.findAndCountAll({
            where,
            include: [
                {
                    model: Activity,
                    as: "activity",
                    attributes: ["id", "title", "start_time", "end_time", "capacity", "status"],
                },
            ],
            order: [["id", "DESC"]],
            offset: (page - 1) * limit,
            limit,
        });

        const items = rows.map(r => ({
            id: r.id,
            status: r.status,
            registered_at: r.registered_at,
            attendance_status: r.attendance_status,
            checked_at: r.checked_at,
            activity: r.activity ? {
                id: r.activity.id,
                title: r.activity.title,
                start_time: r.activity.start_time,
                end_time: r.activity.end_time,
                capacity: r.activity.capacity,
                status: r.activity.status,
            } : null,
        }));

        const pages = Math.max(Math.ceil(count / limit), 1);
        return res.json({ items, total: count, page, pages, limit });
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

        // Kiểm tra trạng thái hoạt động + cửa sổ đăng ký + capacity
        const act = await Activity.findByPk(activity_id);
        if (!act) return res.status(404).json({ message: "Không tìm thấy hoạt động" });

        // Trạng thái hoạt động: chỉ cho đăng ký khi ĐANG MỞ
        const st = String(act.status).toUpperCase();
        if (st !== 'OPEN') {
            return res.status(400).json({ message: "Hoạt động không ở trạng thái mở đăng ký" });
        }

        // cửa sổ đăng ký (DATEONLY): so sánh theo ngày
        try {
            const today = new Date();
            const toDateOnly = (v) => v ? new Date(v) : null;
            const regStart = toDateOnly(act.reg_start);
            const regEnd = toDateOnly(act.reg_end);
            const todayOnly = new Date(today.getFullYear(), today.getMonth(), today.getDate());
            if (regStart && todayOnly < new Date(regStart.getFullYear(), regStart.getMonth(), regStart.getDate())) {
                return res.status(400).json({ message: "Chưa tới thời gian mở đăng ký" });
            }
            if (regEnd && todayOnly > new Date(regEnd.getFullYear(), regEnd.getMonth(), regEnd.getDate())) {
                return res.status(400).json({ message: "Đã hết hạn đăng ký" });
            }
        } catch { }

        // Capacity: nếu đã đủ số APPROVED thì chặn thêm
        if (Number.isInteger(act.capacity) && act.capacity != null) {
            const approvedCount = await Registration.count({ where: { activity_id, status: 'APPROVED' } });
            if (approvedCount >= Number(act.capacity)) {
                return res.status(400).json({ message: "Đã đủ số lượng, không thể đăng ký thêm" });
            }
        }

        const [reg, created] = await Registration.findOrCreate({
            where: { activity_id, user_id: me.id },
            defaults: { status: "APPROVED" }, // auto-approve; đổi thành "PENDING" nếu muốn duyệt tay
        });

        if (!created && reg.status === "CANCELED") {
            reg.status = "APPROVED";
            reg.registered_at = new Date();
            await reg.save();
        }

        return res.json({
            message: "Đăng ký thành công",
            id: reg.id,
            status: reg.status,
            registered_at: reg.registered_at,
        });
    } catch (e) {
        console.error("register error:", e);
        // trùng unique (activity_id, user_id) → vẫn coi là OK
        if (e?.name === "SequelizeUniqueConstraintError") {
            return res.status(200).json({ message: "Bạn đã đăng ký hoạt động này", duplicated: true });
        }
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

        // Không cho hủy nếu hoạt động đang diễn ra hoặc đã kết thúc
        try {
            const act = await Activity.findByPk(activity_id);
            if (act) {
                const st = String(act.status || '').toUpperCase();
                // Tính trạng thái theo thời gian để phòng trường hợp cột status chưa được đồng bộ
                const now = new Date();
                const stTime = (() => {
                    const stt = act.start_time ? new Date(act.start_time) : null;
                    const ett = act.end_time ? new Date(act.end_time) : null;
                    if (ett && now > ett) return 'CLOSED';
                    if (stt && now >= stt && (!ett || now <= ett)) return 'ONGOING';
                    return 'OPEN';
                })();

                const finalSt = (st || stTime).toUpperCase();
                if (finalSt === 'ONGOING' || finalSt === 'CLOSED') {
                    const msg = finalSt === 'ONGOING'
                        ? 'Hoạt động đang diễn ra, không thể hủy đăng ký'
                        : 'Hoạt động đã kết thúc, không thể hủy đăng ký';
                    return res.status(400).json({ message: msg });
                }
            }
        } catch (_) { /* bỏ qua nếu lỗi, tiếp tục xử lý mặc định */ }

        const reg = await Registration.findOne({ where: { activity_id, user_id: me.id } });
        if (!reg) return res.status(404).json({ message: "Bạn chưa đăng ký hoạt động này" });

        reg.status = "CANCELED";
        await reg.save();
        return res.json({ message: "Đã hủy đăng ký", id: reg.id });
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
        const status = String(req.body?.status || "").toUpperCase();

        if (!ALLOWED_REG_STATUS.includes(status)) {
            return res.status(400).json({ message: "Trạng thái không hợp lệ" });
        }

        const reg = await Registration.findOne({ where: { activity_id, user_id } });
        if (!reg) return res.status(404).json({ message: "Không tìm thấy đăng ký" });

        reg.status = status;
        await reg.save();

        return res.json({ message: "Đã cập nhật trạng thái", id: reg.id, status: reg.status });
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
        const attendance_status = String(req.body?.attendance_status || "").toUpperCase();
        const checked_at = req.body?.checked_at ? new Date(req.body.checked_at) : new Date();

        // Chỉ cho phép điểm danh khi đã tới (hoặc qua) thời gian bắt đầu hoạt động
        const act = await Activity.findByPk(activity_id);
        if (!act) return res.status(404).json({ message: "Không tìm thấy hoạt động" });
        if (act.start_time) {
            const now = new Date();
            const start = new Date(act.start_time);
            if (now < start) {
                return res.status(400).json({ message: "Chưa tới thời gian điểm danh" });
            }
        }

        if (!ALLOWED_ATT_STATUS.includes(attendance_status)) {
            return res.status(400).json({ message: "Trạng thái điểm danh không hợp lệ" });
        }

        const reg = await Registration.findOne({ where: { activity_id, user_id } });
        if (!reg) return res.status(404).json({ message: "Không tìm thấy đăng ký" });

        reg.attendance_status = attendance_status;
        reg.checked_at = checked_at;
        await reg.save();

        return res.json({
            message: "Đã cập nhật điểm danh",
            id: reg.id,
            attendance_status: reg.attendance_status,
            checked_at: reg.checked_at,
        });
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

        const total = await Registration.count({
            where: { activity_id, status: "APPROVED" },
        });

        return res.json({ activity_id, approved_count: total });
    } catch (e) {
        console.error("countApproved error:", e);
        return res.status(500).json({ message: "Lỗi đếm số người tham gia", detail: e?.message });
    }
}
