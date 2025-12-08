// repositories/registrationRepository.js
import { sequelize } from "../config/database.js";
import { Activity } from "../models/Activity.js";
import { Registration } from "../models/Registration.js";

/** Chuẩn hoá page/limit */
function normPageLimit(page, limit) {
    const safeLimit = Math.min(Math.max(parseInt(limit) || 20, 1), 100);
    const safePage = Math.max(parseInt(page) || 1, 1);
    return { safePage, safeLimit };
}

/**
 * Danh sách người tham gia 1 hoạt động
 * --> gọi public.fn_list_participants(activityId, status, page, limit)
 * Trả items có cấu trúc giống include { user: {...} } để FE không phải sửa.
 */
export async function listParticipantsRepo({ activityId, page = 1, limit = 20, status }) {
    const { safePage, safeLimit } = normPageLimit(page, limit);
    const st = status ? String(status).toUpperCase() : null;

    let rows;
    try {
        rows = await sequelize.query(
            `SELECT * FROM public.fn_list_participants(:activityId, :status, :page, :limit)`,
            {
                replacements: { activityId, status: st, page: safePage, limit: safeLimit },
                type: sequelize.QueryTypes.SELECT,
            }
        );
    } catch (err) {
        if (String(err?.parent?.code) === '42883' || /function .*fn_list_participants.* does not exist/i.test(String(err?.message || err))) {
            // Fallback ORM đơn giản
            rows = await sequelize.query(
                `SELECT r.id AS registration_id, r.activity_id, r.user_id, r.status, r.registered_at AS created_at,
                        u.username, u.full_name, u.email, u.role,
                        COUNT(*) OVER() AS total_count
                 FROM registrations r
                 JOIN users u ON u.id = r.user_id
                 WHERE r.activity_id = :activityId
                   ${st ? `AND r.status = :status` : ``}
                 ORDER BY r.id DESC
                 OFFSET :offset LIMIT :limit`,
                {
                    replacements: { activityId, status: st, offset: (safePage - 1) * safeLimit, limit: safeLimit },
                    type: sequelize.QueryTypes.SELECT,
                }
            );
        } else {
            throw err;
        }
    }

    const total = rows?.length ? Number(rows[0].total_count || 0) : 0;

    // Map về cấu trúc cũ: item có "user"
    const items = (rows || []).map(r => ({
        id: r.registration_id,
        activity_id: r.activity_id,
        user_id: r.user_id,
        status: r.status,
        created_at: r.created_at, // thời điểm tham chiếu (theo hàm DB)
        user: {
            id: r.user_id,
            username: r.username,
            full_name: r.full_name,
            email: r.email,
            role: r.role,
        },
    }));

    return {
        items,
        total,
        page: safePage,
        pages: Math.max(Math.ceil(total / safeLimit), 1),
        limit: safeLimit,
    };
}

/**
 * Danh sách hoạt động mà 1 user đã đăng ký
 * --> gọi public.fn_my_registrations(userId, status, page, limit)
 * Trả items có "activity" để tương thích FE.
 */
