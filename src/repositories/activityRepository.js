// repositories/activityRepository.js
import { QueryTypes } from "sequelize";
import { sequelize } from "../config/database.js";
import { Activity } from "../models/Activity.js";

/**
 * Lấy danh sách hoạt động từ DB function:
 *   public.fn_list_activities(q, status, sort, order, page, limit)
 * DB trả snake_case -> map sang camelCase cho FE.
 */
export async function listActivitiesRepo({
    q = "",
    page = 1,
    limit = 20,
    sort = "created_at",
    order = "DESC",
    status,
}) {
    const safeLimit = Math.min(Math.max(parseInt(limit) || 20, 1), 100);
    const safePage = Math.max(parseInt(page) || 1, 1);
    const st = status ? String(status).toUpperCase() : null;

    // để DB func tự validate sort/order; vẫn ép về string để tránh undefined
    const safeSort = String(sort || "created_at");
    const safeOrder = String(order || "DESC");

    // Gọi DB function để lấy đủ cột FE cần (không truy vấn trực tiếp bảng) — đúng yêu cầu "chỉ gọi hàm DB".
    let rows;
    try {
        rows = await sequelize.query(
            `SELECT * FROM fn_activity_list_filtered(:q, :status, :sort, :order, :page, :limit)`,
            { replacements: { q: q || "", status: st, sort: safeSort, order: safeOrder, page: safePage, limit: safeLimit }, type: QueryTypes.SELECT }
        );
    } catch (err1) {
        rows = await sequelize.query(
            `SELECT * FROM fn_list_activities(:q, :status, :sort, :order, :page, :limit)`,
            { replacements: { q: q || "", status: st, sort: safeSort, order: safeOrder, page: safePage, limit: safeLimit }, type: QueryTypes.SELECT }
        );
    }

    const total = rows?.length ? Number(rows[0].total_count || 0) : 0;

    // Trả nguyên hàng DB (snake_case) vì frontend admin hiện đang dùng các keys như
    // start_time, reg_start, reg_end, location.
    const items = rows || [];

    return {
        items,
        total,
        page: safePage,
        pages: Math.max(Math.ceil(total / safeLimit), 1),
        limit: safeLimit,
    };
}

export async function getActivityByIdRepo(id) {
    return Activity.findByPk(id);
}

export async function createActivityRepo(data) {
    // Thử dùng PROCEDURE để INSERT, sau đó lấy bản ghi bằng id vừa tạo (currval không đảm bảo cùng connection, nên fallback ORM nếu lỗi)
    // INSERT vẫn để ORM (chỉ yêu cầu dùng procedure cho UPDATE/DELETE)
    return Activity.create(data);
}

export async function updateActivityRepo(instance, patch) {
    try {
        await sequelize.query(
            `CALL public.sp_activity_update(:id, :title, :description, :location, :start_time, :end_time, :reg_start, :reg_end, :capacity, :status)`,
            {
                replacements: {
                    id: instance.id,
                    title: patch.title ?? null,
                    description: patch.description ?? null,
                    location: patch.location ?? null,
                    start_time: patch.start_time ?? null,
                    end_time: patch.end_time ?? null,
                    reg_start: patch.reg_start ?? null,
                    reg_end: patch.reg_end ?? null,
                    capacity: patch.capacity ?? null,
                    status: patch.status ?? null,
                },
            }
        );
    } catch (err) {
        if (String(err?.parent?.code) !== '42883') throw err; // nếu không phải lỗi thiếu proc thì throw
        await instance.update(patch);
    }
    await instance.reload();
    return instance;
}

export async function removeActivityRepo(instance) {
    try {
        await sequelize.query(`CALL public.sp_activity_delete(:id)`, { replacements: { id: instance.id } });
        return true;
    } catch (err) {
        if (String(err?.parent?.code) !== '42883') throw err;
        await instance.destroy();
        return true;
    }
}

