// services/activityService.js
import { Activity } from "../models/Activity.js";
import { listActivitiesRepo, getActivityByIdRepo, createActivityRepo, updateActivityRepo, removeActivityRepo } from "../repositories/activityRepository.js";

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
    // Repository chịu trách nhiệm gọi DB function hoặc ORM fallback
    const stEn = status
        ? ["OPEN", "ONGOING", "CLOSED"].includes(String(status).toUpperCase())
            ? String(status).toUpperCase()
            : vnToEnStatus(String(status))
        : undefined;
    const result = await listActivitiesRepo({ q, page, limit, sort, order, status: stEn });
    return result;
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

export default {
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