export async function myRegistrationsRepo({ userId, page = 1, limit = 20, status }) {
    const { safePage, safeLimit } = normPageLimit(page, limit);
    const st = status ? String(status).toUpperCase() : null;

    let rows;
    try {
        rows = await sequelize.query(
            `SELECT * FROM public.fn_my_registrations(:userId, :status, :page, :limit)`,
            {
                replacements: { userId, status: st, page: safePage, limit: safeLimit },
                type: sequelize.QueryTypes.SELECT,
            }
        );
    } catch (err) {
        if (String(err?.parent?.code) === '42883' || /function .*fn_my_registrations.* does not exist/i.test(String(err?.message || err))) {
            rows = await sequelize.query(
                `SELECT r.id AS registration_id, r.activity_id, r.user_id, r.status, r.registered_at AS created_at,
                        a.title AS activity_title, a.start_time AS activity_start_time, a.end_time AS activity_end_time,
                        a.capacity AS activity_capacity, a.status AS activity_status, a.location AS activity_location,
                        COUNT(*) OVER() AS total_count
                 FROM registrations r
                 JOIN activities a ON a.id = r.activity_id
                 WHERE r.user_id = :userId
                   ${st ? `AND r.status = :status` : ``}
                 ORDER BY r.id DESC
                 OFFSET :offset LIMIT :limit`,
                {
                    replacements: { userId, status: st, offset: (safePage - 1) * safeLimit, limit: safeLimit },
                    type: sequelize.QueryTypes.SELECT,
                }
            );
        } else {
            throw err;
        }
    }

    const total = rows?.length ? Number(rows[0].total_count || 0) : 0;

    const items = (rows || []).map(r => ({
        id: r.registration_id,
        activity_id: r.activity_id,
        status: r.status,
        created_at: r.created_at,
        activity: {
            id: r.activity_id,
            title: r.activity_title,
            start_time: r.activity_start_time,
            end_time: r.activity_end_time,
            capacity: r.activity_capacity,
            status: r.activity_status,
            location: r.activity_location,
        },
    }));

    return {
        items,
        total,
        page: safePage,
        pages: Math.max(Math.ceil(total / safeLimit), 1),
        limit: safeLimit,
    };
}

/** Đăng ký qua DB function */
export async function registerViaDbFn(userId, activityId) {
    try {
        // Ưu tiên PROCEDURE nếu có
        try {
            await sequelize.query(`CALL public.sp_register(:userId, :activityId)`, {
                replacements: { userId, activityId },
            });
            const rowsAfter = await sequelize.query(
                `SELECT id, activity_id, user_id, status, registered_at, attendance_status, checked_at
                 FROM public.registrations WHERE activity_id = :activityId AND user_id = :userId LIMIT 1`,
                { replacements: { userId, activityId }, type: sequelize.QueryTypes.SELECT }
            );
            const r = rowsAfter?.[0];
            if (!r) return { ok: false, message: 'Không tìm thấy đăng ký sau khi tạo' };
            return { ok: true, ...r };
        } catch (pErr) {
            if (!(String(pErr?.parent?.code) === '42883' || /procedure .*sp_register.* does not exist/i.test(String(pErr?.message || pErr)))) {
                throw pErr; // lỗi thật từ procedure: đẩy lên cho catch ngoài xử lý
            }
        }
        // Fallback FUNCTION
        const rows = await sequelize.query(`SELECT * FROM public.fn_register(:userId, :activityId)`, {
            replacements: { userId, activityId },
            type: sequelize.QueryTypes.SELECT,
        });
        return rows?.[0] || null;
    } catch (err) {
        // Thiếu function/procedure hoặc lỗi ambiguous → cho phép fallback ORM
        if (['42883', '42702'].includes(String(err?.parent?.code))
            || /function .*fn_register.* does not exist/i.test(String(err?.message || err))
            || /procedure .*sp_register.* does not exist/i.test(String(err?.message || err))
            || /column reference .* is ambiguous/i.test(String(err?.message || err))) {
            return null; // cho phép service fallback về ORM
        }
        throw err;
    }
}

/** Hủy đăng ký qua DB function */
export async function unregisterViaDbFn(userId, activityId) {
    try {
        try {
            await sequelize.query(`CALL public.sp_unregister(:userId, :activityId)`, {
                replacements: { userId, activityId },
            });
            const rowsAfter = await sequelize.query(
                `SELECT id, activity_id, user_id, status, registered_at, attendance_status, checked_at
                 FROM public.registrations WHERE activity_id = :activityId AND user_id = :userId LIMIT 1`,
                { replacements: { userId, activityId }, type: sequelize.QueryTypes.SELECT }
            );
            const r = rowsAfter?.[0];
            if (!r) return { ok: false, message: 'Bạn chưa đăng ký hoạt động này' };
            return { ok: true, ...r };
        } catch (pErr) {
            if (!(String(pErr?.parent?.code) === '42883' || /procedure .*sp_unregister.* does not exist/i.test(String(pErr?.message || pErr)))) {
                throw pErr;
            }
        }
        const rows = await sequelize.query(
            `SELECT * FROM public.fn_unregister(:userId, :activityId)`,
            { replacements: { userId, activityId }, type: sequelize.QueryTypes.SELECT }
        );
        return rows?.[0] || null;
    } catch (err) {
        if (['42883', '42702'].includes(String(err?.parent?.code))
            || /function .*fn_unregister.* does not exist/i.test(String(err?.message || err))
            || /procedure .*sp_unregister.* does not exist/i.test(String(err?.message || err))
            || /column reference .* is ambiguous/i.test(String(err?.message || err))) {
            return null;
        }
        throw err;
    }
}