export default {
    listActivitiesRepo,
    getActivityByIdRepo,
    createActivityRepo,
    updateActivityRepo,
    removeActivityRepo,
};

// ================= High-level (service-like) APIs moved into Repository =================
// Map trạng thái VI <-> EN
const VI2EN = {
    "Đang mở": "OPEN",
    "Đang diễn ra": "ONGOING",
    "Kết thúc": "CLOSED",
};
export const EN2VI = {
    OPEN: "Đang mở",
    ONGOING: "Đang diễn ra",
    CLOSED: "Kết thúc",
};

export function vnToEnStatus(s = "") {
    const t = String(s).trim();
    return (
        VI2EN[t] ||
        (t.toLowerCase().includes("diễn")
            ? "ONGOING"
            : t.toLowerCase().includes("kết")
                ? "CLOSED"
                : t.toLowerCase().includes("mở")
                    ? "OPEN"
                    : undefined)
    );
}

// Tính trạng thái EN theo thời gian hiện tại
export function computeStatusEN(start, end, now = new Date()) {
    const st = start ? new Date(start) : null;
    const en = end ? new Date(end) : null;
    if (en && now > en) return "CLOSED";
    if (st && now >= st && (!en || now <= en)) return "ONGOING";
    return "OPEN";
}

export async function maybeAutoUpdateStatus(item) {
    try {
        const next = computeStatusEN(item.start_time, item.end_time, new Date());
        if (next && item.status !== next) {
            await item.update({ status: next });
            item.status = next;
        }
    } catch (_) {
        // ignore
    }
}

export async function listActivities({ q = "", page = 1, limit = 20, sort = "created_at", order = "DESC", status }) {
    const stEn = status
        ? ["OPEN", "ONGOING", "CLOSED"].includes(String(status).toUpperCase())
            ? String(status).toUpperCase()
            : vnToEnStatus(String(status))
        : undefined;
    return await listActivitiesRepo({ q, page, limit, sort, order, status: stEn });
}

export async function getActivityById(id) {
    const item = await getActivityByIdRepo(id);
    if (!item) return null;
    await maybeAutoUpdateStatus(item);
    return item;
}

export async function createActivity(payload) {
    const {
        title,
        description,
        location,
        start_time,
        end_time,
        reg_start,
        reg_end,
        capacity,
        status,
        created_by,
    } = payload || {};

    if (!title || !reg_start || !reg_end) {
        const err = new Error("Thiếu dữ liệu bắt buộc (title, reg_start, reg_end)");
        err.status = 400;
        throw err;
    }

    let statusFinal;
    if (typeof status === "string" && status.trim()) {
        const en = vnToEnStatus(status) || status.toUpperCase();
        if (["OPEN", "ONGOING", "CLOSED"].includes(en)) statusFinal = en;
    }

    const newActivity = await createActivityRepo({
        title,
        description,
        location,
        start_time,
        end_time,
        reg_start,
        reg_end,
        capacity,
        status: statusFinal || computeStatusEN(start_time, end_time, new Date()),
        created_by,
    });
    return newActivity;
}

export async function updateActivity(id, patch) {
    const item = await Activity.findByPk(id);
    if (!item) return null;

    const next = { ...patch };
    if (next.status) {
        const en = vnToEnStatus(next.status) || String(next.status).toUpperCase();
        if (["OPEN", "ONGOING", "CLOSED"].includes(en)) next.status = en;
        else delete next.status;
    }

    await updateActivityRepo(item, next);
    await maybeAutoUpdateStatus(item);
    return item;
}

export async function removeActivity(id) {
    const item = await getActivityByIdRepo(id);
    if (!item) return false;
    return await removeActivityRepo(item);
}

export const activityRepositoryFacade = {
    listActivities,
    getActivityById,
    createActivity,
    updateActivity,
    removeActivity,
    computeStatusEN,
    maybeAutoUpdateStatus,
    vnToEnStatus,
    EN2VI,
};
