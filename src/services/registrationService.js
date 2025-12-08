// services/registrationService.js
import { Op } from "sequelize";
import { Registration } from "../models/Registration.js";
import { User } from "../models/User.js";
import { Activity } from "../models/Activity.js";
import {
    listParticipantsRepo,
    myRegistrationsRepo,
    registerViaDbFn,
    unregisterViaDbFn,
    findActivityByIdRepo,
    findOrCreateRegistrationRepo,
    findRegistrationRepo,
    saveRegistrationRepo,
    cancelRegistrationRepo,
    countApprovedRepo,
} from "../repositories/registrationRepository.js";

const ALLOWED_REG_STATUS = ["PENDING", "APPROVED", "CANCELED"];
const ALLOWED_ATT_STATUS = ["PRESENT", "ABSENT", "LATE"];

export function roleOf(me) {
    const raw = me?.role || me?.vai_tro?.ma || me?.vai_tro || "";
    return String(raw).trim().toUpperCase();
}
export const isAdmin = (me) => roleOf(me) === "ADMIN";
export const isTeacher = (me) => roleOf(me) === "TEACHER";
export const isStudent = (me) => roleOf(me) === "STUDENT";

export async function listParticipants({ activityId, page = 1, limit = 20, status }) {
    const { items: rows, total } = await listParticipantsRepo({ activityId, page, limit, status });
    const items = rows.map((r) => ({
        id: r.id,
        activity_id: r.activity_id,
        user_id: r.user_id,
        status: r.status,
        registered_at: r.registered_at,
        attendance_status: r.attendance_status,
        checked_at: r.checked_at,
        username: r.user?.username,
        full_name: r.user?.full_name,
        email: r.user?.email,
        role: r.user?.role,
    }));
    return { items, total, page, pages: Math.max(Math.ceil(total / limit), 1), limit };
}

export async function myRegistrations({ userId, page = 1, limit = 20, status }) {
    const { items: rows, total } = await myRegistrationsRepo({ userId, page, limit, status });
    const items = rows.map((r) => ({
        id: r.id,
        status: r.status,
        registered_at: r.registered_at,
        attendance_status: r.attendance_status,
        checked_at: r.checked_at,
        activity: r.activity
            ? {
                id: r.activity.id,
                title: r.activity.title,
                start_time: r.activity.start_time,
                end_time: r.activity.end_time,
                capacity: r.activity.capacity,
                status: r.activity.status,
                location: r.activity.location,
            }
            : null,
    }));
    return { items, total, page, pages: Math.max(Math.ceil(total / limit), 1), limit };
}

export async function canRegisterToActivity(activity) {
    const st = String(activity.status).toUpperCase();
    if (st !== "OPEN") return { ok: false, message: "Hoạt động không ở trạng thái mở đăng ký" };
    // Cửa sổ đăng ký theo ngày
    try {
        const today = new Date();
        const toDateOnly = (v) => (v ? new Date(v) : null);
        const regStart = toDateOnly(activity.reg_start);
        const regEnd = toDateOnly(activity.reg_end);
        const todayOnly = new Date(today.getFullYear(), today.getMonth(), today.getDate());
        if (regStart && todayOnly < new Date(regStart.getFullYear(), regStart.getMonth(), regStart.getDate())) {
            return { ok: false, message: "Chưa tới thời gian mở đăng ký" };
        }
        if (regEnd && todayOnly > new Date(regEnd.getFullYear(), regEnd.getMonth(), regEnd.getDate())) {
            return { ok: false, message: "Đã hết hạn đăng ký" };
        }
    } catch (_) { }

    // Capacity
    if (Number.isInteger(activity.capacity) && activity.capacity != null) {
        const approvedCount = await countApprovedRepo({ activityId: activity.id });
        if (approvedCount >= Number(activity.capacity)) {
            return { ok: false, message: "Đã đủ số lượng, không thể đăng ký thêm" };
        }
    }
    return { ok: true };
}

export async function register({ userId, activityId }) {
    // Ưu tiên dùng DB function nếu có
    const byFn = await registerViaDbFn(userId, activityId);
    if (byFn) {
        if (!byFn.ok) {
            const err = new Error(byFn.message || "Không thể đăng ký");
            err.status = byFn.message === 'Không tìm thấy hoạt động' ? 404 : 400;
            throw err;
        }
        return {
            id: byFn.id,
            activity_id: byFn.activity_id,
            user_id: byFn.user_id,
            status: byFn.status,
            registered_at: byFn.registered_at,
            attendance_status: byFn.attendance_status,
            checked_at: byFn.checked_at,
        };
    }
    const act = await findActivityByIdRepo(activityId);
    if (!act) {
        const err = new Error("Không tìm thấy hoạt động");
        err.status = 404;
        throw err;
    }
    const gate = await canRegisterToActivity(act);
    if (!gate.ok) {
        const err = new Error(gate.message);
        err.status = 400;
        throw err;
    }
    const { reg, created } = await findOrCreateRegistrationRepo({ userId, activityId });
    if (!created && reg.status === "CANCELED") {
        reg.status = "APPROVED";
        reg.registered_at = new Date();
        await saveRegistrationRepo(reg);
    }
    return reg;
}