/** Lấy activity theo id qua function */
export async function findActivityByIdRepo(id) {
    // Dùng ORM cho đơn giản, đủ nhu cầu service
    return Activity.findByPk(id);
}

/**
 * Giữ semantics cũ "findOrCreate APPROVED"
 * --> chuyển thành dùng fn_register (insert on conflict set APPROVED)
 */
export async function findOrCreateRegistrationRepo({ userId, activityId }) {
    // Fallback ORM: đảm bảo unique (activity_id, user_id)
    const [reg, created] = await Registration.findOrCreate({
        where: { user_id: userId, activity_id: activityId },
        defaults: { status: 'APPROVED', registered_at: new Date() },
    });
    return { reg: reg?.toJSON?.() ? reg.toJSON() : reg, created };
}

/** Tìm 1 registration cụ thể */
export async function findRegistrationRepo({ userId, activityId }) {
    const rows = await sequelize.query(
        `SELECT * FROM public.registrations WHERE user_id = :userId AND activity_id = :activityId LIMIT 1`,
        { replacements: { userId, activityId }, type: sequelize.QueryTypes.SELECT }
    );
    return rows?.[0] || null;
}

/** Lưu thay đổi registration (nếu còn cần) */
export async function saveRegistrationRepo(reg) {
    await sequelize.query(
        `UPDATE public.registrations SET status = :status WHERE id = :id`,
        { replacements: { id: reg.id, status: reg.status }, type: sequelize.QueryTypes.UPDATE }
    );
    const fresh = await sequelize.query(
        `SELECT * FROM public.registrations WHERE id = :id`,
        { replacements: { id: reg.id }, type: sequelize.QueryTypes.SELECT }
    );
    return fresh?.[0] || reg;
}

/** Hủy đăng ký (dùng fn_unregister) */
export async function cancelRegistrationRepo({ userId, activityId }) {
    const row = await unregisterViaDbFn(userId, activityId);
    if (row) return row;
    // Fallback ORM: chuyển CANCELED
    await sequelize.query(
        `UPDATE public.registrations SET status = 'CANCELED' WHERE user_id = :userId AND activity_id = :activityId`,
        { replacements: { userId, activityId }, type: sequelize.QueryTypes.UPDATE }
    );
    const fresh = await sequelize.query(
        `SELECT * FROM public.registrations WHERE user_id = :userId AND activity_id = :activityId LIMIT 1`,
        { replacements: { userId, activityId }, type: sequelize.QueryTypes.SELECT }
    );
    return fresh?.[0] || null;
}

/** Đếm số APPROVED của 1 activity (gọi fn_count_approved) */
export async function countApprovedRepo({ activityId }) {
    try {
        const rows = await sequelize.query(
            `SELECT public.fn_count_approved(:activityId) AS total`,
            { replacements: { activityId }, type: sequelize.QueryTypes.SELECT }
        );
        return Number(rows?.[0]?.total || 0);
    } catch (err) {
        if (String(err?.parent?.code) === '42883' || /function .*fn_count_approved.* does not exist/i.test(String(err?.message || err))) {
            const rows = await sequelize.query(
                `SELECT COUNT(*)::int AS total FROM public.registrations WHERE activity_id = :activityId AND status = 'APPROVED'`,
                { replacements: { activityId }, type: sequelize.QueryTypes.SELECT }
            );
            return Number(rows?.[0]?.total || 0);
        }
        throw err;
    }
}

export default {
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
};