export async function unregister({ userId, activityId }) {
    // Ưu tiên DB function nếu có
    const byFn = await unregisterViaDbFn(userId, activityId);
    if (byFn) {
        if (!byFn.ok) {
            const err = new Error(byFn.message || "Không thể hủy đăng ký");
            err.status = byFn.message === 'Bạn chưa đăng ký hoạt động này' ? 404 : 400;
            throw err;
        }
        return {
            id: byFn.id,
            activity_id: byFn.activity_id,
            user_id: byFn.user_id,
            status: byFn.status,
            registered_at: byFn.registered_at,
            attendance_status: byFn.attendance_status,
            checked_at: byFn.checked_at,
        };
    }
    const act = await findActivityByIdRepo(activityId);
    if (act) {
        const now = new Date();
        const stDB = String(act.status || "").toUpperCase();
        const stTime = (() => {
            const stt = act.start_time ? new Date(act.start_time) : null;
            const ett = act.end_time ? new Date(act.end_time) : null;
            if (ett && now > ett) return "CLOSED";
            if (stt && now >= stt && (!ett || now <= ett)) return "ONGOING";
            return "OPEN";
        })();
        const finalSt = (stDB || stTime).toUpperCase();
        if (finalSt === "ONGOING" || finalSt === "CLOSED") {
            const msg = finalSt === "ONGOING"
                ? "Hoạt động đang diễn ra, không thể hủy đăng ký"
                : "Hoạt động đã kết thúc, không thể hủy đăng ký";
            const err = new Error(msg);
            err.status = 400;
            throw err;
        }
    }
    const reg = await findRegistrationRepo({ activityId, userId });
    if (!reg) {
        const err = new Error("Bạn chưa đăng ký hoạt động này");
        err.status = 404;
        throw err;
    }
    await cancelRegistrationRepo({ userId, activityId });
    return reg;
}

export async function updateRegistrationStatus({ activityId, userId, status }) {
    const st = String(status || "").toUpperCase();
    if (!ALLOWED_REG_STATUS.includes(st)) {
        const err = new Error("Trạng thái không hợp lệ");
        err.status = 400;
        throw err;
    }
    const reg = await Registration.findOne({ where: { activity_id: activityId, user_id: userId } });
    if (!reg) {
        const err = new Error("Không tìm thấy đăng ký");
        err.status = 404;
        throw err;
    }
    reg.status = st;
    await reg.save();
    return reg;
}

export async function updateAttendance({ activityId, userId, attendance_status, checked_at, actor }) {
    const st = String(attendance_status || "").toUpperCase();
    if (!ALLOWED_ATT_STATUS.includes(st)) {
        const err = new Error("Trạng thái điểm danh không hợp lệ");
        err.status = 400;
        throw err;
    }
    const act = await findActivityByIdRepo(activityId);
    if (!act) {
        const err = new Error("Không tìm thấy hoạt động");
        err.status = 404;
        throw err;
    }
    // Chỉ giáo viên là chủ hoạt động mới được điểm danh (ADMIN thì bỏ qua)
    if (actor && isTeacher(actor) && !isAdmin(actor)) {
        const meId = Number(actor.id);
        if (!meId || act.created_by !== meId) {
            const err = new Error("Bạn chỉ có thể điểm danh hoạt động do bạn tạo");
            err.status = 403;
            throw err;
        }
    }
    if (act.start_time) {
        const now = new Date();
        const start = new Date(act.start_time);
        if (now < start) {
            const err = new Error("Chưa tới thời gian điểm danh");
            err.status = 400;
            throw err;
        }
    }
    const reg = await findRegistrationRepo({ activityId, userId });
    if (!reg) {
        const err = new Error("Không tìm thấy đăng ký");
        err.status = 404;
        throw err;
    }
    reg.attendance_status = st;
    reg.checked_at = checked_at ? new Date(checked_at) : new Date();
    await saveRegistrationRepo(reg);
    return reg;
}

export async function countApproved({ activityId }) {
    const total = await countApprovedRepo({ activityId });
    return { activity_id: activityId, approved_count: total };
}

export default {
    listParticipants,
    myRegistrations,
    register,
    unregister,
    updateRegistrationStatus,
    updateAttendance,
    countApproved,
    roleOf,
    isAdmin,
    isTeacher,
    isStudent,
};