// ================= Move higher-level Registration logic (previously in service) =================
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
    if (Number.isInteger(activity.capacity) && activity.capacity != null) {
        const approvedCount = await countApprovedRepo({ activityId: activity.id });
        if (approvedCount >= Number(activity.capacity)) {
            return { ok: false, message: "Đã đủ số lượng, không thể đăng ký thêm" };
        }
    }
    return { ok: true };
}

export async function register({ userId, activityId }) {
    const byFn = await registerViaDbFn(userId, activityId);
    if (byFn) {
        if (!byFn.ok) {
            const err = new Error(byFn.message || "Không thể đăng ký");
            err.status = byFn.message === "Không tìm thấy hoạt động" ? 404 : 400;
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
    const byFn = await unregisterViaDbFn(userId, activityId);
    if (byFn) {
        if (!byFn.ok) {
            const err = new Error(byFn.message || "Không thể hủy đăng ký");
            err.status = byFn.message === "Bạn chưa đăng ký hoạt động này" ? 404 : 400;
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
    try {
        await sequelize.query(`CALL public.sp_update_registration_status(:activityId, :userId, :status)`, {
            replacements: { activityId, userId, status: st },
        });
    } catch (err) {
        if (String(err?.parent?.code) !== '42883') throw err;
        const reg = await Registration.findOne({ where: { activity_id: activityId, user_id: userId } });
        if (!reg) {
            const e = new Error("Không tìm thấy đăng ký");
            e.status = 404;
            throw e;
        }
        reg.status = st;
        await reg.save();
        return reg;
    }
    const fresh = await sequelize.query(
        `SELECT * FROM public.registrations WHERE activity_id = :activityId AND user_id = :userId LIMIT 1`,
        { replacements: { activityId, userId }, type: sequelize.QueryTypes.SELECT }
    );
    return fresh?.[0] || null;
}

export async function updateAttendance({ activityId, userId, attendance_status, checked_at, actor }) {
    const st = String(attendance_status || "").toUpperCase();
    if (!ALLOWED_ATT_STATUS.includes(st)) {
        const err = new Error("Trạng thái điểm danh không hợp lệ");
        err.status = 400;
        throw err;
    }
    try {
        await sequelize.query(
            `CALL public.sp_update_attendance(:activityId, :userId, :attendance_status, :checked_at)`,
            {
                replacements: {
                    activityId,
                    userId,
                    attendance_status: st,
                    checked_at: checked_at ? new Date(checked_at) : null,
                },
            }
        );
    } catch (err) {
        if (String(err?.parent?.code) !== '42883') throw err;
        const act = await findActivityByIdRepo(activityId);
        if (!act) {
            const e = new Error("Không tìm thấy hoạt động");
            e.status = 404;
            throw e;
        }
        if (actor && isTeacher(actor) && !isAdmin(actor)) {
            const meId = Number(actor.id);
            if (!meId || act.created_by !== meId) {
                const e = new Error("Bạn chỉ có thể điểm danh hoạt động do bạn tạo");
                e.status = 403;
                throw e;
            }
        }
        if (act.start_time) {
            const now = new Date();
            const start = new Date(act.start_time);
            if (now < start) {
                const e = new Error("Chưa tới thời gian điểm danh");
                e.status = 400;
                throw e;
            }
        }
        const reg = await findRegistrationRepo({ activityId, userId });
        if (!reg) {
            const e = new Error("Không tìm thấy đăng ký");
            e.status = 404;
            throw e;
        }
        reg.attendance_status = st;
        reg.checked_at = checked_at ? new Date(checked_at) : new Date();
        await saveRegistrationRepo(reg);
        return reg;
    }
    const fresh = await sequelize.query(
        `SELECT * FROM public.registrations WHERE activity_id = :activityId AND user_id = :userId LIMIT 1`,
        { replacements: { activityId, userId }, type: sequelize.QueryTypes.SELECT }
    );
    return fresh?.[0] || null;
}

export async function countApproved({ activityId }) {
    const total = await countApprovedRepo({ activityId });
    return { activity_id: activityId, approved_count: total };
}

export const registrationRepositoryFacade = {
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
